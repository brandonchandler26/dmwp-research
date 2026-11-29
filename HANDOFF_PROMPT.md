# Hand-off prompt for ChatGPT (paste everything below the line)

---

You're joining a 36-hour build sprint as the second engineer on **DMWP Research**. It's a Koyfin-style research terminal for Defining Moments Wealth Planners, a financial advisory team at RBC Wealth Management. The owner is Brandon Chandler, CFP®. He describes himself as a "vibe coder": he directs, reviews results, and pastes code between assistants. **Claude built v1.** Your job is to harden it and extend it without breaking what works. Brandon decides by Monday whether this replaces a ~$2,000/yr Koyfin subscription, so reliability of real data matters more than new features.

## What exists (read before changing anything)

Repo layout:
```
index.html                 BUILT FILE: never hand-edit; run `python build.py`
src/template.html          shell + nav
src/style.css              brand: navy #00205B, gold #D4AF37, green #2E5941, bg #F9F9F7; DM Sans / DM Serif Display / JetBrains Mono
src/core.js                utils, workspace (localStorage + GitHub sync), data layer, demo data, indicators, portfolio engine
src/chart.js               hand-rolled canvas chart (candles, overlays, bands, volume, RSI/MACD/drawdown panes, crosshair)
src/views.js               Markets, Watchlists, Chart, Models (+compare), Funds, Holdings changes, Settings
src/main.js                hash router, global search, boot
scripts/fetch_prices.py    daily OHLC + adj close (Tiingo if TIINGO_API_KEY, else yfinance) + fund metadata → data/prices/*.json, data/meta.json
scripts/fetch_intraday.py  5-min bars, last 5 sessions → data/intraday/*.json, data/quotes.json
scripts/fetch_holdings.py  issuer adapters (ssga, invesco, vanguard, ishares, url, top10) → snapshots + change log
scripts/holdings_diff.py   change classifier (see rules below)
scripts/fetch_macro.py     FRED Treasury curve CSV → data/macro/yields.json
config/universe.json       tickers + holdings adapters + change thresholds
config/workspace.json      (written by the app's GitHub sync) models + watchlists; the robot reads tickers from it
.github/workflows/         daily.yml (2 crons + on config push), intraday.yml (every 15 min, market hours)
tests/test_diff.py, tests/test_engine.js
```

Hosting: GitHub Pages serves the repo root. GitHub Actions commits JSON into `data/`. The browser reads static JSON; the only live browser call is Finnhub `/quote` (optional user key, throttled to 1 request per 1.1 seconds). With no `data/` folder present, the app falls back to labeled synthetic **demo** data.

Data file formats (columnar on purpose, to keep files small):
- `data/prices/<T>.json` → `{t, d:[YYYY-MM-DD], o,h,l,c, ac (adjusted close = total return), v, src}`. `^VIX` is saved as `_VIX.json`.
- `data/intraday/<T>.json` → `{t, ts:[epoch s], o,h,l,c,v}`
- `data/holdings/<T>/latest.json` → `{etf, asOf, source, complete:bool, n, holdings:[{k,tk,nm,w(% points),sh,id,sec,mv}]}`, plus `hist/<date>.json` and `changes.json {days:[{d,from,flow,ev:[...]}]}`
- `data/holdings_changes.json` (all funds, 30 days), `data/meta.json`, `data/status.json`, `data/universe.json`

### Engine rules (tested: do not change semantics without updating tests)
- Back-test: daily, drifting weights, rebalance to target at the close of the last trading day of each month/quarter/year. "N" means buy and hold. Prices are adjusted close. CASH = 0% return. Holdings with no data are dropped and the rest are rescaled to 100%.
- Common start date = the latest first-trade date among all holdings and the benchmark; the UI names the ticker that sets it.
- Contribution = Σ_t w_i,t·r_i,t, Carino-linked, so the rows sum **exactly** to the model's compounded return.
- Active contribution = Σ_t w_i,t·(r_i,t − r_bench,t), Carino-linked for an arithmetic difference, so the rows sum **exactly** to model − benchmark.
- Sharpe uses the average of the 13-week T-bill (^IRX) over the period. Capture ratios use calendar months.
- Holdings change classifier: fund flow = MEDIAN share-count change across names held on both days (creations/redemptions). Relative change = (1+raw)/(1+flow)−1. ≥ +1% → ADD, ≤ −1% → TRIM, otherwise a weight change ≥ 0.10 pts → DRIFT (price movement, not a trade). New and gone names → NEW/EXIT when both snapshots are complete. For top-10-only funds → ENTER_TOP/LEAVE_TOP/WEIGHT. The JS port in core.js (`diffHoldings`) must stay identical to the Python version.

