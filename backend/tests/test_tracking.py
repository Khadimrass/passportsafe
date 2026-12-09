import copy
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from app import db as dbm
from app import predict, telegram, tracking
from app.main import app
from app.providers.serpapi import parse_response
from tests.fixtures_serpapi import RESPONSE

client = TestClient(app)
PROFILE = {"passport": "SN", "residence": "TR", "documents": []}
FUTURE = (date.today() + timedelta(days=120)).isoformat()
FUTURE_RET = (date.today() + timedelta(days=127)).isoformat()


class FakeGoogle:
    name = "google_flights"
    live_prices = True

    def __init__(self):
        self.calls = 0
        self.factor = 1.0

    async def search(self, req):
        self.calls += 1
        data = copy.deepcopy(RESPONSE)
        for opt in data["best_flights"] + data["other_flights"]:
            opt["price"] = round(opt["price"] * self.factor)
        return parse_response(data, req.currency)


@pytest.fixture
def fake(monkeypatch):
    provider = FakeGoogle()
    monkeypatch.setattr("app.search_service.get_provider", lambda name="auto": provider)
    return provider


@pytest.fixture
def sent(monkeypatch):
    messages = []

    async def fake_send(chat_id, text):
        messages.append((chat_id, text))
        return True

    monkeypatch.setattr(telegram, "send", fake_send)
    monkeypatch.setattr(telegram, "enabled", lambda: True)
    return messages


def create(**extra):
    body = {"profile": PROFILE, "origin": "IST", "destination": "TNR", "outbound_date": FUTURE, "return_date": FUTURE_RET, "currency": "TRY", **extra}
    res = client.post("/api/watches", json=body)
    assert res.status_code == 201, res.text
    return res.json()


def test_create_watch_runs_first_check_and_keeps_only_safe_price(fake):
    w = create()
    latest = w["latest"]
    # Le vol via Paris (41 000) exige un visa de transit pour un passeport sénégalais : il est écarté.
    assert latest["cheapest_price"] == 41000
    assert latest["cheapest_safe_price"] == 48879
    assert latest["best_safe"]["route"] == "IST → ADD → TNR"
    assert latest["price_level"] == "typical"
    # Historique Google (3 jours) + relevé du jour.
    assert len(w["history"]) == 4
    assert w["recommendation"]["method"] == "rules"
    assert "google.com/travel/flights" in w["google_flights_url"]


def test_search_cache_saves_quota(fake, db):
    create()
    res = client.post("/api/search", json={"profile": PROFILE, "origin": "IST", "destination": "TNR", "departure_date": FUTURE, "return_date": FUTURE_RET})
    assert res.json()["cached"] is True
    assert fake.calls == 1
    assert dbm.usage_this_month(db, "google_flights") == 1


def test_monthly_quota_is_enforced(fake, monkeypatch):
    monkeypatch.setenv("SERPAPI_MONTHLY_LIMIT", "0")
    res = client.post("/api/search", json={"profile": PROFILE, "origin": "IST", "destination": "TNR", "departure_date": FUTURE})
    assert res.status_code == 400
    assert "Quota" in res.json()["detail"]


def test_target_price_alert_on_telegram(fake, sent, db):
    w = create(target_price=50000)
    watch = dbm.get_watch(db, w["token"])
    watch.telegram_chat_id = "42"
    watch.last_alert_price = None
    db.commit()
    import asyncio

    asyncio.run(tracking.check_watch(db, watch, use_cache=False))
    assert len(sent) == 1
    chat, text = sent[0]
    assert chat == "42" and "prix cible" in text and "48 879 TRY" in text


def test_drop_alert_after_five_percent(fake, sent, db):
    w = create()
    watch = dbm.get_watch(db, w["token"])
    watch.telegram_chat_id = "42"
    db.commit()
    import asyncio

    fake.factor = 0.9
    asyncio.run(tracking.check_watch(db, watch, use_cache=False))
    assert any("Baisse de 10 %" in t for _, t in sent)


def test_manual_check_is_rate_limited(fake):
    w = create()
    assert client.post(f"/api/watches/{w['token']}/check").status_code == 429


def test_watch_update_and_delete(fake):
    w = create()
    res = client.patch(f"/api/watches/{w['token']}", json={"target_price": 45000})
    assert res.json()["target_price"] == 45000
    assert client.delete(f"/api/watches/{w['token']}").status_code == 204
    assert client.get(f"/api/watches/{w['token']}").status_code == 404


def test_past_departure_is_rejected(fake):
    res = client.post("/api/watches", json={"profile": PROFILE, "origin": "IST", "destination": "TNR", "outbound_date": "2020-01-01"})
    assert res.status_code == 422


def test_jobs_require_secret(fake, monkeypatch):
    assert client.post("/api/jobs/collect").status_code == 503
    monkeypatch.setenv("JOB_SECRET", "s3cret")
    assert client.post("/api/jobs/collect", headers={"X-Job-Secret": "bad"}).status_code == 401
    create()
    with dbm.session() as s:
        for w in s.query(dbm.Watch):
            w.last_checked_at = None
        s.commit()
    res = client.post("/api/jobs/collect", headers={"X-Job-Secret": "s3cret"})
    assert res.status_code == 200
    body = res.json()
    assert len(body["checked"]) == 1 and body["errors"] == []
    assert body["training"]["trained"] is False  # pas encore assez de données


def test_telegram_start_links_chat(fake, sent, monkeypatch, db):
    monkeypatch.setenv("TELEGRAM_WEBHOOK_SECRET", "hook")
    w = create()
    update = {"message": {"chat": {"id": 777}, "text": f"/start {w['token']}"}}
    assert client.post("/api/telegram/webhook", json=update).status_code == 401
    res = client.post("/api/telegram/webhook", json=update, headers={"X-Telegram-Bot-Api-Secret-Token": "hook"})
    assert res.status_code == 200
    assert dbm.get_watch(db, w["token"]).telegram_chat_id == "777"
    assert "Alertes activées" in sent[-1][1]
    client.post("/api/telegram/webhook", json={"message": {"chat": {"id": 777}, "text": "/suivis"}}, headers={"X-Telegram-Bot-Api-Secret-Token": "hook"})
    assert "IST → TNR" in sent[-1][1]


def test_rules_recommendation_close_to_departure():
    rec = predict.rules_recommendation(50000, 10, "high", None, None)
    assert rec.decision == "buy"
