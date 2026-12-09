import base64

import pytest

from app.gflights import GoogleFlightsError, decode_tfs, extract_tfs

# Lien réel de réservation : IST → ATH → ADD → TNR, retour TNR → ADD → IST.
BOOKING_TFS = (
    "CBwQAhqBARIKMjAyNy0xMC0zMCIfCgNJU1QSCjIwMjctMTAtMzAaA0FUSCoCQTMyAzk5MSIfCgNBVEgSCjIwMjctMTAtMzAaA0FERCoCRVQyAzc2NSIf"
    "CgNBREQSCjIwMjctMTAtMzAaA1ROUioCRVQyAzg4NWoHCAESA0lTVHIHCAESA1ROUhpgEgoyMDI3LTExLTAzIh8KA1ROUhIKMjAyNy0xMS0wMxoDQUREKgJF"
    "VDIDODUyIh8KA0FERBIKMjAyNy0xMS0wMxoDSVNUKgJFVDIDNzIwagcIARIDVE5ScgcIARIDSVNUQAFIAWoEEAEYAHABggELCP___________wGYAQE"
)

# Lien de recherche (sans vols choisis).
SEARCH_TFS = "CBwQAhoeEgoyMDI3LTA0LTEzagcIARIDSVNUcgcIARIDVE5SGh4SCjIwMjctMDQtMjBqBwgBEgNUTlJyBwgBEgNJU1RAAUgBcAGCAQsI____________AZgBAQ"


def test_decode_booking_link():
    it = decode_tfs(BOOKING_TFS)
    assert len(it.journeys) == 2
    out = it.journeys[0].segments
    assert [(s.origin, s.destination) for s in out] == [("IST", "ATH"), ("ATH", "ADD"), ("ADD", "TNR")]
    assert out[0].carrier == "A3" and out[0].flight_number == "991"
    assert out[0].date == "2027-10-30"
    assert [s.flight_number for s in it.journeys[1].segments] == ["852", "720"]


def test_decode_search_link_has_no_connections():
    it = decode_tfs(SEARCH_TFS)
    assert [(j.segments[0].origin, j.segments[0].destination) for j in it.journeys] == [("IST", "TNR"), ("TNR", "IST")]
    assert "recherche" in it.note


def test_extract_tfs_from_url():
    url = f"https://www.google.com/travel/flights/booking?tfs={BOOKING_TFS}&tfu=abc"
    assert extract_tfs(url) == BOOKING_TFS


def test_rejects_other_hosts():
    with pytest.raises(GoogleFlightsError):
        extract_tfs("https://example.com/?tfs=abc")


def test_rejects_garbage():
    with pytest.raises(GoogleFlightsError):
        decode_tfs(base64.urlsafe_b64encode(b"\x07\x07\x07").decode())
