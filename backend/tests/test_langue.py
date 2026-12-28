"""L'anglais ne garde aucun mot français, et les deux langues rendent les mêmes verdicts."""

import json
import re

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect, text

from app import datastore as ds
from app import db as dbm
from app import langue, predict, tracking
from app.main import app
from tests.test_api import PROFILE, offline_rates  # noqa: F401
from tests.test_gflights import BOOKING_TFS
from tests.test_tracking import FUTURE, FUTURE_RET, create, fake, sent  # noqa: F401

client = TestClient(app)
EN = {"langue": "en"}
FRANCAIS = re.compile(
    r"\b(le|la|les|des|du|une|pour|dans|sur|jours?|sans|pays|escales?|visa de|requis|avec|ou|et|est|vol|vols|séjour|entrée|prix|retour|trajet)\b| [:;?!]|\b[ldnj]['’]\w", re.I
)


def textes(x) -> list[str]:
    if isinstance(x, dict):
        return [s for v in x.values() for s in textes(v)]
    if isinstance(x, list):
        return [s for v in x for s in textes(v)]
    return [x] if isinstance(x, str) and not x.startswith("http") and not x.isupper() else []


def francais(x) -> list[str]:
    return [s for s in textes(x) if FRANCAIS.search(s)]


def itineraire(escale: str, **profil) -> dict:
    segments = [
        {"origin": "IST", "destination": escale, "departure": "2027-05-24T23:00", "arrival": "2027-05-25T02:00"},
        {"origin": escale, "destination": "TNR", "departure": "2027-05-25T22:00", "arrival": "2027-05-26T09:00"},
    ]
    return {"profile": {**PROFILE, **profil}, "itinerary": {"journeys": [{"segments": segments}]}}


@pytest.mark.parametrize("profil", [{}, {"passport": "TR"}, {"passport": "RU"}, {"passport": "NG", "residence": "FR"}, {"documents": ["us_visa"]}])
def test_memes_verdicts_dans_les_deux_langues(profil):
    for escale in ("CDG", "AMS", "MAD", "FRA", "STR", "HAM", "LHR", "JFK", "YYZ", "SYD", "AKL", "RUN", "ADD", "ATH", "VIE"):
        corps = itineraire(escale, **profil)
        fr = client.post("/api/analyze", json=corps).json()
        en = client.post("/api/analyze", params=EN, json=corps).json()
        assert [c["status"] for c in fr["checks"]] == [c["status"] for c in en["checks"]], escale
        assert francais(en) == [], escale


def test_chaque_texte_des_regles_est_traduit():
    traduits = json.loads((ds.RULES_DIR / "en.json").read_text(encoding="utf-8"))
    for nom in ("transit_rules.json", "budget_presets.json"):
        regles = json.loads((ds.RULES_DIR / nom).read_text(encoding="utf-8"))
        assert [s for s in textes(regles) if " " in s and s not in traduits] == []


def test_les_reponses_en_anglais():
    q = {"profile": PROFILE, "origin": "IST", "destination": "TNR", "departure_date": "2027-04-12", "currency": "TRY"}
    budget = {"destination": "MG", "nights": 6, "flight_price": 48879, "flight_currency": "TRY", "target_currency": "TRY"}
    lien = {"profile": PROFILE, "url": f"https://www.google.com/travel/flights/booking?tfs={BOOKING_TFS}"}
    reponses = {
        "meta": client.get("/api/meta", params=EN),
        "recherche": client.post("/api/search", params=EN, json=q),
        "budget": client.post("/api/budget", params=EN, json=budget),
        "lien": client.post("/api/analyze/google-flights", params=EN, json=lien),
        "mauvais lien": client.post("/api/analyze/google-flights", params=EN, json={**lien, "url": "https://example.com"}),
        "autre route": client.post("/api/search", params=EN, json={**q, "destination": "JFK"}),
        "suivi": client.get("/api/watches/inconnu", params=EN),
    }
    assert {k: francais(r.json()) for k, r in reponses.items() if francais(r.json())} == {}
    assert client.get("/api/meta", params={"langue": "xx"}).status_code == 422


