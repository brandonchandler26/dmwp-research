"""Build index.html from src/ (single self-contained file, no CDNs).
Usage: python build.py
"""
from pathlib import Path

src = Path(__file__).parent / "src"
html = (src / "template.html").read_text()
css = (src / "style.css").read_text()
js = "\n".join((src / f).read_text() for f in ["core.js", "method.js", "fmpx.js", "chart.js", "views.js", "watch.js", "models2.js", "extras.js", "versions.js", "history.js", "research.js", "fed.js", "importer.js", "composite.js", "fundcompare.js", "fundpage.js", "tradytics.js", "gamma.js", "mechanics.js", "committee.js", "events.js", "jeeves.js", "agent.js", "pageask.js", "optim.js", "free.js", "tablekit.js", "finder.js", "tabscroll.js", "main.js"])
import json
ed_file = Path(__file__).parent / "config" / "edition.json"
EDITION = json.loads(ed_file.read_text()).get("edition", "full") if ed_file.exists() else "full"
js = js.replace("/*EDITION*/'full'", json.dumps(EDITION))
if EDITION == "free":
    js = (src / "seal.js").read_text() + "\n" + js            # encrypts the user's keys into their own repo's Actions secrets
    # generic branding: same colors, no firm name, no tagline
    for a, b in [('<span class="bwm">/*WORDMARK*/</span>', '<b class="bfull">Research Terminal</b><b class="bshort">Research</b>'),
                 ('content="DMWP Research"', 'content="Research"'), ("<title>DMWP Research</title>", "<title>Research Terminal</title>")]:
        assert a in html, a
        html = html.replace(a, b)
    import re as _re
    html = _re.sub(r'<div class="tiny muted" style="padding:16px 12px;line-height:1.5">Defining Moments Wealth Planners.*?</div>', '', html, flags=_re.S)
    for a, b in [("cfg.prepared ?? 'Defining Moments Wealth Planners'", "cfg.prepared ?? ''"),
                 ("""<div style="font-family:var(--serif);font-size:26px">Defining Moments</div><div style="letter-spacing:.18em;font-size:11px;color:${A};text-transform:uppercase">Wealth Planners · Walking with you through life's defining moments</div>""",
                  """<div style="font-family:var(--serif);font-size:26px">Model portfolio report</div>"""),
                 ("for client-facing material follow RBC compliance on approved data sources", "follow your own firm's policies on approved data sources"),
                 ("tpl: 'DMWP {E}/{F}'", "tpl: '{E}/{F}'"), ("textContent || 'DMWP'", "textContent || 'export'")]:
        assert a in js, a[:60]
        js = js.replace(a, b)
    js = js.replace("DMWP Research —", "Research Terminal —")
spec = json.loads((Path(__file__).parent / "config" / "fmp_research.json").read_text())
js = js.replace("/*FMPSPEC*/null", json.dumps(spec, separators=(",", ":")))
# Ask Jeeves: catalog of FMP endpoints this plan answers (from the robot's probe), for the AI planner
def jeeves_catalog():
    probe = json.loads((Path(__file__).parent / "data" / "status" / "fmp_probe.json").read_text()) if (Path(__file__).parent / "data" / "status" / "fmp_probe.json").exists() else {}
    skip = ("bulk", "batch-", "-list", "historical-chart/1min", "stock-list", "etf-list", "eod-", "fmp-articles", "commodities-list")
    cat = {}
    for r in probe.get("results", []):
        ep = r.get("endpoint", "")
        if not r.get("ok") or ep in cat or any(k in ep for k in skip) or ep.startswith("tipranks"):
            continue
        cat[ep] = {"p": {k: v for k, v in (r.get("params") or {}).items()}, "f": [f for f in (r.get("fields") or []) if isinstance(f, str)][:70]}
    return cat
js = js.replace("/*JVCAT*/null", json.dumps(jeeves_catalog(), separators=(",", ":")))
# brand wordmark (Defining Moments Wealth Planners, white), inlined so the page stays one file
html = html.replace("/*WORDMARK*/", (Path(__file__).parent / "icons" / "wordmark.svg").read_text().strip())
html = html.replace("/*CSS*/", css).replace("/*JS*/", js)
# build id: the page compares it with version.json to offer "New version — tap to update" (home-screen apps keep old copies)
import hashlib
BUILD = hashlib.sha1(html.encode()).hexdigest()[:10]
assert "/*BUILD*/''" in html
html = html.replace("/*BUILD*/''", json.dumps(BUILD))
(Path(__file__).parent / "version.json").write_text(json.dumps({"build": BUILD}) + "\n")
(Path(__file__).parent / "index.html").write_text(html)
print(f"index.html ({EDITION} edition, build {BUILD}): {len(html) / 1024:.0f} KB")
