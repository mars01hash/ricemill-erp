// Paddy inventory & warehouse: locations, lot analytics, reservations, reconciliation and alerts.
import { DEMO_TODAY } from "./config";
import { STD_MOISTURE } from "./domain";
import type { DbState } from "./seed";
import type { Batch, Godown, Lot, PaddyReceipt, PestCheck, Reservation, SalesOrder, StockAdjustment, StockCount, StockLevel, StockMove, StorageLocation } from "./types";
import { addDays, daysBetween, rng } from "./util";

/** Handling & dust loss in storage, separate from moisture loss: 0.15% a month. */
export const HANDLING_LOSS_PER_DAY = 0.00005;
/** Count variance that needs no adjustment. */
export const COUNT_TOLERANCE_PCT = 0.25;

/** Days paddy keeps safely at a given moisture (used for FEFO). */
export function safeDays(moisture: number): number {
  if (moisture <= 13) return 270;
  if (moisture <= 14) return 180;
  if (moisture <= 15) return 90;
  if (moisture <= 16) return 45;
  return 20;
}

export interface LotRow {
  l: Lot;
  supplierId?: string;
  age: number;
  basis: number; // moisture basis of the accepted weight
  now: number;
  moistureLossKg: number;
  handlingLossKg: number;
  reservedKg: number;
  availableKg: number;
  expiry: string; // FEFO date
  value: number;
}

export function lotRows(db: Pick<DbState, "lots" | "receipts" | "reservations">, today = DEMO_TODAY): LotRow[] {
  const recs = new Map(db.receipts.map((r) => [r.id, r]));
  const reserved = new Map<string, number>();
  for (const x of db.reservations) if (x.status === "active" && x.lotId) reserved.set(x.lotId, (reserved.get(x.lotId) ?? 0) + x.kg);
  return db.lots
    .filter((l) => l.kgLeft > 0.5)
    .map((l) => {
      const age = daysBetween(l.date, today);
      const mIn = l.moistureIn ?? STD_MOISTURE;
      const basis = Math.min(mIn, STD_MOISTURE); // weight above 14% was already deducted at purchase
      const now = l.moistureNow ?? basis;
      const moistureLossKg = now < basis ? (l.kgLeft * (basis - now)) / (100 - now) : 0;
      const handlingLossKg = l.kgLeft * HANDLING_LOSS_PER_DAY * age;
      const res = Math.min(l.kgLeft, reserved.get(l.id) ?? 0);
      return {
        l,
        supplierId: recs.get(l.receiptId)?.supplierId,
        age,
        basis,
        now,
        moistureLossKg,
        handlingLossKg,
        reservedKg: res,
        availableKg: l.kgLeft - res,
        expiry: addDays(l.date, safeDays(now)),
        value: l.kgLeft * l.costPerKg,
      };
    });
}

/** Lots to issue for a quantity, oldest first (FIFO) or soonest to spoil first (FEFO). */
export function issueProposal(rows: LotRow[], varietyId: string, kg: number, policy: "fifo" | "fefo"): { lotId: string; kg: number }[] {
  const pool = rows
    .filter((x) => x.l.varietyId === varietyId && x.availableKg > 0)
    .sort((a, b) => (policy === "fifo" ? a.l.date.localeCompare(b.l.date) : a.expiry.localeCompare(b.expiry) || a.l.date.localeCompare(b.l.date)));
  const out: { lotId: string; kg: number }[] = [];
  let need = kg;
  for (const x of pool) {
    if (need <= 0) break;
    const take = Math.min(need, Math.floor(x.availableKg));
    if (take > 0) out.push({ lotId: x.l.id, kg: take });
    need -= take;
  }
  return need > 0 ? [] : out;
}

/** Did a batch skip older lots of the same variety that were in stock? */
export function fifoDeviation(db: Pick<DbState, "lots">, b: Batch): boolean {
  const used = new Set(b.lots.map((x) => x.lotId));
  const newestUsed = b.lots.map((x) => db.lots.find((l) => l.id === x.lotId)?.date ?? "").sort().at(-1) ?? "";
  return db.lots.some((l) => l.varietyId === b.varietyId && !used.has(l.id) && l.date < newestUsed && l.date <= b.date && l.kgLeft > 1000 && l.kgIn - l.kgLeft < 1);
}

