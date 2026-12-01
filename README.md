# DMWP data library

A permanent, point-in-time archive of what the DMWP Research data robot pulls. Built nightly (weekdays after the
close) by `scripts/archive.py` from the files the robot already fetched; it makes no extra data calls. Files only
ever grow: a day is never rewritten except to re-run that same day.

Everything is CSV (opens in Excel). Long format: one row per date × ticker (or signal / sector), so a pivot table
or a filter on `ticker` gives a time series.

| Path | What | Granularity |
|---|---|---|
| `intraday/5min/<TICKER>/<YEAR>.csv` | every 5-minute bar (ET time), incl. pre/after-market when FMP has it | archived the night after each session |
| `daily/research/<YYYY-MM>.csv` | stocks: quote, valuation and TTM ratios (`r_`), key metrics (`m_`), Altman/Piotroski (`s_`), DCF, float, price targets (`pt_`, `ptsum_`), rating counts (`rating_`), next earnings estimate, 13F summary (`inst_`) | daily |
| `daily/estimates/<YYYY-MM>.csv` | consensus revenue / EBITDA / EBIT / net income / EPS (low-avg-high, analyst counts) for each fiscal year, as of each day | daily |
| `daily/funds/<YYYY-MM>.csv` | funds: AUM, NAV, yield, expense ratio, 3Y beta, holdings P/E-P/B-P/S-P/CF, cap, ROE, sector and asset mix | daily |
| `daily/mechanics.csv`, `daily/mechanics_parts.csv` | market-mechanics score/verdict and each signal's score and reasoning | daily |
| `daily/sectors.csv`, `daily/industries.csv` | sector day change and P/E; industry P/E | daily |
| `daily/putcall.csv`, `daily/etf_flows.csv` | Cboe put/call ratios; ETF shares outstanding / NAV / AUM | daily, merged from the source's rolling history |
| `raw/<YYYY>/<MM>/<DD>/` | full gzipped copies: mechanics, sectors, pulse, smart-money heat, active flows, index members; whole-market screener on Fridays | daily |

`asof_utc` = when the robot fetched that source file. `date` = the trading day the snapshot is filed under (ET).
Daily price history (OHLCV + total return, back to inception), dividends/splits and dated fund-holdings snapshots
already live permanently on `main` under `data/prices`, `data/actions`, `data/holdings/<T>/hist`.

Last run: 2026-11-30 (2026-12-01T02:42:08Z): intraday 0 bars; research 20 stocks; estimates 152 rows; funds 85 funds; mechanics score 2 (Neutral); sectors 11 sectors, 126 industries; putcall 260 days; etf_flows 40 rows; raw 6 files
