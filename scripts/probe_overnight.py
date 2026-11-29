import json, requests
H = "https://api.hyperliquid.xyz/info"
r = requests.post(H, json={"type": "metaAndAssetCtxs"}, timeout=30).json()
print("META0", json.dumps(r[0]["universe"][:2]), "CTX0", json.dumps(r[1][:2]), "N", len(r[1]))
d = requests.post(H, json={"type": "perpDexs"}, timeout=30).json()
print("DEXS", json.dumps(d)[:600])
for dx in [x for x in d if x][:3]:
    rr = requests.post(H, json={"type": "metaAndAssetCtxs", "dex": dx["name"]}, timeout=30).json()
    print("DEX", dx["name"], json.dumps([u["name"] for u in rr[0]["universe"]][:40]), json.dumps(rr[1][:1]))
rr = requests.options(H, headers={"Origin": "https://brandonchandler26.github.io", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type"}, timeout=30)
print("CORS", rr.status_code, {k: v for k, v in rr.headers.items() if k.lower().startswith("access-control")})
import yfinance as yf
for t in ["ES=F", "NQ=F", "ZN=F", "CL=F", "GC=F", "BTC=F", "DX-Y.NYB", "6E=F"]:
    try:
        fi = yf.Ticker(t).fast_info
        print("FUT", t, fi.get("lastPrice"), fi.get("previousClose"), fi.get("regularMarketPreviousClose"))
    except Exception as e:
        print("FUTERR", t, e)
df = yf.download(["ES=F", "CL=F"], period="2d", interval="15m", group_by="ticker", progress=False)
print("BARS", df.shape, str(df.index[-1]))
