"""Chunk 1: sanity scan of every price, actions and distributions file. Prints counts per check and the worst examples.
Checks are evidence of possible bad data, not fixes: each flagged item is then looked at by hand."""
import collections, datetime as dt, glob, json, pathlib, statistics, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from common import is_level_series, market_full  # noqa: E402

F = collections.defaultdict(list)
SPY = json.loads((ROOT / "data/prices/SPY.json").read_text())
CAL = SPY["d"]; CALS = set(CAL); LAST = CAL[-1]
MK = market_full()


def flag(k, *x):
    F[k].append(x)


for f in sorted(glob.glob(str(ROOT / "data/prices/*.json"))):
    s = json.loads(open(f).read()); t = s.get("t") or pathlib.Path(f).stem
    D, C, A = s.get("d") or [], s.get("c") or [], s.get("ac") or []
    H, L, O, V = s.get("h"), s.get("l"), s.get("o"), s.get("v")
    n = len(D)
    if not n:
        flag("empty", t); continue
    for k, arr in (("c", C), ("ac", A), ("h", H), ("l", L), ("o", O), ("v", V)):
        if arr is not None and len(arr) != n:
            flag("length mismatch", t, k, len(arr), n)
    if any(D[i] >= D[i + 1] for i in range(n - 1)):
        flag("dates not increasing", t)
    if any(dt.date.fromisoformat(d).weekday() > 4 for d in D):
        flag("weekend bar", t, [d for d in D if dt.date.fromisoformat(d).weekday() > 4][:3])
    lvl = is_level_series(t)
    neg = [D[i] for i in range(n) if C[i] is not None and C[i] <= 0 and not (lvl or t in ("CL=F",))]
    if neg:
        flag("non-positive close", t, neg[:3])
    if H and L:
        bad = [(D[i], C[i], L[i], H[i]) for i in range(n) if None not in (C[i], H[i], L[i]) and H[i] > 0 and (C[i] > H[i] * 1.01 or C[i] < L[i] * 0.99)]
        if bad:
            flag("close outside high-low", t, len(bad), bad[:2])
    if V and any(v is not None and v < 0 for v in V):
        flag("negative volume", t)
    # stale: last bar well behind the market's
    if not lvl and D[-1] < LAST and (dt.date.fromisoformat(LAST) - dt.date.fromisoformat(D[-1])).days > 7:
        flag("stale", t, D[-1])
    # gaps: 10+ market days missing inside the series (equities/funds only)
    if not lvl and n > 50:
        i0 = CAL.index(D[0]) if D[0] in CALS else None
        if i0 is not None:
            have = set(D); run = 0; worst = (0, None)
            for d in CAL[i0:]:
                run = run + 1 if d not in have else 0
                if run > worst[0]: worst = (run, d)
            if worst[0] >= 10 and worst[1] <= D[-1]:
                flag("gap of 10+ market days", t, worst)
    # adjusted series: residual one-day moves >25% beyond the market (after the robot's cleaning)
    if not lvl and len(A) == n:
        for i in range(1, n):
            if A[i] and A[i - 1]:
                r = A[i] / A[i - 1] - 1; m = MK.get(D[i], 0.0)
                if abs(r - m) > 0.25:
                    flag("move >25% beyond market", t, D[i], round(r * 100, 1))
        # adjustment ratio ac/c should only step on ex-dates / splits: a step that later reverses = suspicious
        q = [A[i] / C[i] if A[i] and C[i] else None for i in range(n)]
        for i in range(1, n):
            if q[i] and q[i - 1] and q[i] / q[i - 1] - 1 > 0.02:
                flag("adjustment ratio rises", t, D[i], round((q[i] / q[i - 1] - 1) * 100, 2))

for f in sorted(glob.glob(str(ROOT / "data/actions/*.json"))):
    a = json.loads(open(f).read()); t = pathlib.Path(f).stem
    P = None
    pf = ROOT / "data/prices" / f"{t}.json"
    if pf.exists():
        P = json.loads(pf.read_text())
    dv = a.get("divs") or []
    if [x[0] for x in dv] != sorted(x[0] for x in dv):
        flag("dividends not sorted", t)
    for x in dv:
        if x[1] is None or x[1] <= 0:
            flag("dividend <= 0", t, x[:3])
        if len(x) > 2 and x[2] and x[2] < x[0]:
            flag("pay date before ex-date", t, x[:3])
        if P and x[0] >= P["d"][0]:
            i = max(k for k, d in enumerate(P["d"]) if d <= x[0])
            prev = P["c"][i - 1] if i > 0 and P["d"][i] == x[0] else P["c"][i]
            if prev and x[1] / prev > 0.25:
                flag("dividend >25% of price", t, x[0], x[1], prev)
    dup = [d for d, c in collections.Counter((x[0], round(x[1], 6)) for x in dv).items() if c > 1]
    if dup:
        flag("duplicate dividend rows", t, dup[:3])
    for sd, r in a.get("splits") or []:
        if not (0.01 <= r <= 100) or r == 1:
            flag("odd split ratio", t, sd, r)

for f in sorted(glob.glob(str(ROOT / "data/distributions/*.json"))):
    d = json.loads(open(f).read()); t = pathlib.Path(f).stem
    for x in d.get("rows") or d.get("dist") or (d if isinstance(d, list) else []):
        ex, amt, st, lt = x[0], x[1], x[2] or 0, x[3] or 0
        if amt is not None and st + lt > amt * 1.001:
            flag("cap-gain split exceeds total", t, ex, amt, st, lt)

for k, v in sorted(F.items(), key=lambda kv: -len(kv[1])):
    print(f"{k}: {len(v)}")
    for x in v[:8]:
        print("   ", x)
