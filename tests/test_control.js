// Compare models: one control (current model), always first, for every view. node tests/test_control.js
const fs = require('fs'), vm = require('vm'), store = {};
const ctx = { console, Math, Date, Intl, JSON, location: { hash: '' }, navigator: {}, document: {}, fetch: () => Promise.reject('no'), localStorage: { getItem: k => k in store ? store[k] : null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } } };
vm.createContext(ctx);
const src = f => fs.readFileSync(__dirname + '/../src/' + f, 'utf8');
vm.runInContext(src('core.js') + ';' + src('cmpreport.js') + ';this.X={CMPSEL,cmpHoldings,cmpNames,CMPR_TRADE,LS,setM:m=>{WS.models=m}}', ctx);
const { CMPSEL, cmpHoldings, cmpNames, CMPR_TRADE, LS, setM } = ctx.X;
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1; } else console.log('PASS', m); }, eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + ' ' + JSON.stringify(a));
const M = (id, ...h) => ({ id, name: id.toUpperCase(), holdings: h.map(([t, w]) => ({ t, w })) });
const nw = M('new', ['BBB', 50], ['CCC', 50]), old = M('old', ['AAA', 40], ['BBB', 60]), c = M('c', ['AAA', 100]);
setM([nw, old, c, M('empty')]);                                  // creation order puts the new model first on purpose
LS.set('dmwp:cmplive', { base: 'new' }); LS.set('dmwp:cmpreport', { base: 'new' });   // what the old version left behind
CMPSEL.set(['old', 'new']); eq(CMPSEL.models().map(m => m.id), ['old', 'new'], 'the chosen control is first, whatever order models were created in or a past base model');
CMPSEL.set(['new']); CMPSEL.control('old'); CMPSEL.toggle('new'); eq(CMPSEL.ids(), ['old', 'new'], 'pick control, then compare');
CMPSEL.toggle('c'); eq(CMPSEL.ids(), ['old', 'new', 'c'], 'compared models keep tap order');
CMPSEL.toggle('new'); CMPSEL.toggle('new'); eq(CMPSEL.ids(), ['old', 'c', 'new'], 'untap and re-tap never moves the control');
CMPSEL.toggle('old'); eq(CMPSEL.ids(), ['old', 'c', 'new'], 'the control cannot be tapped away');
CMPSEL.control('new'); eq(CMPSEL.ids(), ['new', 'c', 'old'], 'a compared model made the control trades places with it');
CMPSEL.set(['old', 'new']); CMPSEL.control('c'); eq(CMPSEL.ids(), ['c', 'new'], 'an unselected model made the control replaces the old one');
CMPSEL.set(['old', 'new']); CMPSEL.swap(); eq(CMPSEL.ids(), ['new', 'old'], 'swap'); CMPSEL.swap();
LS.set('dmwp:cmpSel', ['gone', 'empty', 'old', 'old', 'new']); eq(CMPSEL.ids(), ['old', 'new'], 'deleted, empty and repeated models are dropped');
LS.set('dmwp:cmpSel', []); eq(CMPSEL.ids(), ['new', 'old', 'c'], 'nothing selected falls back to the first models');
const H = cmpHoldings([old.holdings, nw.holdings], 0), st = t => CMPR_TRADE[H.rows.find(r => r.t === t).st[1]];
eq([st('AAA'), st('BBB'), st('CCC')], ['Sell all', 'Sell some', 'Buy (new)'], 'old → new: sells what the control held, buys what the new model adds');
const S = cmpHoldings([nw.holdings, old.holdings], 0), sv = t => CMPR_TRADE[S.rows.find(r => r.t === t).st[1]];
eq([sv('AAA'), sv('BBB'), sv('CCC')], ['Buy (new)', 'Buy more', 'Sell all'], 'swapping the control flips every trade');
ok(cmpNames([old, nw, c]) === 'OLD → NEW, C', 'names read control → compared');
ok(!/cfg\.base\s*=|clBase/.test(src('cmpreport.js')), 'no view keeps its own base model');
