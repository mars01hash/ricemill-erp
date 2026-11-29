// By-products: generation per batch, grading, joint-cost allocation, profitability and seed records.
import { DEMO_TODAY } from "./config";
import { BYPRODUCT_RATES, PROC, itemRate, priceFactor } from "./domain";
import type { DbState } from "./seed";
import type { Batch, BpPrice, BpTest, PaddyReceipt, StockMove, Variety, WasteLog } from "./types";
import { addDays, daysBetween, rng } from "./util";

export const BP_ITEMS: { item: keyof typeof BYPRODUCT_RATES; label: string; bin: string; use: string; keepsDays: number | null }[] = [
  { item: "bran", label: "Rice bran (kura)", bin: "G5-BN", use: "Bran-oil mills, cattle & fish feed", keepsDays: 5 },
  { item: "broken", label: "Broken rice (khud)", bin: "G5-BR", use: "Poultry & fish feed, flattened rice, brewers", keepsDays: 90 },
  { item: "husk", label: "Husk (tush)", bin: "G5-HK", use: "Boiler fuel, brick kilns, briquettes", keepsDays: null },
  { item: "dust", label: "Rice dust (polish fines)", bin: "G5-BN", use: "Fish feed mills", keepsDays: 7 },
  { item: "ash", label: "Boiler ash", bin: "G5-HK", use: "Brick kilns, steel plants (insulation)", keepsDays: null },
  { item: "damaged", label: "Damaged paddy (feed grade)", bin: "G5-DMG", use: "Poultry feed", keepsDays: 30 },
];
export const DUST_SHARE = 0.006; // fines recovered from the polishing cyclone, part of the process loss
export const ASH_SHARE = 0.18; // ash left from husk burnt in the boiler and dryer furnace

export function generation(b: Batch) {
  if (!b.out) return null;
  const fuel = b.huskFuelKg ?? 0;
  const dust = Math.min(Math.max(0, b.out.loss), Math.round(b.paddyKg * DUST_SHARE));
  return { broken: b.out.broken, bran: b.out.bran, huskGross: b.out.husk, huskFuel: fuel, husk: Math.max(0, b.out.husk - fuel), dust, ash: Math.round(fuel * ASH_SHARE) };
}

/* ---------- grading ---------- */
export function gradeBran(oil: number, ffa: number): BpTest["grade"] {
  return oil >= 16 && ffa <= 8 ? "A" : oil >= 14 && ffa <= 15 ? "B" : "C";
}
export function gradeBroken(size: NonNullable<BpTest["sizeGrade"]>, moisture: number): BpTest["grade"] {
  return moisture > 14 ? "C" : size === "big" ? "A" : size === "medium" ? "B" : "C";
}
export function gradeHusk(moisture: number, ash: number): BpTest["grade"] {
  return moisture <= 10 && ash <= 20 ? "A" : moisture <= 13 ? "B" : "C";
}
/** Bran turns rancid fast: free fatty acid rises about 5 points a day after milling unless stabilised. */
export function branAge(db: Pick<DbState, "stock" | "batches">): { stockKg: number; oldestDays: number } {
  const stockKg = Object.entries(db.stock).filter(([k]) => k.endsWith("|bran")).reduce((a, [, v]) => a + v, 0);
  let left = stockKg;
  let oldest = 0;
  for (const b of [...db.batches].filter((x) => x.out).sort((a, c) => (c.completedAt ?? c.date).localeCompare(a.completedAt ?? a.date))) {
    if (left <= 0) break;
    left -= b.out!.bran;
    oldest = daysBetween(b.completedAt ?? b.date, DEMO_TODAY);
  }
  return { stockKg, oldestDays: oldest };
}

