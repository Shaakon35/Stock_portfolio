#!/usr/bin/env python3
# =========================================================================
# FMP VS STOCKANALYSIS AUDIT — compare overlapping fields only
# =========================================================================
# WHY: provider reliability should be judged field-by-field. Some fields are
# naturally comparable (market cap, margins, P/S); others are not the same
# concept across providers (forward PEG vs TTM PEG, latest FY growth vs TTM
# growth). This script keeps those distinctions visible.

import argparse
import csv
import glob
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

COMPARISONS = [
    {
        "field": "mktcap_b",
        "fmp_field": "mktcap_b",
        "kind": "relative",
        "warn": 0.10,
        "bad": 0.20,
        "note": "same concept; FX/provider timing can move this",
    },
    {
        "field": "gross_margin",
        "fmp_field": "gross_margin",
        "kind": "points",
        "warn": 3.0,
        "bad": 7.0,
        "note": "same concept if both use trailing margins",
    },
    {
        "field": "net_margin",
        "fmp_field": "net_margin",
        "kind": "points",
        "warn": 5.0,
        "bad": 10.0,
        "note": "watch GAAP distortions; repo may use operating-margin proxy for some names",
    },
    {
        "field": "ps_ratio",
        "fmp_field": "ps_ratio",
        "kind": "relative",
        "warn": 0.15,
        "bad": 0.30,
        "note": "same concept, but can differ with ADR/share/currency timing",
    },
    {
        "field": "fcf_positive",
        "fmp_field": "fcf_positive",
        "kind": "boolean",
        "warn": 1.0,
        "bad": 1.0,
        "note": "FMP sheet uses latest FY FCF; repo field is trailing FCF positive",
    },
    {
        "field": "ttm_rev_growth",
        "fmp_field": "revenue_growth_latest_fy",
        "kind": "points",
        "warn": 8.0,
        "bad": 18.0,
        "note": "not exact: repo is TTM YoY, FMP sheet computes latest FY YoY",
    },
    {
        "field": "peg",
        "fmp_field": "peg_ratio",
        "kind": "relative",
        "warn": 0.30,
        "bad": 0.60,
        "note": "not exact: repo PEG is forward/source PEG; FMP is often TTM/provider PEG",
    },
]

OUT_FIELDS = [
    "ticker", "field", "stockanalysis_value", "fmp_value", "gap", "gap_pct",
    "status", "note",
]


def _num(v):
    s = (v or "").strip()
    if s == "":
        return None
    try:
        return float(s)
    except ValueError:
        return None


def _latest(pattern):
    cands = sorted(glob.glob(str(pattern)))
    return Path(cands[-1]) if cands else None


def _read_csv_skip_comments(path):
    with Path(path).open(newline="") as fh:
        lines = [ln for ln in fh if not ln.lstrip().startswith("#")]
    return list(csv.DictReader(lines))


def _keyed(path):
    return {
        (row.get("ticker") or "").strip().upper(): row
        for row in _read_csv_skip_comments(path)
        if (row.get("ticker") or "").strip()
    }


def _status(comp, a, b):
    if a is None or b is None:
        return "missing", None, None
    if comp["kind"] == "boolean":
        gap = 0.0 if int(a) == int(b) else 1.0
        return ("ok" if gap == 0.0 else "gap"), gap, None
    if comp["kind"] == "points":
        gap = abs(a - b)
        status = "ok" if gap <= comp["warn"] else ("watch" if gap <= comp["bad"] else "gap")
        return status, gap, None
    if comp["kind"] == "relative":
        denom = max(abs(a), 1e-9)
        gap_pct = abs(b - a) / denom
        status = "ok" if gap_pct <= comp["warn"] else ("watch" if gap_pct <= comp["bad"] else "gap")
        return status, b - a, gap_pct
    raise ValueError(f"unknown comparison kind: {comp['kind']}")


def compare(stockanalysis_path, fmp_path, out_path):
    sa = _keyed(stockanalysis_path)
    fmp = _keyed(fmp_path)
    rows = []
    summary = {
        c["field"]: {"ok": 0, "watch": 0, "gap": 0, "missing": 0}
        for c in COMPARISONS
    }

    for ticker in sorted(fmp):
        fmp_row = fmp[ticker]
        sa_row = sa.get(ticker)
        if not sa_row:
            for comp in COMPARISONS:
                summary[comp["field"]]["missing"] += 1
                rows.append({
                    "ticker": ticker,
                    "field": comp["field"],
                    "stockanalysis_value": "",
                    "fmp_value": fmp_row.get(comp["fmp_field"], ""),
                    "gap": "",
                    "gap_pct": "",
                    "status": "missing",
                    "note": "ticker not present in stockanalysis snapshot",
                })
            continue
        for comp in COMPARISONS:
            a = _num(sa_row.get(comp["field"]))
            b = _num(fmp_row.get(comp["fmp_field"]))
            status, gap, gap_pct = _status(comp, a, b)
            summary[comp["field"]][status] += 1
            rows.append({
                "ticker": ticker,
                "field": comp["field"],
                "stockanalysis_value": "" if a is None else a,
                "fmp_value": "" if b is None else b,
                "gap": "" if gap is None else round(gap, 4),
                "gap_pct": "" if gap_pct is None else round(gap_pct * 100.0, 2),
                "status": status,
                "note": comp["note"],
            })

    with Path(out_path).open("w", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=OUT_FIELDS)
        writer.writeheader()
        writer.writerows(rows)

    return rows, summary


def reliability(summary):
    scored = []
    for field, counts in summary.items():
        total = counts["ok"] + counts["watch"] + counts["gap"]
        if total == 0:
            scored.append((field, "not enough data", None, counts))
            continue
        hard_gap = counts["gap"] / total
        soft_gap = (counts["gap"] + 0.5 * counts["watch"]) / total
        if hard_gap <= 0.10 and soft_gap <= 0.20:
            verdict = "reliable"
        elif hard_gap <= 0.25 and soft_gap <= 0.40:
            verdict = "usable with checks"
        else:
            verdict = "not reliable enough"
        scored.append((field, verdict, round(soft_gap * 100.0, 1), counts))
    return scored


def main(argv=None):
    ap = argparse.ArgumentParser(description="Compare FMP holdings data to the newest StockAnalysis snapshot.")
    ap.add_argument("--stockanalysis", default=None)
    ap.add_argument("--fmp", default=None)
    ap.add_argument("--out", default=None)
    args = ap.parse_args(argv)

    stockanalysis = Path(args.stockanalysis) if args.stockanalysis else _latest(ROOT / "scoring" / "fundamentals_*.csv")
    fmp = Path(args.fmp) if args.fmp else _latest(ROOT / "scoring" / "fmp_holdings_*.csv")
    if not stockanalysis:
        raise SystemExit("No scoring/fundamentals_*.csv snapshot found.")
    if not fmp:
        raise SystemExit("No scoring/fmp_holdings_*.csv snapshot found. Run fetch_fmp_holdings.py first.")
    out = Path(args.out) if args.out else ROOT / "scoring" / f"fmp_vs_stockanalysis_{fmp.stem.replace('fmp_holdings_', '')}.csv"

    _, summary = compare(stockanalysis, fmp, out)
    print(f"Wrote {out}")
    print(f"Compared FMP {fmp.name} against {stockanalysis.name}")
    for field, verdict, score, counts in reliability(summary):
        score_txt = "-" if score is None else f"{score}% soft-gap"
        print(f"{field:16s} {verdict:22s} {score_txt:>12s} {counts}")


if __name__ == "__main__":
    main()
