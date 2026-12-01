/* ===== Filings & events =====
   The robot's daily events file (FMP): 8-Ks and 13D/13G stakes in tracked names (watchlists, models, researched stocks,
   top holdings of tracked funds), M&A, newest earnings-call transcripts, market news, index membership changes, and
   ticker changes / delistings — with a warning when one of them hits something you track. */
async function vEvents(tab) {
  tab = ['filings', 'stakes', 'deals', 'transcripts', 'news', 'index', 'tickers'].includes(tab) ? tab : 'filings';
  main().innerHTML = '<h1>Filings &amp; events</h1><p class="muted small">Loading…</p>';
  const [E, IX] = await Promise.all([dataFile('data/market/events.json'), dataFile('data/market/indexes.json')]);
  if (!E) { main().innerHTML = '<h1>Filings &amp; events</h1><div class="notice">The data robot hasn\'t built this yet — it runs with the daily data. Tap ↻ Fresh data after the close, or check back tomorrow.</div>'; return; }
  const tk = t => t ? `<a class="tk" href="#/company/${encodeURIComponent(t)}">${esc(t)}</a>` : '—';
  const lnk = (u, l) => u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(l)}</a>` : esc(l);
  const star = r => r.tracked ? ' <span class="badge" style="color:#8A5A00;background:#FBF0D9">tracked</span>' : '';
  const warn = (E.trackedChanged || []).length ? `<div class="notice warn"><b>Heads up:</b> ${E.trackedChanged.map(r => r.new ? `${esc(r.old)} changed its ticker to <b>${esc(r.new)}</b> (${esc(r.d)})` : `${esc(r.t)} delisted (${esc(r.d)})`).join('; ')}. Update any watchlist or model that uses the old symbol.</div>` : '';
  const tabs = [['filings', '8-K filings'], ['stakes', '13D / 13G stakes'], ['deals', 'M&A'], ['transcripts', 'Call transcripts'], ['news', 'Market news'], ['index', 'Index changes'], ['tickers', 'Ticker changes']];
  main().innerHTML = `<div class="row between"><h1>Filings &amp; events</h1><span class="small muted">FMP · updated ${esc(String(E.at || '').slice(0, 16).replace('T', ' '))} UTC · ${E.tracked || 0} tracked names</span></div>
    ${warn}<div class="row" style="margin:6px 0 10px;flex-wrap:wrap">${segHTML('evTab', tabs, tab)}</div><div id="evBody"></div>`;
  const draw = k => {
    const B = $('#evBody');
    if (k === 'filings') B.innerHTML = `<div class="card"><h2>8-K filings by tracked companies <span class="tiny muted">last 3 weeks · material events: earnings, deals, executive changes</span></h2>${tbl(['Filed', '*Ticker', '*Filing', 'Financials'], (E.eightK || []).map(r => tr([esc(r.d), L(tk(r.t)), L(lnk(r.url, 'Open 8-K')), r.fin ? 'yes' : ''])), 'No 8-Ks from tracked companies in the last 3 weeks.')}</div>`;
    if (k === 'stakes') B.innerHTML = `<div class="card"><h2>5%+ ownership filings <span class="tiny muted">13D = activist intent · 13G = passive · last 3 weeks, market-wide</span></h2>${tbl(['Filed', '*Ticker', '*Form', '*Filing'], (E.stakes || []).map(r => tr([esc(r.d), L(tk(r.t) + star(r)), L(esc(r.form)), L(lnk(r.url, 'Open'))])), 'None.')}</div>`;
    if (k === 'deals') B.innerHTML = `<div class="card"><h2>Mergers &amp; acquisitions <span class="tiny muted">latest SEC deal filings</span></h2>${tbl(['Date', '*Acquirer', '*Target', '*Filing'], (E.mna || []).map(r => tr([esc(r.d || ''), L(tk(r.t) + ' ' + esc(r.name || '') + star(r)), L(r.targetT ? tk(r.targetT) + ' ' + esc(r.target || '') : esc(r.target || '')), L(lnk(r.url, 'Open'))])), 'None.')}</div>`;
    if (k === 'transcripts') B.innerHTML = `<div class="card"><h2>Newest earnings-call transcripts <span class="tiny muted">U.S. tickers; open a company to read it</span></h2>${tbl(['Date', '*Ticker', '*Quarter'], (E.transcripts || []).sort((a, b) => (b.tracked - a.tracked) || String(b.d).localeCompare(String(a.d))).map(r => tr([esc(r.d || ''), L(tk(r.t) + star(r)), L(esc(r.p))])), 'None.')}</div>`;
    if (k === 'news') B.innerHTML = `<div class="card"><h2>Market news</h2>${(E.news || []).map(n => `<div style="padding:7px 0;border-bottom:1px solid var(--line)">${lnk(n.url, n.title || '')}<div class="tiny muted">${esc(n.site || '')} · ${esc(n.d || '')}</div></div>`).join('') || '<p class="muted small">None.</p>'}</div>`;
    if (k === 'index') {
      const ch = (rows, n) => tbl(['Date', '*Added', '*Removed', '*Reason'], (rows || []).slice(0, n).map(r => tr([esc(r.date), L(r.addedTicker ? tk(r.addedTicker) + ' <span class="tiny muted">' + esc(r.addedSecurity || '') + '</span>' : '—'), L(r.removedTicker ? esc(r.removedTicker) + ' <span class="tiny muted">' + esc(r.removedSecurity || '') + '</span>' : '—'), L('<span class="tiny">' + esc(String(r.reason || '').slice(0, 160)) + '</span>')])), 'None.');
      B.innerHTML = `<div class="card"><h2>S&amp;P 500 changes</h2>${ch(IX && IX.sp500Changes, 40)}</div><div class="card"><h2>Nasdaq-100 changes</h2>${ch(E.nasdaq100Changes, 40)}</div><div class="card"><h2>Dow Jones changes</h2>${ch(E.dow30Changes, 40)}</div>`;
    }
    if (k === 'tickers') B.innerHTML = `<div class="grid g2"><div class="card"><h2>Ticker changes</h2>${tbl(['Date', '*Old', '*New', '*Company'], (E.symbolChanges || []).slice(0, 80).map(r => tr([esc(r.d || ''), L(esc(r.old) + star(r)), L(tk(r.new)), L(esc(r.name || ''))])), 'None.')}</div>
      <div class="card"><h2>Delistings</h2>${tbl(['Date', '*Ticker', '*Company', '*Exchange'], (E.delisted || []).slice(0, 80).map(r => tr([esc(r.d || ''), L(esc(r.t) + star(r)), L(esc(r.name || '')), L(esc(r.ex || ''))])), 'None.')}</div></div>`;
  };
  wireSeg('evTab', k => { history.replaceState(null, '', '#/events/' + k); draw(k); });
  draw(tab);
}
