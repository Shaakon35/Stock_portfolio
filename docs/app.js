/* AI Allocation — Conviction Dashboard
   Loads conviction.json (produced by scoring/score_holdings.py --json) and
   renders a filterable, sortable DATA TABLE. No build step, no dependencies. */

const WAVE_NAMES = {
  W1: "W1 · Silicon", W2: "W2 · Power", W3: "W3 · DC-Infra",
  W4: "W4 · Cloud", W5: "W5 · Software", W6: "W6 · Spec",
  W7: "W7 · Diversify", ET: "ETF look-through", WL: "Watchlist",
};

const GRADE_CLASS = {
  "PRIME": "b-green", "KEEP-DCA": "b-green", "MOMENTUM": "b-blue",
  "QUALITY": "b-blue", "RICH": "b-amber", "STALE": "b-amber",
  "AVOID": "b-red", "IMPAIRED": "b-red",
};

const STRAT_LABEL = {
  dca: "DCA", cycle: "CYCLE", catalyst: "CATALYST", lottery: "LOTTERY", "?": "—",
};

// Glossary, split in two: the engine's own vocabulary, and the standard
// finance metrics the layers are built from. Rendered into the About tab.
const GLOSSARY_CONV = [
  ["CONV", "Conviction — the headline 0–10 score. Higher = a stronger risk-adjusted case for owning the name now. Geometric mean of a reward and a safety term."],
  ["F", "Fundamentals layer (0–10, higher = safer). Business quality, momentum-neutral: margins, forward growth, FCF, margin trajectory and consistency."],
  ["V", "Valuation layer (0–10, higher = cheaper/fairer). PEG first, P/S-vs-growth fallback, plus distance above the 200-day moving average."],
  ["C", "Cycle layer (0–10, higher = earlier/less crowded). Position in the industry wave, chart extension, and whether the name sits on a supply bottleneck."],
  ["Bind", "Binding layer — the lowest of F/V/C, i.e. the dominant risk. Counted a second time inside the safety term."],
  ["Plot", "Opens the Plot tab with this name selected — an interactive price chart you can overlay with other tickers over 1w–5y windows."],
  ["8PT", "The 8-point entry screen (0–8): small + cheap + accelerating checks used for cycle/catalyst names. Rescaled to 0–10 inside the cycle conviction."],
  ["GROWTH", "The 0–10 growth score — how much the business can compound. Drives the reward term for cycle/catalyst names."],
  ["QUALITY", "The DCA quality score — durability of a buy-forever compounder. Replaces GROWTH in the DCA conviction variant."],
  ["RICHNESS", "The DCA price gate (0 = cheap … 1 = stretched). A rich name is bought slower, not skipped; it enters safety as (1 − richness)."],
  ["DCA", "Dollar-cost averaging — a proven compounder you buy on a schedule regardless of price. Graded on quality + valuation, not on being small/explosive."],
  ["CYCLE (strategy)", "A name bought for its position in an industry cycle — graded on the two-axis quadrant (where in the cycle, how cheap)."],
  ["CATALYST", "A name bought for a specific upcoming event; graded on whether the punt's upside is still intact."],
  ["LOTTERY", "A pre-revenue / single-event punt (Binary). High opacity is treated as a red flag, not a neutral."],
  ["Book %", "The name's target weight in the portfolio book. Watch-only names have no book weight."],
  ["Data % (coverage)", "Share of obtainable fundamentals actually present for the name. Below 75% the score is scaled down (a GAP) and the cell turns red."],
  ["GAP", "Coverage < 75% — the score rests on thin data and should be trusted less."],
  ["PEAK?", "A cyclical whose low PEG is fake-cheap on peak-cycle earnings while the chart is extended (the memory/storage trap). Cuts cycle CONV ×0.85."],
  ["MARG?", "An early-cycle name whose net margin is compressing — the cycle tag and the margin data disagree (thesis unwinding or a stale tag). Annotation only; treat its VAL with caution."],
  ["BASE SETUP WATCH", "Pre-breakout setup flag: high-gross, FCF-positive platform/software-like names with forward revenue growth, reasonable P/S, and a depressed or basing chart. This is the bucket for names that have not yet surged."],
  ["EARLY BREAKOUT WATCH", "Starting-to-move flag: the setup is no longer at the bottom, but chart extension is still only early (10–30% above 200DMA)."],
  ["BREAKOUT WATCH", "Confirmed rerating candidate: the same quality/growth setup, now 30–50% above 200DMA, but not yet a mature one-year chase."],
  ["EXTENDED WATCH", "Post-breakout / chase-risk bucket: already >50% above 200DMA, or already up roughly 80%+ over one year / 100%+ over six months / 60%+ over three months. Wait for reset, pullback, or a major estimate upgrade."],
  ["IMP", "Impaired thesis — a curated flag for names where a structural competitive or regulatory event likely makes the forward-growth inputs stale. The grade is forced to IMPAIRED and CONV is haircutted."],
  ["STALE", "Obsolete ticker — a renamed/acquired/merged row that is no longer directly buyable. It is pushed down and commented, but it is not counted as an impaired business thesis."],
  ["Held only", "Filter toggle: show just the names with a live position (Book % > 0), hiding watch-only candidates."],
  ["Wave (W1–W7)", "The AI-allocation basket: W1 Silicon, W2 Power, W3 DC-Infra, W4 Cloud, W5 Software, W6 Spec, W7 Diversify. ET = surfaced via ETF look-through."],
  ["Grade", "The strategy-aware verdict: PRIME / KEEP-DCA (buy), MOMENTUM / QUALITY (hold-ish), RICH (wait for a better price), AVOID / IMPAIRED / STALE (pass). N/A = no fundamentals page exists for the name (e.g. a physical-commodity trust), so it cannot be scored — not a negative verdict."],
];

const GLOSSARY_FIN = [
  ["Market cap", "Market capitalisation — share price × shares outstanding, i.e. the total equity value of the company. Used here to gauge size (small caps can re-rate faster)."],
  ["Revenue growth", "Year-over-year change in sales. 'Forward' = analyst forecast for the next period(s); 'TTM' = trailing twelve months already reported."],
  ["EPS", "Earnings per share — net profit divided by shares outstanding. 'EPS growth' is its year-over-year change; the cleanest per-share read on profitability."],
  ["Net margin", "Net profit ÷ revenue, as a %. What's left after all costs, interest and tax — the bottom-line profitability of every sales dollar."],
  ["Gross margin", "(Revenue − cost of goods sold) ÷ revenue, as a %. Measures the raw profitability of the product before overhead — a proxy for pricing power / model quality."],
  ["Operating margin", "Operating profit ÷ revenue, as a %. Profitability from core operations before interest and tax; used in place of net margin when one-off items distort the bottom line."],
  ["Margin trajectory", "The direction margins are moving over time (expanding vs compressing), not just the level. A rising margin signals improving economics."],
  ["FCF (free cash flow)", "Operating cash flow minus capital expenditure — the actual cash a business generates after funding itself. 'FCF-positive' means it self-funds rather than burning cash."],
  ["P/E", "Price-to-earnings ratio — share price ÷ EPS. How many dollars you pay per dollar of annual earnings; the classic valuation yardstick."],
  ["PEG", "P/E-to-Growth — the P/E ratio divided by the earnings growth rate. Below ~1 looks cheap for the growth, but on a late-cycle name a sub-1 PEG is usually the peak-earnings trap."],
  ["P/S (ps_ratio)", "Price-to-sales ratio — market cap ÷ revenue. A valuation fallback for loss-makers and pre-profit names that have no meaningful P/E or PEG."],
  ["200DMA", "200-day moving average of the price. Distance above it measures how extended the chart is — a proxy for how much optimism is already paid for."],
  ["Chart extension", "How far the price sits above its 200DMA. A large gap means the move is stretched and more of the upside is already priced in."],
  ["Cyclical", "A business whose earnings swing with an industry cycle (memory, energy, mining). Its multiples look cheapest at the peak, which is exactly the danger."],
  ["Bottleneck", "A genuine supply constraint the company sits on (e.g. leading-edge foundry, HBM, power). Scarce capacity supports pricing and defends the cycle position."],
];

