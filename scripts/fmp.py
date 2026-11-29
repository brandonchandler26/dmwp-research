"""Small Financial Modeling Prep client shared by the robot scripts (key from the FMP_API_KEY secret)."""
import os
import time

import requests

KEY = os.environ.get("FMP_API_KEY", "").strip()
BASE = "https://financialmodelingprep.com/stable/"


def on():
    return bool(KEY)


def get(path, retries=3, **params):
    """GET an FMP 'stable' endpoint -> parsed JSON (list/dict). Retries on rate limits / blips; raises on hard errors."""
    if not KEY:
        raise RuntimeError("no FMP_API_KEY")
    for k in range(retries):
        try:
            r = requests.get(BASE + path, params={**params, "apikey": KEY}, timeout=60)
            if r.status_code == 429 or r.status_code >= 500:
                time.sleep(1.5 * (k + 1)); continue
            if r.status_code in (401, 402, 403):
                raise RuntimeError(f"FMP {r.status_code} on {path}")
            r.raise_for_status()
            js = r.json()
            if isinstance(js, dict) and js.get("Error Message"):
                raise RuntimeError("FMP: " + str(js["Error Message"])[:150])
            return js
        except requests.RequestException:
            if k == retries - 1:
                raise
            time.sleep(1.5 * (k + 1))
    return []


def one(path, **params):
    js = get(path, **params)
    return js[0] if isinstance(js, list) and js else (js if isinstance(js, dict) else None)


def pct(v):
    """FMP sends percentages as 12.3, '12.3%' or occasionally strings."""
    if v is None:
        return None
    if isinstance(v, str):
        v = v.replace("%", "").replace(",", "").strip()
        if not v:
            return None
    try:
        return float(v)
    except ValueError:
        return None


def actions(t):
    """Splits + dividends with record/payment/declaration dates. Dividend amounts are split-adjusted (adjDividend)
    so they match our split-adjusted prices; 'paid' keeps the amount as actually paid per share at the time."""
    divs = get("dividends", symbol=t) or []
    spl = get("splits", symbol=t) or []
    out = {"t": t, "src": "FMP",
           "splits": sorted([[s["date"][:10], round(float(s["numerator"]) / float(s["denominator"]), 6)] for s in spl
                             if s.get("numerator") and s.get("denominator") and float(s["numerator"]) != float(s["denominator"])]),
           "divs": sorted([[d["date"][:10], round(float(d.get("adjDividend") or d.get("dividend") or 0), 6), (d.get("paymentDate") or "")[:10],
                            (d.get("recordDate") or "")[:10], (d.get("declarationDate") or "")[:10], round(float(d.get("dividend") or 0), 6)]
                           for d in divs if (d.get("adjDividend") or d.get("dividend"))])}
    return out


def facts(t, kind):
    """Fund / company facts to merge into meta.json (only keys we can stand behind)."""
    m = {}
    if kind in ("ETF", "MUTUALFUND"):
        i = one("etf/info", symbol=t)
        if i:
            if i.get("expenseRatio") is not None:
                m["erPct"] = float(i["expenseRatio"]); m["erSrc"] = "FMP"
            if i.get("assetsUnderManagement"):
                m["aum"] = i["assetsUnderManagement"]
            if i.get("inceptionDate"):
                m["incepDate"] = i["inceptionDate"][:10]
            for a, b in (("etfCompany", "family"), ("holdingsCount", "nHold"), ("assetClass", "assetClass"), ("nav", "nav"), ("description", "desc"), ("website", "web")):
                if i.get(a) not in (None, ""):
                    m[b] = i[a]
    p = one("profile", symbol=t)
    if p:
        for a, b in (("companyName", "name"), ("sector", "sector"), ("industry", "industry"), ("country", "country"), ("beta", "beta"),
                     ("marketCap", "mcap"), ("ceo", "ceo"), ("fullTimeEmployees", "employees"), ("ipoDate", "ipoDate"), ("cusip", "cusip"),
                     ("isin", "isin"), ("lastDividend", "lastDiv"), ("exchange", "exch")):
            if p.get(a) not in (None, "", 0) and not (kind in ("ETF", "MUTUALFUND") and a in ("sector", "industry", "country", "ceo", "fullTimeEmployees")):
                m.setdefault(b, p[a])
        if kind not in ("ETF", "MUTUALFUND") and p.get("description"):
            m["desc"] = p["description"]
        if p.get("isFund") and kind not in ("ETF",):
            m["type"] = "MUTUALFUND"
    if m:
        m["factsSrc"] = "FMP"
    return m
