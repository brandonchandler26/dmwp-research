"""Intraday 5-minute bars (last 5 sessions) + a delayed quote board.

Runs every 15 minutes during market hours. Quotes here are ~15 min delayed;
add a free Finnhub key in the app for real-time quotes on stocks/ETFs.
  data/intraday/<T>.json  {t, ts:[epoch s], o,h,l,c,v}
  data/quotes.json        {T: {p, pc, ts}}
"""
import os
import time

import requests

from common import DATA, universe, save_json, safe_name, update_status, now_iso, load_json

FINNHUB = os.environ.get("FINNHUB_API_KEY", "").strip()


def extended(tickers, quotes):
    """Pre-market / after-hours last trade from Yahoo (Finnhub's free quote has regular session only)."""
    import yfinance as yf
    n = 0
    for t in tickers:
        if t.startswith("^") or (len(t) == 5 and t.endswith("X")):
            continue
        try:
            info = yf.Ticker(t).info
            for kind, pk, tk in (("post", "postMarketPrice", "postMarketTime"), ("pre", "preMarketPrice", "preMarketTime")):
                px, ts = info.get(pk), info.get(tk)
                reg_ts = info.get("regularMarketTime") or 0
                if px and ts and ts > reg_ts:
                    q = quotes.setdefault(t, {})
                    q["ext"] = {"kind": kind, "p": round(float(px), 4), "ts": int(ts), "base": info.get("regularMarketPrice")}
                    n += 1
                    break
        except Exception as e:  # noqa
            print(f"  ext fail {t}: {e}")
    print(f"Extended-hours quotes: {n}")


def finnhub_quotes(tickers, quotes):
    """Overwrite stock/ETF quotes with Finnhub's (free tier: 60 calls/min)."""
    meta = load_json(DATA / "meta.json", {}) or {}
    n = 0
    for t in tickers:
        if t.startswith("^") or meta.get(t, {}).get("type") == "MUTUALFUND" or (len(t) == 5 and t.endswith("X")):
            continue
        try:
            j = requests.get("https://finnhub.io/api/v1/quote", params={"symbol": t, "token": FINNHUB}, timeout=20).json()
            if j and j.get("c"):
                quotes[t] = {**quotes.get(t, {}), "p": j["c"], "pc": j.get("pc"), "ts": j.get("t"), "src": "finnhub"}
                n += 1
        except Exception as e:  # noqa
            print(f"  finnhub fail {t}: {e}")
        time.sleep(1.05)
    print(f"Finnhub quotes: {n}")


def main():
    import yfinance as yf
    tickers = [t for t in universe()]
    quotes = {}
    for i in range(0, len(tickers), 40):
        chunk = tickers[i:i + 40]
        df = yf.download(chunk, period="10d", interval="5m", auto_adjust=False,
                         group_by="ticker", threads=True, progress=False, prepost=False)
        for t in chunk:
            try:
                sub = (df[t] if (hasattr(df.columns, 'levels') and t in df.columns.get_level_values(0)) else df).dropna(subset=["Close"])
                if sub.empty:
                    continue
                save_json(DATA / "intraday" / f"{safe_name(t)}.json", {
                    "t": t,
                    "ts": [int(x.timestamp()) for x in sub.index],
                    "o": sub["Open"].round(4).tolist(),
                    "h": sub["High"].round(4).tolist(),
                    "l": sub["Low"].round(4).tolist(),
                    "c": sub["Close"].round(4).tolist(),
                    "v": sub["Volume"].fillna(0).astype("int64").tolist(),
                })
                days = sorted({x.date() for x in sub.index})
                last_day = days[-1]
                today = sub[[x.date() == last_day for x in sub.index]]
                prev = sub[[x.date() < last_day for x in sub.index]]
                quotes[t] = {
                    "p": round(float(today["Close"].iloc[-1]), 4),
                    "pc": round(float(prev["Close"].iloc[-1]), 4) if not prev.empty else None,
                    "ts": int(today.index[-1].timestamp()),
                }
            except Exception as e:  # noqa
                print(f"  intraday fail {t}: {e}")
    if FINNHUB:
        finnhub_quotes(tickers, quotes)
    extended(tickers, quotes)
    save_json(DATA / "quotes.json", {"at": now_iso(), "q": quotes})
    update_status("intraday", {"ok": len(quotes)})
    print(f"Intraday saved for {len(quotes)} tickers")


if __name__ == "__main__":
    main()