// Column definitions: key into a record, header label, alignment, numeric flag.
const COLUMNS = [
  { key: "ticker",   label: "Ticker",   align: "left",   num: false },
  { key: "wave",     label: "Wave",     align: "left",   num: false },
  { key: "strategy", label: "Strategy", align: "left",   num: false },
  { key: "grade",    label: "Grade",    align: "left",   num: false },
  { key: "conv",     label: "CONV",     align: "right",  num: true  },
  { key: "F",        label: "F",        align: "right",  num: true  },
  { key: "V",        label: "V",        align: "right",  num: true  },
  { key: "C",        label: "C",        align: "right",  num: true  },
  { key: "book_pct", label: "Book %",   align: "right",  num: true  },
  { key: "coverage", label: "Data %",   align: "right",  num: true  },
  { key: "plot",     label: "Plot",     align: "center", num: false, sortable: false },
  { key: "comment",  label: "Comment",  align: "center", num: false, sortable: false },
];

const VALUATION_COLUMNS = [
  { key: "ticker", label: "Ticker", align: "left", num: false },
  { key: "held", label: "Held", align: "center", num: false },
  { key: "price", label: "Price", align: "right", num: true },
  { key: "relative_value", label: "Relative Value", align: "right", num: true },
  { key: "relative_upside_pct", label: "Rel. Upside", align: "right", num: true },
  { key: "dcf_value", label: "DCF Value", align: "right", num: true },
  { key: "dcf_upside_pct", label: "DCF Upside", align: "right", num: true },
  { key: "alpha_spread_value", label: "AlphaSpread", align: "right", num: true },
  { key: "alpha_spread_asof", label: "Alpha Date", align: "left", num: false },
  { key: "alpha_spread_price", label: "Alpha Price", align: "right", num: true },
  { key: "conv", label: "CONV", align: "right", num: true },
  { key: "grade", label: "Grade", align: "left", num: false },
];

const state = {
  data: [], view: "stock", wave: "ALL", q: "", heldOnly: false,
  sortKey: "conv", sortDir: -1,   // -1 = descending, 1 = ascending
};

const valuationState = {
  data: [], q: "", heldOnly: true,
  sortKey: "dcf_upside_pct", sortDir: -1,
};

// Price history for the Plot tab, loaded from plot_history.json:
// { ticker: { t: [ISO dates], c: [closes] } }. Empty until loaded.
let PLOT_HISTORY = {};

// Conviction history for the Conviction tab, loaded from conviction_history.json:
// { ticker: { t: [snapshot dates], c: [conviction scores], F, V, C } }.
let CONV_HISTORY = {};

// Buy zones (accumulation bands) loaded from buy_zones.json:
// { ticker: { low, high, source, note } }. Absolute prices; shaded on the Plot
// tab only when a SINGLE ticker is selected. Empty until loaded.
let BUY_ZONES = {};

// Formula fair values + optional manual AlphaSpread reference values, loaded
// from valuation.json. This is deterministic and generated from the committed
// fundamentals snapshot by scoring/export_valuation.py.
let VALUATION_PAYLOAD = null;

// Plot-tab UI state. Series are rebased to % change so different price levels
// compare directly; the range picks the trailing window (default 5y).
const plotState = {
  selected: new Set(),   // tickers currently overlaid
  range: "5y",           // 1w | 1m | 6m | 1y | 2y | 5y | all
  mode: "pct",           // pct (rebased % change) | value (absolute price)
  q: "",                 // ticker filter for the checkbox side panel
};

const convPlotState = {
  selected: new Set(),   // tickers currently overlaid
  range: "all",          // 1m | 6m | 1y | 2y | 5y | all
  q: "",                 // ticker filter for the checkbox side panel
};

// Trailing window length per range, in days (null = all available history).
const PLOT_RANGE_DAYS = {
  "1w": 7, "1m": 31, "6m": 183, "1y": 366, "2y": 731, "5y": 1827, "all": null,
};

// Distinct line colours cycled across overlaid series.
const PLOT_COLORS = [
  "#34d399", "#7dd3fc", "#f5c451", "#f87171", "#c084fc",
  "#fb923c", "#22d3ee", "#a3e635", "#f472b6", "#60a5fa",
  "#facc15", "#4ade80", "#e879f9", "#38bdf8", "#fca5a5",
];

function convTextColor(c) {
  if (c >= 7.5) return "#34d399";      // strong — emerald
  if (c >= 6.0) return "#7dd3fc";      // solid — cyan
  if (c >= 4.5) return "#f5c451";      // middling — amber
  return "#f87171";                    // weak — red
}

async function boot() {
  let payload;
  try {
    const res = await fetch("conviction.json", { cache: "no-store" });
    payload = await res.json();
  } catch (e) {
    document.getElementById("tbody").innerHTML =
      '<tr><td colspan="12" class="empty">Could not load conviction.json. ' +
      'Run <code>PORTFOLIO_USE=ai python3 scoring/score_holdings.py --json</code> first.</td></tr>';
    return;
  }
  state.data = payload.records || [];

  // Price history for the Plot tab. Optional: if it fails to load the rest of
  // the dashboard still works and plot glyphs render disabled.
  try {
    const pres = await fetch("plot_history.json", { cache: "no-store" });
    const ppayload = await pres.json();
    PLOT_HISTORY = ppayload.history || {};
  } catch (e) {
    PLOT_HISTORY = {};
  }

  // Buy zones for the Plot tab. Optional: if it fails to load the chart still
  // works, just without the shaded accumulation band.
  try {
    const zres = await fetch("buy_zones.json", { cache: "no-store" });
    const zpayload = await zres.json();
    BUY_ZONES = zpayload.zones || {};
  } catch (e) {
    BUY_ZONES = {};
  }

  // Conviction history for the Conviction tab. Optional: the main table and
  // price plot still work if the generated history is not present yet.
  try {
    const cres = await fetch("conviction_history.json", { cache: "no-store" });
    const cpayload = await cres.json();
    CONV_HISTORY = cpayload.history || {};
    const meta = document.getElementById("convPlotFootMeta");
    if (meta) {
      meta.textContent = `Generated ${cpayload.generated_utc} · ` +
        `${cpayload.snapshot_count || 0} snapshots · ${cpayload.count || 0} names`;
    }
  } catch (e) {
    CONV_HISTORY = {};
  }

  // Valuation table. Optional: the rest of the dashboard still works if the
  // generated artifact is missing.
  try {
    const vres = await fetch("valuation.json", { cache: "no-store" });
    VALUATION_PAYLOAD = await vres.json();
    valuationState.data = VALUATION_PAYLOAD.records || [];
    const meta = document.getElementById("valuationFootMeta");
    if (meta) {
      meta.textContent = `Generated ${VALUATION_PAYLOAD.generated_utc} · ` +
        `${VALUATION_PAYLOAD.count || 0} names · ` +
        `${VALUATION_PAYLOAD.manual_alpha_count || 0} AlphaSpread manual values`;
    }
  } catch (e) {
    valuationState.data = [];
  }

  // Default the Plot tab to every held name that has price history, so the
  // chart opens pre-populated with the active book instead of empty.
  for (const r of state.data) {
    if (r.held && PLOT_HISTORY[r.ticker]) plotState.selected.add(r.ticker);
    if (r.held && CONV_HISTORY[r.ticker]) convPlotState.selected.add(r.ticker);
  }

  document.getElementById("navMeta").textContent =
    `${payload.count} names · ${payload.held_count} held`;
  document.getElementById("footMeta").textContent =
    `Generated ${payload.generated_utc} · source ${payload.csv}`;

  buildWaveChips();
  buildStats();
  buildGlossary();
  buildHead();
  buildValuationHead();
  wireControls();
  wireValuationControls();
  wirePlotControls();
  wireConvPlotControls();
  render();
}

