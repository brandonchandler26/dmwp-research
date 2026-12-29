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
    for part in range(12):
        rows = bulk("profile-bulk", part=part)
        if not rows:
            break
        if part == 0:
            note("profile fields", list(rows[0])[:45])
        for r in rows:
            ex = (r.get("exchange") or r.get("exchangeShortName") or "").upper()
            if ex == "NYSE":
                t = lambda k: str(r.get(k)).lower() == "true"
                U[r["symbol"]] = {"etf": t("isEtf"), "fund": t("isFund"), "act": t("isActivelyTrading"), "nm": r.get("companyName") or ""}
    note("NYSE in profile-bulk", len(U), "active", sum(u["act"] for u in U.values()), "etf", sum(u["etf"] for u in U.values()), "fund", sum(u["fund"] for u in U.values()))
    try:
        q = fmp.get("batch-exchange-quote", exchange="NYSE") or []
        new = [r["symbol"] for r in q if r["symbol"] not in U]
        note("NYSE exchange list", len(q), "not in profiles", len(new))
        for s in new:
            U[s] = {"etf": False, "fund": False, "act": True, "nm": ""}
    except Exception as e:  # noqa
        note("exchange list", e)
    try:
        n = 0
        for pg in range(60):
            rows = fmp.get("delisted-companies", page=pg, limit=100) or []
            if not rows:
                break
            for r in rows:
                if (r.get("exchange") or "").upper() == "NYSE" and r["symbol"] not in U:
                    U[r["symbol"]] = {"etf": False, "fund": False, "act": False, "nm": r.get("companyName") or "", "off": (r.get("delistedDate") or "")[:10]}; n += 1
        note("delisted NYSE added", n)
    except Exception as e:  # noqa
        note("delisted", e)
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

    def load(d):
        rows = bulk("eod-bulk", date=d)
        P[d] = {r["symbol"]: (f(r.get("close")), f(r.get("adjClose"))) for r in rows if r.get("symbol") in U and (f(r.get("volume")) or 0) > 0}
        if len(P) % 50 == 0:
            note(len(P), "days loaded")

    def save(stage):
        res = {}
        for a, b in zip(days, days[1:]):
            if len(P.get(a) or {}) > 500 and len(P.get(b) or {}) > 500:
                res[b] = count(P[a], P[b], U)
        OUT.parent.mkdir(parents=True, exist_ok=True)
        OUT.write_text(json.dumps({"at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"), "stage": stage, "notes": NOTES,
                                   "traded": {d: len(P[d]) for d in sorted(P)}, "days": res}, separators=(",", ":")) + "\n")
    first = [d for d in days if "2024-05-15" <= d <= "2024-08-20" or "2025-02-20" <= d <= "2025-05-10" or d >= "2026-10-01"]
    import sys
    want = first if sys.argv[1:] == ["first"] else days
    with ThreadPoolExecutor(4) as ex:
        list(ex.map(load, want))
    save(sys.argv[1] if len(sys.argv) > 1 else "all")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # noqa
        note("FAILED", type(e).__name__, e, traceback.format_exc()[-600:])
        OUT.parent.mkdir(parents=True, exist_ok=True)
        OUT.write_text(json.dumps({"stage": "failed", "notes": NOTES}) + "\n")
        raise SystemExit("test failed; see the notes file")
