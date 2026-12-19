// Version History engine: node tests/test_versions.js
const fs = require('fs'), vm = require('vm');
const ctx = { console, setTimeout, clearTimeout, Date, Math, Intl, fetch: () => Promise.reject('no'), localStorage: (() => { const m = {}; return { getItem: k => k in m ? m[k] : null, setItem: (k, v) => { m[k] = String(v) }, removeItem: k => { delete m[k] } } })(), document: {}, btoa: s => Buffer.from(s, 'binary').toString('base64'), atob: s => Buffer.from(s, 'base64').toString('binary') };
vm.createContext(ctx);
const src = f => fs.readFileSync(__dirname + '/../src/' + f, 'utf8');
vm.runInContext(src('core.js') + ';\n' + src('extras.js') + ';\n' + src('versions.js') + ';this.API={initData,WS,saveWS,syncComposites,logModelChange,versionsOf,verUnapply,verChain,verRun,verRet,verGrade,verKey,alignSeries,backtest,applyFee,verNet};', ctx);
const A = ctx.API;
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1 } else console.log('PASS', m) };
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;
const clone = x => JSON.parse(JSON.stringify(x));
(async () => {
  await A.initData();
  // 1. undo a logged save from its change lines
  { const after = [{ t: 'SPY', w: 50 }, { t: 'QQQ', w: 30 }, { t: '@Fixed income', w: 20 }];
    const ch = ['Added @Fixed income 20%', 'SPY 60% → 50%', 'QQQ 20% → 30%', 'Removed IWM (was 20%)', 'Name: A → B', 'Advisory fee: 0 → 1'];
    const b = A.verUnapply(after, ch);
    ok(A.verKey(b) === A.verKey([{ t: 'SPY', w: 60 }, { t: 'QQQ', w: 20 }, { t: 'IWM', w: 20 }]), 'rebuilds the pre-save allocation (sleeve refs with spaces, removes, re-weights, ignores name/fee lines)'); }
  // 2. versions from a log (log is newest-first)
  { const v0 = [{ t: 'SPY', w: 60 }, { t: 'AGG', w: 40 }], v1 = [{ t: 'SPY', w: 70 }, { t: 'AGG', w: 30 }], v2 = [{ t: 'QQQ', w: 70 }, { t: 'AGG', w: 30 }], v2b = [{ t: 'QQQ', w: 65 }, { t: 'AGG', w: 35 }];
    const m = { holdings: v2b, log: [
      { at: '2024-06-03T19:00:00.000Z', note: 'tweak', changes: ['QQQ 70% → 65%', 'AGG 30% → 35%'], holdings: clone(v2b) },      // same day as below: merges
      { at: '2024-06-03T15:00:00.000Z', note: 'tech tilt', changes: ['Added QQQ 70%', 'Removed SPY (was 70%)'], holdings: clone(v2) },
      { at: '2024-01-10T15:00:00.000Z', note: '', changes: ['Name: X → Y'], holdings: clone(v1) },                                   // name only: not a version
      { at: '2023-06-01T15:00:00.000Z', note: 'more stocks', changes: ['SPY 60% → 70%', 'AGG 40% → 30%'], holdings: clone(v1), eff: '2023-05-15' },
    ] };
    const V = A.versionsOf(m);
    ok(V.length === 3, '3 versions (original, 70/30, QQQ) — got ' + V.length);
    ok(V[0].original && !V[0].day && A.verKey(V[0].holdings) === A.verKey(v0), 'V1 = allocation before the first logged save');
    ok(V[1].day === '2023-05-15', 'effective date from the editor wins over the save date');
    ok(A.verKey(V[2].holdings) === A.verKey(v2b) && V[2].merged === 2 && V[2].notes.join('|') === 'tech tilt|tweak', 'same-day saves merge into one version (last allocation, both notes)');
    ok(V[2].changes.some(c => /Removed SPY/.test(c)) && V[2].changes.some(c => /Added QQQ 65%/.test(c)), 'changes shown vs the previous version');
    const m2 = { holdings: v1, log: [{ at: '2024-06-03T19:00:00.000Z', changes: ['QQQ 70% → 0%'], holdings: clone(v1) }, { at: '2024-06-03T15:00:00.000Z', changes: [], holdings: clone(v2) }, { at: '2023-06-01T15:00:00.000Z', changes: ['SPY 60% → 70%', 'AGG 40% → 30%'], holdings: clone(v1) }] };
    ok(A.versionsOf(m2).length === 2, 'changed and changed back on the same day = no new version');
    ok(A.versionsOf({ holdings: v0 }).length === 1, 'model with no log = one version'); }
  // 3. chain math on synthetic runs
  { const axis = ['d0', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6'];
    const r0 = { dates: axis, val: [1, 1.1, 1.21, 1.1, 1.0, 1.05, 1.2] };
    const r1 = { dates: axis.slice(2), val: [1, 0.9, 0.95, 1.1, 1.0] };      // made at d2
    const r2 = { dates: axis.slice(4), val: [1, 1.2, 1.3] };                   // made at d4
    const C = A.verChain(axis, [r0, r1, r2], [null, 'd2', 'd4'], 0);
    ok(near(C.L[2], 1.21) && near(C.L[4], 1.21 * 0.95) && near(C.L[6], 1.21 * 0.95 * 1.3), 'actual record chains each version while live');
    ok(near(C.lines[0].y[6], 1.2) && C.lines[0].liveTo === 2, 'V1 runs the whole window, live until the first change');
    ok(C.lines[1].st === 2 && near(C.lines[1].y[2], C.L[2]) && near(C.lines[1].y[6], 1.21 * 1.0) && C.lines[1].y[1] === null, 'V2 branches off the actual record on its creation day, no history before');
    ok(near(C.lines[2].y[6], C.L[6]) && C.lines[2].liveTo === null, 'current version ends on the actual record');
    for (let j = 2; j <= 4; j++) ok(near(C.lines[1].y[j], C.L[j]), `V2 line = actual record while live (d${j})`);
    const W = A.verChain(axis, [r0, r1, r2], [null, 'd2', 'd4'], 3);
    ok(near(W.L[3], 1) && near(W.lines[0].y[3], 1) && near(W.lines[1].y[3], 1) && W.lines[2].st === 4, 'window start: every version alive then starts at 1');
    ok(near(W.L[6], (0.95 / 0.9) * 1.3), 'windowed actual record');
    const g = A.verGrade([r0, r1, r2], [null, 'd2', 'd4'], 1, r0, 'd6', 'live');
    ok(near(g.nw, 0.95 - 1) && near(g.old, 1.0 / 1.21 - 1) && near(g.delta, (0.95 - 1) - (1.0 / 1.21 - 1)) && g.days === 2, 'grade while live: V2 vs V1 from d2 to d4');
    const g2 = A.verGrade([r0, r1, r2], [null, 'd2', 'd4'], 1, r0, 'd6', 'today');
    ok(near(g2.delta, (1.0 - 1) - (1.2 / 1.21 - 1)), 'grade through today'); }
  // 4. real engine on demo prices: a version run started on its day equals a fresh back-test from that day
  { const m = { rebalance: 'Q', fee: 0 };
    const h = [{ t: 'SPY', w: 60 }, { t: 'AGG', w: 40 }];
    const al = await A.alignSeries(['SPY', 'AGG']); const d = al.dates[al.dates.length - 300];
    const r = await A.verRun(m, h, d);
    ok(r.dates[0] === d && near(r.val[0], 1), 'version run starts at 1 on the close of its creation day');
    const i0 = al.dates.indexOf(d), bt = A.backtest({ SPY: 60, AGG: 40 }, al, i0, al.dates.length - 1, 'Q');
    ok(near(r.val[r.val.length - 1], bt.val[bt.val.length - 1]), 'matches the core back-test'); }
  // 4b. Dec 2026 audit H6: saving a version mid-quarter does not start a new fee period
  { const m = { rebalance: 'N', fee: 1, feeFreq: 'QA' }, h = [{ t: 'SPY', w: 100 }];
    const al = await A.alignSeries(['SPY']), n = al.dates.length;
    let k = n - 30; while (al.dates[k].slice(5, 7) !== al.dates[k - 1].slice(5, 7) || ['01', '04', '07', '10'].includes(al.dates[k].slice(5, 7))) k--;   // mid-quarter
    const d0 = al.dates[n - 200], dk = al.dates[k];
    const runs = A.verNet(m, al.dates.slice(n - 200), [await A.verRun(m, h, d0), await A.verRun(m, h, dk)]);
    const axis = runs[0].dates, ch = A.verChain(axis, runs, [null, dk]), e = axis.length - 1;
    const one = A.applyFee(A.backtest({ SPY: 100 }, al, n - 200, n - 1, 'N'), 1, 'QA');
    ok(near(ch.L[e], one.val[one.val.length - 1], 1e-9), `identical version saved mid-quarter: fee charged once (${((ch.L[e] - 1) * 100).toFixed(3)} vs ${((one.val[one.val.length - 1] - 1) * 100).toFixed(3)})`); }
  // 5. composites follow through: saving a sleeve logs a new version on the composite
  { const WS = A.WS; WS.models.length = 0;
    const eq = { id: 'eqmodel', name: 'Equity', benchmark: 'SPY', rebalance: 'Q', holdings: [{ t: 'SPY', w: 60 }, { t: 'QQQ', w: 40 }] };
    const fi = { id: 'fimodel', name: 'Fixed income', benchmark: 'AGG', rebalance: 'Q', holdings: [{ t: 'AGG', w: 100 }] };
    const c = { id: 'cmp8020', name: '80/20', rebalance: 'Q', holdings: [], comp: [{ ref: 'eqmodel', w: 80 }, { ref: 'fimodel', w: 20 }] };
    WS.models.push(eq, fi, c); A.syncComposites();
    ok(c.log && c.log.length === 1, 'composite logged its creation'); c.log[0].at = '2024-01-02T15:00:00.000Z';   // made on an earlier day
    const before = clone({ ...eq, log: undefined }); eq.holdings = [{ t: 'SPY', w: 50 }, { t: 'QQQ', w: 30 }, { t: 'IWM', w: 20 }];
    A.logModelChange(eq, before, 'add small caps'); A.saveWS(false);
    const VC = A.versionsOf(c), VE = A.versionsOf(eq);
    ok(VE.length === 2 && VE[1].notes[0] === 'add small caps', 'sleeve: 2 versions');
    ok(VC.length === 2, 'composite: 2 versions after the sleeve change — got ' + VC.length);
    const w = Object.fromEntries(VC[1].holdings.map(x => [x.t, x.w])), w0 = Object.fromEntries(VC[0].holdings.map(x => [x.t, x.w]));
    ok(near(w.IWM, 16, 1e-6) && near(w.SPY, 40, 1e-6) && near(w.AGG, 20, 1e-6), 'composite V2 = 80% new equity + 20% fixed income');
    ok(near(w0.SPY, 48, 1e-6) && near(w0.QQQ, 32, 1e-6) && !w0.IWM, 'composite V1 = 80% old equity + 20% fixed income'); }
})();