// Render the two glossary lists into the About tab.
function buildGlossary() {
  const fill = (id, rows) => {
    const dl = document.getElementById(id);
    if (!dl) return;
    dl.innerHTML = rows.map(([term, def]) =>
      `<div class="gloss-row">
         <dt>${term}</dt>
         <dd>${def}</dd>
       </div>`).join("");
  };
  fill("glossaryConv", GLOSSARY_CONV);
  fill("glossaryFin", GLOSSARY_FIN);
}

function buildWaveChips() {
  const wrap = document.getElementById("waveFilters");
  const waves = ["ALL", ...Object.keys(WAVE_NAMES).filter(
    w => state.data.some(r => r.wave === w))];
  wrap.innerHTML = "";
  waves.forEach(w => {
    const b = document.createElement("button");
    b.className = "chip" + (w === state.wave ? " chip-on" : "");
    b.textContent = w === "ALL" ? "All waves" : w;
    b.onclick = () => { state.wave = w; syncChips(); render(); };
    b.dataset.wave = w;
    wrap.appendChild(b);
  });
}

function syncChips() {
  document.querySelectorAll(".chip").forEach(c =>
    c.classList.toggle("chip-on", c.dataset.wave === state.wave));
}

function buildStats() {
  const held = state.data.filter(r => r.held);
  const avg = held.length
    ? (held.reduce((s, r) => s + r.conv, 0) / held.length) : 0;
  // "Top" is the highest-conviction name across the WHOLE universe (held +
  // watchlist), not just held — otherwise a watchlist leader like FICO is
  // hidden behind the top held name.
  const top = state.data.reduce((a, r) => r.conv > a.conv ? r : a, { conv: -1 });
  const book = held.reduce((s, r) => s + r.book_pct, 0);
  const impaired = state.data.filter(r => r.impaired);
  const stale = state.data.filter(r => r.stale);
  const base = state.data.filter(r => r.breakout_watch === "BASE SETUP WATCH");
  const early = state.data.filter(r => r.breakout_watch === "EARLY BREAKOUT WATCH");
  const breakout = state.data.filter(r => r.breakout_watch === "BREAKOUT WATCH");
  const extended = state.data.filter(r => r.breakout_watch === "EXTENDED WATCH");
  const stats = [
    ["Held names", held.length],
    ["Avg conviction", avg.toFixed(2)],
    ["Top", top.ticker ? `${top.ticker} ${top.conv.toFixed(2)}` : "—"],
    ["Base setup", base.length],
    ["Early BO", early.length],
    ["Breakout", breakout.length],
    ["Extended", extended.length],
    ["Impaired", impaired.length],
    ["Stale", stale.length],
    ["Book covered", book.toFixed(0) + "%"],
    ["Total names", state.data.length],
  ];
  document.getElementById("statBar").innerHTML = stats.map(([l, v]) =>
    `<div class="stat"><div class="stat-val">${v}</div>` +
    `<div class="stat-lab">${l}</div></div>`).join("");
}

// Build the sortable header row once; clicking a th sets the sort key/dir.
function buildHead() {
  const thead = document.getElementById("thead");
  thead.innerHTML = "<tr>" + COLUMNS.map(c =>
    `<th data-key="${c.key}" class="th-${c.align}${c.num ? " th-num" : ""}">` +
    `<span class="th-lab">${c.label}</span><span class="th-arrow"></span></th>`
  ).join("") + "</tr>";
  thead.querySelectorAll("th").forEach(th => {
    const colDef = COLUMNS.find(c => c.key === th.dataset.key);
    if (colDef && colDef.sortable === false) return;  // plot column: not sortable
    th.onclick = () => {
      const k = th.dataset.key;
      if (state.sortKey === k) {
        state.sortDir *= -1;                 // toggle direction
      } else {
        state.sortKey = k;
        // numeric columns default to descending, text to ascending
        const col = COLUMNS.find(c => c.key === k);
        state.sortDir = col && col.num ? -1 : 1;
      }
      render();
    };
  });
}

