"""Recherche de vols avec cache et garde-fou sur le quota mensuel de l'API (SerpApi : 250 recherches gratuites)."""

from __future__ import annotations

import os
from datetime import timedelta

from sqlalchemy.orm import Session

from . import db as dbm
from .langue import t
from .models import Itinerary, SearchRequest
from .providers import get_provider
from .providers.base import PriceInsights, ProviderError, ProviderResult
from .providers.serpapi import return_price_note

CACHE_HOURS = float(os.environ.get("SEARCH_CACHE_HOURS", "6"))
METERED = {"google_flights": "SERPAPI_MONTHLY_LIMIT"}
DEFAULT_LIMIT = 240


def monthly_limit(provider: str) -> int | None:
    env = METERED.get(provider)
    return int(os.environ.get(env, DEFAULT_LIMIT)) if env else None


def _key(provider: str, req: SearchRequest) -> str:
    return f"{provider}:{req.origin}-{req.destination}-{req.departure_date}-{req.return_date or 'oneway'}-{req.currency}".upper()


def _dump(result: ProviderResult) -> dict:
    return {
        "itineraries": [it.model_dump(mode="json") for it in result.itineraries],
        "insights": result.insights.as_dict() if result.insights else None,
    }


def _load(payload: dict) -> ProviderResult:
    ins = payload.get("insights")
    insights = None
    if ins:
        history = [(int(ts), float(p)) for ts, p in ins.pop("history", [])]
        insights = PriceInsights(**ins, history=history)
    itineraries = [Itinerary.model_validate(i) for i in payload["itineraries"]]
    for it in itineraries:
        if it.note:  # la recherche a pu être gardée par un visiteur de l'autre langue
            it.note = return_price_note()
    return ProviderResult(itineraries=itineraries, insights=insights)


async def search(db: Session, req: SearchRequest, use_cache: bool = True):
    """Retourne (fournisseur, ProviderResult, depuis_le_cache)."""
    provider = get_provider(req.provider)
    limit = monthly_limit(provider.name)
    key = _key(provider.name, req)

    if limit is not None and use_cache:
        cached = db.get(dbm.SearchCache, key)
        if cached and dbm.utcnow() - cached.created_at < timedelta(hours=CACHE_HOURS):
            return provider, _load(dict(cached.payload)), True

    if limit is not None and dbm.usage_this_month(db, provider.name) >= limit:
        raise ProviderError(
            t(
                "Quota mensuel de recherches atteint. Réessaie le mois prochain ou augmente SERPAPI_MONTHLY_LIMIT.",
                "Monthly search quota reached. Try again next month or raise SERPAPI_MONTHLY_LIMIT.",
            )
        )

    result = await provider.search(req)

    if limit is not None:
        dbm.increment_usage(db, provider.name)
        row = db.get(dbm.SearchCache, key)
        if row is None:
            row = dbm.SearchCache(key=key, payload=_dump(result))
            db.add(row)
        else:
            row.payload, row.created_at = _dump(result), dbm.utcnow()
        db.commit()
    return provider, result, False
