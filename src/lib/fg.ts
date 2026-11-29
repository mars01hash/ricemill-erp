// Finished goods & packaging: pack sizes, batch numbers, barcodes, check-weighing and seeded packed stock.
import { DEMO_TODAY } from "./config";
import type { DbState } from "./seed";
import type { SetupState } from "./setup";
import type { Batch, FgLot, LabelTemplate, OrderLine, PackRun, QcTest, Repack, StockMove, Variety } from "./types";
import { addDays, rng } from "./util";

export const PACK_SIZES: OrderLine["bagSize"][] = [1, 2, 5, 10, 25, 50];
export const BAG_ITEM: Record<number, string> = { 1: "bag:lam1", 2: "bag:lam2", 5: "bag:pp5", 10: "bag:pp10", 25: "bag:jute25", 50: "bag:jute50" };
/** Allowed shortfall per pack (g), as set in Master Data; below it a pack is underweight. */
export const TOL_G: Record<number, number> = { 1: 15, 2: 20, 5: 30, 10: 50, 25: 100, 50: 150 };
export const MACHINES: Record<number, string> = { 1: "Pouch filler (VFFS)", 2: "Pouch filler (VFFS)", 5: "Auto packer M14 (small)", 10: "Auto packer M14 (small)", 25: "Auto packer M14 (bulk)", 50: "Auto packer M14 (bulk)" };
export const BRANDS = ["Karnaphuli Premium", "Karnaphuli Gold", "Kalurghat Special"];

export function brandFor(item: string, size: number): string {
  if (/kataribhog|chinigura/.test(item)) return "Karnaphuli Premium";
  return size <= 10 ? "Karnaphuli Gold" : "Kalurghat Special";
}
export function shelfMonths(item: string): number {
  return item.endsWith(":parboiled") ? 12 : 9;
}
export function bestBefore(item: string, mfg: string): string {
  const d = new Date(mfg + "T00:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + shelfMonths(item));
  return d.toISOString().slice(0, 10);
}
export function skuOf(products: SetupState["riceProducts"], item: string): string {
  const [, v, p] = item.split(":");
  return products.find((x) => x.varietyId === v && x.process === p)?.sku ?? `${p === "parboiled" ? "SD" : "AT"}-${v.toUpperCase().slice(0, 6)}`;
}
/** Printed batch number: SKU-YYMMDD-shift+pack, e.g. SD-MINIKE-261128-A50. */
export function lotNumber(sku: string, date: string, shift: string, size: number, seq = ""): string {
  return `${sku}-${date.slice(2, 4)}${date.slice(5, 7)}${date.slice(8, 10)}-${shift}${size}${seq}`;
}

/* ---------- EAN-13 (internal, restricted-circulation prefix 2) ---------- */
const L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const G = ["0100111", "0110011", "0011011", "0100001", "0011101", "0111001", "0000101", "0010001", "0001001", "0010111"];
const R = ["1110010", "1100110", "1101100", "1000010", "1011100", "1001110", "1010000", "1000100", "1001000", "1110100"];
const PARITY = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];
export function ean13Check(d12: string): number {
  const s = d12.split("").reduce((a, c, i) => a + Number(c) * (i % 2 ? 3 : 1), 0);
  return (10 - (s % 10)) % 10;
}
export function gtinFor(varieties: Variety[], item: string, size: number): string {
  const [, v, p] = item.split(":");
  const vi = String(Math.max(0, varieties.findIndex((x) => x.id === v)) + 1).padStart(2, "0");
  const d12 = `20${vi}${p === "parboiled" ? 1 : 2}${String(size).padStart(2, "0")}00000`;
  return d12 + ean13Check(d12);
}
/** 95-module bit pattern for an EAN-13 code. */
export function ean13Bits(code: string): string {
  const d = code.split("").map(Number);
  const par = PARITY[d[0]];
  let bits = "101";
  for (let i = 1; i <= 6; i++) bits += par[i - 1] === "L" ? L[d[i]] : G[d[i]];
  bits += "01010";
  for (let i = 7; i <= 12; i++) bits += R[d[i]];
  return bits + "101";
}

