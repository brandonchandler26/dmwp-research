"""Audit Dec 19, 2026, fourth pass: issuer holdings (H14, H15). Each fails on the old code."""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "scripts"))


def test_h14_untickered_holdings_keep_their_own_identity():
    # FMP SGOV, Dec 18, 2026: every line has asset "" and symbol "SGOV" (the fund). The old code gave each line the
    # ticker SGOV, and the merge step collapsed the whole T-bill ladder into one row "SGOV 100%".
    import fetch_holdings as fh
    rows = [{"symbol": "SGOV", "asset": "", "name": "TREASURY BILL 12/22/2026", "securityCusip": "912797WG8", "sharesNumber": 11871510700, "weightPercentage": 9.44875713},
            {"symbol": "SGOV", "asset": "", "name": "TREASURY BILL 02/16/2027", "securityCusip": "912797WZ6", "sharesNumber": 11388000000, "weightPercentage": 9.00410693},
            {"symbol": "SGOV", "asset": "", "name": "USD CASH", "securityCusip": "", "sharesNumber": -10800395384, "weightPercentage": -8.60019889}]
    hs = fh.fmp_rows_to_holdings(rows)
    assert all(h["tk"] != "SGOV" for h in hs)
    assert len({fh.key_of(h) for h in hs}) == 3


def test_h15_stale_weights_are_repriced_from_shares():
    # VOO on FMP, Dec 18, 2026: shares current, weights priced on an older date (AAPL 8.148% vs IVV 7.702%).
    # Shares x Dec 18 closes give 7.81% for both, as for SPY.
    import fetch_holdings as fh
    px = {"AAPL": 337.76, "NVDA": 141.22, "AVGO": 0}
    voo = [{"tk": "AAPL", "w": 8.148202, "sh": 397729887}, {"tk": "NVDA", "w": 5.82248, "sh": 659516281},
           {"tk": "VOO", "w": 0.200966, "sh": 781634095}, {"tk": "", "nm": "S&P500 EMINI FUT Dec26", "w": 0.3}]
    n = fh.reprice(voo, "VOO", px)
    w = {h.get("tk") or h["nm"]: h["w"] for h in voo}
    assert n == 2
    assert abs(w["AAPL"] / w["NVDA"] - (397729887 * 337.76) / (659516281 * 141.22)) < 1e-9   # value ratio, not stale weights
    assert abs(w["AAPL"] + w["NVDA"] - (8.148202 + 5.82248)) < 1e-9                         # same share of the fund
    assert w["VOO"] == 0.200966 and w["S&P500 EMINI FUT Dec26"] == 0.3                      # cash / futures untouched