/** Rice in stock split back to the batches that produced it, assuming sales go out FIFO. */
export function riceByBatch(db: Pick<DbState, "batches" | "stock">): { batch: Batch; item: string; produced: number; left: number }[] {
  const out: { batch: Batch; item: string; produced: number; left: number }[] = [];
  const byItem = new Map<string, Batch[]>();
  for (const b of db.batches) if (b.status === "completed" && b.out) {
    const item = `rice:${b.varietyId}:${b.process}`;
    byItem.set(item, [...(byItem.get(item) ?? []), b]);
  }
  for (const [item, bs] of byItem) {
    let left = Object.entries(db.stock).filter(([k]) => k.endsWith(`|${item}`)).reduce((a, [, v]) => a + v, 0);
    for (const b of [...bs].sort((a, c) => (c.completedAt ?? c.date).localeCompare(a.completedAt ?? a.date))) {
      const take = Math.max(0, Math.min(left, b.out!.rice));
      out.push({ batch: b, item, produced: b.out!.rice, left: take });
      left -= take;
    }
  }
  return out;
}

export interface ReconRow {
  item: string;
  opening: number;
  inward: number;
  outward: number;
  adjust: number;
  closing: number;
  counted?: number;
}
/** Daily reconciliation per item for a godown: opening + in − out ± adjustments = closing (from the movement ledger). */
export function reconcile(db: Pick<DbState, "stock" | "moves" | "stockCounts">, godownId: string, date: string): ReconRow[] {
  const items = new Set<string>();
  for (const k of Object.keys(db.stock)) if (k.startsWith(`${godownId}|`)) items.add(k.split("|")[1]);
  const rows: ReconRow[] = [];
  for (const item of items) {
    if (item.startsWith("bag:")) continue;
    const now = db.stock[`${godownId}|${item}`] ?? 0;
    const mv = db.moves.filter((m) => m.godownId === godownId && m.item === item);
    const after = mv.filter((m) => m.date > date).reduce((a, m) => a + m.kg, 0);
    const closing = now - after;
    const day = mv.filter((m) => m.date === date);
    const isAdj = (m: StockMove) => m.ref.startsWith("ADJ");
    const inward = day.filter((m) => m.kg > 0 && !isAdj(m)).reduce((a, m) => a + m.kg, 0);
    const outward = Math.abs(day.filter((m) => m.kg < 0 && !isAdj(m)).reduce((a, m) => a + m.kg, 0));
    const adjust = day.filter(isAdj).reduce((a, m) => a + m.kg, 0);
    const opening = closing - inward + outward - adjust;
    if (Math.abs(opening) < 1 && Math.abs(closing) < 1 && !day.length) continue;
    const counted = db.stockCounts.find((c) => c.godownId === godownId && c.item === item && c.date === date)?.physicalKg;
    rows.push({ item, opening, inward, outward, adjust, closing, counted });
  }
  return rows.sort((a, b) => b.closing - a.closing);
}

export interface WAlert {
  level: "danger" | "warn";
  area: "level" | "capacity" | "pest" | "age" | "moisture" | "count" | "reserve";
  text: string;
}

