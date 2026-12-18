/* ---------- Side-by-side model comparison report (#/report/compare) ----------
   Opened from Compare models › "Click Report". Same look as the single-model report, but every section shows the
   selected models next to each other, with a difference column against a base model (default: the first selected).
   All models run on one common window (runModels), so the numbers are directly comparable. */
const CMPR_SECTIONS = [['glance', 'Changes at a glance'], ['stats', 'Key statistics'], ['growth', 'Growth chart'], ['holdings', 'Holdings side by side'], ['calendar', 'Calendar-year returns'], ['asset', 'Asset allocation'], ['sector', 'Sector exposure'], ['top', 'Look-through holdings'], ['risk', 'Risk statistics'], ['stress', 'Stress tests'], ['disc', 'Disclosures']];
const CMPR_BADGE = { ADDED: ['b-NEW', 'Added'], REMOVED: ['b-EXIT', 'Removed'], UP: ['b-ADD', 'Increased'], DOWN: ['b-TRIM', 'Decreased'] };
async function vCmpReport() {
  const ids = LS.get('dmwp:cmpSel', WS.models.slice(0, 3).map(m => m.id));
  const all = ids.map(id => WS.models.find(m => m.id === id)).filter(m => m && m.holdings.length);
  if (all.length < 2) { main().innerHTML = `<a class="small muted" href="#/models/compare">← Compare models</a><h1>Comparison report</h1><div class="card"><p class="muted">Pick at least two models on Compare models, then tap Click Report.</p></div>`; return; }
  const cfg = LS.get('dmwp:cmpreport', {});
  if (!cfg.order || cfg.order.length !== CMPR_SECTIONS.length) cfg.order = CMPR_SECTIONS.map(s => s[0]);
  cfg.on = Object.assign(Object.fromEntries(CMPR_SECTIONS.map(s => [s[0], true])), cfg.on || {});
  cfg.prepared = cfg.prepared ?? (LS.get('dmwp:report', {}).prepared || 'Brandon Chandler'); cfg.disc = cfg.disc ?? DEFAULT_DISC; cfg.accent = cfg.accent || '#D4AF37';
  cfg.per = cfg.per || LS.get('dmwp:mper', '5Y'); cfg.topN = +cfg.topN || 25;
  if (!all.some(m => m.id === cfg.base)) cfg.base = all[0].id;
  const save = () => LS.set('dmwp:cmpreport', cfg);
  const baseM = () => all.find(m => m.id === cfg.base);
  const ordered = () => [baseM(), ...all.filter(m => m.id !== cfg.base)];   // base model is always the first column
  main().innerHTML = `<div class="noprint"><a class="small muted" href="#/models/compare">← Compare models</a><h1 style="margin:4px 0 10px">Comparison report</h1>
    <div class="card"><div class="grid g3">
      <label class="small muted">Prepared by<br><input class="in" id="qPrep" value="${esc(cfg.prepared)}" style="width:100%"></label>
      <label class="small muted">Prepared for (optional)<br><input class="in" id="qFor" value="${esc(cfg.for || '')}" style="width:100%"></label>
      <label class="small muted">Compare against (base model)<br><select class="in" id="qBase" style="width:100%">${all.map(m => `<option value="${m.id}" ${m.id === cfg.base ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>
      <label class="small muted">Benchmark (blank = base model's)<br><input class="in" id="qBench" value="${esc(cfg.bench || '')}" placeholder="${esc(baseM().benchmark || 'SPY')}" style="width:100%;text-transform:uppercase"></label>
      <div class="row" style="align-items:flex-end"><label class="small muted">Period<br><select class="in" id="qPer">${PERIODS.map(([l]) => `<option ${l === cfg.per ? 'selected' : ''}>${l}</option>`).join('')}</select></label><label class="small muted">Look-through rows<br><input class="in" id="qTop" type="number" min="5" max="200" value="${cfg.topN}" style="width:80px"></label></div>
      <div class="row" style="align-items:flex-end"><label class="small muted">Accent ${swatch('qAccent', cfg.accent, 'Accent color')}</label><button class="btn pri" id="qPrint">Print / Save PDF</button></div></div>
    <p class="tiny muted" style="margin:8px 0 0">Comparing ${all.length} models: ${all.map(m => esc(m.name)).join(' · ')}. Change the selection on Compare models.</p>
    <h3 style="margin-top:12px">Pages &amp; order</h3><div id="qSecs"></div>
    <details style="margin-top:8px"><summary class="small">Disclosures text</summary><textarea class="in" id="qDisc" rows="6" style="font-family:var(--sans)">${esc(discText(cfg.disc))}</textarea></details></div></div>
    <div id="qDoc" class="report"><p class="muted" style="padding:16px">Building report…</p></div>`;
  const secs = () => { $('#qSecs').innerHTML = cfg.order.map((k, i) => `<div class="row" style="gap:6px;margin:3px 0"><label class="small" style="min-width:210px"><input type="checkbox" data-k="${k}" ${cfg.on[k] ? 'checked' : ''}> ${esc(CMPR_SECTIONS.find(s => s[0] === k)[1])}</label><button class="btn sm" data-up="${i}" ${i ? '' : 'disabled'}>↑</button><button class="btn sm" data-dn="${i}" ${i < cfg.order.length - 1 ? '' : 'disabled'}>↓</button></div>`).join('');
    $$('#qSecs input').forEach(c => c.onchange = () => { cfg.on[c.dataset.k] = c.checked; save(); build(); });
    $$('#qSecs [data-up]').forEach(b => b.onclick = () => { const i = +b.dataset.up; [cfg.order[i - 1], cfg.order[i]] = [cfg.order[i], cfg.order[i - 1]]; save(); secs(); build(); });
    $$('#qSecs [data-dn]').forEach(b => b.onclick = () => { const i = +b.dataset.dn; [cfg.order[i + 1], cfg.order[i]] = [cfg.order[i], cfg.order[i + 1]]; save(); secs(); build(); }); };
  $('#qPrep').oninput = e => { cfg.prepared = e.target.value; save(); $$('.qPrepOut').forEach(x => x.textContent = cfg.prepared); };
  $('#qFor').oninput = e => { cfg.for = e.target.value; save(); $$('.qForOut').forEach(x => x.textContent = cfg.for ? 'Prepared for ' + cfg.for : ''); };
  $('#qDisc').oninput = e => { cfg.disc = e.target.value; save(); const d = $('#qDiscOut'); if (d) d.textContent = discText(cfg.disc); };
  $('#qPer').onchange = e => { cfg.per = e.target.value; save(); build(); };
  $('#qBase').onchange = e => { cfg.base = e.target.value; save(); $('#qBench').placeholder = baseM().benchmark || 'SPY'; build(); };
  $('#qBench').onchange = e => { cfg.bench = e.target.value.trim().toUpperCase(); e.target.value = cfg.bench; save(); build(); };
  $('#qTop').onchange = e => { cfg.topN = Math.max(5, Math.min(200, +e.target.value || 25)); e.target.value = cfg.topN; save(); build(); };
  $('.noprint input[type=color]').oninput = e => { cfg.accent = e.target.value; e.target.parentElement.style.background = cfg.accent; save(); build(); };
  $('#qPrint').onclick = reportPrint;
  const benchStr = () => cfg.bench || baseM().benchmark || 'SPY';
  const need = [...new Set([...all.flatMap(m => allTickersDeep(m)), ...parseBlend(benchStr()).map(b => b.t).filter(t => !t.startsWith('@'))])].filter(pending);
  if (need.length) return loadPanel($('#qDoc'), need, () => vCmpReport());
  let seq = 0;
  const build = async () => {
    const my = ++seq, doc = $('#qDoc'); if (!doc) return; doc.innerHTML = '<p class="muted" style="padding:16px">Building report…</p>';
    const ms = ordered(), A = cfg.accent, init = 10000;
    const R = await runModels(ms, perVal(cfg.per), benchStr());
    if (my !== seq || !$('#qDoc')) return;
    if (R.error) { doc.innerHTML = `<p class="muted" style="padding:16px">${esc(R.error)}</p>`; return; }
    const runs = R.runs, n = runs.length, two = n === 2;
    const col = runs.map((r, k) => mColor('m:' + r.m.id, MC_PAL[k % MC_PAL.length]));
    const K = runs.map(r => riskStats(r.bt, R.bb, R.rf)), KB = riskStats(R.bb, R.bb, R.rf);
    const E = await Promise.all(runs.map(r => exposures(r.m.holdings))), EB = await exposures(R.bench.map(b => ({ t: b.t, w: b.w })));
    const LT = cfg.on.top || cfg.on.glance ? await Promise.all(runs.map(async r => { const box = document.createElement('div'); await holdingsMatrix(r.m, box); return box._rows || []; })) : runs.map(() => []);
    const st = cfg.on.stress ? await stressTable([...runs.map(r => ({ targets: scheduleOf(r.m), rebalance: r.m.rebalance, fee: r.m.fee, feeFreq: r.m.feeFreq })), { targets: Object.fromEntries(R.bench.map(b => [b.t, b.w])), rebalance: 'M' }], R.al) : [];
    if (my !== seq || !$('#qDoc')) return;
    const srcNote = cfg.on.disc ? await dataSourcesNote([...new Set([...runs.flatMap(r => allTickersDeep(r.m)), ...R.bench.map(b => b.t)])]) : '';
    if (my !== seq || !$('#qDoc')) return;
    const H = cmpHoldings(runs.map(r => r.m.holdings), 0);
    const ltNames = {}; LT.forEach(rows => rows.forEach(x => { const k = x.tk || x.nm; if (k && !ltNames[k]) ltNames[k] = x.nm; }));
    const HL = cmpHoldings(LT.map(rows => rows.map(x => ({ t: x.tk || x.nm, w: x.tot * 100 }))), 0);
    const bName = R.bench.map(b => b.t + (R.bench.length > 1 ? ' ' + b.w : '')).join(', ');
    // ---- table helpers ----
    const dot = c => `<span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${c};margin-right:5px;vertical-align:0"></span>`;
    const short = (s, n = 22) => s.length > n ? s.slice(0, n - 1) + '…' : s;
    const mHead = () => runs.map((r, k) => `<th title="${esc(r.m.name)}">${dot(col[k])}${esc(r.m.name)}</th>`).join('');
    const dHead = () => two ? `<th>Difference</th>` : runs.slice(1).map((r, k) => `<th title="${esc(r.m.name)} minus ${esc(runs[0].m.name)}">Δ ${esc(short(r.m.name))}</th>`).join('');
    const dCells = (v, df, dir) => runs.slice(1).map((r, k) => { const d = isNum(v[k + 1]) && isNum(v[0]) ? v[k + 1] - v[0] : null; return `<td class="${dir ? cls(isNum(d) ? d * dir : null) : ''}"><b>${isNum(d) ? df(d) : '—'}</b></td>`; }).join('');
    // rows: [label, values[], benchValue|undefined, formatter, diffFormatter|null, dir (1 higher is better, -1 lower is better, 0 neutral)]
    const grid = (rows, hasB) => `<div class="tbl-wrap"><table class="t"><tr><th class="l"></th>${mHead()}${hasB ? `<th class="muted">Benchmark</th>` : ''}${dHead()}</tr>${rows.map(([l, v, b, f, df, dir]) => `<tr><td class="txt l">${l}</td>${v.map(x => `<td>${typeof x === 'string' ? esc(x) : f(x)}</td>`).join('')}${hasB ? `<td class="muted">${b === undefined || b === null ? '' : typeof b === 'string' ? esc(b) : f(b)}</td>` : ''}${df ? dCells(v, df, dir) : runs.slice(1).map(() => '<td></td>').join('')}</tr>`).join('')}</table></div>`;
    const P = x => fmt.pct(x), Pu = x => fmt.pct(x, 2, false), X = x => fmt.x(x), dP = d => fmt.pp(d * 100, 2), dX = d => fmt.pp(d, 2);
    const sec = (title, body, note) => `<section class="rsec"><h2 style="color:#00205B;border-bottom:2px solid ${A};padding-bottom:4px">${esc(title)}</h2>${body}${note ? `<p class="tiny muted" style="margin-top:4px">${note}</p>` : ''}</section>`;
    const pctW = (o, s) => Object.fromEntries(Object.entries(o).map(([a, b]) => [a, s ? b / s : 0]));
    const expoGrid = (objs, objB, label) => {
      const keys = [...new Set([...objs.flatMap(Object.keys), ...Object.keys(objB)])].filter(k => objs.some(o => (o[k] || 0) > 0.0005) || (objB[k] || 0) > 0.0005).sort((a, b) => Math.max(...objs.map(o => o[b] || 0)) - Math.max(...objs.map(o => o[a] || 0)));
      const mx = Math.max(0.01, ...keys.flatMap(k => objs.map(o => o[k] || 0)));
      return `<div class="tbl-wrap"><table class="t"><tr><th class="l">${label}</th>${mHead()}<th class="muted">Benchmark</th>${dHead()}</tr>${keys.map(k => `<tr><td class="txt l">${esc(k)}</td>${objs.map((o, j) => `<td><div style="display:flex;align-items:center;gap:6px;justify-content:flex-end"><span style="display:inline-block;height:6px;width:${Math.round((o[k] || 0) / mx * 46)}px;background:${col[j]};border-radius:2px"></span>${fmt.w((o[k] || 0) * 100, 1)}</div></td>`).join('')}<td class="muted">${fmt.w((objB[k] || 0) * 100, 1)}</td>${dCells(objs.map(o => o[k] || 0), d => fmt.pp(d * 100, 1), 0)}</tr>`).join('')}</table></div>`;
    };
    const wCell = (w, st) => `<td>${w ? fmt.w(w, 2) : '<span class="muted">—</span>'}</td>`;
    const holdGrid = (Hx, names, rows) => `<div class="tbl-wrap"><table class="t"><tr><th class="l">Holding</th>${mHead()}${dHead()}</tr>${rows.map(x => `<tr><td class="txt l"><b>${esc(x.t.replace(/^@/, '◧ '))}</b> <span class="nm">${esc(short((names[x.t] || nameOf(x.t) || '').replace(/^Model: /, ''), 40))}</span></td>${x.w.map(w => wCell(w)).join('')}${x.d.slice(1).map((d, k) => { const s = x.st[k + 1], b = CMPR_BADGE[s]; return `<td class="${cls(d)}">${s ? `<b>${fmt.pp(d, 2)}</b> <span class="badge ${b[0]}">${b[1]}</span>` : '<span class="muted">—</span>'}</td>`; }).join('')}</tr>`).join('')}
      <tr class="tot"><td class="txt l">${Hx === H ? 'Positions' : 'Positions shown'}</td>${runs.map((r, k) => `<td>${Hx === H ? Hx.sum[k].n : rows.filter(x => x.w[k]).length}</td>`).join('')}${runs.slice(1).map((r, k) => `<td class="small">${Hx.sum[k + 1].added} added · ${Hx.sum[k + 1].removed} removed</td>`).join('')}</tr></table></div>`;
    const yrs = [...new Set([...Object.keys(R.calB), ...runs.flatMap(r => Object.keys(r.cal))])].sort().reverse().slice(0, 10);
    const thisY = String(new Date().getFullYear());
    const erOf = e => wavg(e, 'er', 'erCov');
    // compact grid for page 1: one column per change type, each cell ticker + change in pp (full weights are in Holdings side by side)
    const changeTable = j => {
      const kinds = ['ADDED', 'REMOVED', 'UP', 'DOWN'], tint = { ADDED: '#EAF6EE', REMOVED: '#FBECEA', UP: '#F3FAF5', DOWN: '#FDF4F1' };
      const L = Object.fromEntries(kinds.map(k => [k, H.rows.filter(x => x.st[j] === k).sort((p, q) => Math.abs(q.d[j]) - Math.abs(p.d[j]))]));
      const nr = Math.max(...kinds.map(k => L[k].length));
      if (!nr) return '<p class="small muted" style="margin-top:8px">No holdings changes — same funds at the same weights.</p>';
      const cell = (k, x) => x ? `<td class="txt l" style="background:${tint[k]}"><b>${esc(x.t.replace(/^@/, '◧ '))}</b> <span class="${cls(x.d[j])}" style="float:right">${fmt.pp(x.d[j], 2)}</span></td>` : '<td></td>';
      return `<div class="tbl-wrap" style="margin-top:10px"><table class="t cmpchg"><tr>${kinds.map(k => `<th class="l"><span class="badge ${CMPR_BADGE[k][0]}">${CMPR_BADGE[k][1]}</span> <span class="muted">${L[k].length}</span></th>`).join('')}</tr>
        ${Array.from({ length: nr }, (_, i) => `<tr>${kinds.map(k => cell(k, L[k][i])).join('')}</tr>`).join('')}
        <tr class="tot">${kinds.map(k => { const t = L[k].reduce((a, x) => a + x.d[j], 0); return `<td class="txt l">${L[k].length ? `Net <span class="${cls(t)}" style="float:right">${fmt.pp(t, 2)}</span>` : ''}</td>`; }).join('')}</tr></table></div>
        <p class="tiny muted" style="margin-top:4px">Change in percentage points of model weight. Full before/after weights are in Holdings side by side.</p>`;
    };
    const S = {
      glance: () => sec('Changes at a glance', runs.slice(1).map((r, k) => {
        const j = k + 1, s = H.sum[j], sl = HL.sum[j], b0 = runs[0];
        const list = st => H.rows.filter(x => x.st[j] === st);
        const kv = [['Holdings', `${s.n} vs ${H.sum[0].n}`], ['Holdings overlap', fmt.w(s.overlap, 1)], ['One-way turnover to switch', fmt.w(s.turnover, 1)], ['Look-through stock overlap', LT[0].length && LT[j].length ? fmt.w(sl.overlap, 1) : '—'],
          [isNum(r.sp.ann) && isNum(b0.sp.ann) ? 'Annualized return' : 'Total return', isNum(r.sp.ann) && isNum(b0.sp.ann) ? `<span class="${cls(r.sp.ann - b0.sp.ann)}">${dP(r.sp.ann - b0.sp.ann)} pp</span>` : `<span class="${cls(r.sp.R - b0.sp.R)}">${dP(r.sp.R - b0.sp.R)} pp</span>`], ['Volatility', `<span class="${cls(b0.sp.vol - r.sp.vol)}">${dP(r.sp.vol - b0.sp.vol)} pp</span>`], ['Sharpe ratio', `<span class="${cls(r.sp.sharpe - b0.sp.sharpe)}">${dX(r.sp.sharpe - b0.sp.sharpe)}</span>`], ['Max drawdown', `<span class="${cls(r.sp.mdd - b0.sp.mdd)}">${dP(r.sp.mdd - b0.sp.mdd)} pp</span>`],
          ['Expense ratio', isNum(erOf(E[j])) && isNum(erOf(E[0])) ? `<span class="${cls(erOf(E[0]) - erOf(E[j]))}">${fmt.pp(erOf(E[j]) - erOf(E[0]), 3)} pp</span>` : '—'], ['Stocks / bonds', `${fmt.w((E[j].asset.Stocks || 0) * 100, 0)} / ${fmt.w((E[j].asset.Bonds || 0) * 100, 0)} vs ${fmt.w((E[0].asset.Stocks || 0) * 100, 0)} / ${fmt.w((E[0].asset.Bonds || 0) * 100, 0)}`]];
        const fee = x => +x.m.fee ? (+x.m.fee).toFixed(2) + '%' : 'none';
        const feeNote = fee(r) !== fee(b0) ? `<p class="small" style="margin:6px 0;padding:6px 10px;background:#FFF6DB;border-left:3px solid ${A};border-radius:4px">⚠ Advisory fee differs: ${esc(fee(r))} here vs ${esc(fee(b0))} on ${esc(b0.m.name)}. The return differences below include that fee gap, not just the holdings change.</p>` : '';
        return `<h3 style="margin:10px 0 6px">${dot(col[j])}${esc(r.m.name)} <span class="muted small">vs ${esc(b0.m.name)}</span></h3>${feeNote}<div class="kv">${kv.map(([a, v]) => `<div>${a}<b>${v}</b></div>`).join('')}</div>
          ${changeTable(j)}`;
      }).join(''), 'Return and risk differences are back-tested over the report period. Overlap = sum of the smaller weight of each holding in both models; turnover = half the sum of all weight changes.'),
      stats: () => sec('Key statistics', grid([
        ['Total return', runs.map(r => r.sp.R), R.sb.R, P, dP, 1], ['Annualized return', runs.map(r => r.sp.ann), R.sb.ann, P, dP, 1], ['Volatility', runs.map(r => r.sp.vol), R.sb.vol, Pu, dP, -1],
        ['Sharpe ratio', runs.map(r => r.sp.sharpe), R.sb.sharpe, X, dX, 1], ['Sortino ratio', K.map(k => k.sortino), KB.sortino, X, dX, 1], ['Max drawdown', runs.map(r => r.sp.mdd), R.sb.mdd, P, dP, 1],
        ['Beta', runs.map(r => r.sp.beta), 1, X, dX, 0], ['Alpha (ann.)', K.map(k => k.alpha), null, P, dP, 1], ['Upside capture', runs.map(r => r.sp.upCap), null, X, dX, 1], ['Downside capture', runs.map(r => r.sp.dnCap), null, X, dX, -1],
        ['Tracking error', runs.map(r => r.sp.te), null, Pu, dP, 0], ['Weighted expense ratio', E.map(erOf), erOf(EB), v => isNum(v) ? v.toFixed(3) + '%' : '—', d => fmt.pp(d, 3), -1],
        ['Advisory fee', runs.map(r => r.m.fee ? (+r.m.fee).toFixed(2) + '%' : 'not deducted'), '', null, null], ['Rebalancing', runs.map(r => ({ M: 'Monthly', Q: 'Quarterly', A: 'Annually', N: 'None' })[r.m.rebalance || 'Q']), 'Monthly', null, null],
        ['Holdings', H.sum.map(s => s.n), R.bench.length, v => String(v), d => fmt.pp(d, 0), 0], ['Underlying positions', LT.map(x => x.length || null), null, v => isNum(v) ? String(v) : '—', d => fmt.pp(d, 0), 0],
      ], true), `Period ${esc(R.bb.dates[0])} – ${esc(R.bb.dates[R.bb.dates.length - 1])}, the same window for every model${R.al.limiter && R.i0 === 0 ? ` (start limited by ${esc(R.al.limiter)})` : ''}${R.full ? '' : ' — shorter than the period chosen'}. Benchmark: ${esc(bName)}. Beta, alpha, capture and tracking error are vs the benchmark. Risk-free: ${esc(R.rfSrc)}. Hypothetical back-test.`),
      growth: () => sec(`Growth of $${fmt.big(init)}`, `<div class="row" style="gap:12px;margin-bottom:4px">${runs.map((r, k) => `<span class="small">${dot(col[k])}${esc(r.m.name)} <b>$${Math.round(r.bt.val[r.bt.val.length - 1] * init).toLocaleString('en-US')}</b></span>`).join('')}<span class="small muted">${dot('#8A93A3')}Benchmark $${Math.round(R.bb.val[R.bb.val.length - 1] * init).toLocaleString('en-US')}</span></div><div id="qG" class="rchart" style="height:340px"></div>`),
      holdings: () => sec('Holdings side by side', holdGrid(H, {}, H.rows), `Model weights as entered (normalized to 100%). Sorted by the ${esc(runs[0].m.name)} weight; holdings only in the other model${two ? '' : 's'} are listed after. ◧ = model sleeve.`),
      calendar: () => sec('Calendar-year returns', `<div class="tbl-wrap"><table class="t"><tr><th class="l"></th>${yrs.map(y => `<th>${y}${y === thisY ? ' YTD' : ''}</th>`).join('')}</tr>${runs.map((r, k) => `<tr><td class="txt l">${dot(col[k])}${esc(short(r.m.name))}</td>${yrs.map(y => `<td>${fmt.pct(r.cal[y], 1)}</td>`).join('')}</tr>`).join('')}<tr><td class="txt l muted">Benchmark</td>${yrs.map(y => `<td class="muted">${fmt.pct(R.calB[y], 1)}</td>`).join('')}</tr>
        ${runs.slice(1).map(r => `<tr><td class="txt l"><b>${two ? 'Difference' : 'Δ ' + esc(short(r.m.name))}</b></td>${yrs.map(y => { const d = isNum(r.cal[y]) && isNum(runs[0].cal[y]) ? r.cal[y] - runs[0].cal[y] : null; return `<td class="${cls(d)}"><b>${isNum(d) ? fmt.pp(d * 100, 1) : '—'}</b></td>`; }).join('')}</tr>`).join('')}</table></div>`, `First and last years are partial when the window starts or ends mid-year. Differences in percentage points vs ${esc(runs[0].m.name)}.`),
      asset: () => sec('Asset allocation', expoGrid(E.map(e => e.asset), EB.asset, 'Asset class'), 'Look-through of current weights (sleeves expanded).'),
      sector: () => sec('Equity sector exposure', expoGrid(E.map(e => pctW(e.sector, e.asset.Stocks || 1)), pctW(EB.sector, EB.asset.Stocks || 1), 'Sector'), 'Share of each model\'s equity portion.'),
      top: () => { const rows = HL.rows.slice().sort((a, b) => b.max - a.max).slice(0, cfg.topN); return sec('Look-through holdings', holdGrid(HL, ltNames, rows), `Top ${rows.length} underlying positions by largest weight in any model, from fund holdings files (some funds report top holdings only). Shows how much the stock-level exposure actually changes.`); },
      risk: () => sec('Risk statistics', grid([['Volatility', K.map(k => k.vol), KB.vol, Pu, dP, -1], ['Downside deviation', K.map(k => k.dn), KB.dn, Pu, dP, -1], ['Max drawdown', runs.map(r => r.sp.mdd), R.sb.mdd, P, dP, 1], ['Worst month', K.map(k => k.worst), KB.worst, P, dP, 1], ['Best month', K.map(k => k.best), KB.best, P, dP, 1], ['Positive months', K.map(k => k.pos), KB.pos, Pu, dP, 1], ['Monthly VaR (95%)', K.map(k => k.var95), KB.var95, P, dP, 1], ['Correlation to benchmark', runs.map(r => r.sp.corr), 1, X, dX, 0]], true)),
      stress: () => sec('Historical stress tests', `<div class="tbl-wrap"><table class="t"><tr><th class="l">Scenario</th><th class="l">Dates</th>${mHead()}<th class="muted">Benchmark</th>${dHead()}</tr>${st.filter(s => s.res[0]).map(s => `<tr><td class="txt l">${esc(s.name)}</td><td class="txt l small">${s.a} – ${s.b}</td>${runs.map((r, k) => `<td class="${cls(s.res[k].R)}">${fmt.pct(s.res[k].R, 1)}</td>`).join('')}<td class="muted">${fmt.pct(s.res[n].R, 1)}</td>${dCells(s.res.slice(0, n).map(x => x.R), d => fmt.pp(d * 100, 1), 1)}</tr>`).join('')}</table></div>`, 'Scenarios start only where every model and the benchmark have history. Back-tested at each model\'s current weights (or its recorded versions).'),
      disc: () => sec('Important disclosures', `<p id="qDiscOut" class="small" style="white-space:pre-wrap;line-height:1.5">${esc(discText(cfg.disc))}</p><p class="small" style="line-height:1.5">${esc(srcNote)}</p>`),
    };
    doc.innerHTML = `<div class="rhead" style="background:#00205B;color:#fff;padding:18px 22px;border-bottom:4px solid ${A}"><div style="font-family:var(--serif);font-size:26px">BC Research</div></div>
      <div style="padding:16px 22px"><div class="row between"><div><div class="small muted">Model comparison report</div><h1 style="margin:2px 0">${runs.map(r => esc(r.m.name)).join(' <span class="muted" style="font-weight:400">vs</span> ')}</h1><div class="small qForOut">${cfg.for ? 'Prepared for ' + esc(cfg.for) : ''}</div></div><div class="small" style="text-align:right">Prepared by <b class="qPrepOut">${esc(cfg.prepared)}</b><br>${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}<br><span class="muted">${esc(cfg.per)} · ${esc(R.bb.dates[0])} – ${esc(R.bb.dates[R.bb.dates.length - 1])}</span></div></div>
      ${cfg.order.filter(x => cfg.on[x]).map(x => S[x]()).join('')}</div>`;
    doc._charts = [];
    if (cfg.on.growth && $('#qG')) (doc._charts[0] = new Chart($('#qG'))).set({ fixed: true, log: true, bg: '#FFFFFF', x: R.bb.dates, series: [...runs.map((r, k) => ({ name: r.m.name, y: r.bt.val.map(v => v * init), type: 'line', color: col[k] })), { name: 'Benchmark', y: R.bb.val.map(v => v * init), type: 'line', color: '#8A93A3', dash: [5, 4], width: 1.2 }], yfmt: usdK });
  };
  secs(); build();
}
