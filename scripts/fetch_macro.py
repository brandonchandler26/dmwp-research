"""Treasury yield curve from FRED's public CSV download (no key needed).
  data/macro/yields.json {tenors:[...], d:[dates], s:{tenor:[values]}}
"""
import io
import datetime as dt

import requests

from common import DATA, save_json, update_status

SERIES = [("1M", "DGS1MO"), ("3M", "DGS3MO"), ("6M", "DGS6MO"), ("1Y", "DGS1"), ("2Y", "DGS2"),
          ("3Y", "DGS3"), ("5Y", "DGS5"), ("7Y", "DGS7"), ("10Y", "DGS10"), ("20Y", "DGS20"), ("30Y", "DGS30")]


def main():
    import pandas as pd
    start = (dt.date.today() - dt.timedelta(days=365 * 3)).isoformat()
    frames = {}
    for tenor, sid in SERIES:
        try:
            r = requests.get("https://fred.stlouisfed.org/graph/fredgraph.csv",
                             params={"id": sid, "cosd": start}, timeout=60)
            df = pd.read_csv(io.StringIO(r.text))
            df.columns = ["date", "v"]
            df["v"] = pd.to_numeric(df["v"], errors="coerce")
            frames[tenor] = df.dropna().set_index("date")["v"]
        except Exception as e:  # noqa
            print(f"  FRED fail {sid}: {e}")
    if not frames:
        return
    all_df = pd.DataFrame(frames).dropna(how="all").ffill()
    save_json(DATA / "macro" / "yields.json", {
        "tenors": list(frames.keys()),
        "d": list(all_df.index),
        "s": {k: all_df[k].round(3).tolist() for k in frames},
    })
    update_status("macro", {"ok": len(frames)})


if __name__ == "__main__":
    main()
