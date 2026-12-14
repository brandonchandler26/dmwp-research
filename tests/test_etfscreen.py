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
    c = F.classify("ProShares UltraShort QQQ", "seeks daily results that correspond to two times the inverse (-2x)", "Equity")
    assert c["lev"] == -2
    c = F.classify("iShares Short Treasury Bond ETF", "short-term treasury bills", "Fixed Income")
    assert c["lev"] is None and c["btype"] == "Treasury" and c["bmat"] == "Ultra-short"
    c = F.classify("JPMorgan Ultra-Short Income ETF", "", "Fixed Income")
    assert c["lev"] is None
    c = F.classify("ProShares Ultra S&P500", "2x daily", "Equity")
    assert c["lev"] == 2
    assert F.classify("iShares Bitcoin Trust", "", "Commodity")["ac"] == "Crypto"


def test_region():
    assert F.region({"United States": 99}, "x")[0] == "U.S."
    assert F.region({"Japan": 60, "United Kingdom": 40}, "x")[0] == "Developed intl"
    assert F.region({"China": 40, "India": 30, "Taiwan": 30}, "x")[0] == "Emerging markets"
    assert F.region({"Japan": 100}, "x")[0] == "Single country"
