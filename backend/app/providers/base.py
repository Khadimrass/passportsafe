"""Interface commune des fournisseurs de vols."""

from __future__ import annotations

from typing import Protocol

from ..models import Itinerary, SearchRequest


class ProviderError(RuntimeError):
    pass


class FlightProvider(Protocol):
    name: str

    async def search(self, req: SearchRequest) -> list[Itinerary]:
        """Retourne des itinéraires (le prix est exprimé dans `itinerary.currency`)."""
        ...
