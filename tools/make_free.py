"""Assemble the FREE edition from this repo. This is the only way the free edition is ever changed.

    python tools/make_free.py DEST            what gets published (code only: no data, keys, models or tests)
    python tools/make_free.py DEST --tests    the same plus tests/, to run the test suite against the free build

One codebase, two editions. Every change to the main tool reaches the free edition by running this again and pushing
DEST (.github/workflows/free-edition.yml does it on each code push once the FREE_REPO_TOKEN secret exists). It
  1. copies the shared code and applies the generic branding (REBRAND) to the source,
  2. trims the robot schedule to GitHub's free minutes for a private repo,
  3. bundles the robot files, so people who already made a copy can update their robot from the app,
  4. fails if any personal or firm name is left (check_brand) or if it finds data, keys or models (check_clean).
Everything in DEST except .git is replaced.
"""
import hashlib
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

SRC = Path(__file__).resolve().parent.parent
COPY_DIRS = ["src", "scripts", "vendor"]
COPY_FILES = ["build.py", "requirements.txt", ".gitignore"]
CONFIG_FILES = ["fmp_research.json", "active_etfs.json", "jeeves_catalog.json"]   # the last: FMP endpoint names for Ask Jeeves (build.py keeps it current)
# not for the free edition: the FMP probe and discovery jobs and the owner's private archive
DROP_SCRIPTS = ["fmp_probe.py", "discover_active.py", "archive.py"]
WORKFLOWS = ["daily.yml", "mechanics.yml", "ondemand.yml", "bonds.yml", "health.yml", "intraday.yml", "etfscreen.yml"]
# main-repo workflows that stay out, with the reason; a new workflow in neither list stops the build so it gets a decision
NOT_FREE = {"archive.yml": "owner's FMP data library", "history.yml": "owner's private data copy", "fmp_probe.yml": "FMP plan check",
            "diagnose.yml": "FMP diagnostics", "tests.yml": "tests run in the main repo", "free-edition.yml": "publishes this edition"}
DEFAULT_TICKERS = ["SPY", "QQQ", "IWM", "DIA", "VTI", "VOO", "RSP", "EFA", "EEM", "ACWI", "AGG", "BND", "TLT", "IEF", "SHY", "HYG", "LQD", "TIP", "GLD", "SLV",
                   "XLK", "XLF", "XLV", "XLY", "XLP", "XLE", "XLI", "XLB", "XLU", "XLRE", "XLC", "SCHG", "SCHD", "VEA", "IEMG", "FXAIX",
                   "^GSPC", "^DJI", "^IXIC", "^NDX", "^RUT", "^VIX", "^TNX", "^IRX", "ES=F", "NQ=F", "ZN=F", "ZB=F", "CL=F", "GC=F", "BTC=F"]
TEMPLATE_REPO = "brandonchandler26/dmwp-research-free"
APP = "Research Terminal"

