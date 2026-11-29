// Farmer, supplier & paddy procurement: seed data and shared calculations.
import { DEMO_TODAY, KG_PER_MAUND } from "./config";
import { priceFactor } from "./domain";
import type { SetupState } from "./setup";
import type {
  Broker,
  Lot,
  StockMove,
  MarketPrice,
  Negotiation,
  PaddyReceipt,
  Payment,
  ProcTarget,
  PurchaseOrder,
  PurchaseRequisition,
  PurchaseReturn,
  ReceiptCancellation,
  Role,
  Supplier,
  SupplierAgreement,
  TruckTare,
  Variety,
} from "./types";
import { addDays, rng } from "./util";

export const MARKETS = ["Naogaon", "Dinajpur", "Kushtia", "Bogura"];
const UPAZILA: Record<string, string[]> = {
  Dinajpur: ["Birganj", "Kaharole", "Bochaganj"],
  Naogaon: ["Manda", "Niamatpur", "Mohadevpur"],
  Kushtia: ["Mirpur", "Bheramara", "Kumarkhali"],
  Bogura: ["Sherpur", "Dhunat", "Nandigram"],
  Rangpur: ["Mithapukur", "Pirganj", "Badarganj"],
  Joypurhat: ["Akkelpur", "Kalai", "Panchbibi"],
  Sherpur: ["Nalitabari", "Nakla", "Sreebardi"],
  Mymensingh: ["Fulbaria", "Trishal", "Gafargaon"],
  Thakurgaon: ["Pirganj", "Ranisankail", "Baliadangi"],
  "Chapai Nawabganj": ["Gomostapur", "Nachole", "Shibganj"],
  Netrokona: ["Mohanganj", "Kendua", "Purbadhala"],
  Feni: ["Chhagalnaiya", "Daganbhuiyan", "Sonagazi"],
};
const VILLAGES = ["Shibpur", "Kalikapur", "Ramnagar", "Chandpur", "Gopalpur", "Haripur", "Madhupur", "Rajapur", "Kashimpur", "Shantipur", "Nayapara", "Uttarpara"];

export interface ProcState {
  requisitions: PurchaseRequisition[];
  purchaseOrders: PurchaseOrder[];
  agreements: SupplierAgreement[];
  marketPrices: MarketPrice[];
  negotiations: Negotiation[];
  purchaseReturns: PurchaseReturn[];
  receiptCancellations: ReceiptCancellation[];
  procTargets: ProcTarget[];
}

