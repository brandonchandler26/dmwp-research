"""Company research + calendars from FMP (needs FMP_API_KEY).

  data/research/<T>.json   stocks: TTM ratios, key metrics, analyst price targets & ratings, estimates,
                           5 years of income statements, earnings history + next date, insider trades, news
                           funds:  news
  data/calendar.json       next 45 days of earnings and dividends for your tickers (and the stocks inside
                           the funds you own), plus US economic releases (last 3 days with actuals, next 14)
Usage: fetch_research.py [TICKER ...]   (no args = whole universe)
"""
import datetime as dt
import sys
import time

import fmp
from common import DATA, universe, load_json, save_json, safe_name, now_iso


def pick(d, keys):
    return {k: d.get(k) for k in keys if d and d.get(k) is not None}


RATIO_KEYS = ["priceToEarningsRatioTTM", "forwardPriceToEarningsGrowthRatioTTM", "priceToEarningsGrowthRatioTTM", "priceToBookRatioTTM",
              "priceToSalesRatioTTM", "priceToFreeCashFlowRatioTTM", "grossProfitMarginTTM", "operatingProfitMarginTTM", "netProfitMarginTTM",
              "currentRatioTTM", "quickRatioTTM", "debtToEquityRatioTTM", "dividendYieldTTM", "dividendPayoutRatioTTM", "interestCoverageRatioTTM"]
METRIC_KEYS = ["marketCap", "enterpriseValueTTM", "evToEBITDATTM", "evToSalesTTM", "freeCashFlowYieldTTM", "earningsYieldTTM",
               "returnOnEquityTTM", "returnOnAssetsTTM", "returnOnInvestedCapitalTTM", "netDebtToEBITDATTM"]
INC_KEYS = ["date", "fiscalYear", "period", "revenue", "grossProfit", "operatingIncome", "ebitda", "netIncome", "eps", "epsDiluted"]


def research(t, kind):
    out = {"t": t, "at": now_iso(), "src": "FMP"}
    def safe(name, fn):
        try:
            v = fn()
            if v:
                out[name] = v
        except Exception as e:  # noqa
            out.setdefault("err", []).append(f"{name}: {str(e)[:80]}")
    if kind == "EQUITY":
        safe("ratios", lambda: pick(fmp.one("ratios-ttm", symbol=t), RATIO_KEYS))
        safe("metrics", lambda: pick(fmp.one("key-metrics-ttm", symbol=t), METRIC_KEYS))
        safe("target", lambda: fmp.one("price-target-consensus", symbol=t))
        safe("grades", lambda: fmp.one("grades-consensus", symbol=t))
        safe("estimates", lambda: sorted([pick(e, ["date", "epsAvg", "epsLow", "epsHigh", "revenueAvg", "numAnalystsEps"]) for e in (fmp.get("analyst-estimates", symbol=t, period="annual", limit=4) or [])], key=lambda x: x.get("date", "")))
        safe("income", lambda: [pick(r, INC_KEYS) for r in (fmp.get("income-statement", symbol=t, limit=5) or [])])
        def earn():
            rows = fmp.get("earnings", symbol=t) or []
            today = dt.date.today().isoformat()
            past = [pick(r, ["date", "epsActual", "epsEstimated", "revenueActual", "revenueEstimated"]) for r in rows if r.get("date", "") <= today and r.get("epsActual") is not None][:8]
            nxt = sorted([r for r in rows if r.get("date", "") > today], key=lambda r: r["date"])[:1]
            return {"past": past, "next": pick(nxt[0], ["date", "epsEstimated", "revenueEstimated"]) if nxt else None}
        safe("earnings", earn)
        safe("insider", lambda: [pick(r, ["transactionDate", "reportingName", "typeOfOwner", "transactionType", "securitiesTransacted", "price", "securitiesOwned", "url"]) for r in (fmp.get("insider-trading/search", symbol=t, limit=12) or [])])
    safe("news", lambda: [pick(n, ["publishedDate", "publisher", "site", "title", "url", "text"]) for n in (fmp.get("news/stock", symbols=t, limit=8) or [])])
    return out


def calendars(tickers, meta):
    today = dt.date.today()
    mine = set(tickers)
    # the stocks inside the funds you track count too (earnings that move your funds)
    by = (load_json(DATA / "holdings" / "by_stock.json", {}) or {}).get("map", {})
    inside = {k: v for k, v in by.items() if any(w >= 1.0 for _, w in v)}
    want = mine | set(inside)
    cal = {"at": now_iso(), "earnings": [], "dividends": [], "economic": []}
    try:
        rows = fmp.get("earnings-calendar", **{"from": today.isoformat(), "to": (today + dt.timedelta(days=45)).isoformat()}) or []
        cal["earnings"] = sorted([{**pick(r, ["symbol", "date", "epsEstimated", "revenueEstimated", "epsActual"]), "mine": r["symbol"] in mine,
                                   "via": [f"{f} {w:.1f}%" for f, w in inside.get(r["symbol"], [])[:4]]} for r in rows if r.get("symbol") in want], key=lambda r: r["date"])
    except Exception as e:  # noqa
        print("earnings calendar fail", e)
    try:
        rows = fmp.get("dividends-calendar", **{"from": (today - dt.timedelta(days=7)).isoformat(), "to": (today + dt.timedelta(days=45)).isoformat()}) or []
        cal["dividends"] = sorted([pick(r, ["symbol", "date", "recordDate", "paymentDate", "declarationDate", "dividend", "yield", "frequency"]) for r in rows if r.get("symbol") in mine], key=lambda r: r["date"])
    except Exception as e:  # noqa
        print("dividend calendar fail", e)
    try:
        rows = fmp.get("economic-calendar", **{"from": (today - dt.timedelta(days=3)).isoformat(), "to": (today + dt.timedelta(days=14)).isoformat()}) or []
        cal["economic"] = sorted([pick(r, ["date", "event", "impact", "previous", "estimate", "actual", "unit"]) for r in rows
                                  if r.get("country") == "US" and r.get("impact") in ("High", "Medium")], key=lambda r: r["date"])
    except Exception as e:  # noqa
        print("economic calendar fail", e)
    save_json(DATA / "calendar.json", cal, compact=False)
    print(f"calendar: {len(cal['earnings'])} earnings, {len(cal['dividends'])} dividends, {len(cal['economic'])} economic")


def main():
    if not fmp.on():
        print("no FMP key; skipping research"); return
    meta = load_json(DATA / "meta.json", {}) or {}
    import re
    only = [x for x in re.split(r"[\s,;]+", " ".join(sys.argv[1:]).upper()) if re.fullmatch(r"[A-Z0-9.\-]{1,12}", x)]
    tickers = only or [t for t in universe() if not t.startswith("^") and "=" not in t and not t.endswith(".NYB")]
    t0, n = time.time(), 0
    for t in tickers:
        if time.time() - t0 > 420:
            print("research: time budget reached"); break
        kind = (meta.get(t) or {}).get("type")
        try:
            save_json(DATA / "research" / f"{safe_name(t)}.json", research(t, "EQUITY" if kind == "EQUITY" else kind)); n += 1
        except Exception as e:  # noqa
            print(f"research fail {t}: {e}")
    print(f"research saved for {n} tickers")
    if not only:
        calendars(tickers, meta)


if __name__ == "__main__":
    main()
