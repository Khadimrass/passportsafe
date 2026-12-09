import pytest
from fastapi.testclient import TestClient

from app import rates
from app.main import app
from tests.test_gflights import BOOKING_TFS

client = TestClient(app)
PROFILE = {"passport": "SN", "residence": "TR", "documents": []}


@pytest.fixture(autouse=True)
def offline_rates(monkeypatch):
    """Pas de réseau dans les tests : taux de secours."""

    async def fake():
        data = {"base": "EUR", "date": "test", "rates": dict(rates.FALLBACK["rates"]), "live": False}
        data["rates"].update(rates.PEGGED_TO_EUR)
        return data

    monkeypatch.setattr("app.main.eur_rates", fake)


def test_health():
    assert client.get("/api/health").json()["status"] == "ok"


def test_meta_lists_countries_in_french():
    meta = client.get("/api/meta").json()
    names = {c["code"]: c["name"] for c in meta["countries"]}
    assert names["SN"] == "Sénégal"
    assert meta["provider"] == "demo"


def test_airport_search():
    res = client.get("/api/airports", params={"q": "antananarivo"}).json()
    assert res[0]["code"] == "TNR"


def test_analyze_google_flights_link():
    url = f"https://www.google.com/travel/flights/booking?tfs={BOOKING_TFS}"
    res = client.post("/api/analyze/google-flights", json={"profile": PROFILE, "url": url})
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "check"
    assert body["journeys"][0]["transits"][0]["airport"] == "ATH"


def test_analyze_bad_link():
    res = client.post("/api/analyze/google-flights", json={"profile": PROFILE, "url": "https://example.com"})
    assert res.status_code == 422


def test_demo_search_sorted_and_filtered():
    req = {"profile": PROFILE, "origin": "IST", "destination": "TNR", "departure_date": "2027-04-12", "currency": "TRY"}
    all_res = client.post("/api/search", json=req).json()
    assert all_res["count"] == 9 and all_res["live_prices"] is False
    prices = [r["price"] for r in all_res["results"]]
    assert prices == sorted(prices)
    safe = client.post("/api/search", params={"hide_risky": True}, json=req).json()
    assert safe["count"] < all_res["count"]
    # Le vol via Paris (VTA requis pour un Sénégalais) doit être retiré.
    assert all("CDG" not in [t["airport"] for t in r["journeys"][0]["transits"]] for r in safe["results"])


def test_demo_search_unknown_route():
    req = {"profile": PROFILE, "origin": "IST", "destination": "JFK", "departure_date": "2027-04-12"}
    assert client.post("/api/search", json=req).status_code == 400


def test_budget_madagascar():
    req = {"destination": "MG", "nights": 6, "flight_price": 48879, "flight_currency": "TRY", "target_currency": "TRY", "months_to_save": 5}
    body = client.post("/api/budget", json=req).json()
    assert body["currency"] == "TRY"
    assert body["total_eur"] > 900
    assert body["monthly_saving_target"] * 5 >= body["total_target"]


def test_budget_unknown_destination_needs_daily_budget():
    res = client.post("/api/budget", json={"destination": "JP", "nights": 5})
    assert res.status_code == 422