# (file, text, replacement): each must be found, so a reworded line in the main tool can't slip through unbranded
REBRAND_AT = [
    ("src/template.html", '<b class="bmk">BC</b><span class="bsub2">Research</span>', '<b class="bfull">Research Terminal</b><b class="bshort">Research</b>'),
    ("src/template.html", 'content="BC Research"', 'content="Research"'),
    ("src/template.html", "BC Research<br><br>Personal research tool. Not for client distribution.", "Personal research tool."),
    ("src/views.js", "'BC Research is made by Brandon Chandler using sources believed to be accurate but not guaranteed. Internal use only. Not for redistribution.'",
     "'Made with Research Terminal, a personal research tool, using sources believed to be accurate but not guaranteed. For personal research. Not for redistribution.'"),
    ("src/pageask.js", "'BC Research is made by Brandon Chandler using sources believed to be accurate but not guaranteed. Internal use only. Not for redistribution.'",
     "'Made with Research Terminal, a personal research tool, using sources believed to be accurate but not guaranteed. For personal research. Not for redistribution.'"),
    ("src/pageask.js", "Market data comes primarily from Financial Modeling Prep (FMP) and from what BC Research showed on screen at the time",
     "Market data comes from what the app showed on screen at the time and, with an FMP key, from Financial Modeling Prep (FMP)"),
    ("src/views.js", "cfg.prepared ?? 'Brandon Chandler'", "cfg.prepared ?? ''"),
    ("src/views.js", "  if (/^Defining Moments/.test(cfg.prepared || '')) cfg.prepared = undefined;   // old default from before the rename\n", ""),
    ("src/views.js", " : 'the dmwp-research repo, with <i>Contents: read &amp; write</i>'}", " : ''}"),
    ("src/extras.js", "dmwp-alerts-8k2q", "my-alerts-8k2q"),
    ("src/views.js", "'dmwp-research-workspace.json'", "'research-terminal-workspace.json'"),
    ("src/composite.js", "  if (/^DMWP\\b/.test(S.tpl || '')) S.tpl = S.tpl.replace(/^DMWP\\b/, 'NQ');   // saved pattern from before the rename\n", ""),
    ("src/composite.js", "tpl: 'NQ {E}/{F}'", "tpl: '{E}/{F}'"),
]
REBRAND = [('brand: "BC" in the serif, RESEARCH in gold small caps', "brand"), ("BC-Research", "Research-Terminal"), ("bc-research-ask-history", "research-terminal-ask-history"), ("bc-research", "research-terminal"),
           ("BC Research", APP), ("bc-data-robot", "data-robot"), ("NQ 100/0", "a 100/0 model"), ("Brandon Chandler", ""), ("Brandon", "the owner")]
TEXT = {".js", ".py", ".css", ".html", ".md", ".json", ".yml", ".sh", ".txt", ".webmanifest", ""}
# what must never appear in the published edition; ALLOW lists the internal identifiers that may (storage prefix, file
# format tag, test folder variable, and the template's own address until that repo is renamed)
FORBID = re.compile(r"dmwp|defining moments|\bRBC\b|brandon|chandler|\bBC[ -]Research|bc-research|\bNQ (100/0|\d0/\d0|\{E\})|wealth planners", re.I)
ALLOW = re.compile(r"brandonchandler26(/|\.github\.io/)dmwp-research-free|dmwp:|dmwp1|DMWP_STATUS_DIR", re.I)
RBC_OK = re.compile(r"\brbc\b")      # a variable in the attribution engine


def guard_jobs(text):
    """The public template repo never runs the robot (it must not hold or publish data); only people's own copies do."""
    out, in_jobs = [], False
    for line in text.splitlines(keepends=True):
        out.append(line)
        if line.startswith("jobs:"):
            in_jobs = True; continue
        if in_jobs and re.match(r"^  [A-Za-z0-9_-]+:\s*$", line):
            out.append(f"    if: github.repository != '{TEMPLATE_REPO}'\n")
    return "".join(out)


def swap(text, a, b, what):
    if a not in text:
        raise SystemExit(f"make_free: {what}: expected text not found, update tools/make_free.py:\n  {a[:120]}")
    return text.replace(a, b)


