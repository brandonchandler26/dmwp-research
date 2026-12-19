"""Audit Dec 19, 2026, second pass: ETF flows (M9) and active-fund trades (M13, L8). Each fails on the old code."""
import datetime as dt, importlib, json, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "scripts"))


def _flows(H, today):
    import fetch_mechanics as m
    if hasattr(m, "flow_rows"):
        return {r["t"]: r for r in m.flow_rows(H, today)["rows"]}
    # old code: build_flows computes rows inline from the stored file; run it on H without calling FMP
    st = {"h": H}
    orig_load, orig_save, orig_pmap = m.load_json, m.save_json, m.fmp.pmap
    m.load_json, m.save_json, m.fmp.pmap = (lambda p, d=None: st), (lambda p, o: None), (lambda f, xs, workers=8: {})
    try:
        return {r["t"]: r for r in m.build_flows(today)["rows"]}
    finally:
        m.load_json, m.save_json, m.fmp.pmap = orig_load, orig_save, orig_pmap


def test_m9_frozen_share_count_is_not_zero_flow():
    # VOO's FMP share count never moved over three weeks while its NAV did: the flow is unknown, not $0
    h = [[d, 2447698443, 600 + i, 1_000_000_000_000] for i, d in enumerate(
        ["2026-11-27", "2026-12-01", "2026-12-04", "2026-12-09", "2026-12-15", "2026-12-18"])]
    r = _flows({"VOO": h}, dt.date(2026, 12, 18))["VOO"]
    assert r.get("frozen") and r.get("f1") is None
    assert r["aum"] is None                                          # $1.000T round figure is FMP's placeholder


def test_m9_weekend_run_is_friday_and_window_dates_are_shown():
    # stored IVV history: a Saturday record must count as Friday, and "1 day" says what it is measured from
    h = [["2026-12-16", 1116004659, 688.72, 8.2e11], ["2026-12-17", 1112455070, 688.72, 8.2e11],
         ["2026-12-18", 1127192558, 696.83, 8.3e11], ["2026-12-19", 1160158011, 719.06, 8.34e11]]
    r = _flows({"IVV": h}, dt.date(2026, 12, 19))["IVV"]
    assert r["asOf"] == "2026-12-18" and r["f1From"] == "2026-12-17"
    assert abs(r["f1"] - (1160158011 - 1112455070) * 719.06) < 1


def _agg(tmp_path, monkeypatch, days_by_fund):
    import common
    monkeypatch.setattr(common, "DATA", tmp_path / "data"); monkeypatch.setattr(common, "CONFIG", tmp_path / "config")
    (tmp_path / "config").mkdir(); (tmp_path / "data" / "market").mkdir(parents=True)
    json.dump({"Fidelity": list(days_by_fund)}, open(tmp_path / "config" / "active_etfs.json", "w"))
    for t, days in days_by_fund.items():
        d = tmp_path / "data" / "holdings" / t; d.mkdir(parents=True)
        json.dump({"asOf": days[-1]["d"], "n": 50}, open(d / "latest.json", "w"))
        json.dump({"days": days}, open(d / "changes.json", "w"))
    import active_flows as af; importlib.reload(af)
    monkeypatch.setattr(af, "DATA", tmp_path / "data"); monkeypatch.setattr(af, "CONFIG", tmp_path / "config")
    af.main()
    return json.load(open(tmp_path / "data" / "market" / "active_flows.json"))


def test_m13_label_follows_net_trade_and_changes_compound(tmp_path, monkeypatch):
    # FBCG ZS: ADD +5.307% ($467,858) then TRIM -2.976% (-$284,730) -> net buy of $183,128, +2.17% compounded
    t = dt.date.today()
    days = [{"d": (t - dt.timedelta(days=3)).isoformat(), "ev": [{"type": "ADD", "tk": "ZS", "tradeUsd": 467858, "relChg": 5.307}]},
            {"d": (t - dt.timedelta(days=1)).isoformat(), "ev": [{"type": "TRIM", "tk": "ZS", "tradeUsd": -284730, "relChg": -2.976}]}]
    out = _agg(tmp_path, monkeypatch, {"FBCG": days})
    zs = [s for s in out["windows"]["d5"]["stocks"] if s["tk"] == "ZS"][0]
    f = zs["f"][0]
    assert zs["buy"] == 1 and f[2] == 183128
    assert f[3] == "ADD"                                              # old code: TRIM
    assert abs(f[4] - 2.17) < 0.01                                    # old code: 2.33 (added)


