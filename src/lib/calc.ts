import { DEMO_TODAY, KG_PER_MAUND } from "./config";
import { BYPRODUCT_RATES, PROC, itemRate, priceFactor } from "./domain";
import { type DbState, interestAccrued } from "./seed";
import type { Customer, DailyStat, SalesOrder } from "./types";
import { addDays, daysBetween } from "./util";

export function stockByItem(stock: Record<string, number>) {
  const m: Record<string, number> = {};
  for (const [k, v] of Object.entries(stock)) {
    const item = k.split("|")[1];
    m[item] = (m[item] ?? 0) + v;
  }
  return m;
}

export function stockSummary(db: DbState) {
  const by = stockByItem(db.stock);
  let paddyKg = 0,
    riceKg = 0,
    byKg = 0;
  let paddyVal = 0,
    riceVal = 0,
    byVal = 0;
  const f = priceFactor(DEMO_TODAY);
  for (const [item, kgv] of Object.entries(by)) {
    if (item.startsWith("paddy:")) {
      paddyKg += kgv;
    } else if (item.startsWith("rice:")) {
      riceKg += kgv;
      riceVal += kgv * itemRate(item, db.varieties, f);
    } else if (item in BYPRODUCT_RATES) {
      byKg += kgv;
      byVal += kgv * BYPRODUCT_RATES[item as keyof typeof BYPRODUCT_RATES];
    }
  }
  for (const l of db.lots) paddyVal += l.kgLeft * l.costPerKg;
  return { paddyKg, riceKg, byKg, paddyVal, riceVal, byVal, total: paddyVal + riceVal + byVal, by };
}

/** Daily stats for the whole period: aggregated history + computed detail days. */
export function dailyStats(db: DbState): DailyStat[] {
  const map = new Map<string, DailyStat>();
  const first = db.history.length ? addDays(db.history.at(-1)!.date, 1) : db.receipts[0]?.date ?? DEMO_TODAY;
  for (let d = first; d <= DEMO_TODAY; d = addDays(d, 1))
    map.set(d, { date: d, paddyInKg: 0, paddyCost: 0, paddyMilledKg: 0, riceOutKg: 0, salesKg: 0, salesValue: 0, byproductSales: 0, collections: 0, processingCost: 0, yieldPct: 0 });
  for (const r of db.receipts) {
    const s = map.get(r.date);
    if (!s || r.status === "weighed" || r.status === "qc_done") continue;
    s.paddyInKg += r.acceptedKg;
    s.paddyCost += r.amount;
  }
  for (const b of db.batches) {
    if (!b.out || !b.completedAt) continue;
    const s = map.get(b.completedAt);
    if (!s) continue;
    s.paddyMilledKg += b.paddyKg;
    s.riceOutKg += b.out.rice;
    s.processingCost += (b.kwh ?? 0) * PROC.tariff + (b.dieselL ?? 0) * PROC.dieselRate + (b.labourCost ?? 0) + b.out.rice * PROC.bagCostPerKgRice;
  }
  for (const o of db.orders) {
    const s = map.get(o.date);
    if (!s || o.status === "cancelled" || o.status === "pending_approval") continue;
    for (const l of o.lines) {
      if (l.item.startsWith("rice:")) {
        s.salesKg += l.kg;
        s.salesValue += l.kg * l.rate;
      } else s.byproductSales += l.kg * l.rate;
    }
  }
  for (const p of db.payments) {
    const s = map.get(p.date);
    if (s && p.direction === "in") s.collections += p.amount;
  }
  for (const s of map.values()) s.yieldPct = s.paddyMilledKg ? (s.riceOutKg / s.paddyMilledKg) * 100 : 0;
  return [...db.history, ...map.values()];
}

export function monthly(stats: DailyStat[]) {
  const m = new Map<string, DailyStat & { days: number }>();
  for (const s of stats) {
    const k = s.date.slice(0, 7);
    const cur = m.get(k) ?? { date: k, paddyInKg: 0, paddyCost: 0, paddyMilledKg: 0, riceOutKg: 0, salesKg: 0, salesValue: 0, byproductSales: 0, collections: 0, processingCost: 0, yieldPct: 0, days: 0 };
    cur.paddyInKg += s.paddyInKg;
    cur.paddyCost += s.paddyCost;
    cur.paddyMilledKg += s.paddyMilledKg;
    cur.riceOutKg += s.riceOutKg;
    cur.salesKg += s.salesKg;
    cur.salesValue += s.salesValue;
    cur.byproductSales += s.byproductSales;
    cur.collections += s.collections;
    cur.processingCost += s.processingCost;
    cur.days++;
    m.set(k, cur);
  }
  for (const v of m.values()) v.yieldPct = v.paddyMilledKg ? (v.riceOutKg / v.paddyMilledKg) * 100 : 0;
  return [...m.values()];
}

