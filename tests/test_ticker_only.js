// Watchlists and the overnight movers list: only the underlined ticker opens a page, never the whole row. Tiles stay fully tappable.
const fs = require('fs'), path = require('path'), src = f => fs.readFileSync(path.join(__dirname, '../src', f), 'utf8'), bad = [];
const w = src('watch.js'), v = src('views.js'), mv = v.split('\n').find(l => l.includes('<th>Extended</th>')) || '';
if (/\b(openT|nav)\([^)]*(dataset\.t|\bt\b)/.test(w)) bad.push('watch.js: a row opens a ticker');
if (!w.includes('<td class="stick">${tkLink(t)}')) bad.push('watch.js: ticker link missing');
if (!mv.includes('tkLink(x.t)') || /onclick/.test(mv)) bad.push('views.js: movers row');
if (!v.includes("$$('#tiles .tile').forEach(el => el.onclick = () => openT(el.dataset.t))")) bad.push('views.js: Markets tiles should open from anywhere');
if (bad.length) { console.error(bad); process.exit(1); }
console.log('ticker-only rows: ok');
