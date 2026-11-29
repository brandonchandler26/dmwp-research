"""Futures board for the Overnight & 24/7 page (Yahoo continuous contracts, ~10 min delayed).
  data/overnight.json {at, fut:[{t, name, grp, p, pc, ts, spark:[...] }]}
"""
from common import DATA, save_json, now_iso

FUTURES = [
    ("ES=F", "S&P 500 E-mini", "Equity index"), ("NQ=F", "Nasdaq-100 E-mini", "Equity index"), ("YM=F", "Dow E-mini", "Equity index"),
    ("RTY=F", "Russell 2000 E-mini", "Equity index"), ("ZN=F", "10-Year T-Note", "Rates"), ("ZB=F", "30-Year T-Bond", "Rates"),
    ("ZT=F", "2-Year T-Note", "Rates"), ("CL=F", "Crude oil (WTI)", "Energy"), ("NG=F", "Natural gas", "Energy"),
    ("GC=F", "Gold", "Metals"), ("SI=F", "Silver", "Metals"), ("HG=F", "Copper", "Metals"),
    ("DX-Y.NYB", "U.S. Dollar Index", "Currency"), ("6E=F", "Euro FX", "Currency"), ("6J=F", "Japanese yen", "Currency"),
    ("BTC=F", "Bitcoin (CME)", "Crypto"), ("ETH=F", "Ether (CME)", "Crypto"),
]


def main():
    import yfinance as yf
    tick = [f[0] for f in FUTURES]
    bars = yf.download(tick, period="5d", interval="15m", group_by="ticker", progress=False, threads=True)
    # time of the last regular-session stock close (from SPY's regular-hours bars)
    spy = yf.download("SPY", period="5d", interval="15m", progress=False, prepost=False)
    close_ts = int(spy.index[-1].timestamp()) + 15 * 60 if spy is not None and not spy.empty else None
    out = []
    for t, name, grp in FUTURES:
        row = {"t": t, "name": name, "grp": grp}
        try:
            fi = yf.Ticker(t).fast_info
            row["p"] = round(float(fi.get("lastPrice")), 6)
            row["pc"] = round(float(fi.get("previousClose")), 6)
        except Exception as e:  # noqa
            print("fast_info fail", t, e)
        try:
            sub = bars[t].dropna(subset=["Close"])
            if not sub.empty:
                row["ts"] = int(sub.index[-1].timestamp())
                row["spark"] = [round(float(x), 6) for x in sub["Close"].tolist()[-96:]]
                row.setdefault("p", round(float(sub["Close"].iloc[-1]), 6))
                if close_ts:
                    before = sub[[int(x.timestamp()) + 15 * 60 <= close_ts for x in sub.index]]
                    if not before.empty:
                        row["pStock"] = round(float(before["Close"].iloc[-1]), 6)
        except Exception as e:  # noqa
            print("bars fail", t, e)
        if row.get("p"):
            out.append(row)
    save_json(DATA / "overnight.json", {"at": now_iso(), "stockClose": close_ts, "fut": out})
    print(f"futures: {len(out)}")


if __name__ == "__main__":
    main()
