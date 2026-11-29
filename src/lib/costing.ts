// Production costing & profitability: full cost per batch, standards, machines, landed cost, profit by dimension, break-even.
import { generation } from "./byproduct";
import { BRAND, DEMO_TODAY, KG_PER_MAUND } from "./config";
import { BYPRODUCT_RATES, PROC, itemRate, priceFactor } from "./domain";
import { massBalance } from "./parboil";
import type { DbState } from "./seed";
import type { Batch, Customer, SalesOrder } from "./types";
import { addDays, daysBetween } from "./util";

/** Cost assumptions not held as transactions. Shown on screen so the owner can challenge them. */
export const COST_STD = {
  huskValuePerKg: BYPRODUCT_RATES.husk, // husk burnt is valued at what it would have sold for
  unloadingPerMd: 3, // unloading gang piece rate
  inboundFreightPerMd: 0, // paddy is bought delivered at the mill gate
  waterPerKL: 4, // pumping & treatment
  storagePerKgMonth: 0.035, // godown rent, guards, insurance, fumigation
  bagKg: 50,
};

export interface CostCard {
  b: Batch;
  item: string;
  grade: string;
  rice: number;
  lines: { key: string; label: string; amount: number }[];
  total: number;
  byCredit: number;
  net: number;
  perKg: number;
  perBag: number;
  perMt: number;
}

const MONTH = (d: string) => d.slice(0, 7);

/** Month-level overheads spread per kg of paddy milled. */
function monthRates(db: DbState) {
  const m = new Map<string, { milled: number; maint: number; admin: number }>();
  for (const b of db.batches) {
    if (!b.out) continue;
    const k = MONTH(b.date);
    const x = m.get(k) ?? { milled: 0, maint: 0, admin: 0 };
    x.milled += b.paddyKg;
    m.set(k, x);
  }
  for (const e of db.expenses) {
    const x = m.get(MONTH(e.date));
    if (!x) continue;
    if (e.head === "maintenance") x.maint += e.amount;
    if (e.head === "salary" || e.head === "office" || e.head === "licence") x.admin += e.amount;
  }
  for (const l of db.maintenance) {
    const x = m.get(MONTH(l.date));
    if (x) x.maint += l.cost;
  }
  const dep = (db.fixedAssets * 0.05) / 12;
  for (const x of m.values()) x.admin += dep;
  return m;
}

