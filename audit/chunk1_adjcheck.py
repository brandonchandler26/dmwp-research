"""Every recorded distribution of 1%+ of the price must show up as a step in the adjusted series (ac/c) within 4 days.
Lists those that don't: the adjusted (total-return) series leaves that payout out."""
import json, glob, pathlib, datetime as dt, collections
out = []
meta = json.load(open('data/meta.json'))
for f in sorted(glob.glob('data/actions/*.json')):
    t = pathlib.Path(f).stem
    pf = pathlib.Path(f'data/prices/{t}.json')
    if not pf.exists(): continue
    a = json.load(open(f)); p = json.load(open(pf)); D, C, A = p['d'], p['c'], p['ac']
    idx = {d: i for i, d in enumerate(D)}
    q = [A[i] / C[i] if A[i] and C[i] else None for i in range(len(D))]
    sf = lambda d: __import__('math').prod(r for sd, r in a.get('splits', []) if sd > d)
    for x in a.get('divs', []):
        ex, amt = x[0], x[1]
        if ex < D[0] or ex > D[-1]: continue
        i = next((k for k in range(len(D)) if D[k] >= ex), None)
        if i is None or i == 0: continue
        pr = C[i - 1]; frac = amt / pr if pr else 0
        if frac < 0.01: continue
        lo, hi = max(1, i - 4), min(len(D) - 1, i + 4)
        best = max((q[k] / q[k - 1] - 1 for k in range(lo, hi + 1) if q[k] and q[k - 1]), default=0)
        want = 1 / (1 - frac) - 1
        if best < 0.5 * want:
            out.append((t, (meta.get(t) or {}).get('type'), p.get('src'), ex, round(frac * 100, 2), round(best * 100, 2)))
c = collections.Counter(x[0] for x in out)
print('payouts >= 1% of price missing from the adjusted series:', len(out), 'in', len(c), 'tickers')
print(c.most_common(30))
for x in out[:60]: print('  ', x)
