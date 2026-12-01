/* ===== DMWP Research — boot + router ===== */
const VIEWS = { overnight: vOvernight, report: vReport, bonds: vBonds, markets: vMarkets, watch: vWatch, chart: vChart, models: vModels, funds: vFunds, changes: vChanges, settings: vSettings, alerts: vAlerts, history: vHistory, company: vCompany, pulse: vPulse, economy: vEconomy, calendar: vCalendar, screener: vScreener, smart: vSmart, mechanics: vMechanics, committee: vCommittee, events: vEvents, jeeves: vJeeves, methodology: vMethodology, setup: vSetup, more: vMore };
/* free edition: pages that have no free data source yet stay out of the menus (they return if this browser has an FMP key) */
const FREE_HIDE = ['screener', 'smart', 'company', 'calendar'];
function editionNav() {
  if (EDITION !== 'free') return;
  const hide = FMPX.on() ? [] : FREE_HIDE;
  $$('nav a[data-v]').forEach(a => { a.style.display = hide.includes(a.dataset.v) ? 'none' : ''; });
  if (!$('nav.side a[data-v="setup"]')) { const s = $('nav.side a[data-v="settings"]'); if (s) s.insertAdjacentHTML('beforebegin', '<a href="#/setup" data-v="setup"><span class="ic">✚</span>Setup &amp; keys</a>'); }
}
async function route() {
  editionNav();
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  const blocked = EDITION === 'free' && !FMPX.on() && FREE_HIDE.includes(parts[0]);
  const view = VIEWS[parts[0]] && !blocked ? parts[0] : 'markets';
  $$('nav a[data-v]').forEach(a => a.classList.toggle('on', a.dataset.v === (view === 'report' ? 'models' : view === 'pulse' ? 'markets' : view)));
  QW.clear();
  window.scrollTo(0, 0);
  try { await VIEWS[view](decodeURIComponent(parts.slice(1).join('/') || '')); }
  catch (e) { console.error(e); main().innerHTML = `<div class="notice warn">Something went wrong drawing this page: ${esc(e.message)}</div>`; }
}
/* "Get fresh data" (header ↻): drop every quote, bar and robot file cached in this browser and redraw from live FMP;
   then ask the robot (GitHub Actions, repository_dispatch "refresh") to pull a fresh round right away instead of waiting
   on GitHub's unreliable schedule. After the close, if today's closing prices aren't in yet, also start the daily run.
   When the robot's quotes file changes, the page redraws again. Outside market hours this brings the latest quote. */
const FRESH = { busy: false };
function flushData() {
  D.qboard = null; D.quotes = {}; D.intra = {}; for (const k of Object.keys(D.cache)) delete D.cache[k];
  for (const k of Object.keys(STATS)) delete STATS[k];
  FMPX._c.clear();
  if (typeof AIC_CACHE !== 'undefined') for (const k of Object.keys(AIC_CACHE)) delete AIC_CACHE[k];
}
async function robotAt() {
  try { const q = dataRepo() ? await GH.raw('data/quotes.json') : await (await fetch('data/quotes.json?r=' + Date.now(), { cache: 'no-store' })).json(); return q && q.at; } catch (e) { return null; }
}
function needDaily() {
  const e = etParts(Date.now() / 1000), wd = new Date(e.date + 'T12:00:00Z').getUTCDay();
  if (wd < 1 || wd > 5 || e.min < 990) return false;
  const s = D.cache.SPY; return !s || !s.d || s.d[s.d.length - 1] < e.date;
}
async function freshData() {
  const btn = $('#freshBtn');
  if (FRESH.busy) return toast('Already getting fresh data — the robot is still running.');
  FRESH.busy = true; btn && btn.classList.add('spin');
  const daily = needDaily();   // read before the flush clears SPY
  try {
    flushData(); await route();
    if (D.mode !== 'live' || !GH.ok()) { toast((FMPX.on() ? 'Live quotes refreshed.' : 'Refreshed.') + (D.mode === 'live' ? ' Add a GitHub token in Settings to also restart the data robot.' : ''), 4500); return; }
    const before = await robotAt();
    await GH.event('refresh'); if (daily) await GH.event('refresh-daily');
    toast(`${FMPX.on() ? 'Live quotes refreshed. ' : ''}Data robot started${daily ? ' (quotes + today\'s closing prices)' : ''} — this page updates when it finishes, usually 2–5 minutes.`, 6000);
    for (let i = 0; i < 30; i++) {   // up to ~10 minutes
      await new Promise(r => setTimeout(r, 20000));
      const at = await robotAt();
      if (at && at !== before) { flushData(); await route(); toast('Robot data updated ✓', 3500); return; }
    }
    toast('The robot hasn\'t finished yet — check back in a few minutes.', 5000);
  } catch (e) { console.error(e); toast('Couldn\'t start the data robot: ' + e.message, 6000); }
  finally { FRESH.busy = false; btn && btn.classList.remove('spin'); }
}

