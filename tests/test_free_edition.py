"""The free edition is generated from this repo: it must build from every version of the main code, carry no personal or firm
name, no data, keys or models, and its own calculations must hold. Run with the main suite on every code push."""
import datetime as dt
import json
import re
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "tools"), str(ROOT / "scripts")]
import make_free as MF  # noqa: E402


@pytest.fixture(scope="module")
def free(tmp_path_factory):
    d = tmp_path_factory.mktemp("free") / "out"
    MF.main(d)                       # raises on leftover branding, data, unknown workflows or reworded text
    return d


def test_code_only(free):
    top = {p.name for p in free.iterdir()}
    assert not top & {"memory", "tests", "tools", "audit", "HANDOFF_PROMPT.md"}
    assert [p.name for p in (free / "data").iterdir()] == [".gitkeep"]
    assert json.loads((free / "config" / "workspace.json").read_text()) == {"models": [], "watchlists": [], "holdingsTrack": []}
    keys = re.compile(r"github_pat_[A-Za-z0-9_]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|sk-[A-Za-z0-9_-]{20,}")
    for p in MF.text_files(free):
        assert not keys.search(p.read_text()), p


def test_brand_check_catches_a_leak(free, tmp_path):
    f = free / "src" / "core.js"; old = f.read_text()
    try:
        for leak in ("BC Research", "Brandon", "DMWP", "Defining Moments", "RBC", "NQ 80/20"):
            f.write_text(old + f"\n// {leak}\n")
            with pytest.raises(SystemExit):
                MF.check_brand(free)
    finally:
        f.write_text(old)
    MF.check_brand(free)


def test_refuses_to_overwrite_other_folders(tmp_path):
    (tmp_path / "x").write_text("mine")
    with pytest.raises(SystemExit):
        MF.main(tmp_path)
    with pytest.raises(SystemExit):
        MF.main(ROOT)


def test_template_never_runs_the_robot(free):
    import yaml
    for f in (free / ".github" / "workflows").glob("*.yml"):
        for job in yaml.safe_load(f.read_text())["jobs"].values():
            assert job["if"] == f"github.repository != '{MF.TEMPLATE_REPO}'", f.name


def test_robot_bundle_matches_the_files(free):
    b = json.loads((free / "robot.json").read_text())
    assert b["v"] == json.loads((free / "robot-version.json").read_text())["v"] == json.loads((free / "config" / "robot_version.json").read_text())["v"]
    assert "scripts/fetch_prices.py" in b["files"] and ".github/workflows/daily.yml" in b["files"]
    assert not [k for k in b["files"] if "workspace" in k or k.startswith("data/")]
    for k, v in b["files"].items():
        assert (free / k).read_text() == v


def test_every_script_a_workflow_runs_is_there(free):
    for f in (free / ".github" / "workflows").glob("*.yml"):
        for s in re.findall(r"scripts/[\w.]+\.(?:py|sh)", f.read_text()):
            assert (free / s).exists(), (f.name, s)


def test_free_pulse_with_regions(monkeypatch, tmp_path):
    """The pulse jobs carried a dict and are used as dict keys, so the whole file failed on every run (fixed Dec 21, 2026)."""
    import fetch_free as F
    rows = [{"date": d, "open": 1, "high": 2, "low": 1, "close": c, "adjClose": c, "volume": 1} for d, c in (("2026-12-17", 100.0), ("2026-12-18", 101.0))]
    monkeypatch.setattr(F.fs, "_eod", lambda s, start: rows)
    monkeypatch.setattr(F, "DATA", tmp_path)
    monkeypatch.setitem(sys.modules, "yfinance", None)
    out = F.pulse()
    assert len(out["indexes"]) == len(F.INDEXES) and all(r["region"] for r in out["indexes"]) and out["fx"] and out["crypto"]
    assert out["sectorsDate"] == "2026-12-18"            # the date of the move, not of the run
    assert abs(out["sectors"][0]["chg"] - 1) < 1e-9


def test_hold_recorded_from_fred():
    import fetch_fomc as F
    by, notes = {}, []
    hi = {(dt.date(2027, 1, 20) + dt.timedelta(days=i)).isoformat(): 4.25 for i in range(15)}
    assert F.holds_from_fred(by, hi, notes, [("2027-01-27", 0)]) == 1
    assert by["2027-01-27"] == {"d": "2027-01-27", "hi": 4.25, "lo": 4.0, "chg": 0, "src": "FRED"}
    by = {}
    hi2 = {d: (4.25 if d <= "2027-01-27" else 4.0) for d in hi}
    assert F.holds_from_fred(by, hi2, notes, [("2027-01-27", 0)]) == 0          # a change is not a hold
    assert F.holds_from_fred({}, {d: 4.25 for d in hi if d <= "2027-01-28"}, notes, [("2027-01-27", 0)]) == 0   # too early to tell


def test_free_universe_and_quotes(monkeypatch, tmp_path):
    import common
    (tmp_path / "edition.json").write_text('{"edition": "free"}')
    (tmp_path / "universe.json").write_text('{"markets": ["SPY"], "lowcost": ["VTV"], "factors": ["MTUM"]}')
    (tmp_path / "workspace.json").write_text('{"models": [{"holdings": [{"t": "VTV"}]}]}')
    monkeypatch.setattr(common, "CONFIG", tmp_path); monkeypatch.setattr(common, "DATA", tmp_path)
    assert common.is_free() and common.universe() == ["SPY", "MTUM", "VTV"]
    assert common.universe(skip=("factors", "lowcost")) == ["SPY", "VTV"]      # a low-cost fund in a model keeps its quotes


def test_free_page_scripts_parse(free):
    js = "\n".join(re.findall(r"<script>(.*?)</script>", (free / "index.html").read_text(), re.S))
    f = free.parent / "page.js"; f.write_text(js)
    subprocess.run(["node", "--check", str(f)], check=True)
    assert "const EDITION = \"free\"" in js
