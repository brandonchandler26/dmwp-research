"""fetch_distributions: iShares table parsing and merge with Yahoo rows (network replaced by fakes)."""
import json
import sys
import types
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import fetch_distributions as fd  # noqa: E402

PAGE = """<table><tr><th>Fund Name</th><th>Short Term Gain Distribution ($/share)</th><th>Long Term Gain Distribution ($/share)</th>
<th>Total Distribution ($/share)</th><th>Total Distribution (% of NAV)</th><th>Ex-date</th><th>Pay Date</th></tr>
<tr><td><a href="/x">iShares High Yield Active ETF (BRHY)</a></td><td>0.342360</td><td>0.299759</td><td>0.642119</td><td>1.236174%</td><td>12/1/25</td><td>12/4/25</td></tr>
<tr><td>iShares Total Return Active ETF (BRTR)</td><td>0.063989</td><td>-</td><td>0.063989</td><td>0.124793%</td><td>12/1/25</td><td>12/4/25</td></tr>
</table>"""


class R:
    status_code = 200
    text = PAGE


def test_ishares_parse(monkeypatch):
    monkeypatch.setattr(fd.requests, "get", lambda *a, **k: R())
    out = fd.ishares_splits()
    assert out["BRHY"]["2025-12-01"] == (0.34236, 0.299759, 0.642119, 1.236174, "2025-12-04")
    assert out["BRTR"]["2025-12-01"][:3] == (0.063989, 0.0, 0.063989)


def test_merge_yahoo_and_issuer(monkeypatch, tmp_path):
    monkeypatch.setattr(fd, "OUT", tmp_path)
    monkeypatch.setattr(fd, "DATA", tmp_path)
    (tmp_path / "meta.json").write_text(json.dumps({"BRHY": {"type": "ETF"}, "VFIAX": {"type": "MUTUALFUND"}}))
    monkeypatch.setattr(fd, "universe", lambda: ["BRHY", "VFIAX", "AAPL"])
    monkeypatch.setattr(fd.requests, "get", lambda *a, **k: R())
    # Yahoo dates the BRHY gain a day off; the issuer's date, split and pay date must win
    monkeypatch.setattr(fd, "yahoo_cg", lambda t: {"BRHY": [["2025-12-02", 0.6421]], "VFIAX": [["2024-12-20", 0.15]]}.get(t, []))
    monkeypatch.setattr(fd.time, "sleep", lambda s: None)
    monkeypatch.setattr(sys, "argv", ["x"])
    fd.main()
    b = json.loads((tmp_path / "BRHY.json").read_text())
    assert b["cg"] == [["2025-12-01", 0.642119, 0.34236, 0.299759, "2025-12-04", 1.236174, "iShares"]]
    v = json.loads((tmp_path / "VFIAX.json").read_text())
    assert v["cg"] == [["2024-12-20", 0.15, None, None, None, None, "Yahoo"]]
    assert not (tmp_path / "AAPL.json").exists()   # stocks are skipped
