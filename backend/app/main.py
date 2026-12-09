"""API PassportSafe."""

from __future__ import annotations

import os
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from . import datastore as ds
from .budget import compute_budget
from .engine import analyze
from .gflights import GoogleFlightsError, itinerary_from_url
from .models import (
    DOCUMENT_TAGS,
    STATUS_RANK,
    AnalyzeRequest,
    BudgetRequest,
    GoogleFlightsRequest,
    SearchRequest,
    Status,
)
from .providers.base import ProviderError
from .providers.duffel import get_provider
from .rates import convert, eur_rates

app = FastAPI(
    title="PassportSafe API",
    version="1.0.0",
    description="Analyse des itinéraires aériens selon le passeport : visas de transit, escales, entrée à destination et budget.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("CORS_ORIGINS", "http://localhost:5173").split(","),
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health():
    return {"status": "ok", "rules_as_of": ds.transit_rules()["as_of"]}


@app.get("/api/meta")
def meta():
    countries = sorted(({"code": c, "name": n} for c, n in ds.countries_fr().items() if c in ds.passports()), key=lambda x: x["name"])
    return {
        "countries": countries,
        "documents": [{"code": k, "label": v} for k, v in DOCUMENT_TAGS.items()],
        "rules_as_of": ds.transit_rules()["as_of"],
        "disclaimer": ds.transit_rules()["disclaimer"],
        "budget_destinations": sorted(ds.budget_presets()["destinations"]),
        "provider": "duffel" if os.environ.get("DUFFEL_ACCESS_TOKEN") else "demo",
    }


@app.get("/api/airports")
def search_airports(q: str = Query(..., min_length=2, max_length=40), limit: int = Query(8, le=20)):
    q_low = q.lower()
    results = []
    for code, ap in ds.airports().items():
        score = None
        if code.lower() == q_low:
            score = 0
        elif ap["city"].lower().startswith(q_low):
            score = 1
        elif q_low in ap["name"].lower() or q_low in ap["city"].lower():
            score = 2
        if score is not None:
            results.append((score, code, ap))
    results.sort(key=lambda r: (r[0], r[2]["city"]))
    return [{"code": code, "city": ap["city"], "name": ap["name"], "country": ap["country"], "country_name": ds.country_name(ap["country"])} for _, code, ap in results[:limit]]


@app.post("/api/analyze")
def analyze_itinerary(req: AnalyzeRequest):
    try:
        return analyze(req.profile, req.itinerary)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


@app.post("/api/analyze/google-flights")
async def analyze_google_flights(req: GoogleFlightsRequest):
    try:
        itinerary = await itinerary_from_url(req.url)
        return analyze(req.profile, itinerary)
    except (GoogleFlightsError, ValueError) as exc:
        raise HTTPException(422, str(exc)) from exc


@app.post("/api/search")
async def search(req: SearchRequest, hide_risky: bool = False):
    try:
        provider = get_provider(req.provider)
        itineraries = await provider.search(req)
    except ProviderError as exc:
        raise HTTPException(400, str(exc)) from exc
    rates = await eur_rates()
    results = []
    for it in itineraries:
        try:
            analysis = analyze(req.profile, it)
        except ValueError:
            continue
        if it.price is not None and it.currency and it.currency.upper() != req.currency.upper():
            try:
                analysis.price = round(convert(it.price, it.currency, req.currency, rates), 2)
                analysis.currency = req.currency.upper()
            except ValueError:
                pass
        if hide_risky and STATUS_RANK[analysis.status] >= STATUS_RANK[Status.likely]:
            continue
        results.append(analysis)
    results.sort(key=lambda a: (a.price is None, a.price or 0))
    return {"provider": provider.name, "count": len(results), "results": results}


@app.get("/api/rates")
async def rates():
    return await eur_rates()


@app.post("/api/budget")
async def budget(req: BudgetRequest):
    try:
        return compute_budget(req, await eur_rates())
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


# Sert le frontend compilé (image Docker unique) quand il est présent.
STATIC_DIR = Path(os.environ.get("STATIC_DIR", Path(__file__).resolve().parents[1] / "static"))
if STATIC_DIR.is_dir():
    app.mount("/assets", StaticFiles(directory=STATIC_DIR / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        file = (STATIC_DIR / path).resolve()
        if path and file.is_file() and STATIC_DIR.resolve() in file.parents:
            return FileResponse(file)
        return FileResponse(STATIC_DIR / "index.html")