def patch_workflow(name, text):
    text = guard_jobs(text)
    if name == "intraday.yml":   # every 15 min would use up the 2,000 free private-repo minutes: hourly in U.S. trading hours instead
        text, n = re.subn(r'- cron: "\*/15 \* \* \* \*".*', '- cron: "35 14-21 * * 1-5"     # hourly during U.S. trading hours (free Actions minutes)', text)
        if n != 1:
            raise SystemExit("make_free: intraday.yml schedule changed, update tools/make_free.py")
        text = text.replace("Intraday + overnight (every 15 min)", "Intraday (hourly in market hours)")
    if name == "health.yml":     # late morning New York time and after the evening run
        text = swap(text, '- cron: "7 * * * *"', '- cron: "7 17,23 * * 1-5"', name)
        text = text.replace("Data health watchdog (hourly)", "Data health watchdog (twice a day)")
    if name == "mechanics.yml":
        text = swap(text, "      - run: pip install requests cryptography\n", "      - run: pip install -r requirements.txt\n", name)
        text = swap(text, "          FMP_API_KEY: ${{ secrets.FMP_API_KEY }}\n        run: python scripts/fetch_mechanics.py",
                    "          FMP_API_KEY: ${{ secrets.FMP_API_KEY }}\n          FINNHUB_API_KEY: ${{ secrets.FINNHUB_API_KEY }}\n        run: python scripts/fetch_mechanics.py", name)
    if name == "etfscreen.yml":  # needs an FMP key, so it only runs when its owner starts it
        text, n = re.subn(r"  schedule:\n(    - cron: .*\n)+", "", text)
        if n != 1:
            raise SystemExit("make_free: etfscreen.yml schedule changed, update tools/make_free.py")
        text = text.replace("name: ETF screener data", "name: ETF screener data (needs an FMP key; run by hand)")
    if name == "daily.yml":
        step = """      - name: Free market data (FRED economy, Yahoo indexes/futures/FX/crypto, sector moves, holidays)
        env:
          FMP_API_KEY: ${{ secrets.FMP_API_KEY }}
        run: python scripts/fetch_free.py
        continue-on-error: true
"""
        text = swap(text, "      - name: Which keys are set (no values recorded)", step + "      - name: Which keys are set (no values recorded)", name)
        text = swap(text, "    timeout-minutes: 40\n", "    timeout-minutes: 60\n", name)
    return text


def rebrand(dst):
    for f, a, b in REBRAND_AT:
        p = dst / f
        p.write_text(swap(p.read_text(), a, b, f))
    for p in text_files(dst):
        s = old = p.read_text()
        for a, b in REBRAND:
            s = s.replace(a, b)
        if s != old:
            p.write_text(s)


def text_files(dst):
    return [p for p in sorted(dst.rglob("*")) if p.is_file() and ".git" not in p.relative_to(dst).parts and "vendor" not in p.relative_to(dst).parts and p.suffix in TEXT]


def check_brand(dst):
    bad = []
    for p in text_files(dst):
        if p.relative_to(dst).parts[0] == "tests":
            continue            # never published
        for i, line in enumerate(p.read_text().splitlines(), 1):
            for m in FORBID.finditer(ALLOW.sub(lambda k: "·" * len(k.group()), line)):
                if m.group() == "rbc" and RBC_OK.search(line):
                    continue
                bad.append(f"{p.relative_to(dst)}:{i}: …{line[max(0, m.start() - 50):m.end() + 50]}…")
    if bad:
        raise SystemExit("make_free: personal or firm branding left in the free edition:\n  " + "\n  ".join(bad[:30]))


def check_clean(dst):
    data = [str(p.relative_to(dst)) for p in (dst / "data").rglob("*") if p.is_file() and p.name != ".gitkeep"]
    ws = json.loads((dst / "config" / "workspace.json").read_text())
    if data or any(ws.values()) or (dst / "memory").exists():
        raise SystemExit(f"make_free: data, models or memory in the free edition: {data[:5]} {ws}")


def robot_bundle(dst):
    """robot.json: the files a person's own copy runs, for the app's "Update my robot" button (ROBOT in src/free.js)."""
    files = [p for p in sorted((dst / "scripts").rglob("*")) + sorted((dst / ".github").rglob("*")) if p.is_file() and "__pycache__" not in p.parts]
    files += [dst / "requirements.txt", dst / "config" / "edition.json"] + [dst / "config" / f for f in CONFIG_FILES]
    out = {str(p.relative_to(dst)): p.read_text() for p in files}
    uni = json.loads((dst / "config" / "universe.json").read_text())
    v = hashlib.sha1(json.dumps([out, uni], sort_keys=True).encode()).hexdigest()[:10]
    (dst / "robot.json").write_text(json.dumps({"v": v, "files": out, "universe": uni}) + "\n")
    for f in ("robot-version.json", "config/robot_version.json"):    # the first is read from the app's address, the second is each copy's own
        (dst / f).write_text(json.dumps({"v": v}) + "\n")
    return v