/** Batch economics. */
export function batchEconomics(db: DbState, batchId: string) {
  const b = db.batches.find((x) => x.id === batchId);
  if (!b || !b.out) return null;
  const f = priceFactor(b.date);
  const riceRate = itemRate(`rice:${b.varietyId}:${b.process}`, db.varieties, f);
  const revRice = b.out.rice * riceRate;
  const revBy = b.out.broken * BYPRODUCT_RATES.broken + b.out.bran * BYPRODUCT_RATES.bran + Math.max(0, b.out.husk - (b.huskFuelKg ?? 0)) * BYPRODUCT_RATES.husk;
  const power = (b.kwh ?? 0) * PROC.tariff;
  const diesel = (b.dieselL ?? 0) * PROC.dieselRate;
  const labour = b.labourCost ?? 0;
  const bags = b.out.rice * PROC.bagCostPerKgRice;
  const cost = b.paddyCost + power + diesel + labour + bags;
  const profit = revRice + revBy - cost;
  return {
    riceRate,
    revRice,
    revBy,
    revenue: revRice + revBy,
    power,
    diesel,
    labour,
    bags,
    paddyCost: b.paddyCost,
    cost,
    profit,
    costPerKgRice: (cost - revBy) / b.out.rice,
    yieldPct: (b.out.rice / b.paddyKg) * 100,
    energyPerTon: (power + diesel) / (b.paddyKg / 1000),
  };
}

export function batchLeakage(db: DbState, batchId: string) {
  const b = db.batches.find((x) => x.id === batchId);
  if (!b || !b.out) return 0;
  const v = db.varieties.find((x) => x.id === b.varietyId)!;
  const std = v.yieldRice - (b.process === "atap" ? 0.01 : 0);
  const shortKg = Math.max(0, b.paddyKg * std - b.out.rice);
  return shortKg * itemRate(`rice:${b.varietyId}:${b.process}`, db.varieties, priceFactor(b.date));
}

export interface LeakItem {
  kind: "yield" | "tare" | "count";
  date: string;
  ref: string;
  title: string;
  detail: string;
  amount: number;
  shift?: string;
}

