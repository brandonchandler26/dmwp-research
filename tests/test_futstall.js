// node tests/test_futstall.js — a stalled futures feed is never shown as live (Dec 30-31, 2026: FMP's CME quotes stopped at
// 9:35 pm CT and the board said "16 of 18 live" ten hours later)
const fs = require('fs'), path = require('path'), assert = require('assert');
const src = f => fs.readFileSync(path.join(__dirname, '../src', f), 'utf8');
const cut = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); assert(i >= 0 && j > i, a); return s.slice(i, j); };
const C = src('core.js'), V = src('views.js');
const D = { hol: { '2026-12-25': { closed: true }, '2027-01-01': { closed: true }, '2027-01-18': { closed: true }, '2026-12-24': { closed: false, close: 780 } } };
const M = new Function('D', cut(C, 'const ETF_FMT', 'function etClock') + cut(C, 'const isHoliday', 'function marketOpen') + cut(C, "/* Is this future's market", 'const Q = {') + cut(V, 'function addDays', 'function sessionOf') + ';return { futOpen, futStale, futBoard, etInstant };')(D);
const at = (d, h, m = 0) => M.etInstant(h * 60 + m, d) / 1000;
const open = (d, h, m, t = 'ES=F') => M.futOpen(t, at(d, h, m));

assert(open('2026-12-31', 8, 12) && open('2026-12-30', 18, 0) && open('2027-01-03', 18, 30), 'normal sessions');
assert(!open('2026-12-30', 17, 30) && !open('2027-01-02', 12, 0) && !open('2027-01-03', 17, 0), 'daily break and weekend');
assert(!open('2026-12-31', 18, 30) && !open('2027-01-01', 9, 0) && !open('2027-01-01', 18, 30), "New Year's Day is shut, and Friday evening");
assert(open('2027-01-18', 9, 0) && !open('2027-01-18', 14, 0) && open('2027-01-18', 18, 30), 'MLK Day: morning session only');
assert(!open('2026-12-24', 14, 0) && open('2026-12-24', 11, 0), 'early close');
assert(!open('2026-12-30', 19, 0, 'DX-Y.NYB') && open('2026-12-30', 20, 30, 'DX-Y.NYB') && open('2027-01-03', 18, 30, 'DX-Y.NYB'), 'dollar index opens at 8 pm, 6 pm Sunday');

const now = at('2026-12-31', 8, 12), es = 1798688145;   // the real case: ES last quoted 10:35 pm ET Dec 30
assert(M.futStale('ES=F', es, now) && !M.futStale('ES=F', now - 600, now));
assert(!M.futStale('ES=F', at('2026-12-30', 16, 59), at('2026-12-30', 18, 20)), 'no verdict in the first 45 minutes of a session');
assert(!M.futStale('ES=F', at('2026-12-31', 16, 59), at('2027-01-01', 12, 0)), 'closed market: an old quote is not a stall');
assert(M.futStale('ES=F', null, now), 'no timestamp is not current');

const Rw = (t, x) => ({ t, name: t, src: 'FMP', ...x }), quote = (symbol, price, previousClose, timestamp) => ({ symbol, price, previousClose, timestamp, volume: 0, dayHigh: price + 1, dayLow: price - 1 });
const iso = s => new Date(s * 1000).toISOString(), rows = [Rw('ES=F', { fmp: 'ESUSD', p: 7383.25, pc: 7386, ts: es }), Rw('BTC=F', { fmp: 'BTCUSD', p: 50896, pc: 49941, ts: now - 60 })];
const by = { ESUSD: quote('ESUSD', 7383.25, 7386, es), BTCUSD: quote('BTCUSD', 50873, 49941, now - 5) };
let b = M.futBoard({ at: iso(now - 3240), fut: rows }, by, now);
assert(b.live === 1 && b.stalled === 1 && b.since === es && b.fut[0].stale && !b.fut[1].stale, 'the ES tile is not live');
// the robot's Yahoo backup wins while FMP is stalled, and FMP comes back by itself
const bak = [Rw('ES=F', { fmp: 'ESUSD', p: 7349.25, pc: 7391.5, ts: now - 900, fmpTs: es, src: 'Yahoo', bak: true })];
b = M.futBoard({ at: iso(now - 120), fut: bak }, by, now);
assert(b.fut[0].p === 7349.25 && b.fut[0].pc === 7391.5 && !b.fut[0].stale && b.fut[0].stalled && b.bak === 1 && b.live === 0 && b.since === es);
b = M.futBoard({ at: iso(now - 120), fut: bak }, { ESUSD: quote('ESUSD', 7351, 7386, now - 10) }, now);
assert(b.fut[0].p === 7351 && b.live === 1 && b.bak === 0 && b.stalled === 0 && b.fut[0].src === 'FMP');
// no key in the browser: an old robot file is old, not an FMP stall
b = M.futBoard({ at: iso(now - 7200), fut: [Rw('ES=F', { fmp: 'ESUSD', p: 1, pc: 1, ts: now - 7260 })] }, null, now);
assert(b.fut[0].stale && !b.fut[0].stalled);

// every other page (watchlists, charts, Markets tiles): same price through FMPX._fixFlat
const fix = new Function('futStale', 'isNum', 'FMPX', cut(src('fmpx.js'), '  _fixFlat(t, q) {', '\n};').replace('  _fixFlat', 'return { _fixFlat').trimEnd().replace(/,$/, '') + '};');
const F = Object.assign(fix((t, ts) => M.futStale(t, ts, now), x => typeof x === 'number', null), { _futRow: { 'ES=F': bak[0] } });
let q = F._fixFlat('ES=F', { p: 7383.25, pc: 7386, ts: es, h: 7393, l: 7380 });
assert(q.p === 7349.25 && q.pc === 7391.5 && /Yahoo/.test(q.src));
q = F._fixFlat('ES=F', { p: 7351, pc: 7386, ts: now - 10, h: 7393, l: 7340 }); assert(q.p === 7351);
console.log('futures stall tests passed');
