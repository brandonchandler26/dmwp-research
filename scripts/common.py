"""Shared helpers for the DMWP Research data robot."""
import json
import math
import os
import datetime as dt
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
CONFIG = ROOT / "config"


def load_json(path, default=None):
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return default


def _clean(o):
    if isinstance(o, float):
        if math.isnan(o) or math.isinf(o):
            return None
        return round(o, 6)
    if isinstance(o, dict):
        return {k: _clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [_clean(v) for v in o]
    return o


def save_json(path, obj, compact=True):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        if compact:
            json.dump(_clean(obj), f, separators=(",", ":"))
        else:
            json.dump(_clean(obj), f, indent=1)


def safe_name(ticker):
    """File-safe ticker: ^VIX -> _VIX, BRK.B -> BRK.B"""
    return ticker.replace("^", "_").replace("/", "-")


def universe():
    """All tickers to pull = config defaults + every ticker in synced models/watchlists."""
    cfg = load_json(CONFIG / "universe.json", {})
    ws = load_json(CONFIG / "workspace.json", {}) or {}
    tickers = []
    for k in ("markets", "sectors", "extra", "futures"):
        tickers += cfg.get(k, [])
    tickers += [t for t in cfg.get("holdings", {}) if not t.startswith("_")]
    for m in ws.get("models", []):
        tickers += [h.get("t") for h in m.get("holdings", [])]
        tickers += parse_blend(m.get("benchmark", ""))
    for wl in ws.get("watchlists", []):
        tickers += wl.get("tickers", [])
    tickers += ws.get("holdingsTrack", [])
    # tickers loaded on demand from the app stay in the daily universe
    for f in sorted((DATA / "ondemand").glob("*.json")):
        st = load_json(f, {}) or {}
        if st.get("ok"):
            tickers.append(st.get("t"))
    out, seen = [], set()
    for t in tickers:
        if not t:
            continue
        t = t.strip().upper()
        if t and t not in seen and t != "CASH":
            seen.add(t)
            out.append(t)
    return out


def parse_blend(s):
    out = []
    for part in (s or "").replace("\n", ",").split(","):
        bits = part.strip().split()
        if bits:
            out.append(bits[0].upper())
    return out


def now_iso():
    return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def update_status(key, info):
    st = load_json(DATA / "status.json", {}) or {}
    st[key] = {"at": now_iso(), **info}
    save_json(DATA / "status.json", st, compact=False)
