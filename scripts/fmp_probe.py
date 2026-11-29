"""One-shot check of what the FMP plan returns: which endpoints work, row counts, field names and a small sample.
Writes data/status/fmp_probe.json (the API key never appears in the output)."""
import json
import os
import time

import requests

from common import DATA, save_json, now_iso

KEY = os.environ.get("FMP_API_KEY", "").strip()
B = "https://financialmodelingprep.com/stable/"
PROBES = [
    ("quote", {"symbol": "AAPL"}), ("quote", {"symbol": "FXAIX"}), ("quote", {"symbol": "^GSPC"}), ("batch-quote", {"symbols": "AAPL,SPY,QQQ"}),
    ("aftermarket-quote", {"symbol": "AAPL"}), ("aftermarket-trade", {"symbol": "AAPL"}),
    ("historical-price-eod/full", {"symbol": "AAPL", "from": "2020-08-26", "to": "2020-09-02"}),
    ("historical-price-eod/non-split-adjusted", {"symbol": "AAPL", "from": "2020-08-26", "to": "2020-09-02"}),
    ("historical-price-eod/dividend-adjusted", {"symbol": "AAPL", "from": "2020-08-26", "to": "2020-09-02"}),
    ("historical-price-eod/full", {"symbol": "FXAIX", "from": "2026-11-20"}), ("historical-price-eod/full", {"symbol": "^GSPC", "from": "2026-11-20"}),
    ("historical-chart/1min", {"symbol": "AAPL"}), ("historical-chart/5min", {"symbol": "SPY"}),
    ("profile", {"symbol": "AAPL"}), ("profile", {"symbol": "SPY"}), ("profile", {"symbol": "FXAIX"}),
    ("etf/info", {"symbol": "SCHG"}), ("etf/holdings", {"symbol": "SCHG"}), ("etf/holdings", {"symbol": "FXAIX"}),
    ("etf/sector-weightings", {"symbol": "SCHG"}), ("etf/country-weightings", {"symbol": "FNDF"}), ("etf/asset-exposure", {"symbol": "NVDA"}),
    ("funds/disclosure-dates", {"symbol": "FAGCX"}), ("funds/disclosure-holders-latest", {"symbol": "AAPL"}),
    ("dividends", {"symbol": "AAPL"}), ("splits", {"symbol": "AAPL"}), ("dividends-calendar", {}), ("earnings-calendar", {}), ("earnings", {"symbol": "AAPL"}),
    ("income-statement", {"symbol": "AAPL", "limit": 2}), ("ratios-ttm", {"symbol": "AAPL"}), ("key-metrics-ttm", {"symbol": "AAPL"}),
    ("analyst-estimates", {"symbol": "AAPL", "period": "annual", "limit": 2}), ("price-target-consensus", {"symbol": "AAPL"}), ("grades-consensus", {"symbol": "AAPL"}),
    ("economic-calendar", {}), ("treasury-rates", {}), ("news/stock", {"symbols": "AAPL", "limit": 3}), ("sp500-constituent", {}),
    ("insider-trading/search", {"symbol": "AAPL", "limit": 3}), ("sector-performance-snapshot", {"date": "2026-11-27"}), ("exchange-market-hours", {"exchange": "NASDAQ"}),
    ("search-symbol", {"query": "FXAIX"}), ("search-cusip", {"cusip": "037833100"}),
]


def main():
    out = {"at": now_iso(), "keySet": bool(KEY), "results": []}
    if not KEY:
        save_json(DATA / "status" / "fmp_probe.json", out, compact=False); print("no key"); return
    for path, params in PROBES:
        t0 = time.time()
        row = {"endpoint": path, "params": params}
        try:
            r = requests.get(B + path, params={**params, "apikey": KEY}, timeout=60)
            row["status"] = r.status_code
            js = r.json() if r.headers.get("content-type", "").startswith("application/json") else None
            if isinstance(js, dict) and ("Error Message" in js or "error" in js):
                row["error"] = str(js.get("Error Message") or js.get("error"))[:200]
            elif isinstance(js, list):
                row["rows"] = len(js); row["fields"] = sorted(js[0].keys()) if js and isinstance(js[0], dict) else None
                row["sample"] = js[:2] if path not in ("historical-chart/1min",) else js[:1]
            elif isinstance(js, dict):
                row["rows"] = 1; row["fields"] = sorted(js.keys()); row["sample"] = js
            else:
                row["error"] = (r.text or "")[:200].replace(KEY, "***")
        except Exception as e:  # noqa
            row["error"] = str(e)[:200].replace(KEY, "***")
        row["ms"] = int((time.time() - t0) * 1000)
        row["ok"] = row.get("status") == 200 and not row.get("error") and (row.get("rows") or 0) > 0
        out["results"].append(row)
        print(("OK  " if row["ok"] else "--  ") + path, params, row.get("rows"), row.get("error", ""))
    # can a web page call FMP directly? (needs Access-Control-Allow-Origin)
    try:
        r = requests.get(B + "quote", params={"symbol": "AAPL", "apikey": KEY}, headers={"Origin": "https://brandonchandler26.github.io"}, timeout=30)
        out["cors"] = {"status": r.status_code, "allowOrigin": r.headers.get("Access-Control-Allow-Origin")}
        r2 = requests.options(B + "quote", headers={"Origin": "https://brandonchandler26.github.io", "Access-Control-Request-Method": "GET"}, timeout=30)
        out["corsPreflight"] = {"status": r2.status_code, "allowOrigin": r2.headers.get("Access-Control-Allow-Origin")}
    except Exception as e:  # noqa
        out["cors"] = {"error": str(e)[:150]}
    print("CORS:", out.get("cors"), out.get("corsPreflight"))
    save_json(DATA / "status" / "fmp_probe.json", out, compact=False)


if __name__ == "__main__":
    main()