function setupSearch() {
  const inp = $('#gsearch'), dd = $('#gdd');
  const pick = t => { inp.value = ''; dd.classList.add('hide'); if (looksCusip(t)) return nav('#/bonds/' + t); const tp = typeOf(t); nav((tp === 'MUTUALFUND' ? '#/funds/' : '#/chart/') + encodeURIComponent(t)); };
  inp.oninput = () => {
    const q = inp.value.trim().toUpperCase(); if (!q) { dd.classList.add('hide'); return; }
    const pool = [...new Set([...D.universe, ...Object.keys(D.meta)])];
    const hits = pool.filter(t => t.includes(q) || (nameOf(t) || '').toUpperCase().includes(q)).sort((a, b) => (a.startsWith(q) ? 0 : 1) - (b.startsWith(q) ? 0 : 1) || a.length - b.length).slice(0, 10);
    dd.innerHTML = (hits.includes(q) ? '' : `<div data-t="${esc(q)}"><b>${esc(q)}</b><span class="muted small">open</span></div>`) + hits.map(t => `<div data-t="${esc(t)}"><b>${esc(t)}</b><span class="muted small">${esc(nameOf(t))}</span></div>`).join('');
    dd.classList.remove('hide');
    $$('div[data-t]', dd).forEach(d => d.onmousedown = e => { e.preventDefault(); pick(d.dataset.t); });
    if (hits.length < 3 && (WS.settings.finnhub || WS.settings.fmp)) remote(q);
  };
  const remote = debounce(async q => {
    const res = await OD.search(q); if (inp.value.trim().toUpperCase() !== q || !res.length) return;
    const have = new Set($$('div[data-t]', dd).map(d => d.dataset.t));
    dd.insertAdjacentHTML('beforeend', res.filter(r => !have.has(r.t)).map(r => `<div data-t="${esc(r.t)}"><b>${esc(r.t)}</b><span class="muted small">${esc(r.nm)}</span></div>`).join(''));
    $$('div[data-t]', dd).forEach(d => d.onmousedown = e => { e.preventDefault(); pick(d.dataset.t); });
  }, 350);
  inp.onkeydown = e => { if (e.key === 'Enter' && inp.value.trim()) pick(inp.value.trim().toUpperCase()); if (e.key === 'Escape') { dd.classList.add('hide'); inp.blur(); } };
  inp.onblur = () => setTimeout(() => dd.classList.add('hide'), 150);
}
(async function boot() {
  applyTheme();
  setupSearch();
  await initData();
  if (EDITION === 'free' && (!freeConfigured() || D.mode !== 'live')) { freeGate(freeConfigured() ? 'wait' : undefined); return; }   // no sample data in the free edition
  if (GH.ok()) await GH.pull(true);
  syncDot();
  // re-sync when the app comes back to the foreground (picks up edits made on the other device)
  document.addEventListener('visibilitychange', () => { if (!document.hidden && GH.ok()) GH.pull(true).then(() => { syncDot(); }); });
  if (D.mode === 'live' && GH.ok()) {
    // tickers loaded on demand after the last Pages deploy
    try { const r = await fetch(`https://api.github.com/repos/${WS.settings.gh.owner}/${WS.settings.gh.repo}/contents/data/ondemand?ref=${WS.settings.gh.branch || 'main'}`, { cache: 'no-store', headers: { Authorization: `Bearer ${WS.settings.gh.token}` } }); if (r.ok) (await r.json()).forEach(f => { const t = f.name.replace(/\.json$/, '').replace(/^_/, '^'); if (!D.universe.has(t)) OD.known[t] = true; }); } catch (e) { }
  }
  const b = $('#modeBadge'); b.textContent = D.mode === 'demo' ? 'Demo data' : (WS.settings.fmp || WS.settings.finnhub ? 'Live' : 'Delayed'); b.classList.toggle('live', D.mode === 'live');
  { const h = (D.status || {}).health;
    // robot files this browser replaces with live data don't need a warning: quotes, futures and pulse come live from FMP
    // with a key here; the Hyperliquid page always loads live
    const live = p => /Hyperliquid/.test(p) || (FMPX.on() && /Intraday quotes|Futures board|Market pulse/.test(p));
    const probs = h && !h.ok ? (h.problems || []).filter(p => !live(p)) : [];
    if (probs.length) { b.textContent = 'Check data'; b.classList.remove('live'); b.classList.add('warn'); b.style.cursor = 'pointer'; b.title = probs.join('\n'); b.onclick = () => nav('#/settings'); } }
  window.addEventListener('hashchange', route);
  { const fb = $('#freshBtn'); if (fb) fb.onclick = freshData; }
  TK.start();
  route();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) QW.tick(); });
})();

/* 👁 show/hide on every key or token field (any input type=password), wherever it appears */
function addEyes(root) {
  (root.querySelectorAll ? root : document).querySelectorAll('input[type=password]:not([data-eye])').forEach(inp => {
    inp.dataset.eye = '1'; inp.setAttribute('autocapitalize', 'off'); inp.setAttribute('autocorrect', 'off'); inp.spellcheck = false;
    const w = document.createElement('span'); w.className = 'pwwrap'; inp.parentNode.insertBefore(w, inp); w.appendChild(inp);
    const b = document.createElement('button'); b.type = 'button'; b.className = 'pweye'; b.title = 'Show / hide'; b.setAttribute('aria-label', 'Show or hide what you typed');
    const icon = () => { b.textContent = inp.type === 'password' ? '👁' : '🙈'; }; icon();
    b.onclick = e => { e.preventDefault(); inp.type = inp.type === 'password' ? 'text' : 'password'; icon(); inp.focus(); };
    w.appendChild(b);
  });
}
new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1) addEyes(n.matches && n.matches('input[type=password]') ? n.parentNode : n); }))).observe(document.documentElement, { childList: true, subtree: true });
