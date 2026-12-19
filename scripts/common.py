"""Shared helpers for the BC Research data robot."""
import json
import math
import os
import datetime as dt
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
CONFIG = ROOT / "config"


def load_json(path, default=None):
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return default


def _clean(o):
    if isinstance(o, float):
        if math.isnan(o) or math.isinf(o):
            return None
        return round(o, 6)
    if isinstance(o, dict):
        return {k: _clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [_clean(v) for v in o]
    return o


def save_json(path, obj, compact=True):
    """Atomic write: a crash or full disk mid-write can never leave a half-written file behind."""
    import os
    import tempfile
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(_clean(obj), separators=(",", ":")) if compact else json.dumps(_clean(obj), indent=1)
    json.loads(text)  # must round-trip
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".tmp-", suffix=".json")
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write(text)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)


def check_series(s, ticker=None):
    """Return a list of problems with a price series (empty = good).
    Futures and rate indexes may legitimately print zero or negative (oil Apr-2020, T-bill yields 2020-21)."""
    import math
    if not s or not s.get("d"):
        return ["empty"]
    n = len(s["d"])
    if any(len(s.get(k, [])) != n for k in ("c", "ac")):
        return ["ragged columns"]
    if any(b <= a for a, b in zip(s["d"], s["d"][1:])):
        return ["dates out of order / duplicated"]
    t = ticker or s.get("t") or ""
    signed = t.startswith("^") or "=F" in t
    bad = [i for i, c in enumerate(s["c"]) if c is None or not math.isfinite(c) or (c <= 0 and not signed)]
    if bad:
        return [f"{len(bad)} invalid closes"]
    return []


def guard_series(new, old, ticker=None):
    """Decide what to save. Never lets a bad or shorter download replace good history.
    Returns (series_to_save, note) — note is None when the new download was simply accepted."""
    probs = check_series(new, ticker)
    if probs:
        return (old, "rejected new download: " + ", ".join(probs)) if old else (None, "bad download, nothing saved: " + ", ".join(probs))
    if not old or check_series(old, ticker):
        return new, None
    if new["d"][-1] < old["d"][-1]:
        return old, f"new download older than saved data ({new['d'][-1]} < {old['d'][-1]}); kept saved"
    if new["d"][0] <= old["d"][0] or len(new["d"]) >= 0.98 * len(old["d"]):
        return new, None
    # new download is truncated at the front: keep our older history, append only newer days.
    # Adjusted closes are re-based at the overlap so the splice is seamless.
    idx = {d: i for i, d in enumerate(old["d"])}
    first_new = new["d"][0]
    if first_new not in idx:
        return old, "truncated download with no overlap; kept saved"
    j = idx[first_new]
    k = 1.0
    if old["ac"][j] and new["ac"][0]:
        k = new["ac"][0] / old["ac"][j]
    out = {}
    for key in ("d", "o", "h", "l", "c", "ac", "v"):
        if key in new and key in old:
            head = old[key][:j]
            if key == "ac":
                head = [round(x * k, 6) if x is not None else None for x in head]
            out[key] = head + new[key]
    out["src"] = new.get("src")
    return out, f"download truncated (starts {first_new}); spliced onto saved history from {old['d'][0]}"


def safe_name(ticker):
    """File-safe ticker: ^VIX -> _VIX, BRK.B -> BRK.B"""
    return ticker.replace("^", "_").replace("/", "-")


def universe():
    """All tickers to pull = config defaults + every ticker in synced models/watchlists."""
    cfg = load_json(CONFIG / "universe.json", {})
    ws = load_json(CONFIG / "workspace.json", {}) or {}
    tickers = []
    for k in ("markets", "sectors", "extra", "futures", "factors", "lowcost"):
        tickers += cfg.get(k, [])
    tickers += [t for t in cfg.get("holdings", {}) if not t.startswith("_")]
    for m in ws.get("models", []):
        tickers += [h.get("t") for h in m.get("holdings", [])]
        tickers += parse_blend(m.get("benchmark", ""))
    for wl in ws.get("watchlists", []):
        tickers += wl.get("tickers", [])
    tickers += ws.get("holdingsTrack", [])
    # tickers loaded on demand from the app stay in the daily universe
    for f in sorted((DATA / "ondemand").glob("*.json")):
        st = load_json(f, {}) or {}
        if st.get("ok"):
            tickers.append(st.get("t"))
    out, seen = [], set()
    for t in tickers:
        if not t:
            continue
        t = t.strip().upper()
        if t and t not in seen and t != "CASH":
            seen.add(t)
            out.append(t)
    return out


