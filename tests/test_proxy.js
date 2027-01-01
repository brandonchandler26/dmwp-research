// Proxies: "Use proxy" must last on composites (rebuilt from their sleeves on every save) and on models with dated allocations
const fs = require('fs'), vm = require('vm');
const src = f => fs.readFileSync(__dirname + '/../src/' + f, 'utf8');
const store = {}; const ctx = { console, setTimeout, clearTimeout, Date, Math, Intl, URL, location: { href: 'http://x/', hash: '' }, fetch: () => Promise.reject('no'),
  localStorage: { getItem: k => k in store ? store[k] : null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } }, document: undefined, btoa: s => Buffer.from(s, 'binary').toString('base64'), atob: s => Buffer.from(s, 'base64').toString('binary') };
vm.createContext(ctx);
vm.runInContext(src('core.js') + ';\n' + src('extras.js') + ';this.API={WS,saveWS,setProxy,proxiesOf,withProxies,onBasis,runModel,initData,syncComposites};', ctx);
const A = ctx.API, WS = A.WS; let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } else console.log('ok  ', m); };
const mod = (id, h, x) => ({ id, name: id, benchmark: 'SPY', rebalance: 'Q', holdings: h, ...x }), px = (m, t) => (m.holdings.find(h => h.t === t) || {}).proxy;
(async () => {
  await A.initData();
  const h = () => [{ t: 'SPY', w: 50 }, { t: 'WINN', w: 50 }];
  const eq = mod('eqaaaaa', h()), other = mod('eqbbbbb', h()), c1 = mod('compaaa', [], { comp: [{ ref: 'eqaaaaa', w: 90 }, { ref: 'CASH', w: 10 }] }), c2 = mod('compbbb', [], { comp: [{ ref: 'compaaa', w: 100 }] });
  WS.models = [eq, other, c1, c2]; A.saveWS(false);
  const before = (await A.runModel(c1, 'max')).al.dates[0];
  const saved = A.setProxy(c1, 'WINN', 'QQQ'); A.saveWS(false); A.saveWS(false);
  ok(saved.length === 1 && saved[0] === eq && px(eq, 'WINN') === 'QQQ', 'composite: the proxy is saved in the sleeve');
  ok(px(c1, 'WINN') === 'QQQ' && px(c2, 'WINN') === 'QQQ', 'it survives the rebuild, in composites of composites too');
  ok(px(other, 'WINN') === undefined, 'a model outside the composite is untouched');
  const r = await A.runModel(c1, 'max'); ok(r.al.dates[0] < before && r.al.spliced.length === 1, `composite history extends: ${before} -> ${r.al.dates[0]}`);
  A.setProxy(c2, 'WINN', ''); A.saveWS(false); ok(!px(eq, 'WINN') && !px(c1, 'WINN'), 'removing works the same way');

  const v = mod('veraaaa', h(), { versions: [{ from: '1900-01-01', holdings: [{ t: 'WINN', w: 60, proxy: 'QQQ' }, { t: 'FESM', w: 40, proxy: 'IWM' }] }, { from: '2026-12-22', holdings: h() }] });
  ok(JSON.stringify(A.proxiesOf([v])) === '{"WINN":"QQQ","FESM":"IWM"}', 'proxies saved with an earlier allocation are used, for funds since sold too');
  ok(A.onBasis(v, 'today').holdings.find(x => x.t === 'WINN').proxy === 'QQQ' && !px(v, 'WINN'), "today's-weights basis keeps them without writing to the saved model");
  v.holdings[1].proxy = 'SPY'; ok(A.proxiesOf([v]).WINN === 'SPY', "today's proxy wins over an earlier one");
  A.setProxy(v, 'WINN', 'IWF'); ok(v.versions.every(x => x.holdings.find(y => y.t === 'WINN').proxy === 'IWF') && px(v, 'WINN') === 'IWF', 'a new proxy is written to every allocation holding the fund');
  const tk = mod('compccc', [], { comp: [{ ref: 'WINN', w: 100 }] }); WS.models = [tk]; A.setProxy(tk, 'WINN', 'QQQ'); A.saveWS(false); ok(px(tk, 'WINN') === 'QQQ', 'a fund held directly in a composite');
  console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
})();
