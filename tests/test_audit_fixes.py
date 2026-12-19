"""Fixes from the Dec 18, 2026 accuracy audit (findings C2, C3, C4, H1). Fixtures are extracts of the real data files
and of FMP's own series, with the published figures they must match.
Run: python3 -m pytest tests/test_audit_fixes.py -q"""
import json, os, sys, bisect
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "scripts"))
import common
from common import repair_adjusted

FX = json.load(open(os.path.join(os.path.dirname(__file__), "fixtures", "audit_2026_12.json")))


def ret(s, a, b, years=None):
    d = s["d"]; i0, i1 = bisect.bisect_right(d, a) - 1, bisect.bisect_right(d, b) - 1
    r = s["ac"][i1] / s["ac"][i0]
    return ((r ** (1 / years) - 1) if years else (r - 1)) * 100


# ---- C2: a real payout the vendor applied on the wrong day is moved, not deleted (EWY, Nov 18 vs Dec 15, 2026) ----
def test_C2_ewy_misdated_payout_is_moved_not_deleted():
    s = FX["EWY"]
    fixed, notes = repair_adjusted(s, FX["EWY_DIVS"], FX["SPY_RET"])
    assert notes and "moved" in notes[0] and "2026-12-15" in notes[0], notes
    # the payout is real, so the period's total return must not change; deleting it (the old behaviour) cut it by ~7.6%
    assert abs(ret(fixed, "2026-11-12", "2026-12-18") - ret(s, "2026-11-12", "2026-12-18")) < 0.01
    # and the step now sits on the ex-date: no fake +9% jump on Nov 18
    i = fixed["d"].index("2026-11-18")
    assert abs((fixed["ac"][i] / fixed["ac"][i - 1]) / (fixed["c"][i] / fixed["c"][i - 1]) - 1) < 0.002


def test_C2_fake_step_with_no_later_drop_is_still_removed():          # BAI, Nov 18, 2026: close rose, nothing paid
    s = {"d": ["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20"],
         "c": [34.56, 34.21, 34.88, 33.83, 34.10], "ac": [27.10, 26.82, 34.88, 33.83, 34.10]}
    fixed, notes = repair_adjusted(s, [], {})
    assert notes and "removed" in notes[0]


# ---- H1: recorded payouts are compared in the price files' split basis (MSI 2008, later reverse split) ----
def test_H1_dists_for_uses_split_adjusted_amounts(tmp_path, monkeypatch):
    (tmp_path / "actions").mkdir()
    row = ["2008-12-11", 0.20213, "2009-01-15", "2008-12-15", "2008-11-12", 0.05]   # adjusted 0.20213, as paid 0.05
    (tmp_path / "actions" / "MSI.json").write_text(json.dumps({"divs": [row]}))
    monkeypatch.setattr(common, "DATA", tmp_path)
    assert common.dists_for("MSI") == [("2008-12-11", 0.20213)]


def test_H1_capital_gain_already_in_dividend_list_is_not_counted_twice(tmp_path, monkeypatch):
    (tmp_path / "actions").mkdir(); (tmp_path / "distributions").mkdir()
    (tmp_path / "actions" / "X.json").write_text(json.dumps({"divs": [["2021-12-28", 14.97, "", "", "", 14.97]]}))
    (tmp_path / "distributions" / "X.json").write_text(json.dumps({"cg": [["2021-12-27", 14.5, 1, 13.5, "", None, "Yahoo"]]}))
    monkeypatch.setattr(common, "DATA", tmp_path)
    assert common.dists_for("X") == [("2021-12-28", 14.97)]


# ---- C3: mutual fund total return from NAV + recorded distributions matches the published figures ----
def test_C3_fagcx_10y_and_5y_match_published():
    s = common.rebuild_from_payouts(FX["FAGCX"], [tuple(x) for x in FX["FAGCX_DIVS"]])
    assert abs(ret(s, "2015-06-30", "2025-06-30", 10) - 18.82) < 0.05      # Zacks, 10Y to 6/30/2025
    assert abs(ret(s, "2020-06-30", "2025-06-30", 5) - 16.09) < 0.05       # Zacks, 5Y to 6/30/2025
    assert abs(ret(FX["FAGCX"], "2020-06-30", "2025-06-30", 5) - 16.09) > 0.3   # Tiingo's adjusted NAV (before the fix)


