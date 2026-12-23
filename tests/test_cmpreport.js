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
// ---- comparison analytics ----
(async () => {
  await new Promise(r => setTimeout(r, 3000));
  const { dollarContrib, riskContrib, rollingRet, drawdownSeries, topDrawdowns, corrOf, monthlyOf, runModels } = vm.runInContext('({dollarContrib,riskContrib,rollingRet,drawdownSeries,topDrawdowns,corrOf,monthlyOf,runModels})', ctx);
  const m1 = { id: 'a', name: 'A', holdings: [{ t: 'VOO', w: 60 }, { t: 'BND', w: 40 }], benchmark: 'SPY', rebalance: 'Q', fee: 1 };
  const R = await runModels([m1], 'y5'), bt = R.runs[0].bt, D = dollarContrib(bt);
  const sum = Object.values(D.by).reduce((a, b) => a + b, 0);
  ok(near(sum, D.gross, 1e-9), `holding contributions add up to gross growth (${sum.toFixed(6)} vs ${D.gross.toFixed(6)})`);
  ok(near(D.gross + D.fee, D.net, 1e-9) && D.fee < 0, 'gross + fee drag = net growth');
  const rc = riskContrib(bt, { VOO: 60, BND: 40 }), sh = Object.values(rc.share).reduce((a, b) => a + b, 0);
  ok(near(sh, 1, 1e-9) && rc.share.VOO > 0.9, `risk shares sum to 1; VOO carries ${(rc.share.VOO * 100).toFixed(1)}% of a 60/40's risk`);
  // brute check: portfolio vol from shares equals vol of a fixed-weight daily portfolio
  const n = bt.hr.VOO.length, rp = Array.from({ length: n }, (_, k) => 0.6 * bt.hr.VOO[k] + 0.4 * bt.hr.BND[k]), mu = rp.reduce((a, b) => a + b, 0) / n;
  const v = Math.sqrt(rp.reduce((a, x) => a + (x - mu) ** 2, 0) / (n - 1) * 252);
  ok(near(v, rc.vol, 1e-9), `risk-model vol matches a direct calculation (${(v * 100).toFixed(3)}%)`);
  ok(JSON.stringify(rollingRet([1, 1.1, 1.21, 1.1], 2).map(x => +x.toFixed(4))) === '[0.21,0]', 'rolling returns');
  ok(JSON.stringify(drawdownSeries([1, 2, 1, 3]).map(x => +x.toFixed(2))) === '[0,0,-0.5,0]', 'drawdown series');
  const td = topDrawdowns(['a', 'b', 'c', 'd', 'e', 'f'], [1, 2, 1, 2.5, 2, 2.2]);
  ok(td[0].depth === -0.5 && td[0].rec === 'd' && td[1].rec === null && near(td[1].depth, -0.2), 'top drawdowns with recovery / still open');
  ok(near(corrOf([1, 2, 3], [2, 4, 6]), 1) && near(corrOf([1, 2, 3], [3, 2, 1]), -1), 'correlation');
  const mo = monthlyOf(['2026-01-02', '2026-01-30', '2026-02-27'], [1, 1.1, 1.21]);
  ok(mo.length === 2 && near(mo[0].r, 0.1) && near(mo[1].r, 0.1), 'monthly returns');
})();
// ---- risk score, regression, tax switch, custom start ----
(async () => {
  await new Promise(r => setTimeout(r, 6000));
  const { riskVsSpx, olsMulti, periodStart, weeklyOf } = vm.runInContext('({riskVsSpx,olsMulti,periodStart,weeklyOf})', ctx);
  // regression recovers known coefficients
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  const x1 = Array.from({ length: 400 }, rnd), x2 = Array.from({ length: 400 }, rnd), y = x1.map((v, i) => 0.002 + 1.2 * v - 0.4 * x2[i] + rnd() * 0.01);
  const f = olsMulti(y, [x1, x2]);
  ok(Math.abs(f.beta[0] - 1.2) < 0.01 && Math.abs(f.beta[1] + 0.4) < 0.01 && Math.abs(f.alpha - 0.002) < 0.001 && f.r2 > 0.99 && Math.abs(f.t[0]) > 100, `OLS recovers betas 1.2 / -0.4 (got ${f.beta.map(b => b.toFixed(4))}, R² ${f.r2.toFixed(4)})`);
  // single regressor matches closed form slope = cov/var
  const g = olsMulti(y, [x1]), mx = x1.reduce((a, b) => a + b, 0) / 400, my = y.reduce((a, b) => a + b, 0) / 400;
  const slope = x1.reduce((a, v, i) => a + (v - mx) * (y[i] - my), 0) / x1.reduce((a, v) => a + (v - mx) ** 2, 0);
  ok(near(g.beta[0], slope, 1e-9), 'one-factor OLS = cov/var');
  // risk next to the S&P 500
  { const N = 504, D0 = Date.UTC(2024, 0, 1), dates = Array.from({ length: N + 1 }, (_, i) => new Date(D0 + i * 864e5).toISOString().slice(0, 10));
    const mk = rr => { const val = [1]; rr.forEach(x => val.push(val[val.length - 1] * (1 + x))); return { r: rr, val, dates }; };
    const sr = Array.from({ length: N }, () => rnd() * 0.03 + 0.0004), own = Array.from({ length: N }, () => rnd() * 0.03), S = mk(sr), spx = Object.fromEntries(dates.map((d, i) => [d, 400 * S.val[i]]));
    const self = riskVsSpx(S, spx, 0.04), half = riskVsSpx(mk(sr.map(x => x / 2)), spx, 0.04), indep = riskVsSpx(mk(own), spx, 0.04), inv = riskVsSpx(mk(sr.map(x => -x)), spx, 0.04);
    ok(near(self.rel, 1, 1e-9) && near(self.beta, 1, 1e-9) && near(self.corr, 1, 1e-9), 'SPY against itself: 100% total risk, beta 1, correlation 1');
    ok(near(half.rel, 0.5, 1e-9) && near(half.beta, 0.5, 1e-9), 'half the S&P 500, half cash: 50% and beta 0.50');
    ok(indep.rel > 0.85 && indep.rel < 1.15 && Math.abs(indep.beta) < 0.15, `unrelated asset just as bumpy: total risk ~100% (${(indep.rel * 100).toFixed(0)}%) but beta ~0 (${indep.beta.toFixed(2)})`);
    ok(near(inv.rel, 1, 1e-9) && near(inv.beta, -1, 1e-9), 'inverse: 100% total risk, beta −1');
    ok([self, half, indep, inv].every(x => near(x.beta, x.rel * x.corr, 1e-12)), 'beta = total risk × correlation');
    const o = olsMulti(own, [sr]); ok(near(o.beta[0], indep.beta, 1e-9), 'beta matches the regression slope');
    const m = sr.reduce((a, b) => a + b, 0) / N, sd = Math.sqrt(sr.reduce((a, x) => a + (x - m) ** 2, 0) / (N - 1));
    ok(near(self.vol, sd * Math.sqrt(252), 1e-12) && near((self.hi + self.lo) / 2, 0.02, 1e-12) && near(self.hi - self.lo, 2 * 1.96 * sd * Math.sqrt(126), 1e-9), '95% range: centered on T-bills (4% ÷ 2), width 2 × 1.96 × σ × √126');
    const hot = riskVsSpx(mk(sr.map(x => x + 0.002)), spx, 0.04); ok(near(hot.lo, self.lo, 1e-9) && near(hot.rel, 1, 1e-9), 'a hot stretch does not make the range or the risk look safer');
    const gap = { ...spx }; delete gap[dates[100]]; ok(riskVsSpx(S, gap, 0).nS === N - 2 && near(riskVsSpx(S, gap, 0).beta, 1, 1e-9), 'a date SPY lacks drops both days that need it');
    const none = riskVsSpx(S, {}, 0); ok(none.rel === null && none.beta === null && none.vol > 0, 'no SPY prices: ratio blank, volatility still shown');
    ok(riskVsSpx(mk(sr.slice(0, 30)), spx, 0) === null, 'under 40 days: nothing shown'); }
  ok(periodStart(['2026-01-02', '2026-01-05', '2026-01-06'], 'from:2026-01-05') === 1 && periodStart(['2026-01-02', '2026-01-05', '2026-01-06'], 'from:2026-01-04') === 0, 'custom start anchors on the close on/before the date');
  const w = weeklyOf(['2026-01-05', '2026-01-09', '2026-01-12', '2026-01-16'], [1, 1.1, 1.1, 1.21]);
  ok(Object.keys(w).join() === '2026-01-09,2026-01-16' && near(w['2026-01-09'], 0.1) && near(w['2026-01-16'], 0.1), 'weekly returns keyed by Friday');
})();
// ---- cheapest mix optimizer ----
(async () => {
  await new Promise(r => setTimeout(r, 9000));
  const { cheapMix, projSimplex } = vm.runInContext('({cheapMix,projSimplex})', ctx);
  const p = projSimplex([0.5, 0.8, -0.2]); ok(near(p.reduce((a, b) => a + b, 0), 1) && p.every(x => x >= 0) && near(p[1] - p[0], 0.3), 'simplex projection');
  // two pricey funds A, B; target = 50/50 of them; C is a cheap exact clone of the blend; D is unrelated and cheap
  let seed = 3; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  const T = 300, ra = Array.from({ length: T }, () => rnd() * 0.02), rb = Array.from({ length: T }, () => rnd() * 0.02), rd = Array.from({ length: T }, () => rnd() * 0.02);
  const rc = ra.map((x, i) => (x + rb[i]) / 2), tgt = rc.slice();
  const H = [[0.5, 0.5, 0, 0], [0, 0, 0.5, 0.5], [0.25, 0.25, 0.25, 0.25], [0, 0, 0, 0]], h = [0.25, 0.25, 0.25, 0.25];
  H[3] = [0, 0, 0, 0];
  const base = { H, h, R: [ra, rb, rc, rd], r: tgt, er: [0.006, 0.006, 0.0005, 0.0003], OV: [[0, 0, .5, 0], [0, 0, .5, 0], [.5, .5, 0, 0], [0, 0, 0, 0]] };
  const cheap = cheapMix({ ...base, lam: 0.05, K: 3 });
  ok(cheap.w[2] > 0.97, `picks the cheap clone (weights ${cheap.w.map(x => x.toFixed(3))})`);
  const close = cheapMix({ ...base, lam: 0, K: 4, er: [0.006, 0.006, 0.0005, 0.0003] });
  const mix = close.w[0] * 0.5 + close.w[2] * 0.25; ok(near(mix, 0.25, 1e-3) && close.w[3] < 1e-3, 'with no cost penalty it still hits the exposure and ignores the unrelated fund');
  const k1 = cheapMix({ ...base, lam: 0, K: 1 }); ok(k1.w.filter(x => x > 0).length === 1 && near(k1.w.reduce((a, b) => a + b, 0), 1), 'max funds = 1 leaves exactly one fund at 100%');
  const mw = cheapMix({ ...base, lam: 0.001, K: 4, minW: 0.3 }); ok(mw.w.every(x => x === 0 || x >= 0.3 - 1e-9), 'minimum position respected');
})();
// ---- custom assets ----
(async () => {
  await new Promise(r => setTimeout(r, 12000));
  const { customSeriesFrom, assetRho } = vm.runInContext('({customSeriesFrom,assetRho})', ctx);
  const td = ['2026-01-02', '2026-01-05', '2026-07-01', '2027-01-04', '2027-06-01'];
  const a = { pts: [['2026-01-02', 100], ['2027-01-02', 121]] };
  const s = customSeriesFrom(a, td);
  ok(s.d[0] === '2026-01-02' && near(s.c[0], 100) && near(s.c[s.c.length - 1], 121), 'starts at the first valuation, flat after the last');
  const f = (Date.parse('2026-07-01') - Date.parse('2026-01-02')) / (Date.parse('2027-01-02') - Date.parse('2026-01-02'));
  ok(near(s.c[2], 100 * Math.pow(1.21, f), 1e-9), 'geometric path between valuations');
  const inc = customSeriesFrom({ pts: [['2026-01-02', 100]], yld: 5 }, ['2026-01-02', '2027-01-02']);
  ok(near(inc.c[1], 100) && near(inc.ac[1] / inc.ac[0], Math.pow(1.05, 365 / 365.25), 1e-9), '5% income reinvested over a year, value unchanged');
  // Geltner: smoothed returns 10%, 10% with rho 0.5 → second period becomes (0.10 − 0.5·0.10)/0.5 = 10%; with 10%, 0%: (0 − 0.05)/0.5 = −10%
  const g = customSeriesFrom({ pts: [['2020-01-01', 100], ['2021-01-01', 110], ['2022-01-01', 110]], desmooth: true, rho: 0.5 }, ['2020-01-01', '2021-01-01', '2022-01-01']);
  ok(near(g.c[1], 110) && near(g.c[2], 99), `de-smoothing (value ${g.c[2].toFixed(2)})`);
  let sd = 11; const rn = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647 - 0.5; }; const pts = [['2000-01-01', 100]]; let v = 100, r = 0; for (let i = 1; i <= 60; i++) { r = 0.7 * r + 0.3 * (0.02 + rn() * 0.2); v *= 1 + r; pts.push([String(2000 + Math.floor(i / 4)) + '-' + String(1 + (i % 4) * 3).padStart(2, '0') + '-01', v]); }
  const rho = assetRho(pts); ok(rho > 0.4 && rho < 0.9, `estimates positive autocorrelation from smoothed data (ρ ${rho.toFixed(2)})`);
  ok(customSeriesFrom({ pts: [] }, td) === null, 'no valuations → no series');
  const MOx = vm.runInContext('monthlyOf', ctx)(['2025-12-31', '2026-01-02', '2026-01-30', '2026-02-02', '2026-02-27'], [1, 1.01, 1.02, 1.03, 1.05]);
  ok(MOx.length === 2 && MOx[0].m === '2026-01' && near(MOx[0].r, 0.02), 'a window starting on Dec 31 has no December month (12 months, not 13)');
})();
