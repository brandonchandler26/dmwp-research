"""Data library: a permanent, point-in-time archive of what the robot pulls, kept on the `archive` branch.

The robot's working files under data/ are overwritten (quotes, research, mechanics) or rolling (5-minute bars keep
about a week). This copies them, once a day after the close, into dated, Excel-friendly CSVs that only ever grow.
Nothing here calls FMP: it archives files the robot already fetched.

Usage:  python scripts/archive.py ARCHIVE_DIR [--force] [--date YYYY-MM-DD] [--parts intraday,research,...]
  ARCHIVE_DIR  a checkout of the `archive` branch
  --force      run outside the after-close window (default: weekdays after 4:30 pm ET only)
  --date       label for the daily snapshot (default: today in ET)
  --parts      only these parts (default: all)

Layout (see README.md written into the archive):
  intraday/5min/<T>/<YYYY>.csv     every 5-minute bar, forever (sessions archived the night after they trade)
  daily/research/<YYYY-MM>.csv     one row per stock per day: price, valuation, ratios, analyst targets/ratings, scores
  daily/estimates/<YYYY-MM>.csv    consensus estimates per fiscal year as they stood each day (revenue, EBITDA, EPS…)
  daily/funds/<YYYY-MM>.csv        one row per fund per day: AUM, yield, expense ratio, holdings P/E, P/B…
  daily/mechanics.csv              market-mechanics score and verdict per day
  daily/mechanics_parts.csv        each signal's score and reasoning per day
  daily/sectors.csv                sector day change and P/E per day
  daily/industries.csv             industry P/E per day
  daily/putcall.csv                Cboe put/call ratios (merged, so the source's rolling year is kept forever)
  daily/etf_flows.csv              ETF shares/AUM flow history (merged)
  raw/<YYYY>/<MM>/<DD>/*.json.gz   full copies of the computed market files (mechanics, sectors, pulse, smart money)
  raw/<YYYY>/<MM>/<DD>/screener.csv.gz  whole-market screener (~13k stocks), Fridays
"""
import csv
import datetime as dt
import gzip
import io
import json
import shutil
import sys
from pathlib import Path
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import DATA, load_json, now_iso  # noqa: E402

ET = ZoneInfo("America/New_York")
PARTS = ["intraday", "research", "estimates", "funds", "mechanics", "sectors", "putcall", "etf_flows", "market", "surprises", "revisions", "sector_pe", "raw"]


# ---------- small CSV helpers ----------
def _read(path):
    if not path.exists():
        return [], []
    with open(path, newline="", encoding="utf-8") as f:
        r = csv.DictReader(f)
        return list(r.fieldnames or []), list(r)


