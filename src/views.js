/* ===== DMWP Research — views ===== */
const main = () => $('#main');
const nav = (h) => { location.hash = h; };
const qspan = (t, f, extra = '') => `<span data-q="${esc(t)}" data-f="${f}" ${extra}>…</span>`;
const tkLink = t => `<a class="tk" href="#/chart/${encodeURIComponent(t)}">${esc(t)}</a>`;
const pending = t => !OD.have(t);
/* Loader card shown while a new ticker is fetched; re-runs `redo` when data lands */
function loadPanel(el, tickers, redo) {
  const route = location.hash;
  el.innerHTML = `<div class="notice" id="odMsg">Looking up ${esc(tickers.join(', '))}…</div>`;
  OD.ensure(tickers, txt => { const m = $('#odMsg'); if (m) m.textContent = txt; }).then(res => {
    if (location.hash !== route) return;
    const k = route + '|' + tickers.join(','); OD.tries = OD.tries || {};
    if (res.ok && (OD.tries[k] = (OD.tries[k] || 0) + 1) <= 2) return redo();
    if (res.ok) res = { ok: false, msg: `No data came back for ${tickers.join(', ')}. Check the symbol.` };
    const m = $('#odMsg'); if (!m) return;
    m.className = 'notice warn';
    m.innerHTML = res.msg === 'nogh' ? `${esc(tickers.join(', '))} isn't in your data set yet. To load new tickers automatically, connect GitHub once in <a href="#/settings">Settings</a> (token with Contents: read &amp; write).${WS.settings.finnhub ? '' : ' Add your Finnhub key there too for instant names and live prices.'}` : esc(res.msg);
  });
}

/* ---------- live quote updater ---------- */
const QW = {
  set: new Set(), timer: null,
  watch(ts) { ts.forEach(t => this.set.add(t)); this.tick(); if (!this.timer) this.timer = setInterval(() => this.tick(), 20000); },
  clear() { this.set.clear(); },
  async tick() {
    for (const t of [...this.set]) {
      const q = await Q.get(t); if (!q) continue;
      $$(`[data-q="${CSS.escape(t)}"]`).forEach(el => {
        const f = el.dataset.f;
        if (f === 'p') el.textContent = fmt.p(q.p);
        else if (f === 'chg') { el.textContent = (q.chg > 0 ? '+' : '') + fmt.p(q.chg); el.className = cls(q.chg); }
        else if (f === 'pct') { el.textContent = fmt.pct(q.pct); el.className = cls(q.pct); }
        else if (f === 'both') { el.innerHTML = `<span class="${cls(q.chg)}">${q.chg > 0 ? '+' : ''}${fmt.p(q.chg)} (${fmt.pct(q.pct)})</span>`; }
        else if (f === 'ext') { const e = q.ext; el.innerHTML = e ? `${e.kind === 'post' ? 'After hours' : 'Pre-market'} <b class="num">${fmt.p(e.p)}</b> <span class="${cls(e.chg)}">${e.chg > 0 ? '+' : ''}${fmt.p(e.chg)} (${fmt.pct(e.pct)})</span>` : ''; }
        else if (f === 'src') { const d = q.ts ? new Date(q.ts * 1000) : null; el.textContent = (/close/.test(q.src) ? 'At close' : q.src) + (d ? ' · ' + (/close|NAV/.test(q.src) ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })) : ''); }
        else if (f === 'vs50' || f === 'vs200') { const st = STATS[t]; const m = st && st[f === 'vs50' ? 'sma50' : 'sma200']; const v = m ? q.p / m - 1 : null; el.textContent = fmt.pct(v, 1); el.className = cls(v); }
      });
    }
  }
};

/* ---------- Markets ---------- */
const MKT_TILES = ['SPY', 'QQQ', 'IWM', 'DIA', 'VXUS', 'EEM', 'AGG', 'TLT', 'GLD', 'USO', '^VIX', '^TNX'];
const SECTORS = [['XLK', 'Technology'], ['XLC', 'Communication'], ['XLY', 'Cons. Disc.'], ['XLF', 'Financials'], ['XLV', 'Health Care'], ['XLI', 'Industrials'], ['XLP', 'Cons. Staples'], ['XLE', 'Energy'], ['XLB', 'Materials'], ['XLU', 'Utilities'], ['XLRE', 'Real Estate']];
const ASSETS = [['SPY', 'US Large Cap'], ['QQQ', 'Nasdaq 100'], ['RSP', 'S&P Equal Wt'], ['IWM', 'US Small Cap'], ['EFA', 'Intl Developed'], ['EEM', 'Emerging Mkts'], ['AGG', 'US Agg Bonds'], ['TLT', 'Long Treasury'], ['HYG', 'High Yield'], ['GLD', 'Gold'], ['USO', 'Oil'], ['UUP', 'US Dollar']];
async function vMarkets() {
  const per = LS.get('dmwp:secper', 'm1');
  main().innerHTML = `<div class="row between"><h1>Markets</h1><div class="small muted" id="fresh"></div></div>
  <div class="tiles" id="tiles">${MKT_TILES.map(t => `<div class="tile" data-t="${t}"><div class="row between"><b>${esc(t.replace('^', ''))}</b><span class="tiny muted">${esc((nameOf(t) || '').slice(0, 22))}</span></div><div class="p">${qspan(t, 'p')}</div><div class="small">${qspan(t, 'pct')}</div><div class="spk"></div></div>`).join('')}</div>
  <div class="grid g2" style="margin-top:14px">
    <div class="card"><div class="row between"><h2>Sector performance</h2><div class="seg" id="secSeg">${[['d1', '1D'], ['w1', '1W'], ['m1', '1M'], ['m3', '3M'], ['ytd', 'YTD'], ['y1', '1Y']].map(([k, l]) => `<button data-k="${k}" class="${k === per ? 'on' : ''}">${l}</button>`).join('')}</div></div><div id="secBars"></div></div>
    <div class="card"><h2>Treasury yield curve</h2><div id="yc"></div></div>
  </div>
  <div class="card"><h2>Asset class scoreboard</h2><div class="tbl-wrap"><table class="t" id="acTbl"></table></div></div>`;
  $$('#tiles .tile').forEach(el => el.onclick = () => nav('#/chart/' + encodeURIComponent(el.dataset.t)));
  for (const el of $$('#tiles .tile')) { const st = await tickerStats(el.dataset.t); if (st) $('.spk', el).innerHTML = sparkSVG(st.spark, 130, 28); }
  QW.watch(MKT_TILES);
  const drawSec = async k => {
    LS.set('dmwp:secper', k);
    const rows = []; for (const [t, n] of SECTORS) { const st = await tickerStats(t); rows.push([t, n, st ? st[k] : null]); }
    rows.sort((a, b) => (b[2] ?? -9) - (a[2] ?? -9));
    const m = Math.max(...rows.map(r => Math.abs(r[2] || 0)), 0.001);
    $('#secBars').innerHTML = rows.map(([t, n, v]) => `<div class="bar-row"><span><a class="tk" href="#/chart/${t}">${t}</a> <span class="muted tiny">${n}</span></span><div class="bar-track"><div class="mid"></div><div class="bar-fill" style="${v >= 0 ? 'left:50%' : `right:50%`};width:${Math.abs(v || 0) / m * 50}%;background:${v >= 0 ? 'var(--up)' : 'var(--down)'}"></div></div><span class="num ${cls(v)}" style="text-align:right">${fmt.pct(v, 1)}</span></div>`).join('');
    $$('#secSeg button').forEach(b => b.classList.toggle('on', b.dataset.k === k));
  };
  $$('#secSeg button').forEach(b => b.onclick = () => drawSec(b.dataset.k));
  drawSec(per);
  // scoreboard
  const cols = [['w1', '1W'], ['m1', '1M'], ['m3', '3M'], ['ytd', 'YTD'], ['y1', '1Y'], ['y3', '3Y ann.'], ['y5', '5Y ann.']];
  let html = `<tr><th class="l">Asset</th>${cols.map(c => `<th>${c[1]}</th>`).join('')}<th class="hide-sm">vs 200D</th></tr>`;
  for (const [t, n] of ASSETS) {
    const st = await tickerStats(t); if (!st) continue;
    html += `<tr class="click" onclick="nav('#/chart/${t}')"><td>${tkLink(t)} <span class="muted small">${n}</span></td>${cols.map(([k]) => `<td><span class="heat" style="${heat(st[k], k === 'w1' ? .03 : k === 'm1' ? .06 : .2)}">${fmt.pct(st[k], 1)}</span></td>`).join('')}<td class="hide-sm ${cls(st.last / st.sma200 - 1)}">${fmt.pct(st.sma200 ? st.last / st.sma200 - 1 : null, 1)}</td></tr>`;
  }
  $('#acTbl').innerHTML = html;
  const y = await yields(); $('#yc').innerHTML = y ? yieldCurveSVG(y) : '<p class="muted small">Yield data loads after the first daily data run.</p>';
  const st = await tickerStats('SPY');
  $('#fresh').innerHTML = D.mode === 'demo' ? 'Demo data — synthetic prices' : `Daily data through ${esc(st ? st.lastDate : '—')} · quotes ${WS.settings.finnhub ? 'real-time (Finnhub)' : '15-min delayed'}`;
}
function yieldCurveSVG(y) {
  const n = y.d.length, idx = [[n - 1, 'Today', 'var(--c1)', ''], [Math.max(0, n - 22), '1M ago', 'var(--c2)', '4 3'], [Math.max(0, n - 253), '1Y ago', 'var(--muted)', '2 3']];
  const W = 520, H = 230, pl = 36, pr = 12, pt = 14, pb = 34;
  const vals = idx.flatMap(([i]) => y.tenors.map(t => y.s[t][i])).filter(isNum);
  const mn = Math.floor(Math.min(...vals) * 4) / 4 - .25, mx = Math.ceil(Math.max(...vals) * 4) / 4 + .25;
  const X = k => pl + k / (y.tenors.length - 1) * (W - pl - pr), Y = v => pt + (mx - v) / (mx - mn) * (H - pt - pb);
  let g = '';
  for (let v = Math.ceil(mn * 2) / 2; v <= mx; v += 0.5) g += `<line x1="${pl}" x2="${W - pr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--grid)"/><text x="${pl - 6}" y="${Y(v) + 4}" font-size="10" text-anchor="end" fill="var(--muted)">${v.toFixed(1)}</text>`;
  y.tenors.forEach((t, k) => g += `<text x="${X(k)}" y="${H - pb + 16}" font-size="10" text-anchor="middle" fill="var(--muted)">${t}</text>`);
  idx.reverse().forEach(([i, lab, c, dash]) => { const pts = y.tenors.map((t, k) => isNum(y.s[t][i]) ? `${X(k)},${Y(y.s[t][i])}` : null).filter(Boolean).join(' '); g += `<polyline points="${pts}" fill="none" stroke="${c}" stroke-width="${lab === 'Today' ? 2.2 : 1.5}" stroke-dasharray="${dash}"/>`; });
  const leg = idx.reverse().map(([i, lab, c]) => `<span class="chip" style="cursor:default"><span class="sw" style="background:${c}"></span>${lab} <span class="muted">${esc(y.d[i])}</span></span>`).join(' ');
  const t10 = y.s['10Y'] && y.s['10Y'][n - 1], t2 = y.s['2Y'] && y.s['2Y'][n - 1], t3m = y.s['3M'] && y.s['3M'][n - 1];
  return `<svg viewBox="0 0 ${W} ${H}" width="100%">${g}</svg><div class="row small">${leg}</div><div class="small muted" style="margin-top:6px">10Y–2Y spread <b class="num">${isNum(t10) && isNum(t2) ? ((t10 - t2) * 100).toFixed(0) + ' bp' : '—'}</b> · 10Y–3M <b class="num">${isNum(t10) && isNum(t3m) ? ((t10 - t3m) * 100).toFixed(0) + ' bp' : '—'}</b> · Source: ${D.mode === 'demo' ? 'demo' : 'FRED (end of day)'}</div>`;
}

