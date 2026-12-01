import csv, sys, subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def run(a, *extra):
    return subprocess.run([sys.executable, str(ROOT / "scripts" / "archive.py"), str(a), "--force", "--date", "2026-11-30", *extra],
                          capture_output=True, text=True)


def rows(p):
    return list(csv.DictReader(open(p))) if p.exists() else []


def test_archive_is_idempotent(tmp_path):
    r1 = run(tmp_path)
    assert r1.returncode == 0, r1.stdout + r1.stderr
    snap = {p: len(rows(p)) for p in tmp_path.rglob("*.csv")}
    assert snap, "nothing archived"
    r2 = run(tmp_path)
    assert r2.returncode == 0, r2.stdout + r2.stderr
    assert {p: len(rows(p)) for p in tmp_path.rglob("*.csv")} == snap   # re-running a day never duplicates rows


def test_intraday_skips_the_snapshot_day(tmp_path):
    run(tmp_path, "--parts", "intraday")
    for p in (tmp_path / "intraday" / "5min").rglob("*.csv"):
        assert all(r["date"] < "2026-11-30" for r in rows(p))   # a session is archived the night after it trades
