/* ===== "Ask about this page" =====
   A pill above the bottom bar on every page (except the ones that can hold personal data). It opens a sheet with a
   question box; the question goes to the same research agent as Ask Jeeves, with everything on screen preloaded:
   every visible table (p1…), every chart's series (read from the Chart objects, not the pixels), the model being viewed,
   and the page's visible text. The AI answers from that first and pulls more from FMP only when the screen isn't enough.
   Only on devices with an AI key; the work computer (AI off) never shows it. */

const PX = {
  // pages that never go to an AI: settings (keys, tokens), the date-of-death worksheet (names, estates), Jeeves (own box), free-edition setup, the More menu.
  // Any page can opt out with data-noai="page"; any section, column or cell with data-noai is left out of what's sent.
  BLOCK: ['settings', 'dod', 'jeeves', 'setup', 'more'],
  last: {},   // route -> last answer html, so closing and reopening the sheet keeps it
  view() { return (location.hash.replace(/^#\/?/, '').split('/')[0]) || 'markets'; },
  allowed() { const c = jvAiCfg(); return !c.off && jvAiOn().length > 0 && !PX.BLOCK.includes(PX.view()) && !document.querySelector('main [data-noai="page"]'); },

  /* ---------- what's on screen ---------- */
  visible(el) { if (!el || !el.isConnected || el.closest('[data-noai]')) return false; if (el.closest('details:not([open])') && !el.closest('summary')) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; },
  titleOf(el) {
    let n = el;
    for (let i = 0; i < 6 && n; i++) { n = n.parentElement; if (!n) break; const h = n.querySelector(':scope > h2, :scope > h3, :scope > .row h2, :scope > .row h3, :scope > b, :scope > summary'); if (h && h.textContent.trim()) return h.textContent.trim().replace(/\s+/g, ' ').slice(0, 80); }
    let p = el.previousElementSibling; for (let i = 0; i < 3 && p; i++, p = p.previousElementSibling) if (/^(H\d|B|P)$/.test(p.tagName) && p.textContent.trim()) return p.textContent.trim().replace(/\s+/g, ' ').slice(0, 80);
    return '';
  },
  table(tbl) {
    const rows = [...tbl.rows].filter(r => r.closest('table') === tbl && r.offsetParent !== null);
    const hr = rows.find(r => r.cells.length && [...r.cells].every(c => c.tagName === 'TH'));
    const txt = c => (c ? c.innerText : '').replace(/\s+/g, ' ').trim();
    let heads = hr ? [...hr.cells].map((c, i) => txt(c) || 'col' + (i + 1)) : null;
    const body = rows.filter(r => r !== hr && !(r.cells.length && [...r.cells].every(c => c.tagName === 'TH')));
    if (!heads) { const n = Math.max(0, ...body.map(r => r.cells.length)); heads = Array.from({ length: n }, (_, i) => 'col' + (i + 1)); }
    const seen = {}; heads = heads.map(h => { seen[h] = (seen[h] || 0) + 1; return seen[h] > 1 ? h + ' ' + seen[h] : h; });
    const skip = new Set(heads.map((h, i) => /^(my )?notes?$/i.test(h) ? i : -1).filter(i => i >= 0));   // your own free-text notes never go to an AI
    return body.map(r => { const o = {}; [...r.cells].forEach((c, i) => { if (skip.has(i) || c.closest('[data-noai]')) return; const v = txt(c); if (v !== '' && heads[i] != null) o[heads[i]] = v; }); return o; }).filter(o => Object.keys(o).length);
  },
  chart(box) {
    const ch = box.__chart, cfg = ch && ch.cfg; if (!cfg || !Array.isArray(cfg.x) || !cfg.x.length) return null;
    const series = [...(cfg.series || []), ...(cfg.overlays || [])].filter(s => s && (Array.isArray(s.y) || Array.isArray(s.c)));
    if (!series.length) return null;
    const n = cfg.x.length, keep = new Set();
    // thin long histories: ~240 evenly spaced points + the last 30 in full + each series' high and low
    const step = Math.max(1, Math.ceil(n / 240)); for (let i = 0; i < n; i += step) keep.add(i); for (let i = Math.max(0, n - 30); i < n; i++) keep.add(i); keep.add(0);
    series.forEach(s => { const y = s.y || s.c; let hi = -1, lo = -1; y.forEach((v, i) => { if (!isNum(v)) return; if (hi < 0 || v > y[hi]) hi = i; if (lo < 0 || v < y[lo]) lo = i; }); if (hi >= 0) keep.add(hi); if (lo >= 0) keep.add(lo); });
    const idx = [...keep].sort((a, b) => a - b);
    const names = series.map((s, j) => String(s.name || 'series ' + (j + 1)));
    const rows = idx.map(i => { const o = { x: cfg.x[i] }; series.forEach((s, j) => { const y = s.y || s.c; if (isNum(y[i])) o[names[j]] = +(+y[i]).toPrecision(8); if (s.o && isNum(s.o[i])) { o[names[j] + ' open'] = s.o[i]; o[names[j] + ' high'] = s.h[i]; o[names[j] + ' low'] = s.l[i]; } }); return o; });
    return { rows, note: `${n} points${idx.length < n ? `, thinned to ${idx.length} (even spacing + last 30 + highs/lows)` : ''}${cfg.log ? ', log scale' : ''}`, names };
  },
  collect() {
    const m = main(), ds = []; let k = 0;
    $$('[id^="px-p"]', m).forEach(e => e.removeAttribute('id'));
    const add = (label, rows, el, note) => { if (!rows || !rows.length) return; const id = 'p' + (++k); if (el) el.id = 'px-' + id; ds.push({ id, label: label || id, rows: rows.slice(0, 600), via: 'on screen' + (note ? ' · ' + note : ''), src: el ? 'px-' + id : null }); };
    // the thing being viewed, from app state (inputs aren't in the page text)
    const v = PX.view(), arg = decodeURIComponent(location.hash.replace(/^#\/?/, '').split('/').slice(1).join('/'));
    if (v === 'models' && !/^(compare|composite|test\/)/.test(arg)) {
      const mod = WS.models.find(x => x.id === (arg || LS.get('dmwp:lastM'))) || WS.models[0];
      if (mod) add(`Model being viewed: ${mod.name}`, (mod.holdings || (typeof compositeFlatten === 'function' && mod.comp ? compositeFlatten(mod.comp) : [])).map(h => ({ ticker: h.t, weightPct: h.w, name: nameOf(h.t) || '' })), null, `benchmark ${mod.benchmark || '—'}${mod.rebalance ? ', rebalance ' + mod.rebalance : ''}`);
    }
    for (const box of $$('.chartbox', m)) if (PX.visible(box)) { const c = PX.chart(box); if (c) add(`Chart: ${PX.titleOf(box) || c.names.join(' vs ')}`, c.rows, box, c.note); }
    for (const t of $$('table', m)) if (PX.visible(t) && !t.parentElement.closest('table')) add(`Table: ${PX.titleOf(t) || 'table'}`, PX.table(t), t);
    // bar lists (sector weights, rankings drawn as bars)
    for (const grp of $$('.bar-row', m).map(r => r.parentElement).filter((p, i, a) => a.indexOf(p) === i)) if (PX.visible(grp) && !grp.closest('table')) {
      const rows = $$(':scope > .bar-row', grp).map(r => { const sp = [...r.children].map(c => c.innerText.trim()).filter(Boolean); return { item: sp[0], value: sp[sp.length - 1] }; }).filter(r => r.item);
      if (rows.length > 1) add(`Bars: ${PX.titleOf(grp) || 'list'}`, rows, grp);
    }
    // key-value stat blocks
    const kvs = $$('.kv', m).filter(PX.visible).flatMap(b => [...b.children].map(d => { const val = d.querySelector('b'); return val ? { stat: d.innerText.replace(val.innerText, '').trim(), value: val.innerText.trim(), section: PX.titleOf(b) } : null; }).filter(Boolean));
    if (kvs.length) add('Key stats on screen', kvs, null);
    // visible text, without tables/charts (already above), inputs or the sheet itself
    const cl = m.cloneNode(true); cl.querySelectorAll('[data-noai], table, .chartbox, script, style, input, textarea, select, button, .tkbar, details:not([open]) > :not(summary)').forEach(n => n.remove());
    let text = cl.innerText.replace(/\n{3,}/g, '\n\n').replace(/[ \t]+/g, ' ').trim();
    if (text.length > 12000) text = text.slice(0, 12000) + ' …(page text cut)';
    const h1 = m.querySelector('h1'), name = (h1 ? h1.innerText.trim() : v) + (arg && !/^(compare|composite)$/.test(arg) ? ` — ${arg}` : '');
    const intro = `ON-SCREEN DATA — page "${name}" (${location.hash || '#/markets'}), captured ${new Date().toLocaleString()}.\nPreloaded datasets: ${ds.map(d => `[${d.id}] ${d.label} (${d.rows.length} rows${d.via !== 'on screen' ? '; ' + d.via.replace('on screen · ', '') : ''})`).join('; ') || 'none'}.\n${ds.map(d => jaObsData({ ...d, ep: 'on screen', p: {}, errs: [], each: null })).join('\n\n').slice(0, 60000)}\n\nVISIBLE PAGE TEXT:\n${text}`;
    return { name, route: location.hash, datasets: ds, intro };
  },

  /* ---------- UI ---------- */
  mount() {
    if ($('#pxPill')) return;
    document.body.insertAdjacentHTML('beforeend', `<div id="pxLayer" class="pxLayer"><button id="pxPill" class="pxPill" type="button" aria-label="Ask about this page" title="Ask about this page"><span aria-hidden="true">✦</span><em> Ask about this page</em></button>
      <div id="pxSheet" class="pxSheet" role="dialog" aria-label="Ask about this page" hidden>
        <div class="pxHead"><b style="white-space:nowrap">Ask about this page</b><span class="tiny muted" id="pxWhat" style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></span><button class="btn sm" id="pxMin" type="button" title="Shrink">▾</button><button class="btn sm" id="pxClose" type="button" title="Close">✕</button></div>
        <div class="pxBody"><div class="row" style="gap:8px;align-items:flex-start"><textarea class="in jaGrow" id="pxQ" rows="1" enterkeyhint="send" placeholder="What do you want to know about your data?" style="flex:1;font-size:16px"></textarea><button class="btn pri" id="pxGo" type="button">Ask</button></div>
          <div class="row" style="gap:6px;flex-wrap:wrap;margin-top:8px" id="pxSug"></div>
          <div id="pxOut" style="margin-top:8px"></div></div></div></div>`);
    PX.pinInit();
    const sheet = $('#pxSheet');
    $('#pxPill').onclick = () => PX.open();
    $('#pxClose').onclick = () => PX.close();
    $('#pxMin').onclick = () => { sheet.classList.toggle('min'); $('#pxMin').textContent = sheet.classList.contains('min') ? '▴' : '▾'; };
    $('.pxHead', sheet).addEventListener('click', e => { if (sheet.classList.contains('min') && !e.target.closest('button')) $('#pxMin').click(); });
    jaGrow($('#pxQ'), () => PX.ask());
    $('#pxGo').onclick = () => PX.ask();
    jaWire($('#pxOut'), q => { $('#pxQ').value = q; jaGrow.fit($('#pxQ')); PX.ask(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !sheet.hidden) PX.close(); });
  },
  /* Keep the pill and sheet glued to what you can actually see. iOS pins position:fixed to the layout viewport, so when the
     page is pinch-zoomed (or zoomed to fit something wide) "fixed" things slide around as you scroll. The layer follows the
     visual viewport instead (and lifts above the keyboard). */
  pinInit() {
    const vv = window.visualViewport, layer = $('#pxLayer'); if (!vv || !layer) return;
    let raf = 0;
    const pin = () => { raf = 0; const s = vv.scale || 1;
      layer.style.width = (vv.width * s) + 'px'; layer.style.height = (vv.height * s) + 'px';
      layer.style.transform = `translate(${vv.offsetLeft}px, ${vv.offsetTop}px) scale(${1 / s})`; };
    const req = () => { if (!raf) raf = requestAnimationFrame(pin); };
    vv.addEventListener('resize', req); vv.addEventListener('scroll', req); window.addEventListener('scroll', req, { passive: true }); window.addEventListener('orientationchange', () => setTimeout(pin, 300));
    pin();
    // the pill shrinks to a small ✦ once you scroll, so it covers less of the page
    const mini = () => $('#pxPill') && $('#pxPill').classList.toggle('mini', (window.scrollY || document.documentElement.scrollTop) > 120);
    window.addEventListener('scroll', mini, { passive: true }); mini();
  },
  sync() {   // after every route
    PX.mount();
    const ok = PX.allowed(), sheet = $('#pxSheet');
    $('#pxPill').hidden = !ok || !sheet.hidden;
    if (!ok && !sheet.hidden) PX.close();
    if (!sheet.hidden && PX.route !== location.hash) { $('#pxOut').innerHTML = PX.last[location.hash] || ''; PX.route = location.hash; PX.hint(); }
  },
  hint() {
    const v = PX.view(), S = {
      markets: ['What stands out today?', 'Which sectors are leading and lagging, and why?'],
      chart: ['Summarize the trend and key levels', 'How does this compare with its sector this year?'],
      models: ['What drove this model\'s return?', 'Where is the risk concentrated?'],
      funds: ['What are the biggest bets vs. the benchmark?', 'Any recent changes worth noting?'],
      smart: ['Any clusters of insider buying?', 'Which names have both insiders and Congress buying?'],
      watch: ['Which names look stretched?', 'Rank these by momentum and valuation'],
      mechanics: ['What does positioning say about the next few weeks?'],
      economy: ['What is the macro picture saying?'],
    }[v] || ['Summarize what I\'m looking at', 'What stands out here?'];
    $('#pxSug').innerHTML = S.map(x => `<button class="chip pxS" type="button">${esc(x)}</button>`).join('');
    $$('.pxS').forEach(b => b.onclick = () => { $('#pxQ').value = b.textContent; jaGrow.fit($('#pxQ')); PX.ask(); });
    const ais = jvAiOn(); $('#pxWhat').textContent = ais.length ? ' · ' + ais.map(jaName).join(', ') : '';
  },
  open() {
    if (!PX.allowed()) return;
    const sheet = $('#pxSheet'); sheet.hidden = false; sheet.classList.remove('min'); $('#pxMin').textContent = '▾';
    $('#pxPill').hidden = true; document.body.classList.add('px-on');
    if (PX.route !== location.hash) { $('#pxOut').innerHTML = PX.last[location.hash] || ''; PX.route = location.hash; }
    PX.hint(); setTimeout(() => $('#pxQ').focus(), 50);
  },
  close() { const sheet = $('#pxSheet'); if (!sheet) return; sheet.hidden = true; document.body.classList.remove('px-on'); $('#pxPill').hidden = !PX.allowed(); },
  show(el) { const sheet = $('#pxSheet'); sheet.classList.add('min'); $('#pxMin').textContent = '▴'; const d = el.closest('details'); if (d) d.open = true; el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.style.outline = '2px solid var(--accent)'; el.style.outlineOffset = '2px'; setTimeout(() => { el.style.outline = ''; }, 2200); },
  async ask() {
    const q = $('#pxQ').value.trim(); if (!q || JA.busy) return;
    if (!PX.allowed()) { toast('Not available on this page'); return; }
    const ais = jvAiOn(), out = $('#pxOut'), route = location.hash;
    JA.busy = true; $('#pxGo').disabled = true;
    try {
      const page = PX.collect();
      await jaAsk(q, ais, { out, page });
      PX.last[route] = out.innerHTML;
    } catch (e) { console.error(e); out.innerHTML = `<div class="notice warn">Something went wrong: ${esc(e.message)}</div>`; }
    finally { JA.busy = false; $('#pxGo').disabled = false; }
  },
};