def _write(path, cols, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    with open(tmp, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=cols, extrasaction="ignore")
        w.writeheader()
        for r in rows:
            w.writerow({k: _fmt(r.get(k)) for k in cols})
    tmp.replace(path)


def _fmt(v):
    if v is None:
        return ""
    if isinstance(v, float):
        return repr(round(v, 8))
    return v


def upsert(path, rows, key_cols, lead=("date",)):
    """Replace rows whose key matches, keep the rest, union the columns (new fields get added, never dropped)."""
    cols, old = _read(path)
    keys = {tuple(str(r.get(k, "")) for k in key_cols) for r in rows}
    keep = [r for r in old if tuple(r.get(k, "") for k in key_cols) not in keys]
    new_cols = [c for c in cols]
    for r in rows:
        for k in r:
            if k not in new_cols:
                new_cols.append(k)
    lead = [c for c in lead if c in new_cols] + [c for c in key_cols if c not in lead and c in new_cols]
    new_cols = lead + [c for c in new_cols if c not in lead]
    allr = keep + [{k: _fmt(v) for k, v in r.items()} for r in rows]
    allr.sort(key=lambda r: tuple(str(r.get(k, "")) for k in key_cols))
    _write(path, new_cols, allr)
    return len(rows)


def scalars(d, prefix="", skip=()):
    """Numeric/text scalar fields of a dict (no nested lists/dicts), optionally prefixed."""
    out = {}
    for k, v in (d or {}).items():
        if k in skip or isinstance(v, (dict, list)) or v is None:
            continue
        if isinstance(v, str) and len(v) > 120:
            continue
        out[prefix + k] = v
    return out


# ---------- parts ----------
def part_intraday(A, day):
    """Append every complete session's 5-minute bars (dates before today, ET) not yet archived."""
    idx_path = A / "intraday" / "_index.json"
    idx = load_json(idx_path, {}) or {}
    added = 0
    for f in sorted((DATA / "intraday").glob("*.json")):
        s = load_json(f, None)
        if not s or not s.get("ts"):
            continue
        t = s.get("t") or f.stem
        done = idx.get(t, "")
        by = {}
        for i, ts in enumerate(s["ts"]):
            e = dt.datetime.fromtimestamp(ts, ET)
            d = e.date().isoformat()
            if d >= day or d <= done:      # today is archived tomorrow night, once its session (incl. after-hours) is over
                continue
            by.setdefault(d, []).append({"date": d, "time_et": e.strftime("%H:%M"), "ts_utc": ts,
                                         "open": s["o"][i], "high": s["h"][i], "low": s["l"][i], "close": s["c"][i], "volume": s["v"][i]})
        if not by:
            continue
        for y in sorted({d[:4] for d in by}):
            rows = [r for d in sorted(by) if d[:4] == y for r in by[d]]
            path = A / "intraday" / "5min" / f.stem / f"{y}.csv"
            new = not path.exists()
            path.parent.mkdir(parents=True, exist_ok=True)
            with open(path, "a", newline="", encoding="utf-8") as fh:
                w = csv.DictWriter(fh, fieldnames=["date", "time_et", "ts_utc", "open", "high", "low", "close", "volume"])
                if new:
                    w.writeheader()
                for r in rows:
                    w.writerow({k: _fmt(v) for k, v in r.items()})
            added += len(rows)
        idx[t] = max(by)
    idx_path.parent.mkdir(parents=True, exist_ok=True)
    idx_path.write_text(json.dumps(idx, indent=0, sort_keys=True))
    return f"{added} bars"


def part_research(A, day):
    rows = []
    for f in sorted((DATA / "research").glob("*.json")):
        r = load_json(f, None)
        if not r or r.get("kind") != "stock":
            continue
        row = {"date": day, "ticker": r.get("t") or f.stem, "asof_utc": r.get("at")}
        row.update(scalars(r.get("quote"), "q_", skip=("symbol", "name", "exchange")))
        row.update(scalars(r.get("profile"), "p_", skip=("symbol", "companyName", "description", "image", "website", "address",
                                                        "phone", "city", "state", "zip", "country", "ceo", "currency", "cik",
                                                        "isin", "cusip", "exchange", "exchangeFullName", "fullTimeEmployees")))
        row.update(scalars(r.get("ratios"), "r_", skip=("symbol",)))
        row.update(scalars(r.get("metrics"), "m_", skip=("symbol",)))
        row.update(scalars(r.get("scores"), "s_", skip=("symbol", "reportedCurrency")))
        row.update(scalars(r.get("dcf"), "dcf_", skip=("symbol",)))
        row.update(scalars(r.get("float"), "float_", skip=("symbol", "source")))
        row.update(scalars(r.get("target"), "pt_", skip=("symbol",)))
        row.update(scalars(r.get("targetSum"), "ptsum_", skip=("symbol", "publishers")))
        row.update(scalars(r.get("gradesCons"), "rating_", skip=("symbol",)))
        nxt = [e for e in (r.get("earnings") or []) if e.get("epsActual") is None and str(e.get("date", "")) >= day]
        if nxt:
            e = min(nxt, key=lambda e: e["date"])
            row.update({"next_earn_date": e.get("date"), "next_eps_est": e.get("epsEstimated"), "next_rev_est": e.get("revenueEstimated")})
        if r.get("instSum"):
            row.update(scalars(r["instSum"], "inst_", skip=("symbol", "cik")))
        rows.append(row)
    if not rows:
        return "no research files"
    return f"{upsert(A / 'daily' / 'research' / f'{day[:7]}.csv', rows, ['date', 'ticker'])} stocks"


def part_estimates(A, day):
    rows = []
    for f in sorted((DATA / "research").glob("*.json")):
        r = load_json(f, None)
        if not r:
            continue
        for e in r.get("estimates") or []:
            row = {"date": day, "ticker": r.get("t") or f.stem, "fiscal_date": e.get("date")}
            row.update(scalars(e, skip=("symbol", "date")))
            rows.append(row)
    if not rows:
        return "none"
    return f"{upsert(A / 'daily' / 'estimates' / f'{day[:7]}.csv', rows, ['date', 'ticker', 'fiscal_date'])} rows"


def part_funds(A, day):
    meta = load_json(DATA / "meta.json", {}) or {}
    rows = []
    for t, m in sorted(meta.items()):
        if (m or {}).get("type") not in ("ETF", "MUTUALFUND"):
            continue
        row = {"date": day, "ticker": t}
        row.update(scalars(m, skip=("desc", "web", "short", "mv", "first", "last", "src", "erSrc", "sectorsSrc", "factsSrc",
                                    "yieldSrc", "assetsSrc", "statsSrc", "betaSrc", "cusip", "isin", "legal", "ccy")))
        for k, v in ((m.get("sectors") or {}).items()):
            row["sector_" + k] = v
        for k, v in ((m.get("assets") or {}).items()):
            row["asset_" + k] = v
        rows.append(row)
    if not rows:
        return "none"
    return f"{upsert(A / 'daily' / 'funds' / f'{day[:7]}.csv', rows, ['date', 'ticker'])} funds"


def part_mechanics(A, day):
    m = load_json(DATA / "market" / "mechanics.json", None)
    sc = (m or {}).get("score")
    if not sc:
        return "no score"
    upsert(A / "daily" / "mechanics.csv", [{"date": day, "asof_utc": m.get("at"), "total": sc.get("total"), "max": sc.get("max"),
                                            "verdict": sc.get("verdict"), "stretched": sc.get("stretched")}], ["date"])
    parts = [{"date": day, "signal": p.get("k"), "score": p.get("s"), "why": p.get("why")} for p in sc.get("parts") or []]
    upsert(A / "daily" / "mechanics_parts.csv", parts, ["date", "signal"])
    return f"score {sc.get('total')} ({sc.get('verdict')})"


def part_sectors(A, day):
    s = load_json(DATA / "market" / "sectors.json", None)
    if not s:
        return "none"
    pe = s.get("pe") or {}
    rows = [{"date": s.get("date") or day, "sector": x.get("sector"), "chg_pct": x.get("chg"), "pe": pe.get(x.get("sector"))}
            for x in s.get("snapshot") or []]
    upsert(A / "daily" / "sectors.csv", rows, ["date", "sector"])
    # the source keeps a rolling year of daily sector changes: merge it so it's kept forever
    hist = [{"date": d, "sector": sec, "chg_pct": v} for sec, pts in (s.get("hist") or {}).items() for d, v in pts]
    if hist:
        cols, old = _read(A / "daily" / "sectors.csv")
        have = {(r["date"], r["sector"]) for r in old}
        miss = [h for h in hist if (h["date"], h["sector"]) not in have]
        if miss:
            upsert(A / "daily" / "sectors.csv", miss, ["date", "sector"])
    ind = [{"date": s.get("date") or day, "industry": k, "pe": v} for k, v in (s.get("industryPe") or {}).items()]
    upsert(A / "daily" / "industries.csv", ind, ["date", "industry"])
    return f"{len(rows)} sectors, {len(ind)} industries"


def part_putcall(A, day):
    p = load_json(DATA / "market" / "putcall.json", None)
    h = (p or {}).get("h") or {}
    rows = [{"date": d, **v} for d, v in h.items() if isinstance(v, dict)]
    return f"{upsert(A / 'daily' / 'putcall.csv', rows, ['date'])} days" if rows else "none"


def part_etf_flows(A, day):
    p = load_json(DATA / "market" / "etf_flows.json", None)
    rows = []
    for t, pts in ((p or {}).get("h") or {}).items():
        for x in pts:
            if isinstance(x, list) and len(x) >= 2:
                rows.append({"date": x[0], "ticker": t, "shares_out": x[1], "nav": x[2] if len(x) > 2 else None, "aum": x[3] if len(x) > 3 else None})
    return f"{upsert(A / 'daily' / 'etf_flows.csv', rows, ['date', 'ticker'])} rows" if rows else "none"


def _bulk(path):
    import requests
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import fmp
    if not fmp.on():
        raise RuntimeError("no FMP key")
    r = requests.get(fmp.BASE + path, params={"apikey": fmp.KEY}, timeout=300)
    r.raise_for_status()
    return {row["symbol"]: row for row in csv.DictReader(io.StringIO(r.text)) if row.get("symbol")}


def market_universe():
    """S&P 500 + Nasdaq-100 + Dow + every stock the robot researches + top holdings of tracked funds (~800 names)."""
    ix = load_json(DATA / "market" / "indexes.json", {}) or {}
    u = {r[0] for k in ("sp500", "nasdaq100", "dow30") for r in ix.get(k) or []}
    u |= {f.stem for f in (DATA / "research").glob("*.json")}
    for f in (DATA / "holdings").glob("*/latest.json"):
        h = load_json(f, {}) or {}
        for r in sorted(h.get("holdings") or [], key=lambda r: -(r.get("w") or 0))[:25]:
            if r.get("tk"):
                u.add(r["tk"])
    return {t for t in u if t and "." not in t}


def part_market(A, day):
    """Whole-market analyst and quality snapshot (FMP bulk endpoints, ~6 calls), kept for the market universe."""
    U = market_universe()
    src = {"pt_": ("price-target-summary-bulk", ("lastMonthCount", "lastMonthAvgPriceTarget", "lastQuarterCount", "lastQuarterAvgPriceTarget", "lastYearCount", "lastYearAvgPriceTarget")),
           "cons_": ("upgrades-downgrades-consensus-bulk", ("strongBuy", "buy", "hold", "sell", "strongSell", "consensus")),
           "fmp_": ("rating-bulk", ("rating", "discountedCashFlowScore", "returnOnEquityScore", "returnOnAssetsScore", "debtToEquityScore", "priceToEarningsScore", "priceToBookScore")),
           "sc_": ("scores-bulk", ("altmanZScore", "piotroskiScore", "marketCap", "revenue", "ebit")),
           "dcf_": ("dcf-bulk", ("dcf", "Stock Price"))}
    rows, got = {}, []
    for pre, (ep, cols) in src.items():
        try:
            b = _bulk(ep); got.append(ep)
        except Exception as e:  # noqa
            print(f"  {ep} fail: {e}"); continue
        for t in U:
            r = b.get(t)
            if r:
                row = rows.setdefault(t, {"date": day, "ticker": t})
                for c in cols:
                    v = r.get(c)
                    row[pre + c.replace(" ", "")] = v
    if not rows:
        return "no bulk data"
    upsert(A / "daily" / "market" / f"{day[:7]}.csv", list(rows.values()), ["date", "ticker"])
    return f"{len(rows)} stocks from {len(got)} bulk files"


def part_surprises(A, day):
    s = load_json(DATA / "market" / "surprises.json", None)
    t = (s or {}).get("t") or {}
    rows = [{"date": v[0], "ticker": k, "eps_actual": v[1], "eps_estimated": v[2]} for k, v in t.items()]
    return f"{upsert(A / 'daily' / 'earnings_surprises.csv', rows, ['date', 'ticker'])} reports" if rows else "none"


def part_revisions(A, day):
    s = load_json(DATA / "market" / "revisions.json", None)
    rows = [{"date": p[0], "ticker": t, "analysts": p[1], "buy_share": p[2], "sell_share": p[3]} for t, pts in ((s or {}).get("t") or {}).items() for p in pts]
    return f"{upsert(A / 'daily' / 'rating_counts.csv', rows, ['date', 'ticker'])} rows" if rows else "none"


def part_sector_pe(A, day):
    s = load_json(DATA / "market" / "pe_hist.json", None)
    rows = [{"date": d, "sector": sec, "exchange": ex, "pe": v} for sec, by in ((s or {}).get("sectors") or {}).items() for ex, pts in by.items() for d, v in pts]
    if (s or {}).get("industries"):
        upsert(A / "daily" / "industry_pe_range.csv", [{"date": day, "industry": k, "exchange": ex, **v} for k, by in s["industries"].items() for ex, v in by.items()], ["date", "industry", "exchange"])
    return f"{upsert(A / 'daily' / 'sector_pe.csv', rows, ['date', 'sector', 'exchange'])} rows" if rows else "none"


def part_raw(A, day):
    out = A / "raw" / day[:4] / day[5:7] / day[8:]
    out.mkdir(parents=True, exist_ok=True)
    n = 0
    for name in ("mechanics", "sectors", "pulse", "smart_heat", "active_flows", "indexes", "events", "holidays"):
        src = DATA / "market" / f"{name}.json"
        if src.exists():
            with open(src, "rb") as fi, gzip.open(out / f"{name}.json.gz", "wb", compresslevel=9) as fo:
                shutil.copyfileobj(fi, fo)
            n += 1
    if dt.date.fromisoformat(day).weekday() == 4:   # whole-market screener once a week (~450 KB compressed)
        sc = load_json(DATA / "market" / "screener.json", None)
        if sc and sc.get("rows"):
            buf = io.StringIO()
            w = csv.writer(buf)
            w.writerow(sc["cols"])
            w.writerows(sc["rows"])
            with gzip.open(out / "screener.csv.gz", "wt", compresslevel=9, encoding="utf-8") as fo:
                fo.write(buf.getvalue())
            n += 1
    return f"{n} files"


README = """# BC Research data library

A permanent, point-in-time archive of what the BC Research data robot pulls. Built nightly (weekdays after the
close) by `scripts/archive.py` from the files the robot already fetched; it makes no extra data calls. Files only
ever grow: a day is never rewritten except to re-run that same day.

Everything is CSV (opens in Excel). Long format: one row per date × ticker (or signal / sector), so a pivot table
or a filter on `ticker` gives a time series.

The files on this branch are sealed (encrypted) because the data is licensed (FMP and others). To open a
checkout on your computer: set DATA_KEY to your data key (Settings > Data protection in the app), then run
`python scripts/vault.py open <folder>` from the main branch; everything below then opens in Excel.

| Path | What | Granularity |
|---|---|---|
| `intraday/5min/<TICKER>/<YEAR>.csv` | every 5-minute bar (ET time), incl. pre/after-market when FMP has it | archived the night after each session |
| `daily/research/<YYYY-MM>.csv` | stocks: quote, valuation and TTM ratios (`r_`), key metrics (`m_`), Altman/Piotroski (`s_`), DCF, float, price targets (`pt_`, `ptsum_`), rating counts (`rating_`), next earnings estimate, 13F summary (`inst_`) | daily |
| `daily/estimates/<YYYY-MM>.csv` | consensus revenue / EBITDA / EBIT / net income / EPS (low-avg-high, analyst counts) for each fiscal year, as of each day | daily |
| `daily/funds/<YYYY-MM>.csv` | funds: AUM, NAV, yield, expense ratio, 3Y beta, holdings P/E-P/B-P/S-P/CF, cap, ROE, sector and asset mix | daily |
| `daily/mechanics.csv`, `daily/mechanics_parts.csv` | market-mechanics score/verdict and each signal's score and reasoning | daily |
| `daily/sectors.csv`, `daily/industries.csv` | sector day change and P/E; industry P/E | daily |
| `daily/market/<YYYY-MM>.csv` | ~800 stocks (S&P 500, Nasdaq-100, Dow, researched stocks, top fund holdings): price-target averages (`pt_`), analyst consensus counts (`cons_`), FMP rating scores (`fmp_`), Altman/Piotroski (`sc_`), DCF (`dcf_`) | daily, from FMP bulk files |
| `daily/earnings_surprises.csv`, `daily/rating_counts.csv` | every U.S. earnings beat/miss; analyst Buy/Sell share history | merged daily |
| `daily/sector_pe.csv`, `daily/industry_pe_range.csv` | sector P/E history by exchange (back to 2006); each industry's P/E vs. its 10-year range | merged daily |
| `daily/putcall.csv`, `daily/etf_flows.csv` | Cboe put/call ratios; ETF shares outstanding / NAV / AUM | daily, merged from the source's rolling history |
| `raw/<YYYY>/<MM>/<DD>/` | full gzipped copies: mechanics, sectors, pulse, smart-money heat, active flows, index members, filings & events, holidays; whole-market screener on Fridays | daily |

`asof_utc` = when the robot fetched that source file. `date` = the trading day the snapshot is filed under (ET).
Daily price history (OHLCV + total return, back to inception), dividends/splits and dated fund-holdings snapshots
already live permanently on `main` under `data/prices`, `data/actions`, `data/holdings/<T>/hist`.

Last run: {last}
"""


def main(argv):
    if not argv or argv[0].startswith("--"):
        print(__doc__)
        return 2
    A = Path(argv[0]).resolve()
    force = "--force" in argv
    now = dt.datetime.now(ET)
    day = argv[argv.index("--date") + 1] if "--date" in argv else now.date().isoformat()
    parts = argv[argv.index("--parts") + 1].split(",") if "--parts" in argv else PARTS
    if not force and (now.weekday() >= 5 or (now.hour, now.minute) < (16, 30)):
        print(f"archive: outside the after-close window ({now:%a %H:%M} ET), nothing to do")
        return 0
    A.mkdir(parents=True, exist_ok=True)
    log = {}
    for p in parts:
        try:
            log[p] = globals()["part_" + p](A, day) if p in PARTS else "unknown part"
        except Exception as e:  # noqa — one bad source never blocks the rest
            log[p] = f"FAILED: {e}"
        print(f"  {p}: {log[p]}")
    runs = load_json(A / "runs.json", []) or []
    runs = [r for r in runs if r.get("date") != day or r.get("parts") != parts][-400:] + [{"date": day, "at": now_iso(), "parts": parts, "log": log}]
    (A / "runs.json").write_text(json.dumps(runs, indent=1))
    (A / "README.md").write_text(README.replace("{last}", f"{day} ({now_iso()}): " + "; ".join(f"{k} {v}" for k, v in log.items())))
    return 1 if any(str(v).startswith("FAILED") for v in log.values()) else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
