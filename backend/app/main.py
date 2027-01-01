"""API PassportSafe."""

from __future__ import annotations

import hmac
import os
import unicodedata
from contextlib import asynccontextmanager
from datetime import date, timedelta
from pathlib import Path

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from . import datastore as ds
from . import db as dbm
from . import langue, predict, search_service, telegram, tracking
from .budget import compute_budget
from .engine import analyze
from .gflights import GoogleFlightsError, itinerary_from_url
from .langue import t
from .models import (
    DOCUMENT_TAGS,
    DOCUMENT_TAGS_EN,
    STATUS_RANK,
    AnalyzeRequest,
    BudgetRequest,
    GoogleFlightsRequest,
    SearchRequest,
    Status,
    WatchCreate,
    WatchUpdate,
)
from .providers import available_provider_name
from .providers.base import ProviderError
from .rates import convert, eur_rates

MAX_ACTIVE_WATCHES = int(os.environ.get("MAX_ACTIVE_WATCHES", "8"))
MANUAL_CHECK_HOURS = float(os.environ.get("MANUAL_CHECK_HOURS", "6"))


@asynccontextmanager
async def lifespan(_app: FastAPI):
    dbm.init_db()
    yield


app = FastAPI(
    title="PassportSafe API",
    version="2.0.0",
    description="Analyse des itinéraires aériens selon le passeport (visas de transit, escales, entrée), suivi des prix, prédiction « acheter ou attendre » et alertes Telegram.",
    lifespan=lifespan,
    dependencies=[Depends(langue.choisir)],
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("CORS_ORIGINS", "http://localhost:5173").split(","),
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["*"],
)


def get_db():
    db = dbm.session()
    try:
        yield db
    finally:
        db.close()


def require_job_secret(x_job_secret: str | None = Header(None)):
    secret = os.environ.get("JOB_SECRET")
    if not secret:
        raise HTTPException(503, "JOB_SECRET non configuré sur le serveur")
    if not x_job_secret or not hmac.compare_digest(x_job_secret, secret):
        raise HTTPException(401, "Secret invalide")


@app.get("/api/health")
def health():
    return {"status": "ok", "rules_as_of": ds.transit_rules()["as_of"]}


@app.get("/api/meta")
def meta():
    countries = sorted(({"code": c, "name": n} for c, n in ds.countries().items() if c in ds.passports()), key=lambda x: x["name"])
    return {
        "countries": countries,
        "documents": [{"code": k, "label": v} for k, v in t(DOCUMENT_TAGS, DOCUMENT_TAGS_EN).items()],
        "rules_as_of": ds.transit_rules()["as_of"],
        "disclaimer": ds.transit_rules()["disclaimer"],
        "budget_destinations": sorted(ds.budget_presets()["destinations"]),
        "provider": available_provider_name(),
        "live_prices": available_provider_name() == "google_flights" or os.environ.get("DUFFEL_ACCESS_TOKEN", "").startswith("duffel_live"),
        "telegram": telegram.enabled(),
        "max_active_watches": MAX_ACTIVE_WATCHES,
    }


# Aéroports fermés ou sans vols de ligne, encore présents dans le jeu de données : un billet n'y mène pas.
WITHOUT_AIRLINES = {"ISL", "DKR", "TXL", "THF", "SXF", "PNH", "LBG"}
# À ville égale, l'aéroport principal vient d'abord.
HUBS = {"IST", "CDG", "LHR", "JFK", "FCO", "MXP", "BER", "DSS", "NRT", "GRU", "YUL", "IAD", "ORD", "DOH", "DXB", "ICN", "PEK", "PVG", "BKK", "JNB", "LAD", "MAD", "AMS"}


def airport_rank(code: str, city: str, name: str) -> tuple[int, int]:
    """Pour trier des aéroports du même nom : les grands, puis ceux qui portent le nom de la ville, puis les aérodromes."""
    return (0 if code in HUBS else 1, 0 if "international" in name or city in name else 1)


