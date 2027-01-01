import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import common, fetch_distributions as fd


def test_saved_models_are_not_downloaded_as_tickers():
    assert common.parse_blend("@EQUITY BENCHMARK 80, AGG 20") == ["AGG"]
    assert common.parse_blend("ACWI 60, AGG 40") == ["ACWI", "AGG"]


def test_universe_skips_models_and_custom_assets(tmp_path, monkeypatch):
    monkeypatch.setattr(common, "CONFIG", tmp_path); monkeypatch.setattr(common, "DATA", tmp_path)
    (tmp_path / "workspace.json").write_text(json.dumps({"models": [{"benchmark": "@NQ 100/0", "holdings": [{"t": "@Equity"}, {"t": "#HOUSE"}, {"t": "QQQ"}]}]}))
    assert common.universe() == ["QQQ"]


def test_negative_oil_price_is_real():
    s = {"d": ["2020-04-17", "2020-04-20"], "c": [18.27, -37.63], "ac": [18.27, -37.63]}
    assert common.check_series(s, "CLUSD") == [] and common.check_series(s, "CL=F") == []
    assert common.check_series(s, "SPY")


def est(ex, a): return {ex: [ex, a, None, None, None, 1.0, "estimated from the price drop"]}


def test_estimate_goes_once_the_dividend_list_catches_up():
    rows = {**est("2026-12-17", 4.23), "2025-12-10": ["2025-12-10", 1.0, 0.0, 1.0, None, 1.0, "iShares"]}
    assert list(fd.drop_settled(rows, [])) == ["2025-12-10"]
    assert len(fd.drop_settled(rows, [("2026-12-17", 4.23, 54.0, 0.0)])) == 2


def test_yahoo_total_confirms_an_estimate():
    g = [("2026-12-15", 10.0999, 170.0, 5.981802)]
    r = fd.confirm_gaps(est("2026-12-15", 10.0999), g, [("2026-12-15", 16.082)])["2026-12-15"]
    assert abs(r[1] - 10.100198) < 1e-6 and r[6].startswith("Yahoo total") and r[2] is None
    assert fd.confirm_gaps(est("2026-12-15", 10.0999), g, [("2026-12-15", 5.98)])["2026-12-15"][6].startswith("estimated")
