"""FOMC decisions robot: history integrity and the decision-day clock."""
import datetime as dt
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import fetch_fomc as F  # noqa: E402


def test_history_chains():
    prev = None
    for d, hi, lo, chg, uns in F.H:
        assert lo <= hi
        if prev is not None and d != "2008-12-16":   # 1% -> 0-0.25% range (Fed lists it as 75-100 bp)
            assert round((hi - prev) * 100) == chg, d
        prev = hi
    ds = [h[0] for h in F.H]
    assert ds == sorted(ds) and len(ds) == len(set(ds))


def test_known_points():
    by = {h[0]: h for h in F.H}
    assert by["2020-03-15"][3] == -100 and by["2020-03-15"][4] == 1
    assert by["2022-06-15"][3] == 75
    assert by["2026-12-09"][1:4] == (4.25, 4.00, 25)


def at(day, hh, mm):
    return dt.datetime.fromisoformat(f"{day}T{hh:02d}:{mm:02d}").replace(tzinfo=F.ET)


def test_clock():
    up = {"2027-01-27": 0}
    assert F.due({}, up, at("2027-01-27", 13, 59)) == []            # before the 2:00 pm statement
    assert F.due({}, up, at("2027-01-27", 14, 0)) == ["2027-01-27"]  # statement out, not on file
    assert F.due({"2027-01-27": {}}, up, at("2027-01-27", 14, 15)) == []
    assert F.due({}, up, at("2027-01-29", 9, 0)) == ["2027-01-27"]  # missed: keep trying for 10 days
    assert F.due({}, up, at("2027-02-10", 9, 0)) == []
