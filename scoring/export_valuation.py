#!/usr/bin/env python3
# =========================================================================
# VALUATION EXPORTER — deterministic fair-value models for the dashboard
# =========================================================================
# WHY: the GitHub Pages dashboard is static, and the repo's reproducible data
# source is the committed fundamentals CSV. This exporter computes two formula-
# based valuation estimates from that CSV and writes docs/valuation.json.
#
# Manual AlphaSpread values are optional external checks, kept in
# scoring/alphaspread_manual.csv with a date and observed price. They are NOT
# used by the formulas.

import argparse
import csv
import datetime as _dt
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import scoring.score_holdings as S  # noqa: E402

_DEFAULT_CONV = ROOT / "docs" / "conviction.json"
_DEFAULT_ALPHA = ROOT / "scoring" / "alphaspread_manual.csv"
_DEFAULT_OUT = ROOT / "docs" / "valuation.json"
_DEFAULT_PLOT = ROOT / "docs" / "plot_history.json"


def _num(v):
    if v is None:
        return None
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def _round(v, n=2):
    return None if v is None else round(float(v), n)


def _clamp(x, lo, hi):
    return max(lo, min(hi, x))


def _latest_prices(path):
    """Return {ticker: latest close} from committed plot_history.json."""
    p = Path(path)
    if not p.exists():
        return {}
    payload = json.loads(p.read_text())
    out = {}
    for t, row in (payload.get("history") or {}).items():
        closes = row.get("c") or []
        if closes:
            out[t] = _num(closes[-1])
    return out


def _manual_alpha(path):
    """Optional manual AlphaSpread reference values keyed by ticker.

    If multiple screenshots exist for the same ticker, keep the newest dated
    row so older historical screenshots stay auditable without replacing the
    current dashboard reference.
    """
    p = Path(path)
    if not p.exists():
        return {}
    out = {}
    with p.open(newline="") as fh:
        for row in csv.DictReader(fh):
            t = (row.get("ticker") or "").strip().upper()
            if not t:
                continue
            row_out = {
                "asof_date": (row.get("asof_date") or "").strip() or None,
                "price": _num(row.get("price")),
                "value": _num(row.get("alpha_spread_value")),
                "note": (row.get("note") or "").strip(),
            }
            prev = out.get(t)
            if prev and (prev.get("asof_date") or "") > (row_out.get("asof_date") or ""):
                continue
            out[t] = row_out
    return out


def _conviction_records(path):
    payload = json.loads(Path(path).read_text())
    return payload, payload.get("records", [])


def relative_fair_value(price, f, strategy=None):
    """Formula model 1: quality-adjusted fair P/S.

    Answers: what price could the stock deserve today if its sales multiple
    matched its current growth, margins, and business-model quality?
    """
    ps = f.get("ps_ratio")
    rev = f.get("fwd_rev_growth")
    gm = f.get("gross_margin")
    nm = f.get("net_margin")
    eps = f.get("fwd_eps_growth") or 0.0
    if price is None or ps is None or ps <= 0 or rev is None or gm is None or nm is None:
        return None, None
    if strategy == "dca":
        # DCA compounders are mature enough that the relative model should be
        # a steadier fair-multiple check, not a hypergrowth reward engine.
        fair_ps = 2.1 * (1 + rev / 45.0) * ((max(gm, 1.0) / 50.0) ** 0.6) * (1 + nm / 80.0)
    else:
        # Cycle/catalyst names get more credit for growth acceleration, but the
        # formula is still deliberately conservative versus a full DCF.
        fair_ps = 1.5 * (1 + rev / 35.0) * ((max(gm, 1.0) / 50.0) ** 0.7) * (1 + nm / 60.0)
        # Low-revenue-growth companies with strong EPS growth get modest
        # operating-leverage credit (e.g. UBER-style margin catch-up).
        if rev < 25:
            fair_ps += 0.035 * eps
    fair_ps = max(0.3, fair_ps)
    value = price * fair_ps / ps
    return value, fair_ps


_DCF_PLATFORM = {
    "MSFT", "NOW", "WDAY", "ORCL", "ADBE", "CRM", "SNOW", "SHOP", "TEAM",
    "VEEV", "INTU", "ADP", "PAYX",
}
_DCF_HYPERGROWTH = {
    "CRDO", "ALAB", "APP", "RDDT", "NVDA", "IONQ", "NU", "PLTR", "INOD",
}
_DCF_CYCLICAL = {
    "MU", "CCJ", "TSM", "ADI", "ANET", "TXN", "AMAT", "LRCX", "ASML", "BESI.AS",
    "AVGO", "AMD", "INTC", "COHR", "WDC", "STX",
}
_DCF_HEALTHCARE_SPECIAL = {
    "ALNY", "NBIX", "JAZZ", "PODD", "LLY", "TMDX",
}
_DCF_COMMODITY_ASSET = {"CCJ", "WPM"}