function wireControls() {
  document.querySelectorAll(".tab").forEach(t => {
    t.onclick = () => {
      document.querySelectorAll(".tab").forEach(x =>
        x.classList.remove("tab-active"));
      t.classList.add("tab-active");
      state.view = t.dataset.view;
      render();
    };
  });
  // "methodology" link in the table footer jumps to the About tab.
  const footAbout = document.getElementById("footAbout");
  if (footAbout) footAbout.onclick = e => {
    e.preventDefault();
    document.querySelector('.tab[data-view="about"]').click();
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  document.getElementById("search").oninput = e => {
    state.q = e.target.value.trim().toUpperCase(); render();
  };
  document.getElementById("heldOnly").onchange = e => {
    state.heldOnly = e.target.checked; render();
  };
}

function buildValuationHead() {
  const thead = document.getElementById("valuationThead");
  if (!thead) return;
  thead.innerHTML = "<tr>" + VALUATION_COLUMNS.map(c =>
    `<th data-key="${c.key}" class="th-${c.align}${c.num ? " th-num" : ""}">` +
    `<span class="th-lab">${c.label}</span><span class="th-arrow"></span></th>`
  ).join("") + "</tr>";
  thead.querySelectorAll("th").forEach(th => {
    th.onclick = () => {
      const k = th.dataset.key;
      if (valuationState.sortKey === k) valuationState.sortDir *= -1;
      else {
        valuationState.sortKey = k;
        const col = VALUATION_COLUMNS.find(c => c.key === k);
        valuationState.sortDir = col && col.num ? -1 : 1;
      }
      renderValuation();
    };
  });
}

function wireValuationControls() {
  const search = document.getElementById("valuationSearch");
  if (search) search.oninput = e => {
    valuationState.q = e.target.value.trim().toUpperCase();
    renderValuation();
  };
  const held = document.getElementById("valuationHeldOnly");
  if (held) held.onchange = e => {
    valuationState.heldOnly = e.target.checked;
    renderValuation();
  };
}

function sortRows(rows) {
  const k = state.sortKey, dir = state.sortDir;
  const col = COLUMNS.find(c => c.key === k);
  const num = col && col.num;
  return rows.sort((a, b) => {
    let av = a[k], bv = b[k];
    if (num) return ((av ?? 0) - (bv ?? 0)) * dir;
    av = String(av ?? ""); bv = String(bv ?? "");
    return av.localeCompare(bv) * dir;
  });
}

function sortValuationRows(rows) {
  const k = valuationState.sortKey, dir = valuationState.sortDir;
  const col = VALUATION_COLUMNS.find(c => c.key === k);
  const num = col && col.num;
  return rows.sort((a, b) => {
    let av = a[k], bv = b[k];
    if (num) return ((av ?? -Infinity) - (bv ?? -Infinity)) * dir;
    av = String(av ?? ""); bv = String(bv ?? "");
    return av.localeCompare(bv) * dir;
  });
}

function money(v) {
  return v == null ? '<span class="mut">—</span>' : `$${Number(v).toFixed(2)}`;
}

function pctCell(v) {
  if (v == null) return '<span class="mut">—</span>';
  const cls = v >= 10 ? "up-good" : v <= -10 ? "up-bad" : "mut";
  return `<span class="${cls}">${v >= 0 ? "+" : ""}${Number(v).toFixed(1)}%</span>`;
}

function valuationRow(r) {
  const gradeClass = GRADE_CLASS[r.grade] || "b-mut";
  const conv = r.conv == null
    ? '<span class="mut">—</span>'
    : `<b>${Number(r.conv).toFixed(2)}</b>`;
  const convStyle = r.conv == null ? "" : `style="color:${convTextColor(r.conv)}"`;
  const held = r.held ? '<span class="badge b-green">HELD</span>' : '<span class="mut">—</span>';
  return `<tr>
    <td class="td-tkr"><a href="https://finance.yahoo.com/quote/${r.ticker}" target="_blank" rel="noopener">${r.ticker}</a></td>
    <td class="td-center">${held}</td>
    <td class="td-num">${money(r.price)}</td>
    <td class="td-num">${money(r.relative_value)}</td>
    <td class="td-num">${pctCell(r.relative_upside_pct)}</td>
    <td class="td-num">${money(r.dcf_value)}</td>
    <td class="td-num">${pctCell(r.dcf_upside_pct)}</td>
    <td class="td-num">${money(r.alpha_spread_value)}</td>
    <td>${r.alpha_spread_asof || '<span class="mut">—</span>'}</td>
    <td class="td-num">${money(r.alpha_spread_price)}</td>
    <td class="td-num td-conv" ${convStyle}>${conv}</td>
    <td><span class="badge ${gradeClass}">${r.grade || "—"}</span></td>
  </tr>`;
}

function syncValuationHead() {
  document.querySelectorAll("#valuationThead th").forEach(th => {
    const on = th.dataset.key === valuationState.sortKey;
    th.classList.toggle("sorted", on);
    const arrow = th.querySelector(".th-arrow");
    arrow.textContent = on ? (valuationState.sortDir === -1 ? "▼" : "▲") : "";
  });
}

function renderValuation() {
  let rows = [...valuationState.data];
  if (valuationState.heldOnly) rows = rows.filter(r => r.held);
  if (valuationState.q) {
    rows = rows.filter(r => String(r.ticker || "").toUpperCase().includes(valuationState.q));
  }
  rows = sortValuationRows(rows);
  const tbody = document.getElementById("valuationTbody");
  const empty = document.getElementById("valuationEmpty");
  if (tbody) tbody.innerHTML = rows.map(valuationRow).join("");
  if (empty) empty.hidden = rows.length > 0;
  syncValuationHead();
}

// A single table row.
function row(r) {
  // No-fundamentals names (has_data=false, e.g. SRUUF — a physical-commodity
  // trust with no company financials page) have no meaningful score. Render
  // them as N/A rather than a misleading AVOID / 0.00, which would imply a
  // negative fundamental verdict on a name that simply cannot be scored.
  const noData = r.has_data === false;
  const gc = noData ? "b-mut" : (GRADE_CLASS[r.grade] || "b-mut");

  const layer = (k, v) =>
    noData
      ? `<td class="td-num td-layer mut">—</td>`
      : `<td class="td-num td-layer"><span class="lcell">` +
        `<span class="ltrack"><span class="lbar lf-${k}" style="width:${v * 10}%"></span></span>` +
        `<b>${v.toFixed(1)}</b></span></td>`;

  const bookStr = r.held
    ? `${r.book_pct.toFixed(2)}`
    : `<span class="mut">—</span>`;

  const gradeCell = noData ? "N/A" : r.grade;
  const flags = [
    r.peak ? `<span class="badge b-amber">PEAK</span>` : "",
    r.marg ? `<span class="badge b-amber">MARG</span>` : "",
    r.breakout_watch === "BASE SETUP WATCH" ? `<span class="badge b-blue" title="Base setup watch: pre-breakout candidate with platform economics and a depressed chart">BASE</span>` : "",
    r.breakout_watch === "EARLY BREAKOUT WATCH" ? `<span class="badge b-blue" title="Early breakout watch: strong setup, starting to move but not mature yet">EARLY BO</span>` : "",
    r.breakout_watch === "BREAKOUT WATCH" ? `<span class="badge b-green" title="Breakout watch: rerating candidate; CONV stays entry-disciplined">BREAKOUT</span>` : "",
    r.breakout_watch === "EXTENDED WATCH" ? `<span class="badge b-amber" title="Extended watch: already broke out too far; wait for reset or pullback">EXTENDED</span>` : "",
    r.stale ? `<span class="badge b-amber" title="${r.stale_note || "Stale ticker"}">STALE</span>` : "",
    r.impaired ? `<span class="badge b-red" title="${r.impairment_note || "Impaired thesis"}">IMP</span>` : "",
  ].filter(Boolean).join(" ");
  const convCell = noData
    ? `<span class="mut">—</span>`
    : `<b>${r.conv.toFixed(2)}</b>`;
  const convStyle = noData ? "" : `style="color:${convTextColor(r.conv)}"`;

  return `<tr>
    <td class="td-tkr"><a href="https://finance.yahoo.com/quote/${r.ticker}" target="_blank" rel="noopener">${r.ticker}</a></td>
    <td class="mut">${r.wave}</td>
    <td>${STRAT_LABEL[r.strategy] || r.strategy}</td>
    <td><span class="badge ${gc}">${gradeCell}</span>${flags ? ` <span class="flagrow">${flags}</span>` : ""}</td>
    <td class="td-num td-conv" ${convStyle}>${convCell}</td>
    ${layer("F", r.F)}${layer("V", r.V)}${layer("C", r.C)}
    <td class="td-num">${bookStr}</td>
    <td class="td-num ${r.coverage < 75 ? "gap" : ""}">${r.coverage}</td>
    <td class="td-plot">${plotIconCell(r.ticker)}</td>
    <td class="td-comment">${commentIconCell(r)}</td>
  </tr>`;
}

// Clickable chart glyph for a table row. Disabled (greyed) when the ticker has
// no price history in plot_history.json. Clicking opens the Plot tab with the
// ticker selected.
function plotIconCell(ticker) {
  const has = PLOT_HISTORY && PLOT_HISTORY[ticker];
  const svg =
    '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" ' +
    'stroke="currentColor" stroke-width="1.4" stroke-linecap="round" ' +
    'stroke-linejoin="round" aria-hidden="true">' +
    '<polyline points="1,15 1,1"/><polyline points="1,15 15,15"/>' +
    '<polyline points="2,11 6,6 9,9 14,2"/></svg>';
  if (!has) {
    return `<span class="plot-ico plot-ico-off" title="No price history">${svg}</span>`;
  }
  return `<button type="button" class="plot-ico" title="Plot ${ticker}" ` +
         `onclick="openPlotFor('${ticker}')">${svg}</button>`;
}

function commentIconCell(r) {
  const has = Boolean(r.comment);
  const svg =
    '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" ' +
    'stroke="currentColor" stroke-width="1.5" stroke-linecap="round" ' +
    'stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M3 3.5h10v7H6l-3 2.5V3.5z"/>' +
    '<path d="M5.5 6h5M5.5 8.5h3"/></svg>';
  if (!has) {
    return `<span class="comment-ico comment-ico-off" title="No comment">${svg}</span>`;
  }
  return `<button type="button" class="comment-ico comment-ico-on" ` +
         `title="Comment for ${r.ticker}" onclick="openCommentFor('${r.ticker}')">${svg}</button>`;
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[ch]));
}

function openCommentFor(ticker) {
  const r = state.data.find(x => x.ticker === ticker);
  if (!r || !r.comment) return;
  let modal = document.getElementById("commentModal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "commentModal";
    modal.className = "comment-modal";
    modal.innerHTML =
      '<div class="comment-card" role="dialog" aria-modal="true" aria-labelledby="commentTitle">' +
      '  <button type="button" class="comment-close" aria-label="Close comment" onclick="closeComment()">×</button>' +
      '  <div class="comment-meta" id="commentDate"></div>' +
      '  <h2 id="commentTitle"></h2>' +
      '  <p id="commentText"></p>' +
      '</div>';
    modal.onclick = e => { if (e.target === modal) closeComment(); };
    document.body.appendChild(modal);
  }
  document.getElementById("commentDate").textContent = r.comment_date || "Undated";
  document.getElementById("commentTitle").textContent = `${r.ticker} comment`;
  document.getElementById("commentText").textContent = r.comment;
  modal.hidden = false;
}

function closeComment() {
  const modal = document.getElementById("commentModal");
  if (modal) modal.hidden = true;
}

