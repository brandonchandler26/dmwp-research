"""One-off test (branch nyse-breadth-test): can NYSE advancing/declining issues be counted from FMP's daily bulk file
closely enough for the Zweig Breadth Thrust? Counts several universe definitions for every session since 2024 and writes
only the daily totals. Nothing in the app reads this."""
import csv
import datetime as dt
import io
import json
import re
import time
import traceback
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests

import fmp

OUT = Path(__file__).resolve().parent.parent / "audit" / "results" / "nyse_breadth.json"
NOTES = []


def note(*a):
    s = " ".join(str(x) for x in a).replace(fmp.KEY or "~", "***")
    s = re.sub(r"apikey=[^&\s]+", "apikey=***", s)
    print(s, flush=True); NOTES.append(s)


def bulk(path, **p):
    for k in range(6):
        try:
            r = requests.get(fmp.BASE + path, params={**p, "apikey": fmp.KEY}, timeout=300)
            if r.status_code == 429 or r.status_code >= 500:
                time.sleep(12 * (k + 1)); continue
            if r.status_code != 200:
                note(path, p, "HTTP", r.status_code); return []
            return list(csv.DictReader(io.StringIO(r.text)))
        except requests.RequestException as e:
            note(path, p, type(e).__name__); time.sleep(5 * (k + 1))
    note(path, p, "gave up"); return []


def f(v):
    try:
        x = float(v)
        return x if x == x else None
    except (TypeError, ValueError):
        return None


def universe():
    U = {}
    q = fmp.get("batch-exchange-quote", exchange="NYSE", short="false") or []
    note("NYSE exchange list", len(q), "fields", sorted(q[0]) if q else None)
    for r in q:
        U[r["symbol"]] = {"etf": False, "fund": False, "act": True, "nm": r.get("name") or ""}
    for flag in ("etf", "fund"):
        try:
            rows = fmp.get("company-screener", exchange="NYSE", limit=10000, **{"isEtf" if flag == "etf" else "isFund": "true"}) or []
            hit = [r["symbol"] for r in rows if r["symbol"] in U]
            note("screener", flag, len(rows), "in list", len(hit))
            for t in hit:
                U[t][flag] = True
        except Exception as e:  # noqa
            note("screener", flag, e)
    n = 0
    try:
        for pg in range(60):
            rows = fmp.get("delisted-companies", page=pg, limit=100) or []
            if not rows or max((r.get("delistedDate") or "") for r in rows) < "2024-01-01":
                break
            for r in rows:
                if (r.get("exchange") or "").upper() == "NYSE" and r["symbol"] not in U:
                    U[r["symbol"]] = {"etf": False, "fund": False, "act": False, "nm": r.get("companyName") or ""}; n += 1
    except Exception as e:  # noqa
        note("delisted", e)
    note("delisted NYSE added", n)
    for s, u in U.items():
        nm = u["nm"].lower()
        u["pref"] = bool(re.search(r"-P", s)) or "preferred" in nm or "% " in nm
        u["wur"] = bool(re.search(r"-(W|U|R)[A-Z]*$", s)) or bool(re.search(r"\b(warrants?|units?|rights?)\b", nm))
    return U


VARIANTS = {
    "all": lambda u: True,
    "no_wur": lambda u: not u["wur"],
    "no_etf": lambda u: not u["etf"],
    "no_etf_wur": lambda u: not u["etf"] and not u["wur"],
    "stocks": lambda u: not (u["etf"] or u["fund"] or u["wur"] or u["pref"]),
}


def count(prev, cur, U):
    out = {}
    for px in (0, 1):                                    # 0 = close, 1 = adjusted close
        for v, ok in VARIANTS.items():
            a = d = n = 0
            for s, c in cur.items():
                p = prev.get(s)
                if not p or not ok(U[s]) or not c[px] or not p[px]:
                    continue
                x = round(c[px] - p[px], 6)
                if x > 0: a += 1
                elif x < 0: d += 1
                else: n += 1
            out[v + ("_adj" if px else "")] = [a, d, n]
    return out


def main():
    spy = fmp.get("historical-price-eod/light", symbol="SPY", **{"from": "2024-01-01"}) or []
    days = sorted({r["date"][:10] for r in spy})
    note("sessions", len(days), days[0], days[-1])
    U = universe()
    P = {}

    bad = []

    def load(t):
        try:
            r = fmp.get("historical-price-eod/light", symbol=t, **{"from": "2023-12-20"}) or []
            q = {x["date"][:10]: f(x.get("adjClose")) for x in fmp.get("historical-price-eod/dividend-adjusted", symbol=t, **{"from": "2023-12-20"}) or []}
            return t, [(x["date"][:10], f(x.get("price")), q.get(x["date"][:10])) for x in r if (f(x.get("volume")) or 0) > 0]
        except Exception as e:  # noqa
            bad.append(t)
            if len(bad) <= 3:
                note("history", t, e)
            return t, []
    t0 = time.time()
    with ThreadPoolExecutor(12) as ex:
        for t, rows in ex.map(load, list(U)):
            for d, c, ac in rows:
                P.setdefault(d, {})[t] = (c, ac)
    note("histories", len(U), "failed", len(bad), f"{time.time() - t0:.0f}s")

    def save(stage):
        res = {}
        last = {}
        for d in sorted(P):
            if last and d >= "2024-01-03" and d in days:
                res[d] = count(last, P[d], U)
            last.update(P[d])
        OUT.parent.mkdir(parents=True, exist_ok=True)
        OUT.write_text(json.dumps({"at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"), "stage": stage, "notes": NOTES,
                                   "traded": {d: len(P[d]) for d in sorted(P)}, "days": res}, separators=(",", ":")) + "\n")
    save("all")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # noqa
        note("FAILED", type(e).__name__, e, traceback.format_exc()[-600:])
        OUT.parent.mkdir(parents=True, exist_ok=True)
        OUT.write_text(json.dumps({"stage": "failed", "notes": NOTES}) + "\n")
        raise SystemExit("test failed; see the notes file")
