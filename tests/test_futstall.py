"""The robot's Yahoo backup for a stalled FMP futures feed (Dec 30-31, 2026)."""
import datetime as dt
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent / "scripts"))
import fetch_intraday as fi  # noqa: E402
import fetch_overnight as fo  # noqa: E402

HOL = {"2027-01-01": {"closed": True}, "2027-01-18": {"closed": True}, "2026-12-24": {"closed": False, "close": 780}}
at = lambda *a: dt.datetime(*a, tzinfo=fo.NY).timestamp()
NOW, ES = at(2026, 12, 31, 8, 12), 1798688145


def test_hours_match_the_page():
    o = lambda *a, t="ES=F": fo.fut_open(t, at(*a), HOL)
    assert o(2026, 12, 31, 8, 12) and o(2026, 12, 30, 18, 0) and o(2027, 1, 3, 18, 30) and o(2027, 1, 18, 9, 0)
    assert not (o(2026, 12, 30, 17, 30) or o(2027, 1, 2, 12, 0) or o(2026, 12, 31, 18, 30) or o(2027, 1, 1, 9, 0) or o(2027, 1, 18, 14, 0) or o(2026, 12, 24, 14, 0))
    assert not o(2026, 12, 30, 19, 0, t="DX-Y.NYB") and o(2026, 12, 30, 20, 30, t="DX-Y.NYB")


def test_backup_only_for_stalled_same_contract():
    row = lambda p, pc, ts: {"p": p, "pc": pc, "ts": ts, "src": "FMP", "fmp": "X"}
    rows = {"ES=F": row(7383.25, 7386, ES), "NQ=F": row(27830, 27801.5, NOW - 60), "CL=F": row(79.29, 77.43, ES), "GC=F": row(3580, 3537, ES), "BTC=F": row(1, 1, ES)}
    y = {"ES=F": {"p": 7349.25, "pc": 7391.5, "ts": NOW - 730}, "CL=F": {"p": 85, "pc": 84, "ts": NOW - 730}, "GC=F": {"p": 3500, "pc": 3533, "ts": ES - 5000}}
    assert fo.back_up(rows, NOW, HOL, y.get) == 1
    e = rows["ES=F"]
    assert (e["p"], e["pc"], e["ts"], e["fmpTs"], e["src"], e["bak"], e["fmp"]) == (7349.25, 7391.5, NOW - 730, ES, "Yahoo", True, "X")
    assert all("bak" not in rows[t] for t in ("NQ=F", "CL=F", "GC=F", "BTC=F"))   # live; another contract; older; spot
    q = {"ES=F": {"p": 7383.25, "pc": 7386, "ts": ES, "h": 7393, "l": 7380}}
    fi.fix_flat_futures(q, {"fut": [{"t": "ES=F", **e}]})
    assert q["ES=F"]["p"] == 7349.25 and q["ES=F"]["pc"] == 7391.5