export function warehouseAlerts(db: DbState, rows: LotRow[]): WAlert[] {
  const out: WAlert[] = [];
  const by: Record<string, number> = {};
  for (const [k, v] of Object.entries(db.stock)) {
    const item = k.split("|")[1];
    by[item] = (by[item] ?? 0) + v;
  }
  const reservedSales: Record<string, number> = {};
  for (const x of db.reservations) if (x.status === "active" && !x.lotId) reservedSales[x.item] = (reservedSales[x.item] ?? 0) + x.kg;
  for (const lv of db.stockLevels) {
    const have = by[lv.item] ?? 0;
    const name = itemShort(lv.item, db);
    if (have < lv.minKg) out.push({ level: "danger", area: "level", text: `${name}: ${fmtT(have)} below minimum ${fmtT(lv.minKg)}` });
    else if (have > lv.maxKg) out.push({ level: "warn", area: "level", text: `${name}: ${fmtT(have)} above maximum ${fmtT(lv.maxKg)} (excess, ties up CC loan)` });
    if ((reservedSales[lv.item] ?? 0) > have) out.push({ level: "danger", area: "reserve", text: `${name}: reserved for orders ${fmtT(reservedSales[lv.item])}, only ${fmtT(have)} in stock` });
  }
  for (const g of db.godowns) {
    if (!g.capacityKg) continue;
    const used = Object.entries(db.stock).filter(([k, v]) => k.startsWith(`${g.id}|`) && !k.includes("|bag:") && v > 0).reduce((a, [, v]) => a + v, 0);
    if (used / g.capacityKg > 0.9) out.push({ level: "warn", area: "capacity", text: `${g.name} is ${Math.round((used / g.capacityKg) * 100)}% full` });
  }
  for (const loc of db.locations) {
    if (loc.forItem !== "paddy") continue;
    const kg = rows.filter((x) => x.l.locationId === loc.id).reduce((a, x) => a + x.l.kgLeft, 0);
    if (kg > loc.capacityKg) out.push({ level: "danger", area: "capacity", text: `${loc.code} over capacity: ${fmtT(kg)} in a ${fmtT(loc.capacityKg)} ${loc.kind}` });
  }
  const latest = latestPest(db.pestChecks);
  for (const p of latest.values()) {
    const where = p.locationId ? db.locations.find((l) => l.id === p.locationId)?.code : db.godowns.find((g) => g.id === p.godownId)?.name;
    if (p.severity >= 2) out.push({ level: "danger", area: "pest", text: `${where}: ${p.finding} (severity ${p.severity}) on ${p.date}` });
    if (p.nextDue < DEMO_TODAY) out.push({ level: "warn", area: "pest", text: `${where}: pest inspection overdue since ${p.nextDue}` });
  }
  const damp = new Map<string, LotRow[]>();
  for (const x of rows) {
    if (x.age > 45) out.push({ level: "warn", area: "age", text: `${x.l.id} (${itemShort(`paddy:${x.l.varietyId}`, db)}) is ${x.age} days old: mill first` });
    if (x.now > 15) damp.set(x.l.locationId ?? x.l.godownId, [...(damp.get(x.l.locationId ?? x.l.godownId) ?? []), x]);
  }
  for (const [where, ls] of damp) {
    const code = db.locations.find((l) => l.id === where)?.code ?? where;
    out.push({ level: "danger", area: "moisture", text: `${code}: ${ls.length} lot${ls.length > 1 ? "s" : ""} (${fmtT(ls.reduce((a, x) => a + x.l.kgLeft, 0))}) at ${Math.max(...ls.map((x) => x.now))}% moisture: dry or mill first` });
  }
  for (const a of db.adjustments.filter((x) => x.status === "pending")) out.push({ level: "warn", area: "count", text: `Adjustment ${a.id} (${a.reason}, ${fmtT(Math.abs(a.kg))}) awaiting approval` });
  return out;
}

export function latestPest(checks: PestCheck[]): Map<string, PestCheck> {
  const m = new Map<string, PestCheck>();
  for (const p of [...checks].sort((a, b) => a.date.localeCompare(b.date))) m.set(p.locationId ?? p.godownId, p);
  return m;
}

function fmtT(kg: number) {
  return kg >= 1000 ? `${(kg / 1000).toFixed(1)} t` : `${Math.round(kg)} kg`;
}
function itemShort(item: string, db: Pick<DbState, "varieties">) {
  const [k, v, p] = item.split(":");
  const n = db.varieties.find((x) => x.id === v)?.name ?? v;
  return k === "paddy" ? `${n} paddy` : k === "rice" ? `${n} ${p === "atap" ? "atap" : "siddho"}` : item;
}

/* ------------------------------------------------------------------ */
/* Seed                                                                */
/* ------------------------------------------------------------------ */
export interface WarehouseState {
  locations: StorageLocation[];
  reservations: Reservation[];
  pestChecks: PestCheck[];
  adjustments: StockAdjustment[];
  stockLevels: StockLevel[];
}

