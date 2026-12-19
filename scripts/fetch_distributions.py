"""Capital-gain distributions for every ETF and mutual fund the robot tracks.

FMP's dividend history (already in data/actions/<T>.json) doesn't say whether a payment was income or a capital
gain, and FMP has no capital-gain endpoint. This script adds:
  * capital-gain distributions per share by ex-date from Yahoo Finance (yfinance Ticker.capital_gains), which
    reports them separately from income dividends;
  * the short-term / long-term split where the fund company publishes it. iShares posts one table per year with
    short-term and long-term $/share, total, % of NAV, ex-date and pay date for every ETF that paid a gain
    (https://www.ishares.com/us/capital-gains-distributions).
Writes data/distributions/<T>.json: {"t", "cg": [[ex, amount, short, long, pay, pctNav, src], ...], "at"}.
Rows are merged with what's on file, so history kept from earlier runs is never lost. Outside capital-gain season
(Nov–Jan) a fund is re-checked at most every 5 days to keep the run short.
"""
import datetime as dt
import html
import re
import sys
import time

import requests

from common import DATA, load_json, save_json, safe_name, universe

OUT = DATA / "distributions"
UA = {"User-Agent": "Mozilla/5.0 (research robot; contact via GitHub repo)"}


def ishares_splits():
    """{ticker: {ex_iso: (short, long, total, pct, pay_iso)}} from the iShares capital-gain table."""
    out = {}
    try:
        r = requests.get("https://www.ishares.com/us/capital-gains-distributions", headers=UA, timeout=60)
        if r.status_code != 200:
            print(f"  iShares page: HTTP {r.status_code}")
            return out
        for row in re.findall(r"<tr[^>]*>(.*?)</tr>", r.text, flags=re.S | re.I):
            cells = [html.unescape(re.sub(r"<[^>]+>", " ", c)).strip() for c in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", row, flags=re.S | re.I)]
            cells = [re.sub(r"\s+", " ", c) for c in cells]
            if len(cells) < 7:
                continue
            m = re.search(r"\(([A-Z][A-Z0-9.]{0,6})\)\s*$", cells[0])
            if not m:
                continue
            num = lambda s: float(s.replace("$", "").replace(",", "").replace("%", "")) if re.match(r"^-?\$?[\d,.]+%?$", s.strip()) else 0.0
            ex, pay = to_iso(cells[5]), to_iso(cells[6])
            if not ex:
                continue
            out.setdefault(m.group(1), {})[ex] = (num(cells[1]), num(cells[2]), num(cells[3]), num(cells[4]), pay)
        print(f"  iShares capital-gain table: {sum(len(v) for v in out.values())} rows for {len(out)} ETFs")
    except Exception as e:  # noqa
        print(f"  iShares page failed: {e}")
    return out


def to_iso(s):
    s = (s or "").strip()
    for f in ("%m/%d/%y", "%m/%d/%Y", "%Y-%m-%d", "%b %d, %Y"):
        try:
            return dt.datetime.strptime(s, f).date().isoformat()
        except ValueError:
            pass
    return None


def yahoo_cg(t):
    import yfinance as yf
    s = yf.Ticker(t).capital_gains
    if s is None or len(s) == 0:
        return []
    return [[i.strftime("%Y-%m-%d"), round(float(v), 6)] for i, v in s.items() if v and float(v) > 0]


def main():
    meta = load_json(DATA / "meta.json", {}) or {}
    only = [a.upper() for a in sys.argv[1:] if not a.startswith("-")]
    funds = [t for t in universe() if (meta.get(t) or {}).get("type") in ("ETF", "MUTUALFUND")]
    if only:
        funds = [t for t in funds if t in only] or only
    today = dt.date.today()
    season = today.month in (11, 12, 1)
    ish = ishares_splits()
    n_new = n_cg = 0
    for t in funds:
        path = OUT / f"{safe_name(t)}.json"
        old = load_json(path, {}) or {}
        last = old.get("at", "")[:10]
        fresh = last and (today - dt.date.fromisoformat(last)).days < 5
        rows = {r[0]: r for r in old.get("cg", [])}
        fetched = not (fresh and not season and t not in ish and not only)
        if fetched:
            try:
                for ex, amt in yahoo_cg(t):
                    r = rows.get(ex) or [ex, amt, None, None, None, None, "Yahoo"]
                    r[1] = amt
                    rows[ex] = r
            except Exception as e:  # noqa
                print(f"  {t}: Yahoo capital gains failed: {e}")
            time.sleep(0.25)
        for ex, (st, lt, tot, pct, pay) in (ish.get(t) or {}).items():
            # match the Yahoo row on the same ex-date (or within 4 days); the issuer's figures win
            key = next((k for k in rows if abs((dt.date.fromisoformat(k) - dt.date.fromisoformat(ex)).days) <= 4), None)
            if key and key != ex:
                rows[ex] = rows.pop(key)
                rows[ex][0] = ex
            r = rows.get(ex) or [ex, tot, None, None, None, None, "iShares"]
            r[1], r[2], r[3], r[4], r[5], r[6] = tot or (st + lt), st, lt, pay, pct, "iShares"
            rows[ex] = r
        cg = sorted(rows.values(), key=lambda r: r[0])
        n_cg += bool(cg)
        if cg != old.get("cg") or fetched:
            n_new += cg != old.get("cg")
            # a file is written even with no gains, so the 5-day skip also covers funds that never pay one
            save_json(path, {"t": t, "cg": cg, "at": (dt.datetime.utcnow().isoformat(timespec="seconds") + "Z") if fetched else old.get("at")})
    print(f"distributions: {len(funds)} funds checked, {n_cg} with capital gains on file, {n_new} files changed")


if __name__ == "__main__":
    main()
