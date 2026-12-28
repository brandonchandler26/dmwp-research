// node tests/test_chart.js — price scale covers every high and low; volume readings are not rounded together
const fs = require('fs'), path = require('path'), assert = require('assert');
const src = f => fs.readFileSync(path.join(__dirname, '../src', f), 'utf8');
const cut = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); assert(i >= 0 && j > i, a); return s.slice(i, j); };
const range = new Function(cut(src('chart.js'), 'function priceRange', 'class Chart') + ';return priceRange;')();
// NQ, Dec 27, 2026, 5:10–5:35 pm CT (FMP 5-minute bars): the screenshot that showed highs cut off
const h = [28187.5, 28161, 28163.5, 28179.5, 28169.5, 28119.25], l = [28143.25, 28118, 28143.5, 28141.25, 28076.25, 28067.5], c = [28146.75, 28155.75, 28160.75, 28169, 28076.25, 28119.25];
const avg = [{ y: [28315, null] }];
for (const type of ['ohlc', 'candle']) assert.deepStrictEqual(range([{ type, h, l, c, y: c }], avg, [], true), [28067.5, 28187.5], type);
assert.deepStrictEqual(range([{ type: 'line', h, l, y: c }], [], [], true), [28076.25, 28169], 'a line needs closes only');
assert.strictEqual(range([{ type: 'ohlc', h, l, y: c }], avg, [], false)[1], 28315, 'other ranges still make room for averages');
const vol = new Function('isNum', 'return ({' + cut(src('core.js'), 'vol(v) {', '\n  big(v)') + '}).vol;')(v => typeof v === 'number');
assert.deepStrictEqual([1352, 1011, 2149, 1504, 304, 83113, 204239.28, 51630000, 1.2e9, null].map(vol), ['1,352', '1,011', '2,149', '1,504', '304', '83,113', '204,239', '51.63M', '1.20B', '—']);
console.log('chart: all passed');