/* ---------- Watchlists ---------- */
async function vWatch() {
  let cur = LS.get('dmwp:wl', WS.watchlists[0] && WS.watchlists[0].id);
  if (!WS.watchlists.find(w => w.id === cur)) cur = WS.watchlists[0] && WS.watchlists[0].id;
  const wl = WS.watchlists.find(w => w.id === cur);
  main().innerHTML = `<div class="row between"><h1>Watchlists</h1><div class="row"><button class="btn sm" id="wlNew">+ New list</button>${wl ? `<button class="btn sm" id="wlRen">Rename</button><button class="btn sm danger" id="wlDel">Delete</button>` : ''}</div></div>
  <div class="row" style="margin-bottom:10px">${WS.watchlists.map(w => `<span class="chip ${w.id === cur ? 'on' : ''}" data-id="${w.id}">${esc(w.name)} <span class="muted">${w.tickers.length}</span></span>`).join('')}</div>
  ${wl ? `<div class="card"><div class="row" style="margin-bottom:8px"><input class="in" id="wlAdd" placeholder="Add tickers: AAPL, VTI, FXAIX" style="flex:1;min-width:180px;text-transform:uppercase"><button class="btn pri" id="wlAddBtn">Add</button></div>
  <div class="tbl-wrap"><table class="t" id="wlT"></table></div><div class="tiny muted" style="margin-top:8px" id="wlNote"></div></div>` : '<p>No watchlists yet.</p>'}`;
  $$('.chip[data-id]').forEach(c => c.onclick = () => { LS.set('dmwp:wl', c.dataset.id); vWatch(); });
  $('#wlNew').onclick = async () => { const n = await ask('New watchlist name'); if (!n) return; const w = { id: uid(), name: n, tickers: [] }; WS.watchlists.push(w); saveWS(); LS.set('dmwp:wl', w.id); vWatch(); };
  if (!wl) return;
  $('#wlRen').onclick = async () => { const n = await ask('Rename watchlist', wl.name); if (n) { wl.name = n; saveWS(); vWatch(); } };
  $('#wlDel').onclick = async () => { if (await sure(`Delete "${wl.name}"?`)) { WS.watchlists = WS.watchlists.filter(w => w !== wl); saveWS(); vWatch(); } };
  const add = () => { const ts = $('#wlAdd').value.toUpperCase().split(/[\s,;]+/).filter(Boolean); ts.forEach(t => { if (!wl.tickers.includes(t)) wl.tickers.push(t); }); saveWS(); vWatch(); };
  $('#wlAddBtn').onclick = add; $('#wlAdd').onkeydown = e => { if (e.key === 'Enter') add(); };
  const sort = LS.get('dmwp:wlsort', { k: null, d: -1 });
  const rows = [];
  for (const t of wl.tickers) rows.push({ t, st: await tickerStats(t) });
  if (sort.k) rows.sort((a, b) => ((a.st && a.st[sort.k]) ?? -1e9) < ((b.st && b.st[sort.k]) ?? -1e9) ? -sort.d : sort.d);
  const H = [['t', 'Ticker', 'l'], ['last', 'Last'], [null, 'Chg', 'hide-sm'], ['d1', 'Chg %'], ['m1', '1M', 'hide-sm'], ['ytd', 'YTD'], ['y1', '1Y', 'hide-sm'], [null, 'vs 50D', 'hide-sm'], [null, 'vs 200D', 'hide-sm'], ['rsi', 'RSI', 'hide-sm'], [null, '3M', 'hide-sm'], [null, '']];
  $('#wlT').innerHTML = `<tr>${H.map(([k, l, c]) => `<th class="${c || ''} ${k && k !== 't' ? 'sort' : ''}" data-k="${k || ''}">${l}${sort.k === k && k ? (sort.d > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('')}</tr>` +
    rows.map(({ t, st }) => `<tr class="click" data-t="${esc(t)}"><td>${tkLink(t)}<span class="nm">${esc(nameOf(t) || (pending(t) ? 'loads after next data run' : ''))}</span></td>
    <td>${qspan(t, 'p')}</td><td class="hide-sm">${qspan(t, 'chg')}</td><td>${qspan(t, 'pct')}</td>
    <td class="hide-sm ${cls(st && st.m1)}">${fmt.pct(st && st.m1, 1)}</td><td class="${cls(st && st.ytd)}">${fmt.pct(st && st.ytd, 1)}</td><td class="hide-sm ${cls(st && st.y1)}">${fmt.pct(st && st.y1, 1)}</td>
    <td class="hide-sm">${qspan(t, 'vs50')}</td><td class="hide-sm">${qspan(t, 'vs200')}</td>
    <td class="hide-sm">${st && isNum(st.rsi) ? `<span class="${st.rsi >= 70 ? 'down' : st.rsi <= 30 ? 'up' : ''}">${st.rsi.toFixed(0)}</span>` : '—'}</td>
    <td class="hide-sm">${st ? sparkSVG(st.spark, 80, 22) : ''}</td><td><button class="btn sm" data-rm="${esc(t)}" title="Remove">✕</button></td></tr>`).join('');
  $$('#wlT th.sort').forEach(th => th.onclick = () => { const k = th.dataset.k; LS.set('dmwp:wlsort', { k, d: sort.k === k ? -sort.d : -1 }); vWatch(); });
  $$('#wlT tr.click').forEach(tr => tr.onclick = e => { if (e.target.dataset.rm || e.target.closest('a')) return; nav('#/chart/' + encodeURIComponent(tr.dataset.t)); });
  $$('[data-rm]').forEach(b => b.onclick = e => { e.stopPropagation(); wl.tickers = wl.tickers.filter(x => x !== b.dataset.rm); saveWS(); vWatch(); });
  $('#wlNote').textContent = (WS.settings.finnhub || D.mode === 'demo' ? 'Prices refresh every 20 seconds. ' : 'Prices are 15-min delayed — add a free Finnhub key in Settings for real-time. ') + 'Mutual funds show end-of-day NAV. RSI above 70 shows in red, below 30 in green.';
  QW.watch(wl.tickers);
  const miss = wl.tickers.filter(pending);
  if (miss.length) { $('#wlNote').insertAdjacentHTML('beforebegin', '<div id="wlLoad"></div>'); loadPanel($('#wlLoad'), miss, () => vWatch()); }
}

/* ---------- Chart ---------- */
const RANGES = [['1D', 'i1'], ['5D', 'i5'], ['10D', 'i10'], ['1M', 21], ['3M', 63], ['6M', 126], ['YTD', 'ytd'], ['1Y', 252], ['3Y', 756], ['5Y', 1260], ['10Y', 2520], ['Max', 'max']];
// key, label, default color (null = no line color)
const INDS = [['sma50', 'SMA 50', '#D4A017'], ['sma200', 'SMA 200', '#7A5AA6'], ['ema20', 'EMA 20', '#0E9F9F'], ['bb', 'Bollinger 20,2', '#5C8A2E'], ['vol', 'Volume', null], ['rsi', 'RSI 14', '#7A5AA6'], ['macd', 'MACD', '#00205B']];
const CH_DEF = { main: '#00205B', up: '#16A34A', down: '#DC2626', macdSig: '#E07B00', sma50: '#D4A017', sma200: '#7A5AA6', ema20: '#0E9F9F', bb: '#5C8A2E', rsi: '#7A5AA6', macd: '#00205B' };
const CMP_DEF = ['#E07B00', '#0E9F9F', '#C2185B', '#7A5AA6', '#2E7D32', '#5D4037'];
let CH = null;
/* small color swatch that opens the device's native color picker */
const swatch = (key, color, title) => `<label class="swatch" title="${esc(title || 'Change color')}" style="background:${esc(color)}"><input type="color" data-ck="${esc(key)}" value="${esc(color)}"></label>`;
async function vChart(t) {
  t = (t || LS.get('dmwp:lastT', 'SPY')).toUpperCase(); LS.set('dmwp:lastT', t);
  if (pending(t)) await OD.profile(t);
  const S = LS.get('dmwp:chart', {});
  S.range = S.range || '1Y'; S.type = S.type || 'candle'; S.ind = S.ind || { sma50: 1, sma200: 1, vol: 1, rsi: 1 };
  S.colors = Object.assign({}, CH_DEF, S.colors || {}); S.cmpColors = S.cmpColors || {};
  S.cmpList = S.cmpList || (S.cmp ? S.cmp.split(/[\s,;]+/).filter(Boolean) : []);
  const col = k => S.colors[k];
  const cmpCol = (ct, i) => S.cmpColors[ct] || CMP_DEF[i % CMP_DEF.length];
  const m = metaOf(t), tp = typeOf(t);
  main().innerHTML = `<div class="row between" style="align-items:flex-end"><div><h1 style="margin-bottom:2px">${esc(t.replace('^', ''))} <span class="small muted" style="font-family:var(--sans)">${esc(nameOf(t))}</span></h1>
    <div class="row"><span class="quote-big">${qspan(t, 'p')}</span><span style="font-size:16px">${qspan(t, 'both')}</span></div><div class="small">${qspan(t, 'ext')}</div><div class="tiny muted">${qspan(t, 'src')}</div></div>
    <div class="row noprint">${tp === 'ETF' || tp === 'MUTUALFUND' ? `<a class="btn sm" href="#/funds/${encodeURIComponent(t)}">Fund page</a>` : ''}<button class="btn sm" id="addWl">+ Watchlist</button></div></div>
  <div class="card chartcard" style="margin-top:10px">
    <div class="row between" style="margin-bottom:8px"><div class="seg" id="rng">${RANGES.map(([l]) => `<button class="${S.range === l ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="row"><div class="seg" id="typ">${[['candle', 'Candle'], ['ohlc', 'Bars'], ['line', 'Line'], ['area', 'Area']].map(([x, lb]) => `<button data-v="${x}" class="${S.type === x ? 'on' : ''}">${lb}</button>`).join('')}</div>
      <div class="seg" id="scl">${[['auto', 'Auto'], ['lin', 'Linear'], ['log', 'Log']].map(([k, l]) => `<button data-v="${k}" class="${(S.scale || 'auto') === k ? 'on' : ''}">${l}</button>`).join('')}</div></div></div>
    <div class="row" style="margin-bottom:8px" id="inds">
      <span class="chip on" style="cursor:default">${swatch('main', col('main'), 'Price line color')}${esc(t.replace('^', ''))}</span>
      <span class="chip on" style="cursor:default">${swatch('up', col('up'), 'Up-day color')}${swatch('down', col('down'), 'Down-day color')}Up / down</span>
      ${INDS.map(([k, l]) => `<span class="chip ${S.ind[k] ? 'on' : ''}" data-k="${k}">${CH_DEF[k] ? swatch(k, col(k), l + ' color') : ''}${k === 'macd' ? swatch('macdSig', col('macdSig'), 'MACD signal line color') : ''}<span class="lbl">${l}</span></span>`).join('')}</div>
    <div class="row" style="margin-bottom:8px" id="cmpRow">
      ${S.cmpList.map((ct, i) => `<span class="chip on" data-ct="${esc(ct)}">${swatch('cmp:' + ct, cmpCol(ct, i), ct + ' line color')}<b>${esc(ct)}</b><span class="x" data-rm="${esc(ct)}" title="Remove">✕</span></span>`).join('')}
      ${S.cmpList.length < 6 ? `<input class="in" id="cmpAdd" placeholder="+ Compare ticker" style="width:150px;text-transform:uppercase;padding:4px 8px;font-size:13px">` : ''}</div>
    <div id="chart"></div><div class="tiny muted" id="chNote" style="margin-top:6px"></div>
  </div>
  <div class="card"><h2>Key stats</h2><div class="kv" id="kv"></div></div>`;
  CH = new Chart($('#chart'));
  const redraw = async () => { S.cmp = S.cmpList.join(','); LS.set('dmwp:chart', S); await drawMain(t, S); };
  $$('#rng button').forEach(b => b.onclick = () => { S.range = b.textContent; $$('#rng button').forEach(x => x.classList.toggle('on', x === b)); redraw(); });
  $$('#typ button').forEach(b => b.onclick = () => { S.type = b.dataset.v; $$('#typ button').forEach(x => x.classList.toggle('on', x === b)); redraw(); });
  $$('#scl button').forEach(b => b.onclick = () => { S.scale = b.dataset.v; $$('#scl button').forEach(x => x.classList.toggle('on', x === b)); redraw(); });
  $$('#inds .chip[data-k]').forEach(c => c.onclick = e => { if (e.target.closest('.swatch')) return; S.ind[c.dataset.k] = !S.ind[c.dataset.k]; c.classList.toggle('on'); redraw(); });
  $$('.chartcard input[type=color]').forEach(inp => {
    inp.onclick = e => e.stopPropagation();
    inp.oninput = () => {
      const k = inp.dataset.ck, v = inp.value; inp.parentElement.style.background = v;
      if (k.startsWith('cmp:')) S.cmpColors[k.slice(4)] = v; else S.colors[k] = v;
      redraw();
    };
  });
  $$('#cmpRow [data-rm]').forEach(x => x.onclick = e => { e.stopPropagation(); S.cmpList = S.cmpList.filter(c => c !== x.dataset.rm); redraw().then(() => vChart(t)); });
  if ($('#cmpAdd')) $('#cmpAdd').onkeydown = e => { if (e.key !== 'Enter') return; const add = $('#cmpAdd').value.toUpperCase().split(/[\s,;]+/).filter(c => c && c !== t && !S.cmpList.includes(c)); S.cmpList = [...S.cmpList, ...add].slice(0, 6); redraw().then(() => vChart(t)); };
  if ($('#cmpAdd')) $('#cmpAdd').onchange = () => $('#cmpAdd').onkeydown({ key: 'Enter' });
  $('#addWl').onclick = async () => { const k = await choose(`Add ${t} to which watchlist?`, WS.watchlists.map(w => w.name)); const w = k === null ? null : WS.watchlists[+k]; if (w && !w.tickers.includes(t)) { w.tickers.push(t); saveWS(); toast(`Added to ${w.name}`); } };
  QW.watch([t]);
  await redraw();
  const st = await tickerStats(t);
  const kv = [];
  if (st) kv.push(['52-wk range', `${fmt.p(st.lo52)} – ${fmt.p(st.hi52)}`], ['From 52-wk high', fmt.pct(st.last / st.hi52 - 1, 1)], ['YTD', fmt.pct(st.ytd)], ['1Y', fmt.pct(st.y1)], ['3Y ann.', fmt.pct(st.y3)], ['5Y ann.', fmt.pct(st.y5)], ['10Y ann.', fmt.pct(st.y10)], ['vs SMA 50', fmt.pct(st.sma50 ? st.last / st.sma50 - 1 : null, 1)], ['vs SMA 200', fmt.pct(st.sma200 ? st.last / st.sma200 - 1 : null, 1)], ['RSI 14', fmt.x(st.rsi, 1)], ['Avg vol (3M)', fmt.big(st.avgVol)], ['History from', st.first]);
  if (m.erPct != null) kv.push(['Expense ratio', fmt.w(m.erPct)]);
  if (m.aum) kv.push(['Assets', '$' + fmt.big(m.aum)]);
  if (m.category) kv.push(['Category', esc(m.category)]);
  if (m.sector) kv.push(['Sector', esc(m.sector)]);
  if (m.mcap) kv.push(['Market cap', '$' + fmt.big(m.mcap)]);
  if (m.pe) kv.push(['P/E (ttm)', fmt.x(m.pe, 1)]);
  $('#kv').innerHTML = st ? kv.map(([k, v]) => `<div>${k}<b>${v}</b></div>`).join('') : `<p class="muted small">Stats appear once the history loads.</p>`;
}
/* Daily bars -> weekly or monthly bars (absolute end indexes kept so daily indicators can be sampled) */
function aggregateBars(x, o, h, l, c, v, i0, per) {
  const key = d => { if (per === 'M') return d.slice(0, 7); const dt = new Date(d + 'T12:00:00Z'); dt.setUTCDate(dt.getUTCDate() - ((dt.getUTCDay() + 6) % 7)); return dt.toISOString().slice(0, 10); };
  const R = { x: [], o: [], h: [], l: [], c: [], v: [], end: [] };
  let k = null;
  for (let i = i0; i < x.length; i++) {
    const kk = key(x[i]);
    if (kk !== k) { k = kk; R.x.push(per === 'M' ? x[i].slice(0, 7) + '-01' : x[i]); R.o.push(o[i]); R.h.push(h[i]); R.l.push(l[i]); R.c.push(c[i]); R.v.push(v[i] || 0); R.end.push(i); }
    else { const j = R.x.length - 1; R.h[j] = Math.max(R.h[j], h[i]); R.l[j] = Math.min(R.l[j], l[i]); R.c[j] = c[i]; R.v[j] += v[i] || 0; R.end[j] = i; }
  }
  return R;
}
async function drawMain(t, S) {
  const rk = RANGES.find(r => r[0] === S.range)[1];
  const cmp = (S.cmpList || []).filter(x => x && x !== t).slice(0, 6);
  const C = S.colors;
  let x, o, h, l, c, v, intra = false, days = 1, note = '', intraStart = 0;
  if (typeof rk === 'string' && rk[0] === 'i') {
    const s = await intraday(t);
    if (s && s.ts.length) {
      intra = true; days = +rk.slice(1);
      const dkey = ts => new Date(ts * 1000).toLocaleDateString('en-US', { timeZone: 'America/New_York' });
      // keep every stored bar so indicators warm up on earlier sessions; show only the last `days`
      const uniq = [...new Set(s.ts.map(dkey))]; const firstShown = uniq.slice(-days)[0];
      x = s.ts.slice(); o = s.o.slice(); h = s.h.slice(); l = s.l.slice(); c = s.c.slice(); v = s.v.slice();
      intraStart = x.findIndex(ts => dkey(ts) === firstShown);
      // close the day on the official price: the closing auction print isn't in the 5-minute bars
      const q = D.quotes[t] || await Q.get(t);
      if (q && q.ts > x[x.length - 1] + 60 && isNum(q.p)) { x.push(q.ts); o.push(c[c.length - 1]); h.push(Math.max(q.p, c[c.length - 1])); l.push(Math.min(q.p, c[c.length - 1])); c.push(q.p); v.push(0); }
      if (uniq.length < days) note = `Only ${uniq.length} sessions of intraday bars stored so far. `;
      note += `5-minute bars${D.mode === 'demo' ? ' (demo)' : ', refreshed every 15 min'}.`;
    } else note = 'No intraday bars yet (they load during market hours). Showing 1 month.';
  }
  let full;
  if (!intra) {
    const s = await prices(t);
    if (!s) { const box = $('#chart'); box.classList.remove('chartbox'); loadPanel(box, [t], () => vChart(t)); return; }
    full = s;
    x = s.d; o = s.o; h = s.h; l = s.l; c = s.c; v = s.v;
  }
  const n = x.length;
  const i0 = intra ? intraStart : (typeof rk === 'string' && rk[0] === 'i') ? Math.max(0, n - 21) : rk === 'max' ? 0 : rk === 'ytd' ? Math.max(0, x.findIndex(d => d >= `${new Date().getFullYear()}-01-01`) - 1) : Math.max(0, n - 1 - rk);
  const pct = cmp.length > 0;
  // candles: switch to weekly / monthly bars when daily ones would be thinner than ~3px (like Koyfin/Yahoo)
  const plotW = Math.max(200, ($('#chart').clientWidth || 600) - 64);
  let agg = null;
  if (!intra && !pct && S.type === 'candle') { const nd = n - i0; if (nd > plotW / 3) agg = nd / 5 > plotW / 3 ? 'M' : 'W'; }
  if (!intra && !pct && S.type === 'ohlc') { const nd = n - i0; if (nd > plotW / 1.2) agg = nd / 5 > plotW / 1.2 ? 'M' : 'W'; }
  let idx, X, O, Hh, Lw, Cc, V;
  if (agg) { const A = aggregateBars(x, o, h, l, c, v, i0, agg); idx = A.end; X = A.x; O = A.o; Hh = A.h; Lw = A.l; Cc = A.c; V = A.v; note += (agg === 'W' ? 'Weekly' : 'Monthly') + (S.type === 'ohlc' ? ' bars' : ' candles') + ' at this range (indicators use daily data). '; }
  else { idx = Array.from({ length: n - i0 }, (_, k) => i0 + k); const sl = a => a.slice(i0); X = sl(x); O = sl(o); Hh = sl(h); Lw = sl(l); Cc = sl(c); V = sl(v); }
  const pick = a => idx.map(i => a[i]);   // sample a full-length daily series at the shown bars
  const auto = !intra && ['5Y', '10Y', 'Max'].includes(S.range);
  const useLog = (S.scale === 'log' || (!S.scale || S.scale === 'auto') && auto) && !pct;
  const cfg = { x: X, intraday: intra, days, pct, agg, log: useLog, bg: '#FFFFFF', colors: { up: C.up, down: C.down },
    series: [{ name: t.replace('^', ''), o: O, h: Hh, l: Lw, c: Cc, y: Cc, type: pct ? 'line' : S.type, color: C.main }], overlays: [], bands: [], panes: [] };
  if (S.ind.sma50) cfg.overlays.push({ name: 'SMA 50', y: pick(Ind.sma(c, 50)), color: C.sma50 });
  if (S.ind.sma200) cfg.overlays.push({ name: 'SMA 200', y: pick(Ind.sma(c, 200)), color: C.sma200 });
  if (S.ind.ema20) cfg.overlays.push({ name: 'EMA 20', y: pick(Ind.ema(c, 20)), color: C.ema20 });
  if (S.ind.bb && !pct) { const b = Ind.boll(c, 20, 2); cfg.bands.push({ up: pick(b.up), lo: pick(b.lo), color: C.bb }); cfg.overlays.push({ name: 'BB mid', y: pick(b.mid), color: C.bb, dash: [2, 3], width: 1 }); }
  if (S.ind.vol && !pct && v.some(Boolean)) cfg.vol = { v: V, up: Cc.map((cc, i) => cc >= O[i]) };
  if (S.ind.rsi) cfg.panes.push({ kind: 'rsi', y: pick(Ind.rsi(c, 14)), color: C.rsi });
  if (S.ind.macd) { const mm = Ind.macd(c); cfg.panes.push({ kind: 'macd', macd: pick(mm.macd), signal: pick(mm.signal), hist: pick(mm.hist), colors: [C.macd, C.macdSig] }); }
  if (pct) {
    cfg.overlays = [];
    for (const [k, ct] of cmp.entries()) {
      let y;
      if (intra) { const s2 = await intraday(ct); if (!s2) continue; const mp = new Map(s2.ts.map((ts, i) => [ts, s2.c[i]])); let last = null; y = cfg.x.map(ts => { if (mp.has(ts)) last = mp.get(ts); return last; }); }
      else { const s2 = await prices(ct); if (!s2) { note += `No data for ${ct} yet. `; OD.ensure([ct]).then(r => r.ok && location.hash.startsWith('#/chart') && drawMain(t, S)); continue; } const mp = new Map(s2.d.map((d, i) => [d, s2.ac[i]])); let last = null; y = cfg.x.map(d => { if (mp.has(d)) last = mp.get(d); return last; }); }
      cfg.series.push({ name: ct.replace('^', ''), y, type: 'line', color: S.cmpColors[ct] || CMP_DEF[k % CMP_DEF.length] });
    }
    // main series on adjusted close for a fair total-return comparison
    if (!intra) cfg.series[0].y = full.ac.slice(i0);
    note += 'Compare mode: % change from the first visible day' + (intra ? '.' : ', total return (dividends included).');
  }
  if (useLog) note += ' Log scale: equal distances are equal % moves.';
  CH.set(cfg);
  $('#chNote').textContent = note.trim();
}

/* ---------- Models ---------- */
async function vModels(arg) {
  if (arg === 'compare') return vCompare();
  let m = WS.models.find(x => x.id === arg) || WS.models.find(x => x.id === LS.get('dmwp:lastM')) || WS.models[0];
  if (m) LS.set('dmwp:lastM', m.id);
  main().innerHTML = `<div class="row between"><h1>Model portfolios</h1><div class="row noprint"><button class="btn sm" id="mNew">+ New model</button><a class="btn sm" href="#/models/compare">Compare models</a></div></div>
  <div class="grid g-side"><div class="card noprint" style="padding:8px">${WS.models.map(x => `<div class="list-item ${m && x.id === m.id ? 'on' : ''}" data-id="${x.id}"><span>${esc(x.name)}</span><span class="tiny muted">${x.holdings.length}</span></div>`).join('') || '<p class="muted small">No models yet.</p>'}</div>
  <div id="mBody"></div></div>`;
  $$('.list-item[data-id]').forEach(li => li.onclick = () => nav('#/models/' + li.dataset.id));
  $('#mNew').onclick = () => { const x = { id: uid(), name: 'New model', benchmark: 'SPY', rebalance: 'Q', holdings: [], notes: '' }; WS.models.push(x); saveWS(); nav('#/models/' + x.id); };
  if (!m) return;
  const text = m.holdings.map(h => `${h.t} ${h.w}`).join('\n');
  $('#mBody').innerHTML = `<details class="card noprint" ${innerWidth > 900 || !m.holdings.length ? 'open' : ''}><summary class="row between" style="display:flex"><h2 style="margin:0">Edit model ▾</h2><span class="small" id="mSum"></span></summary><div style="margin-top:10px">
    <div class="grid g2"><div><label class="small muted">Name</label><input class="in" id="mName" value="${esc(m.name)}" style="width:100%"></div>
    <div class="row" style="align-items:flex-end"><div style="flex:1"><label class="small muted">Benchmark (ticker or blend)</label><input class="in" id="mBench" value="${esc(m.benchmark)}" style="width:100%;text-transform:uppercase" placeholder="SPY 60, AGG 40"></div>
    <div><label class="small muted">Rebalance</label><br><select class="in" id="mReb">${[['M', 'Monthly'], ['Q', 'Quarterly'], ['A', 'Annually'], ['N', 'Never (drift)']].map(([k, l]) => `<option value="${k}" ${m.rebalance === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div></div>
    <label class="small muted" style="display:block;margin-top:10px">Holdings — one per line, <b>TICKER weight</b>. Paste straight from Excel works too. Use CASH for cash.</label>
    <textarea class="in" id="mHold" rows="${Math.max(5, m.holdings.length + 1)}" spellcheck="false">${esc(text)}</textarea>
    <div class="row" style="margin-top:8px"><button class="btn pri" id="mSave">Save &amp; analyze</button><button class="btn" id="mNorm">Scale to 100%</button><button class="btn" id="mDup">Duplicate</button><button class="btn" id="mPrint">Print one-pager</button><button class="btn danger" id="mDel">Delete</button></div>
    <div class="tiny muted" id="mWarn" style="margin-top:6px"></div></div></details>
  <div class="card"><div class="row between"><h2 id="mTitle">${esc(m.name)} <span class="muted" style="text-transform:none;letter-spacing:0">vs ${esc(m.benchmark)}</span></h2><div class="seg" id="mPer">${PERIODS.map(([l]) => `<button class="${l === LS.get('dmwp:mper', '1Y') ? 'on' : ''}">${l}</button>`).join('')}</div></div>
    <div class="seg noprint" id="mTab" style="margin:8px 0 12px">${['Performance', 'Contribution', 'Look-through', 'Correlation'].map(x => `<button class="${x === LS.get('dmwp:mtab', 'Performance') ? 'on' : ''}">${x}</button>`).join('')}</div>
    <div id="mOut"><p class="muted">Calculating…</p></div></div>`;
  const parse = () => parseHoldingsText($('#mHold').value);
  const showSum = () => { const h = parse(); const s = h.reduce((a, x) => a + x.w, 0); $('#mSum').innerHTML = `${h.length} holdings · total <b class="num ${Math.abs(s - 100) < 0.01 ? 'up' : 'down'}">${s.toFixed(2)}%</b>`; const unk = h.filter(x => pending(x.t)).map(x => x.t); $('#mWarn').textContent = unk.length ? `No data yet for ${unk.join(', ')} — they load after the next data run${GH.ok() ? '' : ' (turn on GitHub sync in Settings so the data robot sees them)'}.` : ''; };
  $('#mHold').oninput = showSum; showSum();
  $('#mSave').onclick = () => { m.name = $('#mName').value.trim() || 'Untitled'; m.benchmark = $('#mBench').value.toUpperCase().trim() || 'SPY'; m.rebalance = $('#mReb').value; m.holdings = parse(); saveWS(); toast('Model saved'); vModels(m.id); };
  $('#mNorm').onclick = () => { const h = parse(); const s = h.reduce((a, x) => a + x.w, 0); if (!s) return; $('#mHold').value = h.map(x => `${x.t} ${+(x.w / s * 100).toFixed(2)}`).join('\n'); showSum(); };
  $('#mDup').onclick = () => { const x = JSON.parse(JSON.stringify(m)); x.id = uid(); x.name = m.name + ' (copy)'; WS.models.push(x); saveWS(); nav('#/models/' + x.id); };
  $('#mDel').onclick = async () => { if (await sure(`Delete model "${m.name}"?`)) { WS.models = WS.models.filter(x => x !== m); saveWS(); nav('#/models'); } };
  $('#mPrint').onclick = () => { try { window.print(); } catch (e) { toast('Printing is blocked in this viewer — open the GitHub Pages version'); } };
  $$('#mPer button').forEach(b => b.onclick = () => { LS.set('dmwp:mper', b.textContent); $$('#mPer button').forEach(x => x.classList.toggle('on', x === b)); analyze(m); });
  $$('#mTab button').forEach(b => b.onclick = () => { LS.set('dmwp:mtab', b.textContent); $$('#mTab button').forEach(x => x.classList.toggle('on', x === b)); analyze(m); });
  analyze(m);
}
async function analyze(m) {
  const out = $('#mOut'); if (!out) return;
  if (!m.holdings.length) { out.innerHTML = '<p class="muted">Add holdings above, then Save.</p>'; return; }
  const per = PERIODS.find(p => p[0] === LS.get('dmwp:mper', '1Y'))[1];
  const tab = LS.get('dmwp:mtab', 'Performance');
  out.innerHTML = '<p class="muted">Calculating…</p>';
  const missM = [...m.holdings.map(h => h.t), ...parseBlend(m.benchmark).map(b => b.t)].filter(pending);
  if (missM.length) return loadPanel(out, missM, () => analyze(m));
  if (tab === 'Look-through') return lookThrough(m, out);
  const r = await runModel(m, per);
  if (r.error) { out.innerHTML = `<p class="muted">${esc(r.error)}</p>`; return; }
  const limitNote = r.al.limiter && r.i0 === 0 ? `<div class="notice">History starts ${esc(r.al.dates[0])}, when <b>${esc(r.al.limiter)}</b> (the newest holding) began trading.</div>` : '';
  const miss = r.al.missing.length ? `<div class="notice warn">No price data for ${esc(r.al.missing.join(', '))} — left out of the calculation; remaining weights are scaled to 100%.</div>` : '';
  if (tab === 'Performance') {
    const sp = r.sp, sb = r.sb;
    const rows = [['Total return', sp.R, sb.R, 'pct'], ['Annualized return', sp.ann, sb.ann, 'pct'], ['Volatility (ann.)', sp.vol, sb.vol, 'pct'], [`Sharpe (rf: ${r.rfSrc})`, sp.sharpe, sb.sharpe, 'x'], ['Max drawdown', sp.mdd, sb.mdd, 'pct'], ['Beta', sp.beta, 1, 'x'], ['Correlation', sp.corr, 1, 'x'], ['Upside capture', sp.upCap, 1, 'cap'], ['Downside capture', sp.dnCap, 1, 'cap'], ['Tracking error', sp.te, null, 'pct'], ['Information ratio', sp.ir, null, 'x']];
    const f = (v, k) => k === 'pct' ? fmt.pct(v) : k === 'cap' ? (isNum(v) ? (v * 100).toFixed(0) + '%' : '—') : fmt.x(v);
    const yrs = Object.keys(r.cal).sort().reverse().slice(0, 10);
    out.innerHTML = `${miss}${limitNote}<div class="grid g2"><div><div id="mChart"></div><div class="tiny muted">Growth of $10,000 · ${esc(r.bt.dates[0])} to ${esc(r.bt.dates[r.bt.dates.length - 1])} · total return, ${({ M: 'monthly', Q: 'quarterly', A: 'annual', N: 'no' })[m.rebalance || 'Q']} rebalancing</div></div>
      <div class="tbl-wrap"><table class="t"><tr><th class="l">Statistic</th><th>Model</th><th>Benchmark</th><th>Diff.</th></tr>${rows.map(([l, a, b, k]) => `<tr><td class="txt">${esc(l)}</td><td>${f(a, k)}</td><td class="muted">${k === 'x' && b === 1 || k === 'cap' && b === 1 ? '—' : f(b, k)}</td><td class="${k === 'pct' && !/Vol|Track/.test(l) && isNum(a) && isNum(b) ? cls(a - b) : ''}">${isNum(a) && isNum(b) && !(b === 1 && k !== 'pct') ? (k === 'pct' ? fmt.pct(a - b) : fmt.x(a - b)) : ''}</td></tr>`).join('')}</table></div></div>
      <h3 style="margin-top:14px">Calendar-year returns</h3><div class="tbl-wrap"><table class="t"><tr><th class="l"></th>${yrs.map(y => `<th>${y}${y === String(new Date().getFullYear()) ? ' YTD' : ''}</th>`).join('')}</tr>
      <tr><td class="txt">Model</td>${yrs.map(y => `<td class="${cls(r.cal[y])}">${fmt.pct(r.cal[y], 1)}</td>`).join('')}</tr><tr><td class="txt">Benchmark</td>${yrs.map(y => `<td class="muted">${fmt.pct(r.calB[y], 1)}</td>`).join('')}</tr>
      <tr><td class="txt">Excess</td>${yrs.map(y => `<td class="${cls(r.cal[y] - r.calB[y])}">${fmt.pct(r.cal[y] - r.calB[y], 1)}</td>`).join('')}</tr></table></div>
      <p class="tiny muted">Calendar years are clipped to the analysis window. Hypothetical, back-tested model performance using fund total returns (expense ratios are already inside fund prices); no advisory fee or trading costs. Not indicative of future results.</p>`;
    const ch = new Chart($('#mChart')); $('#mChart').style.height = '340px';
    const ddB = []; let pk = 1; r.bb.val.forEach(v => { pk = Math.max(pk, v); ddB.push(v / pk - 1); });
    ch.set({ x: r.bt.dates, series: [{ name: 'Model', y: r.bt.val.map(v => v * 10000), type: 'line', color: cssv('--c1') }, { name: 'Benchmark', y: r.bb.val.map(v => v * 10000), type: 'line', color: '#D4AF37' }], panes: [{ kind: 'dd', y: sp.dd, y2: ddB }], yfmt: v => '$' + fmt.big(v) });
  } else if (tab === 'Contribution') {
    const rows = r.contrib.slice().sort((a, b) => b.ct - a.ct);
    const mx = Math.max(...rows.map(x => Math.abs(x.ct)), 1e-9), mxa = Math.max(...rows.map(x => Math.abs(x.act)), 1e-9);
    const bar = (v, m, w = 70) => `<div style="display:inline-block;width:${w}px;height:8px;background:var(--panel2);position:relative;vertical-align:middle;margin-left:6px"><div style="position:absolute;top:0;bottom:0;${v >= 0 ? 'left:50%' : 'right:50%'};width:${Math.abs(v) / m * 50}%;background:${v >= 0 ? 'var(--up)' : 'var(--down)'}"></div></div>`;
    const sT = rows.reduce((a, x) => a + x.ct, 0), sA = rows.reduce((a, x) => a + x.act, 0);
    out.innerHTML = `${miss}${limitNote}<div class="tbl-wrap"><table class="t"><tr><th class="l">Holding</th><th>Target</th><th class="hide-sm">Avg wt</th><th>Return</th><th>Contribution</th><th>vs benchmark</th></tr>
      ${rows.map(x => `<tr><td>${x.t === 'CASH' ? '<b>CASH</b>' : tkLink(x.t)}<span class="nm">${esc(nameOf(x.t))}</span></td><td>${fmt.w(x.target * 100, 1)}</td><td class="hide-sm">${fmt.w(x.avgw * 100, 1)}</td><td class="${cls(x.ret)}">${fmt.pct(x.ret)}</td><td class="${cls(x.ct)}">${fmt.pp(x.ct * 100)}${bar(x.ct, mx)}</td><td class="${cls(x.act)}">${fmt.pp(x.act * 100)}${bar(x.act, mxa)}</td></tr>`).join('')}
      <tr class="tot"><td class="txt">Model total</td><td>100%</td><td class="hide-sm"></td><td class="${cls(r.sp.R)}">${fmt.pct(r.sp.R)}</td><td class="${cls(sT)}">${fmt.pp(sT * 100)}</td><td class="${cls(sA)}">${fmt.pp(sA * 100)}</td></tr>
      <tr><td class="txt muted">Benchmark (${esc(m.benchmark)})</td><td></td><td class="hide-sm"></td><td class="muted">${fmt.pct(r.sb.R)}</td><td></td><td></td></tr></table></div>
      <div class="notice" style="margin-top:12px"><b>How to read this.</b> <i>Contribution</i> is each holding's share of the model's return, in percentage points; the column adds up exactly to the model's return. <i>vs benchmark</i> shows how much each holding added to or took away from the model's lead over ${esc(m.benchmark)}: each day, weight × (holding return − benchmark return). It adds up exactly to the excess return. A holding that rose, but by less than the benchmark, shows a negative number here. Daily figures are linked with the Carino method, using each day's drifted weights.</div>`;
  } else if (tab === 'Correlation') {
    const T = r.bt.T.filter(t => t !== 'CASH'); const bT = r.bench.map(b => b.t).filter(t => !T.includes(t));
    const all = [...T, ...bT]; const ret = {};
    all.forEach(t => { const p = r.al.px[t]; ret[t] = []; for (let i = r.i0 + 1; i <= r.i1; i++) ret[t].push(p[i - 1] ? p[i] / p[i - 1] - 1 : 0); });
    const corr = (a, b) => cov(a, b) / (sd(a) * sd(b) || 1);
    out.innerHTML = `${limitNote}<div class="tbl-wrap"><table class="t"><tr><th class="l"></th>${all.map(t => `<th>${esc(t)}</th>`).join('')}</tr>${all.map(a => `<tr><td>${tkLink(a)}${bT.includes(a) ? ' <span class="tiny muted">bench</span>' : ''}</td>${all.map(b => { const c = corr(ret[a], ret[b]); return `<td><span class="heat" style="background:rgba(0,32,91,${Math.max(0, c) * .45})${c > .6 ? ';color:#fff' : ''}">${c.toFixed(2)}</span></td>`; }).join('')}</tr>`).join('')}</table></div>
    <p class="tiny muted">Daily-return correlation over the selected period. Pairs above 0.95 are close substitutes and add little diversification.</p>`;
  }
}
const SECT_MAP = [[/tech|information/i, 'Technology'], [/financ/i, 'Financials'], [/health/i, 'Health Care'], [/consumer_cyc|discretion|consumer cyc|cons(umer)?\.? ?disc/i, 'Consumer Disc.'], [/consumer_def|staples|consumer def/i, 'Consumer Staples'], [/commun/i, 'Communication'], [/industr/i, 'Industrials'], [/energy/i, 'Energy'], [/material/i, 'Materials'], [/real ?estate|realestate/i, 'Real Estate'], [/utilit/i, 'Utilities'], [/cash|money market/i, 'Cash']];
const normSector = s => { for (const [re, n] of SECT_MAP) if (re.test(s || '')) return n; return s ? 'Other' : 'Unclassified'; };
async function lookThrough(m, out) {
  const tot = m.holdings.reduce((a, h) => a + h.w, 0) || 1;
  const agg = {}, sec = {}, cover = []; const fundH = {};
  for (const h of m.holdings) {
    const w = h.w / tot; const tp = typeOf(h.t);
    if (h.t === 'CASH') { sec.Cash = (sec.Cash || 0) + w; agg.CASH = { tk: 'CASH', nm: 'Cash', w: (agg.CASH ? agg.CASH.w : 0) + w, by: { CASH: w } }; cover.push([h.t, 'cash', w]); continue; }
    if (tp === 'EQUITY') { const k = h.t; agg[k] = agg[k] || { tk: k, nm: nameOf(k), w: 0, by: {} }; agg[k].w += w; agg[k].by[h.t] = w; sec[normSector(metaOf(k).sector)] = (sec[normSector(metaOf(k).sector)] || 0) + w; cover.push([h.t, 'stock', w]); continue; }
    const fh = await holdingsOf(h.t); fundH[h.t] = fh;
    if (fh) {
      cover.push([h.t, fh.complete ? `full (${fh.n})` : `top ${fh.n} only`, w]);
      fh.holdings.forEach(x => { const k = x.tk || x.k; agg[k] = agg[k] || { tk: x.tk, nm: x.nm, w: 0, by: {} }; agg[k].w += w * x.w / 100; agg[k].by[h.t] = (agg[k].by[h.t] || 0) + w * x.w / 100; });
    } else cover.push([h.t, 'no holdings data', w]);
    const ms = metaOf(h.t).sectors;
    if (ms && Object.keys(ms).length) {
      const eq = metaOf(h.t).assets ? (metaOf(h.t).assets.stockPosition ?? 100) / 100 : 1;
      const ssum = Object.values(ms).reduce((a, b) => a + b, 0) || 100;
      Object.entries(ms).forEach(([k, v]) => { const n = normSector(k); sec[n] = (sec[n] || 0) + w * eq * v / ssum; });
      if (eq < 1) { const a = metaOf(h.t).assets || {}; sec['Fixed Income'] = (sec['Fixed Income'] || 0) + w * (a.bondPosition || 0) / 100; sec.Cash = (sec.Cash || 0) + w * (a.cashPosition || 0) / 100; sec.Other = (sec.Other || 0) + w * Math.max(0, 1 - eq - (a.bondPosition || 0) / 100 - (a.cashPosition || 0) / 100); }
    } else if (fh && fh.holdings.some(x => x.sec)) {
      const covered = fh.holdings.reduce((a, x) => a + x.w, 0) / 100;
      fh.holdings.forEach(x => { const n = normSector(x.sec); sec[n] = (sec[n] || 0) + w * x.w / 100; });
      if (covered < 0.98) sec.Unclassified = (sec.Unclassified || 0) + w * (1 - covered);
    } else {
      const cat = (metaOf(h.t).category || nameOf(h.t) || '').toLowerCase();
      const n = /bond|treasur|income|aggregate|credit/.test(cat) ? 'Fixed Income' : 'Unclassified'; sec[n] = (sec[n] || 0) + w;
    }
  }
  const top = Object.values(agg).filter(x => x.tk !== 'CASH' && !/cash/i.test(x.nm || '')).sort((a, b) => b.w - a.w).slice(0, 25);
  const top10 = top.slice(0, 10).reduce((a, x) => a + x.w, 0);
  const funds = Object.keys(fundH).filter(t => fundH[t]);
  const ov = (A, B) => { const a = Object.fromEntries(fundH[A].holdings.map(x => [x.tk || x.k, x.w])); return fundH[B].holdings.reduce((s, x) => s + Math.min(a[x.tk || x.k] || 0, x.w), 0); };
  const secRows = Object.entries(sec).filter(([, v]) => v > 0.0005).sort((a, b) => b[1] - a[1]);
  out.innerHTML = `<div class="grid g2"><div><h3>Top underlying holdings</h3><p class="small muted">Top 10 look-through names = <b class="num">${fmt.w(top10 * 100, 1)}</b> of the model.</p>
    <div class="tbl-wrap"><table class="t"><tr><th class="l">Holding</th><th>Model wt</th><th class="l">Held via</th></tr>${top.map(x => `<tr><td>${x.tk ? tkLink(x.tk) : ''}<span class="nm">${esc(x.nm)}</span></td><td>${fmt.w(x.w * 100)}</td><td class="txt small muted l" style="white-space:normal;min-width:140px">${Object.entries(x.by).sort((a, b) => b[1] - a[1]).map(([f, v]) => `${esc(f)} ${(v * 100).toFixed(2)}`).join(', ')}</td></tr>`).join('')}</table></div></div>
    <div><h3>Sector exposure</h3>${secRows.map(([k, v]) => `<div class="bar-row" style="grid-template-columns:120px 1fr 56px"><span>${esc(k)}</span><div class="bar-track"><div class="bar-fill" style="left:0;width:${v / secRows[0][1] * 100}%;background:var(--c1)"></div></div><span class="num" style="text-align:right">${fmt.w(v * 100, 1)}</span></div>`).join('')}
    <h3 style="margin-top:16px">Data coverage</h3><table class="t small">${cover.map(([t, c, w]) => `<tr><td>${esc(t)}</td><td class="txt l">${esc(c)}</td><td>${fmt.w(w * 100, 1)}</td></tr>`).join('')}</table></div></div>
    ${funds.length > 1 ? `<h3 style="margin-top:16px">Fund overlap</h3><div class="tbl-wrap"><table class="t"><tr><th class="l"></th>${funds.map(f => `<th>${esc(f)}</th>`).join('')}</tr>${funds.map(a => `<tr><td>${tkLink(a)}</td>${funds.map(b => { if (a === b) return '<td class="muted">—</td>'; const v = ov(a, b); return `<td><span class="heat" style="background:rgba(212,175,55,${Math.min(1, v / 80) * .7})">${v.toFixed(0)}%</span></td>`; }).join('')}</tr>`).join('')}</table></div>
    <p class="tiny muted">Overlap = sum of the smaller weight of each stock held by both funds. Treat overlap involving "top-N only" funds as a minimum.</p>` : ''}`;
}
async function vCompare() {
  const sel = LS.get('dmwp:cmpSel', WS.models.slice(0, 3).map(m => m.id));
  const per = LS.get('dmwp:mper', '1Y');
  main().innerHTML = `<div class="row between"><h1>Compare models</h1><a class="btn sm" href="#/models">← Models</a></div>
  <div class="card"><div class="row" style="margin-bottom:8px">${WS.models.map(m => `<span class="chip ${sel.includes(m.id) ? 'on' : ''}" data-id="${m.id}">${esc(m.name)}</span>`).join('')}</div>
  <div class="seg" id="cPer">${PERIODS.map(([l]) => `<button class="${l === per ? 'on' : ''}">${l}</button>`).join('')}</div></div>
  <div class="card"><div id="cChart" style="height:360px"></div></div><div class="card"><div class="tbl-wrap" id="cTbl"></div></div>`;
  $$('.chip[data-id]').forEach(c => c.onclick = () => { const s = new Set(sel); s.has(c.dataset.id) ? s.delete(c.dataset.id) : s.add(c.dataset.id); LS.set('dmwp:cmpSel', [...s]); vCompare(); });
  $$('#cPer button').forEach(b => b.onclick = () => { LS.set('dmwp:mper', b.textContent); vCompare(); });
  const models = WS.models.filter(m => sel.includes(m.id) && m.holdings.length);
  if (!models.length) return;
  // common window: run all tickers together so every model starts on the same day
  const all = [...new Set(models.flatMap(m => m.holdings.map(h => h.t)))];
  const al = await alignSeries(all); const i1 = al.dates.length - 1, i0 = periodStart(al.dates, PERIODS.find(p => p[0] === per)[1]);
  const { rf } = await riskFree(al, i0, i1);
  const res = models.map(m => { const tg = {}; m.holdings.forEach(h => tg[h.t] = (tg[h.t] || 0) + h.w); const bt = backtest(tg, al, i0, i1, m.rebalance || 'Q'); return { m, bt, s: perfStats(bt, null, rf) }; });
  const colors = ['#00205B', '#D4AF37', '#2E8B8B', '#B5562B', '#7A5AA6', '#5C8A2E'];
  new Chart($('#cChart')).set({ x: res[0].bt.dates, series: res.map((r, k) => ({ name: r.m.name, y: r.bt.val.map(v => v * 10000), type: 'line', color: k === 0 ? cssv('--c1') : colors[k % 6] })), yfmt: v => '$' + fmt.big(v) });
  $('#cTbl').innerHTML = `<table class="t"><tr><th class="l">Model</th><th>Total</th><th>Annualized</th><th>Volatility</th><th>Sharpe</th><th>Max DD</th></tr>${res.map(r => `<tr><td class="txt">${esc(r.m.name)}</td><td class="${cls(r.s.R)}">${fmt.pct(r.s.R)}</td><td>${fmt.pct(r.s.ann)}</td><td>${fmt.pct(r.s.vol)}</td><td>${fmt.x(r.s.sharpe)}</td><td class="down">${fmt.pct(r.s.mdd)}</td></tr>`).join('')}</table>
  <p class="tiny muted">All models start ${esc(al.dates[i0])}${al.limiter && i0 === 0 ? ` (limited by ${esc(al.limiter)})` : ''}. Hypothetical back-test.</p>`;
}

/* ---------- Funds ---------- */
async function vFunds(t) {
  const tracked = trackedFunds();
  if (!t) {
    main().innerHTML = `<h1>Funds — ETFs &amp; mutual funds</h1><div class="card"><div class="row"><input class="in" id="fIn" placeholder="Fund ticker (e.g. SCHD, FAGCX)" style="flex:1;text-transform:uppercase"><button class="btn pri" id="fGo">Open</button></div></div>
    <div class="card"><h2>Funds with daily holdings tracking</h2><div class="tiles">${tracked.map(f => `<div class="tile" data-t="${f}"><b>${esc(f)}</b><div class="tiny muted">${esc(nameOf(f).slice(0, 34))}</div><div class="small" style="margin-top:4px">${D.hindex[f] ? `${D.hindex[f].complete ? 'Full holdings' : 'Top 10'} · ${esc(D.hindex[f].asOf || '')}` : 'Queued'}</div></div>`).join('')}</div></div>`;
    const go = () => { const v = $('#fIn').value.trim().toUpperCase(); if (v) nav('#/funds/' + encodeURIComponent(v)); };
    $('#fGo').onclick = go; $('#fIn').onkeydown = e => e.key === 'Enter' && go();
    $$('.tile[data-t]').forEach(el => el.onclick = () => nav('#/funds/' + el.dataset.t));
    return;
  }
  t = t.toUpperCase();
  if (pending(t)) { const r = await OD.ensure([t]); if (r.ok) return vFunds(t); await OD.profile(t); main().innerHTML = `<a class="small muted" href="#/funds">← All funds</a><h1>${esc(t)} <span class="small muted">${esc(nameOf(t))}</span></h1><div id="fLoad"></div>`; return loadPanel($('#fLoad'), [t], () => vFunds(t)); }
  const m = metaOf(t), st = await tickerStats(t);
  const isTracked = tracked.includes(t);
  main().innerHTML = `<div class="row between" style="align-items:flex-end"><div><a class="small muted" href="#/funds">← All funds</a><h1 style="margin:4px 0 2px">${esc(t)} <span class="small muted" style="font-family:var(--sans)">${esc(nameOf(t))}</span></h1>
    <div class="row"><span class="quote-big">${qspan(t, 'p')}</span>${qspan(t, 'both')}</div><div class="small">${qspan(t, 'ext')}</div><div class="tiny muted">${qspan(t, 'src')}</div></div>
    <div class="row noprint"><a class="btn sm" href="#/chart/${encodeURIComponent(t)}">Chart</a>${isTracked ? '' : `<button class="btn sm pri" id="fTrack">Track holdings daily</button>`}<button class="btn sm" onclick="window.print()">Print</button></div></div>
  <div class="card" style="margin-top:10px"><div class="kv">${[['Type', esc(typeOf(t))], ['Family', esc(m.family || '—')], ['Category', esc(m.category || '—')], ['Expense ratio', m.erPct != null ? fmt.w(m.erPct) : '—'], ['Assets', m.aum ? '$' + fmt.big(m.aum) : '—'], ['Yield', m.yield != null ? fmt.w(m.yield > 1 ? m.yield : m.yield * 100) : '—'], ['Beta (3Y)', fmt.x(m.beta3y)], ['History from', st ? st.first : '—']].map(([k, v]) => `<div>${k}<b>${v}</b></div>`).join('')}</div></div>
  <div class="grid g2"><div class="card"><h2>Trailing returns</h2><div class="tbl-wrap"><table class="t"><tr>${['1M', '3M', 'YTD', '1Y', '3Y*', '5Y*', '10Y*'].map(x => `<th>${x}</th>`).join('')}</tr><tr>${st ? ['m1', 'm3', 'ytd', 'y1', 'y3', 'y5', 'y10'].map(k => `<td class="${cls(st[k])}">${fmt.pct(st[k], 1)}</td>`).join('') : ''}</tr></table></div><div class="tiny muted">*annualized · total return</div><div id="fChart" style="height:220px;margin-top:10px"></div></div>
  <div class="card"><h2>Sector mix</h2><div id="fSec"></div></div></div>
  <div class="card"><div class="row between"><h2 id="fHTitle">Holdings</h2><div class="row"><input class="in" id="fFilter" placeholder="Filter" style="width:140px;padding:4px 8px"><input class="in" id="fOv" placeholder="Overlap vs…" style="width:120px;padding:4px 8px;text-transform:uppercase"></div></div><div id="fOvOut"></div><div class="tbl-wrap" style="max-height:520px;overflow:auto" id="fH"></div></div>
  <div class="card"><h2>Holdings changes</h2><div id="fChg"></div></div>`;
  QW.watch([t]);
  if ($('#fTrack')) $('#fTrack').onclick = () => { WS.holdingsTrack.push(t); saveWS(); toast(GH.ok() ? 'Tracking — holdings arrive after the next morning run' : 'Added. Turn on GitHub sync in Settings so the data robot picks it up.'); vFunds(t); };
  const s = await prices(t);
  if (s) new Chart($('#fChart')).set({ x: s.d.slice(-1260), series: [{ name: t, y: s.ac.slice(-1260), type: 'area' }], yfmt: v => v.toFixed(0) });
  const fh = await holdingsOf(t);
  // sector
  let secs = {};
  if (m.sectors && Object.keys(m.sectors).length) Object.entries(m.sectors).forEach(([k, v]) => secs[normSector(k)] = (secs[normSector(k)] || 0) + v);
  else if (fh) fh.holdings.forEach(x => { const n = normSector(x.sec); secs[n] = (secs[n] || 0) + x.w; });
  const sr = Object.entries(secs).sort((a, b) => b[1] - a[1]);
  $('#fSec').innerHTML = sr.length ? sr.map(([k, v]) => `<div class="bar-row" style="grid-template-columns:120px 1fr 56px"><span>${esc(k)}</span><div class="bar-track"><div class="bar-fill" style="left:0;width:${v / sr[0][1] * 100}%;background:var(--c1)"></div></div><span class="num" style="text-align:right">${fmt.w(v, 1)}</span></div>`).join('') + (fh && !fh.complete && !m.sectors ? '<p class="tiny muted">Based on top holdings only.</p>' : '') : '<p class="muted small">No sector data.</p>';
  const drawH = () => {
    if (!fh) { $('#fH').innerHTML = `<p class="muted small">No holdings file yet${isTracked ? ' — it loads after the next morning data run' : '. Tap "Track holdings daily"'}.</p>`; return; }
    const q = ($('#fFilter').value || '').toLowerCase();
    const rows = fh.holdings.filter(x => !q || (x.tk + ' ' + x.nm + ' ' + (x.sec || '')).toLowerCase().includes(q));
    $('#fHTitle').innerHTML = `Holdings <span class="muted" style="text-transform:none;letter-spacing:0">${fh.n} positions · as of ${esc(fh.asOf)} · ${esc(fh.source)}${fh.complete ? '' : ' · top holdings only'}</span>`;
    $('#fH').innerHTML = `<table class="t"><tr><th class="l">#</th><th class="l">Holding</th><th>Weight</th><th class="hide-sm">Shares</th><th class="l hide-sm">Sector</th></tr>${rows.slice(0, 500).map((x, i) => `<tr><td class="muted">${i + 1}</td><td class="txt l">${x.tk ? tkLink(x.tk) : ''} <span class="muted small">${esc(x.nm)}</span></td><td>${fmt.w(x.w)}</td><td class="hide-sm">${x.sh ? fmt.big(x.sh) : ''}</td><td class="txt l small muted hide-sm">${esc(x.sec || '')}</td></tr>`).join('')}</table>`;
  };
  drawH(); $('#fFilter').oninput = drawH;
  $('#fOv').onchange = async () => {
    const b = $('#fOv').value.trim().toUpperCase(); if (!b || !fh) return; const hb = await holdingsOf(b);
    if (!hb) { $('#fOvOut').innerHTML = `<p class="small muted">No holdings data for ${esc(b)}.</p>`; return; }
    const a = Object.fromEntries(fh.holdings.map(x => [x.tk || x.k, x])); const common = hb.holdings.filter(x => a[x.tk || x.k]).map(x => ({ tk: x.tk || x.k, nm: x.nm, wa: a[x.tk || x.k].w, wb: x.w, mn: Math.min(a[x.tk || x.k].w, x.w) })).sort((p, q) => q.mn - p.mn);
    const ov = common.reduce((s, x) => s + x.mn, 0);
    $('#fOvOut').innerHTML = `<div class="notice"><b>${esc(t)} vs ${esc(b)}: ${ov.toFixed(1)}% overlap</b> by weight · ${common.length} names in common${(!fh.complete || !hb.complete) ? ' · at least (one fund has top holdings only)' : ''}<div class="small" style="margin-top:6px">${common.slice(0, 12).map(x => `${esc(x.tk)} ${x.wa.toFixed(1)}/${x.wb.toFixed(1)}`).join(' · ')}</div></div>`;
  };
  const ch = await changesOf(t);
  $('#fChg').innerHTML = ch && ch.days.length ? ch.days.slice().reverse().slice(0, 10).map(d => `<div style="margin-bottom:12px"><div class="row between"><b>${esc(d.d)}</b><span class="small muted">vs ${esc(d.from || '')}${d.flow !== null && d.flow !== undefined ? ` · fund flow ${fmt.pp(d.flow, 2)}% shares` : ''}</span></div>${d.ev.length ? changeTable(d.ev.filter(e => e.type !== 'DRIFT').slice(0, 30), false) + (d.ev.some(e => e.type === 'DRIFT') ? `<div class="tiny muted">${d.ev.filter(e => e.type === 'DRIFT').length} weight changes from price drift hidden (no trades).</div>` : '') : '<div class="small muted">No meaningful changes.</div>'}</div>`).join('') : '<p class="muted small">Change history builds up from the second daily snapshot onward.</p>';
}
function changeTable(ev, showFund = true) {
  return `<div class="tbl-wrap"><table class="t"><tr>${showFund ? '<th class="l">Date</th><th class="l">Fund</th>' : ''}<th class="l">Change</th><th class="l">Holding</th><th>Weight</th><th>Δ wt</th><th class="hide-sm">Shares Δ</th></tr>${ev.map(e => `<tr>${showFund ? `<td class="l muted">${esc(e.d.slice(5))}</td><td>${tkLink(e.etf)}</td>` : ''}<td class="l"><span class="badge b-${e.type}">${CHG_LABEL[e.type]}</span></td><td class="txt l">${e.tk ? `<b>${esc(e.tk)}</b> ` : ''}<span class="muted small">${esc((e.nm || '').slice(0, 34))}</span></td><td>${e.w0 ? e.w0.toFixed(2) : '0'} → ${e.w1 ? e.w1.toFixed(2) : '0'}</td><td class="${cls(e.dw)}">${fmt.pp(e.dw)}</td><td class="hide-sm ${cls(e.relChg)}">${isNum(e.relChg) ? fmt.pp(e.relChg, 1) + '%' : ''}</td></tr>`).join('')}</table></div>`;
}

/* ---------- Changes feed ---------- */
async function vChanges() {
  const F = LS.get('dmwp:chgF', { days: 5, types: ['NEW', 'EXIT', 'ADD', 'TRIM', 'ENTER_TOP', 'LEAVE_TOP'], fund: '', min: 0 });
  const feed = await changeFeed();
  const dates = [...new Set(feed.ev.map(e => e.d))].sort().reverse();
  const keep = new Set(dates.slice(0, F.days));
  const ev = feed.ev.filter(e => keep.has(e.d) && F.types.includes(e.type) && (!F.fund || e.etf === F.fund) && Math.abs(e.dw) >= F.min);
  const latest = dates[0]; const today = feed.ev.filter(e => e.d === latest);
  const cnt = k => today.filter(e => e.type === k).length;
  const funds = [...new Set(feed.ev.map(e => e.etf))].sort();
  // Names bought or sold by more than one fund recently = consensus signal
  const cons = {}; feed.ev.filter(e => keep.has(e.d) && ['NEW', 'ADD', 'EXIT', 'TRIM'].includes(e.type) && e.tk).forEach(e => { const k = e.tk; cons[k] = cons[k] || { buy: new Set(), sell: new Set(), nm: e.nm }; (['NEW', 'ADD'].includes(e.type) ? cons[k].buy : cons[k].sell).add(e.etf); });
  const consRows = Object.entries(cons).map(([k, v]) => ({ k, nm: v.nm, b: [...v.buy], s: [...v.sell] })).filter(x => x.b.length + x.s.length >= 2).sort((a, b) => (b.b.length + b.s.length) - (a.b.length + a.s.length)).slice(0, 12);
  main().innerHTML = `<div class="row between"><h1>Holdings changes</h1><span class="small muted">${latest ? 'Latest: ' + esc(latest) : ''}${D.mode === 'demo' ? ' · demo data' : ''}</span></div>
  <div class="tiles" style="margin-bottom:14px">${[['NEW', 'New buys'], ['EXIT', 'Sold out'], ['ADD', 'Added to'], ['TRIM', 'Trimmed']].map(([k, l]) => `<div class="tile" style="cursor:default"><span class="badge b-${k}">${l}</span><div class="p">${cnt(k)}</div><div class="tiny muted">across ${new Set(today.filter(e => e.type === k).map(e => e.etf)).size} funds</div></div>`).join('')}</div>
  <div class="card noprint"><div class="row"><div class="seg" id="cDays">${[[1, 'Latest day'], [5, '5 days'], [20, '20 days']].map(([d, l]) => `<button data-d="${d}" class="${F.days === d ? 'on' : ''}">${l}</button>`).join('')}</div>
    <select class="in" id="cFund"><option value="">All funds</option>${funds.map(f => `<option ${F.fund === f ? 'selected' : ''}>${f}</option>`).join('')}</select>
    <label class="small">Min |Δwt| <input class="in" id="cMin" type="number" step="0.05" min="0" value="${F.min}" style="width:70px"></label></div>
    <div class="row" style="margin-top:8px">${Object.keys(CHG_LABEL).map(k => `<span class="chip ${F.types.includes(k) ? 'on' : ''}" data-k="${k}"><span class="badge b-${k}">${CHG_LABEL[k]}</span></span>`).join('')}</div></div>
  ${consRows.length ? `<div class="card"><h2>Same name, several funds</h2><div class="tbl-wrap"><table class="t"><tr><th class="l">Holding</th><th class="l">Bought / added by</th><th class="l">Sold / trimmed by</th></tr>${consRows.map(x => `<tr><td class="txt l"><b>${esc(x.k)}</b> <span class="muted small hide-sm">${esc((x.nm || '').slice(0, 30))}</span></td><td class="txt l up">${esc(x.b.join(', '))}</td><td class="txt l down">${esc(x.s.join(', '))}</td></tr>`).join('')}</table></div></div>` : ''}
  <div class="card">${ev.length ? changeTable(ev.slice(0, 400)) : '<p class="muted">No changes match these filters yet. The feed fills in after two daily holdings snapshots.</p>'}</div>
  <details class="card"><summary>How changes are classified</summary><div class="small" style="margin-top:8px;line-height:1.6">
  A weight change isn't always a trade. Three things move a fund's holdings file from one day to the next:
  <ul><li><b>Real decisions</b> — new positions, full exits, and share counts that move <i>more than the fund as a whole</i> (Added / Trimmed).</li>
  <li><b>Creations and redemptions</b> — new money in or out moves every share count by about the same %. We measure that "fund flow" as the median share change and strip it out, so it isn't mistaken for buying or selling.</li>
  <li><b>Price drift</b> — the weight moves because the stock's price moved, with no change in shares (Drift; hidden by default).</li></ul>
  Funds that only publish top-10 lists (most mutual funds, some ETFs) can only show names entering or leaving the top list and weight changes. Thresholds: share change of at least 1% relative to the fund flow, or a weight change of at least 0.10 points. Edit in <code>config/universe.json</code>.</div></details>`;
  const save = () => { LS.set('dmwp:chgF', F); vChanges(); };
  $$('#cDays button').forEach(b => b.onclick = () => { F.days = +b.dataset.d; save(); });
  $('#cFund').onchange = e => { F.fund = e.target.value; save(); };
  $('#cMin').onchange = e => { F.min = +e.target.value || 0; save(); };
  $$('.chip[data-k]').forEach(c => c.onclick = () => { const k = c.dataset.k; F.types = F.types.includes(k) ? F.types.filter(x => x !== k) : [...F.types, k]; save(); });
}

/* ---------- Settings ---------- */
function vSettings() {
  const g = WS.settings.gh;
  const st = D.status || {};
  main().innerHTML = `<h1>Settings &amp; data</h1>
  <div class="grid g2"><div>
  <div class="card"><h2>Live quotes</h2><p class="small">Free <b>Finnhub</b> key gives real-time US stock &amp; ETF quotes (60 per minute). Without it, quotes are 15-minute delayed from the data robot. Mutual funds always show end-of-day NAV.</p>
    <div class="row"><input class="in" id="sFh" type="password" placeholder="Finnhub API key" value="${esc(WS.settings.finnhub)}" style="flex:1"><button class="btn pri" id="sFhSave">Save</button></div>
    <p class="tiny muted">Get one at finnhub.io → Sign up → Dashboard. The key is stored only in this browser.</p></div>
  <div class="card"><h2>GitHub connection</h2><p class="small">Turns on two things: <b>instant loading</b> of any ticker you type (the app asks your repo's data robot to fetch it, about a minute), and <b>syncing</b> your models and watchlists between your phone and work computer. Create a fine-grained token at GitHub → Settings → Developer settings → Fine-grained tokens, limited to <i>only</i> the dmwp-research repo, with <i>Contents: read &amp; write</i>. It's stored only in this browser.</p>
    <div class="grid g2"><input class="in" id="gOwner" placeholder="GitHub username" value="${esc(g.owner)}"><input class="in" id="gRepo" placeholder="repo name" value="${esc(g.repo)}"></div>
    <div class="row" style="margin-top:8px"><input class="in" id="gTok" type="password" placeholder="Fine-grained token" value="${esc(g.token)}" style="flex:1"><label class="small"><input type="checkbox" id="gAuto" ${g.auto ? 'checked' : ''}> auto-save</label></div>
    <div class="row" style="margin-top:8px"><button class="btn pri" id="gSave">Save</button><button class="btn" id="gPull">Pull now</button><button class="btn" id="gPush">Push now</button></div></div>
  <div class="card"><h2>Appearance &amp; backup</h2><div class="row"><div class="seg" id="sTheme">${[['light', 'Light (brand)'], ['dark', 'Terminal (dark)']].map(([k, l]) => `<button data-k="${k}" class="${WS.settings.theme === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
    <div class="row" style="margin-top:10px"><button class="btn" id="sExp">Export models &amp; lists</button><label class="btn">Import<input type="file" id="sImp" accept=".json" hidden></label><button class="btn danger" id="sReset">Reset to samples</button></div></div>
  </div><div>
  <div class="card"><h2>Data status</h2><table class="t small"><tr><td class="txt">Mode</td><td class="txt l"><b>${D.mode === 'demo' ? 'Demo (synthetic data)' : 'Live (GitHub data robot)'}</b></td></tr>
    ${['prices', 'intraday', 'holdings', 'macro'].map(k => `<tr><td class="txt">${k}</td><td class="txt l">${st[k] ? esc(new Date(st[k].at).toLocaleString()) + (st[k].missing && st[k].missing.length ? ` · missing: ${esc(st[k].missing.join(', '))}` : '') : '—'}</td></tr>`).join('')}
    <tr><td class="txt">Tickers loaded</td><td class="txt l">${D.universe.size}</td></tr><tr><td class="txt">Funds with holdings</td><td class="txt l">${Object.keys(D.hindex || {}).length}</td></tr></table>
    ${st.holdings && st.holdings.log ? `<details style="margin-top:8px"><summary class="small">Holdings run log</summary><table class="t small">${st.holdings.log.map(x => `<tr><td>${esc(x.t)}</td><td class="txt l ${x.ok ? 'up' : 'down'}">${x.ok ? `${esc(x.src)} · ${x.n} holdings · ${x.events} changes` : esc((x.err || []).join(' | '))}</td></tr>`).join('')}</table></details>` : ''}</div>
  <div class="card"><h2>Where the data comes from</h2><table class="t small">
    <tr><td class="txt l">Daily prices, NAVs, total return</td><td class="txt l">Yahoo via yfinance (free) · Tiingo if you add a key</td></tr>
    <tr><td class="txt l">Intraday 5-min bars</td><td class="txt l">Yahoo, every 15 min in market hours</td></tr>
    <tr><td class="txt l">Real-time quotes</td><td class="txt l">Finnhub free key (stocks/ETFs)</td></tr>
    <tr><td class="txt l">ETF holdings (full)</td><td class="txt l">Issuer files: State Street, Invesco, Vanguard, iShares, any CSV/XLSX link</td></tr>
    <tr><td class="txt l">Fund holdings (top 10), sectors, expense ratio</td><td class="txt l">Yahoo fund data</td></tr>
    <tr><td class="txt l">Treasury yields</td><td class="txt l">FRED (St. Louis Fed)</td></tr></table>
    <p class="tiny muted">Yahoo data is unofficial and meant for personal research. For anything client-facing, use a licensed feed (Tiingo, or your firm's FactSet) and get compliance approval.</p></div>
  </div></div>`;
  $('#sFhSave').onclick = () => { WS.settings.finnhub = $('#sFh').value.trim(); saveWS(false); D.quotes = {}; toast('Saved'); };
  $('#gSave').onclick = () => { Object.assign(g, { owner: $('#gOwner').value.trim(), repo: $('#gRepo').value.trim(), token: $('#gTok').value.trim(), auto: $('#gAuto').checked }); saveWS(false); toast('Saved'); };
  $('#gPull').onclick = async () => { await GH.pull(); };
  $('#gPush').onclick = async () => { await GH.push(); };
  $$('#sTheme button').forEach(b => b.onclick = () => { WS.settings.theme = b.dataset.k; saveWS(false); applyTheme(); vSettings(); });
  $('#sExp').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(GH.payload(), null, 1)], { type: 'application/json' })); a.download = 'dmwp-research-workspace.json'; a.click(); };
  $('#sImp').onchange = async e => { try { const js = JSON.parse(await e.target.files[0].text()); if (js.models) WS.models = js.models; if (js.watchlists) WS.watchlists = js.watchlists; if (js.holdingsTrack) WS.holdingsTrack = js.holdingsTrack; saveWS(); toast('Imported'); } catch (err) { toast('Could not read that file'); } };
  $('#sReset').onclick = async () => { if (await sure('Replace your models and watchlists with the samples?')) { const s = WS.settings; WS = JSON.parse(JSON.stringify(DEFAULT_WS)); WS.settings = s; saveWS(); toast('Reset'); } };
}
function applyTheme() { document.documentElement.dataset.theme = WS.settings.theme === 'dark' ? 'dark' : 'light'; }