/** Adds profiles, vehicles and procurement records on top of the main seed. Mutates suppliers, receipts, truckTares and brokers. */
export function buildProcurement(i: {
  suppliers: Supplier[];
  receipts: PaddyReceipt[];
  varieties: Variety[];
  brokers: Broker[];
  truckTares: TruckTare[];
  payments: Payment[];
  lots: Lot[];
  stock: Record<string, number>;
  moves: StockMove[];
}): ProcState {
  const r = rng(4242);
  const vids = i.varieties.map((v) => v.id);
  const vById = new Map(i.varieties.map((v) => [v.id, v]));

  // ---- supplier & farmer profiles ----
  for (const s of i.suppliers) {
    const up = UPAZILA[s.district] ?? ["Sadar"];
    const own = s.type === "farmer" ? Number(r.between(1.5, 9).toFixed(1)) : s.type === "faria" ? Number(r.between(0, 3).toFixed(1)) : 0;
    const leased = s.type === "farmer" ? Number(r.between(0, 4).toFixed(1)) : 0;
    const crops = [r.pick(vids.slice(0, 9)), r.pick(vids.slice(0, 9))].filter((x, k, a) => a.indexOf(x) === k);
    s.profile = {
      nid: r.chance(0.92) ? String(r.int(1000000000, 9999999999)) : undefined,
      fatherName: `${r.pick(["Late ", "", "", "Md. "])}${r.pick(["Abdul", "Rahim", "Karim", "Jabbar", "Sobhan", "Mannan", "Kader"])} ${r.pick(["Mia", "Sheikh", "Mondol", "Sarkar", "Pramanik"])}`,
      village: r.pick(VILLAGES),
      union: `${r.pick(VILLAGES)} Union`,
      upazila: r.pick(up),
      mouza: s.type === "farmer" ? `${r.pick(VILLAGES)} Mouza, JL ${r.int(10, 140)}` : undefined,
      tradeLicence: s.type === "bepari" ? `TL-${r.int(10000, 99999)}/${r.int(2019, 2025)}` : undefined,
      mfsNo: s.phone,
      bankAccount: s.type === "bepari" ? `${r.pick(["Sonali", "Agrani", "Islami", "Janata"])} Bank · ${r.int(1000, 9999)}-${r.int(100000, 999999)}` : undefined,
      landOwnAcres: own || undefined,
      landLeasedAcres: leased || undefined,
      irrigation: s.type === "farmer" ? r.pick(["deep tubewell", "shallow tubewell", "canal", "rain-fed"] as const) : undefined,
      crops,
      history:
        s.type === "bepari"
          ? undefined
          : ["Aman 2025", "Boro 2026", "Aus 2026", "Aman 2026"].map((season) => {
              const acres = Number(((own + leased || r.between(1, 3)) * r.between(0.6, 1)).toFixed(1));
              const yieldMaund = Math.round(acres * r.between(48, 62));
              return { season, acres, varietyId: r.pick(crops), yieldMaund, soldToUsMaund: Math.round(yieldMaund * r.between(0.3, 0.8)) };
            }),
      creditLimit: s.type === "bepari" ? r.int(6, 15) * 100_000 : s.type === "faria" ? 200_000 : 50_000,
      verified: r.chance(0.88),
      blocked: false,
      registeredOn: addDays(DEMO_TODAY, -r.int(120, 1400)),
    };
  }
  // one blocked supplier for the demo: the faria with the fewest deliveries and no dadon
  const trips = new Map<string, number>();
  for (const rec of i.receipts) trips.set(rec.supplierId, (trips.get(rec.supplierId) ?? 0) + 1);
  const idle = i.suppliers.filter((s) => s.type === "faria" && s.advance === 0).sort((a, b) => (trips.get(a.id) ?? 0) - (trips.get(b.id) ?? 0))[0];
  if (idle?.profile) {
    idle.profile.blocked = true;
    idle.profile.verified = true;
    idle.profile.notes = "Blocked: wet paddy mixed with sand found at unloading in two deliveries.";
  }

  // ---- brokers ----
  const areas = ["Chattogram", "Naogaon", "Kushtia", "Dinajpur", "Bogura"];
  i.brokers.forEach((b, k) => {
    b.area = areas[k % areas.length];
    b.nid = String(r.int(1000000000, 9999999999));
    b.active = true;
    const md = i.receipts.filter((x) => x.brokerId === b.id && (x.status === "paid" || x.status === "accepted")).reduce((a, x) => a + x.acceptedKg, 0) / KG_PER_MAUND;
    b.commissionPaid = Math.round((md * b.ratePerMaund * r.between(0.55, 0.8)) / 100) * 100;
  });

  // ---- vehicles ----
  for (const t of i.truckTares) {
    t.kind = t.tareKg < 6000 ? "mini-truck" : "truck";
    t.capacityKg = t.tareKg < 6000 ? 10_000 : r.pick([15_000, 18_000, 20_000]);
    t.owner = r.pick(["Owner-driven", "Sohag Transport", "Bismillah Truck Agency", "Hanif Enterprise", "Supplier's own", "Rahman Carriers"]);
    t.registeredOn = addDays(DEMO_TODAY, -r.int(30, 900));
  }

  // ---- quality fields on historic receipts ----
  for (const rec of i.receipts) {
    if (rec.status === "weighed") continue;
    rec.broken = Number(r.between(1.5, 7.5).toFixed(1));
    rec.immature = Number(r.between(0.5, 4).toFixed(1));
    rec.sampleNo = `SMP-${rec.id.slice(3)}`;
    rec.qualityAdj = qualityAdjustment(rec.broken, rec.immature);
    if (rec.status === "accepted" || rec.status === "paid") rec.grnNo = `GRN-${rec.id.slice(3)}`;
  }

  // ---- agreements ----
  const beparis = i.suppliers.filter((s) => s.type === "bepari");
  const agreements: SupplierAgreement[] = beparis.slice(0, 9).map((s, k) => {
    const v = vById.get(s.profile?.crops?.[0] ?? "miniket")!;
    const fixed = k % 3 === 0;
    return {
      id: `AG-${String(k + 1).padStart(3, "0")}`,
      supplierId: s.id,
      from: k < 7 ? "2026-11-01" : "2026-05-01",
      to: k < 7 ? "2027-01-31" : "2026-08-31",
      varietyIds: [v.id],
      commitMaund: r.int(8, 30) * 100,
      pricing: fixed ? "fixed" : "market",
      rate: fixed ? Math.round((v.paddyRate * priceFactor(DEMO_TODAY)) / 10) * 10 : r.pick([0, 5, 10, -10]),
      paymentDays: r.pick([0, 3, 7]),
      status: k < 7 ? "active" : "expired",
    };
  });

  // ---- market prices (last 30 days) ----
  const marketPrices: MarketPrice[] = [];
  const bias: Record<string, number> = { Naogaon: -0.015, Dinajpur: -0.02, Kushtia: 0.01, Bogura: 0 };
  for (let d = addDays(DEMO_TODAY, -29); d <= DEMO_TODAY; d = addDays(d, 1)) {
    for (const m of MARKETS)
      for (const v of i.varieties) {
        marketPrices.push({ id: `MP-${d}-${m.slice(0, 3)}-${v.id}`, date: d, market: m, varietyId: v.id, rate: Math.round((v.paddyRate * priceFactor(d) * (1 + bias[m] + r.between(-0.015, 0.015))) / 5) * 5 });
      }
  }

  // ---- targets: Aman 2026 season ----
  const share: Record<string, number> = { miniket: 22, nazirshail: 10, brri28: 12, brri29: 12, paijam: 9, brri49: 8, swarna: 8, brri75: 7, br11: 6, kataribhog: 4, chinigura: 2 };
  const procTargets: ProcTarget[] = vids.map((v, k) => ({
    id: `TG-${k + 1}`,
    season: "Aman 2026",
    varietyId: v,
    from: "2026-11-01",
    to: "2027-01-31",
    targetMaund: Math.round(((share[v] ?? 5) / 100) * 180_000 / 100) * 100,
    maxRate: Math.round((vById.get(v)!.paddyRate * 1.1) / 10) * 10,
  }));

  // ---- requisitions & POs ----
  const requisitions: PurchaseRequisition[] = [
    { id: "PRQ-1001", date: addDays(DEMO_TODAY, -18), varietyId: "miniket", maund: 6000, neededBy: addDays(DEMO_TODAY, 10), reason: "Dealer orders for Miniket siddho, Dec plan", requestedBy: "manager", status: "ordered", poId: "PO-2001" },
    { id: "PRQ-1002", date: addDays(DEMO_TODAY, -12), varietyId: "brri28", maund: 4000, neededBy: addDays(DEMO_TODAY, 6), reason: "Govt. contract delivery (CSD Halishahar)", requestedBy: "manager", status: "ordered", poId: "PO-2002" },
    { id: "PRQ-1003", date: addDays(DEMO_TODAY, -6), varietyId: "nazirshail", maund: 2500, neededBy: addDays(DEMO_TODAY, 14), reason: "Stock cover below 10 days", requestedBy: "godown", status: "approved" },
    { id: "PRQ-1004", date: addDays(DEMO_TODAY, -2), varietyId: "kataribhog", maund: 800, neededBy: addDays(DEMO_TODAY, 20), reason: "Aromatic pack launch (2 kg pouch)", requestedBy: "sales", status: "pending" },
    { id: "PRQ-1005", date: addDays(DEMO_TODAY, -1), varietyId: "brri29", maund: 3000, neededBy: addDays(DEMO_TODAY, 12), reason: "Boro carry-over replacement", requestedBy: "manager", status: "pending" },
  ];
  const poDefs: [string, number, string, number, number, PurchaseOrder["status"], string?][] = [
    ["miniket", 0, "PO-2001", 6000, -15, "open", "PRQ-1001"],
    ["brri28", 1, "PO-2002", 4000, -10, "open", "PRQ-1002"],
    ["brri29", 2, "PO-2003", 3000, -25, "closed"],
    ["paijam", 3, "PO-2004", 2000, -8, "open"],
    ["swarna", 4, "PO-2005", 1500, -20, "cancelled"],
    ["nazirshail", 5, "PO-2006", 2500, -4, "open"],
  ];
  // PO supplier = the trader who actually delivered most of that variety after the PO date
  const bestSupplier = (v: string, from: string, k: number) => {
    const kgBy = new Map<string, number>();
    for (const rec of i.receipts)
      if (rec.varietyId === v && rec.date >= from && rec.status !== "weighed" && rec.supplierId !== idle?.id)
        if (i.suppliers.find((s) => s.id === rec.supplierId)?.type !== "farmer") kgBy.set(rec.supplierId, (kgBy.get(rec.supplierId) ?? 0) + rec.acceptedKg);
    return [...kgBy.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? beparis[k % beparis.length].id;
  };
  const purchaseOrders: PurchaseOrder[] = poDefs.map(([v, k, id, md, ago, status, req]) => {
    const vv = vById.get(v)!;
    return {
      id,
      date: addDays(DEMO_TODAY, ago),
      supplierId: status === "cancelled" ? beparis[k % beparis.length].id : bestSupplier(v, addDays(DEMO_TODAY, ago), k),
      brokerId: k % 2 ? i.brokers[k % i.brokers.length].id : undefined,
      varietyId: v,
      maund: md,
      ratePerMaund: Math.round((vv.paddyRate * priceFactor(addDays(DEMO_TODAY, ago))) / 5) * 5,
      maxMoisture: 16,
      deliverBy: addDays(DEMO_TODAY, ago + 21),
      requisitionId: req,
      status,
      terms: status === "cancelled" ? "Cancelled: supplier could not meet moisture spec" : "Moisture above 14% deducted per standard table; payment within 3 days of GRN",
    };
  });
  // link matching historic receipts to open/closed POs
  for (const po of purchaseOrders) {
    if (po.status === "cancelled") continue;
    let left = po.maund * KG_PER_MAUND * (po.status === "closed" ? 1 : r.between(0.25, 0.7));
    for (const rec of i.receipts) {
      if (left <= 0) break;
      if (rec.supplierId === po.supplierId && rec.varietyId === po.varietyId && rec.date >= po.date && !rec.poId && rec.status !== "weighed") {
        rec.poId = po.id;
        left -= rec.acceptedKg;
      }
    }
    if (left > 0 && po.status === "closed") po.maund = Math.max(1, Math.round((po.maund * KG_PER_MAUND - left) / KG_PER_MAUND));
  }

  // ---- negotiations ----
  const negotiations: Negotiation[] = Array.from({ length: 14 }, (_, k) => {
    const s = r.chance(0.7) ? r.pick(beparis) : r.pick(i.suppliers);
    const v = vById.get(r.pick(vids.slice(0, 9)))!;
    const market = Math.round(v.paddyRate * priceFactor(DEMO_TODAY));
    const asked = Math.round((market * r.between(1.02, 1.07)) / 5) * 5;
    const offered = Math.round((market * r.between(0.96, 1.0)) / 5) * 5;
    const outcome: Negotiation["outcome"] = k < 2 ? "pending" : r.chance(0.75) ? "agreed" : "walked_away";
    return {
      id: `NG-${String(k + 1).padStart(3, "0")}`,
      date: addDays(DEMO_TODAY, -k * 2 - r.int(0, 1)),
      supplierId: s.id,
      varietyId: v.id,
      maund: r.int(5, 40) * 50,
      asked,
      offered,
      agreed: outcome === "agreed" ? Math.round(((asked + offered) / 2) / 5) * 5 : undefined,
      outcome,
      note: outcome === "walked_away" ? r.pick(["Supplier holding stock for higher Dec price", "Moisture too high for asked rate"]) : outcome === "pending" ? "Supplier to confirm after checking with farmers" : r.pick(["Split the difference", "Agreed with 3-day payment", "Agreed, dadon to be adjusted 25%"]),
      by: r.pick(["owner", "manager"] as Role[]),
    };
  });

  // ---- returns & cancellations ----
  // returns only against lots still in the godown, so lot, stock and debit note agree
  const lotOf = new Map(i.lots.map((l) => [l.receiptId, l]));
  const paid = i.receipts.filter((x) => x.status === "paid" && x.date >= addDays(DEMO_TODAY, -40) && (lotOf.get(x.id)?.kgLeft ?? 0) > 1500);
  const purchaseReturns: PurchaseReturn[] = [paid[1], paid[Math.floor(paid.length / 2)], paid[paid.length - 2]].filter((x, k, a) => x && a.indexOf(x) === k).map((rec, k) => {
    const lot = lotOf.get(rec.id)!;
    const kgv = Math.min(lot.kgLeft, Math.round((rec.acceptedKg * r.between(0.03, 0.08)) / 10) * 10);
    lot.kgLeft -= kgv;
    const key = `${lot.godownId}|paddy:${rec.varietyId}`;
    i.stock[key] = (i.stock[key] ?? 0) - kgv;
    const retId = `PRT-${String(k + 1).padStart(3, "0")}`;
    i.moves.push({ id: `MV-${retId}`, date: addDays(rec.date, 2), item: `paddy:${rec.varietyId}`, godownId: lot.godownId, kg: -kgv, ref: retId, note: `Purchase return on ${rec.id}` });
    return {
      id: `PRT-${String(k + 1).padStart(3, "0")}`,
      date: addDays(rec.date, 2),
      receiptId: rec.id,
      supplierId: rec.supplierId,
      varietyId: rec.varietyId,
      kg: kgv,
      rate: rec.ratePerMaund,
      amount: Math.round((kgv / KG_PER_MAUND) * rec.ratePerMaund),
      reason: ["Bottom bags wet and mouldy", "Mixed variety found at unloading", "Excess chita (immature) grain"][k],
    };
  });
  const tplSupplier = i.suppliers[3];
  const receiptCancellations: ReceiptCancellation[] = [
    { d: -9, kind: "rejected" as const, reason: "Moisture 21.4%: above 18% reject limit", moist: 21.4 },
    { d: -5, kind: "cancelled" as const, reason: "Supplier withdrew truck after rate dispute", moist: 15.2 },
    { d: -2, kind: "rejected" as const, reason: "Sand and stone mixed (foreign matter 6%)", moist: 14.1 },
  ].map((c, k) => {
    const net = r.int(90, 140) * 100;
    const tare = r.int(60, 75) * 100;
    return {
      id: `CNL-${String(k + 1).padStart(3, "0")}`,
      date: addDays(DEMO_TODAY, c.d),
      kind: c.kind,
      reason: c.reason,
      by: c.kind === "rejected" ? ("qc" as Role) : ("manager" as Role),
      receipt: {
        id: `WB-X${k + 1}`,
        date: addDays(DEMO_TODAY, c.d),
        time: "11:20",
        supplierId: (k === 1 ? tplSupplier : i.suppliers[10 + k * 4]).id,
        varietyId: vids[k + 2],
        truckNo: i.truckTares[k * 7].truckNo,
        driver: "Md. Babul",
        grossKg: net + tare,
        tareKg: tare,
        netKg: net,
        moisture: c.moist,
        dust: k === 2 ? 6 : 1.2,
        deductionKg: 0,
        acceptedKg: net,
        ratePerMaund: 0,
        amount: 0,
        advanceDeducted: 0,
        godownId: "",
        status: "qc_done",
        shift: "A",
      },
    };
  });

  return { requisitions, purchaseOrders, agreements, marketPrices, negotiations, purchaseReturns, receiptCancellations, procTargets };
}

/* ------------------------------------------------------------------ */
/* Calculations                                                        */
/* ------------------------------------------------------------------ */

/** Quality price cut (BDT per maund): ৳8 per % broken above 5%, ৳6 per % immature above 3%, ৳5 per % damaged above 2%, ৳3 per % discoloured above 2%. */
export function qualityAdjustment(broken: number, immature: number, damaged = 0, discolored = 0): number {
  return Math.round(Math.max(0, broken - 5) * 8 + Math.max(0, immature - 3) * 6 + Math.max(0, damaged - 2) * 5 + Math.max(0, discolored - 2) * 3);
}

export function purchaseType(r: Pick<PaddyReceipt, "brokerId">, s?: Pick<Supplier, "type">): "Direct farmer" | "Broker-mediated" | "Supplier" {
  if (r.brokerId) return "Broker-mediated";
  return s?.type === "farmer" ? "Direct farmer" : "Supplier";
}

/** Average market rate (BDT/maund) for a variety on the latest date available. */
export function marketRate(prices: MarketPrice[], varietyId: string, date = DEMO_TODAY): number | null {
  let latest = "";
  for (const p of prices) if (p.varietyId === varietyId && p.date <= date && p.date > latest) latest = p.date;
  const rows = prices.filter((p) => p.varietyId === varietyId && p.date === latest);
  return rows.length ? Math.round(rows.reduce((a, p) => a + p.rate, 0) / rows.length) : null;
}

export interface LedgerLine {
  date: string;
  ref: string;
  text: string;
  debit: number; // reduces what the mill owes (payment, dadon, return)
  credit: number; // increases what the mill owes (bill)
  balance: number; // + mill owes supplier, − supplier owes mill (dadon)
}

/**
 * Combined supplier ledger: bills, payments, dadon and returns.
 * Balance = payable − dadon outstanding; the opening balance is back-calculated so the closing balance
 * always agrees with the supplier master.
 */
export function supplierLedger(
  db: { receipts: PaddyReceipt[]; payments: Payment[]; purchaseReturns: PurchaseReturn[] },
  s: Supplier,
): { opening: number; lines: LedgerLine[]; closing: number } {
  type L = Omit<LedgerLine, "balance">;
  const raw: L[] = [];
  for (const r of db.receipts) {
    if (r.supplierId !== s.id || (r.status !== "accepted" && r.status !== "paid")) continue;
    raw.push({ date: r.date, ref: r.grnNo ?? r.id, text: `Paddy bill ${r.id}: ${(r.acceptedKg / KG_PER_MAUND).toFixed(1)} md @ ৳${r.ratePerMaund}`, debit: 0, credit: r.amount });
  }
  for (const p of db.payments) {
    if (p.partyKind !== "supplier" || p.partyId !== s.id || p.direction !== "out") continue;
    raw.push({ date: p.date, ref: p.id, text: p.ref === "DADON" ? `Dadon advance (${p.method})` : `Payment ${p.ref} (${p.method})`, debit: p.amount, credit: 0 });
  }
  for (const x of db.purchaseReturns) {
    if (x.supplierId !== s.id) continue;
    raw.push({ date: x.date, ref: x.id, text: `Purchase return on ${x.receiptId}: ${x.kg} kg (debit note)`, debit: x.amount, credit: 0 });
  }
  raw.sort((a, b) => a.date.localeCompare(b.date) || (a.credit ? -1 : 1));
  const closing = s.payable - s.advance;
  const net = raw.reduce((a, l) => a + l.credit - l.debit, 0);
  const opening = closing - net;
  let bal = opening;
  const lines = raw.map((l) => ({ ...l, balance: (bal += l.credit - l.debit) }));
  return { opening, lines, closing };
}

export interface SupplierScore {
  trucks: number;
  maund: number;
  amount: number;
  avgMoisture: number;
  avgDeductPct: number;
  avgBroken: number;
  returns: number;
  rejections: number;
  lastDate?: string;
  avgRate: number;
  vsMarketPct: number | null;
  rating: number; // 1..5, 0 = not enough data
}

export function supplierScore(
  db: { receipts: PaddyReceipt[]; purchaseReturns: PurchaseReturn[]; receiptCancellations: ReceiptCancellation[]; marketPrices: MarketPrice[] },
  supplierId: string,
): SupplierScore {
  const rs = db.receipts.filter((r) => r.supplierId === supplierId && (r.status === "accepted" || r.status === "paid"));
  const kgv = rs.reduce((a, r) => a + r.acceptedKg, 0);
  const amount = rs.reduce((a, r) => a + r.amount, 0);
  const n = rs.length || 1;
  const avgMoisture = rs.reduce((a, r) => a + r.moisture, 0) / n;
  const avgDeductPct = (rs.reduce((a, r) => a + r.deductionKg / r.netKg, 0) / n) * 100;
  const withBroken = rs.filter((r) => r.broken != null);
  const avgBroken = withBroken.length ? withBroken.reduce((a, r) => a + (r.broken ?? 0), 0) / withBroken.length : 0;
  const returns = db.purchaseReturns.filter((x) => x.supplierId === supplierId).length;
  const rejections = db.receiptCancellations.filter((x) => x.receipt.supplierId === supplierId && x.kind === "rejected").length;
  let vs = 0;
  let vsN = 0;
  for (const r of rs.slice(-10)) {
    const m = marketRate(db.marketPrices, r.varietyId, r.date);
    if (m) {
      vs += (r.ratePerMaund - m) / m;
      vsN++;
    }
  }
  let rating = 0;
  if (rs.length >= 2) {
    rating = 5 - Math.max(0, avgMoisture - 14) * 0.6 - Math.max(0, avgBroken - 4) * 0.25 - returns * 0.5 - rejections * 0.75 + Math.min(0.5, rs.length / 40);
    rating = Math.max(1, Math.min(5, Math.round(rating * 2) / 2));
  }
  return {
    trucks: rs.length,
    maund: kgv / KG_PER_MAUND,
    amount,
    avgMoisture: rs.length ? avgMoisture : 0,
    avgDeductPct: rs.length ? avgDeductPct : 0,
    avgBroken,
    returns,
    rejections,
    lastDate: rs.at(-1)?.date,
    avgRate: kgv ? amount / (kgv / KG_PER_MAUND) : 0,
    vsMarketPct: vsN ? (vs / vsN) * 100 : null,
    rating,
  };
}

/** Maund received against a purchase order (accepted or paid receipts). */
export function poReceivedMaund(receipts: PaddyReceipt[], poId: string): number {
  return receipts.filter((r) => r.poId === poId && r.status !== "weighed").reduce((a, r) => a + r.acceptedKg, 0) / KG_PER_MAUND;
}

/** Whether a role may accept a purchase of this amount without approval, per the approval hierarchy in setup. */
export function canApprovePurchase(levels: SetupState["approvalLevels"], role: Role, amount: number): boolean {
  if (role === "owner") return true;
  const mine = levels.filter((l) => l.active && l.docType === "Paddy purchase" && l.approver === role);
  return mine.some((l) => l.upTo === 0 || amount <= l.upTo);
}
