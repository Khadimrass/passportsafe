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
from .langue import Langue, courante, dans, t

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
    n = f"{round(value):,}"
    return f"{n if courante() == 'en' else n.replace(',', ' ')} {currency}"


def watch_title(w: dbm.Watch) -> str:
    dates = w.outbound_date + (f" → {w.return_date}" if w.return_date else "")
    return f"{w.origin} → {w.destination} ({dates})"


HELP = (
    "Je t'alerte quand le prix d'un vol suivi sur PassportSafe baisse, en ne comptant que les vols "
    "possibles avec ton passeport.\n\n"
    "Pour lier un suivi : sur le site, ouvre ton suivi et clique sur « Recevoir les alertes sur Telegram ».\n\n"
    "/suivis : voir tes suivis\n/stop &lt;numéro&gt; : arrêter un suivi\n/aide : cette aide"
)


HELP_EN = (
    "I alert you when the price of a flight you follow on PassportSafe drops, counting only the flights "
    "possible with your passport.\n\n"
    'To link a price watch: on the site, open your watch and click "Get alerts on Telegram".\n\n'
    "/watches: see your watches\n/stop &lt;number&gt;: stop a watch\n/help: this help"
)


def _langue(db: Session, chat_id: str, message: dict) -> Langue:
    """La langue du dernier suivi lié, sinon celle de l'application Telegram du voyageur."""
    linked = db.scalar(select(dbm.Watch.langue).where(dbm.Watch.telegram_chat_id == chat_id).order_by(dbm.Watch.id.desc()).limit(1))
    if linked:
        return "en" if linked == "en" else "fr"
    code = (message.get("from") or {}).get("language_code") or "fr"
    return "fr" if code.startswith("fr") else "en"


async def handle_update(db: Session, update: dict) -> None:
    message = update.get("message") or {}
    chat_id = (message.get("chat") or {}).get("id")
    if chat_id:
        with dans(_langue(db, str(chat_id), message)):
            await _handle(db, update)


async def _handle(db: Session, update: dict) -> None:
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
            await send(chat_id, t("Ce lien de suivi n'existe plus. Crée un nouveau suivi sur le site.", "This watch link no longer exists. Create a new watch on the site."))
            return
        watch.telegram_chat_id = str(chat_id)
        db.commit()
        with dans("en" if watch.langue == "en" else "fr"):
            title = html.escape(watch_title(watch))
            done = t(f"✅ Alertes activées pour <b>{title}</b> (suivi n° {watch.id}).", f"✅ Alerts are on for <b>{title}</b> (watch no. {watch.id}).")
            await send(chat_id, f"{done}\n\n{t(HELP, HELP_EN)}")
        return

    if command in ("/start", "/aide", "/help"):
        await send(chat_id, t(HELP, HELP_EN))
        return

    if command in ("/suivis", "/watches"):
        watches = db.scalars(select(dbm.Watch).where(dbm.Watch.telegram_chat_id == str(chat_id), dbm.Watch.active.is_(True))).all()
        if not watches:
            await send(chat_id, t("Aucun suivi lié à ce compte Telegram.", "No watch linked to this Telegram account."))
            return
        lines = []
        for w in watches:
            last = w.snapshots[-1] if w.snapshots else None
            price = last.cheapest_safe_price if (last and w.only_safe) else (last.cheapest_price if last else None)
            lines.append(f"{t('n°', 'no.')} {w.id}{t(' : ', ': ')}{html.escape(watch_title(w))}, {t('dernier prix', 'last price')} {money(price, w.currency)}")
        await send(chat_id, "\n".join(lines))
        return

    if command == "/stop":
        if not arg.isdigit():
            await send(chat_id, t("Indique le numéro du suivi, par exemple : /stop 3", "Give the watch number, for example: /stop 3"))
            return
        watch = db.get(dbm.Watch, int(arg))
        if watch is None or watch.telegram_chat_id != str(chat_id):
            await send(chat_id, t("Suivi introuvable pour ce compte.", "Watch not found for this account."))
            return
        watch.active = False
        db.commit()
        await send(chat_id, t(f"Suivi n° {watch.id} arrêté.", f"Watch no. {watch.id} stopped."))
        return

    await send(chat_id, t("Commande inconnue. ", "Unknown command. ") + t(HELP, HELP_EN))


def alert_text(w: dbm.Watch, price: float, reason: str, decision_label: str | None, url: str, best: dict | None) -> str:
    dest = ds.country_name(ds.airport_country(w.destination))
    lines = [
        f"✈️ <b>{html.escape(watch_title(w))}</b>",
        f"{html.escape(reason)}",
        f"{t('Prix : ', 'Price: ')}<b>{money(price, w.currency)}</b>" + (t(" (vols sans visa de transit)", " (flights without a transit visa)") if w.only_safe else ""),
    ]
    if best:
        lines.append(f"{t('Trajet : ', 'Route: ')}{html.escape(best.get('route', ''))}, {html.escape(best.get('carriers', ''))}")
    if decision_label:
        lines.append(f"{t('Conseil : ', 'Advice: ')}<b>{html.escape(decision_label)}</b>")
    lines.append(f"Destination{t(' : ', ': ')}{html.escape(dest)}")
    lines.append(f'<a href="{html.escape(url)}">{t("Voir sur Google Flights", "See on Google Flights")}</a>')
    return "\n".join(lines)
