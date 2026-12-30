# BC Research: rules for every code session

1. **The free edition gets every change.** Standing rule from the owner (Dec 21, 2026): whenever the code here changes,
   `dmwp-research-free` gets the same change in the same session. Never edit that repo by hand:
   - `python tools/make_free.py DEST` (a clone of `dmwp-research-free`), then commit and push DEST.
   - `.github/workflows/free-edition.yml` does this on push once the `FREE_REPO_TOKEN` secret exists. If it exists, check that
     run instead of pushing twice.
   - A feature that needs FMP or another paid key must fail politely there: hide the page (`FREE_HIDE` in src/main.js) or say
     "Needs an FMP key". Name data sources with `feed(fullText, freeText)`, never a bare "FMP".
   - A new workflow goes in `WORKFLOWS` or `NOT_FREE` in tools/make_free.py. New config a robot script reads goes in `CONFIG_FILES`.
   - No personal or firm name, model, client detail or data file may reach it. `check_brand` and `check_clean` enforce this.
2. `index.html` and `version.json` are built: edit `src/`, run `python build.py`, commit both.
3. Before a push: `for f in tests/*.js; do node $f; done`, `pytest -q`, and open the changed pages in headless Chrome.
4. The repo is public: no client names, no keys.
5. On touch screens the page does not scroll; `#scroller` does. Read or set the scroll position only through `SCROLL` (src/navpin.js),
   never `window.scrollY` / `window.scrollTo`, and never position the header from `visualViewport` (iOS misreports it).
6. Watchlist rows and the overnight movers list open a page only from the underlined ticker, never the whole row (sideways scrolling
   kept opening pages; owner's rule, Dec 29, 2026). Tiles open from anywhere on the tile; he prefers that.