export function leakageItems(db: DbState): LeakItem[] {
  const out: LeakItem[] = [];
  for (const b of db.batches) {
    if (!b.flagged) continue;
    const v = db.varieties.find((x) => x.id === b.varietyId)!;
    out.push({ kind: "yield", date: b.date, ref: b.id, title: `Low yield: ${v.name} batch ${b.id}`, detail: `${b.flagged}. Shift ${b.shift}, ${b.supervisor}. Lots: ${b.lots.map((l) => l.lotId).join(", ")}`, amount: batchLeakage(db, b.id), shift: b.shift });
  }
  const tareMap = new Map(db.truckTares.map((t) => [t.truckNo, t.tareKg]));
  for (const r of db.receipts) {
    const reg = tareMap.get(r.truckNo);
    if (!reg || r.status === "weighed") continue;
    const diff = reg - r.tareKg;
    if (diff > 200) {
      out.push({ kind: "tare", date: r.date, ref: r.id, title: `Tare mismatch: ${r.truckNo}`, detail: `Tare ${r.tareKg} kg vs registered ${reg} kg. ${diff} kg extra paid as paddy. Shift ${r.shift}`, amount: (diff / KG_PER_MAUND) * r.ratePerMaund, shift: r.shift });
    }
  }
  for (const c of db.stockCounts) {
    const diff = c.systemKg - c.physicalKg;
    if (diff <= 0) continue;
    const rate = c.item.startsWith("paddy:") ? itemRate(c.item, db.varieties, priceFactor(c.date)) : itemRate(c.item, db.varieties, priceFactor(c.date));
    out.push({ kind: "count", date: c.date, ref: c.id, title: `Godown count short: ${c.godownId}`, detail: `${c.item}: system ${c.systemKg.toLocaleString("en-IN")} kg, physical ${c.physicalKg.toLocaleString("en-IN")} kg (${c.countedBy})`, amount: diff * rate });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/** Receivable ageing per customer, using unpaid invoice dates; opening balance counted as 90+. */
export function ageing(db: DbState) {
  const rows = db.customers.map((c) => {
    const inv = db.orders.filter((o) => o.customerId === c.id && o.status === "invoiced" && o.paid < o.total);
    const b = { d0_15: 0, d16_30: 0, d31_60: 0, d61_90: 0, d90p: 0 };
    let invTotal = 0;
    for (const o of inv) {
      const due = o.total - o.paid;
      invTotal += due;
      const age = daysBetween(o.date, DEMO_TODAY);
      if (age <= 15) b.d0_15 += due;
      else if (age <= 30) b.d16_30 += due;
      else if (age <= 60) b.d31_60 += due;
      else if (age <= 90) b.d61_90 += due;
      else b.d90p += due;
    }
    // balances brought forward from before the detail window: bills raised late in the
    // previous cycle, aged on the typical 30-120 day collection pattern
    const rest = c.receivable - invTotal;
    if (rest > 0) {
      const a = Math.round(rest * 0.45);
      const b2 = Math.round(rest * 0.35);
      b.d31_60 += a;
      b.d61_90 += b2;
      b.d90p += rest - a - b2;
    }
    return { customer: c, ...b, total: c.receivable };
  });
  return rows.filter((r) => r.total > 0).sort((a, b) => b.total - a.total);
}

export function exposure(db: DbState, c: Customer) {
  const open = db.orders.filter((o) => o.customerId === c.id && (o.status === "confirmed" || o.status === "delivered")).reduce((a, o) => a + o.total, 0);
  return c.receivable + open;
}

export function drawingPower(db: DbState) {
  const s = stockSummary(db);
  const eligible = s.paddyVal + s.riceVal; // by-products not hypothecated
  const dp = eligible * (1 - db.loan.marginPct / 100);
  const available = Math.min(dp, db.loan.ccLimit) - db.loan.outstanding;
  return { eligible, dp, available, utilisation: (db.loan.outstanding / Math.min(dp, db.loan.ccLimit)) * 100, stock: s };
}

export function orderKg(o: SalesOrder) {
  return o.lines.reduce((a, l) => a + l.kg, 0);
}

export function periodPL(db: DbState, from: string, to: string) {
  const stats = dailyStats(db).filter((s) => s.date >= from && s.date <= to);
  const sales = stats.reduce((a, s) => a + s.salesValue, 0);
  const bySales = stats.reduce((a, s) => a + s.byproductSales, 0);
  const milled = stats.reduce((a, s) => a + s.paddyMilledKg, 0);
  // cost of paddy consumed approximated from batches in window, or from average for history
  let paddyConsumed = 0;
  let processing = 0;
  for (const b of db.batches) if (b.completedAt && b.completedAt >= from && b.completedAt <= to) paddyConsumed += b.paddyCost;
  const histDays = stats.filter((s) => db.history.some((h) => h.date === s.date));
  for (const h of histDays) paddyConsumed += (h.paddyMilledKg / KG_PER_MAUND) * 1420 * priceFactor(h.date);
  processing = stats.reduce((a, s) => a + s.processingCost, 0);
  const exp = db.expenses.filter((e) => e.date >= from && e.date <= to);
  const opex = (head: string) => exp.filter((e) => e.head === head).reduce((a, e) => a + e.amount, 0);
  const months = Math.max(1, Math.round(stats.length / 30));
  // Days before the detail window have no vouchers: charge them at the standard monthly rate
  const histMonths = histDays.length / 30;
  const salary = opex("salary") + Math.round(1_480_000 * histMonths);
  const interest = db.loan.balanceLog?.length ? interestAccrued(db.loan, from, to) : opex("interest") || db.loan.monthInterest * months;
  const maintenance = opex("maintenance") + Math.round(95_000 * histMonths);
  const transport = Math.round(sales * 0.004);
  const admin = 380_000 * months;
  const depreciation = Math.round((db.fixedAssets * 0.05) / 12) * months;
  const gross = sales + bySales - paddyConsumed - processing;
  const net = gross - salary - interest - maintenance - transport - admin - depreciation;
  return { sales, bySales, revenue: sales + bySales, paddyConsumed, processing, gross, salary, interest, maintenance, transport, admin, depreciation, net, milled };
}
