"""Daily ETF holdings: download, normalize, snapshot, and detect changes.

Adapters (config/universe.json -> holdings):
  ssga      State Street SPDR daily XLSX (SPY, XL* sectors, ...)
  invesco   Invesco daily CSV (QQQ, RSP, ...)
  vanguard  Vanguard JSON API (VOO, VTI, ...)          [verify on first run]
  ishares   iShares product page + CSV ajax endpoint   [needs product URL]
  url       Any CSV/XLSX download link you paste in
  top10     Yahoo top-10 holdings (works for every ETF and mutual fund)
  auto      Try by fund family, then fall back to top10

Outputs per fund:
  data/holdings/<T>/latest.json           normalized snapshot
  data/holdings/<T>/hist/<YYYY-MM-DD>.json last 90 snapshots
  data/holdings/<T>/changes.json          rolling change log (last 400 events)
And across funds:
  data/holdings/index.json                which funds, as-of, source, counts
  data/holdings_changes.json              last 30 days of events, all funds
"""
import io
import re
import sys
import datetime as dt

import requests

from common import DATA, CONFIG, load_json, save_json, safe_name, update_status
from holdings_diff import diff

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36",
      "Accept": "*/*"}

COLS = {
    "tk": ["ticker", "holding ticker", "symbol", "ticker symbol", "issuer ticker"],
    "nm": ["name", "security name", "holding", "holding name", "description", "security description", "issuer name"],
    "w": ["weight", "weight (%)", "% of net assets", "% of funds", "percent of fund", "% weight", "weighting", "% of fund", "portfolio %", "market value weight", "% net assets", "percentweight"],
    "sh": ["shares", "shares held", "quantity", "shares/par value", "par value", "shares/par", "position", "shares or par"],
    "id": ["cusip", "identifier", "security identifier", "isin", "sedol"],
    "sec": ["sector", "gics sector", "industry sector", "asset class sector"],
    "ac": ["asset class", "security type", "class of shares", "type"],
    "mv": ["market value", "marketvalue", "notional value", "value"],
}


def _norm(s):
    return re.sub(r"\s+", " ", str(s or "").strip().lower())


def _num(x):
    if x is None:
        return None
    if isinstance(x, (int, float)):
        return float(x) if x == x else None
    s = str(x).replace(",", "").replace("%", "").replace("$", "").strip()
    if s in ("", "-", "--", "nan", "None"):
        return None
    try:
        return float(s)
    except ValueError:
        return None


def normalize_table(rows):
    """rows: list of lists (header somewhere near the top). Returns holdings list."""
    hdr_i, colmap = None, {}
    for i, r in enumerate(rows[:40]):
        cells = [_norm(c) for c in r]
        has_w = any(c in COLS["w"] for c in cells)
        has_n = any(c in COLS["nm"] + COLS["tk"] for c in cells)
        if has_w and has_n:
            hdr_i = i
            for j, c in enumerate(cells):
                for key, names in COLS.items():
                    if key not in colmap and c in names:
                        colmap[key] = j
            break
    if hdr_i is None:
        raise ValueError("could not find a header row with name/ticker + weight")
    out = []
    for r in rows[hdr_i + 1:]:
        def g(key):
            j = colmap.get(key)
            return r[j] if j is not None and j < len(r) else None
        w = _num(g("w"))
        nm = str(g("nm") or "").strip()
        tk = str(g("tk") or "").strip()
        if w is None or (not nm and not tk):
            continue
        if tk in ("-", "--", "nan"):
            tk = ""
        out.append({"tk": tk.upper(), "nm": nm, "w": w, "sh": _num(g("sh")), "id": str(g("id") or "").strip(),
                    "sec": str(g("sec") or "").strip(), "ac": str(g("ac") or "").strip(), "mv": _num(g("mv"))})
    # Some issuers give weights as fractions
    tot = sum(h["w"] for h in out)
    if 0.5 < tot < 1.5:
        for h in out:
            h["w"] *= 100
    return out


def rows_from_bytes(content, kind):
    import pandas as pd
    if kind == "xlsx":
        df = pd.read_excel(io.BytesIO(content), header=None, dtype=object)
    else:
        text = content.decode("utf-8-sig", errors="replace")
        lines = text.splitlines()
        import csv
        return list(csv.reader(lines))
    return df.where(df.notna(), None).values.tolist()


def get(url, accept=None, **kw):
    h = dict(UA)
    if accept:
        h["Accept"] = accept
    r = requests.get(url, headers=h, timeout=90, **kw)
    r.raise_for_status()
    return r


