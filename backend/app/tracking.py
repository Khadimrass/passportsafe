"""Suivi des prix : relevé d'un suivi, historique, recommandation et alertes."""

from __future__ import annotations

import os
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from . import db as dbm
from . import predict, search_service, telegram
from .engine import analyze
from .gflights import encode_search_url
from .langue import dans, t
from .models import Profile, SearchRequest, Status

SAFE_STATUSES = {Status.ok, Status.info, Status.action}
MIN_HOURS_BETWEEN_CHECKS = float(os.environ.get("MIN_HOURS_BETWEEN_CHECKS", "20"))
MAX_CHECKS_PER_RUN = int(os.environ.get("MAX_CHECKS_PER_RUN", "7"))


def profile_of(w: dbm.Watch) -> Profile:
    return Profile(passport=w.passport, residence=w.residence, documents=list(w.documents or []))


def _summary(analysis) -> dict:
    j = analysis.journeys[0]
    stops = [s.origin for s in j.segments] + [j.segments[-1].destination]
    carriers = sorted({s.carrier_name for s in j.segments if s.carrier_name})
    return {"price": analysis.price, "route": " → ".join(stops), "carriers": " + ".join(carriers), "status": analysis.status.value}


def _upsert_point(db: Session, key: str, departure: str, day: str, price: float, source: str, existing: dict) -> None:
    row = existing.get((day, source))
    if row is None:
        row = dbm.PricePoint(route_key=key, departure_date=departure, observed_on=day, price=price, source=source)
        db.add(row)
        existing[(day, source)] = row
    elif price < row.price:
        row.price = price


def route_series(db: Session, key: str) -> list[tuple[date, float]]:
    points = db.scalars(select(dbm.PricePoint).where(dbm.PricePoint.route_key == key)).all()
    return predict.daily_series([(p.observed_on, p.price) for p in points])


async def check_watch(db: Session, w: dbm.Watch, use_cache: bool = True) -> dbm.Snapshot:
    req = SearchRequest(
        profile=profile_of(w),
        origin=w.origin,
        destination=w.destination,
        departure_date=w.outbound_date,
        return_date=w.return_date,
        currency=w.currency,
    )
    provider, result, _cached = await search_service.search(db, req, use_cache=use_cache)

    analyses = []
    for it in result.itineraries:
        try:
            analyses.append(analyze(req.profile, it))
        except ValueError:
            continue
    priced = [a for a in analyses if a.price is not None]
    safe = [a for a in priced if a.status in SAFE_STATUSES]
    cheapest = min(priced, key=lambda a: a.price, default=None)
    cheapest_safe = min(safe, key=lambda a: a.price, default=None)
    tracked = cheapest_safe if w.only_safe else cheapest
    insights = result.insights

    # Historique : uniquement des prix réels (pas les données de démo ni le mode test de Duffel).
    if provider.live_prices:
        existing = {(p.observed_on, p.source): p for p in db.scalars(select(dbm.PricePoint).where(dbm.PricePoint.route_key == w.route_key))}
        if insights:
            for ts, price in insights.history:
                day = datetime.fromtimestamp(ts, UTC).date().isoformat()
                _upsert_point(db, w.route_key, w.outbound_date, day, price, "google", existing)
        if tracked is not None:
            _upsert_point(db, w.route_key, w.outbound_date, dbm.utcnow().date().isoformat(), tracked.price, "snapshot", existing)
        db.flush()

    series = route_series(db, w.route_key)
    rec = predict.recommend(
        db,
        series,
        date.fromisoformat(w.outbound_date),
        insights.price_level if insights else None,
        insights.typical_low if insights else None,
    )

    snap = dbm.Snapshot(
        watch=w,
        provider=provider.name,
        total_count=len(priced),
        safe_count=len(safe),
        cheapest_price=cheapest.price if cheapest else None,
        cheapest_safe_price=cheapest_safe.price if cheapest_safe else None,
        best_safe=_summary(cheapest_safe) if cheapest_safe else None,
        price_level=insights.price_level if insights else None,
        typical_low=insights.typical_low if insights else None,
        typical_high=insights.typical_high if insights else None,
        decision=rec.decision if rec else None,
        confidence=rec.confidence if rec else None,
    )
    db.add(snap)
    w.last_checked_at = dbm.utcnow()

    if tracked is not None:
        await maybe_alert(w, tracked.price, rec, snap.best_safe if w.only_safe else _summary(tracked))
    w.last_decision = rec.decision if rec else w.last_decision
    db.commit()
    return snap