def _dcf_profile(ticker, strategy, f):
    """Business-type assumptions for the transparent dashboard DCF."""
    t = (ticker or "").upper()
    rev_g = f.get("fwd_rev_growth") or 0.0
    gm = f.get("gross_margin") or 0.0
    nm = f.get("net_margin") or 0.0
    ps = f.get("ps_ratio") or 0.0

    profile = {
        "years": 5,
        "terminal_cap": 10.5,
        "terminal_mult": 1.0,
        "margin_add": 0.0,
        "discount_adj": 0.0,
        "value_mult": 1.0,
        "g_floor": 0.08,
        "use_cycle_growth": False,
        "base_fcf_floor": 0.05,
    }

    if rev_g > 35:
        profile["years"] = 8
    elif rev_g > 20:
        profile["years"] = 6

    if t in _DCF_PLATFORM or (strategy == "dca" and gm >= 65 and nm >= 15):
        profile.update({
            "years": max(profile["years"], 8),
            "terminal_cap": 14.0,
            "terminal_mult": 1.18,
            "margin_add": 0.025,
            "discount_adj": -0.01,
            "g_floor": 0.10,
        })

    if t in _DCF_HYPERGROWTH or rev_g > 45:
        profile.update({
            "years": max(profile["years"], 8),
            "terminal_cap": max(profile["terminal_cap"], 13.0),
            "terminal_mult": max(profile["terminal_mult"], 1.12),
            "margin_add": profile["margin_add"] + 0.015,
            "discount_adj": min(profile["discount_adj"], -0.005),
            "g_floor": max(profile["g_floor"], 0.10),
        })
        if ps > 25:
            profile["value_mult"] *= 0.75

    if t in _DCF_CYCLICAL or strategy == "cycle":
        profile["use_cycle_growth"] = True
        profile["terminal_mult"] *= 0.78
        profile["value_mult"] *= 0.78
        profile["terminal_cap"] = min(profile["terminal_cap"], 8.5)
        profile["discount_adj"] += 0.01
        profile["g_floor"] = min(profile["g_floor"], 0.07)

    if t in _DCF_HEALTHCARE_SPECIAL:
        profile["terminal_cap"] = max(profile["terminal_cap"], 12.0)
        profile["terminal_mult"] *= 1.08
        profile["value_mult"] *= 0.92
        profile["discount_adj"] += 0.005

    if t in _DCF_COMMODITY_ASSET:
        profile["use_cycle_growth"] = True
        profile["terminal_mult"] *= 1.85
        profile["value_mult"] *= 2.25
        profile["base_fcf_floor"] = 0.08
        profile["terminal_cap"] = max(profile["terminal_cap"], 7.5)

    if nm < 0:
        profile["margin_add"] -= 0.03
        profile["discount_adj"] += 0.015

    return profile


