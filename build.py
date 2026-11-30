"""Build index.html from src/ (single self-contained file, no CDNs).
Usage: python build.py
"""
from pathlib import Path

src = Path(__file__).parent / "src"
html = (src / "template.html").read_text()
css = (src / "style.css").read_text()
js = "\n".join((src / f).read_text() for f in ["core.js", "fmpx.js", "chart.js", "views.js", "watch.js", "models2.js", "extras.js", "history.js", "research.js", "importer.js", "composite.js", "fundcompare.js", "fundpage.js", "gamma.js", "mechanics.js", "free.js", "tablekit.js", "main.js"])
import json
ed_file = Path(__file__).parent / "config" / "edition.json"
EDITION = json.loads(ed_file.read_text()).get("edition", "full") if ed_file.exists() else "full"
js = js.replace("/*EDITION*/'full'", json.dumps(EDITION))
if EDITION == "free":
    html = html.replace('<span class="bsub">Research</span>', '<span class="bsub">Research · Free</span>')
spec = json.loads((Path(__file__).parent / "config" / "fmp_research.json").read_text())
js = js.replace("/*FMPSPEC*/null", json.dumps(spec, separators=(",", ":")))
html = html.replace("/*CSS*/", css).replace("/*JS*/", js)
(Path(__file__).parent / "index.html").write_text(html)
print(f"index.html ({EDITION} edition): {len(html) / 1024:.0f} KB")
