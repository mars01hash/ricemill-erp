// Sales, pricing and distribution: customer categories, zones, the price engine, dealer incentives and seed data.
import { DEMO_TODAY } from "./config";
import { BYPRODUCT_RATES, PROC, itemRate, priceFactor } from "./domain";
import type { DbState } from "./seed";
import type { SetupState } from "./setup";
import type {
  Allocation,
  Batch,
  Customer,
  DealerAgreement,
  DealerSettlement,
  DistReport,
  OrderLine,
  Payment,
  Quotation,
  SalesContract,
  SalesInquiry,
  SalesOrder,
  SalesRep,
  SalesReturn,
  StockMove,
  Variety,
  Zone,
} from "./types";
import { addDays, rng } from "./util";

export const CUSTOMER_TYPE: Record<Customer["type"], { label: string; tone: "brand" | "gold" | "info" | "neutral" | "warn" | "ok" }> = {
  dealer: { label: "Dealer", tone: "brand" },
  distributor: { label: "Distributor", tone: "brand" },
  aratdar: { label: "Wholesaler (aratdar)", tone: "gold" },
  retail: { label: "Retailer", tone: "info" },
  institutional: { label: "Institutional buyer", tone: "ok" },
  corporate: { label: "Corporate / super shop", tone: "ok" },
  government: { label: "Government", tone: "neutral" },
  byproduct: { label: "By-product buyer", tone: "warn" },
};
export const isChannel = (c?: Pick<Customer, "type">) => c?.type === "dealer" || c?.type === "distributor";

/** Retail packs carry their packing and handling cost. ৳ per kg added to the bulk price. */
export const PACK_PREMIUM: Record<number, number> = { 50: 0, 25: 0.5, 10: 3, 5: 4, 2: 6, 1: 8 };
/** Minimum margin over cost before a price needs approval. */
export const MIN_MARGIN_PCT = 2;
export const RICE_MARKETS = ["Chaktai, Chattogram", "Babubazar, Dhaka"];

export interface CommerceState {
  zones: Zone[];
  salesReps: SalesRep[];
  inquiries: SalesInquiry[];
  quotations: Quotation[];
  contracts: SalesContract[];
  salesReturns: SalesReturn[];
  agreements2: DealerAgreement[];
  allocations: Allocation[];
  distReports: DistReport[];
  settlements: DealerSettlement[];
  customerPrices: { customerId: string; item: string; rate: number; validTo: string }[];
  riceMarket: { date: string; market: string; item: string; rate: number }[];
}

/* ------------------------------------------------------------------ */
/* Pricing                                                             */
/* ------------------------------------------------------------------ */
export interface PriceBreakdown {
  base: number;
  gradeAdj: number;
  categoryAdj: number;
  zoneAdj: number;
  packAdj: number;
  special?: number;
  list: number;
  maxDiscount: number;
  cost: number | null;
  minPrice: number | null;
  market: number | null;
}

type PriceDb = Pick<DbState, "varieties" | "customers" | "batches" | "setup" | "zones" | "customerPrices" | "riceMarket" | "bpPrices">;

export function priceListFor(db: Pick<DbState, "setup">, c?: Customer): SetupState["priceLists"][number] | undefined {
  if (!c) return db.setup.priceLists.find((p) => p.customerType === "retail");
  return db.setup.priceLists.find((p) => p.id === c.priceListId && p.active) ?? db.setup.priceLists.find((p) => p.customerType === c.type && p.active);
}

