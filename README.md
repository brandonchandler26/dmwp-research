# BC Research

Brandon Chandler's personal research terminal, in the style of Koyfin. One web address works on a phone and a desktop. It runs on free GitHub hosting with free data sources.

**What's in it**

| Area | What it does |
|---|---|
| Markets | Index, bond, commodity and VIX tiles. Sector performance (1D–1Y). Asset-class scoreboard. Treasury yield curve (today, 1M ago, 1Y ago) with 10Y–2Y and 10Y–3M spreads |
| Watchlists | Unlimited lists. Live quotes every 20 seconds. Columns: 1M/YTD/1Y, distance from the 50- and 200-day moving averages, RSI, 3-month sparkline. Sortable |
| Charts | 1D/5D intraday (5-min bars) through 25 years of daily data. Candle, line or area. Indicators: SMA 50, SMA 200, EMA 20, Bollinger 20/2, volume, RSI 14, MACD. Compare up to 4 tickers on total return. Crosshair readout |
| Models | Paste `TICKER weight` lines. Ticker or blended benchmark (`SPY 60, AGG 40`). Monthly, quarterly, annual or no rebalancing. Back-test across periods (1M–Max) |
| Model analytics | Return, volatility, Sharpe, max drawdown, beta, correlation, up/down capture, tracking error, information ratio. Calendar-year returns. Growth of $10k with a drawdown chart |
| Contribution & attribution | Each holding's contribution, plus contribution vs the benchmark, linked with the Carino method. Both columns tie out exactly to the model total |
| Look-through | Underlying stock exposure across all funds in a model. Sector mix. Fund-to-fund overlap matrix. Correlation matrix |
| Compare models | Several models on one chart, all starting on the same day |
| Funds | Expense ratio, category, AUM, trailing returns, sector mix, full holdings table, overlap vs any other fund, change history |
| Holdings changes | Daily feed of new buys, sell-outs, adds and trims across tracked ETFs. Strips out creation/redemption flows and price drift, so only real trades are flagged. Also flags names that several funds bought or sold in the same window |

## How it works

```
GitHub repo ──► GitHub Pages serves index.html (the app) + data/*.json
     ▲
     └── GitHub Actions ("data robot", free on public repos)
           • weekdays ~4:40pm ET + ~7:20am ET   prices, NAVs, actions, fund data (FMP; Yahoo/Tiingo fallback),
                                                each series cleaned (bad bars, missing payouts, unrestated splits)
           • weekday evenings + Saturday        ETF screener performance and holdings
           • every 15 min                       intraday bars, quote board, overnight futures
           • daily                              Treasury yields and economic series from FRED
           • every code change                  calculation tests (tests.yml)
Phone / work PC ──► the app ──► FMP (browser key) for live quotes and company research
```

There's no server to run and nothing to pay for. Models and watchlists stay in each browser. You can also sync them through the repo; see step 5.

## Setup (about 15 minutes)

1. **Create the repo.** At github.com, click **New repository** and name it `dmwp-research`. Make it **Public**: Actions minutes and Pages are free on public repos. Only market data lives in it, and your models stay private unless you choose to sync them (step 5).
2. **Upload these files.** Click **Add file → Upload files** and drag in everything from this folder, keeping the `.github` folder. Then click **Commit**.
3. **Turn on Pages.** Go to **Settings → Pages → Build and deployment**. Set Source to *Deploy from a branch*, branch `main`, folder `/ (root)`, then click **Save**. Your address will be `https://<you>.github.io/dmwp-research/`.
4. **Run the data robot once.** Go to **Actions → Daily data → Run workflow**, then tick *Refresh all fund metadata*. It takes about 5–10 minutes. Then do the same for **Intraday bars**.
   - Open the app and confirm the badge says **Delayed** or **Live** instead of *Demo data*.
5. **Optional: sync models across devices.**
   - Create a token at GitHub **Settings → Developer settings → Fine-grained tokens**. Limit it to this one repo with **Contents: Read and write**.
   - Paste it in the app under **Settings → Sync**.
   - Saving a model then writes `config/workspace.json`. The robot pulls data for any new ticker in your models or watchlists.
   - Note: in a public repo, that file is visible to anyone. If that matters, a private repo + GitHub Pro costs $4/mo.
6. **Optional: real-time quotes.** Create a free key at finnhub.io and paste it into **Settings → Live quotes**.
7. **Optional: licensed prices.** Create a Tiingo key (free tier, or $30/mo Power). Add it under repo **Settings → Secrets and variables → Actions** as `TIINGO_API_KEY`.
8. **Phone.** Open the URL in Safari, tap **Share → Add to Home Screen**, and it opens like an app.