export function costCards(db: DbState, from = addDays(DEMO_TODAY, -59)): CostCard[] {
  const rates = monthRates(db);
  const lotRec = new Map(db.lots.map((l) => [l.id, l]));
  const rec = new Map(db.receipts.map((r) => [r.id, r]));
  const brokers = new Map(db.brokers.map((b) => [b.id, b]));
  const out: CostCard[] = [];
  for (const b of db.batches) {
    if (!b.out || b.date < from) continue;
    const md = b.paddyKg / KG_PER_MAUND;
    // commission on the lots this batch used
    let commission = 0;
    let ageKgDays = 0;
    for (const u of b.lots) {
      const lot = lotRec.get(u.lotId);
      const r = lot && rec.get(lot.receiptId);
      const br = r?.brokerId ? brokers.get(r.brokerId) : undefined;
      if (br) commission += (u.kg / KG_PER_MAUND) * br.ratePerMaund;
      if (lot) ageKgDays += u.kg * Math.max(0, daysBetween(lot.date, b.date));
    }
    const mb = b.parboil ? massBalance(b) : null;
    const tariff = PROC.tariff;
    const steamKwh = b.parboil?.steam?.kwh ?? 0;
    const dryKwh = b.parboil?.dry?.kwh ?? 0;
    const totalKwh = b.kwh ?? 0;
    const millKwh = Math.max(0, totalKwh - steamKwh - dryKwh);
    const steamHusk = b.parboil?.steam?.fuelHuskKg ?? (b.process === "parboiled" ? (b.huskFuelKg ?? 0) * 0.6 : 0);
    const dryHusk = b.parboil?.dry?.fuelHuskKg ?? (b.process === "parboiled" ? (b.huskFuelKg ?? 0) * 0.4 : 0);
    const r = rates.get(MONTH(b.date));
    const maint = r && r.milled ? (r.maint / r.milled) * b.paddyKg : 0;
    const admin = r && r.milled ? (r.admin / r.milled) * b.paddyKg : 0;
    const g = generation(b)!;
    const byCredit = g.broken * BYPRODUCT_RATES.broken + g.bran * BYPRODUCT_RATES.bran + g.husk * BYPRODUCT_RATES.husk + g.dust * BYPRODUCT_RATES.dust;
    const lines = [
      { key: "paddy", label: "Paddy purchase", amount: b.paddyCost },
      { key: "commission", label: "Procurement commission", amount: commission },
      { key: "transport", label: "Inbound transport", amount: md * COST_STD.inboundFreightPerMd },
      { key: "loading", label: "Loading & unloading", amount: md * COST_STD.unloadingPerMd },
      { key: "parboil", label: "Parboiling (steam fuel, power, water)", amount: steamHusk * COST_STD.huskValuePerKg + steamKwh * tariff + ((mb?.waterL ?? 0) / 1000) * COST_STD.waterPerKL },
      { key: "drying", label: "Drying (furnace fuel, blowers)", amount: dryHusk * COST_STD.huskValuePerKg + dryKwh * tariff },
      { key: "milling", label: "Milling power", amount: millKwh * tariff },
      { key: "fuel", label: "Generator diesel", amount: (b.dieselL ?? 0) * PROC.dieselRate },
      { key: "labour", label: "Labour", amount: b.labourCost ?? 0 },
      { key: "packaging", label: "Packaging", amount: b.out.rice * PROC.bagCostPerKgRice },
      { key: "warehouse", label: "Warehouse holding", amount: (ageKgDays / 30) * COST_STD.storagePerKgMonth },
      { key: "maintenance", label: "Maintenance (allocated)", amount: maint },
      { key: "admin", label: "Admin overhead & depreciation (allocated)", amount: admin },
    ];
    const total = lines.reduce((a, l) => a + l.amount, 0);
    const net = total - byCredit;
    const rice = b.out.rice;
    out.push({ b, item: `rice:${b.varietyId}:${b.process}`, grade: db.qc.find((q) => q.refKind === "batch" && q.refId === b.id)?.grade ?? "-", rice, lines, total, byCredit, net, perKg: net / rice, perBag: (net / rice) * COST_STD.bagKg, perMt: (net / rice) * 1000 });
  }
  return out;
}

/** Electricity and maintenance per machine this month, and cost per tonne processed. */
export function machineCosts(db: DbState) {
  const m = DEMO_TODAY.slice(0, 7);
  const bs = db.batches.filter((b) => b.out && b.date.startsWith(m));
  const paddyT = bs.reduce((a, b) => a + b.paddyKg, 0) / 1000;
  const parT = bs.filter((b) => b.process === "parboiled").reduce((a, b) => a + b.paddyKg, 0) / 1000;
  const kwhTotal = bs.reduce((a, b) => a + (b.kwh ?? 0), 0);
  const kwSum = db.machines.reduce((a, x) => a + x.kw, 0) || 1;
  return db.machines.map((x) => {
    const share = x.kw / kwSum;
    const throughput = x.section === "Parboiling" || x.section === "Drying" ? parT : paddyT;
    const energy = kwhTotal * share * PROC.tariff;
    const logs = db.maintenance.filter((l) => l.machineId === x.id && l.date.startsWith(m));
    const maint = logs.reduce((a, l) => a + l.cost, 0);
    const downtime = logs.reduce((a, l) => a + l.downtimeHrs, 0);
    return { m: x, energy, maint, downtime, throughput, perT: throughput ? (energy + maint) / throughput : 0 };
  });
}