def _fold(text: str) -> str:
    """Sans accents ni majuscules : « athenes » trouve Athènes."""
    return "".join(c for c in unicodedata.normalize("NFKD", text.lower()) if not unicodedata.combining(c))


@app.get("/api/airports")
def search_airports(q: str = Query(..., min_length=2, max_length=40), limit: int = Query(8, le=20)):
    q_low = _fold(q)
    results = []
    for code, ap in ds.airports().items():
        if code in WITHOUT_AIRLINES and code.lower() != q_low:
            continue
        score = None
        if code.lower() == q_low:
            score = 0
        elif _fold(ap["city"]).startswith(q_low):
            score = 1
        elif q_low in _fold(ap["name"]) or q_low in _fold(ap["city"]):
            score = 2
        if score is not None:
            results.append((score, code, ap))
    results.sort(key=lambda r: (r[0], *airport_rank(r[1], _fold(r[2]["city"]), _fold(r[2]["name"])), r[2]["city"]))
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
async def search(req: SearchRequest, hide_risky: bool = False, db=Depends(get_db)):
    try:
        provider, result, cached = await search_service.search(db, req)
    except ProviderError as exc:
        raise HTTPException(400, str(exc)) from exc
    rates = await eur_rates()
    results = []
    for it in result.itineraries:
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
    return {
        "provider": provider.name,
        "live_prices": provider.live_prices,
        "cached": cached,
        "count": len(results),
        "results": results,
        "insights": result.insights.as_dict() if result.insights else None,
    }


# --------------------------------------------------------------------------- suivis de prix


def _watch_or_404(db, token: str) -> dbm.Watch:
    w = dbm.get_watch(db, token)
    if w is None:
        raise HTTPException(404, t("Suivi introuvable", "Watch not found"))
    return w


@app.post("/api/watches", status_code=201)
async def create_watch(req: WatchCreate, db=Depends(get_db)):
    from sqlalchemy import func, select

    if date.fromisoformat(req.outbound_date) <= date.today():
        raise HTTPException(422, t("La date de départ doit être dans le futur.", "The departure date must be in the future."))
    active = db.scalar(select(func.count()).select_from(dbm.Watch).where(dbm.Watch.active.is_(True)))
    if active >= MAX_ACTIVE_WATCHES:
        raise HTTPException(
            429,
            t(
                f"Nombre maximal de suivis actifs atteint ({MAX_ACTIVE_WATCHES}) pour rester dans le quota gratuit de recherches.",
                f"Maximum number of active watches reached ({MAX_ACTIVE_WATCHES}), to stay within the free search quota.",
            ),
        )
    for code in (req.origin, req.destination):
        if ds.airport(code) is None:
            raise HTTPException(422, t(f"Code aéroport inconnu : {code}", f"Unknown airport code: {code}"))
    w = dbm.Watch(
        origin=req.origin,
        destination=req.destination,
        outbound_date=req.outbound_date,
        return_date=req.return_date,
        currency=req.currency,
        passport=req.profile.passport,
        residence=req.profile.residence,
        documents=req.profile.documents,
        target_price=req.target_price,
        only_safe=req.only_safe,
        langue=langue.courante(),
    )
    db.add(w)
    db.commit()
    error = None
    try:
        await tracking.check_watch(db, w)
    except ProviderError as exc:
        error = str(exc)
    view = tracking.watch_view(db, w)
    view["first_check_error"] = error
    return view


@app.get("/api/watches/{token}")
def get_watch(token: str, db=Depends(get_db)):
    return tracking.watch_view(db, _watch_or_404(db, token))


@app.patch("/api/watches/{token}")
def update_watch(token: str, req: WatchUpdate, db=Depends(get_db)):
    w = _watch_or_404(db, token)
    if "target_price" in req.model_fields_set:
        w.target_price = req.target_price
    if req.active is not None:
        w.active = req.active
    if req.only_safe is not None:
        w.only_safe = req.only_safe
    db.commit()
    return tracking.watch_view(db, w)