def parse_blend(s):
    out = []
    for part in (s or "").replace("\n", ",").split(","):
        bits = part.strip().split()
        if bits:
            out.append(bits[0].upper())
    return out


def now_iso():
    return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def update_status(key, info):
    """One small file per job (data/status/<key>.json) so parallel robot runs never collide on one file."""
    save_json(DATA / "status" / f"{key}.json", {"at": now_iso(), **info}, compact=False)


def repair_adjusted(s, dists=None, mkt=None, min_y=0.01):
    """Remove bogus steps from the adjusted-close column (Dec 2026: FMP's dividend-adjusted BAI and EWY series both
    carried a ~22% / ~8% 'distribution' on 2026-11-18 that never happened; Tiingo's FAGCX repeats each December
    capital gain in February). A day where ac/c jumps implies a payment y = 1 - 1/f of the prior close. It is kept
    when it is real: a recorded dividend/capital gain within 5 days covers at least half of it, or the raw close fell
    with it (the raw return is further from the market's move that day than the adjusted return is). Otherwise the
    step is replaced by whatever was actually recorded near that date (often nothing) and earlier ac values are
    rebuilt from the closes. dists: [(date, amount per share)], mkt: {date: market daily return}.
    Returns (series, notes)."""
    import datetime as dt
    D, C, A = s.get("d") or [], s.get("c") or [], s.get("ac") or []
    if len(D) < 3 or len(A) != len(D):
        return s, []
    dd = [(dt.date.fromisoformat(d), float(v)) for d, v in (dists or []) if d and v]
    fac, notes = [1.0] * len(D), []
    for i in range(1, len(D)):
        if not (A[i] and A[i - 1] and C[i] and C[i - 1]):
            continue
        f = (A[i] / C[i]) / (A[i - 1] / C[i - 1])
        fac[i] = f
        y = 1 - 1 / f
        if y < min_y:
            continue
        day = dt.date.fromisoformat(D[i])
        rec = sum(v for d, v in dd if abs((d - day).days) <= 5)
        ry = rec / C[i - 1]
        if ry >= 0.5 * y:
            continue
        r = C[i] / C[i - 1] - 1
        radj = (1 + r) * f - 1
        m = (mkt or {}).get(D[i], 0.0)
        if abs(r - m) <= abs(radj - m):
            fac[i] = 1 / (1 - ry) if 0 < ry < 0.9 else 1.0
            notes.append(f"{D[i]}: removed {y * 100:.2f}% adjustment with no matching payment (close {r * 100:+.2f}% that day"
                         + (f", recorded {ry * 100:.2f}% kept" if ry > 0 else "") + ")")
    if not notes:
        return s, []
    ac = list(A)
    for i in range(len(D) - 1, 0, -1):
        if ac[i] is None or not C[i] or not C[i - 1]:
            continue
        ac[i - 1] = round(C[i - 1] * (ac[i] / C[i]) / fac[i], 6)
    out = dict(s); out["ac"] = ac
    return out, notes


def dists_for(ticker):
    """Recorded distributions per share for repair_adjusted: FMP dividends (actions file) + capital gains file."""
    sn = safe_name(ticker)
    a = load_json(DATA / "actions" / f"{sn}.json", None) or {}
    out = [(x[0], x[5] if len(x) > 5 and x[5] else x[1]) for x in a.get("divs", []) if x and x[0]]
    g = load_json(DATA / "distributions" / f"{sn}.json", None) or {}
    out += [(r[0], r[1]) for r in g.get("cg", []) if r and r[0] and r[1]]
    return out


def market_returns(s):
    """{date: daily return} from a price series (SPY) for repair_adjusted."""
    if not s or not s.get("d"):
        return {}
    c = s.get("ac") or s.get("c")
    return {s["d"][i]: c[i] / c[i - 1] - 1 for i in range(1, len(c)) if c[i] and c[i - 1]}