/** Cost of a kg of rice from recent batches (paddy + processing − by-product credit). */
export function riceCost(db: Pick<DbState, "batches" | "varieties">, item: string): number | null {
  const [kind, vid, proc] = item.split(":");
  if (kind !== "rice") return null;
  const bs = db.batches.filter((b) => b.status === "completed" && b.out && b.varietyId === vid && b.process === proc).slice(-6);
  if (!bs.length) return null;
  const cost = bs.reduce((a, b) => a + batchCostNet(b), 0);
  const rice = bs.reduce((a, b) => a + b.out!.rice, 0);
  return rice ? cost / rice : null;
}
function batchCostNet(b: Batch) {
  const out = b.out!;
  const by = out.broken * BYPRODUCT_RATES.broken + out.bran * BYPRODUCT_RATES.bran + Math.max(0, out.husk - (b.huskFuelKg ?? 0)) * BYPRODUCT_RATES.husk;
  return b.paddyCost + (b.kwh ?? 0) * PROC.tariff + (b.dieselL ?? 0) * PROC.dieselRate + (b.labourCost ?? 0) + out.rice * PROC.bagCostPerKgRice - by;
}

export function marketRice(db: Pick<DbState, "riceMarket">, item: string): number | null {
  const last = db.riceMarket.filter((m) => m.item === item);
  if (!last.length) return null;
  const d = last.reduce((a, m) => (m.date > a ? m.date : a), "");
  const rows = last.filter((m) => m.date === d);
  return rows.reduce((a, m) => a + m.rate, 0) / rows.length;
}

export function priceFor(db: PriceDb, i: { item: string; customerId?: string; grade?: string; bagSize: number }): PriceBreakdown {
  const c = db.customers.find((x) => x.id === i.customerId);
  const f = priceFactor(DEMO_TODAY);
  const isRice = i.item.startsWith("rice:");
  const bp = db.bpPrices.find((p) => p.item === i.item && p.grade === (i.grade ?? "A"));
  const base = isRice ? itemRate(i.item, db.varieties, f) : bp?.rate ?? (BYPRODUCT_RATES[i.item as keyof typeof BYPRODUCT_RATES] ?? 0);
  const gradeAdj = isRice ? db.setup.grades.find((g) => g.code === (i.grade ?? "A"))?.priceAdj ?? 0 : 0;
  const pl = priceListFor(db, c);
  const categoryAdj = isRice ? pl?.adjPerKg ?? 0 : 0;
  const zoneAdj = isRice ? db.zones.find((z) => z.id === c?.zoneId)?.priceAdjPerKg ?? 0 : 0;
  const packAdj = isRice ? PACK_PREMIUM[i.bagSize] ?? 0 : 0;
  const special = db.customerPrices.find((p) => p.customerId === i.customerId && p.item === i.item && p.validTo >= DEMO_TODAY)?.rate;
  const list = Math.round((special ?? base + gradeAdj + categoryAdj + zoneAdj + packAdj) * 2) / 2;
  const rc = riceCost(db, i.item);
  const cost = rc != null ? rc + (PACK_PREMIUM[i.bagSize] ?? 0) * 0.6 : null;
  return { base, gradeAdj, categoryAdj, zoneAdj, packAdj, special, list, maxDiscount: pl?.maxDiscount ?? 0, cost, minPrice: cost != null ? Math.ceil(cost * (1 + MIN_MARGIN_PCT / 100) * 2) / 2 : null, market: isRice ? marketRice(db, i.item) : null };
}

/** Price checks on a line: below floor or above allowed discount needs approval. */
export function lineCheck(p: PriceBreakdown, rate: number): { marginPct: number | null; belowMin: boolean; overDiscount: boolean } {
  return {
    marginPct: p.cost != null ? ((rate - p.cost) / rate) * 100 : null,
    belowMin: p.minPrice != null && rate < p.minPrice,
    overDiscount: p.list - rate > p.maxDiscount + 0.001,
  };
}

/** Suggested price move from stock cover and the wholesale market. */
export function dynamicSuggestion(list: number, market: number | null, coverDays: number | null): { delta: number; why: string } {
  if (market && list > market * 1.03) return { delta: -Math.min(2, Math.round((list - market * 1.01) * 2) / 2), why: "Above wholesale market by more than 3%" };
  if (coverDays != null && coverDays > 60) return { delta: -1, why: `${Math.round(coverDays)} days of stock: move it` };
  if (coverDays != null && coverDays < 10) return { delta: 1, why: `Only ${Math.round(coverDays)} days of stock` };
  if (market && list < market * 0.98) return { delta: 0.5, why: "Below market: room to raise" };
  return { delta: 0, why: "Hold" };
}

