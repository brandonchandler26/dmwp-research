"""Verification chunk 0 (Dec 20, 2026): the bad-bar cleaner must leave real market moves alone, and ESIIX's doubled
Jan 2024 dividend must be counted once on every run. Bars below are FMP's own (historical-price-eod-full)."""
import datetime as dt
import json

import pytest
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import common  # noqa: E402


def series(bars, pad=90, vol=1_000_000, move=0.006):
    """Real bars [(date, close, volume)] after `pad` calm synthetic days (alternating +/-move) so beta and noise exist."""
    d0 = dt.date.fromisoformat(bars[0][0])
    D, C, V = [], [], []
    p = bars[0][1]
    k = pad
    day = d0
    while k:
        day -= dt.timedelta(days=1)
        if day.weekday() < 5:
            D.insert(0, day.isoformat()); k -= 1
    for i in range(pad):
        C.append(None); V.append(vol)
    for i in range(pad - 1, -1, -1):
        C[i] = round(p, 6); p = p / (1 + (move if i % 2 else -move))
    for d, c, v in bars:
        D.append(d); C.append(c); V.append(v)
    return {"d": D, "c": C, "ac": list(C), "o": list(C), "h": list(C), "l": list(C), "v": V}


def mkt_for(s, real):
    m = {d: (0.004 if i % 2 else -0.004) for i, d in enumerate(s["d"])}
    m.update(real)
    return m


def unchanged(t, s, m):
    out, notes = common.fix_bad_bars(s, m, ticker=t)
    return out["c"] == s["c"] and not notes, notes


def test_black_monday_kept():
    bars = [("1987-10-14", 2.73, 19075200), ("1987-10-15", 2.72, 21403200), ("1987-10-16", 2.53, 31104000),
            ("1987-10-19", 1.91, 43704000), ("1987-10-20", 2.28, 63640000), ("1987-10-21", 2.58, 41097600),
            ("1987-10-22", 2.53, 27851200), ("1987-10-23", 2.48, 16700800)]
    s = series(bars)
    ok, notes = unchanged("KO", s, mkt_for(s, {"1987-10-16": -0.052, "1987-10-19": -0.204, "1987-10-20": 0.053, "1987-10-21": 0.091}))
    assert ok, notes
    # and with no market series at all (the old failure: 1987 compared against 0) it is still kept, it has volume
    ok, notes = unchanged("KO", s, {})
    assert ok, notes


def test_lehman_week_kept():
    bars = [("2008-09-10", 32.40, 88138200), ("2008-09-11", 33.06, 93465600), ("2008-09-12", 33.74, 79025680),
            ("2008-09-15", 26.55, 278225920), ("2008-09-16", 29.55, 174575700), ("2008-09-17", 27.20, 174479808),
            ("2008-09-18", 30.58, 225157700), ("2008-09-19", 37.48, 169652064), ("2008-09-22", 34.15, 64641504),
            ("2008-09-23", 33.30, 54633520)]
    s = series(bars, move=0.02)
    ok, notes = unchanged("BAC", s, mkt_for(s, {"2008-09-15": -0.047, "2008-09-16": 0.017, "2008-09-17": -0.046,
                                                "2008-09-18": 0.043, "2008-09-19": 0.040}))
    assert ok, notes


def test_vix_never_touched():
    bars = [("2024-08-01", 18.59, 0), ("2024-08-02", 23.39, 0), ("2024-08-05", 38.57, 0), ("2024-08-06", 27.71, 0),
            ("2024-08-07", 27.85, 0), ("2024-08-08", 23.79, 0), ("2024-08-09", 20.37, 0)]
    s = series(bars, vol=0, move=0.04)
    for t in ("^VIX", "^IRX", "CL=F", "ZFUSD", "DX-Y.NYB"):
        assert unchanged(t, s, mkt_for(s, {}))[0], t