def alert_reason(w: dbm.Watch, price: float, decision: str | None) -> str | None:
    if w.target_price is not None and price <= w.target_price and (w.last_alert_price is None or price < w.last_alert_price * 0.99):
        goal = telegram.money(w.target_price, w.currency)
        return t(f"Le prix passe sous ton prix cible ({goal}).", f"The price is now below your target price ({goal}).")
    if w.last_alert_price is not None and price <= w.last_alert_price * 0.95:
        drop = round((1 - price / w.last_alert_price) * 100)
        return t(f"Baisse de {drop} % depuis la dernière alerte.", f"Down {drop}% since the last alert.")
    if decision == "buy" and w.last_decision not in (None, "buy"):
        return t("Le conseil passe à « Acheter maintenant ».", 'The advice is now "Buy now".')
    return None


async def maybe_alert(w: dbm.Watch, price: float, rec, best: dict | None) -> bool:
    """L'alerte part dans la langue du suivi, même quand le relevé est lancé par la tâche quotidienne."""
    with dans("en" if w.langue == "en" else "fr"):
        return await _maybe_alert(w, price, rec, best)


async def _maybe_alert(w: dbm.Watch, price: float, rec, best: dict | None) -> bool:
    reason = alert_reason(w, price, rec.decision if rec else None)
    if w.last_alert_price is None:
        w.last_alert_price = price  # prix de référence pour les prochaines baisses
    if not reason or not w.telegram_chat_id or not telegram.enabled():
        return False
    url = encode_search_url(w.origin, w.destination, w.outbound_date, w.return_date, w.currency)
    ok = await telegram.send(w.telegram_chat_id, telegram.alert_text(w, price, reason, predict.label(rec.decision) if rec else None, url, best))
    if ok:
        w.last_alert_price = price
    return ok


async def run_collection(db: Session, max_checks: int = MAX_CHECKS_PER_RUN, min_hours: float = MIN_HOURS_BETWEEN_CHECKS) -> dict:
    today = dbm.utcnow().date().isoformat()
    expired = db.scalars(select(dbm.Watch).where(dbm.Watch.active.is_(True), dbm.Watch.outbound_date < today)).all()
    for w in expired:
        w.active = False
    db.commit()

    threshold = dbm.utcnow() - timedelta(hours=min_hours)
    due = db.scalars(
        select(dbm.Watch)
        .where(dbm.Watch.active.is_(True))
        .where((dbm.Watch.last_checked_at.is_(None)) | (dbm.Watch.last_checked_at < threshold))
        .order_by(dbm.Watch.last_checked_at.is_not(None), dbm.Watch.last_checked_at)
        .limit(max_checks)
    ).all()
    done, errors = [], []
    for w in due:
        try:
            snap = await check_watch(db, w, use_cache=False)
            done.append({"watch": w.id, "price": snap.cheapest_safe_price if w.only_safe else snap.cheapest_price, "decision": snap.decision})
        except Exception as exc:  # noqa: BLE001 — un suivi en échec ne doit pas bloquer les autres
            db.rollback()
            errors.append({"watch": w.id, "error": str(exc)})
    return {"checked": done, "errors": errors, "expired": len(expired)}


def watch_view(db: Session, w: dbm.Watch) -> dict:
    snaps = list(w.snapshots)
    last = snaps[-1] if snaps else None
    series = route_series(db, w.route_key)
    rec = None
    if series:
        rec = predict.recommend(db, series, date.fromisoformat(w.outbound_date), last.price_level if last else None, last.typical_low if last else None)
    return {
        "token": w.token,
        "id": w.id,
        "origin": w.origin,
        "destination": w.destination,
        "outbound_date": w.outbound_date,
        "return_date": w.return_date,
        "currency": w.currency,
        "target_price": w.target_price,
        "only_safe": w.only_safe,
        "active": w.active,
        "created_at": w.created_at.isoformat(),
        "last_checked_at": w.last_checked_at.isoformat() if w.last_checked_at else None,
        "telegram_linked": bool(w.telegram_chat_id),
        "telegram_link": telegram.bot_link(w.token),
        "google_flights_url": encode_search_url(w.origin, w.destination, w.outbound_date, w.return_date, w.currency),
        "latest": snapshot_view(last) if last else None,
        "snapshots": [snapshot_view(s) for s in snaps[-60:]],
        "history": [[d.isoformat(), p] for d, p in series],
        "recommendation": rec.as_dict() if rec else None,
    }


def snapshot_view(s: dbm.Snapshot) -> dict:
    return {
        "checked_at": s.checked_at.isoformat(),
        "provider": s.provider,
        "total_count": s.total_count,
        "safe_count": s.safe_count,
        "cheapest_price": s.cheapest_price,
        "cheapest_safe_price": s.cheapest_safe_price,
        "best_safe": s.best_safe,
        "price_level": s.price_level,
        "typical_low": s.typical_low,
        "typical_high": s.typical_high,
        "decision": s.decision,
    }