/* ------------------------------------------------------------------ */
/* Dealer performance                                                  */
/* ------------------------------------------------------------------ */
export function dealerMonth(db: Pick<DbState, "orders" | "agreements2" | "salesReturns">, customerId: string, month: string) {
  const os = db.orders.filter((o) => o.customerId === customerId && o.date.startsWith(month) && o.status !== "cancelled" && o.status !== "pending_approval");
  const riceKg = os.flatMap((o) => o.lines).filter((l) => l.item.startsWith("rice:")).reduce((a, l) => a + l.kg, 0);
  const value = os.reduce((a, o) => a + o.total, 0);
  const collected = os.reduce((a, o) => a + o.paid, 0);
  const ag = db.agreements2.find((a) => a.customerId === customerId && a.status === "active");
  const target = ag?.monthlyTargetKg ?? 0;
  const achieve = target ? (riceKg / target) * 100 : 0;
  const slab = ag ? [...ag.slabs].sort((a, b) => b.pct - a.pct).find((s) => achieve >= s.pct) : undefined;
  const incentive = slab ? Math.round(riceKg * slab.bonusPerKg) : 0;
  const commission = ag ? Math.round((collected * ag.commissionPct) / 100) : 0;
  const returnsKg = db.salesReturns.filter((r) => r.customerId === customerId && r.date.startsWith(month)).reduce((a, r) => a + r.kg, 0);
  return { orders: os.length, riceKg, value, collected, target, achieve, slab, incentive, commission, returnsKg };
}

export function dealerScore(m: ReturnType<typeof dealerMonth>, dso: number): number {
  const ach = Math.min(120, m.achieve);
  const pay = Math.max(0, 100 - Math.max(0, dso - 15) * 2);
  const ret = m.riceKg ? Math.max(0, 100 - (m.returnsKg / m.riceKg) * 100 * 20) : 100;
  return Math.round(ach * 0.5 + pay * 0.35 + ret * 0.15);
}

/** Days sales outstanding: receivable ÷ average daily credit sales (60 days). */
export function dso(db: Pick<DbState, "orders">, c: Customer): number {
  const since = addDays(DEMO_TODAY, -60);
  const v = db.orders.filter((o) => o.customerId === c.id && o.date >= since && o.status === "invoiced").reduce((a, o) => a + o.total, 0) / 60;
  return v ? c.receivable / v : 0;
}