def a_ssga(t, cfg):
    url = f"https://www.ssga.com/us/en/intermediary/library-content/products/fund-data/etfs/us/holdings-daily-us-en-{t.lower()}.xlsx"
    return normalize_table(rows_from_bytes(get(url).content, "xlsx")), True


def a_invesco(t, cfg):
    url = ("https://www.invesco.com/us/financial-products/etfs/holdings/main/holdings/0"
           f"?audienceType=Investor&action=download&ticker={t}")
    return normalize_table(rows_from_bytes(get(url, accept="text/csv,application/octet-stream,*/*;q=0.8").content, "csv")), True


def a_invesco_api(t, cfg):
    url = f"https://dng-api.invesco.com/cache/v1/accounts/en_US/shareclasses/{t}/holdings/fund?idType=ticker"
    js = get(url, accept="application/json").json()
    rows = js.get("holdings") or []
    out = []
    for e in rows:
        w = _num(e.get("percentageOfTotalNetAssets") or e.get("weight"))
        if w is None:
            continue
        out.append({"tk": str(e.get("ticker") or "").upper(), "nm": e.get("issuerName") or e.get("name") or "",
                    "w": w, "sh": _num(e.get("units") or e.get("shares")), "id": e.get("cusip") or "",
                    "sec": e.get("gicsSectorDescription") or e.get("sector") or "", "mv": _num(e.get("marketValueBase"))})
    if not out:
        raise ValueError("invesco api returned no holdings")
    return out, True


def a_vanguard(t, cfg):
    ents, start = [], 1
    while True:  # paged, 500 per page
        url = f"https://investor.vanguard.com/vmf/api/{t}/portfolio-holding/stock.json?start={start}&count=500"
        js = get(url, accept="application/json").json()
        page = (js.get("fund") or {}).get("entity") or js.get("entity") or []
        ents += page
        size = js.get("size") or 0
        if not page or len(ents) >= size or len(page) < 500:
            break
        start += 500
    out = []
    for e in ents:
        w = _num(e.get("percentWeight"))
        if w is None:
            continue
        out.append({"tk": str(e.get("ticker") or "").upper(), "nm": e.get("longName") or e.get("shortName") or "",
                    "w": w, "sh": _num(e.get("sharesHeld")), "id": e.get("cusip") or "", "sec": e.get("sectorName") or "",
                    "mv": _num(e.get("marketValue"))})
    if not out:
        raise ValueError("vanguard returned no entities")
    return out, len(out) > 50


def a_ishares(t, cfg):
    base = cfg.get("url", "").rstrip("/")
    if not base:
        raise ValueError("ishares adapter needs 'url' (product page)")
    m = re.search(r"/products/(\d+)", base)
    url = f"https://www.ishares.com/us/products/{m.group(1)}/x/latest-holdings.csv" if m else \
        f"{base}/1467271812596.ajax?fileType=csv&fileName={t}_holdings&dataType=fund"
    return normalize_table(rows_from_bytes(get(url).content, "csv")), True


def a_url(t, cfg):
    url = cfg["url"]
    r = get(url)
    kind = "xlsx" if (url.lower().endswith((".xlsx", ".xls")) or r.content[:2] == b"PK") else "csv"
    return normalize_table(rows_from_bytes(r.content, kind)), True


def a_top10(t, cfg):
    import yfinance as yf
    th = yf.Ticker(t).funds_data.top_holdings
    if th is None or th.empty:
        raise ValueError("no top holdings")
    return [{"tk": str(i).upper(), "nm": str(r.get("Name", "")), "w": float(r.get("Holding Percent", 0)) * 100,
             "sh": None, "id": "", "sec": ""} for i, r in th.iterrows()], False


ADAPTERS = {"ssga": a_ssga, "invesco": a_invesco, "invesco_api": a_invesco_api, "vanguard": a_vanguard, "ishares": a_ishares,
            "url": a_url, "top10": a_top10}

FAMILY_GUESS = [("state street", "ssga"), ("spdr", "ssga"), ("invesco", "invesco"), ("vanguard", "vanguard")]


def pick_adapters(t, cfg, meta):
    a = cfg.get("adapter", "auto")
    if a == "invesco":
        return ["invesco", "invesco_api", "top10"]
    if a != "auto":
        return [a] + (["top10"] if a != "top10" else [])
    fam = _norm((meta.get(t) or {}).get("family"))
    chain = [ad for key, ad in FAMILY_GUESS if key in fam]
    return chain[:1] + ["top10"]


def key_of(h):
    return (h.get("tk") or h.get("id") or h.get("nm") or "").upper()[:60]


