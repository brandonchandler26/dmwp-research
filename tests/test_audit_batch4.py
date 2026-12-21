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


def _ewy_like(tmp, last="2026-12-18"):
    # EWY, Dec 2026 (price file after correction): close 139.47 on Dec 14, ex-date Dec 15; adjustment factor 0.8847
    # before, 1.0 after = a $16.08 payout. FMP's dividend list has only the $5.981802 income part.
    import json, datetime as dt
    (tmp / "prices").mkdir(); (tmp / "actions").mkdir()
    d = ["2026-12-11", "2026-12-14", "2026-12-15", "2026-12-16"]
    c = [142.39, 139.47, 119.32, 123.53]
    f = 1 - 16.081677 / 139.47
    (tmp / "prices" / "ZEWY.json").write_text(json.dumps({"d": d, "c": c, "ac": [c[0] * f, c[1] * f, c[2], c[3]]}))
    (tmp / "actions" / "ZEWY.json").write_text(json.dumps({"divs": [["2026-12-15", 5.9818, "2026-12-18", "2026-12-15", "", 5.9818]]}))


def test_missing_capital_gain_found_from_prices_and_fund_company_page(tmp_path, monkeypatch):
    # Every data/distributions file was empty, so EWY's $10.10 short-term gain (iShares: $16.081677 = $5.981802 income
    # + $10.099875 short-term) appeared nowhere and the fund page said "no capital-gain distributions on record".
    import fetch_distributions as fd, datetime as dt
    monkeypatch.setattr(fd, "DATA", tmp_path)
    class D(dt.date):
        @classmethod
        def today(cls): return dt.date(2026, 12, 19)
    monkeypatch.setattr(fd.dt, "date", D)
    _ewy_like(tmp_path)
    g = fd.price_gaps("ZEWY")
    assert len(g) == 1 and g[0][0] == "2026-12-15" and abs(g[0][1] - 10.099875) < 0.001
    page = ('<tr><td>Dec 15, 2026</td><td>Dec 15, 2026</td><td>Dec 18, 2026</td><td>$16.081677</td><td>$5.981802</td>'
            '<td>$10.099875</td><td>$0.000000</td><td>$0.000000</td></tr><tr><td>Dec 16, 2025</td><td>Dec 16, 2025</td>'
            '<td>Dec 19, 2025</td><td>$2.037070</td><td>$9.000000</td><td>$0</td><td>$0</td><td>$0</td></tr>')
    I = fd.parse_issuer_dists(page)
    assert I == [("2026-12-15", "2026-12-18", 16.081677, 5.981802, 10.099875, 0.0)]     # the row that doesn't add up is dropped
    rows = fd.add_gaps("ZEWY", {}, g, I)
    assert rows["2026-12-15"][1:4] == [10.099875, 10.099875, 0.0] and rows["2026-12-15"][6] == "fund company page"
    est = fd.add_gaps("ZEWY", {}, g, [])
    assert est["2026-12-15"][6].startswith("estimated") and est["2026-12-15"][2] is None
    # a later confirmation replaces the estimate
    assert fd.add_gaps("ZEWY", est, g, I)["2026-12-15"][6] == "fund company page"


def test_screener_uses_corrected_file_for_young_funds(tmp_path, monkeypatch):
    # BAI (launched Oct 2024) is younger than the 11-year window, so the screener ignored its corrected price file and
    # showed FMP's raw +49% YTD while every other page showed +17%.
    import json, fetch_etfscreen as fe
    monkeypatch.setattr(fe, "DATA", tmp_path); (tmp_path / "prices").mkdir()
    (tmp_path / "prices" / "ZBAI.json").write_text(json.dumps({"d": ["2024-10-22", "2025-12-31", "2026-12-18"], "ac": [25.0, 30.0, 35.13]}))
    fmp_rows = [{"date": "2024-10-22", "adjClose": 25.0}, {"date": "2025-12-31", "adjClose": 24.0}, {"date": "2026-12-18", "adjClose": 35.13}]
    monkeypatch.setattr(fe.fmp, "get", lambda *a, **k: fmp_rows)
    h = fe.history("ZBAI")
    assert dict(h)["2025-12-31"] == 30.0


def test_unrestated_row_with_step_a_day_early():
    """Closeout Dec 20, 2026: XLE Mar 17, 2017 shows 0.41902 (pre-split) while the vendor's adjusted close stepped on
    the 16th; the step is looked for within 5 calendar days for a payout of 0.4% or more."""
    import common
    a = {"t": "XLE", "splits": [["2025-12-05", 2.0]], "divs": [["2017-03-17", 0.41902, "", "", "", 0.41902]]}
    s = {"d": ["2017-03-15", "2017-03-16", "2017-03-17"], "c": [35.0, 35.0, 35.0], "ac": [30.0, 30.0 * (1 + 0.20951 / 35), 30.0 * (1 + 0.20951 / 35)]}
    assert common.unadjusted_split_divs(a, s) == {"2017-03-17": (0.41902, 2.0)}
    # a tiny payout must match on its own day (old SMH rows were noise a session away)
    a2 = {"t": "X", "splits": [["2025-12-05", 2.0]], "divs": [["2017-03-17", 0.02, "", "", "", 0.02]]}
    s2 = {"d": s["d"], "c": s["c"], "ac": [30.0, 30.0 * (1 + 0.01 / 35), 30.0 * (1 + 0.01 / 35)]}
    assert common.unadjusted_split_divs(a2, s2) == {}