def test_C3_psdyx_2023_matches_published():
    s = common.rebuild_from_payouts(FX["PSDYX"], [tuple(x) for x in FX["PSDYX_DIVS"]])
    assert abs(ret(s, "2022-12-30", "2023-12-29") - 6.02) < 0.05           # Zacks, calendar 2023
    assert abs(ret(FX["PSDYX"], "2022-12-30", "2023-12-29") - 6.02) > 1.0  # Tiingo's adjusted NAV: +4.76%


def test_C3_no_records_leaves_series_alone():
    s = FX["PSDYX"]
    assert common.rebuild_from_payouts(s, []) is s


# ---- C4: a payout the feed recorded twice is counted once (ESIIX, January 2024) ----
def test_C4_esiix_duplicate_payout_counted_once():
    dists = [tuple(x) for x in FX["ESIIX_DIVS"]]
    assert common.duplicate_payouts(dists, FX["ESIIX"]) == {"2024-01-30": (0.0794, 0.0397)}
    fixed, notes, dup = common.fix_duplicate_payouts(FX["ESIIX"], dists)
    assert dup == {"2024-01-30": 0.0397} and notes
    assert abs(ret(fixed, "2023-12-29", "2024-12-31") - 6.65) < 0.05       # Zacks, calendar 2024
    assert abs(ret(FX["ESIIX"], "2023-12-29", "2024-12-31") - 6.65) > 0.5  # as stored: +7.30%


def test_C4_real_special_payout_is_kept():
    # a fund that really pays double: the price falls by the full amount, so nothing changes
    d = [f"2024-{m:02d}-15" for m in range(1, 13)]
    c, ac, divs = [], [], []
    p = 10.0
    for k, day in enumerate(d):
        v = 0.08 if k == 6 else 0.04
        if k: p = p - v
        c.append(round(p, 4)); divs.append((day, v))
    s = {"d": d, "c": c, "ac": c}
    assert common.duplicate_payouts(divs, s) == {}


def test_C4_ordinary_noise_never_triggers_a_duplicate():
    # FTEC Dec 2023: $0.433 against a steady ~$0.23, but 0.14% of price is well inside an equity ETF's daily moves,
    # so the price can't show which amount was paid: the record is left alone
    d = [f"2023-{m:02d}-{k:02d}" for m in range(1, 13) for k in (5, 12, 19, 26)]
    import random; random.seed(1)
    c = [142.0]
    for _ in d[1:]: c.append(round(c[-1] * (1 + random.gauss(0, 0.012)), 2))
    s = {"d": d, "c": c, "ac": c}
    divs = [(d[k], 0.23) for k in range(0, 44, 4)] + [(d[44], 0.433)]
    assert common.duplicate_payouts(divs, s) == {}


def test_C3_vendor_series_kept_before_records_begin():
    # records start halfway: the first half keeps the vendor's own 1%/period steps
    d = [f"2017-{m:02d}-15" for m in range(1, 13)]
    c = [10.0] * 12
    ac = [10.0 * 0.99 ** (11 - k) for k in range(12)]           # vendor: a 1% payout every month
    divs = [(d[k], 0.1) for k in range(6, 12)]                    # records only from July
    s = common.rebuild_from_payouts({"d": d, "c": c, "ac": ac}, divs)
    assert abs(s["ac"][-1] / s["ac"][0] - (1 / 0.99) ** 5 * 1.01 ** 6) < 1e-6   # 5 vendor periods, then 6 recorded


