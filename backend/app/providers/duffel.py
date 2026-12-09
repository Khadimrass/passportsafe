"""Fournisseur Duffel (https://duffel.com) — recherche de vols réelle.

Le mode test de Duffel est gratuit : crée un compte, récupère un jeton « test » et
exporte-le dans DUFFEL_ACCESS_TOKEN. Les horaires renvoyés sont en heure locale de chaque aéroport.
"""

from __future__ import annotations

import os
from datetime import datetime

import httpx

from ..models import Itinerary, Journey, SearchRequest, Segment
from .base import ProviderError

API_URL = "https://api.duffel.com/air/offer_requests"
MAX_OFFERS = 30


def _dt(value: str | None) -> datetime | None:
    if not value:
        return None
    return datetime.fromisoformat(value.replace("Z", "")).replace(tzinfo=None)


def offer_to_itinerary(offer: dict) -> Itinerary:
    journeys = []
    for sl in offer.get("slices", []):
        segments = []
        for seg in sl.get("segments", []):
            carrier = (seg.get("marketing_carrier") or {}).get("iata_code")
            segments.append(
                Segment(
                    origin=seg["origin"]["iata_code"],
                    destination=seg["destination"]["iata_code"],
                    departure=_dt(seg.get("departing_at")),
                    arrival=_dt(seg.get("arriving_at")),
                    carrier=carrier,
                    flight_number=seg.get("marketing_carrier_flight_number"),
                )
            )
        if segments:
            journeys.append(Journey(segments=segments))
    return Itinerary(
        journeys=journeys,
        price=float(offer["total_amount"]),
        currency=offer["total_currency"],
        source="duffel",
    )


class DuffelProvider:
    name = "duffel"

    def __init__(self, token: str | None = None):
        self.token = token or os.environ.get("DUFFEL_ACCESS_TOKEN")
        if not self.token:
            raise ProviderError("DUFFEL_ACCESS_TOKEN manquant")

    async def search(self, req: SearchRequest) -> list[Itinerary]:
        slices = [{"origin": req.origin, "destination": req.destination, "departure_date": req.departure_date}]
        if req.return_date:
            slices.append({"origin": req.destination, "destination": req.origin, "departure_date": req.return_date})
        body = {"data": {"slices": slices, "passengers": [{"type": "adult"}], "cabin_class": "economy", "max_connections": 2}}
        headers = {
            "Authorization": f"Bearer {self.token}",
            "Duffel-Version": "v2",
            "Accept": "application/json",
            "Content-Type": "application/json",
        }
        async with httpx.AsyncClient(timeout=60) as client:
            resp = await client.post(API_URL, params={"return_offers": "true"}, json=body, headers=headers)
        if resp.status_code >= 400:
            raise ProviderError(f"Duffel a répondu {resp.status_code} : {resp.text[:300]}")
        offers = resp.json().get("data", {}).get("offers", [])
        offers.sort(key=lambda o: float(o["total_amount"]))
        return [offer_to_itinerary(o) for o in offers[:MAX_OFFERS]]


def get_provider(name: str = "auto"):
    from .demo import DemoProvider

    if name == "demo":
        return DemoProvider()
    if name == "duffel" or (name == "auto" and os.environ.get("DUFFEL_ACCESS_TOKEN")):
        return DuffelProvider()
    return DemoProvider()
