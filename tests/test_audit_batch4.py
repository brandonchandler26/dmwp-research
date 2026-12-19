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


def test_fund_pe_uses_each_ratios_own_coverage():
    # two stocks, 50% each; the second has no P/S. Old code: P/S = 1 / (0.5/2) = 4.0 (missing counted as zero sales).
    import fetch_fundstats as fs
    ratios = {"A": {"priceToEarningsRatioTTM": 20, "priceToBookRatioTTM": 4, "priceToSalesRatioTTM": 2},
              "B": {"priceToEarningsRatioTTM": 30, "priceToBookRatioTTM": 6}}
    v = fs.valuation([{"tk": "A", "w": 50}, {"tk": "B", "w": 50}], ratios, {})
    assert v["ps"] == 2.0
    assert v["pe"] == round(1 / (0.5 / 20 + 0.5 / 30), 2)


def test_forward_eps_is_next_twelve_months():
    # Dec 19, 2026, calendar fiscal year: FY2026 EPS 7.00 (12 days left), FY2027 EPS 8.00 -> NTM ~ 7.97, not 7.00
    import datetime as dt, fetch_fundstats as fs
    rows = [{"date": "2026-12-31", "epsAvg": 7.0}, {"date": "2027-12-31", "epsAvg": 8.0}, {"date": "2025-12-31", "epsAvg": 6.0}]
    e = fs.ntm_eps(rows, dt.date(2026, 12, 19))
    assert abs(e - (12 / 365.25 * 7 + (1 - 12 / 365.25) * 8)) < 1e-9


def test_on_demand_tickers_get_the_daily_corrections(tmp_path, monkeypatch):
    # a ticker loaded on demand was saved without the corrections the daily run applies (Tiingo rebuild, double
    # payouts, unsupported steps) until the next daily run
    import common, fetch_one
    monkeypatch.setattr(fetch_one, "DATA", tmp_path); monkeypatch.setattr(common, "DATA", tmp_path)
    s = {"d": ["2026-12-16", "2026-12-17", "2026-12-18"], "c": [10, 10, 10], "ac": [10, 10, 10], "o": [10] * 3, "h": [10] * 3, "l": [10] * 3, "v": [1] * 3, "src": "Tiingo"}
    monkeypatch.setattr(fetch_one, "FMP", True); monkeypatch.setattr(fetch_one, "from_fmp", lambda t: dict(s))
    monkeypatch.setattr(fetch_one, "guard_series", lambda new, old, t: (new, None))
    monkeypatch.setattr(fetch_one, "actions_for", lambda t: None)
    monkeypatch.setattr(fetch_one, "meta_for", lambda t: {}); monkeypatch.setattr(fetch_one, "intraday", lambda t: None)
    monkeypatch.setattr(fetch_one.fmp, "on", lambda: False)
    called = []
    monkeypatch.setattr(fetch_one, "correct_series", lambda t, keep, mkt, fetch_actions=None: (called.append(t) or (keep, [])), raising=False)
    fetch_one.main("ZZFUND")
    assert called == ["ZZFUND"]


def test_flows_fund_company_share_counts_and_dates():
    # State Street's SPY page, Dec 19, 2026: "Fund Net Asset Value as of Dec 17 2026 ... Shares Outstanding 1,031.58 M";
    # iShares' IVV page: "Shares Outstanding as of Dec 18, 2026 1,172,300,000". FMP's own copy of SPY (1,031,579,241
    # shares, NAV 718.75) is State Street's Dec 17 figure, so it is dated Dec 17, not the run date.
    import fetch_mechanics as m
    ssga = '<div>Fund Net Asset Value <span>as of Dec 17 2026</span></div><table><tr><td>NAV</td><td>$718.75</td></tr><tr><td>Shares Outstanding</td><td>1,031.58 M</td></tr></table><h1>SPY</h1>'
    ish = '<h1>iShares Core S&P 500 ETF IVV</h1><div><span>Shares Outstanding</span><span>as of Dec 18, 2026</span><span>1,172,300,000</span></div>'
    assert m.parse_issuer_shares(ssga, "SPY") == {"d": "2026-12-17", "sh": 1031580000}
    assert m.parse_issuer_shares(ish, "IVV") == {"d": "2026-12-18", "sh": 1172300000}
    assert m.parse_issuer_shares(ish, "SPY") is None                     # a page for another fund is never used
    I = {"IVV": [["2026-12-17", 1160000000, 719.0, "ishares.com"], ["2026-12-18", 1172300000, 727.0, "ishares.com"]]}
    r = m.issuer_rows(I)["IVV"]
    assert r["f1"] == (1172300000 - 1160000000) * 727.0 and r["f1From"] == "2026-12-17" and r["src"] == "ishares.com"