/* ---------- costing ---------- */
export interface JointCost {
  batches: number;
  paddyKg: number;
  jointCost: number;
  rows: { item: string; label: string; kg: number; salesValue: number; shareSv: number; costSv: number; costNrv: number; perKgSv: number }[];
}
/** Allocate the joint cost of completed batches to rice and by-products: by relative sales value, and by the NRV (by-product credit) method. */
export function jointCost(db: Pick<DbState, "batches" | "varieties">, from: string, to: string): JointCost {
  const bs = db.batches.filter((b) => b.status === "completed" && b.out && b.date >= from && b.date <= to);
  const agg = new Map<string, { kg: number; sv: number }>();
  let joint = 0;
  let paddy = 0;
  const add = (item: string, kg: number, rate: number) => {
    const a = agg.get(item) ?? { kg: 0, sv: 0 };
    a.kg += kg;
    a.sv += kg * rate;
    agg.set(item, a);
  };
  for (const b of bs) {
    const g = generation(b)!;
    const f = priceFactor(b.date);
    joint += b.paddyCost + (b.kwh ?? 0) * PROC.tariff + (b.dieselL ?? 0) * PROC.dieselRate + (b.labourCost ?? 0);
    paddy += b.paddyKg;
    add("rice", b.out!.rice, itemRate(`rice:${b.varietyId}:${b.process}`, db.varieties, f));
    for (const k of ["broken", "bran", "husk", "dust", "ash"] as const) add(k, g[k], BYPRODUCT_RATES[k]);
  }
  const total = [...agg.values()].reduce((a, x) => a + x.sv, 0) || 1;
  const bySv = [...agg.entries()].filter(([k]) => k !== "rice").reduce((a, [, x]) => a + x.sv, 0);
  const rows = [...agg.entries()].map(([item, x]) => {
    const share = x.sv / total;
    const costSv = joint * share;
    // NRV method: by-products carry their sales value; rice bears the rest
    const costNrv = item === "rice" ? joint - bySv : x.sv;
    return { item, label: item === "rice" ? "Head rice (all varieties)" : BP_ITEMS.find((b) => b.item === item)?.label ?? item, kg: x.kg, salesValue: x.sv, shareSv: share * 100, costSv, costNrv, perKgSv: x.kg ? costSv / x.kg : 0 };
  });
  return { batches: bs.length, paddyKg: paddy, jointCost: joint, rows: rows.sort((a, b) => b.salesValue - a.salesValue) };
}

/** By-product sales by item for a period (from sales orders). */
export function bpSales(db: Pick<DbState, "orders">, from: string, to: string) {
  const m = new Map<string, { kg: number; value: number; orders: number; customers: Set<string> }>();
  for (const o of db.orders) {
    if (o.date < from || o.date > to || o.status === "cancelled" || o.status === "pending_approval") continue;
    for (const l of o.lines) {
      if (l.item.startsWith("rice:")) continue;
      const a = m.get(l.item) ?? { kg: 0, value: 0, orders: 0, customers: new Set<string>() };
      a.kg += l.kg;
      a.value += l.kg * l.rate;
      a.orders++;
      a.customers.add(o.customerId);
      m.set(l.item, a);
    }
  }
  return m;
}

