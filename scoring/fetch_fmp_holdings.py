#!/usr/bin/env python3
# =========================================================================
# FMP HOLDINGS SNAPSHOT — separate data sheet for provider quality checks
# =========================================================================
# WHY: FMP should be tested as its own source before it is allowed to feed the
# conviction engine. This script reads the currently held names from
# docs/conviction.json, fetches FMP-only fundamentals, and writes a dated CSV.
#
# The output is deliberately NOT consumed by score_holdings.py. Compare it with
# the stockanalysis.com snapshot first using compare_fmp_fundamentals.py.

import argparse
import csv
import datetime as _dt
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_CONVICTION = ROOT / "docs" / "conviction.json"
DEFAULT_OUT_DIR = ROOT / "scoring"
FMP_BASE = "https://financialmodelingprep.com/stable"


FIELDS = [
    "ticker", "fmp_symbol", "fetched_at_utc", "fetch_status", "error",
    "price", "market_cap", "mktcap_b", "currency", "exchange",
    "gross_margin", "net_margin", "ps_ratio", "pe_ratio", "pfcf_ratio",
    "peg_ratio",
    "revenue_latest_fy", "revenue_prev_fy", "revenue_growth_latest_fy",
    "gross_profit_latest_fy", "net_income_latest_fy",
    "free_cash_flow_latest_fy", "fcf_positive",
    "source_profile", "source_ratios_ttm", "source_income", "source_cashflow",
]

# FMP generally uses US ADR symbols directly and common exchange suffixes for
# non-US names. Keep this override table explicit so weird provider aliases do
# not silently pollute the sheet.
SYMBOL_OVERRIDES = {
    # FMP search lists the primary European symbols, but the free/stable data
    # endpoints returned empty rows for them in the first audit pull. The OTC
    # equivalents at least expose profile/market-cap data; keep the portfolio
    # ticker unchanged in the output and show the FMP symbol separately.
    "BESI.AS": "BESIY",
    "RHM.DE": "RNMBF",
}


def _num(v):
    if v is None or v == "":
        return None
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def _round(v, n=4):
    return "" if v is None else round(float(v), n)


def _first(payload):
    if isinstance(payload, list):
        return payload[0] if payload else {}
    if isinstance(payload, dict):
        return payload
    return {}


def _pick(dct, *names):
    for name in names:
        v = dct.get(name)
        if v not in (None, ""):
            return v
    return None


def _pct(v):
    """Normalize a ratio or percent to percentage points."""
    x = _num(v)
    if x is None:
        return None
    return x * 100.0 if -2.0 <= x <= 2.0 else x