/* ------------------------------------------------------------------ */
/* Seed                                                                */
/* ------------------------------------------------------------------ */
export function buildCommerce(i: {
  customers: Customer[];
  orders: SalesOrder[];
  varieties: Variety[];
  payments: Payment[];
  stock: Record<string, number>;
  moves: StockMove[];
}): CommerceState {
  const r = rng(8121);
  const zones: Zone[] = [
    { id: "Z1", name: "Chattogram Metro", districts: ["Chattogram"], manager: "Rashed Chowdhury", priceAdjPerKg: 0 },
    { id: "Z2", name: "Chattogram South & Hills", districts: ["Cox's Bazar", "Bandarban", "Rangamati", "Khagrachari"], manager: "Jamal Uddin", priceAdjPerKg: 1 },
    { id: "Z3", name: "Feni–Noakhali", districts: ["Feni", "Noakhali", "Lakshmipur"], manager: "Shafiqul Islam", priceAdjPerKg: 0.5 },
    { id: "Z4", name: "Cumilla–Chandpur", districts: ["Cumilla", "Chandpur"], manager: "Liton Das", priceAdjPerKg: 0.5 },
    { id: "Z5", name: "Dhaka (new market)", districts: ["Dhaka", "Narayanganj", "Gazipur"], manager: "Liton Das", priceAdjPerKg: 1.5 },
  ];
  const salesReps: SalesRep[] = [
    { id: "SR1", name: "Rashed Chowdhury", phone: "01711-223344", zoneId: "Z1", commissionPct: 0.25 },
    { id: "SR2", name: "Jamal Uddin", phone: "01812-556677", zoneId: "Z2", commissionPct: 0.3 },
    { id: "SR3", name: "Shafiqul Islam", phone: "01913-889900", zoneId: "Z3", commissionPct: 0.3 },
    { id: "SR4", name: "Liton Das", phone: "01715-112233", zoneId: "Z4", commissionPct: 0.3 },
  ];
  // categories the client asked for
  const byName = (n: string) => i.customers.find((c) => c.name.startsWith(n));
  const noakhali = byName("Noakhali Food Distributors");
  if (noakhali) noakhali.type = "distributor";
  const coxs = byName("Cox's Bazar Super Shop");
  if (coxs) coxs.type = "corporate";
  const shwapno = byName("Shwapno Supply Partner");
  if (shwapno) shwapno.type = "corporate";
  const next = i.customers.length;
  i.customers.push(
    { id: `C${String(next + 1).padStart(3, "0")}`, name: "Dhaka Grain Distribution Ltd.", type: "distributor", district: "Dhaka", phone: "01730-445566", creditLimit: 4_000_000, receivable: 0 },
    { id: `C${String(next + 2).padStart(3, "0")}`, name: "Port City University Hostel Mess", type: "institutional", district: "Chattogram", phone: "01819-334455", creditLimit: 600_000, receivable: 0 },
    { id: `C${String(next + 3).padStart(3, "0")}`, name: "Agrabad General Hospital (kitchen)", type: "institutional", district: "Chattogram", phone: "01711-667788", creditLimit: 800_000, receivable: 0 },
  );
  const firstNames = ["Abdul Karim", "Mizanur Rahman", "Nasir Uddin", "Jasim Uddin", "Hafizur Rahman", "Selina Akter", "Faruk Ahmed"];
  for (const c of i.customers) {
    const z = zones.find((x) => x.districts.includes(c.district));
    c.zoneId = z?.id;
    c.salesRep = salesReps.find((s) => s.zoneId === z?.id)?.name ?? "Liton Das";
    c.paymentDays = c.type === "government" ? 45 : c.type === "retail" ? 0 : c.type === "byproduct" ? 7 : r.pick([15, 21, 30]);
    c.contactPerson = r.pick(firstNames);
    c.tradeLicence = c.type === "government" ? undefined : `TRAD/${c.district.slice(0, 3).toUpperCase()}/${r.int(10000, 99999)}`;
    c.registeredOn = addDays(DEMO_TODAY, -r.int(200, 2000));
  }
  // order attributes
  for (const o of i.orders) {
    const c = i.customers.find((x) => x.id === o.customerId);
    o.salesRep = c?.salesRep;
    o.saleType = c?.type === "government" ? "contract" : c?.type === "retail" ? (r.chance(0.6) ? "cash" : "credit") : o.lines.reduce((a, l) => a + l.kg, 0) >= 25_000 ? "bulk" : "credit";
    for (const l of o.lines) l.listRate ??= l.rate;
    if (isChannel(c) && r.chance(0.6)) o.dealerPoNo = `DPO-${c!.id.slice(1)}-${r.int(100, 999)}`;
  }

  // dealer agreements: target near their real monthly volume
  const since = addDays(DEMO_TODAY, -60);
  const agreements2: DealerAgreement[] = i.customers
    .filter((c) => isChannel(c))
    .map((c, k) => {
      const kg60 = i.orders.filter((o) => o.customerId === c.id && o.date >= since && o.status !== "cancelled").flatMap((o) => o.lines).filter((l) => l.item.startsWith("rice:")).reduce((a, l) => a + l.kg, 0);
      const monthly = Math.max(20_000, Math.round(((kg60 / 2) * r.between(0.95, 1.25)) / 5000) * 5000);
      return {
        id: `DA-${String(k + 1).padStart(3, "0")}`,
        customerId: c.id,
        from: "2026-07-01",
        to: "2027-06-30",
        territory: c.district,
        exclusive: c.type === "distributor",
        monthlyTargetKg: monthly,
        commissionPct: c.type === "distributor" ? 0.75 : 0.5,
        slabs: [
          { pct: 90, bonusPerKg: 0.15 },
          { pct: 100, bonusPerKg: 0.3 },
          { pct: 115, bonusPerKg: 0.5 },
        ],
        deposit: c.type === "distributor" ? 500_000 : 200_000,
        status: "active" as const,
      };
    });

  // aromatic rice is scarce: allocated per dealer per month
  const allocations: Allocation[] = [];
  let al = 0;
  for (const m of ["2026-11", "2026-12"])
    for (const c of i.customers.filter((x) => isChannel(x)).slice(0, 8))
      for (const item of ["rice:kataribhog:atap", "rice:chinigura:atap"]) allocations.push({ id: `AL-${++al}`, month: m, customerId: c.id, item, kg: r.int(2, 8) * 500 });

  const rate = (item: string) => itemRate(item, i.varieties, priceFactor(DEMO_TODAY));
  const custs = i.customers.filter((c) => c.type !== "government" && c.type !== "byproduct");
  const inquiries: SalesInquiry[] = [
    { id: "INQ-301", date: addDays(DEMO_TODAY, -9), prospect: "Halishahar Model School (tiffin)", phone: "01818-224466", item: "rice:miniket:parboiled", kg: 3000, needBy: addDays(DEMO_TODAY, 5), channel: "phone", status: "quoted", note: "Monthly supply, 25 kg bags", quotationId: "QTN-201" },
    { id: "INQ-302", date: addDays(DEMO_TODAY, -6), customerId: i.customers.at(-3)!.id, phone: "01730-445566", item: "rice:nazirshail:parboiled", kg: 40_000, needBy: addDays(DEMO_TODAY, 10), channel: "visit", status: "quoted", note: "Opening order for Dhaka market", quotationId: "QTN-202" },
    { id: "INQ-303", date: addDays(DEMO_TODAY, -4), customerId: i.customers.at(-1)!.id, phone: "01711-667788", item: "rice:brri28:parboiled", kg: 6000, needBy: addDays(DEMO_TODAY, 3), channel: "whatsapp", status: "quoted", note: "Hospital kitchen, weekly", quotationId: "QTN-203" },
    { id: "INQ-304", date: addDays(DEMO_TODAY, -2), prospect: "Rangamati Hill Super Store", phone: "01556-778899", item: "rice:chinigura:atap", kg: 800, needBy: addDays(DEMO_TODAY, 7), channel: "phone", status: "open", note: "1 kg and 2 kg pouches" },
    { id: "INQ-305", date: addDays(DEMO_TODAY, -1), customerId: custs[3].id, phone: custs[3].phone, item: "rice:miniket:parboiled", kg: 25_000, needBy: addDays(DEMO_TODAY, 4), channel: "phone", status: "open", note: "Wants ৳1 off list for 25 t" },
    { id: "INQ-306", date: addDays(DEMO_TODAY, -15), prospect: "Feni Hotel & Restaurant Owners' Assoc.", phone: "01611-223344", item: "rice:brri29:parboiled", kg: 15_000, needBy: addDays(DEMO_TODAY, -5), channel: "tender", status: "lost", note: "Lost on price to a Bogura mill" },
  ];
  const q = (id: string, d: number, cid: string, item: string, kg: number, bag: OrderLine["bagSize"], adj: number, status: Quotation["status"], inq?: string, orderId?: string): Quotation => {
    const lr = rate(item) + (PACK_PREMIUM[bag] ?? 0);
    const lines: OrderLine[] = [{ item, kg, rate: lr + adj, listRate: lr, bagSize: bag }];
    return { id, date: addDays(DEMO_TODAY, d), validTo: addDays(DEMO_TODAY, d + 7), customerId: cid, lines, total: Math.round(kg * (lr + adj)), status, inquiryId: inq, orderId, terms: "Ex-mill Kalurghat. Prices valid 7 days. Credit as per agreement; jute bags returnable." };
  };
  const quotations: Quotation[] = [
    q("QTN-201", -8, custs[5].id, "rice:miniket:parboiled", 3000, 25, 0, "sent", "INQ-301"),
    q("QTN-202", -5, i.customers.at(-3)!.id, "rice:nazirshail:parboiled", 40_000, 50, -1, "sent", "INQ-302"),
    q("QTN-203", -3, i.customers.at(-1)!.id, "rice:brri28:parboiled", 6000, 25, 0, "sent", "INQ-303"),
    q("QTN-198", -20, custs[1].id, "rice:brri29:parboiled", 20_000, 50, -0.5, "accepted", undefined, i.orders.filter((o) => o.customerId === custs[1].id).at(-1)?.id),
    q("QTN-199", -18, custs[7].id, "rice:paijam:parboiled", 8000, 50, 0, "expired"),
    q("QTN-200", -14, custs[9].id, "rice:kataribhog:atap", 1500, 5, -2, "lost"),
  ];
  const contracts: SalesContract[] = [
    { id: "SCN-11", date: addDays(DEMO_TODAY, -40), customerId: i.customers.at(-2)!.id, item: "rice:brri28:parboiled", kg: 18_000, rate: rate("rice:brri28:parboiled") + 0.5, bagSize: 25, from: addDays(DEMO_TODAY, -30), to: addDays(DEMO_TODAY, 60), status: "active", note: "Monthly 6 t for the hostel mess, fixed price for 3 months" },
    { id: "SCN-12", date: addDays(DEMO_TODAY, -25), customerId: custs[0].id, item: "rice:miniket:parboiled", kg: 120_000, rate: rate("rice:miniket:parboiled") - 0.5, bagSize: 50, from: addDays(DEMO_TODAY, -20), to: addDays(DEMO_TODAY, 40), status: "active", note: "Forward contract, Aman season" },
    { id: "SCN-09", date: addDays(DEMO_TODAY, -80), customerId: custs[2].id, item: "rice:brri29:parboiled", kg: 60_000, rate: rate("rice:brri29:parboiled"), bagSize: 50, from: addDays(DEMO_TODAY, -75), to: addDays(DEMO_TODAY, -15), status: "completed", note: "Boro carry-over" },
  ];
  // link recent orders of contract customers
  for (const ct of contracts)
    for (const o of i.orders.filter((x) => x.customerId === ct.customerId && x.date >= ct.from && x.date <= ct.to && x.lines.some((l) => l.item === ct.item)).slice(0, 4)) {
      o.contractId = ct.id;
      o.saleType = "contract";
    }

  // returns on recent invoices (stock already back in the godown)
  const inv = i.orders.filter((o) => o.status === "invoiced" && o.date >= addDays(DEMO_TODAY, -25) && o.lines[0].item.startsWith("rice:"));
  const salesReturns: SalesReturn[] = [inv[2], inv[9], inv[17], inv[25]].filter(Boolean).map((o, k) => {
    const l = o.lines[0];
    const kgv = Math.round((l.kg * r.between(0.01, 0.04)) / l.bagSize) * l.bagSize || l.bagSize * 4;
    const condition = k === 1 ? "damaged" : "resaleable";
    const godown = condition === "resaleable" ? "G3" : "G5";
    const item = condition === "resaleable" ? l.item : "broken";
    i.stock[`${godown}|${item}`] = (i.stock[`${godown}|${item}`] ?? 0) + kgv;
    const id = `SRN-${String(k + 1).padStart(3, "0")}`;
    i.moves.push({ id: `MV-${id}`, date: addDays(o.date, 3), item, godownId: godown, kg: kgv, ref: id, note: `Sales return from ${o.id}` });
    return { id, date: addDays(o.date, 3), orderId: o.id, customerId: o.customerId, item: l.item, kg: kgv, rate: l.rate, amount: Math.round(kgv * l.rate), reason: ["Bags torn in transit", "Rain-damaged at dealer's godown", "Wrong variety loaded", "Customer over-ordered"][k], condition, kind: k === 2 ? "exchange" : "return" } as SalesReturn;
  });

  // distributor secondary sales (weekly reports)
  const distReports: DistReport[] = [];
  let dr = 0;
  for (const c of i.customers.filter((x) => x.type === "distributor")) {
    const items = [...new Set(i.orders.filter((o) => o.customerId === c.id).flatMap((o) => o.lines.map((l) => l.item)))].filter((x) => x.startsWith("rice:")).slice(0, 3);
    for (const item of items) {
      let stock = r.int(8, 20) * 1000;
      for (let w = 7; w >= 0; w--) {
        const ws = addDays(DEMO_TODAY, -w * 7 - 6);
        const received = i.orders.filter((o) => o.customerId === c.id && o.date >= ws && o.date < addDays(ws, 7) && o.status !== "cancelled").flatMap((o) => o.lines).filter((l) => l.item === item).reduce((a, l) => a + l.kg, 0);
        const sold = Math.min(stock + received, Math.round((stock + received) * r.between(0.45, 0.75)));
        distReports.push({ id: `DR-${++dr}`, weekStart: ws, customerId: c.id, item, openingKg: stock, receivedKg: received, soldKg: sold, closingKg: stock + received - sold, retailers: r.int(35, 90) });
        stock = stock + received - sold;
      }
    }
  }

  // last month's dealer settlements (commission + incentive credited)
  const settlements: DealerSettlement[] = [];
  const prev = "2026-10";
  for (const a of agreements2) {
    const os = i.orders.filter((o) => o.customerId === a.customerId && o.date.startsWith(prev) && o.status !== "cancelled");
    const kgv = os.flatMap((o) => o.lines).filter((l) => l.item.startsWith("rice:")).reduce((x, l) => x + l.kg, 0);
    if (!kgv) continue;
    const ach = (kgv / a.monthlyTargetKg) * 100;
    const slab = [...a.slabs].sort((x, y) => y.pct - x.pct).find((s) => ach >= s.pct);
    const commission = Math.round((os.reduce((x, o) => x + o.paid, 0) * a.commissionPct) / 100);
    const incentive = slab ? Math.round(kgv * slab.bonusPerKg) : 0;
    settlements.push({ id: `DST-${settlements.length + 1}`, date: "2026-11-05", customerId: a.customerId, period: prev, commission, incentive, returnsCredit: 0, total: commission + incentive });
  }

  const customerPrices = [
    { customerId: custs[0].id, item: "rice:miniket:parboiled", rate: rate("rice:miniket:parboiled") - 0.5, validTo: addDays(DEMO_TODAY, 40) },
    { customerId: custs[2].id, item: "rice:brri28:parboiled", rate: rate("rice:brri28:parboiled") - 0.5, validTo: addDays(DEMO_TODAY, 20) },
  ];

  const riceMarket: CommerceState["riceMarket"] = [];
  const items = i.varieties.flatMap((v) => [`rice:${v.id}:parboiled`, `rice:${v.id}:atap`]);
  for (let d = addDays(DEMO_TODAY, -29); d <= DEMO_TODAY; d = addDays(d, 1))
    for (const m of RICE_MARKETS)
      for (const it of items) riceMarket.push({ date: d, market: m, item: it, rate: Math.round(itemRate(it, i.varieties, priceFactor(d)) * (1 + (m.startsWith("Babu") ? 0.025 : -0.005) + r.between(-0.015, 0.02)) * 2) / 2 });

  return { zones, salesReps, inquiries, quotations, contracts, salesReturns, agreements2, allocations, distReports, settlements, customerPrices, riceMarket };
}