// Reflect the active sort key/direction in the header arrows.
function syncHead() {
  document.querySelectorAll("#thead th").forEach(th => {
    const on = th.dataset.key === state.sortKey;
    th.classList.toggle("sorted", on);
    const arrow = th.querySelector(".th-arrow");
    arrow.textContent = on ? (state.sortDir === -1 ? "▼" : "▲") : "";
  });
}

function render() {
  // Toggle between the data table, the Plot tab, and About.
  const isAbout = state.view === "about";
  const isPlot = state.view === "plot";
  const isConvPlot = state.view === "convplot";
  const isValuation = state.view === "valuation";
  document.getElementById("dashboardView").hidden = isAbout || isPlot || isConvPlot || isValuation;
  document.getElementById("aboutView").hidden = !isAbout;
  const plotView = document.getElementById("plotView");
  if (plotView) plotView.hidden = !isPlot;
  const convPlotView = document.getElementById("convPlotView");
  if (convPlotView) convPlotView.hidden = !isConvPlot;
  const valuationView = document.getElementById("valuationView");
  if (valuationView) valuationView.hidden = !isValuation;
  if (isAbout) return;
  if (isPlot) { renderPlot(); return; }
  if (isConvPlot) { renderConvPlot(); return; }
  if (isValuation) { renderValuation(); return; }

  let rows = [...state.data];
  if (state.heldOnly) rows = rows.filter(r => r.held);
  if (state.wave !== "ALL") rows = rows.filter(r => r.wave === state.wave);
  if (state.q) rows = rows.filter(r => r.ticker.toUpperCase().includes(state.q));
  rows = sortRows(rows);

  const tbody = document.getElementById("tbody");
  const empty = document.getElementById("empty");
  tbody.innerHTML = rows.map(row).join("");
  empty.hidden = rows.length > 0;
  syncHead();
}

// ==========================================================================
// PLOT TAB — interactive multi-ticker price chart (client-side SVG)
// ==========================================================================

// Called by a table row's plot glyph: switch to the Plot tab and select the
// ticker (adding it to any existing overlay).
function openPlotFor(ticker) {
  if (!PLOT_HISTORY[ticker]) return;
  plotState.selected.add(ticker);
  const tab = document.querySelector('.tab[data-view="plot"]');
  if (tab) tab.click();       // click() runs wireControls -> sets view + render
  else { state.view = "plot"; render(); }
}

// Wire the Plot tab's search box and range buttons once at boot.
function wirePlotControls() {
  const search = document.getElementById("plotSearch");
  if (search) search.oninput = e => {
    plotState.q = e.target.value.trim().toUpperCase();
    renderPlotList();
  };
  document.querySelectorAll(".plot-range-btn").forEach(btn => {
    btn.onclick = () => {
      plotState.range = btn.dataset.range;
      syncPlotRange();
      drawPlot();
    };
  });
  document.querySelectorAll(".plot-mode-btn").forEach(btn => {
    btn.onclick = () => {
      plotState.mode = btn.dataset.mode;
      syncPlotMode();
      drawPlot();
    };
  });
  const clear = document.getElementById("plotClear");
  if (clear) clear.onclick = () => {
    plotState.selected.clear();
    renderPlotList();
    drawPlot();
  };
  syncPlotRange();
  syncPlotMode();
}

function syncPlotRange() {
  document.querySelectorAll(".plot-range-btn").forEach(btn =>
    btn.classList.toggle("plot-range-on", btn.dataset.range === plotState.range));
}

function syncPlotMode() {
  document.querySelectorAll(".plot-mode-btn").forEach(btn =>
    btn.classList.toggle("plot-mode-on", btn.dataset.mode === plotState.mode));
}

// Full Plot-tab render: side checkbox list + chart.
function renderPlot() {
  renderPlotList();
  drawPlot();
}

// The left-hand checkbox panel: every ticker with price history, filtered by
// the plot search box, held/selected names first.
function renderPlotList() {
  const box = document.getElementById("plotList");
  if (!box) return;
  const heldSet = new Set(state.data.filter(r => r.held).map(r => r.ticker));
  let names = Object.keys(PLOT_HISTORY);
  if (plotState.q) names = names.filter(t => t.toUpperCase().includes(plotState.q));
  // Sort: selected first, then held, then alphabetical.
  names.sort((a, b) => {
    const sa = plotState.selected.has(a), sb = plotState.selected.has(b);
    if (sa !== sb) return sa ? -1 : 1;
    const ha = heldSet.has(a), hb = heldSet.has(b);
    if (ha !== hb) return ha ? -1 : 1;
    return a.localeCompare(b);
  });
  box.innerHTML = names.map(t => {
    const on = plotState.selected.has(t) ? " checked" : "";
    const held = heldSet.has(t) ? ' <span class="plot-held">held</span>' : "";
    return `<label class="plot-check"><input type="checkbox" value="${t}"${on}>` +
           `<span>${t}</span>${held}</label>`;
  }).join("") ||
    '<div class="plot-empty">No tickers match.</div>';
  box.querySelectorAll("input[type=checkbox]").forEach(cb => {
    cb.onchange = () => {
      if (cb.checked) plotState.selected.add(cb.value);
      else plotState.selected.delete(cb.value);
      updatePlotCount();
      drawPlot();
    };
  });
  updatePlotCount();
}

function updatePlotCount() {
  const count = document.getElementById("plotCount");
  if (count) count.textContent = `${plotState.selected.size} selected`;
}

// Slice a series to the current range window.
function plotWindow(entry) {
  const days = PLOT_RANGE_DAYS[plotState.range];
  const t = entry.t, c = entry.c;
  if (days == null) return { t: t.slice(), c: c.slice() };
  const last = new Date(t[t.length - 1] + "T00:00:00Z").getTime();
  const cutoff = last - days * 86400000;
  const ot = [], oc = [];
  for (let i = 0; i < t.length; i++) {
    if (new Date(t[i] + "T00:00:00Z").getTime() >= cutoff) { ot.push(t[i]); oc.push(c[i]); }
  }
  if (!ot.length) { ot.push(t[t.length - 1]); oc.push(c[c.length - 1]); }
  return { t: ot, c: oc };
}

// Pick a "nice" gridline step covering `span` in at most `maxTicks` steps.
// Rounds up to the nearest 1/2/5 × 10ⁿ. `floor` sets the finest allowed step:
// 10 for the % axis (clean 10%+ increments 0,10,20,… / 0,20,40,…), but a small
// value (≈0) for the absolute-price axis so low-priced names still get gridlines.
function niceStep(span, maxTicks, floor = 10) {
  const raw = Math.max(span, Number.MIN_VALUE) / Math.max(maxTicks, 1);
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / pow;           // 1..10
  const nice = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
  return Math.max(nice * pow, floor);
}

const MON_ABBR = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];

