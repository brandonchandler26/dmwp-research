// Node check of the dealer-gamma math: node tests/test_gamma.js
const fs = require('fs'), vm = require('vm');
const ctx = { console, Date, Math, Intl, isNum: v => typeof v === 'number' && isFinite(v), WS: { settings: {} }, D: { mode: 'live' }, LS: { get: (k, d) => d, set: () => { } }, esc: String, fmt: { p: (v, d = 2) => v.toFixed(d) }, mxNum: (v, d) => v.toFixed(d) };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname + '/../src/gamma.js', 'utf8') + ';this.API={gexSide,gexFlipInfo,gexNearShort,gexWallHTML,gexShortNote,bsGamma,gexCompute,occParse,gexYears};', ctx);
const { bsGamma, gexCompute, occParse } = ctx.API;
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1 } else console.log('PASS', m) };
// Black-Scholes gamma: ATM, S=100, 20% vol, 1 year, r=0 -> phi(0.1)/(100*0.2) = 0.019848
ok(Math.abs(bsGamma(100, 100, 1, 0.2, 0) - 0.0198476) < 1e-6, 'BS gamma textbook value');
ok(bsGamma(100, 100, 0, 0.2) === 0 && bsGamma(100, 100, 1, 0) === 0, 'BS gamma guards');
const now = Date.parse('2026-12-01T15:00:00Z'), exp = '2026-12-18';
// call-heavy above spot, put-heavy below -> long gamma at spot, flip below spot, walls where the OI is
const C = [
  { k: 110, type: 'call', exp, oi: 50000, iv: 0.18 }, { k: 105, type: 'call', exp, oi: 20000, iv: 0.18 },
  { k: 100, type: 'call', exp, oi: 30000, iv: 0.18 }, { k: 100, type: 'put', exp, oi: 10000, iv: 0.2 },
  { k: 92, type: 'put', exp, oi: 60000, iv: 0.25 }, { k: 95, type: 'put', exp, oi: 40000, iv: 0.22 },
];
const G = gexCompute(C, 101, now);
ok(G.net > 0, 'net dealer gamma positive when calls dominate near spot: ' + (G.net / 1e6).toFixed(1) + 'M');
ok(G.callWall.k >= 101, 'call wall at/above spot: ' + G.callWall.k);
ok(G.putWall.k === 95 || G.putWall.k === 92, 'put wall below spot: ' + G.putWall.k);
ok(G.flip !== null && G.flip < 101 && G.flip > 92, 'flip level between put wall and spot: ' + (G.flip && G.flip.toFixed(2)));
ok(Math.abs(G.pcOI - 110000 / 100000) < 1e-9, 'put/call OI');
ok(G.strikes.find(s => s.k === 100).net === G.strikes.find(s => s.k === 100).call - G.strikes.find(s => s.k === 100).put, 'strike net = call − put');
// GEX units: one call, given gamma -> gamma*OI*100*S^2*0.01
const one = gexCompute([{ k: 100, type: 'call', exp, oi: 1000, g: 0.05, iv: 0.2 }], 100, now);
ok(Math.abs(one.net - 0.05 * 1000 * 100 * 100 * 100 * 0.01) < 1e-6, 'GEX $ per 1% move units');
ok(one.maxPain.k === 100, 'max pain with a single strike');
ok(one.putWall === null && one.callWall.k === 100, 'walls respect spot side');
const p = occParse('O:SPY260123C00687000'), q = occParse('O:SPXW261218P06000000');
ok(p.root === 'SPY' && p.exp === '2026-01-23' && p.type === 'call' && p.k === 687, 'OCC ticker parse (SPY)');
ok(q.root === 'SPXW' && q.type === 'put' && q.k === 6000, 'OCC ticker parse (SPXW)');
ok(occParse('junk') === null, 'OCC parse rejects junk');

// walls and flip: labels follow the dealers' side at the strike, not the kind of wall
const { gexSide, gexFlipInfo, gexNearShort, gexWallHTML, gexShortNote } = ctx.API;
const T = { S: 7334, putWall: { k: 7250 }, callWall: { k: 7400 }, zeroDte: 0.33, flip: null, grid: [], prof: [], strikes: [
  { k: 7100, call: 0, put: 9e8, net: -9e8 }, { k: 7250, call: 1e8, put: 5e8, net: -4e8 }, { k: 7300, call: 5e8, put: 4.9e8, net: 1e7 },
  { k: 7330, call: 0, put: 1e8, net: -1e8 }, { k: 7375, call: 9e8, put: 1e8, net: 8e8 }, { k: 7400, call: -6e8, put: 0, net: -6e8 }] };
ok(gexSide(T, 7250) === 'short' && gexSide(T, 7375) === 'long' && gexSide(T, 7300) === 'even' && gexSide(T, 7251) === null, 'dealer side by strike');
ok(/dealers short: a break below/.test(gexWallHTML(T, 'put')) && !/support/.test(gexWallHTML(T, 'put')), 'short put wall is not called support');
ok(/tends to cushion/.test(gexWallHTML({ ...T, strikes: [{ k: 7250, call: 5e8, put: 1e8, net: 4e8 }] }, 'put')), 'long put wall cushions');
ok(/dealers short: a break above/.test(gexWallHTML(T, 'call')), 'short call wall is not called resistance');
ok(/not provided/.test(gexWallHTML({ ...T, strikes: [] }, 'put')) && /—/.test(gexWallHTML({ ...T, putWall: null }, 'put')), 'wall with no strike row, and no wall');
ok(gexNearShort(T).map(s => s.k).join() === '7250,7400', 'near short strikes: within 2%, large, both sides');
ok(/33% of all gamma expires today/.test(gexShortNote(T, '45')) && /These options expire today/.test(gexShortNote(T, '0')), 'expiry wording follows the tab');
ok(gexShortNote({ ...T, strikes: [T.strikes[4]] }, '45') === '', 'no warning without a short strike nearby');
ok(gexFlipInfo(T).src === 'missing', 'no flip and no profile = not provided');
const FN = gexFlipInfo({ ...T, grid: [7000, 7300, 7700], prof: [1, 2, 3] });
ok(FN.src === 'none' && FN.side === 'long' && FN.lo === 7000, 'no crossing = none in range');
ok(gexFlipInfo({ ...T, grid: [7000, 7200, 7700], prof: [-1, 1, 3] }).k === 7100, 'flip read from the profile');
ok(gexFlipInfo({ ...T, flip: 7280 }).k === 7280, 'source flip wins');
