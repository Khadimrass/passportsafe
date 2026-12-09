from datetime import datetime

from app.engine import analyze
from app.models import Itinerary, Journey, Profile, Segment, Status

SN = Profile(passport="SN", residence="TR")


def seg(o, d, dep=None, arr=None, carrier=None):
    return Segment(
        origin=o,
        destination=d,
        departure=datetime.fromisoformat(dep) if dep else None,
        arrival=datetime.fromisoformat(arr) if arr else None,
        carrier=carrier,
    )


def one_way(*segments, single_ticket=True):
    return Itinerary(journeys=[Journey(segments=list(segments), single_ticket=single_ticket)])


def transit_status(analysis, idx=0):
    return analysis.journeys[0].transits[idx].status


def test_ethiopian_via_addis_is_fine_for_senegal():
    a = analyze(SN, one_way(seg("IST", "ADD", "2027-05-24T23:55", "2027-05-25T04:00"), seg("ADD", "TNR", "2027-05-25T07:45", "2027-05-25T13:50")))
    assert transit_status(a) == Status.ok
    # Madagascar : visa à l'arrivée pour un passeport sénégalais.
    assert a.destination.status == Status.info
    assert a.status == Status.info


def test_layover_minutes_respect_time_zones():
    a = analyze(SN, one_way(seg("IST", "DXB", "2027-04-13T23:30", "2027-04-14T04:30"), seg("DXB", "TNR", "2027-04-14T06:30", "2027-04-14T12:00")))
    assert a.journeys[0].transits[0].layover_minutes == 120


def test_athens_transit_is_flagged_for_senegal():
    a = analyze(SN, one_way(seg("IST", "ATH"), seg("ATH", "ADD"), seg("ADD", "TNR")))
    # La liste nationale grecque n'est pas complète dans nos données : on alerte au lieu de dire OK.
    assert transit_status(a, 0) == Status.check
    assert a.status == Status.check


def test_paris_requires_atv_for_senegal():
    a = analyze(SN, one_way(seg("IST", "CDG"), seg("CDG", "TNR")))
    assert transit_status(a) == Status.required
    assert "france-visas" in a.journeys[0].transits[0].checks[0].sources[0]


def test_amsterdam_requires_atv_for_senegal():
    a = analyze(SN, one_way(seg("IST", "AMS"), seg("AMS", "NBO")))
    assert transit_status(a) == Status.required


def test_common_list_nationality_needs_atv_everywhere_in_schengen():
    ng = Profile(passport="NG")
    a = analyze(ng, one_way(seg("LOS", "LIS"), seg("LIS", "GRU")))
    assert transit_status(a) == Status.required


def test_schengen_visa_exempts_from_atv():
    p = Profile(passport="SN", documents=["schengen_visa"])
    a = analyze(p, one_way(seg("IST", "CDG"), seg("CDG", "TNR")))
    assert transit_status(a) == Status.ok


def test_us_visa_exempts_from_atv():
    p = Profile(passport="SN", documents=["us_visa"])
    a = analyze(p, one_way(seg("IST", "CDG"), seg("CDG", "TNR")))
    assert transit_status(a) == Status.ok


def test_visa_free_nationality_has_no_atv():
    a = analyze(Profile(passport="BR"), one_way(seg("GRU", "CDG"), seg("CDG", "TNR")))
    assert transit_status(a) == Status.ok


def test_germany_official_list_complete_means_ok_for_senegal():
    a = analyze(SN, one_way(seg("IST", "FRA"), seg("FRA", "JNB")))
    assert transit_status(a) == Status.ok


def test_german_airport_without_transit_area_requires_schengen_visa():
    a = analyze(SN, one_way(seg("IST", "STR"), seg("STR", "JFK")))
    assert transit_status(a) == Status.required


def test_entering_schengen_for_intra_schengen_flight():
    a = analyze(SN, one_way(seg("IST", "ATH"), seg("ATH", "CDG"), seg("CDG", "DSS")))
    assert transit_status(a, 0) == Status.required  # entrée dans l'espace Schengen à Athènes
    assert transit_status(a, 1) == Status.info  # déjà dans l'espace Schengen à Paris


def test_separate_tickets_force_landside_entry():
    a = analyze(SN, one_way(seg("IST", "DXB"), seg("DXB", "TNR"), single_ticket=False))
    t = a.journeys[0].transits[0]
    assert t.status == Status.action  # Émirats : e-Visa pour un passeport sénégalais
    assert "billets séparés" in t.checks[0].detail


def test_airport_change_is_detected():
    a = analyze(SN, one_way(seg("ADD", "IST"), seg("SAW", "DSS")))
    t = a.journeys[0].transits[0]
    assert t.change_airport is True
    assert t.status == Status.ok  # Turquie = pays de résidence


def test_very_long_layover_is_flagged():
    a = analyze(SN, one_way(seg("IST", "ADD", "2027-04-13T08:00", "2027-04-13T12:30"), seg("ADD", "TNR", "2027-04-14T08:10", "2027-04-14T13:50")))
    t = a.journeys[0].transits[0]
    assert t.layover_minutes == 19 * 60 + 40
    assert any("très longue" in c.title for c in t.checks)


def test_us_transit_needs_entry_visa():
    a = analyze(SN, one_way(seg("DSS", "JFK"), seg("JFK", "GRU")))
    assert transit_status(a) == Status.required


def test_uk_airside_transit_is_probably_restricted_for_visa_nationals():
    a = analyze(SN, one_way(seg("DSS", "LHR"), seg("LHR", "YUL")))
    assert transit_status(a) == Status.likely


def test_reunion_follows_french_atv_rules():
    a = analyze(SN, one_way(seg("DSS", "RUN"), seg("RUN", "TNR")))
    assert transit_status(a) == Status.required


def test_destination_requiring_visa():
    a = analyze(SN, one_way(seg("IST", "CDG")))
    assert a.destination.status == Status.required
    assert a.status == Status.required


def test_unknown_airport_raises():
    import pytest

    with pytest.raises(ValueError):
        analyze(SN, one_way(seg("IST", "QQQ")))
