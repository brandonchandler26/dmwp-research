/* Zweig gauge: the page and the robot must agree (node tests/test_zweig.js) */
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const R = f => path.join(__dirname, f);
eval(fs.readFileSync(R('../src/zweig.js'), 'utf8') + ';global.zbCalc=zbCalc;');
const H = JSON.parse(fs.readFileSync(R('fixtures/nyse_ad.json')));
let bad = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) bad++; };
const up = { ...H, '2026-12-29': [2350, 200, 90] };
const cases = { 'today': [H, {}], 'published Monday': [H, { '2026-12-28': [1221, 1449] }], 'surge, estimate': [up, {}],
  'surge, crossing day only': [up, { '2026-12-29': [2350, 200] }], 'surge, both ends': [up, { '2026-12-29': [2350, 200], '2026-12-15': [560, 2010] }] };
const py = `import sys,json;sys.path.insert(0,${JSON.stringify(R('../scripts'))});import nyse_breadth as n;print(json.dumps([n.zweig(h,p) for h,p in json.load(sys.stdin)]))`;
const P = JSON.parse(execFileSync(process.platform === 'win32' ? 'python' : 'python3', ['-c', py], { input: JSON.stringify(Object.values(cases)) }));
Object.entries(cases).forEach(([k, [h, p]], i) => {
  const a = zbCalc(h, p), b = P[i], same = (x, y) => Math.abs(x - y) < 2e-4;
  ok(same(a.z, b.z) && a.recent === b.recent && a.asOf === b.asOf, k + ': reading and confirmed thrust match the robot');
  ok(a.events.length === b.events.length && a.events.every((e, j) => e.d === b.events[j].d && e.st === b.events[j].st && e.low === b.events[j].low), k + ': same events');
  ok(!a.armed === !b.armed && (!a.armed || (a.armed.low === b.armed.low && a.armed.left === b.armed.left && Math.abs(a.armed.need1 - b.armed.need1) <= 2)), k + ': same window');
});
ok(zbCalc(up, {}).openPossible.d === '2026-12-29', 'an estimated crossing asks for published counts');
ok(zbCalc(up, { '2026-12-29': [2350, 200], '2026-12-15': [560, 2010] }).openPossible === null, 'and stops asking once confirmed');
console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
