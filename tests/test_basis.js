// Which weights a back-test runs on: today's weights vs past allocations. node tests/test_basis.js
// Dec 23, 2026: a model that had just been changed to the same funds as a new one read 4.54 points behind it, because one
// ran on its recorded history and the other had none.
const fs = require('fs'), vm = require('vm'), st = {};
const ctx = { console, setTimeout, clearTimeout, Date, Math, Intl, document: {}, location: { hash: '' }, navigator: {}, fetch: () => Promise.reject('no'), localStorage: { getItem: k => k in st ? st[k] : null, setItem: (k, v) => { st[k] = String(v); }, removeItem: k => { delete st[k]; } } };
vm.createContext(ctx);
const src = f => fs.readFileSync(__dirname + '/../src/' + f, 'utf8');
vm.runInContext(src('core.js') + ';' + src('cmpreport.js') + ';this.X={WS,D,runModel,runModels,datedChanges,basisText,cmpHoldings,CMPBASIS,basisDisc,hasPast}', ctx);
const { WS, D, runModel, runModels, datedChanges, basisText, cmpHoldings, CMPBASIS, basisDisc, hasPast } = ctx.X;
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1; } else console.log('PASS', m); }, near = (a, b, e = 1e-12) => Math.abs(a - b) < e;
// four made-up funds on weekdays, with different paths
const days = []; for (let t = Date.parse('2024-01-01'); t <= Date.parse('2026-12-23'); t += 864e5) { const d = new Date(t); if (d.getUTCDay() % 6) days.push(d.toISOString().slice(0, 10)); }
const mk = (t, mu, a, f) => { let v = 100; const ac = days.map((_, i) => v *= 1 + mu + a * Math.sin(i * f)); D.cache[t] = { t, d: days, c: ac, ac, o: ac, h: ac, l: ac, v: ac.map(() => 0), _prep: true }; };
mk('OLDF', 0.0002, 0.012, 1.3); mk('NEWF', 0.0009, 0.007, 0.7); mk('CORE', 0.0005, 0.009, 1.1); mk('BNCH', 0.0004, 0.008, 0.9); D.cache['^IRX'] = null;
const H = (...h) => h.map(([t, w]) => ({ t, w })), base = { benchmark: 'BNCH', rebalance: 'A', fee: 1, feeFreq: 'QA' };
const now = H(['NEWF', 40], ['CORE', 60]), old = H(['OLDF', 40], ['CORE', 60]);
const ctl = { ...base, id: 'c', name: 'Current', holdings: now, versions: [{ from: '1900-01-01', holdings: old }, { from: '2026-12-22', holdings: now }] };
const cmp = { ...base, id: 'n', name: 'New', holdings: now };
(async () => {
  const T = await runModels([ctl, cmp], 'ytd', 'BNCH', { basis: 'today' }), P = await runModels([ctl, cmp], 'ytd', 'BNCH', { basis: 'dated' });
  const [a, b] = T.runs, [c, d] = P.runs;
  ok(near(a.sp.R, b.sp.R) && near(a.sp.vol, b.sp.vol) && near(a.sp.mdd, b.sp.mdd) && near(a.sp.sharpe, b.sp.sharpe), "today's weights: identical holdings give identical return, volatility, drawdown and Sharpe");
  ok(!a.bt.T.includes('OLDF') && c.bt.T.includes('OLDF'), "today's weights never touch a fund the model no longer holds; past allocations do");
  ok(d.sp.R - c.sp.R > 0.02, `past allocations: the same two models are ${((d.sp.R - c.sp.R) * 100).toFixed(1)} points apart`);
  ok(a.m === ctl && ctl.versions.length === 2, 'the saved model and its history are left untouched');
  const s1 = await runModel(ctl, 'ytd', undefined, { basis: 'today' }), s2 = await runModel(ctl, 'ytd');
  ok(near(s1.sp.R, a.sp.R) && near(s2.sp.R, c.sp.R), 'the single-model report agrees with the comparison on either basis; the engine default stays past allocations');
  // a sleeve model held by another model follows the same choice
  WS.models = [ctl, cmp];
  const hold = (id, ref) => ({ ...base, id, name: id, holdings: H([ref, 100]) });
  const S = await runModels([hold('x', '@Current'), hold('y', '@New')], 'ytd', 'BNCH', { basis: 'today' }), SP = await runModels([hold('x', '@Current'), hold('y', '@New')], 'ytd', 'BNCH', { basis: 'dated' });
  ok(near(S.runs[0].sp.R, S.runs[1].sp.R) && !near(SP.runs[0].sp.R, SP.runs[1].sp.R, 0.01), 'a changed model used as a sleeve follows the same choice');
  // the disclosure
  const ch = datedChanges(ctl, '2025-12-31');
  ok(ch.dates.join() === '2026-12-22' && ch.sold[0].t === 'OLDF' && ch.added[0].t === 'NEWF', 'change date, removed and added funds are found');
  ok(datedChanges(ctl, '2026-12-22') === null && datedChanges(cmp, '2025-12-31') === null, 'no note when the change is outside the period or the model never changed');
  const tx = basisText('today', [{ name: 'Current', ch, R: 0.1518, alt: 0.1072 }, { name: 'New', ch: null, R: 0.1526 }]), pt = basisText('dated', [{ name: 'Current', ch, R: 0.1072, alt: 0.1518 }, { name: 'New', ch: null, R: 0.1526 }]);
  ok(/past allocations, it returned \+10\.72% instead of \+15\.18%/.test(tx) && /hindsight/.test(tx), "today's weights says what the recorded history returned, and warns about hindsight");
  ok(/At today's weights for the whole period, it returned \+15\.18% instead of \+10\.72%/.test(pt) && /not a like-for-like/.test(pt) && /held OLDF 40\.0%/.test(pt), 'past allocations says which funds the returns came from and that the comparison is not like for like');
  ok(!/like-for-like/.test(basisText('dated', [{ name: 'Current', ch, R: 0.1, alt: 0.2 }])), 'a single-model report has no comparison warning');
  ok(CMPBASIS.get() === 'today', "comparisons start on today's weights"); CMPBASIS.set('dated'); ok(CMPBASIS.get() === 'dated', 'and remember the other choice');
  ok(hasPast([ctl]) && !hasPast([cmp]), 'the switch shows only when a selected model has past allocations');
  ok(/allocation recorded for each date/.test(basisDisc('the funds held at the model weights shown, rebalanced', true)), 'standard disclosure wording follows the choice');
  // look-through weights keep the cash
  const L = cmpHoldings([H(['AAPL', 3.81]), H(['AAPL', 3.83])], 0, true).rows[0];
  ok(near(L.w[0], 3.81, 1e-9) && near(L.w[1], 3.83, 1e-9), 'look-through weights are shares of the whole model, not rescaled to 100%');
  // stress tests in both reports use the weights their note names
  ok(!/targets: scheduleOf\(r\.m\)/.test(src('cmpreport.js')) && /cfg\.on\.stress \? await stressTable\(\[\{ targets: tgOf\(m\.holdings\)/.test(src('views.js')), 'report stress tests run at current target weights, as their note says');
})();
