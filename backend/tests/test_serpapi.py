import pytest

from app.providers.base import ProviderError
from app.providers.serpapi import parse_response
from tests.fixtures_serpapi import RESPONSE


def test_parse_flights_and_insights():
    res = parse_response(RESPONSE, "TRY")
    assert len(res.itineraries) == 2  # l'option sans vol est ignorée
    cheapest = res.itineraries[0]
    assert cheapest.price == 41000
    segs = res.itineraries[1].journeys[0].segments
    assert [(s.origin, s.destination) for s in segs] == [("IST", "ADD"), ("ADD", "TNR")]
    assert segs[0].carrier == "ET" and segs[0].flight_number == "721"
    assert segs[0].departure.hour == 23
    ins = res.insights
    assert ins.price_level == "typical"
    assert (ins.typical_low, ins.typical_high) == (42000, 56000)
    assert ins.history[0] == (1796000000, 52000.0)


def test_error_payload_raises():
    with pytest.raises(ProviderError):
        parse_response({"error": "Invalid API key"}, "TRY")