def test_C3_recent_payout_missing_from_records_is_kept():
    # the fund paid 8% (price fell 8%) but the dividend feed doesn't list it yet: keep the vendor's step
    d = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"]
    c = [10.0, 10.0, 10.0, 9.2, 9.2]
    ac = [9.2, 9.2, 9.2, 9.2, 9.2]
    s = common.rebuild_from_payouts({"d": d, "c": c, "ac": ac}, [("2026-06-15", 0.1)], {})
    assert abs(s["ac"][-1] / s["ac"][0] - 1) < 1e-9
    # a vendor step the price did NOT fall with is dropped (FAGCX's repeated February steps)
    c2 = [10.0, 10.0, 10.0, 10.0, 10.0]; ac2 = [9.2, 9.2, 9.2, 10.0, 10.0]
    s2 = common.rebuild_from_payouts({"d": d, "c": c2, "ac": ac2}, [("2026-06-15", 0.1)], {})
    assert abs(s2["ac"][-1] / s2["ac"][0] - 1) < 1e-9


# ---- the robot's own code path (fetch_prices.correct_series) on real extracts ----
def test_robot_path_rebuilds_tiingo_fund_and_saves_refreshed_actions(tmp_path, monkeypatch):
    import fetch_prices
    monkeypatch.setattr(common, "DATA", tmp_path); monkeypatch.setattr(fetch_prices, "DATA", tmp_path)
    (tmp_path / "actions").mkdir()
    s = dict(FX["PSDYX"]); s["src"] = "Tiingo"
    acts = {"t": "PSDYX", "splits": [], "divs": [[d, v, "", "", "", v] for d, v in FX["PSDYX_DIVS"]]}
    out, notes = fetch_prices.correct_series("PSDYX", s, {}, fetch_actions=lambda t: acts)
    assert any("rebuilt" in n for n in notes)
    assert abs(ret(out, "2022-12-30", "2023-12-29") - 6.02) < 0.05
    assert (tmp_path / "actions" / "PSDYX.json").exists()


def test_robot_path_moves_ewy_step(tmp_path, monkeypatch):
    import fetch_prices
    monkeypatch.setattr(common, "DATA", tmp_path); (tmp_path / "actions").mkdir()
    (tmp_path / "actions" / "EWY.json").write_text(json.dumps({"divs": [[d, v, "", "", "", v] for d, v in FX["EWY_DIVS"]]}))
    s = dict(FX["EWY"]); s["src"] = "FMP"
    out, notes = fetch_prices.correct_series("EWY", s, FX["SPY_RET"])
    assert any("moved" in n for n in notes)
    assert abs(ret(out, "2026-11-12", "2026-12-18") - ret(s, "2026-11-12", "2026-12-18")) < 0.01


# ---- H5: the ETF screener uses the robot's corrected price file, chaining FMP's newer days onto it ----
def test_H5_screener_uses_corrected_price_file(tmp_path, monkeypatch):
    import fetch_etfscreen as es, datetime as dt
    (tmp_path / "prices").mkdir()
    # corrected file: flat at 34 through Dec 17; FMP's own series carries the fake 22% step and one newer day (+1%)
    d = ["2026-10-01", "2026-11-17", "2026-11-18", "2026-12-17"]
    (tmp_path / "prices" / "BAI.json").write_text(json.dumps({"t": "BAI", "d": d, "c": [34] * 4, "ac": [34.0] * 4}))
    rows = [{"date": x, "adjClose": a, "adjOpen": a} for x, a in zip(d + ["2026-12-18"], [26.6, 26.6, 34.0, 34.0, 34.34])]
    monkeypatch.setattr(es, "DATA", tmp_path); monkeypatch.setattr(es, "TODAY", dt.date(2026, 11, 20) + dt.timedelta(days=0))
    monkeypatch.setattr(es.fmp, "get", lambda *a, **k: rows)
    h = es.history("BAI", years=0.01)
    assert [x for x, _ in h] == d[1:] + ["2026-12-18"]          # from the window start (Oct 8)
    assert abs(h[-1][1] / h[0][1] - 1.01) < 1e-9        # +1%, not FMP's +29%
