"""Zweig Breadth Thrust on NYSE issues (scripts/nyse_breadth.py). Fixture: daily counts back-filled Dec 29, 2026."""
import datetime as dt
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import fetch_mechanics as fm  # noqa: E402
import nyse_breadth as nb  # noqa: E402

H = json.loads((ROOT / "tests" / "fixtures" / "nyse_ad.json").read_text())


def upto(d):
    return {k: v for k, v in H.items() if k <= d}


def test_history_matches_the_record():
    ev = nb.zweig(H)["events"]
    assert [e["d"] for e in ev if e["st"] == "confirmed"] == ["2025-04-24"]
    assert [e["d"] for e in ev if e["st"] == "possible"] == ["2024-08-19"]       # near miss (low 0.402): flagged, never called
    assert not any(e["d"].startswith(("2024-07", "2026-")) for e in ev)          # the two false thrusts of the S&P 500 version


def test_december_2026_window():
    r = nb.zweig(H)
    assert abs(r["z"] - 0.58) < 0.01 and r["recent"] is None                     # Carson / StockCharts published 0.58
    assert r["armed"]["low"] == "2026-12-15" and r["armed"]["left"] == 2         # through Dec 30


def surge():
    h = upto("2026-12-28")
    h["2026-12-29"] = [2350, 200, 90]
    return h


def test_estimate_alone_never_confirms_or_scores():
    r = nb.zweig(surge())
    assert r["z"] > 0.615 and r["events"][-1]["st"] == "possible" and r["recent"] is None
    p = [x for x in fm.score_parts({"breadth": {"pct50": 52}, "zweig": r}) if x["k"] == "Breadth"][0]
    assert p["s"] == 0


def test_confirmation_covers_both_ends():
    day = {"2026-12-29": [2350, 200]}
    assert nb.zweig(surge(), day)["recent"] is None                              # low was 0.3915, inside the error band
    r = nb.zweig(surge(), {**day, "2026-12-15": [560, 2010]})
    assert r["recent"] == "2026-12-29"
    p = [x for x in fm.score_parts({"breadth": {"pct50": 52}, "zweig": r}) if x["k"] == "Breadth"][0]
    assert p["s"] == 2 and "NYSE" in p["why"]
    assert nb.zweig(surge(), {"2026-12-29": [1500, 1050], "2026-12-15": [560, 2010]})["recent"] is None


def test_window_expires():
    h = dict(H)
    for d in ("2026-12-29", "2026-12-30", "2026-12-31"):
        h[d] = [1300, 1250, 90]
    assert nb.zweig(h)["armed"] is None


def test_count_and_published():
    c = nb.count_days({"A": [("d1", 10.0), ("d2", 11.0), ("d3", 11.0)], "B": [("d1", 5.0), ("d3", 4.0)]})
    assert c == {"d2": [1, 0, 0], "d3": [0, 1, 1]}
    assert nb.published({"nyse": [{"id": "x", "d": "2026-12-28", "a": 1221, "b": 1449}, {"d": "", "a": 1, "b": 1}]}) == {"2026-12-28": [1221, 1449]}


def test_no_key_means_no_gauge(tmp_path, monkeypatch):
    monkeypatch.setattr(nb, "FILE", tmp_path / "n.json")

    class Free:
        get = staticmethod(lambda path, **k: [])
    assert nb.update(Free, dt.date(2026, 12, 29)) is None
