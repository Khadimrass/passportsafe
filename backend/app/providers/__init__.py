"""Choix du fournisseur de vols selon les clés disponibles : SerpApi > Duffel > démo."""

from __future__ import annotations

import os

from .base import ProviderError


def available_provider_name() -> str:
    if os.environ.get("SERPAPI_API_KEY"):
        return "google_flights"
    if os.environ.get("DUFFEL_ACCESS_TOKEN"):
        return "duffel"
    return "demo"


def get_provider(name: str = "auto"):
    from .demo import DemoProvider
    from .duffel import DuffelProvider
    from .serpapi import SerpApiProvider

    if name == "auto":
        name = available_provider_name()
    if name == "google_flights":
        return SerpApiProvider()
    if name == "duffel":
        return DuffelProvider()
    if name == "demo":
        return DemoProvider()
    raise ProviderError(f"Fournisseur inconnu : {name}")


__all__ = ["ProviderError", "available_provider_name", "get_provider"]
