"""Chunk 11: date-of-death worksheet vs an independent reference built from Treas. Reg. §20.2031-2(b) / -8(b).
Runs #/dod in headless Chrome for each case and compares FMV per share, value, alt-date FMV and receivables."""
import bisect, json, pathlib, re, sys, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
PORT = 8766
P = lambda t: json.loads((ROOT / f"data/prices/{t.replace('^', '_')}.json").read_text())
A = lambda t: json.loads((ROOT / f"data/actions/{t}.json").read_text()) if (ROOT / f"data/actions/{t}.json").exists() else {}
META = json.loads((ROOT / "data/meta.json").read_text())


def factor(acts, d):
    f = 1.0
    for sd, r in acts.get("splits", []):
        if sd > d:
            f *= r
    return f


def ref_value(t, ds, basis=None):
    """Independent: as-traded high/low/NAV per share held on `basis` (default ds)."""
    s, a = P(t), A(t)
    basis = basis or ds
    D = s["d"]
    if ds < D[0] or ds > D[-1]:
        return None, "out of range"
    nav = META.get(t, {}).get("type") == "MUTUALFUND"
    f = lambda d: factor(a, basis)
    if nav:
        j = bisect.bisect_right(D, ds) - 1
        return s["c"][j] * factor(a, basis), f"NAV {D[j]}"
    if ds in D:
        i = D.index(ds)
        return (s["h"][i] + s["l"][i]) / 2 * factor(a, basis), "mean"
    # weekend/holiday: nearest trading day each side; trading-day distance counts the non-trading date as half-way
    j = bisect.bisect_right(D, ds) - 1
    mb = (s["h"][j] + s["l"][j]) / 2 * factor(a, basis)
    ma = (s["h"][j + 1] + s["l"][j + 1]) / 2 * factor(a, basis)
    return (mb + ma) / 2, f"avg {D[j]} {D[j + 1]}"


def receivables(t, ds, sh):
    out = 0.0
    for r in A(t).get("divs", []):
        if len(r) > 2 and r[0] <= ds and r[2] and r[2] > ds:
            import datetime as dt
            if (dt.date.fromisoformat(ds) - dt.date.fromisoformat(r[0])).days < 45:
                out += float(r[1]) * factor(A(t), ds) * sh
    return out


def serve():
    h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
    h = type("Q", (http.server.SimpleHTTPRequestHandler,), {"log_message": lambda *a: None}); h = functools.partial(h, directory=str(ROOT))
    socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.TCPServer(("127.0.0.1", PORT), h)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


EXTRACT = r"""() => {
  const t = document.querySelector('#ddTbl'); if (!t) return {err: (document.querySelector('#ddRes')||{}).innerText||'no table'};
  const rows = []; const tr = [...t.rows];
  for (let k = 1; k < tr.length; k++) { const c = [...tr[k].cells].map(x => x.innerText.trim());
    if (tr[k].classList.contains('dodnote')) { if (rows.length) rows[rows.length-1].note = c[0]; continue; }
    if (tr[k].classList.contains('tot')) { rows.push({tot: c}); continue; }
    rows.push({cells: c}); }
  const head = document.querySelector('.dodprint .txt'); return {rows, head: head ? head.innerText : ''};
}"""

num = lambda x: float(re.sub(r"[^\d.\-]", "", x)) if x and re.search(r"\d", x) else None


def run(cases):
    srv = serve(); res = []
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        for c in cases:
            pg = b.new_page(viewport={"width": 1400, "height": 1000})
            st = {"label": "", "dod": c["dod"], "avd": c.get("avd", False), "lines": "\n".join(f"{t} {sh}" for t, sh in c["h"])}
            pg.add_init_script("localStorage.setItem('dmwp:dod', " + json.dumps(json.dumps(st)) + ")")
            pg.goto(f"http://127.0.0.1:{PORT}/index.html#/dod"); pg.wait_for_timeout(5000)
            res.append((c, pg.evaluate(EXTRACT))); pg.close()
        b.close()
    srv.shutdown()
    return res


CASES = [
    {"name": "Sun before AAPL 4:1 split", "dod": "2020-08-30", "h": [("AAPL", 100), ("NVDA", 10), ("XLU", 50), ("SPY", 20), ("KO", 30)]},
    {"name": "Fri before NVDA 10:1 split", "dod": "2024-06-07", "h": [("NVDA", 10)]},
    {"name": "July 4 holiday", "dod": "2025-07-04", "h": [("SPY", 10), ("AAPL", 10)]},
    {"name": "Black Monday (pre-1993)", "dod": "1987-10-19", "h": [("KO", 100), ("AAPL", 100)]},
    {"name": "Saturday before Black Monday (pre-1993 weekend)", "dod": "1987-10-17", "h": [("KO", 100), ("AAPL", 100)]},
    {"name": "Mutual funds on a Saturday + AVD", "dod": "2025-06-14", "avd": True, "h": [("PSDYX", 1000), ("ESIIX", 1000), ("FXAIX", 10)]},
    {"name": "SPY dividend receivable", "dod": "2025-12-24", "h": [("SPY", 100), ("XLU", 100)]},
    {"name": "Recent death, AVD in the future", "dod": "2026-10-01", "avd": True, "h": [("SPY", 10)]},
    {"name": "Aug 31 death -> AVD Feb 28", "dod": "2025-08-31", "avd": True, "h": [("SPY", 10)]},
]

if __name__ == "__main__":
    bad = 0
    sel = [c for c in CASES if not sys.argv[1:] or any(a in c["name"] for a in sys.argv[1:])]
    for c, r in run(sel):
        print(f"\n== {c['name']} ({c['dod']}{' + AVD' if c.get('avd') else ''})")
        if "err" in r:
            print("  PAGE:", r["err"][:200]); bad += 1; continue
        print("  header:", r["head"].replace("\n", " | "))
        rows = [x for x in r["rows"] if "cells" in x]
        for (t, sh), x in zip(c["h"], rows):
            app = num(x["cells"][6]); want, how = ref_value(t, c["dod"])
            ok = app is not None and want is not None and abs(app - want) < 0.00501
            bad += not ok
            line = f"  {'OK ' if ok else 'BAD'} {t}: app {x['cells'][6]} ref {want if want is None else round(want, 4)} ({how})"
            if c.get("avd") and len(x["cells"]) > 8:
                import datetime as dt
                y, m, d = map(int, c["dod"].split("-")); m += 6; y += (m - 1) // 12; m = (m - 1) % 12 + 1
                import calendar
                avd = f"{y}-{m:02d}-{min(d, calendar.monthrange(y, m)[1]):02d}"
                wa, how2 = ref_value(t, avd, basis=c["dod"])
                line += f" | AVD {avd} app {x['cells'][8]} ref {wa if wa is None else round(wa, 4)}"
            print(line)
            if "receivable" in (x.get("note") or "").lower() or "ex-dividend" in (x.get("note") or "").lower():
                print("     note:", re.sub(r"\s+", " ", x["note"])[-260:], "| ref receivable", round(receivables(t, c["dod"], sh), 2))
        for x in r["rows"]:
            if "tot" in x:
                print("  total row:", [v for v in x["tot"] if v])
    print("\nmismatches:", bad)