def test_recherche_d_aeroport_sans_accent():
    assert client.get("/api/airports", params={"q": "athenes"}).json()[0]["city"] == "Athènes"
    assert client.get("/api/airports", params={"q": "athens", **EN}).json()[0]["city"] == "Athens"


def test_une_recherche_gardee_change_de_langue(fake):  # noqa: F811
    q = {"profile": PROFILE, "origin": "IST", "destination": "TNR", "departure_date": FUTURE, "return_date": FUTURE_RET}
    fr = client.post("/api/search", json=q).json()
    en = client.post("/api/search", params=EN, json=q).json()
    assert en["cached"] is True and fake.calls == 1
    assert francais(en) == [] and francais(fr) != []


def test_l_alerte_part_dans_la_langue_du_suivi(fake, sent, db):  # noqa: F811
    corps = {"profile": PROFILE, "origin": "IST", "destination": "TNR", "outbound_date": FUTURE, "currency": "TRY", "target_price": 50000}
    w = client.post("/api/watches", params=EN, json=corps).json()
    assert francais(w["recommendation"]) == []
    suivi = dbm.get_watch(db, w["token"])
    assert suivi.langue == "en"
    suivi.telegram_chat_id, suivi.last_alert_price = "42", None
    db.commit()
    import asyncio

    asyncio.run(tracking.check_watch(db, suivi, use_cache=False))  # hors de toute requête, comme la tâche quotidienne
    message = sent[-1][1]
    assert "below your target price (50,000 TRY)" in message and "See on Google Flights" in message and "hl=en" in message
    assert langue.courante() == "fr"


def test_le_bot_repond_dans_la_langue_du_suivi(fake, sent, monkeypatch):  # noqa: F811
    monkeypatch.setenv("TELEGRAM_WEBHOOK_SECRET", "hook")

    def ecrire(texte, chat=7, **expediteur):
        message = {"chat": {"id": chat}, "text": texte, **({"from": expediteur} if expediteur else {})}
        assert client.post("/api/telegram/webhook", json={"message": message}, headers={"X-Telegram-Bot-Api-Secret-Token": "hook"}).status_code == 200
        return sent[-1][1]

    assert ecrire("/help", language_code="de").startswith("I alert you")
    assert ecrire("/aide", language_code="fr").startswith("Je t'alerte")
    create()
    w = client.post("/api/watches", params=EN, json={"profile": PROFILE, "origin": "IST", "destination": "TNR", "outbound_date": FUTURE, "currency": "TRY"}).json()
    assert "Alerts are on" in ecrire(f"/start {w['token']}", language_code="fr")
    assert "last price" in ecrire("/watches", language_code="fr")


def test_conseils_en_anglais():
    with langue.dans("en"):
        for args in ((50000, 10, "high", None, None), (1, 90, "low", None, None), (1, 90, "high", None, None), (1, 90, None, None, -0.1), (1, 90, None, None, None)):
            rec = predict.rules_recommendation(*args)
            assert francais([rec.label, rec.reasons]) == []


def test_une_ancienne_base_recoit_la_colonne_langue():
    moteur = create_engine("sqlite://")
    with moteur.begin() as c:
        c.execute(text("CREATE TABLE watches (id INTEGER PRIMARY KEY, token VARCHAR(40))"))
        c.execute(text("INSERT INTO watches (token) VALUES ('ancien')"))
    dbm._add_missing_columns(moteur)
    dbm._add_missing_columns(moteur)  # sans effet la deuxième fois
    assert "langue" in {c["name"] for c in inspect(moteur).get_columns("watches")}
    with moteur.connect() as c:
        assert c.execute(text("SELECT langue FROM watches")).scalar() == "fr"
