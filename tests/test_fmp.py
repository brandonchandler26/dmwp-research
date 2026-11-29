"""FMP adapter parsing, with the network mocked (no key needed)."""
import importlib
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "scripts"))


class R:
    def __init__(self, js, code=200):
        self._js, self.status_code = js, code

    def json(self):
        return self._js

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RuntimeError(self.status_code)


def load(monkeypatch, responses):
    monkeypatch.setenv("FMP_API_KEY", "x")
    import fetch_holdings as fh
    fh = importlib.reload(fh)
    monkeypatch.setattr(fh.requests, "get", lambda url, params=None, timeout=None: R(responses[url.rsplit("/stable/", 1)[1]]))
    return fh


def test_etf_holdings(monkeypatch):
    fh = load(monkeypatch, {"etf/holdings": [{"asset": "AAPL", "name": "Apple", "weightPercentage": 60.0, "sharesNumber": 10, "securityCusip": "037833100"},
                                             {"asset": "MSFT", "name": "Microsoft", "weightPercentage": "40%", "sharesNumber": 5}]})
    hs, complete = fh.a_fmp("TEST", {})
    assert complete and [h["tk"] for h in hs] == ["AAPL", "MSFT"] and hs[1]["w"] == 40.0


def test_mutual_fund_disclosure_fallback(monkeypatch):
    fh = load(monkeypatch, {"etf/holdings": [], "funds/disclosure-dates": [{"year": "2026", "quarter": "2"}, {"year": "2026", "quarter": "3"}],
                            "funds/disclosure": [{"symbol": "NVDA", "name": "NVIDIA", "pctVal": 0.7}, {"symbol": "AAPL", "name": "Apple", "pctVal": 0.3}]})
    hs, complete = fh.a_fmp("FAGCX", {})
    assert complete and abs(sum(h["w"] for h in hs) - 100) < 1e-9


def test_profile_and_adapter_order(monkeypatch, tmp_path):
    fh = load(monkeypatch, {"etf/country-weightings": [{"country": "United States", "weightPercentage": "95.5%"}, {"country": "Japan", "weightPercentage": "4.5%"}],
                            "etf/sector-weightings": [{"sector": "Technology", "weightPercentage": 30}]})
    monkeypatch.setattr(fh, "DATA", tmp_path)
    assert fh.fmp_profile("VXUS")
    import json
    js = json.loads((tmp_path / "funds" / "VXUS.json").read_text())
    assert js["country"]["United States"] == 95.5 and js["sector"]["Technology"] == 30
    assert fh.pick_adapters("SCHG", {"adapter": "auto"}, {}) == ["fmp", "top10"]
    assert fh.pick_adapters("VOO", {"adapter": "auto"}, {"VOO": {"family": "Vanguard"}}) == ["vanguard", "fmp", "top10"]


def test_model_funds():
    import fetch_holdings as fh
    ws = {"models": [{"holdings": [{"t": "SCHG"}, {"t": "AAPL"}, {"t": "@Other"}, {"t": "CASH"}], "versions": [{"holdings": [{"t": "FAGCX"}]}]}]}
    meta = {"SCHG": {"type": "ETF"}, "AAPL": {"type": "EQUITY"}, "FAGCX": {"type": "MUTUALFUND"}}
    assert fh.model_funds(ws, meta) == ["FAGCX", "SCHG"]
