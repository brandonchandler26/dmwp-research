/* ===== Free edition: setup guide (#/setup) =====
   Each person runs their own copy: their own private GitHub repo, their own free API keys (stored as that repo's
   secrets), their own data robot. This page walks through it and checks each step live. */
const FREE_TEMPLATE = 'brandonchandler26/dmwp-research-free';
async function vSetup() {
  const g = WS.settings.gh || {};
  const repoUrl = g.owner && g.repo ? `https://github.com/${g.owner}/${g.repo}` : null;
  const step = (n, title, body, id) => `<div class="card" ${id ? `id="${id}"` : ''}><div class="row" style="gap:10px;align-items:flex-start"><div style="min-width:30px;height:30px;border-radius:15px;background:var(--accent);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700">${n}</div><div style="flex:1"><h2 style="margin:4px 0 6px">${title}</h2>${body}</div></div></div>`;
  const link = (u, l) => `<a href="${u}" target="_blank" rel="noopener">${l}</a>`;
  main().innerHTML = `<h1>Set up your free edition</h1>
    <p class="small">About 15 minutes, once. You'll make your own private copy of the tool on GitHub, give its data robot your own free API keys, and connect this page to it. Your data and keys stay in <b>your</b> account — nothing is shared with anyone else.</p>
    <div id="suStatus" class="notice" style="margin-bottom:12px">Checking your setup…</div>
    ${step(1, 'Make your own copy (GitHub)', `<p class="small">Free GitHub account: ${link('https://github.com/signup', 'github.com/signup')} (skip if you have one).</p>
      <p class="small">Then open ${link(`https://github.com/${FREE_TEMPLATE}/generate`, '<b>Use this template → Create a new repository</b>')}: name it <code>dmwp-research</code>, choose <b>Private</b>, click <b>Create repository</b>.</p>`)}
    ${step(2, 'Get your free API keys', `<table class="t nosort wrapt"><tr><th class="l">Provider</th><th class="l">What it powers</th><th class="l">Get the key</th></tr>
      <tr><td class="txt l"><b>Tiingo</b> <span class="tiny up">required</span></td><td class="txt l small">Daily prices &amp; total returns for stocks, ETFs and mutual funds</td><td class="txt l small">${link('https://www.tiingo.com/account/api/token', 'tiingo.com → Account → API → Token')} (sign up free first)</td></tr>
      <tr><td class="txt l"><b>Finnhub</b> <span class="tiny">recommended</span></td><td class="txt l small">Real-time quotes, ticker search, earnings calendar</td><td class="txt l small">${link('https://finnhub.io/register', 'finnhub.io/register')} → the key is on your dashboard</td></tr>
      <tr><td class="txt l"><b>FRED, Treasury, CFTC, Cboe, SEC</b></td><td class="txt l small">Economy, yields, futures positioning, put/call</td><td class="txt l small">No key needed — public data</td></tr>
      <tr><td class="txt l"><b>Yahoo Finance</b></td><td class="txt l small">Indexes, futures, VIX family, backup prices</td><td class="txt l small">No key needed</td></tr></table>
      <p class="tiny muted">Optional upgrades, any time: an FMP key (fund holdings, research, screener — paid) or a Massive options key (dealer gamma). Free plans are for your own personal use; don't share your keys.</p>`)}
    ${step(3, 'Give the keys to your robot', `<p class="small">In your new repo: <b>Settings → Secrets and variables → Actions → New repository secret</b>${repoUrl ? ` (${link(repoUrl + '/settings/secrets/actions', 'open it')})` : ''}. Add each one exactly as named:</p>
      <table class="t nosort wrapt"><tr><th class="l">Name</th><th class="l">Secret</th></tr><tr><td class="txt l"><code>TIINGO_API_KEY</code></td><td class="txt l small">your Tiingo token</td></tr><tr><td class="txt l"><code>FINNHUB_API_KEY</code></td><td class="txt l small">your Finnhub key</td></tr></table>`)}
    ${step(4, 'Turn the robot on', `<p class="small">Open the <b>Actions</b> tab${repoUrl ? ` (${link(repoUrl + '/actions', 'open it')})` : ''} → click <b>"I understand my workflows, go ahead and enable them"</b>. Then click <b>Daily data</b> → <b>Run workflow</b>, and the same for <b>Market mechanics</b>. The first run takes 10–20 minutes; after that it runs by itself every weekday.</p>`)}
    ${step(5, 'Make a GitHub token for this page', `<p class="small">${link('https://github.com/settings/personal-access-tokens/new', '<b>GitHub → Settings → Developer settings → Fine-grained tokens → Generate new token</b>')}:</p>
      <ul class="small"><li>Name: <i>DMWP Research</i> · Expiration: 1 year</li><li>Repository access: <b>Only select repositories</b> → your copy</li><li>Permissions → Repository → <b>Contents: Read and write</b></li><li>Generate, then copy the token (starts with <code>github_pat_</code>)</li></ul>`)}
    ${step(6, 'Connect this page', `<div class="grid g2"><input class="in" id="suOwner" placeholder="your GitHub username" value="${esc(g.owner || '')}" autocapitalize="off" autocorrect="off" spellcheck="false"><input class="in" id="suRepo" placeholder="repo name, e.g. dmwp-research" value="${esc(g.repo || '')}" autocapitalize="off" autocorrect="off" spellcheck="false"></div>
      <div class="row" style="margin-top:8px"><input class="in" id="suTok" type="password" placeholder="github_pat_…" value="${esc(g.token || '')}" style="flex:1" autocapitalize="off" autocorrect="off" spellcheck="false"><button class="btn pri" id="suSave">Connect</button></div>
      <p class="tiny muted">Stored only in this browser. Do this once on each device (phone and computer) — your models and watchlists then sync through your repo.</p>`)}
    ${step(7, 'Live quotes on this device', `<div class="row"><input class="in" id="suFh" type="password" placeholder="Finnhub key" value="${esc(WS.settings.finnhub || '')}" style="flex:1"><button class="btn pri" id="suFhSave">Save</button></div><p class="tiny muted">The same Finnhub key as step 3. Real-time quotes and ticker search in this browser.</p>`)}
    <div class="card wrapt"><h2>What the free edition includes</h2>${tbl(['*Feature', '*Free source', '*Status'], [
      ['Prices, charts, total returns, calendar-year returns, risk stats', 'Tiingo (your key), Yahoo backup', 'Full, end of day'], ['Real-time quotes, search', 'Finnhub (your key)', 'Stocks & ETFs'],
      ['Models, composites, back-tests, benchmarks, model watchlists', 'Computed from prices', 'Full'], ['Watchlists, alerts, fund comparison', 'Computed', 'Full'],
      ['Economy (GDP, jobs, inflation, rates, credit spreads)', 'FRED (public)', 'Full'], ['Treasury yield curve, implied yields', 'FRED / Treasury (public)', 'Full'],
      ['Markets: world indexes, futures, FX, crypto, sectors', 'Yahoo Finance', 'Full, end of day'],
      ['Market mechanics: VIX curve, vol-control, CTA levels, breadth & drill-downs, put/call, COT, calendar flows, gaps', 'Yahoo, Cboe, CFTC (public), Finnhub', 'Full'],
      ['ETF holdings & daily changes', 'Issuer files where published', 'Partial'], ['Bonds & CDs by CUSIP', 'TreasuryDirect, OpenFIGI', 'Full'],
      ['Company research, screener, Congress/13F/insiders, transcripts', '—', 'Add an FMP key to unlock'], ['Dealer gamma (options)', 'Massive (your key)', 'Optional']].map(r => tr(r.map((c, i) => i ? { l: 1, h: esc(c) } : esc(c)))))}</div>`;
  $('#suSave').onclick = async () => {
    WS.settings.gh = Object.assign(WS.settings.gh || {}, { owner: $('#suOwner').value.trim().toLowerCase(), repo: $('#suRepo').value.trim().toLowerCase(), token: $('#suTok').value.trim(), branch: 'main', auto: true });
    saveWS(false); toast('Connecting…'); setTimeout(() => location.reload(), 600);
  };
  $('#suFhSave').onclick = () => { WS.settings.finnhub = $('#suFh').value.trim(); saveWS(false); D.quotes = {}; toast('Saved'); };
  // live checks
  const st = $('#suStatus'), out = [];
  const ok = (b, msg) => out.push(`<div>${b ? '<span class="up">✓</span>' : '<span class="down">✕</span>'} ${msg}</div>`);
  if (!g.owner || !g.repo || !g.token) { st.innerHTML = 'Not connected yet — start with step 1 (or step 6 if your copy is ready).'; return; }
  let repoOk = false;
  try { const r = await fetch(`https://api.github.com/repos/${g.owner}/${g.repo}`, { headers: { Authorization: `Bearer ${g.token}` } }); const j = await r.json(); repoOk = r.ok; ok(r.ok, r.ok ? `Connected to <b>${esc(j.full_name)}</b> (${j.private ? 'private' : '<span class="down">public — make it private in repo Settings</span>'})` : `Can't reach ${esc(g.owner)}/${esc(g.repo)} with this token (${r.status})`); } catch (e) { ok(false, 'GitHub not reachable'); }
  if (repoOk) {
    const keys = await getJSON('data/status/keys.json').catch(() => null);
    if (keys) { const k = keys.keys || keys; ok(!!k.tiingo, `Robot sees your Tiingo key${k.tiingo ? '' : ' — add <code>TIINGO_API_KEY</code> (step 3)'}`); ok(!!k.finnhub, `Robot sees your Finnhub key${k.finnhub ? '' : ' — add <code>FINNHUB_API_KEY</code> (step 3)'}`); }
    else ok(false, 'The robot hasn\'t run yet — step 4');
    const pr = await getJSON('data/status/prices.json').catch(() => null);
    ok(!!pr, pr ? `Prices updated ${esc(new Date(pr.at).toLocaleString())} (${pr.ok ?? '?'} tickers)` : 'No price data yet — the first Daily data run fills it in');
    ok(D.mode === 'live', D.mode === 'live' ? 'This page is reading your data' : 'This page is still in demo mode — reload after the first robot run');
  }
  ok(!!WS.settings.finnhub, WS.settings.finnhub ? 'Live quotes on in this browser' : 'Live quotes off in this browser (step 7)');
  st.innerHTML = out.join('');
}