// Build ~10 x-axis ticks as calendar month labels (JAN25, JUN, …) landing on
// aligned month boundaries, rather than raw data dates. The month step is
// chosen so a wide window gets ~10 ticks (5y → semiannual: JAN & JUN each year;
// 2y → every 2 months; 1y → monthly). The year is only shown on January ticks
// (JAN25) so year boundaries stand out; other ticks show the month alone (JUN).
// Short windows (≤ ~2 months) fall back to day labels ("5 JAN"). Each tick is
// mapped to the nearest data index so it aligns with the plotted points.
// Returns [{ i, label }] sorted by index.
function xAxisTicks(refDates) {
  const n = refDates.length;
  if (n <= 1) return [{ i: 0, label: refDates[0] || "" }];
  const rd = refDates.map(d => new Date(d + "T00:00:00Z"));
  const first = rd[0], last = rd[n - 1];
  const spanDays = (last - first) / 86400000;

  // Nearest data index to a given timestamp (binary search + neighbour check).
  const nearest = t => {
    let lo = 0, hi = n - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (rd[m].getTime() < t) lo = m + 1; else hi = m; }
    if (lo > 0 && Math.abs(rd[lo - 1].getTime() - t) < Math.abs(rd[lo].getTime() - t)) lo--;
    return lo;
  };

  // Short window: day-level labels, ~7 evenly spaced by index.
  if (spanDays <= 62) {
    const count = Math.min(7, n);
    const out = [];
    for (let k = 0; k < count; k++) {
      const i = Math.round(k * (n - 1) / (count - 1 || 1));
      const dt = rd[i];
      out.push({ i, label: dt.getUTCDate() + " " + MON_ABBR[dt.getUTCMonth()] });
    }
    return dedupeByIndex(out);
  }

  // Longer window: aligned month-boundary ticks. Pick the smallest month step
  // that keeps the tick count ≤ 12 (≈ 10 target).
  const spanMonths = (last.getUTCFullYear() - first.getUTCFullYear()) * 12 +
                     (last.getUTCMonth() - first.getUTCMonth());
  const STEPS = [1, 2, 3, 6, 12, 24, 60];
  let step = STEPS[STEPS.length - 1];
  for (const s of STEPS) { if (spanMonths / s <= 10) { step = s; break; } }
  // Which months of the year get a tick, per step (6 → JAN & JUN as requested).
  const MOY = { 1: [0,1,2,3,4,5,6,7,8,9,10,11], 2: [0,2,4,6,8,10],
                3: [0,3,6,9], 6: [0,5], 12: [0], 24: [0], 60: [0] };
  const months = MOY[step] || [0];
  const yearStep = step >= 12 ? step / 12 : 1;
  const tol = 20 * 86400000;   // include boundaries just outside the window
  const out = [];
  for (let y = first.getUTCFullYear(); y <= last.getUTCFullYear(); y += yearStep) {
    for (const m of months) {
      const t = Date.UTC(y, m, 1);
      if (t < first.getTime() - tol || t > last.getTime() + tol) continue;
      out.push({ i: nearest(t),
                 label: m === 0 ? MON_ABBR[0] + String(y).slice(-2) : MON_ABBR[m] });
    }
  }
  return dedupeByIndex(out);
}

// Drop ticks that collapse onto the same data index (keep the first), sorted.
function dedupeByIndex(ticks) {
  const seen = new Set(), out = [];
  ticks.sort((a, b) => a.i - b.i);
  for (const t of ticks) { if (!seen.has(t.i)) { seen.add(t.i); out.push(t); } }
  return out;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[ch]));
}

function ensurePlotTooltip(svg) {
  const chart = svg.closest(".plot-chart");
  if (!chart) return null;
  let tip = chart.querySelector(".plot-tooltip");
  if (!tip) {
    tip = document.createElement("div");
    tip.className = "plot-tooltip";
    chart.appendChild(tip);
  }
  return tip;
}

function movePlotTooltip(svg, ev, html) {
  const tip = ensurePlotTooltip(svg);
  if (!tip) return;
  const chart = svg.closest(".plot-chart");
  const box = chart.getBoundingClientRect();
  tip.innerHTML = html;
  tip.style.display = "block";
  const pad = 12;
  let x = ev.clientX - box.left + pad;
  let y = ev.clientY - box.top + pad;
  const tw = tip.offsetWidth || 180;
  const th = tip.offsetHeight || 70;
  if (x + tw > box.width - 6) x = ev.clientX - box.left - tw - pad;
  if (y + th > box.height - 6) y = ev.clientY - box.top - th - pad;
  tip.style.left = Math.max(6, x) + "px";
  tip.style.top = Math.max(6, y) + "px";
}

function hidePlotTooltip(svg) {
  const tip = ensurePlotTooltip(svg);
  if (tip) tip.style.display = "none";
}

function addHoverPoint(svg, mk, attrs, htmlBuilder) {
  const dot = mk("circle", {
    ...attrs,
    r: 3.1,
    class: "plot-point",
  });
  dot.addEventListener("mouseenter", ev =>
    movePlotTooltip(svg, ev, htmlBuilder()));
  dot.addEventListener("mousemove", ev =>
    movePlotTooltip(svg, ev, htmlBuilder()));
  dot.addEventListener("mouseleave", () => hidePlotTooltip(svg));
  svg.appendChild(dot);
}

