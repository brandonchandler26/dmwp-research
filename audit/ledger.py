"""Field ledger: open routes of the built app in headless Chrome and write every number shown to a CSV.
Usage: python audit/ledger.py OUT.csv '#/markets' '#/models/zzobzbd' ...
Rows: route, kind (cell|tile|text), label (row label / column header / tile title), value (as shown).
Data comes from the repo's own data/ files; the workspace is seeded from config/workspace.json. No FMP key,
so pages that need live FMP calls show what the robot files hold."""
import csv, json, sys, threading, functools, http.server, socketserver, pathlib
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
PORT = 8765

EXTRACT = r"""
() => {
  const num = /[-+−]?\$?\d[\d,]*(\.\d+)?\s*(%|bp|x|[KMBT]\b)?/;
  const out = [];
  const main = document.querySelector('main') || document.body;
  // table cells: label = first cell of the row + column header
  for (const t of main.querySelectorAll('table')) {
    const heads = [...(t.tHead ? t.tHead.rows[t.tHead.rows.length-1].cells : [])].map(c => c.innerText.trim());
    for (const tr of t.tBodies.length ? [...t.tBodies].flatMap(b => [...b.rows]) : [...t.rows]) {
      const cells = [...tr.cells]; const rl = cells[0] ? cells[0].innerText.trim().slice(0, 60) : '';
      cells.forEach((c, i) => { const v = c.innerText.trim(); if (i && num.test(v) && v.length < 40) out.push(['cell', rl + ' | ' + (heads[i] || i), v]); });
    }
  }
  // everything else: text nodes with a number, labelled by the nearest preceding heading/label
  const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  let n; while ((n = walker.nextNode())) {
    const v = n.textContent.trim(); if (!v || !num.test(v) || v.length > 80) continue;
    const el = n.parentElement; if (!el || el.closest('table') || el.closest('script,style')) continue;
    const box = el.closest('.tile,.card,.kpi,.stat,section,div');
    const lab = box ? (box.querySelector('h1,h2,h3,h4,.lbl,.label,.t,.k') || {}).innerText || '' : '';
    out.push(['text', (lab || '').trim().slice(0, 60), v]);
  }
  return out;
}
"""


def serve():
    h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
    h.log_message = lambda *a: None
    socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.TCPServer(("127.0.0.1", PORT), h)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def main(out, routes, width=1400):
    srv = serve()
    ws = json.loads((ROOT / "config/workspace.json").read_text())
    rows, errs = [], []
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        pg = b.new_page(viewport={"width": width, "height": 1000})
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.add_init_script("localStorage.setItem('dmwp:ws', " + json.dumps(json.dumps(ws)) + ")")
        for r in routes:
            # a route may carry localStorage settings: '#/models/x|dmwp:mtab=Risk|dmwp:mper=3Y'
            r, *kv = r.split("|")
            pg.goto(f"http://127.0.0.1:{PORT}/index.html{r}")
            if kv:
                for x in kv:
                    k, v = x.split("=", 1)
                    pg.evaluate("([k, v]) => localStorage.setItem(k, JSON.stringify(v))", [k, v])
                pg.reload()
            r = "|".join([r] + kv)
            pg.wait_for_timeout(6000)
            for kind, lab, v in pg.evaluate(EXTRACT):
                rows.append([r, kind, lab, v])
        b.close()
    srv.shutdown()
    with open(out, "w", newline="") as f:
        w = csv.writer(f); w.writerow(["route", "kind", "label", "value"]); w.writerows(rows)
    print(f"{len(rows)} values from {len(routes)} routes -> {out}; page errors: {len(errs)}")
    for e in errs[:10]:
        print("  ERR", e[:200])


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2:])