def test_flows_fmp_reading_dated_by_its_nav(tmp_path, monkeypatch):
    import common, fetch_mechanics as m
    monkeypatch.setattr(m, "DATA", tmp_path); (tmp_path / "prices").mkdir()
    common.save_json(tmp_path / "prices" / "SPY.json", {"d": ["2026-12-16", "2026-12-17", "2026-12-18"], "c": [700.1, 719.14, 727.39]})
    assert m.nav_date("SPY", 718.75, "2026-12-18") == "2026-12-17"
    assert m.nav_date("SPY", 650.0, "2026-12-18") == "2026-12-18"          # no close near the NAV: keep the run's day


def test_h11_presplit_dividends_restated():
    # XLU: split 2-for-1 on Dec 5, 2025. FMP's split-adjusted amount for Sep 23, 2024 is 0.53949 (and "paid" 1.079), but
    # the adjusted close stepped only 0.685% that day (40.04 -> 40.17 close, 37.57 -> 37.95 adjusted): 0.2697 per
    # split-adjusted share. Jun 23, 2025 (0.2787, already restated) must not change.
    import fetch_prices as fp
    a = {"t": "XLU", "splits": [["2025-12-05", 2.0]],
         "divs": [["2024-09-23", 0.53949, "2024-09-25", "2024-09-23", "2024-01-05", 1.079],
                  ["2025-06-23", 0.2787, "2025-06-25", "2025-06-23", "", 0.5574]]}
    s = {"d": ["2024-09-20", "2024-09-23", "2025-06-20", "2025-06-23"], "c": [40.04, 40.17, 40.3, 40.13], "ac": [37.57, 37.95, 38.4, 38.505]}
    out = {r[0]: r for r in fp.correct_duplicates(a, s)["divs"]}
    assert abs(out["2024-09-23"][1] - 0.269745) < 1e-6 and out["2024-09-23"][5] == 0.53949
    assert out["2025-06-23"][1] == 0.2787


def _h4():
    import json, os, common
    F = json.load(open(os.path.join(os.path.dirname(__file__), "fixtures", "audit_h4.json")))
    mk = common.market_returns(F["SPY"]); mk.update(common.market_returns(F["SPY09"]))
    return F, mk


def test_h4_reverting_excursions_and_unadjusted_split():
    # ESIIX 2009-07-20 +37% then -27%; IWR Jul-Aug 2001 zero-volume bars at 10.70 between 14.78 trades;
    # IJS 2003-12-12 close +101.5% and holding (a 2-for-1 never applied to older history)
    import common
    F, mk = _h4()
    for t, worst in (("ESIIX", 0.02), ("IWR", 0.08), ("IJS", 0.03)):
        out, notes = common.fix_bad_bars(F[t], mk)
        R = [out["ac"][i] / out["ac"][i - 1] - 1 for i in range(1, len(out["d"]))]
        assert notes and max(abs(x) for x in R) < worst, (t, max(abs(x) for x in R))
    assert common.fix_bad_bars(F["SPY09"], mk)[1] == []                       # ordinary history untouched


def test_h3_wrong_vendor_dividend_is_not_support():
    # SOXX 2003-09-15: adjusted close +178.65% on a -1.62% day, "supported" by a $4.01 record on a $6.19 share
    import common
    F, mk = _h4()
    out, notes = common.repair_adjusted(F["SOXX"], [("2003-09-15", 4.01)], mk)
    i = out["d"].index("2003-09-15")
    assert abs(out["ac"][i] / out["ac"][i - 1] - 1) < 0.02


def test_h2_inverse_fund_payout_kept_with_beta():
    # an inverse fund (beta -1) pays 2% on a day SPY falls 2%: it earns +2%, so its price is flat after the payout.
    # Judged against plain SPY (-2%) the flat raw close looked "closer", so the real payout was removed; with beta -1
    # the expected move is +2%, which only the adjusted close matches, and the payout is kept.
    import common
    d = [f"2026-0{1 + k // 28}-{1 + k % 28:02d}" for k in range(120)]
    m = {x: (0.01 if k % 2 else -0.01) for k, x in enumerate(d)}
    m[d[60]] = -0.02
    c, ac = [100.0], [100.0]
    for k in range(1, 120):
        rr = -m[d[k]]
        if k == 60:
            c.append(c[-1] * (1 + rr - 0.02)); ac.append(ac[-1] * (1 + rr))
        else:
            c.append(c[-1] * (1 + rr)); ac.append(ac[-1] * (1 + rr))
    s = {"d": d, "c": c, "ac": ac}
    out, notes = common.repair_adjusted(s, [], m)
    assert abs(out["ac"][60] / out["ac"][59] - 1.02) < 1e-6, notes