def _get_json(url, timeout=30):
    req = urllib.request.Request(
        url,
        headers={
            "Accept": "application/json",
            "User-Agent": "Stock-portfolio-FMP-audit/1.0",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read().decode("utf-8")
    payload = json.loads(raw)
    if isinstance(payload, dict) and payload.get("Error Message"):
        raise RuntimeError(payload["Error Message"])
    return payload


def _endpoint(path, symbol, api_key, **params):
    query = {"apikey": api_key}
    if symbol:
        query["symbol"] = symbol
    query.update({k: v for k, v in params.items() if v is not None})
    return f"{FMP_BASE}/{path}?{urllib.parse.urlencode(query)}"


def _held_tickers(path):
    payload = json.loads(Path(path).read_text())
    out = []
    for row in payload.get("records", []):
        if row.get("held") is True:
            t = (row.get("ticker") or "").strip().upper()
            if t:
                out.append(t)
    return sorted(set(out))


def _fmp_symbol(ticker):
    return SYMBOL_OVERRIDES.get(ticker.upper(), ticker.upper())


def fetch_one(ticker, api_key, pause=0.15):
    symbol = _fmp_symbol(ticker)
    now = _dt.datetime.now(_dt.timezone.utc).replace(microsecond=0).isoformat()
    row = {k: "" for k in FIELDS}
    row.update({
        "ticker": ticker,
        "fmp_symbol": symbol,
        "fetched_at_utc": now,
        "fetch_status": "ok",
    })
    errors = []

    def fetch(label, path, **params):
        time.sleep(pause)
        try:
            data = _get_json(_endpoint(path, symbol, api_key, **params))
            row[f"source_{label}"] = "ok"
            return data
        except (urllib.error.URLError, TimeoutError, RuntimeError, json.JSONDecodeError) as exc:
            row[f"source_{label}"] = "missing"
            errors.append(f"{label}: {exc}")
            return []

    profile = _first(fetch("profile", "profile"))
    ratios = _first(fetch("ratios_ttm", "ratios-ttm"))
    income = fetch("income", "income-statement", period="annual", limit=2)
    cashflow = fetch("cashflow", "cash-flow-statement", period="annual", limit=1)

    latest_income = income[0] if isinstance(income, list) and income else {}
    prev_income = income[1] if isinstance(income, list) and len(income) > 1 else {}
    latest_cashflow = cashflow[0] if isinstance(cashflow, list) and cashflow else {}

    price = _num(_pick(profile, "price"))
    market_cap = _num(_pick(profile, "marketCap", "mktCap"))
    revenue = _num(_pick(latest_income, "revenue"))
    revenue_prev = _num(_pick(prev_income, "revenue"))
    fcf = _num(_pick(latest_cashflow, "freeCashFlow"))

    row.update({
        "price": _round(price, 4),
        "market_cap": _round(market_cap, 0),
        "mktcap_b": _round(market_cap / 1e9, 4) if market_cap is not None else "",
        "currency": _pick(profile, "currency") or "",
        "exchange": _pick(profile, "exchange", "exchangeShortName") or "",
        "gross_margin": _round(_pct(_pick(ratios, "grossProfitMarginTTM", "grossProfitMargin")), 4),
        "net_margin": _round(_pct(_pick(ratios, "netProfitMarginTTM", "netProfitMargin")), 4),
        "ps_ratio": _round(_num(_pick(ratios, "priceToSalesRatioTTM", "priceToSalesRatio")), 4),
        "pe_ratio": _round(_num(_pick(ratios, "priceEarningsRatioTTM", "priceEarningsRatio")), 4),
        "pfcf_ratio": _round(_num(_pick(ratios, "priceToFreeCashFlowRatioTTM", "priceToFreeCashFlowsRatioTTM")), 4),
        "peg_ratio": _round(_num(_pick(ratios, "forwardPriceToEarningsGrowthRatioTTM", "priceToEarningsGrowthRatioTTM")), 4),
        "revenue_latest_fy": _round(revenue, 0),
        "revenue_prev_fy": _round(revenue_prev, 0),
        "revenue_growth_latest_fy": _round((revenue / revenue_prev - 1.0) * 100.0, 4)
        if revenue is not None and revenue_prev not in (None, 0.0) else "",
        "gross_profit_latest_fy": _round(_num(_pick(latest_income, "grossProfit")), 0),
        "net_income_latest_fy": _round(_num(_pick(latest_income, "netIncome")), 0),
        "free_cash_flow_latest_fy": _round(fcf, 0),
        "fcf_positive": "" if fcf is None else int(fcf > 0),
    })

    if not profile and not ratios and not income and not cashflow:
        row["fetch_status"] = "missing"
    if errors:
        row["error"] = " | ".join(errors)[:1000]
        if row["fetch_status"] == "ok":
            row["fetch_status"] = "partial"
    return row


def main(argv=None):
    ap = argparse.ArgumentParser(description="Create an FMP-only holdings snapshot CSV.")
    ap.add_argument("--conviction", default=str(DEFAULT_CONVICTION))
    ap.add_argument("--out", default=None, help="Output CSV path. Defaults to scoring/fmp_holdings_<today>.csv")
    ap.add_argument("--api-key-env", default="FMP_API_KEY")
    ap.add_argument("--api-key", default=None, help="FMP API key. Prefer FMP_API_KEY env var.")
    ap.add_argument("--limit", type=int, default=None, help="Debug: fetch only the first N held tickers.")
    args = ap.parse_args(argv)

    api_key = args.api_key or os.environ.get(args.api_key_env)
    if not api_key:
        raise SystemExit(f"Missing FMP API key. Set {args.api_key_env}=<key> and re-run.")

    tickers = _held_tickers(args.conviction)
    if args.limit:
        tickers = tickers[:args.limit]
    out = Path(args.out) if args.out else DEFAULT_OUT_DIR / f"fmp_holdings_{_dt.date.today().isoformat()}.csv"
    out.parent.mkdir(parents=True, exist_ok=True)

    rows = [fetch_one(t, api_key) for t in tickers]
    with out.open("w", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=FIELDS)
        writer.writeheader()
        writer.writerows(rows)
    ok = sum(1 for r in rows if r["fetch_status"] in {"ok", "partial"})
    print(f"Wrote {out} ({ok}/{len(rows)} rows fetched from FMP)")


if __name__ == "__main__":
    main()