def test_zero_volume_bars_still_fixed():
    bad = 10.6958254643
    bars = [("2001-07-20", 14.78, 400)] + [(d, bad, 0) for d in ("2001-07-23", "2001-07-24", "2001-07-25", "2001-07-26", "2001-07-27")] + \
           [("2001-07-30", 14.79, 8800), ("2001-07-31", 10.7103, 0), ("2001-08-01", 10.7103, 0), ("2001-08-02", 14.97, 2400)]
    s = series(bars, vol=5000)
    out, notes = common.fix_bad_bars(s, mkt_for(s, {}), ticker="IWR")
    tail = out["c"][-10:]
    assert all(14.7 < x < 15.0 for x in tail), tail
    assert len(notes) == 2 and all("zero volume" in n for n in notes), notes
    assert out["h"][-9] == out["c"][-9] and out["l"][-9] == out["c"][-9]   # candles no longer show the 10.70 bar


def test_bond_fund_spike_still_fixed():
    bars = [("2009-07-16", 7.52, 0), ("2009-07-17", 7.52, 0), ("2009-07-20", 10.31, 0), ("2009-07-21", 7.54, 0), ("2009-07-22", 7.55, 0)]
    s = series(bars, vol=0, move=0.0015)
    out, notes = common.fix_bad_bars(s, mkt_for(s, {}), ticker="ESIIX")
    assert 7.52 <= out["c"][-3] <= 7.54 and len(notes) == 1, (out["c"][-5:], notes)


def test_real_50pct_day_not_called_a_split():
    # NBIS 2025-09-09 +49% on news, volume up afterwards: earlier history must not be scaled by 1.5
    s = series([("2025-09-08", 60.0, 9_000_000), ("2025-09-09", 89.6, 40_000_000)] + [(f"2025-09-{d}", 90.0, 15_000_000) for d in range(10, 20)])
    out, notes = common.fix_bad_bars(s, mkt_for(s, {"2025-09-09": 0.002}), ticker="NBIS")
    assert not any("split" in n for n in notes) and out["c"][0] == s["c"][0], notes


def test_unadjusted_2for1_split_still_restated():
    # price doubles and holds with the market flat while the share count halves (volume halves)
    s = series([("2003-12-11", 50.0, 400_000), ("2003-12-12", 100.75, 200_000)] + [(f"2003-12-{d}", 101.0, 200_000) for d in range(15, 26)], vol=400_000)
    out, notes = common.fix_bad_bars(s, mkt_for(s, {"2003-12-12": 0.002}), ticker="IJS")
    assert any("2x ratio" in n for n in notes) and abs(out["c"][0] / s["c"][0] - 2) < 1e-6, notes


def _ret(s, a, b):
    D, A = s["d"], s["ac"]
    i = max(k for k, x in enumerate(D) if x <= a); j = max(k for k, x in enumerate(D) if x <= b)
    return A[j] / A[i] - 1


@pytest.mark.skipif(not (ROOT / "data/prices/ESIIX.json").exists(), reason="no data in this copy")
def test_esiix_duplicate_counted_once_every_run():
    s = json.loads((ROOT / "data/prices/ESIIX.json").read_text())
    acts = json.loads((ROOT / "data/actions/ESIIX.json").read_text())
    before = _ret(s, "2023-12-31", "2024-12-31")
    fixed, notes, dup = common.fix_duplicate_payouts(s, common.feed_dists("ESIIX", acts))
    after = _ret(fixed, "2023-12-31", "2024-12-31")
    if abs(before - 0.0665) < 0.002:          # the vendor series is already right: nothing may change
        assert fixed["ac"] == s["ac"]
    else:
        assert "2024-01-30" in dup and abs(after - 0.0665) < 0.002, (before, after)
    # a second pass over the corrected series changes nothing (never corrects twice)
    again, notes2, _ = common.fix_duplicate_payouts(fixed, common.feed_dists("ESIIX", acts))
    assert again["ac"] == fixed["ac"] and not notes2


def test_volatile_new_stock_real_spike_kept():
    # CRWV 2025-04-01 +41.8% then back within days, on heavy volume, for a stock that moves ~5% a day
    bars = [("2025-03-31", 37.0, 30_000_000), ("2025-04-01", 52.47, 90_000_000), ("2025-04-02", 49.0, 60_000_000),
            ("2025-04-03", 41.0, 50_000_000), ("2025-04-04", 37.5, 45_000_000)]
    s = series(bars, move=0.05, vol=30_000_000)
    ok, notes = unchanged("CRWV", s, mkt_for(s, {"2025-04-01": 0.004, "2025-04-03": -0.048, "2025-04-04": -0.059}))
    assert ok, notes
