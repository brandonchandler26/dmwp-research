// Composite builder: Create never writes over a saved composite; the form starts clean; editing a set is explicit and by id
const fs = require('fs'), vm = require('vm');
const src = f => fs.readFileSync(__dirname + '/../src/' + f, 'utf8');
const store = {}; const ctx = { console, setTimeout, clearTimeout, Date, Math, Intl, URL, location: { href: 'http://x/', hash: '' }, fetch: async () => ({ ok: false, status: 404 }),
  localStorage: { getItem: k => k in store ? store[k] : null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } }, document: undefined, btoa: s => Buffer.from(s, 'binary').toString('base64'), atob: s => Buffer.from(s, 'base64').toString('binary') };
vm.createContext(ctx);
vm.runInContext(src('core.js') + ';\n' + src('extras.js') + ';\n' + src('composite.js') + ';this.API={WS,CB,CB_BLANK,cbReset,freeModelName,compositePlan,applyCompositePlan,compositeSetForm,syncComposites};', ctx);
const A = ctx.API, WS = A.WS; let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } else console.log('ok  ', m); };
const mod = (id, name, h, x) => ({ id, name, benchmark: 'SPY', rebalance: 'A', fee: 1, feeFreq: 'QA', holdings: Object.entries(h).map(([t, w]) => ({ t, w })), ...x });
WS.models = [mod('eqaaaaa', 'Equity A', { SPY: 60, QQQ: 40 }), mod('fiaaaaa', 'Bonds A', { AGG: 100 }, { benchmark: 'AGG' }), mod('eqbbbbb', 'Equity B', { IWM: 100 }), mod('fibbbbb', 'Bonds B', { BND: 100 }, { benchmark: 'AGG' })];
const o = x => ({ ...A.CB_BLANK(), tpl: 'NQ {E}/{F}', ...x }), by = n => WS.models.find(m => m.name === n), w = (m, t) => (m.holdings.find(h => h.t === t) || { w: 0 }).w;
const go = (f, ids) => A.applyCompositePlan(A.compositePlan(f, WS.models, ids), f);

const f1 = o({ eq: 'eqaaaaa', fi: 'fiaaaaa', mixes: [80, 60] }), r1 = go(f1);
ok(r1.made.length === 2 && w(by('NQ 80/20'), 'SPY') === 48 && w(by('NQ 80/20'), 'AGG') === 19.5 && w(by('NQ 80/20'), 'CASH') === 0.5, 'first set: 80 / 19.5 / 0.5, looked through');
ok(/^Created in the Composite builder: 80% Equity A \+ 19\.5% Bonds A \+ 0\.5% cash$/.test(by('NQ 80/20').log[0].note), 'creation is written to the change log');
const keep = JSON.stringify([by('NQ 80/20'), by('NQ 60/40')]);
const r2 = go(o({ eq: 'eqbbbbb', fi: 'fibbbbb', mixes: [80, 60] }));
ok(r2.made.length === 2 && r2.upd.length === 0 && WS.models.length === 8, 'second set with the SAME name pattern makes two more models');
ok(JSON.stringify([by('NQ 80/20'), by('NQ 60/40')]) === keep, 'the first set is untouched, byte for byte');
ok(w(by('NQ 80/20 (2)'), 'IWM') === 80 && w(by('NQ 80/20 (2)'), 'BND') === 19.5, 'the second set holds its own sleeves');
go(o({ eq: 'eqbbbbb', fi: 'fiaaaaa', mixes: [80] })); ok(!!by('NQ 80/20 (3)'), 'third one becomes (3)');
const r4 = go(o({ eq: 'eqaaaaa', fi: 'fiaaaaa', mixes: [80], tpl: 'equity b' })); ok(r4.made[0].name === 'equity b (2)' && w(by('Equity B'), 'IWM') === 100, 'a regular model\'s name is not taken over (case ignored)');
const r5 = go(o({ eq: 'eqaaaaa', fi: 'fiaaaaa', mixes: [70, 50], tpl: 'Same' })); ok(r5.made.map(m => m.name).join() === 'Same,Same (2)', 'pattern without {E}: mixes still get different names');
ok(new Set(WS.models.map(m => m.id)).size === WS.models.length && new Set(WS.models.map(m => m.name.toLowerCase())).size === WS.models.length, 'every id and name is unique');
ok(go(o({ eq: 'eqaaaaa', fi: 'fiaaaaa', mixes: [100], tpl: 'X {E}/{F}' })).made[0].comp.map(p => p.ref + p.w).join() === 'eqaaaaa99.5,CASH0.5', '100/0: cash comes out of equity');
ok(go(o({ eq: 'eqaaaaa', fi: 'fiaaaaa', mixes: [90], cash: 15 })).made.length === 0, 'cash above the fixed-income share is skipped');
ok(A.compositePlan(o({ eq: 'eqaaaaa', fi: '', mixes: [80] }), WS.models)[0].missing === true && go(o({ eq: 'eqaaaaa', fi: '', mixes: [80] })).made.length === 0, 'no fixed-income model chosen: nothing is saved');

// explicit edit, matched by id even after a rename
by('NQ 60/40').name = 'Renamed'; const set = A.compositeSetForm([by('NQ 80/20'), by('Renamed')]);
ok(set && set.form.eq === 'eqaaaaa' && set.form.fi === 'fiaaaaa' && set.form.cash === 0.5 && set.form.mixes.join() === '80,60', 'a saved set loads back into the form');
const n = WS.models.length, id80 = by('NQ 80/20').id, r6 = go({ ...set.form, eq: 'eqbbbbb', mixes: [80, 60, 40], tpl: 'NQ {E}/{F}' }, set.ids);
ok(r6.upd.length === 2 && r6.made.length === 1 && WS.models.length === n + 1 && by('NQ 80/20').id === id80 && w(by('NQ 80/20'), 'IWM') === 80 && w(by('Renamed'), 'IWM') === 60, 'edit changes those two models and adds the new mix');
ok(by('NQ 80/20').notes === 'Composite: 80% Equity B + 19.5% Bonds A + 0.5% cash.', 'the automatic note follows the edit');
ok(A.compositeSetForm([{ id: 'z', comp: [{ ref: 'eqaaaaa', w: 40 }, { ref: 'eqbbbbb', w: 30 }, { ref: 'fiaaaaa', w: 30 }] }]) === null, 'three-sleeve composites are left to their own page');

// clean slate
A.CB.draft = { eq: 'eqaaaaa' }; A.CB.edit = { ids: {} }; A.cbReset();
const b = A.CB_BLANK(); ok(A.CB.draft === null && A.CB.edit === null && b.eq === '' && b.fi === '' && b.mixes.length === 0, 'reset leaves nothing chosen');
ok(!Object.keys(store).some(k => /compb/.test(k)) && !/dmwp:compb/.test(src('composite.js')), 'the form is no longer remembered on the device');
console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
