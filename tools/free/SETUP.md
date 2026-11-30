# DMWP Research — Free edition: setup guide

About 15 minutes, once. When you're done you'll have your own copy of the research tool, fed by your own free data
keys, that works on your phone and your computer. Nothing is shared with anyone: your copy, your keys and your data
all live in your own accounts.

> **App link:** https://brandonchandler26.github.io/dmwp-research-free/
> The app has the same guide built in: open the link and tap **Setup guide** (it also checks each step for you).

---

## What you'll need

| Account / key | Cost | What it powers | Where to get it |
|---|---|---|---|
| **GitHub** account | Free | Your private copy of the tool and its data robot | https://github.com/signup |
| **Tiingo** API key | Free (required) | Daily prices and total returns for stocks, ETFs and mutual funds | Sign up at https://www.tiingo.com → **Account → API → Token** (https://www.tiingo.com/account/api/token) |
| **Finnhub** API key | Free (recommended) | Real-time quotes, ticker search, earnings calendar | https://finnhub.io/register → the key is on your dashboard |
| FRED, U.S. Treasury, CFTC, Cboe, SEC, Yahoo Finance | Free, no key | Economy, yields, futures positioning, put/call, indexes, futures, VIX | Nothing to do |

Optional later: an **FMP** key (paid — fund holdings, company research, screener, 13F/Congress/insiders) or a
**Massive** options key (dealer gamma). Both are entered in the app's Settings.

Free data plans are licensed for **your own personal use**. Use your own keys and don't share them.

---

## Step 1 — Make your own copy

1. Sign in to GitHub (create a free account if needed).
2. Open https://github.com/brandonchandler26/dmwp-research-free
3. Click the green **Use this template** button → **Create a new repository**.
4. Repository name: `dmwp-research` · Visibility: **Private** · click **Create repository**.

## Step 2 — Get your free API keys

* **Tiingo:** sign up at tiingo.com, then go to https://www.tiingo.com/account/api/token and copy your token.
* **Finnhub:** sign up at https://finnhub.io/register and copy the API key shown on your dashboard.

## Step 3 — Give the keys to your robot

In **your new repo** on GitHub: **Settings → Secrets and variables → Actions → New repository secret**.
Add these, spelled exactly as shown:

| Name | Secret |
|---|---|
| `TIINGO_API_KEY` | your Tiingo token |
| `FINNHUB_API_KEY` | your Finnhub key |

## Step 4 — Turn the robot on

1. In your repo, open the **Actions** tab.
2. Click **"I understand my workflows, go ahead and enable them."**
3. Click **Daily data** (left side) → **Run workflow** → **Run workflow**.
4. Do the same for **Market mechanics**.

The first run takes about 10–20 minutes. After that the robot runs by itself every weekday after the close
(and hourly during market hours for quotes). It stays inside GitHub's free allowance for private repos.

## Step 5 — Create a GitHub token for the app

1. Open https://github.com/settings/personal-access-tokens/new (GitHub → Settings → Developer settings →
   Personal access tokens → **Fine-grained tokens** → **Generate new token**).
2. Token name: `DMWP Research` · Expiration: 1 year.
3. Repository access: **Only select repositories** → choose your `dmwp-research` copy.
4. Permissions → Repository permissions → **Contents: Read and write**.
5. **Generate token** and copy it (it starts with `github_pat_`). You'll only see it once.

## Step 6 — Connect the app (on each device)

1. Open https://brandonchandler26.github.io/dmwp-research-free/ (bookmark it / Add to Home Screen on your phone).
2. Tap **Setup guide** (menu) → step 6: enter your GitHub username, the repo name (`dmwp-research`) and the token →
   **Connect**.
3. Step 7: paste your Finnhub key for live quotes → **Save**.

The guide's status box should now show green checks. Repeat step 6–7 on your phone and your work computer; your
models and watchlists sync between them through your repo.

---

## Using it

* **Add tickers:** type any ticker in the search box. New tickers are fetched by your robot within a minute or two.
* **Models and watchlists** you create are saved to your repo, so the robot keeps their prices up to date.
* **Market mechanics** updates every weekday evening.

## Troubleshooting

| Symptom | Fix |
|---|---|
| App shows "demo data" | Step 6 not done on this device, or the first robot run hasn't finished — check the Actions tab. |
| Setup guide says the robot doesn't see a key | Re-check the secret name in step 3 (exact spelling, no spaces), then re-run **Daily data**. |
| A workflow run is red in Actions | Open it to see which step failed; most often a missing/typo'd key. Re-run after fixing. |
| "Can't reach repo with this token" | Token expired or wasn't given access to your copy — make a new one (step 5). |
| Some prices missing | Tiingo's free plan covers 500 different tickers a month; the robot falls back to Yahoo for the rest. |

## Getting updates

When the free edition is updated, your copy doesn't change automatically (it's yours). To update: open
https://github.com/brandonchandler26/dmwp-research-free, download the new `index.html`, `src/` and `scripts/`
folders, or simply keep using the shared app link above, which always runs the latest version against your data.

---

*Internal research tool. Not for client distribution. Follow your firm's compliance policies on data sources.*
