"""One-off helper: find the largest actively managed equity ETFs per issuer (uses FMP etf/info descriptions).
Writes data/status/active_discovery.json for review; the tracker's list itself lives in config/active_etfs.json."""
import json
import re

import fmp
from common import DATA, load_json, save_json, now_iso

KEYS = {"JPMorgan": ["jpmorgan", "j.p. morgan"], "Fidelity": ["fidelity"], "BlackRock": ["ishares", "blackrock"],
        "Capital Group": ["capital group"], "T. Rowe Price": ["t. rowe", "t.rowe"], "ARK": ["ark "]}
ACTIVE = re.compile(r"actively[- ]managed|is an active|active(ly)? manage|does not seek to (track|replicate)|not an index fund|uses an active", re.I)


CHECK = ["DYNF", "BAI", "BALI", "THRO", "BLCR", "BGRO", "BLCV", "BTEK", "BMED", "BIDD", "BDVG", "TEK", "BUSA", "BPAY", "BECO", "IWLG", "IWMV", "BRLN", "DYNI", "BMAX", "BINT", "BEMG", "BLCG", "BAMI", "BGLD", "BMID",
         "ARKK", "ARKW", "ARKG", "ARKQ", "ARKF", "ARKX", "ARKD", "ARKT", "ARKY", "ARKV",
         "FBCG", "FBCV", "FMAG", "FGRO", "FFLC", "FDTX", "FBOT", "FDCF", "FENI", "FMDE", "FESM", "FEMR", "FSEG",
         "JIRE", "JGLO", "HELO", "JIVE", "JTEK", "JMEE", "JEMA", "LGDS", "ROCY", "JUSA"]


def check():
    got = fmp.pmap(lambda t: fmp.one("etf/info", symbol=t), CHECK, workers=8)
    out = [{"t": t, "name": (got.get(t) or {}).get("name"), "company": (got.get(t) or {}).get("etfCompany"), "aum": (got.get(t) or {}).get("assetsUnderManagement"),
            "n": (got.get(t) or {}).get("holdingsCount"), "assetClass": (got.get(t) or {}).get("assetClass")} for t in CHECK]
    save_json(DATA / "status" / "active_check.json", {"at": now_iso(), "funds": out}, compact=False)


def main():
    check()
    s = load_json(DATA / "market" / "screener.json", {})
    rows = [dict(zip(s["cols"], r)) for r in s["rows"] if r[10] == "E"]
    cand = []
    for iss, ws in KEYS.items():
        m = sorted([r for r in rows if any(w in (r["nm"] or "").lower() for w in ws)], key=lambda r: -(r["mcap"] or 0))
        cand += [(iss, r) for r in m[: (120 if iss == "BlackRock" else 60)]]
    info = fmp.pmap(lambda t: fmp.one("etf/info", symbol=t), [r["t"] for _, r in cand], workers=8)
    out = []
    for iss, r in cand:
        i = info.get(r["t"]) or {}
        d = i.get("description") or ""
        out.append({"issuer": iss, "t": r["t"], "name": r["nm"], "aum": i.get("assetsUnderManagement") or r["mcap"], "assetClass": i.get("assetClass"),
                    "n": i.get("holdingsCount"), "active": bool(ACTIVE.search(d)), "index": bool(re.search(r"\bindex\b", d, re.I)), "desc": d[:400]})
    save_json(DATA / "status" / "active_discovery.json", {"at": now_iso(), "funds": out}, compact=False)
    print({iss: sum(1 for x in out if x["issuer"] == iss and x["active"]) for iss in KEYS})


if __name__ == "__main__":
    main()
