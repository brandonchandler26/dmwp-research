import sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "scripts"))
from common import repair_adjusted


def ser(c, factors):
    """closes c; factors[i] = adjustment ratio applied on day i (1 = none). ac built backwards like a data feed."""
    ac = [0.0] * len(c); ac[-1] = c[-1]
    for i in range(len(c) - 1, 0, -1):
        ac[i - 1] = c[i - 1] * (ac[i] / c[i]) / factors[i]
    return {"d": [f"2026-11-{10 + i:02d}" for i in range(len(c))], "c": c, "ac": ac}


def test_bogus_step_removed():   # BAI 2026-11-18: 22% "distribution", close rose
    c = [34.0, 34.2, 34.9, 35.1]
    s = ser(c, [1, 1, 1 / (1 - 0.216), 1])
    out, notes = repair_adjusted(s, [], {})
    assert notes and abs(out["ac"][0] / out["ac"][-1] - c[0] / c[-1]) < 1e-9


def test_real_distribution_kept():   # price fell by the payment, recorded or not
    c = [100.0, 100.5, 90.6, 91.0]
    s = ser(c, [1, 1, 1 / (1 - 0.10), 1])
    out, notes = repair_adjusted(s, [], {})
    assert not notes and out["ac"] == s["ac"]
    s2 = ser([100.0, 100.5, 101.0, 101.2], [1, 1, 1 / (1 - 0.10), 1])
    out2, notes2 = repair_adjusted(s2, [("2026-11-12", 10.05)], {})   # recorded payment covers it
    assert not notes2


def test_market_move_considered():   # 3% distribution on a +2% market day: raw -1% is real
    c = [100.0, 100.0, 99.0, 99.5]
    s = ser(c, [1, 1, 1 / (1 - 0.03), 1])
    out, notes = repair_adjusted(s, [], {"2026-11-12": 0.02})
    assert not notes
