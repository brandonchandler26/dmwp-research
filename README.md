# BC Research data library

A permanent, point-in-time archive of what the BC Research data robot pulls. Built nightly (weekdays after the
close) by `scripts/archive.py` from the files the robot already fetched; it makes no extra data calls. Files only
ever grow: a day is never rewritten except to re-run that same day.

Everything is CSV (opens in Excel). Long format: one row per date × ticker (or signal / sector), so a pivot table
or a filter on `ticker` gives a time series.

The files on this branch are sealed (encrypted) because the data is licensed (FMP and others). To open a
checkout on your computer: set DATA_KEY to your data key (Settings > Data protection in the app), then run
`python scripts/vault.py open <folder>` from the main branch; everything below then opens in Excel.

| Path | What | Granularity |
|---|---|---|
| `intraday/5min/<TICKER>/<YEAR>.csv` | every 5-minute bar (ET time), incl. pre/after-market when FMP has it | archived the night after each session |
| `daily/research/<YYYY-MM>.csv` | stocks: quote, valuation and TTM ratios (`r_`), key metrics (`m_`), Altman/Piotroski (`s_`), DCF, float, price targets (`pt_`, `ptsum_`), rating counts (`rating_`), next earnings estimate, 13F summary (`inst_`) | daily |
| `daily/estimates/<YYYY-MM>.csv` | consensus revenue / EBITDA / EBIT / net income / EPS (low-avg-high, analyst counts) for each fiscal year, as of each day | daily |
| `daily/funds/<YYYY-MM>.csv` | funds: AUM, NAV, yield, expense ratio, 3Y beta, holdings P/E-P/B-P/S-P/CF, cap, ROE, sector and asset mix | daily |
| `daily/mechanics.csv`, `daily/mechanics_parts.csv` | market-mechanics score/verdict and each signal's score and reasoning | daily |
| `daily/sectors.csv`, `daily/industries.csv` | sector day change and P/E; industry P/E | daily |
| `daily/market/<YYYY-MM>.csv` | ~800 stocks (S&P 500, Nasdaq-100, Dow, researched stocks, top fund holdings): price-target averages (`pt_`), analyst consensus counts (`cons_`), FMP rating scores (`fmp_`), Altman/Piotroski (`sc_`), DCF (`dcf_`) | daily, from FMP bulk files |
| `daily/earnings_surprises.csv`, `daily/rating_counts.csv` | every U.S. earnings beat/miss; analyst Buy/Sell share history | merged daily |
| `daily/sector_pe.csv`, `daily/industry_pe_range.csv` | sector P/E history by exchange (back to 2006); each industry's P/E vs. its 10-year range | merged daily |
| `daily/putcall.csv`, `daily/etf_flows.csv` | Cboe put/call ratios; ETF shares outstanding / NAV / AUM | daily, merged from the source's rolling history |
| `raw/<YYYY>/<MM>/<DD>/` | full gzipped copies: mechanics, sectors, pulse, smart-money heat, active flows, index members, filings & events, holidays; whole-market screener on Fridays | daily |

`asof_utc` = when the robot fetched that source file. `date` = the trading day the snapshot is filed under (ET).
Daily price history (OHLCV + total return, back to inception), dividends/splits and dated fund-holdings snapshots
already live permanently on `main` under `data/prices`, `data/actions`, `data/holdings/<T>/hist`.

Last run: 2027-01-01 (2027-01-02T02:52:21Z): intraday 25362 bars; research 134 stocks; estimates 1056 rows; funds 172 funds; mechanics score -4 (Fragile); sectors 11 sectors, 126 industries; putcall 283 days; etf_flows 808 rows; market 853 stocks from 5 bulk files; surprises 7250 reports; revisions 58371 rows; sector_pe 16038 rows; raw 9 files
