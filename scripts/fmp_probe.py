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
    # round 7 (Dec 1, 2026): unwired-data list — holidays, batch after-hours, history endpoints, bulk, tier 2, plan-gated
    ("holidays-by-exchange", {"exchange": "NYSE"}), ("exchange-market-hours", {"exchange": "NYSE"}),
    ("batch-aftermarket-trade", {"symbols": "AAPL,NVDA,SPY"}), ("batch-aftermarket-quote", {"symbols": "AAPL,NVDA,SPY"}),
    ("batch-mutualfund-quotes", {}), ("batch-etf-quotes", {}),
    ("historical-sector-pe", {"sector": "Technology", "from": "2026-10-01"}), ("historical-industry-pe", {"industry": "Semiconductors", "from": "2026-10-01"}),
    ("historical-sector-pe", {"sector": "Technology", "from": "2006-01-01", "to": "2006-02-01"}),
    ("grades-historical", {"symbol": "NVDA", "limit": 3}), ("ratings-historical", {"symbol": "NVDA", "limit": 3}), ("ratings-snapshot", {"symbol": "NVDA"}),
    ("earnings-surprises-bulk", {"year": 2026}), ("etf-holder-bulk", {"part": 0}),
    ("price-target-summary-bulk", {}), ("upgrades-downgrades-consensus-bulk", {}), ("rating-bulk", {}), ("scores-bulk", {}), ("dcf-bulk", {}),
    ("income-statement-bulk", {"year": 2025, "period": "Q3"}), ("cash-flow-statement-bulk", {"year": 2025, "period": "Q3"}),
    ("insider-trading/statistics", {"symbol": "NVDA"}), ("acquisition-of-beneficial-ownership", {"symbol": "NVDA"}),
    ("earning-call-transcript-latest", {"limit": 3}), ("earnings-transcript-list", {}),
    ("key-metrics", {"symbol": "NVDA", "limit": 2}), ("enterprise-values", {"symbol": "NVDA", "limit": 2}), ("owner-earnings", {"symbol": "NVDA", "limit": 2}),
    ("historical-market-capitalization", {"symbol": "NVDA", "limit": 3}), ("shares-float-all", {"page": 0, "limit": 3}),
    ("historical-employee-count", {"symbol": "NVDA"}), ("employee-count", {"symbol": "NVDA"}), ("company-notes", {"symbol": "ORCL"}),
    ("sec-filings-8k", {"from": "2026-11-20", "to": "2026-11-30", "limit": 5}), ("sec-filings-search/form-type", {"formType": "SC 13D", "from": "2026-11-01", "to": "2026-11-30", "limit": 5}),
    ("mergers-acquisitions-latest", {"limit": 5}), ("historical-nasdaq-constituent", {}), ("historical-dowjones-constituent", {}),
    ("stock-price-change", {"symbol": "NVDA"}), ("symbol-change", {"limit": 5}), ("delisted-companies", {"limit": 5}),
    ("tipranks-pit-symbol", {"symbol": "NVDA", "date": "2026-06-30"}), ("tipranks-search", {"symbol": "NVDA"}), ("tipranks-ratings-symbol", {"symbol": "NVDA"}), ("tipranks-symbol-summary", {"symbol": "NVDA"}),
    ("esg-ratings", {"symbol": "NVDA"}), ("esg-disclosures", {"symbol": "NVDA"}), ("esg-benchmark", {"year": 2025}),
    ("news/general-latest", {"limit": 3}), ("fmp-articles", {"limit": 3}),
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
    # round 2: everything on the "not used yet" list
    ("institutional-ownership/symbol-positions-summary", {"symbol": "AAPL", "year": 2026, "quarter": 2}),
    ("institutional-ownership/extract-analytics/holder", {"symbol": "AAPL", "year": 2026, "quarter": 2, "limit": 5}),
    ("institutional-ownership/latest", {"limit": 3}),
    ("balance-sheet-statement", {"symbol": "AAPL", "limit": 1}), ("cash-flow-statement", {"symbol": "AAPL", "limit": 1}),
    ("financial-growth", {"symbol": "AAPL", "limit": 1}), ("financial-scores", {"symbol": "AAPL"}), ("discounted-cash-flow", {"symbol": "AAPL"}),
    ("income-statement", {"symbol": "AAPL", "period": "quarter", "limit": 1}),
    ("earning-call-transcript-dates", {"symbol": "AAPL"}), ("earning-call-transcript", {"symbol": "AAPL", "year": 2026, "quarter": 3}),
    ("biggest-gainers", {}), ("biggest-losers", {}), ("most-actives", {}),
    ("historical-sector-performance", {"sector": "Energy", "from": "2026-11-01"}), ("industry-performance-snapshot", {"date": "2026-11-27"}),
    ("sector-pe-snapshot", {"date": "2026-11-27"}),
    ("company-screener", {"marketCapMoreThan": 100000000000, "limit": 3}), ("company-screener", {"isEtf": "true", "limit": 2}),
    ("historical-chart/15min", {"symbol": "SPY"}), ("historical-chart/1hour", {"symbol": "SPY"}), ("historical-chart/5min", {"symbol": "^GSPC"}),
    ("historical-chart/5min", {"symbol": "ES=F"}), ("historical-chart/5min", {"symbol": "ESUSD"}),
    ("economic-indicators", {"name": "GDP"}), ("economic-indicators", {"name": "CPI"}), ("economic-indicators", {"name": "unemploymentRate"}),
    ("economic-indicators", {"name": "federalFunds"}), ("economic-indicators", {"name": "inflationRate"}), ("market-risk-premium", {}),
    ("treasury-rates", {"from": "2023-01-01", "to": "2026-11-27"}),
    ("nasdaq-constituent", {}), ("dowjones-constituent", {}), ("historical-sp500-constituent", {}),
    ("revenue-product-segmentation", {"symbol": "AAPL"}), ("revenue-geographic-segmentation", {"symbol": "AAPL"}),
    ("key-executives", {"symbol": "AAPL"}), ("governance-executive-compensation", {"symbol": "AAPL"}),
    ("sec-filings-search/symbol", {"symbol": "AAPL", "from": "2026-08-01", "to": "2026-11-27", "limit": 3}),
    ("news/press-releases", {"symbols": "AAPL", "limit": 2}), ("price-target-news", {"symbol": "AAPL", "limit": 2}),
    ("grades", {"symbol": "AAPL", "limit": 3}), ("grades-news", {"symbol": "AAPL", "limit": 2}), ("price-target-summary", {"symbol": "AAPL"}),
    ("ipos-calendar", {}), ("splits-calendar", {}), ("shares-float", {"symbol": "AAPL"}), ("stock-peers", {"symbol": "AAPL"}),
    ("batch-commodity-quotes", {}), ("batch-forex-quotes", {}), ("batch-crypto-quotes", {}), ("batch-index-quotes", {}),
    ("quote", {"symbol": "GCUSD"}), ("quote", {"symbol": "CLUSD"}), ("quote", {"symbol": "BTCUSD"}), ("quote", {"symbol": "EURUSD"}), ("quote", {"symbol": "^VIX"}),
    ("historical-price-eod/full", {"symbol": "CLUSD", "from": "2026-11-20"}), ("historical-price-eod/full", {"symbol": "BTCUSD", "from": "2026-11-20"}),
    ("historical-price-eod/full", {"symbol": "DX-Y.NYB", "from": "2026-11-20"}), ("historical-price-eod/full", {"symbol": "^TNX", "from": "2026-11-20"}),
    ("senate-latest", {"limit": 2}), ("house-latest", {"limit": 2}), ("senate-trades", {"symbol": "NVDA"}), ("house-trades", {"symbol": "NVDA"}),
    ("eod-bulk", {"date": "2026-11-27"}), ("commodities-list", {}), ("cryptocurrency-list", {}), ("forex-list", {}), ("index-list", {}),
    ("stock-list", {}), ("etf-list", {}), ("profile-cusip", {"cusip": "037833100"}), ("search-name", {"query": "vanguard total"}),
    ("mutual-fund-holdings", {"symbol": "VFIAX"}),
    # round 6: insider heat map
    ("insider-trading/search", {"transactionType": "P-Purchase", "page": 0, "limit": 100}), ("insider-trading/search", {"transactionType": "S-Sale", "page": 5, "limit": 100}),
    # round 5: market mechanics page
    ("quote", {"symbol": "^VIX9D"}), ("quote", {"symbol": "^VIX3M"}), ("quote", {"symbol": "^VIX6M"}), ("quote", {"symbol": "^VVIX"}),
    ("quote", {"symbol": "^VIX1D"}), ("quote", {"symbol": "^SKEW"}), ("quote", {"symbol": "^VXN"}), ("quote", {"symbol": "^RVX"}),
    ("historical-price-eod/light", {"symbol": "^VIX3M", "from": "2026-11-01"}), ("historical-price-eod/light", {"symbol": "^VIX9D", "from": "2026-11-01"}),
    ("historical-price-eod/light", {"symbol": "^VVIX", "from": "2026-11-01"}), ("historical-price-eod/light", {"symbol": "^SKEW", "from": "2026-11-01"}),
    ("historical-price-eod/light", {"symbol": "VXUSD", "from": "2026-11-01"}),
    ("commitment-of-traders-list", {}), ("commitment-of-traders-report", {"symbol": "ES", "from": "2026-09-01", "to": "2026-11-28"}),
    ("commitment-of-traders-report", {"symbol": "ES"}), ("commitment-of-traders-analysis", {"symbol": "ES", "from": "2026-09-01", "to": "2026-11-28"}),
    ("commitment-of-traders-report", {}),
    ("options-chain", {"symbol": "SPY"}), ("stock-options-chain", {"symbol": "SPY"}), ("options/chain", {"symbol": "SPY"}),
    ("etf/info", {"symbol": "TQQQ"}), ("etf/info", {"symbol": "SPY"}), ("shares-float", {"symbol": "SPY"}),
    ("historical-chart/5min", {"symbol": "NQUSD", "from": "2026-11-20", "to": "2026-11-28"}),
    ("historical-chart/1hour", {"symbol": "ESUSD", "from": "2026-10-01", "to": "2026-11-28"}),
    # round 3: 13F manager-level data (Berkshire Hathaway CIK 0001067983)
    ("institutional-ownership/extract", {"cik": "0001067983", "year": 2026, "quarter": 3}),
    ("institutional-ownership/dates", {"cik": "0001067983"}),
    ("institutional-ownership/holder-performance-summary", {"cik": "0001067983"}),
    ("institutional-ownership/holder-industry-breakdown", {"cik": "0001067983", "year": 2026, "quarter": 3}),
    ("institutional-ownership/industry-summary", {"year": 2026, "quarter": 3}),
    ("institutional-ownership/search", {"name": "berkshire"}), ("institutional-ownership/holders-search", {"name": "berkshire"}),
    ("cik-search", {"name": "berkshire"}), ("search-cik", {"cik": "0001067983"}),
    ("historical-price-eod/light", {"symbol": "^N225", "from": "2016-01-01"}),
    # round 4: replace the last Yahoo fields
    ("funds/disclosure", {"symbol": "SCHG", "year": 2026, "quarter": 2}), ("funds/disclosure", {"symbol": "AGG", "year": 2026, "quarter": 2}),
    ("funds/disclosure-dates", {"symbol": "AGG"}), ("ratios-ttm-bulk", {}), ("key-metrics-ttm-bulk", {}), ("profile-bulk", {"part": 0}),
    ("historical-price-eod/full", {"symbol": "FAGCX", "from": "2026-11-01"}), ("historical-price-eod/dividend-adjusted", {"symbol": "FAGCX", "from": "2026-11-01"}),
    ("historical-price-eod/full", {"symbol": "^MID", "from": "2026-11-01"}), ("historical-price-eod/full", {"symbol": "^SML", "from": "2026-11-01"}),
    ("historical-price-eod/full", {"symbol": "^SP400", "from": "2026-11-01"}), ("historical-price-eod/full", {"symbol": "^SP600", "from": "2026-11-01"}),
    ("historical-price-eod/full", {"symbol": "SIUSD", "from": "2000-01-01", "to": "2000-02-01"}), ("historical-price-eod/full", {"symbol": "HGUSD", "from": "2000-01-01", "to": "2000-02-01"}), ("funds/disclosure", {"symbol": "VFIAX", "year": 2026, "quarter": 2}),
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
                if path.startswith("earning-call-transcript") and js and isinstance(js[0], dict) and "content" in js[0]:
                    row["sample"] = [{**js[0], "content": str(js[0]["content"])[:300]}]
            elif isinstance(js, dict):
                row["rows"] = 1; row["fields"] = sorted(js.keys()); row["sample"] = js
            elif r.status_code == 200 and r.text and "," in r.text[:200]:
                lines = r.text.splitlines(); row["rows"] = len(lines) - 1; row["fields"] = lines[0].split(","); row["sample"] = lines[1:3]
            else:
                row["error"] = (r.text or "")[:200].replace(KEY, "***")
        except Exception as e:  # noqa
            row["error"] = str(e)[:200].replace(KEY, "***")
        row["ms"] = int((time.time() - t0) * 1000)
        row["ok"] = row.get("status") == 200 and not row.get("error") and (row.get("rows") or 0) > 0
        out["results"].append(row)
        print(("OK  " if row["ok"] else "--  ") + path, params, row.get("rows"), row.get("error", ""))
    # symbol finder: index / commodity lists filtered by name
    try:
        il = requests.get(B + "index-list", params={"apikey": KEY}, timeout=60).json()
        out["indexFind"] = [r for r in il if any(k in (r.get("name") or "").lower() for k in ("400", "600", "midcap", "smallcap", "small cap", "mid cap"))][:40]
        cl = requests.get(B + "commodities-list", params={"apikey": KEY}, timeout=60).json()
        out["commodities"] = [(r.get("symbol"), r.get("name")) for r in cl]
    except Exception as e:  # noqa
        out["findErr"] = str(e)[:150]
    try:
        out["volFind"] = [r for r in il if any(k in (r.get("name") or "").lower() for k in ("volatil", "vix", "skew", "put/call", "put call"))][:60]
    except Exception:  # noqa
        pass
    # Cboe daily options market statistics (free, no key): which formats respond from the Actions runner
    cb = {}
    for name, url in [("cdnJson", "https://cdn.cboe.com/data/us/options/market_statistics/daily/2026-11-27_daily_options"),
                      ("html", "https://www.cboe.com/us/options/market_statistics/daily/?dt=2026-11-27"),
                      ("htmlNew", "https://www.cboe.com/markets/us/options/market-statistics/daily?dt=2026-11-27")]:
        try:
            r = requests.get(url, timeout=30, headers={"User-Agent": "Mozilla/5.0 (DMWP research robot)"})
            t = r.text or ""
            i = t.find("PUT/CALL")
            cb[name] = {"status": r.status_code, "ctype": r.headers.get("content-type"), "len": len(t), "head": t[:1500],
                        "around": t[max(0, i - 800):i + 1500] if i >= 0 else None, "nextData": "__NEXT_DATA__" in t}
        except Exception as e:  # noqa
            cb[name] = {"error": str(e)[:200]}
    out["cboe"] = cb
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