def test_l8_last_day_skips_an_empty_weekend_run(tmp_path, monkeypatch):
    t = dt.date.today()
    days = [{"d": (t - dt.timedelta(days=1)).isoformat(), "ev": [{"type": "ADD", "tk": "TMO", "tradeUsd": 68404115, "relChg": 37.24}]},
            {"d": t.isoformat(), "ev": []}]
    out = _agg(tmp_path, monkeypatch, {"JEPI": days})
    assert [s["tk"] for s in out["windows"]["d1"]["stocks"]] == ["TMO"]  # old code: empty


def test_smart_heat_counts_each_form4_line_once():
    # DAL Dec 16-18, 2026: Berkshire bought 3,815,762 shares on Form 4; the heat map showed 7,631,524 (twice) because
    # the searched trades and the latest-trades feed were both added without removing the overlap
    import smart_heat as sh
    fmp_rows = [(274376, 81.9691, "2026-12-18"), (1961061, 81.6324, "2026-12-18"), (174381, 80.2218, "2026-12-18"),
                (377258, 79.9921, "2026-12-17"), (288396, 79.3968, "2026-12-17"), (740290, 79.3953, "2026-12-16")]
    rows = [{"symbol": "DAL", "reportingName": "BERKSHIRE HATHAWAY INC", "typeOfOwner": "10 percent owner", "transactionType": "P-Purchase",
             "transactionDate": d, "securitiesTransacted": n, "price": p} for n, p, d in fmp_rows]
    future = dict(rows[0], transactionDate="2028-10-15")
    out = sh.aggregate(rows + rows + [future], [], {"DAL": {"avgVol": 6_378_000}}, dt.date(2026, 12, 19))
    r = dict(zip(out["cols"]["ins"], out["w"]["d7"]["ins"][0]))
    assert r["bSh"] == 3_815_762
    assert "10% owner" in r["roles"]


def test_overnight_flat_weekend_quote_keeps_price_and_rebuilds_prior_settle():
    # FMP ESUSD on Dec 19, 2026: price 7,372 = the March contract's last trade (its hourly bars close Dec 18 at 7,373),
    # but previousClose was overwritten with the price, so the board showed 0.00% on a +1.46% S&P day. (The first fix,
    # Dec 19, treated it as an expired contract and fell back to Yahoo, whose ES=F quote was a day old: 7,215.06.)
    # The price is kept and the prior settle comes from FMP's own bars: Dec 17 at 16:00 New York = 7,267.75 -> +1.43%.
    import datetime as dt
    from zoneinfo import ZoneInfo
    import fetch_overnight as fo
    ny = ZoneInfo("America/New_York")
    es = {"symbol": "ESUSD", "price": 7372, "previousClose": 7372, "dayHigh": 7372, "dayLow": 7372, "volume": 0}
    nq = {"symbol": "NQUSD", "price": 28127.25, "previousClose": 27668, "dayHigh": 28150.25, "dayLow": 27371, "volume": 652957}
    assert fo.quote_flat(es) and not fo.quote_flat(nq) and fo.quote_usable(es)
    H = [("2026-12-17 14:45", 7258), ("2026-12-17 15:45", 7267.75), ("2026-12-17 16:45", 7247.5),
         ("2026-12-18 14:45", 7374), ("2026-12-18 15:45", 7375), ("2026-12-18 16:45", 7373)]
    ts = [int(dt.datetime.strptime(d, "%Y-%m-%d %H:%M").replace(tzinfo=ny).timestamp()) for d, _ in H]
    pc, day = fo.prior_settle(ts, [v for _, v in H], "ES=F")
    assert (pc, day) == (7267.75, "2026-12-17")
