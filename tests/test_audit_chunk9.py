"""Verification chunk 9 (Dec 20, 2026): trailing-12-month dividends behind every yield."""
import pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "scripts"))
from common import ttm_dividends  # noqa: E402


def q(*dates, amt=1.0):
    return [[d, amt] for d in dates]


def test_declared_not_yet_ex_is_left_out():
    # VOE Dec 2026: the Dec 22 dividend was on file on Dec 18
    rows = q("2025-12-22", "2026-03-27", "2026-06-26", "2026-09-28", "2026-12-22")
    assert ttm_dividends(rows, "2026-12-18") == 4


def test_same_quarter_a_year_apart_counted_once():
    # FVAL: Dec 19, 2025 and Dec 18, 2026 both fall in (Dec 18, 2025, Dec 18, 2026]
    rows = q("2025-03-21", "2025-06-20", "2025-09-19", "2025-12-19", "2026-03-20", "2026-06-18", "2026-09-18", "2026-12-18")
    assert ttm_dividends(rows, "2026-12-18") == 4


def test_special_dividend_kept():
    # a quarterly payer with a special mid-window: 5 payments, none at the window's edge, all counted
    rows = q("2026-01-30", "2026-05-01", "2026-07-24", "2026-10-30", "2026-11-24")
    assert ttm_dividends(rows, "2026-12-18") == 5


def test_switch_to_quarterly_uses_recent_pattern():
    rows = q("2024-06-24", "2024-12-17", "2025-06-24", "2025-12-16", "2026-03-10", "2026-06-09", "2026-09-08", "2026-12-16")
    assert ttm_dividends(rows, "2026-12-18") == 4


def test_two_payouts_on_one_date_both_counted():
    rows = [["2023-12-22", 1.0], ["2024-12-26", 1.0], ["2025-12-24", 0.4], ["2025-12-24", 0.6]]
    assert abs(ttm_dividends(rows, "2026-12-18") - 1.0) < 1e-12


def test_monthly():
    rows = q(*[f"2026-{m:02d}-27" for m in range(1, 12)], "2025-12-26")
    assert ttm_dividends(rows, "2026-12-18") == 12


def test_weekend_bars_dropped():
    from common import drop_weekend_bars
    s = {"t": "X", "d": ["2026-06-05", "2026-06-07", "2026-06-08"], "c": [1.0, 1.1, 1.2], "ac": [1.0, 1.1, 1.2], "src": "FMP"}
    o = drop_weekend_bars(s)
    assert o["d"] == ["2026-06-05", "2026-06-08"] and o["c"] == [1.0, 1.2] and o["src"] == "FMP"
    assert drop_weekend_bars({"d": ["2026-06-05"], "c": [1]}) == {"d": ["2026-06-05"], "c": [1]}
