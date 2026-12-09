"""Bot Telegram : liaison d'un suivi, commandes et alertes de baisse de prix.

Variables : TELEGRAM_BOT_TOKEN (fourni par @BotFather), TELEGRAM_BOT_USERNAME (sans @),
TELEGRAM_WEBHOOK_SECRET (chaîne aléatoire vérifiée sur chaque appel du webhook).
"""

from __future__ import annotations

import html
import os

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import datastore as ds
from . import db as dbm

API = "https://api.telegram.org/bot{token}/{method}"


def enabled() -> bool:
    return bool(os.environ.get("TELEGRAM_BOT_TOKEN"))


def bot_link(watch_token: str) -> str | None:
    username = os.environ.get("TELEGRAM_BOT_USERNAME")
    return f"https://t.me/{username}?start={watch_token}" if username else None


async def call(method: str, payload: dict) -> dict:
    token = os.environ.get("TELEGRAM_BOT_TOKEN")
    if not token:
        return {"ok": False, "description": "TELEGRAM_BOT_TOKEN manquant"}
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.post(API.format(token=token, method=method), json=payload)
    return resp.json()


async def send(chat_id: str | int, text: str) -> bool:
    res = await call("sendMessage", {"chat_id": chat_id, "text": text, "parse_mode": "HTML", "disable_web_page_preview": True})
    return bool(res.get("ok"))


def money(value: float | None, currency: str) -> str:
    if value is None:
        return "—"
    return f"{round(value):,}".replace(",", " ") + f" {currency}"


def watch_title(w: dbm.Watch) -> str:
    dates = w.outbound_date + (f" → {w.return_date}" if w.return_date else "")
    return f"{w.origin} → {w.destination} ({dates})"


HELP = (
    "Je t'alerte quand le prix d'un vol suivi sur PassportSafe baisse, en ne comptant que les vols "
    "possibles avec ton passeport.\n\n"
    "Pour lier un suivi : sur le site, ouvre ton suivi et clique sur « Recevoir les alertes sur Telegram ».\n\n"
    "/suivis : voir tes suivis\n/stop &lt;numéro&gt; : arrêter un suivi\n/aide : cette aide"
)


async def handle_update(db: Session, update: dict) -> None:
    message = update.get("message") or {}
    chat_id = (message.get("chat") or {}).get("id")
    text = (message.get("text") or "").strip()
    if not chat_id or not text.startswith("/"):
        return
    command, _, arg = text.partition(" ")
    command = command.split("@")[0].lower()
    arg = arg.strip()

    if command == "/start" and arg:
        watch = dbm.get_watch(db, arg)
        if watch is None:
            await send(chat_id, "Ce lien de suivi n'existe plus. Crée un nouveau suivi sur le site.")
            return
        watch.telegram_chat_id = str(chat_id)
        db.commit()
        await send(chat_id, f"✅ Alertes activées pour <b>{html.escape(watch_title(watch))}</b> (suivi n° {watch.id}).\n\n{HELP}")
        return

    if command in ("/start", "/aide", "/help"):
        await send(chat_id, HELP)
        return

    if command == "/suivis":
        watches = db.scalars(select(dbm.Watch).where(dbm.Watch.telegram_chat_id == str(chat_id), dbm.Watch.active.is_(True))).all()
        if not watches:
            await send(chat_id, "Aucun suivi lié à ce compte Telegram.")
            return
        lines = []
        for w in watches:
            last = w.snapshots[-1] if w.snapshots else None
            price = last.cheapest_safe_price if (last and w.only_safe) else (last.cheapest_price if last else None)
            lines.append(f"n° {w.id} : {html.escape(watch_title(w))}, dernier prix {money(price, w.currency)}")
        await send(chat_id, "\n".join(lines))
        return

    if command == "/stop":
        if not arg.isdigit():
            await send(chat_id, "Indique le numéro du suivi, par exemple : /stop 3")
            return
        watch = db.get(dbm.Watch, int(arg))
        if watch is None or watch.telegram_chat_id != str(chat_id):
            await send(chat_id, "Suivi introuvable pour ce compte.")
            return
        watch.active = False
        db.commit()
        await send(chat_id, f"Suivi n° {watch.id} arrêté.")
        return

    await send(chat_id, "Commande inconnue. " + HELP)


def alert_text(w: dbm.Watch, price: float, reason: str, decision_label: str | None, url: str, best: dict | None) -> str:
    dest = ds.country_name(ds.airport_country(w.destination))
    lines = [
        f"✈️ <b>{html.escape(watch_title(w))}</b>",
        f"{html.escape(reason)}",
        f"Prix : <b>{money(price, w.currency)}</b>" + (" (vols sans visa de transit)" if w.only_safe else ""),
    ]
    if best:
        lines.append(f"Trajet : {html.escape(best.get('route', ''))}, {html.escape(best.get('carriers', ''))}")
    if decision_label:
        lines.append(f"Conseil : <b>{html.escape(decision_label)}</b>")
    lines.append(f"Destination : {html.escape(dest)}")
    lines.append(f'<a href="{html.escape(url)}">Voir sur Google Flights</a>')
    return "\n".join(lines)