/** Standard cost card for a variety vs what recent batches actually cost. */
export function standardVsActual(db: DbState, cards: CostCard[]) {
  return db.varieties
    .map((v) => {
      const cs = cards.filter((c) => c.b.varietyId === v.id);
      if (!cs.length) return null;
      const paddyKg = cs.reduce((a, c) => a + c.b.paddyKg, 0);
      const rice = cs.reduce((a, c) => a + c.rice, 0);
      const actualRate = cs.reduce((a, c) => a + c.b.paddyCost, 0) / (paddyKg / KG_PER_MAUND);
      const stdRate = v.paddyRate * priceFactor(DEMO_TODAY);
      const actualYield = rice / paddyKg;
      const stdYield = v.yieldRice;
      const actualConv = cs.reduce((a, c) => a + c.lines.filter((l) => !["paddy", "commission"].includes(l.key)).reduce((x, l) => x + l.amount, 0), 0) / (paddyKg / 1000);
      // standard conversion per kg paddy; fixed overhead at rated capacity (110 t/day, 26 days)
      const atCapacityKg = BRAND.capacityTonsPerDay * 26 * 1000;
      const stdOverhead = (1_480_000 + 250_000 + (db.fixedAssets * 0.05) / 12) / atCapacityKg;
      const parboilShare = cs.filter((c) => c.b.process === "parboiled").length / cs.length;
      const stdConv =
        (PROC.kwhPerKg * PROC.tariff +
          PROC.huskFuelShare * COST_STD.huskValuePerKg * parboilShare +
          PROC.dieselPerKg * PROC.dieselRate +
          PROC.labourPerMaund / KG_PER_MAUND +
          COST_STD.unloadingPerMd / KG_PER_MAUND +
          PROC.bagCostPerKgRice * stdYield +
          0.12 + // maintenance
          COST_STD.storagePerKgMonth +
          stdOverhead) *
        1000;
      const stdPerKg = ((stdRate / KG_PER_MAUND) + stdConv / 1000 - (0.05 * BYPRODUCT_RATES.broken + 0.08 * BYPRODUCT_RATES.bran + 0.15 * BYPRODUCT_RATES.husk)) / stdYield;
      const actPerKg = cs.reduce((a, c) => a + c.net, 0) / rice;
      // variances per kg of rice
      const priceVar = ((actualRate - stdRate) / KG_PER_MAUND) / actualYield;
      const yieldVar = (stdRate / KG_PER_MAUND) * (1 / actualYield - 1 / stdYield);
      const convVar = (actualConv - stdConv) / 1000 / actualYield;
      return { v, batches: cs.length, stdRate, actualRate, stdYield, actualYield, stdConv, actualConv, stdPerKg, actPerKg, priceVar, yieldVar, convVar };
    })
    .filter((x): x is NonNullable<typeof x> => !!x);
}

/** Landed cost of paddy by variety: price + commission + unloading, per kg accepted. */
export function landedCost(db: DbState) {
  const from = addDays(DEMO_TODAY, -30);
  const brokers = new Map(db.brokers.map((b) => [b.id, b]));
  return db.varieties
    .map((v) => {
      const rs = db.receipts.filter((r) => r.varietyId === v.id && r.date >= from && r.ratePerMaund);
      if (!rs.length) return null;
      const kgv = rs.reduce((a, r) => a + r.acceptedKg, 0);
      const net = rs.reduce((a, r) => a + r.netKg, 0);
      const price = rs.reduce((a, r) => a + r.amount, 0);
      const comm = rs.reduce((a, r) => a + (r.brokerId ? (r.acceptedKg / KG_PER_MAUND) * (brokers.get(r.brokerId)?.ratePerMaund ?? 0) : 0), 0);
      const unload = (kgv / KG_PER_MAUND) * COST_STD.unloadingPerMd;
      const freight = (kgv / KG_PER_MAUND) * COST_STD.inboundFreightPerMd;
      const landed = price + comm + unload + freight;
      return { v, trucks: rs.length, kg: kgv, deductPct: ((net - kgv) / net) * 100, pricePerKg: price / kgv, commPerKg: comm / kgv, unloadPerKg: unload / kgv, landedPerKg: landed / kgv, landedPerMd: (landed / kgv) * KG_PER_MAUND };
    })
    .filter((x): x is NonNullable<typeof x> => !!x);
}

/* ------------------------------------------------------------------ */
/* Profitability                                                       */
/* ------------------------------------------------------------------ */
/** Full production cost per kg by product (recent batches); by-products at their sales value. */
export function productCost(cards: CostCard[]): Map<string, number> {
  const m = new Map<string, { net: number; rice: number }>();
  for (const c of cards) {
    const x = m.get(c.item) ?? { net: 0, rice: 0 };
    x.net += c.net;
    x.rice += c.rice;
    m.set(c.item, x);
  }
  return new Map([...m].map(([k, x]) => [k, x.net / x.rice]));
}

export function variableCost(cards: CostCard[]): Map<string, number> {
  const VAR = new Set(["paddy", "commission", "transport", "loading", "parboil", "drying", "milling", "fuel", "labour", "packaging"]);
  const m = new Map<string, { v: number; rice: number }>();
  for (const c of cards) {
    const x = m.get(c.item) ?? { v: 0, rice: 0 };
    x.v += c.lines.filter((l) => VAR.has(l.key)).reduce((a, l) => a + l.amount, 0) - c.byCredit;
    x.rice += c.rice;
    m.set(c.item, x);
  }
  return new Map([...m].map(([k, x]) => [k, x.v / x.rice]));
}

