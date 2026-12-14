"""ETF screener robot math: risk statistics, drawdown, classification rules."""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import fetch_etfscreen as F  # noqa: E402


def test_skew_kurt_symmetric():
    x = [-2, -1, 0, 1, 2] * 4
    sk, ku = F.skew_kurt(x)
    assert abs(sk) < 1e-9
    assert ku < 0          # flat distribution: negative excess kurtosis


def test_skew_sign():
    sk, _ = F.skew_kurt([0.01] * 20 + [0.2])
    assert sk > 0


def test_drawdown_and_recovery():
    mdd, rec = F.drawdown([100, 110, 99, 88, 95, 111, 105])
    assert math.isclose(mdd, -20.0)
    assert rec == 2          # trough at 88 (index 3), back above 110 at index 5
    assert F.drawdown([100, 90, 95])[1] == -1


def test_classify():
    L = F.leverage
    assert L("ProShares UltraShort QQQ", "two times the inverse (-2x)", "Leveraged/Inverse") == -2
    assert L("ProShares UltraPro Short QQQ", "", "Leveraged/Inverse") == -3
    assert L("Direxion Daily Semiconductor Bull 3X ETF", "the Bear fund seeks the inverse", "Leveraged/Inverse") == 3
    assert L("ProShares - Ultra QQQ", "", "Leveraged/Inverse") == 2
    assert L("ProShares Short S&P500", "seeks results that correspond to the inverse (-1x)", "Leveraged/Inverse") == -1
    assert L("ProShares UltraShort 20+ Year Treasury", "", "Leveraged/Inverse") == -2
    assert L("Dimensional Ultrashort Fixed Income ETF", "", "Ultrashort Bond") is None
    assert L("iShares Short Treasury Bond ETF", "", "Fixed Income") is None
    assert L("JPMorgan Ultra-Short Income ETF", "", "Fixed Income") is None
    assert L("Vanguard S&P 500 ETF", "risks include leveraged positions", "Large Cap Equity") is None
    assert F.asset_class("Large Cap Equity", "Vanguard Value ETF") == "Equity"
    assert F.asset_class("Core Investment Grade Bond", "x") == "Fixed Income"
    assert F.asset_class("Leveraged/Inverse", "ProShares UltraShort 20+ Year Treasury") == "Fixed Income"
    assert F.asset_class("Commodity", "iShares Bitcoin Trust") == "Crypto"
    c = F.classify("iShares Short Treasury Bond ETF", "short-term treasury bills", "Fixed Income")
    assert c["btype"] == "Treasury" and c["bmat"] == "Ultra-short"


def test_history_split_cut(monkeypatch):
    rows = [{"date": f"2026-01-{d:02d}", "adjClose": c} for d, c in [(2, 10), (3, 11), (5, 40), (6, 41)]]
    monkeypatch.setattr(F.fmp, "get", lambda *a, **k: rows)
    assert [x[1] for x in F.history("X")] == [40, 41]


def test_region():
    assert F.region({"United States": 99}, "x")[0] == "U.S."
    assert F.region({"Japan": 60, "United Kingdom": 40}, "x")[0] == "Developed intl"
    assert F.region({"China": 40, "India": 30, "Taiwan": 30}, "x")[0] == "Emerging markets"
    assert F.region({"Japan": 100}, "x")[0] == "Single country"
