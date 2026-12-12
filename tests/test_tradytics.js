// Node check of the Tradytics mapping and flow summary: node tests/test_tradytics.js
const fs = require('fs'), vm = require('vm');
const store = {};
const ctx = { console, Date, Math, Intl, JSON, URLSearchParams, isNum: v => typeof v === 'number' && isFinite(v), WS: { settings: { tradytics: 'tdy_test' } }, D: { mode: 'live' },
  LS: { get: (k, d) => k in store ? store[k] : d, set: (k, v) => { store[k] = v; } }, localStorage: { length: 0, key: () => null }, esc: s => String(s) };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname + '/../src/tradytics.js', 'utf8') + ';this.API={TY,tyGexMap,tyFlowSum};', ctx);
const { TY, tyGexMap, tyFlowSum } = ctx.API;
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1 } else console.log('PASS', m) };

// exposure by strike, puts signed negative (dealer view)
const ex = { data: { symbol: 'SPY', date: '2026-12-11', spot: 600, greek: 'gamma', unit: 'usd_per_1pct_move', total: 2.5e9,
  levels: { call_wall: 610, put_wall: 590, major_positive: 605, major_negative: 595, flip: 597.5, max_pain: 600 },
  rows: [{ strike: 590, expiry: null, call: 1e8, put: -9e8, net: -8e8 }, { strike: 600, call: 2e9, put: -5e8, net: 1.5e9 }, { strike: 610, call: 1.8e9, put: 0, net: 1.8e9 }] } };
const byE = { data: { rows: [{ expiry: '2026-12-12', call: 1e9, put: -1e9 }, { expiry: '2026-12-19', call: 3e9, put: -1e9 }] } };
const prof = { data: { spot: 600, flip: 597, near_term_flip: 598, points: [{ price: 570, all_expiries_usd: -1e9, near_term_usd: -5e8 }, { price: 600, all_expiries_usd: 2e9, near_term_usd: 1e9 }, { price: 630, all_expiries_usd: 3e9, near_term_usd: 1e9 }] } };
const G = tyGexMap(ex, byE, prof, '2026-12-12');
ok(G.S === 600 && G.net === 2.5e9, 'spot and total net from the answer');
ok(G.flip === 597.5 && G.nearFlip === 598, 'flip prefers exposure levels; near-term flip from profile');
ok(G.callWall.k === 610 && G.putWall.k === 590 && G.maxPain.k === 600 && G.majorNeg.k === 595, 'levels mapped');
const k590 = G.strikes.find(s => s.k === 590);
ok(k590.put === 9e8 && k590.net === -8e8, 'signed puts shown as magnitude, net kept');
ok(G.strikes.map(s => s.k).join() === '590,600,610', 'strikes sorted');
ok(G.grid.length === 3 && G.prof[2] === 3e9, 'profile points');
ok(Math.abs(G.exps[0].share - 2 / 6) < 1e-9 && Math.abs(G.zeroDte - 2 / 6) < 1e-9, 'expiry shares and 0DTE share');
// unsigned puts, no net / total -> net = call - put
const G2 = tyGexMap({ rows: [{ strike: 100, call: 5, put: 3 }, { strike: 100, call: 1, put: 1 }], levels: {} }, null, null, '2026-12-12');
ok(G2.strikes.length === 1 && G2.strikes[0].net === 2 && G2.net === 2 && G2.flip === null && G2.callWall === null, 'unsigned puts, rows merged by strike, empty levels');

// flow summary
const R = [
  { symbol: 'NVDA', type: 'call', side: 'bought', premium_usd: 1e6, opening: true, kind: 'sweep' },
  { symbol: 'NVDA', type: 'call', side: 'sold', premium_usd: 2e5, kind: 'split' },
  { symbol: 'SPY', type: 'put', side: 'bought', premium_usd: 5e5, kind: 'sweep' },
  { symbol: 'SPY', type: 'put', side: 'mid', premium_usd: 1e5 },
];
const s = tyFlowSum(R);
ok(s.cb === 1e6 && s.cs === 2e5 && s.pb === 5e5 && s.pm === 1e5, 'premium buckets');
ok(s.net === (1e6 - 2e5) - 5e5, 'net bullish premium');
ok(s.open === 1 && s.sweeps === 2 && s.n === 4, 'counts');
ok(s.top[0].sym === 'NVDA' && s.bySym.SPY.net === -5e5, 'per-symbol totals');

// cache + call counter (fetch stubbed)
let calls = 0;
ctx.fetch = async url => { calls++; ok(url.includes('apiKey=tdy_test') && url.startsWith('https://tradytics.com/api/public/v1/options/flow?'), 'key sent as apiKey query param');
  return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ data: [1] }) }; };
(async () => {
  await TY.get('/options/flow', { symbol: 'SPY', limit: 5, cursor: undefined }, 5);
  const again = await TY.get('/options/flow', { limit: 5, symbol: 'SPY' }, 5);
  ok(calls === 1 && again._cached, 'second identical call served from cache');
  ok(TY.use().n === 1, 'call counter');
  ctx.fetch = async () => ({ ok: false, status: 429, statusText: 'x', headers: { get: () => null }, json: async () => ({ error: { status: 429, code: 'quota_exceeded', message: 'q' } }) });
  try { await TY.get('/options/flow', { symbol: 'QQQ' }, 5); ok(false, 'quota error thrown'); } catch (e) { ok(e.message.startsWith('LIMIT:') && TY.use().left === 0, 'quota error mapped'); }
  ctx.fetch = async () => ({ ok: false, status: 401, statusText: 'x', headers: { get: () => null }, json: async () => ({ error: { code: 'invalid_key', message: 'bad' } }) });
  try { await TY.get('/options/flow', { symbol: 'IWM' }, 5); } catch (e) { ok(e.message.startsWith('AUTH:') && e.message.includes('invalid_key'), 'auth error mapped'); }
})();