export interface ProfitRow {
  key: string;
  label: string;
  kg: number;
  revenue: number;
  cost: number;
  gross: number;
  selling: number; // commission, incentives, freight, returns
  net: number;
}

export function salesProfit(db: DbState, from: string, to: string, cost: Map<string, number>, by: (o: SalesOrder, c?: Customer) => { key: string; label: string }): ProfitRow[] {
  const m = new Map<string, ProfitRow>();
  const cust = new Map(db.customers.map((c) => [c.id, c]));
  const freight = new Map<string, number>();
  for (const t of db.trips) if (t.direction === "outbound") freight.set(t.ref, (freight.get(t.ref) ?? 0) + t.freight);
  for (const o of db.orders) {
    if (o.date < from || o.date > to || !o.challanNo || o.status === "cancelled") continue;
    const c = cust.get(o.customerId);
    const k = by(o, c);
    const x = m.get(k.key) ?? { ...k, kg: 0, revenue: 0, cost: 0, gross: 0, selling: 0, net: 0 };
    const scale = o.subtotal ? o.total / o.subtotal : 0;
    for (const l of o.lines) {
      const unit = l.item.startsWith("rice:") ? cost.get(l.item) ?? itemRate(l.item, db.varieties, 0.9) : BYPRODUCT_RATES[l.item as keyof typeof BYPRODUCT_RATES] ?? 0;
      x.kg += l.kg;
      x.revenue += l.kg * l.rate * scale;
      x.cost += l.kg * unit;
    }
    x.selling += freight.get(o.id) ?? 0;
    m.set(k.key, x);
  }
  for (const s of db.settlements) if (s.date >= from && s.date <= to) {
    const c = cust.get(s.customerId);
    const fake = { customerId: s.customerId, lines: [], date: s.date } as unknown as SalesOrder;
    const k = by(fake, c);
    const x = m.get(k.key);
    if (x) x.selling += s.total;
  }
  for (const r of db.salesReturns) if (r.date >= from && r.date <= to && r.kind === "return") {
    const c = cust.get(r.customerId);
    const o = db.orders.find((y) => y.id === r.orderId);
    if (!o) continue;
    const x = m.get(by(o, c).key);
    if (x) x.selling += r.amount * 0.15; // handling and lost margin on returned goods
  }
  return [...m.values()].map((x) => ({ ...x, gross: x.revenue - x.cost, net: x.revenue - x.cost - x.selling })).sort((a, b) => b.net - a.net);
}

export function breakEven(db: DbState, cards: CostCard[]) {
  const days = 30;
  const from = addDays(DEMO_TODAY, -days + 1);
  const exp = db.expenses.filter((e) => e.date >= from);
  const fixed = exp.filter((e) => ["salary", "office", "licence", "interest"].includes(e.head)).reduce((a, e) => a + e.amount, 0) + (db.fixedAssets * 0.05) / 12 + exp.filter((e) => e.head === "maintenance").reduce((a, e) => a + e.amount, 0) * 0.5;
  const orders = db.orders.filter((o) => o.date >= from && o.challanNo && o.status !== "cancelled");
  const riceLines = orders.flatMap((o) => o.lines).filter((l) => l.item.startsWith("rice:"));
  const kg = riceLines.reduce((a, l) => a + l.kg, 0);
  const revenue = riceLines.reduce((a, l) => a + l.kg * l.rate, 0);
  const vc = variableCost(cards);
  const varCost = riceLines.reduce((a, l) => a + l.kg * (vc.get(l.item) ?? 0), 0);
  const cmPerKg = (revenue - varCost) / kg;
  const bePerMonth = fixed / cmPerKg;
  return { fixed, kg, revenue, varCost, pricePerKg: revenue / kg, varPerKg: varCost / kg, cmPerKg, cmRatio: (revenue - varCost) / revenue, beKg: bePerMonth, bePerDay: bePerMonth / 26, safetyPct: ((kg - bePerMonth) / kg) * 100, profit: revenue - varCost - fixed };
}

export const CHANNEL: Record<Customer["type"], string> = { dealer: "Dealers", distributor: "Distributors", aratdar: "Wholesale (aratdar)", retail: "Retail", institutional: "Institutional", corporate: "Corporate & super shops", government: "Government", byproduct: "By-product buyers" };