// Draw the SVG chart for the selected tickers, rebased to % change.
function drawPlot() {
  const svg = document.getElementById("plotSvg");
  const legend = document.getElementById("plotLegend");
  if (!svg) return;
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  if (legend) legend.innerHTML = "";

  const W = 900, H = 460, padL = 56, padR = 18, padT = 18, padB = 40;
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const NS = "http://www.w3.org/2000/svg";
  const mk = (tag, attrs) => {
    const el = document.createElementNS(NS, tag);
    for (const k in attrs) el.setAttribute(k, attrs[k]);
    return el;
  };

  const sel = [...plotState.selected].filter(t => PLOT_HISTORY[t]);
  if (!sel.length) {
    const msg = mk("text", { x: W / 2, y: H / 2, "text-anchor": "middle",
      fill: "#8b98a5", "font-size": "15" });
    msg.textContent = "Select one or more tickers to plot.";
    svg.appendChild(msg);
    return;
  }

  // Y-axis mode: rebased % change (compare names at different price levels) or
  // absolute price/value (each name's real quote). Value mode is only useful for
  // a single name, since overlaying different price levels is meaningless.
  const valueMode = plotState.mode === "value";

  // Build the plotted series; track global min/max + the longest for the x-axis.
  // `vals` holds what is actually plotted (% in pct mode, price in value mode);
  // `ret` always holds the window % return for the legend.
  const series = [];
  let gmin = Infinity, gmax = -Infinity, refDates = null, maxLen = 0;
  sel.forEach((tk, i) => {
    const win = plotWindow(PLOT_HISTORY[tk]);
    const base = win.c[0];
    const ret = win.c.map(v => base ? (v / base - 1) * 100 : 0);
    const vals = valueMode ? win.c.slice() : ret;
    for (const v of vals) { if (v < gmin) gmin = v; if (v > gmax) gmax = v; }
    if (win.t.length > maxLen) { maxLen = win.t.length; refDates = win.t; }
    series.push({ ticker: tk, dates: win.t, prices: win.c, vals, ret,
                  color: PLOT_COLORS[i % PLOT_COLORS.length] });
  });
  if (!isFinite(gmin)) return;

  // Buy zone: only shown when EXACTLY ONE ticker is selected (a band is an
  // absolute price range, meaningless overlaid across rebased multi-name %).
  // In value mode the band's low/high are plotted as-is (absolute price); in
  // pct mode they are converted to % of THIS series' window base (matching the
  // chart's rebase). Either way the axis is widened so the band stays visible.
  let bandPct = null;
  if (sel.length === 1) {
    const tk = sel[0];
    const z = BUY_ZONES[tk];
    if (z && isFinite(z.low) && isFinite(z.high)) {
      const base = plotWindow(PLOT_HISTORY[tk]).c[0];
      if (base) {
        const lo = valueMode ? z.low  : (z.low  / base - 1) * 100;
        const hi = valueMode ? z.high : (z.high / base - 1) * 100;
        bandPct = { lo: Math.min(lo, hi), hi: Math.max(lo, hi),
                    source: z.source, low: z.low, high: z.high };
        if (bandPct.lo < gmin) gmin = bandPct.lo;
        if (bandPct.hi > gmax) gmax = bandPct.hi;
      }
    }
  }

  if (gmin === gmax) { gmin -= 1; gmax += 1; }

  // Snap the axis to a "nice" round step (1/2/5 × 10ⁿ) so gridlines land on tidy
  // multiples instead of arbitrary values. The % axis is floored at 10 (clean
  // 10%+ increments); the value axis has no floor so low-priced names still get
  // gridlines. Bounds are rounded out to whole steps.
  const step = niceStep(gmax - gmin, 6, valueMode ? 0 : 10);
  gmin = Math.floor(gmin / step) * step;
  gmax = Math.ceil(gmax / step) * step;

  const xOf = (i, n) => padL + (n <= 1 ? 0 : (i / (n - 1)) * (W - padL - padR));
  const yOf = v => padT + (1 - (v - gmin) / (gmax - gmin)) * (H - padT - padB);

  // Buy-zone shaded band (drawn FIRST so gridlines + the price line sit on top).
  // Green rectangle spanning the full plot width between the low/high % levels,
  // with a subtle top/bottom edge and a corner label naming the price range.
  if (bandPct) {
    const yHi = yOf(bandPct.hi);      // top edge (higher price = higher on chart)
    const yLo = yOf(bandPct.lo);      // bottom edge
    const bx = padL, bw = W - padL - padR;
    svg.appendChild(mk("rect", { x: bx, y: yHi, width: bw,
      height: Math.max(yLo - yHi, 1), fill: "#34d399", "fill-opacity": "0.12" }));
    svg.appendChild(mk("line", { x1: bx, x2: bx + bw, y1: yHi, y2: yHi,
      stroke: "#34d399", "stroke-width": 1, "stroke-opacity": "0.55" }));
    svg.appendChild(mk("line", { x1: bx, x2: bx + bw, y1: yLo, y2: yLo,
      stroke: "#34d399", "stroke-width": 1, "stroke-opacity": "0.55" }));
    const lbl = mk("text", { x: bx + bw - 6, y: yHi + 14, "text-anchor": "end",
      fill: "#34d399", "font-size": "11", "font-weight": "600" });
    const fmt = v => v >= 1000 ? v.toLocaleString("en-US", { maximumFractionDigits: 0 })
                               : (v >= 100 ? Math.round(v) : v);
    lbl.textContent = `BUY ZONE ${fmt(bandPct.low)}–${fmt(bandPct.high)}` +
      (bandPct.source === "manual" ? "" : " (auto)");
    svg.appendChild(lbl);
  }

  // Format an axis tick: signed "+12%" in pct mode, a plain price in value mode
  // (with enough decimals for sub-$1 steps, thousands-separated for large ones).
  const axisLabel = val => {
    if (!valueMode) return (val > 0 ? "+" : "") + Math.round(val) + "%";
    const dp = step >= 10 ? 0 : step >= 1 ? 1 : 2;
    return val.toLocaleString("en-US",
      { minimumFractionDigits: dp, maximumFractionDigits: dp });
  };

  // Horizontal gridlines + axis labels at each nice step (0/baseline emphasised).
  for (let val = gmin; val <= gmax + step * 1e-6; val += step) {
    const y = yOf(val);
    svg.appendChild(mk("line", { x1: padL, x2: W - padR, y1: y, y2: y,
      stroke: Math.abs(val) < 1e-6 ? "#3a4653" : "#212a33", "stroke-width": 1 }));
    const lbl = mk("text", { x: padL - 8, y: y + 4, "text-anchor": "end",
      fill: "#8b98a5", "font-size": "11" });
    lbl.textContent = axisLabel(val);
    svg.appendChild(lbl);
  }
  // Zero baseline for the rebase (0% at window start). Only meaningful in pct
  // mode — in value mode 0 is off-scale (prices are positive) so it is skipped.
  if (!valueMode && gmin <= 0 && gmax >= 0) {
    const y0 = yOf(0);
    svg.appendChild(mk("line", { x1: padL, x2: W - padR, y1: y0, y2: y0,
      stroke: "#3a4653", "stroke-width": 1.2 }));
  }
  // X-axis: ~10 calendar month-boundary ticks (JAN25, JUN, …) with faint
  // gridlines, aligned to the plotted data points.
  if (refDates && refDates.length) {
    const n = refDates.length;
    const ticks = xAxisTicks(refDates);
    ticks.forEach(({ i, label }) => {
      const x = xOf(i, n);
      svg.appendChild(mk("line", { x1: x, x2: x, y1: padT, y2: H - padB,
        stroke: "#1a222b", "stroke-width": 1 }));
      const anchor = x <= padL + 2 ? "start" : (x >= W - padR - 2 ? "end" : "middle");
      const tx = mk("text", { x, y: H - padB + 20, "text-anchor": anchor,
        fill: "#8b98a5", "font-size": "11" });
      tx.textContent = label;
      svg.appendChild(tx);
    });
  }

  // Draw each series + a legend chip with its window return.
  series.forEach(s => {
    const n = s.vals.length;
    let d = "";
    for (let i = 0; i < n; i++)
      d += (i === 0 ? "M" : "L") + xOf(i, n).toFixed(1) + "," + yOf(s.vals[i]).toFixed(1) + " ";
    svg.appendChild(mk("path", { d: d.trim(), fill: "none",
      stroke: s.color, "stroke-width": 1.7 }));
    for (let i = 0; i < n; i++) {
      const x = xOf(i, n), y = yOf(s.vals[i]);
      addHoverPoint(svg, mk, {
        cx: x.toFixed(1), cy: y.toFixed(1), fill: s.color,
      }, () => {
        const price = s.prices[i];
        const yVal = valueMode
          ? price.toLocaleString("en-US", { maximumFractionDigits: price >= 100 ? 0 : 2 })
          : `${s.vals[i] >= 0 ? "+" : ""}${s.vals[i].toFixed(1)}%`;
        return `<div class="pt-title">${escapeHtml(s.ticker)}</div>` +
          `<div><span>X</span><b>${escapeHtml(s.dates[i])}</b></div>` +
          `<div><span>Y</span><b>${yVal}</b></div>` +
          (valueMode ? "" :
            `<div><span>Price</span><b>${price.toLocaleString("en-US", { maximumFractionDigits: price >= 100 ? 0 : 2 })}</b></div>`);
      });
    }
    if (legend) {
      const last = s.ret[s.ret.length - 1];
      // In value mode, prefix the current price before the window return.
      let price = "";
      if (valueMode) {
        const p = s.vals[s.vals.length - 1];
        const dp = p >= 100 ? 0 : p >= 1 ? 2 : 3;
        price = `<span class="plot-legend-price">` +
          `${p.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp })}</span> `;
      }
      const chip = document.createElement("span");
      chip.className = "plot-legend-chip";
      chip.innerHTML =
        `<span class="plot-swatch" style="background:${s.color}"></span>` +
        `<b>${s.ticker}</b> ` + price +
        `<span style="color:${last >= 0 ? "#34d399" : "#f87171"}">` +
        `${last >= 0 ? "+" : ""}${last.toFixed(1)}%</span>`;
      legend.appendChild(chip);
    }
  });
}

// ==========================================================================
// CONVICTION TAB — interactive multi-ticker conviction-score chart
// ==========================================================================

function wireConvPlotControls() {
  const search = document.getElementById("convPlotSearch");
  if (search) search.oninput = e => {
    convPlotState.q = e.target.value.trim().toUpperCase();
    renderConvPlotList();
  };
  document.querySelectorAll(".convplot-range-btn").forEach(btn => {
    btn.onclick = () => {
      convPlotState.range = btn.dataset.range;
      syncConvPlotRange();
      drawConvPlot();
    };
  });
  const clear = document.getElementById("convPlotClear");
  if (clear) clear.onclick = () => {
    convPlotState.selected.clear();
    renderConvPlotList();
    drawConvPlot();
  };
  syncConvPlotRange();
}

function syncConvPlotRange() {
  document.querySelectorAll(".convplot-range-btn").forEach(btn =>
    btn.classList.toggle("plot-range-on", btn.dataset.range === convPlotState.range));
}

function renderConvPlot() {
  renderConvPlotList();
  drawConvPlot();
}