@app.delete("/api/watches/{token}", status_code=204)
def delete_watch(token: str, db=Depends(get_db)):
    db.delete(_watch_or_404(db, token))
    db.commit()


@app.post("/api/watches/{token}/check")
async def check_now(token: str, db=Depends(get_db)):
    w = _watch_or_404(db, token)
    if w.last_checked_at and dbm.utcnow() - w.last_checked_at < timedelta(hours=MANUAL_CHECK_HOURS):
        raise HTTPException(
            429,
            t(
                f"Dernier relevé il y a moins de {MANUAL_CHECK_HOURS:g} h : le suivi se met à jour automatiquement chaque jour.",
                f"Last checked less than {MANUAL_CHECK_HOURS:g} h ago: the watch updates by itself every day.",
            ),
        )
    try:
        await tracking.check_watch(db, w)
    except ProviderError as exc:
        raise HTTPException(400, str(exc)) from exc
    return tracking.watch_view(db, w)


@app.get("/api/model")
def model_info(db=Depends(get_db)):
    m = predict.latest_model(db)
    usage = dbm.usage_this_month(db, "google_flights")
    base = {"search_usage_this_month": usage, "search_monthly_limit": search_service.monthly_limit("google_flights")}
    if m is None:
        return {**base, "trained": False}
    return {**base, "trained": True, "trained_at": m.trained_at.isoformat(), "n_samples": m.n_samples, "metrics": m.metrics}


# --------------------------------------------------------------------------- tâches planifiées (GitHub Actions)


@app.post("/api/jobs/collect", dependencies=[Depends(require_job_secret)])
async def job_collect(db=Depends(get_db)):
    summary = await tracking.run_collection(db)
    latest = predict.latest_model(db)
    if latest is None or dbm.utcnow() - latest.trained_at > timedelta(days=7):
        summary["training"] = predict.train(db)
    return summary


@app.post("/api/jobs/train", dependencies=[Depends(require_job_secret)])
def job_train(db=Depends(get_db)):
    return predict.train(db)


@app.post("/api/jobs/telegram-setup", dependencies=[Depends(require_job_secret)])
async def job_telegram_setup():
    base_url = os.environ.get("APP_URL")
    secret = os.environ.get("TELEGRAM_WEBHOOK_SECRET")
    if not (telegram.enabled() and base_url and secret):
        raise HTTPException(503, "TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET et APP_URL sont nécessaires")
    res = await telegram.call("setWebhook", {"url": f"{base_url.rstrip('/')}/api/telegram/webhook", "secret_token": secret, "allowed_updates": ["message"]})
    await telegram.call(
        "setMyCommands",
        {"commands": [{"command": "suivis", "description": "Voir mes suivis"}, {"command": "stop", "description": "Arrêter un suivi"}, {"command": "aide", "description": "Aide"}]},
    )
    await telegram.call(
        "setMyCommands",
        {
            "commands": [{"command": "watches", "description": "See my watches"}, {"command": "stop", "description": "Stop a watch"}, {"command": "help", "description": "Help"}],
            "language_code": "en",
        },
    )
    return res


@app.post("/api/telegram/webhook")
async def telegram_webhook(request: Request, x_telegram_bot_api_secret_token: str | None = Header(None), db=Depends(get_db)):
    secret = os.environ.get("TELEGRAM_WEBHOOK_SECRET")
    if not secret or not x_telegram_bot_api_secret_token or not hmac.compare_digest(x_telegram_bot_api_secret_token, secret):
        raise HTTPException(401, "Secret invalide")
    await telegram.handle_update(db, await request.json())
    return {"ok": True}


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
        # La page est revérifiée à chaque visite : une nouvelle version se voit tout de suite.
        return FileResponse(STATIC_DIR / "index.html", headers={"Cache-Control": "no-cache"})
