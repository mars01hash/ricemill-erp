// Rice mill intelligence: forecasting, prediction, optimisation and anomaly detection computed from the mill's own data.
// Methods are deliberately simple and explainable (regression, smoothing, hazard rates, z-scores); each result says how it was made.
import { dailyStats, leakageItems, stockByItem } from "./calc";
import { dealerMonth, isChannel } from "./commerce";
import { DEMO_TODAY, KG_PER_MAUND } from "./config";
import { itemRate, priceFactor } from "./domain";
import { breakEven, costCards, productCost } from "./costing";
import { marketRate } from "./procurement";
import { qualityScore } from "./qc";
import type { DbState } from "./seed";
import type { Batch } from "./types";
import { addDays, daysBetween } from "./util";

/* ------------------------------------------------------------------ */
/* Small maths kit                                                     */
/* ------------------------------------------------------------------ */
export const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
export const sd = (xs: number[]) => {
  const m = mean(xs);
  return xs.length > 1 ? Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1)) : 0;
};
/** Least squares y = a + b x. */
export function linfit(xs: number[], ys: number[]) {
  const mx = mean(xs);
  const my = mean(ys);
  const sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0) || 1;
  const b = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / sxx;
  const a = my - b * mx;
  const resid = ys.map((y, i) => y - (a + b * xs[i]));
  return { a, b, se: sd(resid), r2: 1 - resid.reduce((s, r) => s + r * r, 0) / (ys.reduce((s, y) => s + (y - my) ** 2, 0) || 1) };
}
/** Multiple linear regression with a light ridge penalty (normal equations, Gaussian elimination). */
export function ols(X: number[][], y: number[], ridge = 1e-6) {
  const n = X.length;
  const k = X[0].length + 1;
  const A = X.map((r) => [1, ...r]);
  const XtX = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => A.reduce((s, r) => s + r[i] * r[j], 0) + (i === j && i > 0 ? ridge * n : 0)));
  const Xty = Array.from({ length: k }, (_, i) => A.reduce((s, r, t) => s + r[i] * y[t], 0));
  // solve XtX beta = Xty
  const M = XtX.map((r, i) => [...r, Xty[i]]);
  for (let c = 0; c < k; c++) {
    let p = c;
    for (let r = c + 1; r < k; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c] || 1e-12;
    for (let j = c; j <= k; j++) M[c][j] /= d;
    for (let r = 0; r < k; r++) if (r !== c) {
      const f = M[r][c];
      for (let j = c; j <= k; j++) M[r][j] -= f * M[c][j];
    }
  }
  const beta = M.map((r) => r[k]);
  const pred = (x: number[]) => beta[0] + x.reduce((s, v, i) => s + v * beta[i + 1], 0);
  const fitted = X.map(pred);
  const my = mean(y);
  const ssr = y.reduce((s, v, i) => s + (v - fitted[i]) ** 2, 0);
  const sst = y.reduce((s, v) => s + (v - my) ** 2, 0) || 1;
  return { beta, pred, r2: 1 - ssr / sst, se: Math.sqrt(ssr / Math.max(1, n - k)), n };
}
const z = (x: number, m: number, s: number) => (s ? (x - m) / s : 0);

/* ------------------------------------------------------------------ */
/* Procurement intelligence                                            */
/* ------------------------------------------------------------------ */
export interface PriceForecast {
  varietyId: string;
  today: number;
  history: { date: string; rate: number }[];
  forecast: { date: string; rate: number; lo: number; hi: number }[];
  in14: number;
  changePct: number;
  trendPerDay: number;
  r2: number;
  signal: "buy now" | "wait" | "hold";
}
/** 14-day paddy price forecast: 30-day trend line × the monthly season index, with a 90% band from the residuals. */
export function priceForecast(db: Pick<DbState, "marketPrices" | "varieties">, varietyId: string, horizon = 14): PriceForecast | null {
  const days = [...new Set(db.marketPrices.filter((p) => p.varietyId === varietyId).map((p) => p.date))].sort();
  if (days.length < 7) return null;
  const history = days.map((d) => ({ date: d, rate: marketRate(db.marketPrices, varietyId, d) ?? 0 }));
  // remove the seasonal index before fitting so the trend isn't just the calendar
  const xs = history.map((_, i) => i);
  const ys = history.map((h) => h.rate / priceFactor(h.date));
  const f = linfit(xs, ys);
  const forecast = Array.from({ length: horizon }, (_, i) => {
    const date = addDays(DEMO_TODAY, i + 1);
    const base = (f.a + f.b * (xs.length + i)) * priceFactor(date);
    const band = 1.645 * f.se * priceFactor(date) * Math.sqrt(1 + (i + 1) / xs.length);
    return { date, rate: Math.round(base), lo: Math.round(base - band), hi: Math.round(base + band) };
  });
  const today = history.at(-1)!.rate;
  const in14 = forecast.at(-1)!.rate;
  const changePct = ((in14 - today) / today) * 100;
  return { varietyId, today, history, forecast, in14, changePct, trendPerDay: f.b, r2: f.r2, signal: changePct > 1.5 ? "buy now" : changePct < -1.5 ? "wait" : "hold" };
}

