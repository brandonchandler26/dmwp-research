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
