// node tests/test_navpin.js — the header and bottom bar are never moved by scrolling; no code bypasses SCROLL
const fs = require('fs'), path = require('path'), assert = require('assert');
const dir = path.join(__dirname, '../src'), read = f => fs.readFileSync(path.join(dir, f), 'utf8');
const { calc } = new Function(read('navpin.js') + ';return NAVPIN;')();
const vv = (o = {}) => ({ scale: 1, offsetTop: 0, offsetLeft: 0, height: 678, width: 466, ...o });
assert.strictEqual(calc({ vv: vv(), layH: 678 }), null, 'normal: untouched');
assert.strictEqual(calc({ vv: vv({ offsetTop: 205 }), layH: 678 }), null, 'iOS reports the scroll distance as an offset: untouched');
assert.strictEqual(calc({ vv: vv({ height: 340, offsetTop: 100 }), layH: 678 }), null, 'keyboard up: untouched');
const r = calc({ vv: vv({ scale: 2, height: 339, width: 233, offsetTop: 100, offsetLeft: 50 }), layH: 678 });
assert(r.k === 0.5 && r.w === 466 && r.x === 50 && r.y === -239, 'zoomed: same size, bottom of the visible area');
assert(!/header\.top/.test(read('navpin.js')), 'nothing moves the header');
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.js') && f !== 'navpin.js'))
  read(f).split('\n').forEach((l, i) => assert(!/window\.scroll(Y|To|By)|pageYOffset|(^|[^.\w])scrollTo\(|documentElement\.scroll|(window\.|[^.\w])addEventListener\('scroll'/.test(l), `${f}:${i + 1} must use SCROLL`));
console.log('navpin: all passed');