/** Next three months of paddy need vs what is in stock, and the expected price season. */
export function seasonalProcurement(db: DbState) {
  const stats = dailyStats(db);
  const recent = stats.slice(-60);
  const millPerDay = mean(recent.map((s) => s.paddyMilledKg));
  const stockKg = Object.entries(stockByItem(db.stock)).filter(([k]) => k.startsWith("paddy:")).reduce((a, [, v]) => a + v, 0);
  // milling follows the sales season: same index the budget uses
  const season = [0.9, 0.85, 0.8, 0.95, 1.2, 1.25, 1.15, 0.95, 0.9, 1.0, 1.1, 0.95];
  const idx = (m: number) => season[(m - 7 + 12) % 12];
  const cur = Number(DEMO_TODAY.slice(5, 7));
  let stock = stockKg;
  return [1, 2, 3].map((k) => {
    const d = new Date(DEMO_TODAY + "T00:00:00Z");
    d.setUTCMonth(d.getUTCMonth() + k, 1);
    const ym = d.toISOString().slice(0, 7);
    const m = Number(ym.slice(5));
    const need = millPerDay * 26 * (idx(m) / idx(cur));
    const fromStock = Math.min(stock, need);
    stock -= fromStock;
    const pf = priceFactor(`${ym}-15`);
    return { month: ym, needKg: need, fromStockKg: fromStock, buyKg: need - fromStock, priceIndex: pf, note: pf <= 1.02 ? "Harvest season: prices soft, buy ahead" : pf >= 1.05 ? "Lean season: prices firm, buy only to need" : "Normal" };
  });
}

