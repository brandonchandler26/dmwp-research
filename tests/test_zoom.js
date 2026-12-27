// node tests/test_zoom.js — the chart's close-ups: "15 min" (1-minute candles) and "1 hour" (5-minute candles)
const fs = require('fs'), path = require('path'), assert = require('assert');
const src = f => fs.readFileSync(path.join(__dirname, '../src', f), 'utf8');
const V = src('views.js'), C = src('core.js');
const cut = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); assert(i >= 0 && j > i, a); return s.slice(i, j); };
const calls = [];
const day = { '2026-12-23': 390, '2026-12-24': 210 };   // SPY minutes per session (Dec 24 closes at 1 pm)
const FMPX = { on: () => true, sym: t => t, loadFut: async () => { }, get: async (ep, p) => { calls.push(p);
  if (p.from !== p.to || !day[p.from]) return [];   // like FMP: only one-day requests are answered in full
  return Array.from({ length: day[p.from] }, (_, i) => { const m = 570 + i; return { date: `${p.from} ${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00`, open: 100 + i, high: 101 + i, low: 99 + i, close: 100.5 + i, volume: 10 }; }).reverse(); } };
const M = new Function('FMPX', 'D', 'isNum', 'Date', 'intraday',
  cut(C, 'const ETF_FMT', 'function etClock') + cut(C, 'function fmpBars', '/* FMP 5-minute bars, same shape */') +
  cut(V, 'function addDays', 'async function drawMain').replace(/let DRAWN = 0;/, '') +
  ';return { zoomWindow, minuteFMP, fmpBars, etInstant, etParts, sessionOf };');
class Now extends Date { constructor(...a) { a.length ? super(...a) : super(Now.now()); } static now() { return Date.parse('2026-12-27T23:36:00Z'); } }   // Sunday 6:36 pm ET
const Z = M(FMPX, {}, v => typeof v === 'number' && isFinite(v), Now, async () => null);
const at = (d, m) => Math.round(Z.etInstant(m, d) / 1000), bars = (d, a, b, k) => { const o = []; for (let m = a; m < b; m += k) o.push(at(d, m)); return o; };
const W = (t, ts, step, n, end) => { const w = Z.zoomWindow(t, ts, step, n, end); return { ...w, len: w.i1 - w.i0 + 1, from: Z.etParts(w.start), to: Z.etParts(w.stop) }; };

// futures, 27 minutes after the Sunday 6 pm open (Brandon's screenshot): the hour starts at the open and fills in
const fri = bars('2026-12-24', 720, 795, 5), sun = bars('2026-12-27', 1080, 1110, 5), es = [...fri, ...sun];
let w = W('ES=F', es, 300, 12);
assert(w.len === 6 && w.from.min === 1080 && w.to.min === 1140 && w.from.date === '2026-12-27', '1 hour starts at the open');
assert(w.next === null && w.prev === fri[fri.length - 1], 'earlier goes to the last session');
w = W('ES=F', es, 300, 12, w.prev);
assert(w.len === 12 && w.from.min === 735 && w.to.min === 795 && w.from.date === '2026-12-24', 'previous session, full hour');
assert.strictEqual(W('ES=F', es, 300, 12, w.next).from.min, 1080, 'later comes back to the open');

// 15 minutes of 1-minute candles, mid-session
const one = bars('2026-12-27', 1080, 1107, 1);
w = W('ES=F', one, 60, 15);
assert(w.len === 15 && w.from.min === 1092 && w.to.min === 1107, 'last 15 minutes');
w = W('ES=F', one, 60, 15, w.prev);
assert(w.len === 15 && w.i0 === 0 && w.from.min === 1080 && w.to.min === 1095 && w.prev === null, 'the first 15 minutes: a full view from the open');

// a stock after the close: the official closing price sits at 4:00 and does not push a candle out
const spy = [...bars('2026-12-23', 570, 960, 5), at('2026-12-23', 960)];
w = W('SPY', spy, 300, 12);
assert(w.len === 13 && w.from.min === 900 && w.to.min === 960, '3 to 4 pm plus the closing price');
// stepping never sticks and covers every bar once going back
let end = null, seen = 0, n = 0; do { w = W('SPY', spy, 300, 12, end); if (end !== null) assert(w.i0 < seen && w.i1 >= seen - 1, 'no bar skipped'); seen = w.i0; end = w.prev; n++; } while (end !== null && n < 50);
assert(seen === 0 && n === 7, 'back to the open in 7 steps');
for (n = 0; w.next !== null && n < 50; n++) { const i1 = w.i1; w = W('SPY', spy, 300, 12, w.next); assert(w.i1 > i1, 'later always moves on'); }
assert.strictEqual(w.i1, spy.length - 1);
// crypto has no session: the hour simply ends at the last bar
w = W('BTC-USD', bars('2026-12-27', 0, 30, 5), 300, 12); assert(w.to.min === 30 && w.len === 6);

(async () => {
  const s = await Z.minuteFMP('SPY');
  assert(calls.every(p => p.from === p.to), 'one day per request'); assert(!calls.some(p => p.from === '2026-12-26' || p.from > '2026-12-27'), 'no Saturdays, no future days');
  assert.strictEqual(s.ts.length, 600); assert(s.ts.every((x, i) => !i || x > s.ts[i - 1]), 'oldest first, no repeats');
  assert.strictEqual(Z.etParts(s.ts[599]).min, 779); assert.strictEqual(s.c[599], 309.5);
  assert(/w15/.test(V) && /'1 hour', 'w60'/.test(V));
  console.log('zoom: all passed');
})().catch(e => { console.error(e); process.exit(1); });