**Work computer:** first, just open the URL. If your work network blocks `github.io` or outside APIs, that settles where you can use it. Either way, check with compliance before using it for anything that touches clients.

## Adding funds to holdings tracking

Edit `config/universe.json → holdings`, or tap **Track holdings daily** on a fund page with sync on.

| adapter | use for |
|---|---|
| `ssga` | SPDR funds: SPY, XLK, … |
| `invesco` | QQQ, RSP, … |
| `vanguard` | VOO, VTI, … (verify on first run) |
| `ishares` | needs `"url"`: the fund's ishares.com product page |
| `url` | any CSV/XLSX holdings download link from any issuer |
| `top10` | anything else, including mutual funds: top 10 from Yahoo |
| `auto` | guess from fund family, then top 10 |

After each run, the run log is under **Settings → Data status → Holdings run log**. Issuers change their download links occasionally, so that's where breakages show up.

## Running locally / editing

The app source is in `src/`. Run `python build.py` to rebuild `index.html`. There are no frameworks and no CDNs (Google Fonts only; it falls back to system fonts).

Tests: `pip install -r requirements.txt quadprog pytest pyyaml`, then `python build.py`, `for f in tests/*.js; do node $f; done` and `pytest -q`. GitHub runs the same set on every code push (`.github/workflows/tests.yml`); data-only robot commits are skipped.

Accuracy audit: the Dec 2026 page-by-page check is recorded in `audit/` (headless ledger scripts) and the project's verification plan. `audit/ledger.py OUT.csv '#/route'` dumps every number a page shows, for comparing against an independent calculation.

## Free edition

`dmwp-research-free` is generated from this repo and is never edited by hand. **Every code change here goes to the free
edition too:** `python tools/make_free.py DEST` rebuilds it with generic branding, free feeds and no data, and stops if a
personal name, data file, key or undecided workflow would get through. `.github/workflows/free-edition.yml` does that,
runs both test suites and publishes on each code push, once the `FREE_REPO_TOKEN` secret exists (a fine-grained token for
`dmwp-research-free` only, Contents and Workflows: read and write).

## Honest gaps vs Koyfin (decision checklist)

| Koyfin has | Here |
|---|---|
| 10 years of financials & estimates, screener with thousands of filters, transcripts, news | Financials, estimates, transcripts and news through FMP Ultimate; the stock screener is narrower |
| Licensed, reliable data with support | FMP is licensed; Yahoo remains a fallback and can break or rate-limit |
| Client-ready, compliance-friendly reports and proposals | Print one-pager only. Internal research use |
| Custodian/statement import, households | Models only (by design, no tax lots) |
| Daily holdings for every ETF and mutual fund | Full daily files for issuers with downloads; top 10 for the rest. Mutual funds publish full holdings only monthly or quarterly anywhere |
| Works on day one | Needs the 15-minute setup and occasional adapter fixes |

## Data safety & reliability

**Market data (the robot)**
- Writes are atomic (temp file → rename), so a crashed run never leaves a half-written file.
- `guard_series` never lets a download replace better data: bad/garbled downloads are rejected, older downloads are ignored, and truncated downloads are spliced onto the saved history. Holdings snapshots that are half-loaded (weights not ~100%, or <60% of last count) are rejected too.
- A ticker that fails one day keeps its saved file and stays in the universe.
- Each job writes its own status file (`data/status/<job>.json`); jobs run in separate queues so a busy one can't cancel another; pushes retry 8× with back-off (`scripts/commit_push.sh`).
- **Watchdog** (`health.yml`, hourly): checks every dataset is present, valid and fresh; re-runs the job that fell behind; opens a "Data health alert" issue (GitHub emails/pushes you) and closes it when clear. Any failed run opens "Robot run failed".
- Git history is a full, dated backup of every data file.

**Models & watchlists**
- Stored on the device, in `config/workspace.json` on GitHub (every save is a commit), and in a rolling 40-version history in Settings → Data safety.
- Sync *merges* item by item (newest edit wins per model/list; deletions carry tombstones), so edits on phone and work computer never overwrite each other. Unsent changes retry automatically and on reconnect.
- The gear shows a dot: green = backed up, amber = waiting, red = failed / not connected. The header badge turns amber "Check data" when the watchdog finds a problem.