def main():
    cfg_all = load_json(CONFIG / "universe.json", {})
    ws = load_json(CONFIG / "workspace.json", {}) or {}
    th = cfg_all.get("change_thresholds", {})
    funds = {k: v for k, v in cfg_all.get("holdings", {}).items() if not k.startswith("_")}
    for t in ws.get("holdingsTrack", []):
        funds.setdefault(t.upper(), {"adapter": "auto"})
    meta = load_json(DATA / "meta.json", {}) or {}
    today = dt.date.today().isoformat()
    index = load_json(DATA / "holdings" / "index.json", {}) or {}
    only = [a.upper() for a in sys.argv[1:] if not a.startswith("-")]
    log = []

    for t, cfg in funds.items():
        if only and t not in only:
            continue
        holdings, complete, used, err = None, False, None, []
        for ad in pick_adapters(t, cfg, meta):
            try:
                holdings, complete = ADAPTERS[ad](t, cfg)
                used = ad
                if holdings:
                    break
            except Exception as e:  # noqa
                err.append(f"{ad}: {str(e)[:120]}")
        if not holdings:
            print(f"{t}: FAILED {err}")
            log.append({"t": t, "ok": False, "err": err})
            continue
        for h in holdings:
            h["k"] = key_of(h)
        # merge duplicate keys (e.g., multiple cash lines)
        merged = {}
        for h in holdings:
            if h["k"] in merged:
                m = merged[h["k"]]
                m["w"] += h["w"]
                if h.get("sh") and m.get("sh"):
                    m["sh"] += h["sh"]
            else:
                merged[h["k"]] = dict(h)
        holdings = sorted(merged.values(), key=lambda h: -h["w"])
        snap = {"etf": t, "asOf": today, "source": used, "complete": complete, "n": len(holdings),
                "holdings": [{k: v for k, v in h.items() if v not in (None, "")} for h in holdings]}

        folder = DATA / "holdings" / safe_name(t)
        prev = load_json(folder / "latest.json")
        # sanity gate: a half-loaded or garbled file must not replace good holdings (and fake a wave of sells)
        wsum = sum(h["w"] for h in holdings)
        bad = None
        if complete and not (80 <= wsum <= 120):
            bad = f"weights sum to {wsum:.1f}%"
        elif prev and prev.get("complete") and complete and len(holdings) < 0.6 * prev.get("n", 0):
            bad = f"only {len(holdings)} holdings vs {prev.get('n')} last time"
        if bad:
            print(f"{t}: REJECTED snapshot ({bad}); kept {prev.get('asOf') if prev else 'nothing'}")
            log.append({"t": t, "ok": False, "err": err + [f"rejected: {bad}; kept previous holdings"]})
            continue
        if prev and prev.get("asOf") == today:
            # re-run on same day: diff against the previous day's snapshot instead
            hist = sorted((folder / "hist").glob("*.json"))
            older = [p for p in hist if p.stem < today]
            prev = load_json(older[-1]) if older else None
        events, flow = diff(prev, snap, th.get("weight_pct_pts", 0.10), th.get("share_change_pct", 1.0))
        save_json(folder / "latest.json", snap)
        save_json(folder / "hist" / f"{today}.json", snap)
        for old in sorted((folder / "hist").glob("*.json"))[:-90]:
            old.unlink()
        ch = load_json(folder / "changes.json", {"etf": t, "days": []})
        ch["days"] = [d for d in ch["days"] if d["d"] != today]
        if prev:
            ch["days"].append({"d": today, "from": prev.get("asOf"), "flow": flow, "ev": events})
        ch["days"] = ch["days"][-120:]
        save_json(folder / "changes.json", ch)
        index[t] = {"asOf": today, "source": used, "complete": complete, "n": len(holdings),
                    "events": len(events), "flow": flow}
        log.append({"t": t, "ok": True, "src": used, "n": len(holdings), "events": len(events), "err": err})
        print(f"{t}: {used} n={len(holdings)} complete={complete} events={len(events)} flow={flow} {('ERR ' + ' | '.join(err)) if err else ''}")

    save_json(DATA / "holdings" / "index.json", index)
    # Aggregate feed (last 30 days)
    cutoff = (dt.date.today() - dt.timedelta(days=30)).isoformat()
    feed = []
    for t in index:
        ch = load_json(DATA / "holdings" / safe_name(t) / "changes.json", {}) or {}
        for d in ch.get("days", []):
            if d["d"] >= cutoff:
                for e in d["ev"]:
                    feed.append({"etf": t, "d": d["d"], "flow": d.get("flow"), **e})
    feed.sort(key=lambda e: (e["d"], abs(e["dw"])), reverse=True)
    save_json(DATA / "holdings_changes.json", {"at": today, "ev": feed[:3000]})
    update_status("holdings", {"log": log})


if __name__ == "__main__":
    main()