def main(dst, tests=False):
    dst = Path(dst).resolve()
    if dst == SRC or SRC in dst.parents:
        raise SystemExit("make_free: DEST must be outside this repo")
    if dst.exists() and any(dst.iterdir()) and not (dst / "config" / "edition.json").exists():
        raise SystemExit(f"make_free: {dst} is not empty and is not a copy of the free edition")
    new = {p.name for p in (SRC / ".github" / "workflows").glob("*.yml")} - set(WORKFLOWS) - set(NOT_FREE)
    if new:
        raise SystemExit(f"make_free: decide whether the free edition gets {sorted(new)}: add to WORKFLOWS or NOT_FREE")
    dst.mkdir(parents=True, exist_ok=True)
    for p in dst.iterdir():
        if p.name == ".git":
            continue
        shutil.rmtree(p) if p.is_dir() else p.unlink()
    for d in COPY_DIRS + (["tests"] if tests else []):
        shutil.copytree(SRC / d, dst / d, ignore=shutil.ignore_patterns("__pycache__", "*.pyc", ".pytest_cache"))
    for f in COPY_FILES:
        shutil.copy2(SRC / f, dst / f)
    for f in DROP_SCRIPTS:
        (dst / "scripts" / f).unlink()
    if tests:      # tests of files the free edition leaves out
        for f in ("test_archive.py", "test_free_edition.py"):
            (dst / "tests" / f).unlink(missing_ok=True)
    (dst / "config").mkdir()
    for f in CONFIG_FILES:
        shutil.copy2(SRC / "config" / f, dst / "config" / f)
    (dst / "config" / "edition.json").write_text(json.dumps({"edition": "free"}, indent=1) + "\n")
    u = json.loads((SRC / "config" / "universe.json").read_text())
    u2 = {k: v for k, v in u.items() if k not in ("_rev", "extra")}
    u2["lowcost"] = [t for t in u2["lowcost"] if t != "SPLG"]      # renamed SPYM in 2025: no new prices, so it would raise a stale-data alert every day
    u2["extra"] = [t for t in DEFAULT_TICKERS if t not in sum((u.get(k, []) for k in ("markets", "sectors", "futures")), [])]
    (dst / "config" / "universe.json").write_text(json.dumps(u2, indent=2) + "\n")
    (dst / "config" / "workspace.json").write_text(json.dumps({"models": [], "watchlists": [], "holdingsTrack": []}, indent=1) + "\n")
    wf = dst / ".github" / "workflows"
    wf.mkdir(parents=True)
    for w in WORKFLOWS:
        wf.joinpath(w).write_text(patch_workflow(w, (SRC / ".github" / "workflows" / w).read_text()))
    (dst / "data").mkdir()
    (dst / "data" / ".gitkeep").write_text("")
    for f in ("README.md", "SETUP.md"):
        shutil.copy2(SRC / "tools" / "free" / f, dst / f)
    shutil.copytree(SRC / "tools" / "free" / "icons", dst / "icons")
    man = json.loads((SRC / "manifest.webmanifest").read_text())
    man.update({"name": APP, "short_name": "Research"})
    (dst / "manifest.webmanifest").write_text(json.dumps(man, indent=1) + "\n")
    rebrand(dst)
    v = robot_bundle(dst)
    subprocess.run([sys.executable, "build.py"], cwd=dst, check=True)
    check_brand(dst)
    check_clean(dst)
    print(f"free edition assembled in {dst} (robot {v})")


if __name__ == "__main__":
    a = [x for x in sys.argv[1:] if not x.startswith("--")]
    main(a[0] if a else "../dmwp-research-free", tests="--tests" in sys.argv)
