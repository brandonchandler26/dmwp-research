/* ===== DMWP Research — boot + router ===== */
const VIEWS = { markets: vMarkets, watch: vWatch, chart: vChart, models: vModels, funds: vFunds, changes: vChanges, settings: vSettings };
async function route() {
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  const view = VIEWS[parts[0]] ? parts[0] : 'markets';
  $$('nav a[data-v]').forEach(a => a.classList.toggle('on', a.dataset.v === view));
  QW.clear();
  window.scrollTo(0, 0);
  try { await VIEWS[view](decodeURIComponent(parts.slice(1).join('/') || '')); }
  catch (e) { console.error(e); main().innerHTML = `<div class="notice warn">Something went wrong drawing this page: ${esc(e.message)}</div>`; }
}
function setupSearch() {
  const inp = $('#gsearch'), dd = $('#gdd');
  const pick = t => { inp.value = ''; dd.classList.add('hide'); const tp = typeOf(t); nav((tp === 'MUTUALFUND' ? '#/funds/' : '#/chart/') + encodeURIComponent(t)); };
  inp.oninput = () => {
    const q = inp.value.trim().toUpperCase(); if (!q) { dd.classList.add('hide'); return; }
    const pool = [...new Set([...D.universe, ...Object.keys(D.meta)])];
    const hits = pool.filter(t => t.includes(q) || (nameOf(t) || '').toUpperCase().includes(q)).sort((a, b) => (a.startsWith(q) ? 0 : 1) - (b.startsWith(q) ? 0 : 1) || a.length - b.length).slice(0, 10);
    dd.innerHTML = (hits.includes(q) ? '' : `<div data-t="${esc(q)}"><b>${esc(q)}</b><span class="muted small">open</span></div>`) + hits.map(t => `<div data-t="${esc(t)}"><b>${esc(t)}</b><span class="muted small">${esc(nameOf(t))}</span></div>`).join('');
    dd.classList.remove('hide');
    $$('div[data-t]', dd).forEach(d => d.onmousedown = e => { e.preventDefault(); pick(d.dataset.t); });
  };
  inp.onkeydown = e => { if (e.key === 'Enter' && inp.value.trim()) pick(inp.value.trim().toUpperCase()); if (e.key === 'Escape') { dd.classList.add('hide'); inp.blur(); } };
  inp.onblur = () => setTimeout(() => dd.classList.add('hide'), 150);
}
(async function boot() {
  applyTheme();
  setupSearch();
  await initData();
  if (GH.ok()) await GH.pull(true);
  const b = $('#modeBadge'); b.textContent = D.mode === 'demo' ? 'Demo data' : (WS.settings.finnhub ? 'Live' : 'Delayed'); b.classList.toggle('live', D.mode === 'live');
  window.addEventListener('hashchange', route);
  route();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) QW.tick(); });
})();