/** Rate each supplier charged against the market on the same day, recent deliveries. */
export function supplierPriceComparison(db: DbState) {
  const since = addDays(DEMO_TODAY, -30);
  return db.suppliers
    .map((s) => {
      const rs = db.receipts.filter((r) => r.supplierId === s.id && r.date >= since && r.ratePerMaund);
      if (rs.length < 2) return null;
      const diffs = rs.map((r) => {
        const m = marketRate(db.marketPrices, r.varietyId, r.date) ?? r.ratePerMaund;
        return ((r.ratePerMaund - m) / m) * 100;
      });
      const kgv = rs.reduce((a, r) => a + r.acceptedKg, 0);
      return { s, trucks: rs.length, md: kgv / KG_PER_MAUND, vsMarket: mean(diffs), overpaid: rs.reduce((a, r) => a + Math.max(0, r.ratePerMaund - (marketRate(db.marketPrices, r.varietyId, r.date) ?? r.ratePerMaund)) * (r.acceptedKg / KG_PER_MAUND), 0) };
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => a.vsMarket - b.vsMarket);
}

/** Expected quality of a supplier's next truck: exponentially weighted recent tests, with the trend. */
export function supplierQualityPrediction(db: DbState) {
  const recBy = new Map(db.receipts.map((r) => [r.id, r]));
  const by = new Map<string, typeof db.qc>();
  for (const q of db.qc) if (q.refKind === "receipt") {
    const s = recBy.get(q.refId)?.supplierId;
    if (s) by.set(s, [...(by.get(s) ?? []), q]);
  }
  const ewma = (xs: number[], a = 0.35) => xs.reduce((m, x, i) => (i === 0 ? x : a * x + (1 - a) * m), 0);
  return [...by.entries()]
    .filter(([, ts]) => ts.length >= 3)
    .map(([sid, ts]) => {
      const t = [...ts].sort((a, b) => a.date.localeCompare(b.date));
      const moist = ewma(t.map((x) => x.moisture));
      const broken = ewma(t.map((x) => x.broken));
      const purity = ewma(t.map((x) => x.purity ?? 98));
      const trend = linfit(t.map((_, i) => i), t.map((x) => x.moisture)).b;
      const deduct = moist > 14 ? (moist - 14) / 86 : 0;
      const risk = (moist > 16 ? 2 : moist > 15 ? 1 : 0) + (broken > 6 ? 1 : 0) + (purity < 93 ? 2 : 0) + (trend > 0.15 ? 1 : 0);
      return { s: db.suppliers.find((x) => x.id === sid)!, n: t.length, moist, broken, purity, trend, deductPct: deduct * 100, score: qualityScore(t) ?? 0, risk };
    })
    .filter((x) => x.s)
    .sort((a, b) => b.risk - a.risk || b.moist - a.moist);
}

/** What to buy now: need vs stock cover, price outlook, best suppliers, and the economic buy-ahead. */
export function purchaseRecommendations(db: DbState) {
  const since = addDays(DEMO_TODAY, -30);
  const stock = stockByItem(db.stock);
  const holdPerDay = db.loan.rate / 100 / 365 + 0.035 / 30 + 0.00005; // interest + storage + shrink, per ৳ per day
  return db.varieties
    .map((v) => {
      const use = db.batches.filter((b) => b.varietyId === v.id && b.date >= since).reduce((a, b) => a + b.paddyKg, 0) / 30;
      if (use < 100) return null;
      const have = stock[`paddy:${v.id}`] ?? 0;
      const cover = have / use;
      const pf = priceForecast(db, v.id);
      const rise = pf ? (pf.in14 - pf.today) / pf.today : 0;
      // buy ahead while the expected price rise per day beats the cost of holding a day longer
      const aheadDays = rise / 14 > holdPerDay ? Math.min(30, Math.round(14 * (1 + rise * 10))) : 7;
      const target = use * (aheadDays + 3);
      const buyKg = Math.max(0, target - have);
      const best = supplierPriceComparison(db)
        .filter((x) => x.s.profile?.crops?.includes(v.id) && !x.s.profile?.blocked)
        .slice(0, 3)
        .map((x) => x.s.name);
      const maxRate = pf ? Math.round(Math.min(pf.today * 1.02, db.procTargets.find((t) => t.varietyId === v.id)?.maxRate ?? Infinity)) : 0;
      return { v, usePerDay: use, have, cover, aheadDays, buyKg, action: buyKg <= 0 ? "No purchase needed" : cover < 4 ? "Buy now: under 4 days of milling left" : pf?.signal === "buy now" ? "Buy ahead: prices rising" : pf?.signal === "wait" ? "Buy only to need: prices easing" : "Buy to plan", maxRate, best, outlook: pf?.changePct ?? 0 };
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => a.cover - b.cover);
}

/* ------------------------------------------------------------------ */
/* Production intelligence                                             */
/* ------------------------------------------------------------------ */
function batchFeatures(db: DbState, b: Batch) {
  const v = db.varieties.find((x) => x.id === b.varietyId)!;
  const lots = b.lots.map((u) => ({ u, l: db.lots.find((l) => l.id === u.lotId) }));
  const kg = b.lots.reduce((a, u) => a + u.kg, 0) || 1;
  const wavg = (f: (l: NonNullable<(typeof lots)[number]["l"]>) => number, dflt: number) => lots.reduce((a, x) => a + (x.l ? f(x.l) : dflt) * x.u.kg, 0) / kg;
  const recById = new Map(db.receipts.map((r) => [r.id, r]));
  const moistIn = wavg((l) => l.moistureIn ?? 14, 14);
  const paddyBroken = wavg((l) => recById.get(l.receiptId)?.broken ?? 4, 4);
  const age = wavg((l) => Math.max(0, daysBetween(l.date, b.date)), 10);
  const dryFinal = b.parboil?.dry?.finalMoisture ?? 13.5;
  const airMax = b.parboil?.dry ? Math.max(...b.parboil.dry.readings.map((r) => r.tempC ?? 0)) : 65;
  return { std: v.yieldRice * 100, atap: b.process === "atap" ? 1 : 0, moistIn, paddyBroken, age, dryFinal, airMax };
}
const FEATURE_LABEL: Record<string, string> = { std: "Variety standard yield", atap: "Atap (not parboiled)", moistIn: "Paddy moisture at purchase", paddyBroken: "Broken in paddy sample", age: "Paddy age in storage", dryFinal: "Final dried moisture", airMax: "Hottest dryer air" };

export function yieldModel(db: DbState) {
  const bs = db.batches.filter((b) => b.out && b.status === "completed");
  const keys = ["std", "atap", "moistIn", "paddyBroken", "age", "dryFinal"] as const;
  const rows = bs.map((b) => ({ b, f: batchFeatures(db, b) }));
  const X = rows.map((r) => keys.map((k) => r.f[k]));
  const yY = rows.map((r) => (r.b.out!.rice / r.b.paddyKg) * 100);
  const yB = rows.map((r) => (r.b.out!.broken / (r.b.out!.rice + r.b.out!.broken)) * 100);
  const mY = ols(X, yY, 0.01);
  const kB = ["std", "moistIn", "paddyBroken", "dryFinal", "airMax"] as const;
  const mB = ols(rows.map((r) => kB.map((k) => r.f[k])), yB, 0.01);
  const effects = keys.slice(1).map((k, i) => ({ k, label: FEATURE_LABEL[k], coef: mY.beta[i + 2] })).filter((e) => Math.abs(e.coef) > 0.001);
  const residuals = rows.map((r, i) => ({ b: r.b, actual: yY[i], predicted: mY.pred(X[i]), gap: yY[i] - mY.pred(X[i]) }));
  const predictBatch = (b: Batch) => {
    const f = batchFeatures(db, b);
    return { yieldPct: mY.pred(keys.map((k) => f[k])), brokenPct: mB.pred(kB.map((k) => f[k])), f };
  };
  return { n: bs.length, r2: mY.r2, se: mY.se, brokenR2: mB.r2, effects, residuals, predictBatch };
}

/** Lots whose moisture calls for action before milling. */
export function moistureAdvice(db: DbState) {
  return db.lots
    .filter((l) => l.kgLeft > 500)
    .map((l) => {
      const m = l.moistureNow ?? l.moistureIn ?? 14;
      const v = db.varieties.find((x) => x.id === l.varietyId)?.name ?? l.varietyId;
      const action =
        m > 15 ? { level: "danger" as const, text: `Dry to 14% before milling (expect ~${(((m - 14) / 86) * 100).toFixed(1)}% weight loss); mill within 5 days or it heats` }
        : m > 14.2 ? { level: "warn" as const, text: "Aerate / sun-dry half a day before soaking; extend soak by 20 min" }
        : m < 12.5 ? { level: "warn" as const, text: "Very dry: temper 12 h before husking to cut broken; shorten dryer time on parboiled" }
        : null;
      return action ? { l, v, m, ...action } : null;
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => b.m - a.m);
}

/** Stage utilisation over the last 14 days: the busiest stage limits the mill. */
export function bottlenecks(db: DbState) {
  const since = addDays(DEMO_TODAY, -14);
  const bs = db.batches.filter((b) => b.date >= since && b.parboil);
  const hrs = (a?: string, b?: string) => (a && b ? (Date.parse(b.replace(" ", "T") + ":00Z") - Date.parse(a.replace(" ", "T") + ":00Z")) / 3.6e6 : 0);
  const avail = 14 * 22;
  const soak = bs.reduce((a, b) => a + hrs(b.parboil!.soak?.start, b.parboil!.soak?.end) * (b.parboil!.soak?.tankIds.length ?? 0) / 6, 0);
  const steam = bs.reduce((a, b) => a + hrs(b.parboil!.steam?.start, b.parboil!.steam?.end), 0);
  const dry = bs.reduce((a, b) => a + hrs(b.parboil!.dry?.start, b.parboil!.dry?.end) * Math.min(2, b.parboil!.dry?.dryerIds.filter((d) => d !== "CH").length ?? 2) / 2, 0);
  const milled = db.batches.filter((b) => b.date >= since && b.out).reduce((a, b) => a + b.paddyKg, 0);
  const millHrs = milled / 1000 / 5.5; // milling line rated 5.5 t/h
  const waits = bs.map((b) => hrs(b.parboil!.steam?.end, b.parboil!.dry?.start)).filter((x) => x > 0);
  const stages = [
    { stage: "Soaking (6 tanks)", busyHrs: soak, util: soak / avail },
    { stage: "Steaming (boiler)", busyHrs: steam, util: steam / avail },
    { stage: "Drying (2 LSU dryers)", busyHrs: dry, util: dry / avail },
    { stage: "Milling line", busyHrs: millHrs, util: millHrs / avail },
  ].sort((a, b) => b.util - a.util);
  return { stages, bottleneck: stages[0], avgWaitBeforeDry: mean(waits) };
}

/** Breakdown risk per machine over the next 7 days: past breakdown rate × wear since last service. */
export function downtimeRisk(db: DbState) {
  const since = addDays(DEMO_TODAY, -60);
  return db.machines
    .map((m) => {
      const logs = db.maintenance.filter((l) => l.machineId === m.id && l.date >= since);
      const bd = logs.filter((l) => l.kind === "breakdown");
      const rate = (bd.length + 0.5) / 60; // per day, with a small prior
      const sinceSvc = daysBetween(m.lastService, DEMO_TODAY);
      const interval = Math.max(15, daysBetween(m.lastService, m.nextService));
      const wear = Math.max(0.6, Math.min(2.5, sinceSvc / interval + 0.4));
      const lambda = rate * 7 * wear * (m.status === "breakdown" ? 2 : 1);
      const p = 1 - Math.exp(-lambda);
      const downH = bd.reduce((a, l) => a + l.downtimeHrs, 0);
      return { m, p, breakdowns: bd.length, downH, sinceSvc, overdue: m.nextService < DEMO_TODAY, expectedLossH: p * (downH / Math.max(1, bd.length) || 3) };
    })
    .sort((a, b) => b.p - a.p);
}

/** Daily availability × performance × quality (an OEE-style score) for the last 14 days. */
export function efficiency(db: DbState) {
  const days = Array.from({ length: 14 }, (_, i) => addDays(DEMO_TODAY, i - 14));
  const cap = 110_000;
  return days.filter((d) => db.batches.some((b) => b.date === d && b.out)).map((d) => {
    const bs = db.batches.filter((b) => b.date === d && b.out);
    const down = db.maintenance.filter((l) => l.date === d).reduce((a, l) => a + l.downtimeHrs, 0);
    const availability = Math.max(0, (22 - down) / 22);
    const performance = Math.min(1, bs.reduce((a, b) => a + b.paddyKg, 0) / cap);
    const yieldVsStd = bs.length ? mean(bs.map((b) => (b.out!.rice / b.paddyKg) / (db.varieties.find((v) => v.id === b.varietyId)!.yieldRice - (b.process === "atap" ? 0.01 : 0)))) : 0;
    const quality = Math.min(1, yieldVsStd);
    return { d, availability, performance, quality, oee: availability * performance * quality };
  });
}

/* ------------------------------------------------------------------ */
/* Quality intelligence                                                */
/* ------------------------------------------------------------------ */
/** Batches whose lab results sit far from the recent run (|z| > 2.2 on any parameter). */
export function qualityAnomalies(db: DbState) {
  const tests = db.qc.filter((q) => q.refKind === "receipt").slice(-120);
  const params: { k: "moisture" | "broken" | "foreign" | "purity" | "damaged"; label: string }[] = [
    { k: "moisture", label: "Moisture" },
    { k: "broken", label: "Broken" },
    { k: "foreign", label: "Foreign matter" },
    { k: "damaged", label: "Damaged" },
    { k: "purity", label: "Purity" },
  ];
  const stats = params.map((p) => {
    const xs = tests.map((t) => (t[p.k] as number | undefined) ?? NaN).filter((x) => !isNaN(x));
    return { ...p, m: mean(xs), s: sd(xs) };
  });
  const out: { q: (typeof tests)[number]; hits: { label: string; value: number; z: number }[] }[] = [];
  for (const q of tests) {
    const hits = stats.map((p) => ({ label: p.label, value: (q[p.k] as number | undefined) ?? p.m, z: z((q[p.k] as number | undefined) ?? p.m, p.m, p.s) })).filter((h) => Math.abs(h.z) > 2.2);
    if (hits.length) out.push({ q, hits });
  }
  const batchTests = db.qc.filter((q) => q.refKind === "batch");
  const bm = mean(batchTests.map((q) => q.broken));
  const bs = sd(batchTests.map((q) => q.broken));
  for (const q of batchTests) if (Math.abs(z(q.broken, bm, bs)) > 2) out.push({ q, hits: [{ label: "Rice broken", value: q.broken, z: z(q.broken, bm, bs) }] });
  return { stats, items: out.sort((a, b) => b.q.date.localeCompare(a.q.date)) };
}

/* ------------------------------------------------------------------ */
/* Business intelligence                                               */
/* ------------------------------------------------------------------ */
/** Daily rice sales forecast: weekday profile × 4-week level × trend (Holt-style), 30 days ahead. */
export function salesForecast(db: DbState, horizon = 30) {
  const st = dailyStats(db).filter((s) => s.date < DEMO_TODAY);
  const dow = (d: string) => new Date(d + "T00:00:00Z").getUTCDay();
  const last = st.slice(-84);
  const prof = Array.from({ length: 7 }, (_, k) => mean(last.filter((s) => dow(s.date) === k).map((s) => s.salesKg)));
  const avg = mean(prof) || 1;
  const idx = prof.map((p) => p / avg);
  const deseason = last.map((s) => s.salesKg / (idx[dow(s.date)] || 1));
  // weekly levels then a trend across them
  const weeks = Array.from({ length: 12 }, (_, w) => mean(deseason.slice(w * 7, w * 7 + 7)));
  const f = linfit(weeks.map((_, i) => i), weeks);
  const resid = sd(last.map((s, i) => s.salesKg - (f.a + f.b * (i / 7)) * idx[dow(s.date)]));
  const history = st.slice(-42).map((s) => ({ date: s.date, kg: s.salesKg }));
  const forecast = Array.from({ length: horizon }, (_, i) => {
    const date = addDays(DEMO_TODAY, i);
    const level = (f.a + f.b * (12 + i / 7)) * idx[dow(date)];
    return { date, kg: Math.max(0, level), lo: Math.max(0, level - 1.28 * resid), hi: level + 1.28 * resid };
  });
  return { history, forecast, total: forecast.reduce((a, x) => a + x.kg, 0), weeklyTrendPct: (f.b / (mean(weeks) || 1)) * 100, weekday: idx };
}

/** Product demand for 30 days from each item's recent share, compared with stock. */
export function demandForecast(db: DbState) {
  const sf = salesForecast(db);
  const since = addDays(DEMO_TODAY, -42);
  const sold = new Map<string, number>();
  for (const o of db.orders) if (o.date >= since && o.status !== "cancelled") for (const l of o.lines) if (l.item.startsWith("rice:")) sold.set(l.item, (sold.get(l.item) ?? 0) + l.kg);
  const tot = [...sold.values()].reduce((a, b) => a + b, 0) || 1;
  const stock = stockByItem(db.stock);
  return [...sold].map(([item, kg]) => {
    const demand = sf.total * (kg / tot);
    const have = stock[item] ?? 0;
    return { item, share: kg / tot, demand, have, cover: have / (demand / 30 || 1), gap: demand - have };
  }).sort((a, b) => b.demand - a.demand);
}

/** Price suggestion per product: pass through the expected paddy cost move, then lean on stock cover and the demand trend. */
export function dynamicPricing(db: DbState) {
  const sf = salesForecast(db);
  const f = priceFactor(DEMO_TODAY);
  const cost = productCost(costCards(db));
  return demandForecast(db).map((d) => {
    const vid = d.item.split(":")[1];
    const pf = priceForecast(db, vid);
    const list = itemRate(d.item, db.varieties, f);
    const costMove = (pf?.changePct ?? 0) * 0.7; // paddy is ~70% of the rice price
    const stockMove = d.cover < 10 ? 1.5 : d.cover > 60 ? -2 : d.cover > 30 ? -0.75 : 0;
    const demandMove = Math.max(-1, Math.min(1, sf.weeklyTrendPct));
    const floor = cost.get(d.item) ? cost.get(d.item)! * 1.02 : 0; // never below cost + 2%
    let delta = Math.max(-3, Math.min(3, costMove + stockMove + demandMove));
    const floored = !!floor && list * (1 + delta / 100) < floor;
    if (floored) delta = (floor / list - 1) * 100;
    const why = [pf && Math.abs(pf.changePct) > 1 ? `paddy ${pf.changePct > 0 ? "up" : "down"} ${Math.abs(pf.changePct).toFixed(1)}% in 14 days` : "", d.cover < 10 ? `only ${Math.round(d.cover)} days of stock` : d.cover > 30 ? `${Math.round(d.cover)} days of stock` : "", Math.abs(sf.weeklyTrendPct) > 0.5 ? `demand ${sf.weeklyTrendPct > 0 ? "rising" : "easing"}` : ""].filter(Boolean).join(", ");
    return { ...d, list, delta, floor, suggested: Math.round(list * (1 + delta / 100) * 2) / 2, why: floored ? `held at cost + 2% (৳${floor.toFixed(2)}/kg)${why ? `; ${why}` : ""}` : why || "steady" };
  });
}

/** Recency-frequency-value segments and the next expected order per customer. */
export function customerBehaviour(db: DbState) {
  const since = addDays(DEMO_TODAY, -90);
  return db.customers
    .filter((c) => c.type !== "government")
    .map((c) => {
      const os = db.orders.filter((o) => o.customerId === c.id && o.date >= since && o.status !== "cancelled").sort((a, b) => a.date.localeCompare(b.date));
      if (!os.length) return { c, n: 0, value: 0, recency: 999, interval: 0, next: "", segment: "Dormant", risk: 1 };
      const gaps = os.slice(1).map((o, i) => daysBetween(os[i].date, o.date));
      const interval = gaps.length ? mean(gaps) : 30;
      const recency = daysBetween(os.at(-1)!.date, DEMO_TODAY);
      const value = os.reduce((a, o) => a + o.total, 0);
      const late = recency / Math.max(1, interval);
      const segment = late > 2.5 ? "Slipping away" : os.length >= 8 && value > 5_000_000 ? "Champion" : os.length >= 4 ? "Loyal" : recency <= 14 ? "New / occasional" : "Needs attention";
      return { c, n: os.length, value, recency, interval, next: addDays(os.at(-1)!.date, Math.round(interval)), segment, risk: Math.min(1, late / 3) };
    })
    .sort((a, b) => b.value - a.value);
}

/** Month-end target achievement projected from the dealer's run-rate. */
export function dealerPrediction(db: DbState) {
  const m = DEMO_TODAY.slice(0, 7);
  const day = Number(DEMO_TODAY.slice(8));
  const daysInMonth = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 0)).getUTCDate();
  return db.customers
    .filter((c) => isChannel(c))
    .map((c) => {
      const x = dealerMonth(db, c.id, m);
      const projectedKg = (x.riceKg / day) * daysInMonth;
      const ach = x.target ? (projectedKg / x.target) * 100 : 0;
      const ag = db.agreements2.find((a) => a.customerId === c.id);
      const slab = ag ? [...ag.slabs].sort((a, b) => b.pct - a.pct).find((s) => ach >= s.pct) : undefined;
      const nextSlab = ag ? [...ag.slabs].sort((a, b) => a.pct - b.pct).find((s) => ach < s.pct) : undefined;
      const gapKg = nextSlab && x.target ? Math.max(0, (nextSlab.pct / 100) * x.target - projectedKg) : 0;
      return { c, sold: x.riceKg, target: x.target, projectedKg, ach, slab, nextSlab, gapKg };
    })
    .sort((a, b) => b.ach - a.ach);
}

/** Next 30 days profit from the sales forecast, today's contribution margin and fixed costs. */
export function profitForecast(db: DbState) {
  const cards = costCards(db);
  const be = breakEven(db, cards);
  const sf = salesForecast(db);
  const contribution = sf.total * be.cmPerKg;
  return { kg: sf.total, contribution, fixed: be.fixed, profit: contribution - be.fixed, be };
}

/** Safety stock and reorder point per product from demand variability and replenishment lead time. */
export function inventoryOptimisation(db: DbState) {
  const since = addDays(DEMO_TODAY, -42);
  const days = Array.from({ length: 42 }, (_, i) => addDays(since, i));
  const stock = stockByItem(db.stock);
  const items = new Set<string>();
  for (const o of db.orders) if (o.date >= since) for (const l of o.lines) items.add(l.item);
  return [...items]
    .map((item) => {
      const daily = days.map((d) => db.orders.filter((o) => o.date === d && o.status !== "cancelled").flatMap((o) => o.lines).filter((l) => l.item === item).reduce((a, l) => a + l.kg, 0));
      const mu = mean(daily);
      if (mu < 50) return null;
      const sigma = sd(daily);
      const lead = item.startsWith("rice:") ? 3 : 1; // a batch takes ~2 days soak-to-pack, plus a day to plan
      const safety = 1.65 * sigma * Math.sqrt(lead); // 95% service level
      const rop = mu * lead + safety;
      const max = rop + mu * 10;
      const have = stock[item] ?? 0;
      const lv = db.stockLevels.find((x) => x.item === item);
      return { item, mu, sigma, lead, safety, rop, max, have, current: lv, status: have < rop ? "Reorder" : have > max * 1.5 ? "Excess" : "OK" };
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => (a.status === "Reorder" ? -1 : 1) - (b.status === "Reorder" ? -1 : 1) || b.mu - a.mu);
}

/* ------------------------------------------------------------------ */
/* Risk & fraud detection                                              */
/* ------------------------------------------------------------------ */
export interface RiskFlag {
  kind: "weight" | "duplicate" | "adjustment" | "supplier" | "yield" | "cash" | "price" | "access";
  severity: "high" | "medium";
  date: string;
  ref: string;
  title: string;
  detail: string;
  amount?: number;
  shift?: string;
}

export function riskScan(db: DbState): RiskFlag[] {
  const out: RiskFlag[] = [];
  const since = addDays(DEMO_TODAY, -60);
  const sup = (id: string) => db.suppliers.find((s) => s.id === id);
  const tares = new Map(db.truckTares.map((t) => [t.truckNo, t]));
  // abnormal weights: tare far below the vehicle's register and history
  for (const r of db.receipts) {
    if (r.date < since) continue;
    const t = tares.get(r.truckNo);
    const hist = (t?.tareLog ?? []).filter((x) => x.ref !== r.id).map((x) => x.kg);
    if (t && hist.length >= 3) {
      const zz = z(r.tareKg, mean(hist), sd(hist) || 40);
      if (zz < -3 && t.tareKg - r.tareKg > 150) out.push({ kind: "weight", severity: "high", date: r.date, ref: r.id, title: `Tare ${t.tareKg - r.tareKg} kg light on ${r.truckNo}`, detail: `Tare ${r.tareKg} kg vs usual ${Math.round(mean(hist))} kg (z = ${zz.toFixed(1)}). Paid as paddy: ~${Math.round(((t.tareKg - r.tareKg) / KG_PER_MAUND) * r.ratePerMaund).toLocaleString("en-IN")} ৳. Shift ${r.shift}.`, amount: ((t.tareKg - r.tareKg) / KG_PER_MAUND) * r.ratePerMaund, shift: r.shift });
    }
  }
  for (const v of db.gateVisits) {
    const g = v.weighments.filter((w) => w.kind === "gross" && w.mode === "manual");
    if (g.length || v.weighments.some((w) => w.mode === "manual" && w.status !== "pending")) out.push({ kind: "weight", severity: "medium", date: v.arrivedAt.slice(0, 10), ref: v.id, title: `Manual weight on ${v.vehicleNo}`, detail: v.weighments.filter((w) => w.mode === "manual").map((w) => `${w.kind} ${w.kg} kg: ${w.reason}`).join("; ") });
  }
  // duplicates: same supplier + vehicle + day with near-identical net weight
  const seen = new Map<string, (typeof db.receipts)[number]>();
  for (const r of db.receipts.filter((x) => x.date >= since)) {
    const k = `${r.supplierId}|${r.truckNo}|${r.date}`;
    const prev = seen.get(k);
    if (prev && Math.abs(prev.netKg - r.netKg) / r.netKg < 0.02) out.push({ kind: "duplicate", severity: "high", date: r.date, ref: `${prev.id} / ${r.id}`, title: `Possible duplicate purchase: ${sup(r.supplierId)?.name}`, detail: `Same truck ${r.truckNo} and supplier on ${r.date}, nets ${prev.netKg} and ${r.netKg} kg. Check both GRNs were physically unloaded.`, amount: r.amount });
    seen.set(k, r);
  }
  // stock adjustments far bigger than usual, or repeated losses in one godown
  const adj = db.adjustments;
  const am = mean(adj.map((a) => Math.abs(a.kg)));
  for (const a of adj) if (Math.abs(a.kg) > am * 2.5 && Math.abs(a.kg) > 1000) out.push({ kind: "adjustment", severity: "medium", date: a.date, ref: a.id, title: `Large stock adjustment ${a.godownId}`, detail: `${a.kg.toLocaleString("en-IN")} kg ${a.item} (${a.reason}) by ${a.requestedBy}; typical size ${Math.round(am).toLocaleString("en-IN")} kg.`, amount: Math.abs(a.value) });
  const lossBy = new Map<string, number>();
  for (const c of db.stockCounts) if (c.physicalKg < c.systemKg) lossBy.set(c.godownId, (lossBy.get(c.godownId) ?? 0) + 1);
  for (const [g, n] of lossBy) if (n >= 2) out.push({ kind: "adjustment", severity: "medium", date: DEMO_TODAY, ref: g, title: `Repeated count shortages in ${g}`, detail: `${n} physical counts short in the same godown. Rotate the counting team and check gate passes.` });
  // suppliers: paid while blocked/unverified, dadon with no deliveries, prices far above market
  for (const s of db.suppliers) {
    const pays = db.payments.filter((p) => p.direction === "out" && p.partyKind === "supplier" && p.partyId === s.id && p.date >= addDays(DEMO_TODAY, -30));
    const lastDel = db.receipts.filter((r) => r.supplierId === s.id).at(-1)?.date ?? "";
    if (s.profile?.blocked && pays.length) out.push({ kind: "supplier", severity: "high", date: pays.at(-1)!.date, ref: s.id, title: `Payment to blocked supplier ${s.name}`, detail: `${pays.length} payments in 30 days after the supplier was blocked.`, amount: pays.reduce((a, p) => a + p.amount, 0) });
    const dadon = pays.filter((p) => p.ref === "DADON");
    if (dadon.length && (!lastDel || daysBetween(lastDel, DEMO_TODAY) > 14) && s.advance > 200_000) out.push({ kind: "supplier", severity: "high", date: dadon.at(-1)!.date, ref: s.id, title: `Dadon out, no paddy in: ${s.name}`, detail: `${s.advance.toLocaleString("en-IN")} ৳ advance outstanding; last delivery ${lastDel || "never"}.`, amount: s.advance });
    if (!s.profile?.verified && pays.reduce((a, p) => a + p.amount, 0) > 500_000) out.push({ kind: "supplier", severity: "medium", date: pays.at(-1)!.date, ref: s.id, title: `Large payments to unverified supplier ${s.name}`, detail: `NID and mobile not verified; ${pays.reduce((a, p) => a + p.amount, 0).toLocaleString("en-IN")} ৳ paid in 30 days.` });
  }
  const phones = new Map<string, string[]>();
  for (const s of db.suppliers) phones.set(s.phone, [...(phones.get(s.phone) ?? []), `supplier ${s.name}`]);
  for (const e of db.employees) if (phones.has(e.phone)) out.push({ kind: "supplier", severity: "high", date: DEMO_TODAY, ref: e.id, title: `Employee shares a supplier's mobile`, detail: `${e.name} (${e.role}) has the same phone as ${phones.get(e.phone)!.join(", ")}.` });
  // yields: unusually low for the variety, and shifts that run low
  const ym = yieldModel(db);
  for (const r of ym.residuals) if (r.gap < -2.5 * ym.se && r.b.date >= since) out.push({ kind: "yield", severity: "high", date: r.b.date, ref: r.b.id, title: `Yield ${r.actual.toFixed(1)}% vs expected ${r.predicted.toFixed(1)}%`, detail: `Shift ${r.b.shift} (${r.b.supervisor}). Gap is ${(-r.gap).toFixed(1)} points after allowing for paddy moisture, broken and age.`, amount: ((-r.gap) / 100) * r.b.paddyKg * 55, shift: r.b.shift });
  const bySup = new Map<string, number[]>();
  for (const r of ym.residuals) bySup.set(r.b.supervisor, [...(bySup.get(r.b.supervisor) ?? []), r.gap]);
  for (const [s, gaps] of bySup) if (gaps.length >= 8 && mean(gaps) < -0.6) out.push({ kind: "yield", severity: "medium", date: DEMO_TODAY, ref: s, title: `Shift runs below expected yield: ${s}`, detail: `Average ${mean(gaps).toFixed(2)} points under the model across ${gaps.length} batches.` });
  // cash: split payments to stay under the ৳50,000 approval line, and very large cash payouts
  const cashBy = new Map<string, typeof db.payments>();
  for (const p of db.payments) if (p.method === "cash" && p.direction === "out" && p.date >= since) {
    const k = `${p.partyId}|${p.date}`;
    cashBy.set(k, [...(cashBy.get(k) ?? []), p]);
  }
  for (const [, ps] of cashBy) {
    if (ps.length >= 2 && ps.every((p) => p.amount < 50_000) && ps.reduce((a, p) => a + p.amount, 0) > 50_000) out.push({ kind: "cash", severity: "high", date: ps[0].date, ref: ps.map((p) => p.id).join(", "), title: "Cash split under the approval limit", detail: `${ps.length} cash payments to the same party on one day, each under ৳50,000, total ${ps.reduce((a, p) => a + p.amount, 0).toLocaleString("en-IN")} ৳.`, amount: ps.reduce((a, p) => a + p.amount, 0) });
  }
  for (const p of db.payments) if (p.method === "cash" && p.amount >= 900_000 && p.date >= since) out.push({ kind: "cash", severity: "medium", date: p.date, ref: p.id, title: `Large cash payment ৳${p.amount.toLocaleString("en-IN")}`, detail: `${p.direction === "out" ? "Paid out" : "Received"} in cash (${p.note}). Above ৳9 lakh should go through the bank.`, amount: p.amount });
  // procurement prices: trucks bought well above market, and brokers whose trucks always cost more
  const byBroker = new Map<string, number[]>();
  for (const r of db.receipts.filter((x) => x.date >= since && x.ratePerMaund)) {
    const m = marketRate(db.marketPrices, r.varietyId, r.date);
    if (!m) continue;
    const d = ((r.ratePerMaund - m) / m) * 100;
    if (r.brokerId) byBroker.set(r.brokerId, [...(byBroker.get(r.brokerId) ?? []), d]);
    if (d > 5) out.push({ kind: "price", severity: "medium", date: r.date, ref: r.id, title: `Bought ${d.toFixed(1)}% above market: ${sup(r.supplierId)?.name}`, detail: `৳${r.ratePerMaund}/md vs market ৳${m}/md on ${(r.acceptedKg / KG_PER_MAUND).toFixed(0)} md.`, amount: ((r.ratePerMaund - m) * r.acceptedKg) / KG_PER_MAUND });
  }
  for (const [b, ds] of byBroker) if (ds.length >= 5 && mean(ds) > 1.5) out.push({ kind: "price", severity: "high", date: DEMO_TODAY, ref: b, title: `Broker's trucks cost more: ${db.brokers.find((x) => x.id === b)?.name}`, detail: `Average ${mean(ds).toFixed(1)}% above market across ${ds.length} trucks. Check for collusion on rate.` });
  // access: actions outside the role's job, and edits to money after the fact
  const MONEY = /payment voucher|paid|rate on order|journal|voucher/i;
  for (const a of db.audit) {
    if ((a.role === "sales" || a.role === "gate" || a.role === "godown") && MONEY.test(a.action)) out.push({ kind: "access", severity: "high", date: a.at.slice(0, 10), ref: a.ref, title: `${a.role} changed money records`, detail: `"${a.action}" at ${a.at}. This role should not touch rates or vouchers.` });
    if (/edited payment voucher amount/i.test(a.action)) out.push({ kind: "access", severity: "high", date: a.at.slice(0, 10), ref: a.ref, title: "Posted voucher amount edited", detail: `${a.role} edited ${a.ref} at ${a.at}. Posted vouchers should be reversed, not edited.` });
    if (/re-captured tare/i.test(a.action)) out.push({ kind: "access", severity: "medium", date: a.at.slice(0, 10), ref: a.ref, title: "Tare weight re-captured", detail: `${a.role} re-took the tare on ${a.ref} at ${a.at}. Compare both readings.` });
  }
  // leakage cases (low-yield batches, tare below the registered weight, godown count shortages) not already raised above
  const seenRef = new Set(out.map((f) => f.ref));
  for (const l of leakageItems(db)) {
    if (seenRef.has(l.ref)) continue;
    out.push({ kind: l.kind === "yield" ? "yield" : l.kind === "tare" ? "weight" : "adjustment", severity: l.amount > 50_000 ? "high" : "medium", date: l.date, ref: l.ref, title: l.title, detail: l.detail, amount: l.amount, shift: l.shift });
  }
  return out.sort((a, b) => (a.severity === b.severity ? b.date.localeCompare(a.date) : a.severity === "high" ? -1 : 1));
}

export const RISK_LABEL: Record<RiskFlag["kind"], string> = { weight: "Abnormal weight", duplicate: "Duplicate purchase", adjustment: "Stock count & adjustment", supplier: "Supplier transaction", yield: "Production yield", cash: "Cash transaction", price: "Procurement price", access: "Unauthorised action" };

