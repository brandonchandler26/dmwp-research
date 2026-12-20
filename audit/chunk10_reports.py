"""Chunk 10: reports. Builds model and comparison reports in headless Chrome, runs the app's own print paginator,
and checks: page heights vs RPAGE_MAX, elements cut by a page edge, empty pages, the printed PDF's page count vs the
paginator's, and saves each report's text (audit/results/report_<name>.txt) for the number/disclosure checks."""
import json, pathlib, re, sys, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "audit" / "results"; OUT.mkdir(parents=True, exist_ok=True)
PORT = 8767
WS = json.loads((ROOT / "config/workspace.json").read_text())
SECS = ['glance', 'stats', 'riskscore', 'growth', 'attrib', 'holdings', 'tax', 'calendar', 'rolling', 'drawdown', 'asset', 'sector',
        'style', 'chars', 'top', 'intersect', 'risk', 'riskc', 'factors', 'corr', 'stress', 'disc']


def serve():
    h = type("Q", (http.server.SimpleHTTPRequestHandler,), {"log_message": lambda *a: None})
    socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.TCPServer(("127.0.0.1", PORT), functools.partial(h, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


CHECK = r"""() => {
  reportPrintPrep();
  const pages = [...document.querySelectorAll('.rpclone > .rpage')];
  const out = { n: pages.length, heights: pages.map(p => Math.round(p.getBoundingClientRect().height)), cut: [], empty: [] };
  pages.forEach((p, k) => {
    const pr = p.getBoundingClientRect();
    if (!p.innerText.trim()) out.empty.push(k + 1);
    // anything drawn past the page's own box would print on the next sheet
    p.querySelectorAll('tr, canvas, svg, img, h2, h3, p').forEach(e => { const r = e.getBoundingClientRect(); if (r.height && r.bottom > pr.top + 870 + 1) out.cut.push([k + 1, e.tagName, (e.innerText || '').slice(0, 40)]); });
  });
  out.text = pages.map((p, k) => `=== page ${k + 1}\n` + p.innerText).join('\n');
  return out;
}"""


def run(jobs):
    srv = serve(); res = {}
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        for name, route, ls in jobs:
            pg = b.new_page(viewport={"width": 1400, "height": 1000})
            init = {"dmwp:ws": WS, **ls}
            pg.add_init_script(";".join(f"localStorage.setItem({json.dumps(k)}, {json.dumps(json.dumps(v))})" for k, v in init.items()))
            errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
            pg.goto(f"http://127.0.0.1:{PORT}/index.html{route}"); pg.wait_for_timeout(20000)
            r = pg.evaluate(CHECK)
            pg.emulate_media(media="print")
            pdf = pg.pdf(format="Letter", print_background=True)
            r["pdf_pages"] = len(re.findall(rb"/Type\s*/Page[^s]", pdf)); r["errs"] = errs
            (OUT / f"report_{name}.txt").write_text(r.pop("text"))
            (OUT / f"report_{name}.pdf").write_bytes(pdf)
            res[name] = r; pg.close()
        b.close()
    srv.shutdown()
    return res


if __name__ == "__main__":
    allon = {"on": {k: True for k in SECS}}
    jobs = [
        ("nq100", "#/report/zzobzbd", {}),
        ("eqbench", "#/report/owwv5qf", {}),
        ("fixed", "#/report/0zjaurx", {}),
        ("tester", "#/report/5cjijo0", {"dmwp:report": {"per": "1Y"}}),
        ("cmp3_default", "#/report/compare", {"dmwp:cmpSel": ["zzobzbd", "eypw6tf", "owwv5qf"]}),
        ("cmp3_all", "#/report/compare", {"dmwp:cmpSel": ["zzobzbd", "eypw6tf", "owwv5qf"], "dmwp:cmpreport": allon}),
        ("cmp2_all", "#/report/compare", {"dmwp:cmpSel": ["s5kxwzq", "5cjijo0"], "dmwp:cmpreport": allon}),
    ]
    sel = [j for j in jobs if not sys.argv[1:] or j[0] in sys.argv[1:]]
    for k, r in run(sel).items():
        bad = [h for h in r["heights"] if h > 870]
        print(f"{k}: {r['n']} pages (PDF {r['pdf_pages']}), tallest {max(r['heights'] or [0])}px, over limit {bad}, empty {r['empty']}, cut {r['cut'][:5]}, js errors {r['errs'][:3]}")