export function buildWarehouse(i: {
  godowns: Godown[];
  lots: Lot[];
  receipts: PaddyReceipt[];
  batches: Batch[];
  orders: SalesOrder[];
  stock: Record<string, number>;
  stockCounts: StockCount[];
  varietyIds: string[];
  rate: (item: string) => number;
}): WarehouseState {
  const r = rng(6620);
  const loc = (godownId: string, kind: StorageLocation["kind"], code: string, capacityKg: number, forItem: StorageLocation["forItem"], note?: string): StorageLocation => ({ id: `${godownId}-${code}`, godownId, kind, code, capacityKg, forItem, note });
  const locations: StorageLocation[] = [
    ...Array.from({ length: 8 }, (_, k) => loc("G1", "bay", `A${k + 1}`, 180_000, "paddy", "Floor bay, jute sacks on pallets")),
    ...Array.from({ length: 4 }, (_, k) => loc("G2", "silo", `S${k + 1}`, 250_000, "paddy", "Steel silo with aeration fan")),
    ...Array.from({ length: 10 }, (_, k) => loc("G3", "stack", `R${k + 1}`, 240_000, "rice", "Bagged rice stack")),
    ...Array.from({ length: 4 }, (_, k) => loc("G4", "stack", `D${k + 1}`, 100_000, "rice", "Depot stack")),
    loc("G5", "bin", "BR", 150_000, "any", "Broken rice (khud)"),
    loc("G5", "bin", "BN", 150_000, "any", "Bran (kura)"),
    loc("G5", "bay", "HK", 250_000, "any", "Husk heap"),
    loc("G5", "bin", "DMG", 50_000, "any", "Damaged / feed-grade paddy"),
  ];

  // lot moisture and location: same variety kept together where possible
  const recs = new Map(i.receipts.map((x) => [x.id, x]));
  const slot = new Map<string, string>();
  const fill = new Map<string, number>();
  const paddyLocs = (g: string) => locations.filter((l) => l.godownId === g);
  for (const l of [...i.lots].sort((a, b) => a.date.localeCompare(b.date))) {
    const rec = recs.get(l.receiptId);
    l.moistureIn = rec?.moisture ?? STD_MOISTURE;
    const age = daysBetween(l.date, DEMO_TODAY);
    const basis = Math.min(l.moistureIn, STD_MOISTURE);
    l.moistureNow = Number(Math.max(12.2, basis - Math.min(1.6, age * r.between(0.02, 0.04))).toFixed(1));
    if (l.kgLeft <= 0.5) continue;
    const cands = paddyLocs(l.godownId);
    if (!cands.length) continue;
    const key = `${l.godownId}:${l.varietyId}`;
    let target = slot.get(key);
    if (!target || (fill.get(target) ?? 0) + l.kgLeft > (locations.find((x) => x.id === target)!.capacityKg)) {
      target = [...cands].sort((a, b) => (fill.get(a.id) ?? 0) - (fill.get(b.id) ?? 0))[0].id;
      slot.set(key, target);
    }
    l.locationId = target;
    fill.set(target, (fill.get(target) ?? 0) + l.kgLeft);
  }
  // one silo picked up moisture after rain: the reason for the pest/moisture story
  const s3 = i.lots.filter((l) => l.locationId === "G2-S3" && l.kgLeft > 0);
  for (const l of s3) l.moistureNow = 15.4;

  // weekly pest inspections for 8 weeks
  const pestChecks: PestCheck[] = [];
  let pc = 0;
  const paddyPlaces = locations.filter((x) => x.forItem === "paddy");
  for (let w = 7; w >= 0; w--) {
    const d = addDays(DEMO_TODAY, -w * 7 - 2);
    for (const p of paddyPlaces) {
      const isS3 = p.id === "G2-S3";
      const sev = (isS3 && w === 2 ? 2 : isS3 && w === 1 ? 1 : isS3 && w === 0 ? 2 : r.chance(0.06) ? 1 : 0) as PestCheck["severity"];
      const finding: PestCheck["finding"] = sev === 0 ? "none" : isS3 ? (w === 0 ? "mould" : "weevil") : r.pick(["weevil", "moth", "rodent"] as const);
      pestChecks.push({
        id: `PC-${String(++pc).padStart(4, "0")}`,
        date: d,
        godownId: p.godownId,
        locationId: p.id,
        inspector: "Monir Hossain",
        finding,
        severity: sev,
        moisture: isS3 && w === 0 ? 15.4 : Number(r.between(12.6, 13.9).toFixed(1)),
        tempC: isS3 && w === 0 ? 34 : r.int(27, 31),
        action: sev === 0 ? "none" : finding === "rodent" ? "rodent bait" : finding === "mould" ? "aeration" : sev >= 2 ? "fumigation" : "cleaning",
        chemical: sev >= 2 && finding === "weevil" ? "Aluminium phosphide 3 g tablets, 72 h sealed" : undefined,
        nextDue: addDays(d, sev >= 2 ? 3 : 7),
        note: isS3 && w === 0 ? "Condensation under silo roof after rain; aeration fan on, re-check in 3 days" : undefined,
      });
    }
  }
  // G1 bay A7 inspection missed this week (overdue story)
  const a7 = pestChecks.filter((p) => p.locationId === "G1-A7");
  if (a7.length) pestChecks.splice(pestChecks.indexOf(a7.at(-1)!), 1);

  // reservations: tomorrow's production plan + confirmed sales orders
  const reservations: Reservation[] = [];
  let rv = 0;
  const avail = i.lots.filter((l) => l.kgLeft > 1000 && l.varietyId === "miniket").sort((a, b) => a.date.localeCompare(b.date));
  let need = 40_000;
  for (const l of avail) {
    if (need <= 0) break;
    const kg = Math.min(need, Math.floor(l.kgLeft * 0.9));
    reservations.push({ id: `RSV-${String(++rv).padStart(4, "0")}`, date: DEMO_TODAY, lotId: l.id, item: "paddy:miniket", godownId: l.godownId, kg, purpose: "production", ref: `Plan ${addDays(DEMO_TODAY, 1)} · Shift A · Miniket siddho`, status: "active", by: "manager" });
    need -= kg;
  }
  for (const o of i.orders.filter((x) => x.status === "confirmed")) {
    for (const ln of o.lines) {
      if (!ln.item.startsWith("rice:")) continue;
      reservations.push({ id: `RSV-${String(++rv).padStart(4, "0")}`, date: o.date, item: ln.item, godownId: "G3", kg: ln.kg, purpose: "sales", ref: o.id, status: "active", by: "sales" });
    }
  }

  // adjustments raised from the godown counts (awaiting approval) and one rejected
  const adjustments: StockAdjustment[] = i.stockCounts.map((c, k) => ({
    id: `ADJ-${String(k + 1).padStart(4, "0")}`,
    date: c.date,
    godownId: c.godownId,
    item: c.item,
    kg: c.physicalKg - c.systemKg,
    reason: "count variance" as const,
    note: `Physical count ${c.id} by ${c.countedBy}`,
    value: Math.round((c.physicalKg - c.systemKg) * i.rate(c.item)),
    status: k === 2 ? ("rejected" as const) : ("pending" as const),
    requestedBy: "godown" as const,
    countId: c.id,
  }));
  i.stockCounts.forEach((c, k) => (c.adjustmentId = adjustments[k].id));
  if (adjustments[2]) adjustments[2].note += ". Rejected: recount ordered, bran bags were in transit to G4";

  // stock levels from consumption and sales rates
  const days = 30;
  const since = addDays(DEMO_TODAY, -days);
  const stockLevels: StockLevel[] = [];
  for (const v of i.varietyIds) {
    const milled = i.batches.filter((b) => b.varietyId === v && b.date >= since).reduce((a, b) => a + b.paddyKg, 0) / days;
    if (milled > 0) stockLevels.push({ item: `paddy:${v}`, minKg: Math.round((milled * 4) / 1000) * 1000, maxKg: Math.round((milled * 45) / 1000) * 1000 });
    for (const p of ["parboiled", "atap"]) {
      const item = `rice:${v}:${p}`;
      const sold = i.orders.filter((o) => o.date >= since && o.status !== "cancelled").flatMap((o) => o.lines).filter((ln) => ln.item === item).reduce((a, ln) => a + ln.kg, 0) / days;
      if (sold > 0) stockLevels.push({ item, minKg: Math.round((sold * 3) / 1000) * 1000, maxKg: Math.round((sold * 150) / 1000) * 1000 });
    }
  }
  return { locations, reservations, pestChecks, adjustments, stockLevels };
}