/* ------------------------------------------------------------------ */
/* Seed                                                                */
/* ------------------------------------------------------------------ */
export function buildByproducts(i: { batches: Batch[]; receipts: PaddyReceipt[]; stock: Record<string, number>; moves: StockMove[]; varieties: Variety[] }): { bpTests: BpTest[]; bpPrices: BpPrice[]; wasteLogs: WasteLog[] } {
  const r = rng(3377);
  const from = addDays(DEMO_TODAY, -14);
  const add = (date: string, item: string, kg: number, ref: string, note: string) => {
    if (!kg) return;
    i.stock[`G5|${item}`] = (i.stock[`G5|${item}`] ?? 0) + kg;
    i.moves.push({ id: `MV-${ref}-${item}`, date, item, godownId: "G5", kg: Math.round(kg), ref, note });
  };
  // dust and ash recovered from the last 14 days of batches
  for (const b of i.batches.filter((x) => x.status === "completed" && x.out && x.date >= from)) {
    const g = generation(b)!;
    add(b.date, "dust", g.dust, b.id, "Polish dust from cyclone");
    add(b.date, "ash", g.ash, b.id, "Boiler ash");
  }
  const bpTests: BpTest[] = [];
  let n = 0;
  for (const b of i.batches.filter((x) => x.status === "completed" && x.out && x.date >= addDays(DEMO_TODAY, -21))) {
    const ffa = Number(r.between(3, 7).toFixed(1));
    const oil = Number(r.between(14.5, 18).toFixed(1));
    bpTests.push({ id: `BPT-${++n}`, date: b.date, item: "bran", batchId: b.id, moisture: Number(r.between(9, 12).toFixed(1)), oilPct: oil, ffaPct: ffa, grade: gradeBran(oil, ffa), by: "Nasrin Akter" });
    const size = r.pick(["big", "big", "medium", "small"] as const);
    const bm = Number(r.between(12, 14.3).toFixed(1));
    bpTests.push({ id: `BPT-${++n}`, date: b.date, item: "broken", batchId: b.id, moisture: bm, sizeGrade: size, grade: gradeBroken(size, bm), by: "Nasrin Akter" });
    if (n % 6 === 0) {
      const hm = Number(r.between(8, 12.5).toFixed(1));
      const ash = Number(r.between(16, 21).toFixed(1));
      bpTests.push({ id: `BPT-${++n}`, date: b.date, item: "husk", batchId: b.id, moisture: hm, ashPct: ash, grade: gradeHusk(hm, ash), by: "Nasrin Akter" });
    }
  }
  // re-test on yesterday's bran in the bin: FFA already rising
  bpTests.push({ id: `BPT-${++n}`, date: DEMO_TODAY, item: "bran", moisture: 11.4, oilPct: 16.2, ffaPct: 9.8, grade: "B", by: "Nasrin Akter" });
  const bpPrices: BpPrice[] = [
    { item: "bran", grade: "A", rate: 31 },
    { item: "bran", grade: "B", rate: 27 },
    { item: "bran", grade: "C", rate: 20 },
    { item: "broken", grade: "A", rate: 42 },
    { item: "broken", grade: "B", rate: 38 },
    { item: "broken", grade: "C", rate: 33 },
    { item: "husk", grade: "A", rate: 6.5 },
    { item: "husk", grade: "B", rate: 6 },
    { item: "husk", grade: "C", rate: 5 },
    { item: "dust", grade: "A", rate: 16 },
    { item: "dust", grade: "B", rate: 13 },
    { item: "ash", grade: "A", rate: 1.5 },
    { item: "damaged", grade: "A", rate: 14 },
    { item: "damaged", grade: "B", rate: 11 },
  ];
  // waste & disposal: ash goes to brick kilns weekly; pre-cleaner stones and sand to landfill
  const wasteLogs: WasteLog[] = [];
  let w = 0;
  for (let k = 0; k < 8; k++) {
    const d = addDays(DEMO_TODAY, -k * 7 - 1);
    const ashKg = k < 2 ? Math.round(Math.min(i.stock["G5|ash"] ?? 0, r.int(5, 7) * 1000) * 0.9) : r.int(5, 7) * 1000;
    if (k < 2 && ashKg > 0) {
      i.stock["G5|ash"] -= ashKg;
      i.moves.push({ id: `MV-WD-${k}`, date: d, item: "ash", godownId: "G5", kg: -ashKg, ref: `WD-${String(++w).padStart(3, "0")}`, note: "Ash lifted by brick kiln" });
    } else w++;
    wasteLogs.push({ id: `WD-${String(w).padStart(3, "0")}`, date: d, kind: "boiler ash", source: "Boiler & dryer furnace", kg: ashKg, method: "brick kiln", party: "Seacom Brick Fields", cost: 0, revenue: Math.round(ashKg * 1.5), docNo: `SBF-${r.int(1000, 9999)}` });
    const stones = Math.round(i.receipts.filter((x) => x.date > addDays(d, -7) && x.date <= d).reduce((a, x) => a + x.netKg * Math.max(0, x.dust - 0.3), 0) / 100 * 0.6);
    wasteLogs.push({ id: `WD-${String(++w).padStart(3, "0")}`, date: d, kind: "stones & sand", source: "Pre-cleaner & destoner", kg: stones, method: "landfill", party: "Kalurghat Union Parishad (approved site)", cost: Math.round(stones * 0.8), revenue: 0, docNo: `UP-${r.int(100, 999)}` });
    if (k % 2 === 0) wasteLogs.push({ id: `WD-${String(++w).padStart(3, "0")}`, date: d, kind: "chaff & straw", source: "Pre-cleaner aspiration", kg: r.int(8, 15) * 100, method: "compost", party: "Local farmers' group", cost: 0, revenue: 0, docNo: "-" });
  }
  wasteLogs.push({ id: `WD-${String(++w).padStart(3, "0")}`, date: addDays(DEMO_TODAY, -12), kind: "spoiled grain", source: "Silo S3 bottom (mould)", kg: 420, method: "burnt in boiler", party: "In-house", cost: 0, revenue: 0, docNo: "ADJ ref." });
  return { bpTests, bpPrices, wasteLogs: wasteLogs.sort((a, b) => b.date.localeCompare(a.date)) };
}