function renderConvPlotList() {
  const box = document.getElementById("convPlotList");
  if (!box) return;
  const heldSet = new Set(state.data.filter(r => r.held).map(r => r.ticker));
  let names = Object.keys(CONV_HISTORY);
  if (convPlotState.q) names = names.filter(t => t.toUpperCase().includes(convPlotState.q));
  names.sort((a, b) => {
    const sa = convPlotState.selected.has(a), sb = convPlotState.selected.has(b);
    if (sa !== sb) return sa ? -1 : 1;
    const ha = heldSet.has(a), hb = heldSet.has(b);
    if (ha !== hb) return ha ? -1 : 1;
    return a.localeCompare(b);
  });
  box.innerHTML = names.map(t => {
    const on = convPlotState.selected.has(t) ? " checked" : "";
    const held = heldSet.has(t) ? ' <span class="plot-held">held</span>' : "";
    return `<label class="plot-check"><input type="checkbox" value="${t}"${on}>` +
           `<span>${t}</span>${held}</label>`;
  }).join("") ||
    '<div class="plot-empty">No tickers match.</div>';
  box.querySelectorAll("input[type=checkbox]").forEach(cb => {
    cb.onchange = () => {
      if (cb.checked) convPlotState.selected.add(cb.value);
      else convPlotState.selected.delete(cb.value);
      updateConvPlotCount();
      drawConvPlot();
    };
  });
  updateConvPlotCount();
}

function updateConvPlotCount() {
  const count = document.getElementById("convPlotCount");
  if (count) count.textContent = `${convPlotState.selected.size} selected`;
}

function convPlotWindow(entry) {
  const days = PLOT_RANGE_DAYS[convPlotState.range];
  const t = entry.t, c = entry.c, F = entry.F || [], V = entry.V || [], C = entry.C || [];
  if (days == null) {
    return { t: t.slice(), c: c.slice(), F: F.slice(), V: V.slice(), C: C.slice() };
  }
  const last = new Date(t[t.length - 1] + "T00:00:00Z").getTime();
  const cutoff = last - days * 86400000;
  const ot = [], oc = [], oF = [], oV = [], oC = [];
  for (let i = 0; i < t.length; i++) {
    if (new Date(t[i] + "T00:00:00Z").getTime() >= cutoff) {
      ot.push(t[i]); oc.push(c[i]); oF.push(F[i]); oV.push(V[i]); oC.push(C[i]);
    }
  }
  if (!ot.length) {
    const i = t.length - 1;
    ot.push(t[i]); oc.push(c[i]); oF.push(F[i]); oV.push(V[i]); oC.push(C[i]);
  }
  return { t: ot, c: oc, F: oF, V: oV, C: oC };
}

function drawConvPlot() {
  const svg = document.getElementById("convPlotSvg");
  const legend = document.getElementById("convPlotLegend");
  if (!svg) return;
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  if (legend) legend.innerHTML = "";

  const W = 900, H = 460, padL = 50, padR = 18, padT = 18, padB = 40;
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const NS = "http://www.w3.org/2000/svg";
  const mk = (tag, attrs) => {
    const el = document.createElementNS(NS, tag);
    for (const k in attrs) el.setAttribute(k, attrs[k]);
    return el;
  };

  const sel = [...convPlotState.selected].filter(t => CONV_HISTORY[t]);
  if (!sel.length) {
    const msg = mk("text", { x: W / 2, y: H / 2, "text-anchor": "middle",
      fill: "#8b98a5", "font-size": "15" });
    msg.textContent = "Select one or more tickers to plot.";
    svg.appendChild(msg);
    return;
  }

  const series = [];
  let gmin = Infinity, gmax = -Infinity, refDates = null, maxLen = 0;
  sel.forEach((tk, i) => {
    const win = convPlotWindow(CONV_HISTORY[tk]);
    for (const v of win.c) { if (v < gmin) gmin = v; if (v > gmax) gmax = v; }
    if (win.t.length > maxLen) { maxLen = win.t.length; refDates = win.t; }
    series.push({ ticker: tk, dates: win.t, vals: win.c, F: win.F, V: win.V, C: win.C,
                  color: PLOT_COLORS[i % PLOT_COLORS.length] });
  });
  if (!isFinite(gmin)) return;

  // Conviction is a bounded 0–10 score. Pad the visible range for readability
  // but keep the axis inside the model's true scale.
  if (gmin === gmax) { gmin -= 0.5; gmax += 0.5; }
  const pad = Math.max((gmax - gmin) * 0.15, 0.3);
  gmin = Math.max(0, Math.floor((gmin - pad) * 2) / 2);
  gmax = Math.min(10, Math.ceil((gmax + pad) * 2) / 2);
  if (gmax - gmin < 1) {
    const mid = (gmax + gmin) / 2;
    gmin = Math.max(0, mid - 0.5);
    gmax = Math.min(10, mid + 0.5);
  }

  const xOf = (i, n) => padL + (n <= 1 ? 0 : (i / (n - 1)) * (W - padL - padR));
  const yOf = v => padT + (1 - (v - gmin) / (gmax - gmin)) * (H - padT - padB);
  const step = Math.max(0.5, niceStep(gmax - gmin, 6, 0.5));

  for (let val = gmin; val <= gmax + step * 1e-6; val += step) {
    const y = yOf(val);
    svg.appendChild(mk("line", { x1: padL, x2: W - padR, y1: y, y2: y,
      stroke: "#212a33", "stroke-width": 1 }));
    const lbl = mk("text", { x: padL - 8, y: y + 4, "text-anchor": "end",
      fill: "#8b98a5", "font-size": "11" });
    lbl.textContent = val.toFixed(step >= 1 ? 0 : 1);
    svg.appendChild(lbl);
  }

  if (refDates && refDates.length) {
    const n = refDates.length;
    xAxisTicks(refDates).forEach(({ i, label }) => {
      const x = xOf(i, n);
      svg.appendChild(mk("line", { x1: x, x2: x, y1: padT, y2: H - padB,
        stroke: "#1a222b", "stroke-width": 1 }));
      const anchor = x <= padL + 2 ? "start" : (x >= W - padR - 2 ? "end" : "middle");
      const tx = mk("text", { x, y: H - padB + 20, "text-anchor": anchor,
        fill: "#8b98a5", "font-size": "11" });
      tx.textContent = label;
      svg.appendChild(tx);
    });
  }

  series.forEach(s => {
    const n = s.vals.length;
    let d = "";
    for (let i = 0; i < n; i++)
      d += (i === 0 ? "M" : "L") + xOf(i, n).toFixed(1) + "," + yOf(s.vals[i]).toFixed(1) + " ";
    svg.appendChild(mk("path", { d: d.trim(), fill: "none",
      stroke: s.color, "stroke-width": 1.8 }));
    for (let i = 0; i < n; i++) {
      const x = xOf(i, n), y = yOf(s.vals[i]);
      addHoverPoint(svg, mk, {
        cx: x.toFixed(1), cy: y.toFixed(1), fill: s.color,
      }, () =>
        `<div class="pt-title">${escapeHtml(s.ticker)}</div>` +
        `<div><span>X</span><b>${escapeHtml(s.dates[i])}</b></div>` +
        `<div><span>Y / CONV</span><b>${s.vals[i].toFixed(2)}</b></div>` +
        `<div><span>F</span><b>${Number(s.F[i]).toFixed(1)}</b></div>` +
        `<div><span>V</span><b>${Number(s.V[i]).toFixed(1)}</b></div>` +
        `<div><span>C</span><b>${Number(s.C[i]).toFixed(1)}</b></div>`);
    }
    if (legend) {
      const first = s.vals[0], last = s.vals[s.vals.length - 1];
      const delta = last - first;
      const chip = document.createElement("span");
      chip.className = "plot-legend-chip";
      chip.innerHTML =
        `<span class="plot-swatch" style="background:${s.color}"></span>` +
        `<b>${s.ticker}</b> ` +
        `<span class="plot-legend-price">${last.toFixed(2)}</span> ` +
        `<span style="color:${delta >= 0 ? "#34d399" : "#f87171"}">` +
        `${delta >= 0 ? "+" : ""}${delta.toFixed(2)}</span>`;
      legend.appendChild(chip);
    }
  });
}

boot();
