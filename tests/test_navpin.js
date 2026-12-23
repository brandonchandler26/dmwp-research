// node tests/test_navpin.js — where the bottom bar and header go when iOS misplaces them
const fs = require('fs'), path = require('path'), assert = require('assert');
const calc = new Function(fs.readFileSync(path.join(__dirname, '../src/navpin.js'), 'utf8') + ';return NAVPIN;')().calc;
const vv = (o = {}) => ({ scale: 1, offsetTop: 0, offsetLeft: 0, height: 678, width: 466, ...o });
let r = calc({ vv: vv(), top: 0, bottom: 678, layH: 678, typing: false });
assert(r.nav === null && r.hdr === null, 'normal: untouched');
r = calc({ vv: vv({ offsetTop: 211 }), top: 0, bottom: 678, layH: 678, typing: false });
assert(r.nav.y === 211 && r.hdr === 211, 'stuck after keyboard: both follow');
r = calc({ vv: vv(), top: 0, bottom: 467, layH: 467, typing: false });
assert(r.nav.y === 211 && r.hdr === null, 'layout too short: bar moves down, header stays');
r = calc({ vv: vv({ height: 340, offsetTop: 100 }), top: 0, bottom: 678, layH: 678, typing: true });
assert(r.kb && r.nav === null && r.hdr === null, 'keyboard up: left alone');
r = calc({ vv: vv({ scale: 2, height: 339, width: 233, offsetTop: 100, offsetLeft: 50 }), top: 0, bottom: 678, layH: 678, typing: false });
assert(r.nav.k === 0.5 && r.nav.w === 466 && r.nav.x === 50 && r.nav.y === -239, 'zoomed: same size, bottom of the visible area');
console.log('navpin: 5 passed');