### House constraints (Brandon's standing rules for his tool suite)
- Single self-contained HTML output, **no external JS libraries or CDNs** (Google Fonts stylesheet only, with system-font fallback). His firm network may block CDNs.
- Typed numeric inputs, **no sliders**.
- Additive changes: don't remove features or rename data fields; extend.
- Must work at 390px phone width (bottom nav) and desktop (side nav). Tables scroll horizontally; less important columns use `.hide-sm`.
- Escape all data before injecting into HTML (`esc()`).
- No `alert/confirm/prompt`; use the `ask()/sure()/choose()` in-page dialogs.
- Label hypothetical/back-tested numbers as such. Internal research tool, not client-facing.

## Added after v1 (Nov 28)
- On-demand ticker loading: app → repository_dispatch `fetch` → `ondemand.yml` → `scripts/fetch_one.py` → `data/ondemand/<T>.json`; app polls via GitHub contents API (`OD` in core.js).
- CUSIP lookup: repository_dispatch `cusip` → `bonds.yml` → `scripts/fetch_cusip.py` (OpenFIGI + TreasuryDirect + FRED curve model price) → `data/bonds/<CUSIP>.json`; bond/CD calculator in views.js (`Bond` object: YTM, durations, convexity, accrued).
- Model holdings support `proxy` (substitute history before inception). `alignSeries(tickers, proxies)` splices rescaled proxy prices; tested in tests/test_engine.js.
- Stress tests (`SCENARIOS`, `stressTable`), factor coefficients + shocks (`ols`, `factorProfile`), multi-model shared calendar (`runSet`), Test-changes page (`vTest`).
- Charts: white chart card, per-line color pickers, OHLC bars, weekly/monthly aggregation, log scale default, extended-hours quotes.

## Your tasks, in priority order
1. **Make real data bulletproof.** Brandon will paste in Actions logs. Fix any adapter that fails (State Street XLSX header row, Invesco CSV URL, Vanguard JSON shape, iShares ajax URL). Add retry/back-off for yfinance 429 errors. Keep `top10` as the guaranteed fallback. Add adapters for **Schwab** (SCHG/SCHD/SCHV) and **Fidelity** (FVAL) ETF daily holdings if you can find stable download URLs; verify each against the issuer's site.
2. **Mutual fund full holdings** from SEC EDGAR N-PORT (quarterly; the public filing lags ~60 days). Map ticker → series ID via `https://www.sec.gov/files/company_tickers_mf.json`. Send a User-Agent with contact info. Mark the snapshot `source:"N-PORT"`, with `asOf` = period date. Change detection then works quarter over quarter.
3. **Model versions with effective dates** (Koyfin "adjust allocations over time"): `holdings` becomes optional `versions:[{from:'YYYY-MM-DD', holdings:[...]}]`. The back-test switches targets at the close on each `from` date. Keep old models working.
4. **Alerts**: price crosses SMA 50/200, RSI > 70 / < 30, and a holding of a model fund showing NEW/EXIT. Compute them in the daily workflow into `data/alerts.json`, and show a bell with a count in the header. Optionally open a GitHub Issue so Brandon gets an email.
5. **Rolling returns** (1Y/3Y rolling vs benchmark) and **risk/return scatter** on Compare Models.
6. **Fund one-pager print layout** (CSS @media print) for fund pages and models: logo text, date, disclosures line.

## How to work with Brandon
- Brandon will often answer "proceed." Make the most reasonable assumption, state it in one line, and keep going.
- Give **complete replacement files** for anything you change in `src/` or `scripts/`, never partial snippets. Remind him to run `python build.py` (or just upload the new `index.html` you built).
- After any engine change, run `node tests/test_engine.js` and `python tests/test_diff.py`, and add a test for the new behavior.
- Keep commits small and named: `fix(holdings): ssga header detection`, etc.
- If you're about to change something Claude built in a way that alters numbers (returns, attribution), say so and show a before/after example.
