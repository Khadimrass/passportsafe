"""Escale en Espagne : les consulats ne publient pas tous la même liste (relue le 28 décembre 2026)."""

import pytest
from fastapi.testclient import TestClient

from app.main import app
from tests.test_langue import itineraire

client = TestClient(app)


def madrid(passeport: str, **profil) -> dict:
    corps = itineraire("MAD", passport=passeport, residence=None, **profil)
    return client.post("/api/analyze", json=corps).json()["journeys"][0]["transits"][0]


@pytest.mark.parametrize("passeport", ["SN", "TR", "EG", "NP", "RU", "IN"])
def test_pays_present_sur_une_partie_des_listes(passeport):
    controle = madrid(passeport)["checks"][0]
    assert controle["status"] == "likely"
    assert "consulat d'Espagne" in controle["detail"] and len(controle["sources"]) == 2


def test_pays_present_sur_toutes_les_listes():
    assert madrid("CI")["checks"][0]["status"] == "required"


def test_pays_absent_ou_dispense():
    assert madrid("GA")["checks"][0]["status"] == "ok"
    assert madrid("SN", documents=["us_visa"])["checks"][0]["status"] == "ok"
