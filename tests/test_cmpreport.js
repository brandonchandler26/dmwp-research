// Comparison report engine: node tests/test_cmpreport.js
const fs = require('fs'), vm = require('vm');
const ctx = { console, setTimeout, clearTimeout, Date, Math, Intl, fetch: () => Promise.reject('no'), localStorage: (() => { const m = {}; return { getItem: k => k in m ? m[k] : null, setItem: (k, v) => { m[k] = String(v) }, removeItem: k => { delete m[k] } } })(), document: {}, btoa: s => Buffer.from(s, 'binary').toString('base64'), atob: s => Buffer.from(s, 'base64').toString('binary') };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname + '/../src/core.js', 'utf8') + ';this.API={initData,runModel,runModels,cmpHoldings};', ctx);
const { initData, runModel, runModels, cmpHoldings } = ctx.API;
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1 } else console.log('PASS', m) };
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;
(async () => {
  // holdings diff
  const A = [{ t: 'QQQ', w: 12 }, { t: 'SCHG', w: 12 }, { t: 'VOE', w: 6 }, { t: 'CASH', w: 70 }];
  const B = [{ t: 'QQQ', w: 10 }, { t: 'SCHG', w: 12 }, { t: 'SMH', w: 8 }, { t: 'CASH', w: 70 }];
  const H = cmpHoldings([A, B], 0), row = t => H.rows.find(r => r.t === t);
  ok(row('SMH').st[1] === 'ADDED' && row('VOE').st[1] === 'REMOVED' && row('QQQ').st[1] === 'DOWN' && row('SCHG').st[1] === '', 'statuses: added / removed / decreased / unchanged');
  ok(near(row('QQQ').d[1], -2) && near(row('SMH').d[1], 8), 'differences in percentage points');
  ok(near(H.sum[1].overlap, 92) && near(H.sum[1].turnover, 8), 'overlap 92% and one-way turnover 8% (got ' + H.sum[1].overlap + ', ' + H.sum[1].turnover + ')');
  ok(H.sum[1].added === 1 && H.sum[1].removed === 1 && H.sum[1].changed === 1, 'counts');
  ok(near(H.sum[0].overlap, 100) && H.sum[0].turnover === 0, 'base vs itself = 100% overlap');
  const N = cmpHoldings([[{ t: 'X', w: 1 }, { t: 'Y', w: 1 }], [{ t: 'X', w: 50 }, { t: 'Y', w: 50 }]]);
  ok(N.rows.every(r => near(r.w[0], 50) && r.st[1] === ''), 'weights normalized to 100 before comparing');
  ok(H.rows[0].t === 'CASH' && H.rows[H.rows.length - 1].t === 'SMH', 'sorted by base weight, new-only holdings last');
  // runModels: each model matches runModel on the same window
  await initData();
  const m1 = { id: 'a', name: 'A', holdings: [{ t: 'VOO', w: 60 }, { t: 'BND', w: 40 }], benchmark: 'SPY', rebalance: 'Q' };
  const m2 = { id: 'b', name: 'B', holdings: [{ t: 'VOO', w: 80 }, { t: 'BND', w: 20 }], benchmark: 'SPY', rebalance: 'A' };
  const R = await runModels([m1, m2], 'y5');
  ok(!R.error && R.runs.length === 2, 'two runs');
  ok(R.runs.every(r => r.bt.dates[0] === R.bb.dates[0] && r.bt.dates.length === R.bb.dates.length), 'every model on the benchmark\'s dates');
  for (const m of [m1, m2]) { const s = await runModel(m, 'y5'), r = R.runs.find(x => x.m === m); ok(s.bt.dates[0] === r.bt.dates[0] && near(s.sp.R, r.sp.R, 1e-12) && near(s.sp.vol, r.sp.vol, 1e-12), `${m.name}: same result as the single-model report (${(r.sp.R * 100).toFixed(3)}%)`); }
  const R2 = await runModels([m1, { ...m2, holdings: [{ t: 'VOO', w: 50 }, { t: 'WINN', w: 50 }] }], 'max');
  ok(R2.al.limiter === 'WINN' && R2.runs[0].bt.dates[0] === R2.runs[1].bt.dates[0], 'common start set by the latest-inception ticker across all models');
})();
