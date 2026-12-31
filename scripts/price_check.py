"""Temporary: does Yahoo serve futures from this runner?"""
import datetime as dt, time, requests
import yfinance as yf
print("yf", yf.__version__, "now", dt.datetime.now(dt.timezone.utc))
T = ["ES=F","NQ=F","YM=F","RTY=F","ZN=F","ZB=F","ZT=F","CL=F","NG=F","GC=F","SI=F","HG=F","6J=F","NKD=F","ESH27.CME","SPY"]
S = requests.Session(); S.headers["User-Agent"] = "Mozilla/5.0"
for t in T:
    for rng, iv in (("1d","1m"),("5d","15m")):
        try:
            r = S.get(f"https://query1.finance.yahoo.com/v8/finance/chart/{t}", params={"range":rng,"interval":iv,"includePrePost":"true"}, timeout=15)
            if r.status_code != 200: print("raw", t, rng, r.status_code, r.text[:120]); continue
            x = r.json()["chart"]["result"][0]; m = x["meta"]; ts = x.get("timestamp") or []
            c = [v for v in x["indicators"]["quote"][0].get("close", []) if v is not None]
            print("raw", t, rng, "p", m.get("regularMarketPrice"), "pc", m.get("chartPreviousClose"), m.get("previousClose"), "age_min", round((time.time()-m.get("regularMarketTime",0))/60,1), "bars", len(ts), "lastbar_age", round((time.time()-ts[-1])/60,1) if ts else None, "last", c[-1:] )
        except Exception as e: print("raw", t, rng, "ERR", repr(e)[:200])
        time.sleep(.3)
for kw in ({"period":"5d","interval":"15m"},{"period":"5d","interval":"15m","prepost":True},{"period":"1d","interval":"1m"}):
    df = yf.download(["ES=F","CL=F","6J=F","NKD=F"], group_by="ticker", progress=False, **kw)
    for t in ["ES=F","CL=F","6J=F","NKD=F"]:
        try: s = df[t].dropna(subset=["Close"]); print("yf", kw, t, len(s), s.index[-1] if len(s) else None, s["Close"].iloc[-1] if len(s) else None)
        except Exception as e: print("yf", kw, t, "ERR", repr(e)[:150])