def dcf_fair_value(price, f, ticker=None, strategy=None):
    """Formula model 2: simplified 5-year DCF + terminal sales multiple.

    Answers: what is the business worth today if future growth fades and
    normalized free-cash-flow economics hold?
    """
    mcap = f.get("mktcap_b")
    ps = f.get("ps_ratio")
    rev_g = f.get("fwd_rev_growth")
    eps_g = f.get("fwd_eps_growth")
    gm = f.get("gross_margin")
    nm = f.get("net_margin")
    if (price is None or mcap is None or mcap <= 0 or ps is None or ps <= 0
            or rev_g is None or gm is None or nm is None):
        return None, {}

    profile = _dcf_profile(ticker, strategy, f)
    discount = 0.105 + profile["discount_adj"]
    revenue = mcap / ps
    g0 = _clamp(rev_g / 100.0, -0.05, 0.45)
    if profile["use_cycle_growth"]:
        hist = f.get("rev_growth_hist") or []
        if hist:
            g0 = min(g0, sorted(hist)[len(hist) // 2] / 100.0)
        g0 = _clamp(g0, -0.05, 0.28)
    eps_g = rev_g if eps_g is None else eps_g
    leverage = _clamp(eps_g - rev_g, 0.0, 40.0) * 0.001
    fcf_margin = _clamp(
        (0.48 * nm + 0.08 * gm - 2.0) / 100.0 + leverage + profile["margin_add"],
        profile["base_fcf_floor"],
        0.38,
    )

    pv_fcf = 0.0
    g5 = profile["g_floor"]
    years = profile["years"]
    for y in range(1, years + 1):
        # Fade from current forecast growth to a normalized long-run rate.
        denom = max(1, years - 1)
        g = g0 + (profile["g_floor"] - g0) * ((y - 1) / denom)
        revenue *= (1 + g)
        pv_fcf += (revenue * fcf_margin) / ((1 + discount) ** y)
        g5 = g

    terminal_ps = (
        1.2
        + 16.0 * fcf_margin
        + 4.0 * g5
        + 0.012 * (gm - 50.0)
    )
    terminal_ps = _clamp(terminal_ps, 1.5, profile["terminal_cap"])
    terminal_ps *= profile["terminal_mult"]
    # Mature mega-caps rarely keep a full premium terminal multiple; keep this
    # dampener off hypergrowth mega-caps where the forecast is still exceptional.
    if mcap > 1000 and rev_g < 30:
        terminal_ps *= 0.78
    if mcap > 2500 and rev_g < 30:
        terminal_ps *= 0.88
    # Very high current sales multiples already embed optimism, so a bit of
    # terminal multiple discipline keeps the DCF from exploding.
    if ps > 10:
        terminal_ps *= 0.82

    terminal_value = revenue * terminal_ps
    enterprise_value = pv_fcf + terminal_value / ((1 + discount) ** years)
    value = price * enterprise_value / mcap * profile["value_mult"]
    return value, {
        "revenue_base_b": mcap / ps,
        "fcf_margin": fcf_margin,
        "terminal_ps": terminal_ps,
        "discount_rate": discount,
        "years": years,
    }


def _upside(value, price):
    if value is None or price is None or price <= 0:
        return None
    return (value / price - 1.0) * 100.0


def export_valuation(conviction_path=_DEFAULT_CONV, out_path=_DEFAULT_OUT,
                     csv_path=None, alpha_path=_DEFAULT_ALPHA,
                     plot_path=_DEFAULT_PLOT):
    conv_payload, conv_records = _conviction_records(conviction_path)
    csv_path = csv_path or S.default_csv()
    fund = S.load_fundamentals(csv_path)
    prices = _latest_prices(plot_path)
    alpha = _manual_alpha(alpha_path)

    records = []
    for r in conv_records:
        t = r.get("ticker")
        if not t or t == "SMHV.SW":
            continue
        f = fund.get(t)
        if not f:
            continue
        a = alpha.get(t, {})
        price = a.get("price") or prices.get(t)
        rel_value, fair_ps = relative_fair_value(price, f, r.get("strategy"))
        dcf_value, dcf_meta = dcf_fair_value(price, f, t, r.get("strategy"))
        alpha_value = a.get("value")
        records.append({
            "ticker": t,
            "held": bool(r.get("held")),
            "book_pct": r.get("book_pct", 0.0),
            "strategy": r.get("strategy"),
            "conv": r.get("conv"),
            "grade": r.get("grade"),
            "price": _round(price),
            "relative_value": _round(rel_value),
            "relative_upside_pct": _round(_upside(rel_value, price), 1),
            "relative_fair_ps": _round(fair_ps),
            "dcf_value": _round(dcf_value),
            "dcf_upside_pct": _round(_upside(dcf_value, price), 1),
            "alpha_spread_value": _round(alpha_value),
            "alpha_spread_price": _round(a.get("price")),
            "alpha_spread_asof": a.get("asof_date"),
            "alpha_spread_upside_pct": _round(_upside(alpha_value, a.get("price")), 1),
            "alpha_spread_note": a.get("note"),
            "dcf_fcf_margin_pct": _round((dcf_meta.get("fcf_margin") or 0) * 100.0, 1)
                                  if dcf_meta else None,
            "dcf_terminal_ps": _round(dcf_meta.get("terminal_ps") if dcf_meta else None),
        })

    records.sort(key=lambda x: (
        not x.get("held"),
        -(x.get("book_pct") or 0),
        x.get("ticker") or "",
    ))
    payload = {
        "generated_utc": _dt.datetime.now(_dt.timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        "csv": Path(csv_path).name,
        "conviction_source": Path(conviction_path).name,
        "alpha_spread_source": Path(alpha_path).name if Path(alpha_path).exists() else None,
        "count": len(records),
        "manual_alpha_count": sum(1 for r in records if r.get("alpha_spread_value") is not None),
        "models": {
            "relative_value": "Today fair value from a quality-adjusted fair P/S model",
            "dcf_value": "Today fair value from a simplified 5-year DCF plus terminal sales multiple",
            "alpha_spread_value": "Manual external AlphaSpread screenshot/input",
        },
        "records": records,
    }
    Path(out_path).parent.mkdir(parents=True, exist_ok=True)
    Path(out_path).write_text(json.dumps(payload, indent=2) + "\n")
    print(f"wrote {out_path}  ({len(records)} names, "
          f"{payload['manual_alpha_count']} manual AlphaSpread values)")
    return payload


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--conviction", default=str(_DEFAULT_CONV))
    ap.add_argument("--csv", default=None, help="fundamentals snapshot CSV")
    ap.add_argument("--alpha", default=str(_DEFAULT_ALPHA),
                    help="manual AlphaSpread CSV")
    ap.add_argument("--plot", default=str(_DEFAULT_PLOT),
                    help="plot_history.json for latest prices")
    ap.add_argument("--out", default=str(_DEFAULT_OUT))
    args = ap.parse_args(argv)
    export_valuation(args.conviction, args.out, args.csv, args.alpha, args.plot)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