export function weighStats(samples: number[], declaredG: number, tolG: number): PackRun["weigh"] {
  const n = samples.length;
  const mean = samples.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(samples.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
  return { n, meanG: Math.round(mean), sdG: Math.round(sd), minG: Math.min(...samples), maxG: Math.max(...samples), under: samples.filter((x) => x < declaredG - tolG).length, over: samples.filter((x) => x > declaredG + 2 * tolG).length };
}
export function simulateWeigh(size: number, n = 30, bias = 0.35, spread = 0.45): number[] {
  const g = size * 1000;
  const t = TOL_G[size];
  return Array.from({ length: n }, () => Math.round(g + t * bias + (Math.random() + Math.random() + Math.random() - 1.5) * t * spread * 2));
}

export const lotKg = (l: Pick<FgLot, "bagsLeft" | "packSize">) => l.bagsLeft * l.packSize;

/** Packed stock vs the stock ledger per item and godown. Difference is loose rice or unrecorded movement. */
export function fgRecon(db: Pick<DbState, "fgLots" | "stock">) {
  const rows = new Map<string, { item: string; godownId: string; ledger: number; packed: number; quarantine: number }>();
  for (const [k, v] of Object.entries(db.stock)) {
    const [g, item] = k.split("|");
    if (!item.startsWith("rice:") || Math.abs(v) < 1) continue;
    rows.set(k, { item, godownId: g, ledger: v, packed: 0, quarantine: 0 });
  }
  for (const l of db.fgLots) {
    if (l.status === "rejected" || l.bagsLeft <= 0) continue;
    const k = `${l.godownId}|${l.item}`;
    const r = rows.get(k) ?? { item: l.item, godownId: l.godownId, ledger: 0, packed: 0, quarantine: 0 };
    if (l.status === "quarantine") r.quarantine += lotKg(l);
    else r.packed += lotKg(l);
    rows.set(k, r);
  }
  return [...rows.values()].map((r) => ({ ...r, loose: r.ledger - r.packed - r.quarantine })).sort((a, b) => b.ledger - a.ledger);
}

/* ------------------------------------------------------------------ */
/* Seed                                                                */
/* ------------------------------------------------------------------ */
function SPLIT(item: string): Record<number, number> {
  if (/kataribhog|chinigura/.test(item)) return { 5: 0.4, 2: 0.35, 1: 0.25 };
  if (/miniket|nazirshail/.test(item)) return { 50: 0.7, 25: 0.2, 10: 0.07, 5: 0.03 };
  return { 50: 0.85, 25: 0.15 };
}

export function buildFg(i: { batches: Batch[]; stock: Record<string, number>; moves: StockMove[]; qc: QcTest[]; products: SetupState["riceProducts"]; varieties: Variety[] }): { fgLots: FgLot[]; packRuns: PackRun[]; labels: LabelTemplate[]; repacks: Repack[] } {
  const r = rng(4410);
  const fgLots: FgLot[] = [];
  const packRuns: PackRun[] = [];
  const items = new Set<string>();
  for (const k of Object.keys(i.stock)) if (k.includes("|rice:")) items.add(k.split("|")[1]);
  let pr = 0;
  const yest = addDays(DEMO_TODAY, -1);
  for (const item of items) {
    const g3 = Math.max(0, i.stock[`G3|${item}`] ?? 0);
    const g4 = Math.max(0, i.stock[`G4|${item}`] ?? 0);
    let left = g3 + g4;
    if (left < 1) continue;
    const [, v, p] = item.split(":");
    // newest production remains (sales go out FIFO)
    const pieces: { batch?: Batch; kg: number; date: string }[] = [];
    for (const b of i.batches.filter((x) => x.status === "completed" && x.out && x.varietyId === v && x.process === p).sort((a, c) => (c.completedAt ?? c.date).localeCompare(a.completedAt ?? a.date))) {
      if (left <= 0) break;
      const take = Math.min(left, b.out!.rice);
      pieces.push({ batch: b, kg: take, date: b.completedAt ?? b.date });
      left -= take;
    }
    if (left > 0) pieces.push({ kg: left, date: addDays(DEMO_TODAY, -62) });
    // depot (G4) holds the older stock
    let depot = g4;
    const placed: { piece: (typeof pieces)[number]; kg: number; godownId: string }[] = [];
    for (const pc of [...pieces].reverse()) {
      const toDepot = Math.min(depot, pc.kg);
      if (toDepot > 0) placed.push({ piece: pc, kg: toDepot, godownId: "G4" });
      if (pc.kg - toDepot > 0) placed.push({ piece: pc, kg: pc.kg - toDepot, godownId: "G3" });
      depot -= toDepot;
    }
    const sku = skuOf(i.products, item);
    for (const pl of placed) {
      const b = pl.piece.batch;
      const test = b ? i.qc.find((q) => q.refKind === "batch" && q.refId === b.id) : undefined;
      const grade = test?.grade ?? "A";
      const split = SPLIT(item);
      const sizes = Object.keys(split).map(Number).sort((a, c) => c - a);
      let rest = pl.kg;
      for (const size of sizes) {
        const kgShare = size === sizes.at(-1) ? rest : pl.kg * split[size];
        const bags = Math.floor(Math.min(rest, kgShare) / size);
        if (bags <= 0) continue;
        rest -= bags * size;
        const mfg = pl.piece.date;
        const shift = b?.shift ?? "A";
        const id = lotNumber(sku, mfg, shift, size, pl.godownId === "G4" ? "D" : "");
        if (fgLots.some((x) => x.id === id)) continue;
        const fresh = b && mfg >= yest;
        const lot: FgLot = {
          id,
          item,
          grade,
          batchId: b?.id,
          packSize: size as OrderLine["bagSize"],
          bagsIn: bags,
          bagsLeft: bags,
          mfgDate: mfg,
          bestBefore: bestBefore(item, mfg),
          godownId: pl.godownId,
          brand: brandFor(item, size),
          status: fresh ? "quarantine" : "released",
          source: b ? "production" : "opening",
        };
        if (b) {
          const declared = size * 1000;
          const tol = TOL_G[size];
          const drift = r.chance(0.07) ? -0.9 : 0.35;
          const samples = Array.from({ length: 30 }, () => Math.round(declared + tol * drift + (r.next() + r.next() + r.next() - 1.5) * tol * 0.9));
          const run: PackRun = {
            id: `PKR-${String(++pr).padStart(4, "0")}`,
            date: mfg,
            shift: b.shift,
            batchId: b.id,
            item,
            packSize: size as OrderLine["bagSize"],
            machine: MACHINES[size],
            operator: r.pick(["Kabir (packing)", "Rubel (packing)", "Sohag (packing)"]),
            targetBags: bags + r.int(0, 6),
            packedBags: bags + r.int(0, 3),
            rejectBags: r.int(0, Math.max(1, Math.round(bags * 0.004))),
            weigh: weighStats(samples, declared, tol),
            sealOk: r.chance(0.96),
            printOk: true,
            lotId: id,
            bagItem: BAG_ITEM[size],
            brand: lot.brand,
          };
          packRuns.push(run);
          lot.packRunId = run.id;
          if (!fresh) {
            lot.inspection = { by: "qc", at: mfg, moisture: test?.moisture, broken: test?.broken, sealOk: run.sealOk, labelOk: true, note: run.weigh.under ? `${run.weigh.under} of 30 check-weighs light; machine re-zeroed` : undefined };
            lot.release = { by: "manager", at: mfg };
          }
        } else {
          lot.inspection = { by: "qc", at: mfg, sealOk: true, labelOk: true, note: "Opening stock, re-inspected" };
          lot.release = { by: "manager", at: mfg };
        }
        fgLots.push(lot);
      }
    }
  }
  const labels: LabelTemplate[] = [
    { id: "LB-1", brand: "Karnaphuli Premium", name: "Aromatic pouch (gold foil)", lang: "both", packSizes: [1, 2, 5], showMrp: true, color: "#9a6b12" },
    { id: "LB-2", brand: "Karnaphuli Gold", name: "Retail PP bag", lang: "both", packSizes: [5, 10], showMrp: true, color: "#2563eb" },
    { id: "LB-3", brand: "Kalurghat Special", name: "Jute sack stencil + tag", lang: "bn", packSizes: [25, 50], showMrp: false, color: "#0f1d33" },
  ];
  // retail demand: some 50 kg Miniket opened into 5 kg bags
  const src = fgLots.find((l) => l.item === "rice:miniket:parboiled" && l.packSize === 50 && l.status === "released" && l.bagsLeft > 40);
  const repacks: Repack[] = [];
  if (src) {
    src.bagsLeft -= 20;
    i.stock[`${src.godownId}|${src.item}`] -= 10;
    i.moves.push({ id: "MV-RPK-001", date: addDays(DEMO_TODAY, -3), item: src.item, godownId: src.godownId, kg: -10, ref: "RPK-001", note: "Repacking loss (spillage, sample)" });
    const id = lotNumber(skuOf(i.products, src.item), addDays(DEMO_TODAY, -3), "R", 5);
    fgLots.push({ ...src, id, packSize: 5, bagsIn: 198, bagsLeft: 198, source: "repack", packRunId: undefined, brand: "Karnaphuli Gold", mfgDate: addDays(DEMO_TODAY, -3), bestBefore: src.bestBefore });
    repacks.push({ id: "RPK-001", date: addDays(DEMO_TODAY, -3), fromLotId: src.id, fromBags: 20, toPackSize: 5, toBags: 198, lossKg: 10, reason: "Retail demand for 5 kg bags (super shops)", newLotId: id });
  }
  return { fgLots, packRuns, labels, repacks };
}
