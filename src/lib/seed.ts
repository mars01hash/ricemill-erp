import { DEMO_TODAY, DETAIL_START, KG_PER_MAUND } from "./config";
import {
  BYPRODUCT_RATES,
  PROC,
  STD_SHARES,
  itemRate,
  paddyAmount,
  paddyDeduction,
  priceFactor,
  riceKey,
} from "./domain";
import type {
  Approval,
  AuditLog,
  BagStock,
  Balances,
  Batch,
  Broker,
  Cheque,
  ContractJob,
  Customer,
  DailyStat,
  Employee,
  Expense,
  GateVisit,
  Contra,
  Journal,
  Budget,
  TaxRecord,
  Role,
  BpPrice,
  BpTest,
  FgLot,
  LabelTemplate,
  PackRun,
  Repack,
  WasteLog,
  LabEquipment,
  LabSample,
  Godown,
  GovContract,
  Licence,
  Loan,
  Lot,
  Machine,
  MaintenanceLog,
  PaddyReceipt,
  Payment,
  PayMethod,
  QcTest,
  SalesOrder,
  SmsLog,
  SparePart,
  StockCount,
  StockMove,
  Supplier,
  Trip,
  Truck,
  TruckTare,
  Variety,
} from "./types";
import { buildByproducts } from "./byproduct";
import { buildCommerce, type CommerceState } from "./commerce";
import { buildFg } from "./fg";
import { buildFinanceSeed } from "./finance";
import { buildGateVisits } from "./gate";
import { buildParboil } from "./parboil";
import { buildLab } from "./qc";
import { buildWarehouse, type WarehouseState } from "./warehouse";
import { buildProcurement, type ProcState } from "./procurement";
import { buildSetup, type SetupState } from "./setup";
import { addDays, rng } from "./util";

export interface DbState extends ProcState, WarehouseState, CommerceState {
  gateVisits: GateVisit[];
  samples: LabSample[];
  labEquipment: LabEquipment[];
  fgLots: FgLot[];
  packRuns: PackRun[];
  labels: LabelTemplate[];
  repacks: Repack[];
  bpTests: BpTest[];
  bpPrices: BpPrice[];
  wasteLogs: WasteLog[];
  varieties: Variety[];
  suppliers: Supplier[];
  customers: Customer[];
  brokers: Broker[];
  godowns: Godown[];
  receipts: PaddyReceipt[];
  lots: Lot[];
  batches: Batch[];
  stock: Record<string, number>; // `${godownId}|${item}` -> kg
  moves: StockMove[];
  orders: SalesOrder[];
  payments: Payment[];
  expenses: Expense[];
  cheques: Cheque[];
  approvals: Approval[];
  sms: SmsLog[];
  audit: AuditLog[];
  history: DailyStat[]; // aggregated days before the detail window
  qc: QcTest[];
  employees: Employee[];
  machines: Machine[];
  maintenance: MaintenanceLog[];
  spares: SparePart[];
  trucks: Truck[];
  trips: Trip[];
  contractJobs: ContractJob[];
  licences: Licence[];
  govContracts: GovContract[];
  bags: BagStock[];
  loan: Loan;
  balances: Balances;
  stockCounts: StockCount[];
  truckTares: TruckTare[];
  capital: number;
  fixedAssets: number;
  counters: Record<string, number>;
  setup: SetupState;
  contras: Contra[];
  journals: Journal[]; // vouchers posted by users (system journals are derived)
  budgets: Budget[];
  taxRecords: TaxRecord[];
  bankRecon: { matched: string[]; reconciledThrough?: string; fetchedAt?: string };
  closings: { period: string; by: Role; at: string; profit: number }[];
  bankExtra: Record<string, number>; // balances of accounts beyond cash/bank/bKash/Nagad (Sonali SND, petty cash)
}

export const HISTORY_START = "2026-06-01";
export { DETAIL_DAYS, DETAIL_START } from "./config";

const VARIETIES: Variety[] = [
  { id: "miniket", name: "Miniket", nameBn: "মিনিকেট", paddyRate: 1500, riceRate: 58, yieldRice: 0.64 },
  { id: "nazirshail", name: "Nazirshail", nameBn: "নাজিরশাইল", paddyRate: 1650, riceRate: 66, yieldRice: 0.62 },
  { id: "brri28", name: "BRRI-28", nameBn: "ব্রি-২৮", paddyRate: 1320, riceRate: 50, yieldRice: 0.65 },
  { id: "brri29", name: "BRRI-29", nameBn: "ব্রি-২৯", paddyRate: 1260, riceRate: 47.5, yieldRice: 0.66 },
  { id: "paijam", name: "Paijam", nameBn: "পাইজাম", paddyRate: 1380, riceRate: 53, yieldRice: 0.64 },
  { id: "brri49", name: "BRRI-49", nameBn: "ব্রি-৪৯", paddyRate: 1290, riceRate: 49, yieldRice: 0.65 },
  { id: "swarna", name: "Swarna", nameBn: "স্বর্ণা", paddyRate: 1220, riceRate: 46, yieldRice: 0.66 },
  { id: "brri75", name: "BRRI-75", nameBn: "ব্রি-৭৫", paddyRate: 1350, riceRate: 51.5, yieldRice: 0.645 },
  { id: "br11", name: "BR-11", nameBn: "বিআর-১১", paddyRate: 1240, riceRate: 47, yieldRice: 0.66 },
  { id: "kataribhog", name: "Kataribhog", nameBn: "কাটারিভোগ", paddyRate: 2300, riceRate: 94, yieldRice: 0.61, aromatic: true },
  { id: "chinigura", name: "Chinigura", nameBn: "চিনিগুঁড়া", paddyRate: 2700, riceRate: 112, yieldRice: 0.6, aromatic: true },
];
// weights for how often each variety is traded
const V_WEIGHTS = [22, 10, 14, 14, 8, 7, 7, 6, 5, 4, 3];

const GODOWNS: Godown[] = [
  { id: "G1", name: "Paddy Godown 1", kind: "paddy", capacityKg: 1_500_000 },
  { id: "G2", name: "Paddy Godown 2 (Chatal side)", kind: "paddy", capacityKg: 1_000_000 },
  { id: "G3", name: "Finished Rice Godown", kind: "rice", capacityKg: 2_400_000 },
  { id: "G4", name: "Depot - Pahartali", kind: "rice", capacityKg: 400_000 },
  { id: "G5", name: "By-product Yard", kind: "byproduct", capacityKg: 600_000 },
  { id: "G6", name: "Bag & Packaging Store", kind: "bags", capacityKg: 0 },
];

const FIRST = ["Abdul", "Mohammad", "Rafiqul", "Shahidul", "Nurul", "Abul", "Jahangir", "Kamal", "Mizanur", "Habibur", "Anwar", "Delwar", "Golam", "Sirajul", "Monir", "Faruk", "Alamgir", "Sohel", "Babul", "Harun", "Ruhul", "Zahid", "Nazrul", "Mostafa", "Selim", "Rashed", "Liton", "Shafiq", "Jamal", "Aminul"];
const LAST = ["Islam", "Hossain", "Rahman", "Mia", "Uddin", "Ahmed", "Haque", "Alam", "Sarkar", "Mondol", "Sheikh", "Khan", "Talukder", "Pramanik", "Bhuiyan", "Chowdhury", "Molla", "Akand"];
const SUP_DISTRICTS = ["Dinajpur", "Naogaon", "Kushtia", "Bogura", "Rangpur", "Joypurhat", "Sherpur", "Mymensingh", "Thakurgaon", "Chapai Nawabganj", "Netrokona", "Feni"];
const CUS_DISTRICTS = ["Chattogram", "Cox's Bazar", "Feni", "Noakhali", "Cumilla", "Rangamati", "Khagrachari", "Lakshmipur", "Chandpur", "Bandarban"];

function phone(r: ReturnType<typeof rng>) {
  return `01${r.pick(["7", "8", "9", "3", "5", "6"])}${r.int(10000000, 99999999)}`;
}

/** Interest accrued on the CC account between two dates (inclusive), on end-of-day balances. */
export function interestAccrued(loan: Pick<Loan, "rate" | "outstanding" | "balanceLog">, from: string, to: string): number {
  const log = loan.balanceLog ?? [];
  let total = 0;
  let i = 0;
  let bal = log[0]?.balance ?? loan.outstanding;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    while (i < log.length && log[i].date <= d) bal = log[i++].balance;
    total += (bal * loan.rate) / 100 / 365;
  }
  return Math.round(total);
}

export function buildSeed(): DbState {
  const r = rng(20261129);
  let seq = 0;
  const id = (p: string, pad = 5) => `${p}-${String(++seq).padStart(pad, "0")}`;
  const counters: Record<string, number> = { WB: 24000, BT: 1800, SO: 9100, CH: 7300, INV: 7300, PAY: 15000, QC: 4000 };
  const next = (k: string) => ++counters[k];

  const pickVariety = () => {
    const total = V_WEIGHTS.reduce((a, b) => a + b, 0);
    let x = r.next() * total;
    for (let i = 0; i < VARIETIES.length; i++) {
      x -= V_WEIGHTS[i];
      if (x <= 0) return VARIETIES[i];
    }
    return VARIETIES[0];
  };

  // ---------- masters ----------
  const suppliers: Supplier[] = Array.from({ length: 40 }, (_, i) => {
    const type = i < 14 ? "bepari" : i < 22 ? "faria" : "farmer";
    const name =
      type === "bepari"
        ? `${r.pick(FIRST)} ${r.pick(LAST)} (${r.pick(["Bhai Bhai", "Maa", "Bismillah", "Rahmania", "Madina", "Al-Amin", "Shapla", "Sonali"])} Traders)`
        : `${r.pick(FIRST)} ${r.pick(LAST)}`;
    return {
      id: `S${String(i + 1).padStart(3, "0")}`,
      name,
      type,
      district: r.pick(SUP_DISTRICTS),
      phone: phone(r),
      advance: type === "bepari" ? Math.round(r.between(1, 9)) * 50_000 : type === "faria" ? (r.chance(0.5) ? 50_000 : 0) : 0,
      payable: 0,
    };
  });

  const CUSTOMER_NAMES: [string, Customer["type"]][] = [
    ["Rahmania Rice Agency", "dealer"],
    ["Hazi Abul Kashem & Sons", "aratdar"],
    ["Madina Chaal Bhandar", "dealer"],
    ["Sonar Bangla Traders", "dealer"],
    ["Chaktai Rice Aratdar Samity - M. Hossain", "aratdar"],
    ["Bismillah Store, Agrabad", "retail"],
    ["Al-Barakah Distributors", "dealer"],
    ["New Market Rice Corner", "retail"],
    ["Pahartali Wholesale (Jamal)", "aratdar"],
    ["Cox's Bazar Super Shop Ltd.", "retail"],
    ["Feni Chaal Ghor", "dealer"],
    ["Noakhali Food Distributors", "dealer"],
    ["Cumilla Rice Point", "dealer"],
    ["Rangamati Hill Traders", "dealer"],
    ["Khatunganj Commodities", "aratdar"],
    ["Shwapno Supply Partner (demo)", "retail"],
    ["Halishahar Mudi Dokan Samity", "retail"],
    ["Chandpur Grain House", "dealer"],
    ["Lakshmipur Rice Agency", "dealer"],
    ["Directorate of Food - CSD Halishahar", "government"],
    ["Directorate of Food - LSD Patiya", "government"],
    ["Golden Harvest Bran Oil Mill", "byproduct"],
    ["Seacom Brick Fields (Husk)", "byproduct"],
    ["Nourish Poultry Feeds", "byproduct"],
    ["Karim Fish Feed (Broken rice)", "byproduct"],
  ];
  const customers: Customer[] = CUSTOMER_NAMES.map(([name, type], i) => ({
    id: `C${String(i + 1).padStart(3, "0")}`,
    name,
    type,
    district: type === "government" ? "Chattogram" : r.pick(CUS_DISTRICTS),
    phone: phone(r),
    creditLimit:
      type === "government" ? 50_000_000 : type === "aratdar" ? r.int(25, 40) * 100_000 : type === "dealer" ? r.int(10, 30) * 100_000 : type === "retail" ? r.int(3, 10) * 100_000 : 500_000,
    receivable: 0,
  }));

  const brokers: Broker[] = [
    { id: "B01", name: "Kalam Dalal", phone: phone(r), ratePerMaund: 5 },
    { id: "B02", name: "Mofiz Mia (Naogaon)", phone: phone(r), ratePerMaund: 6 },
    { id: "B03", name: "Hanif Broker", phone: phone(r), ratePerMaund: 5 },
    { id: "B04", name: "Rustom Ali (Dinajpur)", phone: phone(r), ratePerMaund: 7 },
    { id: "B05", name: "Sattar Commission Agent", phone: phone(r), ratePerMaund: 4 },
  ];

  // truck tare registry
  const truckTares: TruckTare[] = Array.from({ length: 60 }, () => ({
    truckNo: `${r.pick(["Dhaka Metro", "Chatta Metro", "Bogura", "Dinajpur", "Naogaon", "Rangpur"])}-${r.pick(["Ta", "Da", "Ma", "Sha"])} ${r.int(11, 24)}-${r.int(1000, 9999)}`,
    tareKg: r.int(55, 80) * 100,
  }));

  // ---------- state accumulators ----------
  const stock: Record<string, number> = {};
  const moves: StockMove[] = [];
  const addStock = (date: string, godownId: string, item: string, kgv: number, ref: string, note: string, log = true) => {
    const k = `${godownId}|${item}`;
    stock[k] = (stock[k] ?? 0) + kgv;
    if (log) moves.push({ id: id("MV", 6), date, item, godownId, kg: Math.round(kgv), ref, note });
  };

  const balances: Balances = { cash: 1_850_000, bank: 6_500_000, bkash: 420_000, nagad: 160_000 };
  const loan: Loan = {
    bank: "Islami Bank Bangladesh PLC, Khatunganj Br.",
    account: "CC-HYPO-0021-4417",
    ccLimit: 250_000_000,
    marginPct: 25,
    rate: 11.5,
    outstanding: 118_000_000,
    monthInterest: 0,
  };

  const loanLog: { date: string; balance: number }[] = [];
  const receipts: PaddyReceipt[] = [];
  const lots: Lot[] = [];
  const batches: Batch[] = [];
  const orders: SalesOrder[] = [];
  const payments: Payment[] = [];
  const expenses: Expense[] = [];
  const cheques: Cheque[] = [];
  const qc: QcTest[] = [];
  const sms: SmsLog[] = [];

  // cash ↔ bank and wallet ↔ bank sweeps, so the ledger can post them as contra vouchers
  const contras: Contra[] = [];
  let curDay = DETAIL_START;
  const sweep = (from: Contra["from"], to: Contra["to"], amount: number, note: string) => contras.push({ date: curDay, from, to, amount, note });
  const payOut = (amt: number, method: PayMethod) => {
    if (method === "cash") balances.cash -= amt;
    else if (method === "bkash") balances.bkash -= amt;
    else if (method === "nagad") balances.nagad -= amt;
    else balances.bank -= amt;
    if (balances.bank < 1_500_000) {
      // draw on CC
      const draw = 5_000_000;
      loan.outstanding += draw;
      balances.bank += draw;
    }
    if (balances.cash < 300_000) {
      balances.cash += 1_000_000;
      balances.bank -= 1_000_000;
      sweep("bank", "cash", 1_000_000, "Cash withdrawn from bank");
    }
    if (balances.bkash < 100_000) {
      balances.bkash += 400_000;
      balances.bank -= 400_000;
      sweep("bank", "bkash", 400_000, "bKash wallet top-up");
    }
    if (balances.nagad < 100_000) {
      balances.nagad += 300_000;
      balances.bank -= 300_000;
      sweep("bank", "nagad", 300_000, "Nagad wallet top-up");
    }
  };
  const payIn = (amt: number, method: PayMethod) => {
    if (method === "cash") balances.cash += amt;
    else if (method === "bkash") balances.bkash += amt;
    else if (method === "nagad") balances.nagad += amt;
    else balances.bank += amt;
    if (balances.bank > 12_000_000) {
      const repay = 8_000_000;
      loan.outstanding = Math.max(0, loan.outstanding - repay);
      balances.bank -= repay;
    }
    if (balances.cash > 3_500_000) {
      balances.cash -= 2_000_000;
      balances.bank += 2_000_000;
      sweep("cash", "bank", 2_000_000, "Cash deposited to bank");
    }
    if (balances.bkash > 1_200_000) {
      balances.bkash -= 800_000;
      balances.bank += 800_000;
      sweep("bkash", "bank", 800_000, "bKash wallet sweep to bank");
    }
  };

  // ---------- opening stock at detail start ----------
  const D0 = DETAIL_START;
  for (const v of VARIETIES) {
    const f = priceFactor(D0);
    const w = V_WEIGHTS[VARIETIES.indexOf(v)];
    const paddyKg = w * 18_000;
    const lotId = id("LOT");
    lots.push({ id: lotId, receiptId: "OPENING", date: addDays(D0, -10), varietyId: v.id, godownId: r.chance(0.6) ? "G1" : "G2", kgIn: paddyKg, kgLeft: paddyKg, costPerKg: (v.paddyRate * f) / KG_PER_MAUND });
    addStock(D0, lots.at(-1)!.godownId, `paddy:${v.id}`, paddyKg, "OPENING", "Opening balance", false);
    addStock(D0, "G3", riceKey(v.id, "parboiled"), w * 6000, "OPENING", "Opening balance", false);
    if (w >= 7) addStock(D0, "G3", riceKey(v.id, "atap"), w * 1500, "OPENING", "Opening balance", false);
    if (w >= 10) addStock(D0, "G4", riceKey(v.id, "parboiled"), w * 1200, "OPENING", "Opening balance", false);
  }
  addStock(D0, "G5", "broken", 32_000, "OPENING", "Opening", false);
  addStock(D0, "G5", "bran", 41_000, "OPENING", "Opening", false);
  addStock(D0, "G5", "husk", 85_000, "OPENING", "Opening", false);

  // opening receivables (older than window) & payables
  for (const c of customers) {
    if (c.type === "byproduct") c.receivable = r.int(0, 3) * 50_000;
    else if (c.type === "government") c.receivable = 0;
    else c.receivable = Math.round(c.creditLimit * r.between(0.1, 0.45));
  }
  // one chronic late payer
  customers[3].receivable = Math.round(customers[3].creditLimit * 0.7);
  for (const s of suppliers) s.payable = s.type === "farmer" ? 0 : r.int(0, 8) * 25_000;

  // ---------- historical aggregates (before detail window) ----------
  const history: DailyStat[] = [];
  for (let d = HISTORY_START; d < D0; d = addDays(d, 1)) {
    const f = priceFactor(d);
    const m = Number(d.slice(5, 7));
    const intakeBase = m === 6 ? 118 : m === 7 ? 105 : m === 8 ? 95 : m === 9 ? 82 : 88; // tonnes
    const isFri = new Date(d + "T00:00:00Z").getUTCDay() === 5;
    const paddyIn = isFri ? 0 : r.between(0.8, 1.15) * intakeBase * 1000;
    const milled = isFri ? 0 : r.between(0.9, 1.08) * 100_000;
    const y = r.between(62.8, 64.6);
    const riceOut = (milled * y) / 100;
    const salesKg = isFri ? riceOut * 0.2 : riceOut * r.between(0.85, 1.12);
    const avgRice = 56.5 * f;
    const salesValue = salesKg * avgRice;
    history.push({
      date: d,
      paddyInKg: Math.round(paddyIn),
      paddyCost: Math.round((paddyIn / KG_PER_MAUND) * 1420 * f),
      paddyMilledKg: Math.round(milled),
      riceOutKg: Math.round(riceOut),
      salesKg: Math.round(salesKg),
      salesValue: Math.round(salesValue),
      byproductSales: Math.round(milled * (0.05 * 38 + 0.08 * 28 + 0.15 * 6) * r.between(0.7, 1.1)),
      collections: Math.round(salesValue * r.between(0.8, 1.15)),
      processingCost: Math.round(milled * (PROC.kwhPerKg * PROC.tariff + PROC.dieselPerKg * PROC.dieselRate + PROC.labourPerMaund / 40 + 0.6)),
      yieldPct: Number(y.toFixed(2)),
    });
  }

  // ---------- detail window simulation ----------
  const lowYieldDays = new Set([addDays(DEMO_TODAY, -41), addDays(DEMO_TODAY, -17), addDays(DEMO_TODAY, -6), addDays(DEMO_TODAY, -2)]);
  const tareFraudDays = new Set([addDays(DEMO_TODAY, -33), addDays(DEMO_TODAY, -12), addDays(DEMO_TODAY, -4)]);
  const supervisors = ["Md. Rafiq (A)", "Shahin Alam (B)"];

  for (let d = D0; d <= DEMO_TODAY; d = addDays(d, 1)) {
    curDay = d;
    const f = priceFactor(d);
    const isFri = new Date(d + "T00:00:00Z").getUTCDay() === 5;
    const isToday = d === DEMO_TODAY;
    const daysAgo = Math.round((Date.parse(DEMO_TODAY) - Date.parse(d)) / 864e5);
    const m = Number(d.slice(5, 7));

    // ---- dadon advances to beparis (Mondays) ----
    if (new Date(d + "T00:00:00Z").getUTCDay() === 1 && !isToday) {
      for (const sup of suppliers.filter((x) => x.type === "bepari" && x.advance < 100_000)) {
        if (!r.chance(0.35)) continue;
        const amt = r.int(2, 8) * 50_000;
        sup.advance += amt;
        payments.push({ id: `PAY-${next("PAY")}`, date: d, direction: "out", partyKind: "supplier", partyId: sup.id, amount: amt, method: "bank", ref: "DADON", note: "Advance (dadon) for paddy commitment" });
        payOut(amt, "bank");
      }
    }

    // ---- paddy receipts ----
    const nTrucks = isFri ? 0 : isToday ? 3 : m === 11 ? r.int(7, 11) : r.int(5, 9);
    for (let t = 0; t < nTrucks; t++) {
      const sup = r.chance(0.7) ? suppliers[r.int(0, 21)] : suppliers[r.int(22, 39)];
      const v = pickVariety();
      const truck = r.pick(truckTares);
      const netTrue = r.int(80, 160) * 100;
      let tare = truck.tareKg + r.int(-30, 30);
      if (tareFraudDays.has(d) && t === 0) tare = truck.tareKg - r.int(280, 420);
      const gross = tare + netTrue + (truck.tareKg - tare > 200 ? 0 : 0);
      const net = gross - tare;
      const moisture = Number((m === 11 ? r.between(13.2, 17.8) : r.between(12.4, 15.6)).toFixed(1));
      const dust = Number(r.between(0.4, 2.2).toFixed(1));
      const ded = paddyDeduction(net, moisture, dust);
      const accepted = net - ded.total;
      const rate = Math.round((v.paddyRate * f * r.between(0.97, 1.03)) / 5) * 5;
      const amount = paddyAmount(accepted, rate);
      const advanceDeducted = sup.advance > 0 ? Math.min(sup.advance, Math.round((amount * 0.2) / 1000) * 1000) : 0;
      sup.advance -= advanceDeducted;
      const godownId = r.chance(0.65) ? "G1" : "G2";
      const rid = `WB-${next("WB")}`;
      const status: PaddyReceipt["status"] = daysAgo >= 3 ? "paid" : daysAgo >= 1 ? (r.chance(0.5) ? "paid" : "accepted") : "accepted";
      const rec: PaddyReceipt = {
        id: rid,
        date: d,
        time: `${String(7 + t * 2 + r.int(0, 1)).padStart(2, "0")}:${String(r.int(0, 59)).padStart(2, "0")}`,
        supplierId: sup.id,
        varietyId: v.id,
        brokerId: r.chance(0.35) ? r.pick(brokers).id : undefined,
        truckNo: truck.truckNo,
        driver: `${r.pick(FIRST)} ${r.pick(LAST)}`,
        grossKg: gross,
        tareKg: tare,
        netKg: net,
        moisture,
        dust,
        deductionKg: ded.total,
        acceptedKg: accepted,
        ratePerMaund: rate,
        amount,
        advanceDeducted,
        godownId,
        status,
        shift: t < nTrucks / 2 ? "A" : "B",
      };
      receipts.push(rec);
      sup.payable += amount - advanceDeducted;
      const lotId = `LOT-${rid.slice(3)}`;
      lots.push({ id: lotId, receiptId: rid, date: d, varietyId: v.id, godownId, kgIn: accepted, kgLeft: accepted, costPerKg: amount / accepted });
      addStock(d, godownId, `paddy:${v.id}`, accepted, rid, `Paddy received from ${sup.name}`);
      if (daysAgo <= 14) {
        qc.push({ id: `QC-${next("QC")}`, date: d, refKind: "receipt", refId: rid, moisture, broken: Number(r.between(2, 6).toFixed(1)), chalky: Number(r.between(3, 12).toFixed(1)), grainLengthMm: Number(r.between(5.2, 7.1).toFixed(1)), foreign: dust, result: moisture > 17.5 ? "hold" : "pass", officer: "Nasrin Akter" });
      }
      if (status === "paid") {
        const method: PayMethod = sup.type === "farmer" ? r.pick(["cash", "bkash", "nagad"] as const) : r.pick(["bank", "bank", "cheque", "cash"] as const);
        const amt = amount - advanceDeducted;
        payments.push({ id: `PAY-${next("PAY")}`, date: addDays(d, Math.min(daysAgo, r.int(0, 2))), direction: "out", partyKind: "supplier", partyId: sup.id, amount: amt, method, ref: rid, note: "Paddy bill" });
        sup.payable -= amt;
        payOut(amt, method);
      }
      if (daysAgo <= 3) {
        sms.push({ id: id("SMS"), at: `${d} ${rec.time}`, to: sup.name, phone: sup.phone, text: `${rid}: ${(accepted / 40).toFixed(1)} md ${v.name} received. Moisture ${moisture}% deduction ${ded.total}kg. Bill ৳${amount.toLocaleString("en-IN")}. -Karnaphuli Auto Rice Mills` });
      }
    }

    // ---- production batches ----
    const nBatches = isFri ? 0 : 2;
    for (let b = 0; b < nBatches; b++) {
      // choose variety with most paddy stock
      const byVar = new Map<string, number>();
      for (const l of lots) if (l.kgLeft > 0) byVar.set(l.varietyId, (byVar.get(l.varietyId) ?? 0) + l.kgLeft);
      const sorted = [...byVar.entries()].sort((a, c) => c[1] - a[1]);
      const choice = sorted[r.int(0, Math.min(3, sorted.length - 1))];
      if (!choice) break;
      const v = VARIETIES.find((x) => x.id === choice[0])!;
      const process = r.chance(0.8) ? "parboiled" : "atap";
      const target = Math.min(choice[1], r.int(42, 56) * 1000);
      const used: { lotId: string; kg: number }[] = [];
      let need = target;
      let cost = 0;
      for (const l of lots.filter((x) => x.varietyId === v.id && x.kgLeft > 0).sort((a, c) => a.date.localeCompare(c.date))) {
        if (need <= 0) break;
        const take = Math.min(l.kgLeft, need);
        l.kgLeft -= take;
        need -= take;
        cost += take * l.costPerKg;
        used.push({ lotId: l.id, kg: take });
        addStock(d, l.godownId, `paddy:${v.id}`, -take, `BT-${counters.BT + 1}`, "Issued to production");
      }
      const paddyKg = target - need;
      const bid = `BT-${next("BT")}`;
      const shift = b === 0 ? "A" : "B";
      const batch: Batch = { id: bid, date: d, varietyId: v.id, process, lots: used, paddyKg, paddyCost: Math.round(cost), stage: "grading", status: "completed", shift, supervisor: supervisors[b] };
      if (isToday) {
        if (b === 0) {
          batch.status = "in_progress";
          batch.stage = "drying";
        } else {
          batch.status = "planned";
          batch.stage = "soaking";
        }
      } else {
        let yr = v.yieldRice + r.between(-0.008, 0.008) - (process === "atap" ? 0.01 : 0);
        if (lowYieldDays.has(d) && b === 1) yr -= r.between(0.035, 0.05);
        const rice = Math.round(paddyKg * yr);
        const broken = Math.round(paddyKg * (STD_SHARES.broken + r.between(-0.006, 0.008)));
        const bran = Math.round(paddyKg * (STD_SHARES.bran + r.between(-0.004, 0.004)));
        const husk = Math.round(paddyKg * (STD_SHARES.husk + r.between(-0.005, 0.005)));
        const loss = paddyKg - rice - broken - bran - husk;
        batch.out = { rice, broken, bran, husk, loss };
        batch.kwh = Math.round(paddyKg * PROC.kwhPerKg * r.between(0.92, 1.12));
        batch.huskFuelKg = process === "parboiled" ? Math.round(paddyKg * PROC.huskFuelShare) : 0;
        batch.dieselL = Math.round(paddyKg * PROC.dieselPerKg * r.between(0.3, 2));
        batch.labourCost = Math.round((paddyKg / 40) * PROC.labourPerMaund);
        batch.completedAt = d;
        if (lowYieldDays.has(d) && b === 1) batch.flagged = `Head rice ${(yr * 100).toFixed(1)}% vs standard ${(v.yieldRice * 100).toFixed(1)}%`;
        addStock(d, "G3", riceKey(v.id, process), rice, bid, "Production output");
        addStock(d, "G5", "broken", broken, bid, "Production output");
        addStock(d, "G5", "bran", bran, bid, "Production output");
        addStock(d, "G5", "husk", husk - (batch.huskFuelKg ?? 0), bid, "Production output (net of boiler fuel)");
        if (daysAgo <= 14) {
          qc.push({ id: `QC-${next("QC")}`, date: d, refKind: "batch", refId: bid, moisture: Number(r.between(12, 13.5).toFixed(1)), broken: Number(((broken / (rice + broken)) * 100).toFixed(1)), chalky: Number(r.between(2, 8).toFixed(1)), grainLengthMm: Number(r.between(5.4, 7.2).toFixed(1)), foreign: 0.1, result: batch.flagged ? "hold" : "pass", officer: "Nasrin Akter" });
        }
      }
      batches.push(batch);
    }

    // ---- sales ----
    const nOrders = isFri ? r.int(0, 1) : isToday ? 2 : r.int(4, 7);
    const riceCustomers = customers.filter((c) => c.type === "dealer" || c.type === "aratdar" || c.type === "retail");
    for (let o = 0; o < nOrders; o++) {
      const c = r.pick(riceCustomers);
      const nLines = r.int(1, 2);
      const lines: SalesOrder["lines"] = [];
      for (let li = 0; li < nLines; li++) {
        const avail = Object.entries(stock).filter(([k, val]) => k.startsWith("G3|rice:") && val > 6000);
        if (!avail.length) break;
        const [key, val] = r.pick(avail);
        const item = key.split("|")[1];
        if (lines.some((x) => x.item === item)) continue;
        const bagSize = c.type === "retail" ? r.pick([25, 10, 5] as const) : r.pick([50, 50, 25] as const);
        const kgv = Math.min(Math.floor(val * 0.5 / bagSize) * bagSize, (c.type === "retail" ? r.int(20, 80) : r.int(80, 300)) * bagSize);
        if (kgv <= 0) continue;
        const rate = Number((itemRate(item, VARIETIES, f) * r.between(0.98, 1.02) * (bagSize <= 10 ? 1.12 : 1)).toFixed(1));
        lines.push({ item, kg: kgv, rate, bagSize });
      }
      if (!lines.length) continue;
      const subtotal = Math.round(lines.reduce((a, l) => a + l.kg * l.rate, 0));
      const so = `SO-${next("SO")}`;
      const status: SalesOrder["status"] = isToday ? (o === 0 ? "confirmed" : "delivered") : "invoiced";
      const order: SalesOrder = { id: so, date: d, customerId: c.id, lines, subtotal, vat: 0, total: subtotal, status, paid: 0, createdBy: "sales" };
      if (status !== "confirmed") {
        order.challanNo = `CH-${next("CH")}`;
        for (const l of lines) addStock(d, "G3", l.item, -l.kg, so, `Delivered to ${c.name}`);
      }
      if (status === "invoiced") {
        order.invoiceNo = `INV-${next("INV")}`;
        c.receivable += subtotal;
      }
      orders.push(order);
    }

    // ---- by-product sales (daily) ----
    if (!isFri && !isToday) {
      const bp: [string, string][] = [["bran", "C022"], ["husk", "C023"], ["broken", r.chance(0.5) ? "C024" : "C025"]];
      for (const [item, cid] of bp) {
        const avail = stock[`G5|${item}`] ?? 0;
        const kgv = Math.floor(Math.min(avail * 0.6, item === "husk" ? 14_000 : 9_000) / 50) * 50;
        if (kgv < 500) continue;
        const rate = BYPRODUCT_RATES[item as keyof typeof BYPRODUCT_RATES];
        const c = customers.find((x) => x.id === cid)!;
        const so = `SO-${next("SO")}`;
        const subtotal = Math.round(kgv * rate);
        orders.push({ id: so, date: d, customerId: cid, lines: [{ item, kg: kgv, rate, bagSize: 50 }], subtotal, vat: 0, total: subtotal, status: "invoiced", challanNo: `CH-${next("CH")}`, invoiceNo: `INV-${next("INV")}`, paid: 0, createdBy: "sales" });
        addStock(d, "G5", item, -kgv, so, `Sold to ${c.name}`);
        c.receivable += subtotal;
      }
    }

    // ---- collections ----
    if (!isToday) {
      for (const c of customers) {
        if (c.receivable <= 0 || c.type === "government") continue;
        const p = c.type === "byproduct" ? 0.5 : c.id === "C004" ? 0.2 : 0.32;
        if (!r.chance(p)) continue;
        const amt = Math.round((c.receivable * r.between(0.25, 0.6)) / 1000) * 1000;
        if (amt < 10_000) continue;
        const method: PayMethod = r.pick(["bank", "bank", "cash", "bkash", "cheque"] as const);
        payments.push({ id: `PAY-${next("PAY")}`, date: d, direction: "in", partyKind: "customer", partyId: c.id, amount: amt, method, ref: "", note: "Collection" });
        c.receivable -= amt;
        payIn(amt, method);
      }
    }

    // ---- expenses ----
    if (d.slice(8) === "05") {
      expenses.push({ id: id("EXP"), date: d, head: "electricity", amount: Math.round(r.between(0.95, 1.1) * 2_600_000 * 11.5 / 10), method: "bank", note: "BPDB/PDB bill (previous month)" });
      expenses.push({ id: id("EXP"), date: d, head: "salary", amount: 1_480_000, method: "bank", note: "Staff salary" });
      expenses.push({ id: id("EXP"), date: d, head: "interest", amount: Math.round((loan.outstanding * loan.rate) / 1200), method: "bank", note: "CC interest debited" });
      for (const e of expenses.slice(-3)) payOut(e.amount, e.method);
    }
    if (!isFri && !isToday && d.slice(8) !== "05") {
      const wages = r.int(52, 68) * 1000;
      expenses.push({ id: id("EXP"), date: d, head: "wages", amount: wages, method: "cash", note: "Daily labour (hazira) and piece rate" });
      payOut(wages, "cash");
      if (r.chance(0.3)) {
        const dsl = r.int(18, 45) * 1000;
        expenses.push({ id: id("EXP"), date: d, head: "diesel", amount: dsl, method: "cash", note: "Generator diesel" });
        payOut(dsl, "cash");
      }
      if (r.chance(0.15)) {
        const mnt = r.int(8, 60) * 1000;
        expenses.push({ id: id("EXP"), date: d, head: "maintenance", amount: mnt, method: "cash", note: "Spare parts / repair" });
        payOut(mnt, "cash");
      }
    }
    loanLog.push({ date: d, balance: loan.outstanding });
  }

  // ---- credit limits: most customers sit inside their limit; one dealer is just over it ----
  for (const c of customers) {
    if (c.type === "government" || c.type === "byproduct") continue;
    if (c.receivable > c.creditLimit * 0.85) c.creditLimit = Math.ceil(c.receivable / 0.75 / 100_000) * 100_000;
  }
  {
    const dealers = customers.filter((c) => c.type === "dealer" && c.receivable > 0).sort((a, b) => b.receivable - a.receivable);
    if (dealers[0]) dealers[0].creditLimit = Math.floor(dealers[0].receivable / 1.06 / 100_000) * 100_000;
  }

  // ---- order paid allocation (FIFO) using customer receivable ----
  for (const c of customers) {
    const inv = orders.filter((o) => o.customerId === c.id && o.status === "invoiced").sort((a, b) => b.date.localeCompare(a.date));
    // unpaid amount = receivable; allocate from newest invoices backwards
    let unpaid = c.receivable;
    for (const o of inv) {
      const due = Math.min(o.total, Math.max(0, unpaid));
      o.paid = o.total - due;
      unpaid -= due;
    }
  }

  // ---- today's live items ----
  const approvals: Approval[] = [
    { id: "APR-0101", date: addDays(DEMO_TODAY, -9), kind: "discount", refId: "SO-9311", title: "Special rate for Feni Chaal Ghor", detail: "৳1.5/kg off on 12 t Miniket", amount: 18_000, requestedBy: "sales", status: "approved", decidedAt: addDays(DEMO_TODAY, -9) },
    { id: "APR-0102", date: addDays(DEMO_TODAY, -4), kind: "purchase", refId: "PO-0412", title: "Boiler spare: steam valve set", detail: "Supplier: Thermax Service BD", amount: 145_000, requestedBy: "manager", status: "approved", decidedAt: addDays(DEMO_TODAY, -3) },
    { id: "APR-0103", date: DEMO_TODAY, kind: "payment", refId: "S004", title: "Advance (dadon) to bepari for Aman paddy", detail: "৳5,00,000 to S004 against 400 md commitment", amount: 500_000, requestedBy: "manager", status: "pending" },
  ];

  // cheques
  const banks = ["Islami Bank", "Dutch-Bangla Bank", "Sonali Bank", "Pubali Bank", "AB Bank", "Uttara Bank", "City Bank", "Al-Arafah Islami Bank"];
  for (let i = 0; i < 26; i++) {
    const received = i < 18;
    const issue = addDays(DEMO_TODAY, -r.int(2, 40));
    const due = addDays(DEMO_TODAY, r.int(-20, 25));
    const c = received ? r.pick(customers.filter((x) => x.type === "dealer" || x.type === "aratdar")) : null;
    const s = received ? null : r.pick(suppliers.filter((x) => x.type === "bepari"));
    const status: Cheque["status"] = due < DEMO_TODAY ? (r.chance(0.12) ? "bounced" : "cleared") : due === DEMO_TODAY ? "deposited" : "pending";
    cheques.push({ id: `CHQ-${String(i + 1).padStart(3, "0")}`, kind: received ? "received" : "issued", partyName: received ? c!.name : s!.name, bank: r.pick(banks), chequeNo: String(r.int(1000000, 9999999)), amount: r.int(3, 40) * 50_000, issueDate: issue, dueDate: due, status });
  }

  // employees
  const DEPTS: [string, string, Employee["kind"], number][] = [
    ["General Manager", "Admin", "permanent", 85_000],
    ["Mill Manager", "Production", "permanent", 60_000],
    ["Accountant", "Accounts", "permanent", 38_000],
    ["Asst. Accountant", "Accounts", "permanent", 24_000],
    ["QC Officer", "Quality", "permanent", 30_000],
    ["Weighbridge Operator", "Gate", "permanent", 18_000],
    ["Weighbridge Operator", "Gate", "permanent", 18_000],
    ["Godown Keeper", "Store", "permanent", 20_000],
    ["Godown Keeper", "Store", "permanent", 20_000],
    ["Sales Officer", "Sales", "permanent", 32_000],
    ["Sales Officer", "Sales", "permanent", 28_000],
    ["Boiler Operator", "Production", "permanent", 22_000],
    ["Boiler Operator", "Production", "permanent", 22_000],
    ["Electrician", "Maintenance", "permanent", 25_000],
    ["Mechanic", "Maintenance", "permanent", 24_000],
    ["Shift Supervisor", "Production", "permanent", 30_000],
    ["Shift Supervisor", "Production", "permanent", 30_000],
    ["Security Guard", "Admin", "permanent", 14_000],
    ["Security Guard", "Admin", "permanent", 14_000],
    ["Driver", "Transport", "permanent", 18_000],
    ["Driver", "Transport", "permanent", 18_000],
  ];
  const employees: Employee[] = [];
  DEPTS.forEach(([role, dept, kind, rate], i) => employees.push({ id: `E${String(i + 1).padStart(3, "0")}`, name: `${r.pick(FIRST)} ${r.pick(LAST)}`, role, dept, kind, rate, advance: r.chance(0.25) ? r.int(1, 10) * 1000 : 0, phone: phone(r), presentDays: r.int(23, 28) }));
  for (let i = 0; i < 18; i++) employees.push({ id: `E${String(employees.length + 1).padStart(3, "0")}`, name: `${r.pick(FIRST)} ${r.pick(LAST)}`, role: r.pick(["Chatal labour", "Loader", "Helper", "Dryer helper"]), dept: "Production", kind: "daily", rate: r.pick([550, 600, 650]), advance: r.chance(0.3) ? r.int(1, 5) * 500 : 0, phone: phone(r), presentDays: r.int(18, 27) });
  for (let i = 0; i < 12; i++) employees.push({ id: `E${String(employees.length + 1).padStart(3, "0")}`, name: `${r.pick(FIRST)} ${r.pick(LAST)}`, role: r.pick(["Loading gang", "Packing gang", "Unloading gang"]), dept: "Production", kind: "piece", rate: r.pick([3, 3.5, 4]), advance: r.chance(0.3) ? r.int(1, 5) * 500 : 0, phone: phone(r), presentDays: r.int(20, 27) });

  const machines: Machine[] = [
    ["Pre-cleaner", "Intake", "Satake", 15],
    ["Paddy Destoner", "Intake", "Buhler", 7.5],
    ["Soaking Tank Set (6)", "Parboiling", "Local fab.", 5],
    ["Boiler 4 TPH (husk fired)", "Parboiling", "Thermax", 37],
    ["LSU Dryer 1", "Drying", "Satake", 22],
    ["LSU Dryer 2", "Drying", "Satake", 22],
    ["Rubber Roll Husker 1", "Milling", "Satake", 30],
    ["Rubber Roll Husker 2", "Milling", "Satake", 30],
    ["Paddy Separator", "Milling", "Satake", 7.5],
    ["Whitener / Polisher 1", "Milling", "Buhler", 55],
    ["Whitener / Polisher 2", "Milling", "Buhler", 55],
    ["Colour Sorter (Sortex)", "Sorting", "Buhler Sortex A", 6],
    ["Length Grader", "Grading", "Satake", 4],
    ["Auto Packing Machine", "Packing", "Local", 5],
    ["Generator 500 kVA", "Utility", "Cummins", 0],
  ].map(([name, section, make, kw], i) => ({
    id: `M${String(i + 1).padStart(2, "0")}`,
    name: name as string,
    section: section as string,
    make: make as string,
    kw: kw as number,
    lastService: addDays(DEMO_TODAY, -r.int(5, 80)),
    nextService: addDays(DEMO_TODAY, r.int(-5, 45)),
    runHours: r.int(1200, 9800),
    status: (i === 10 ? "breakdown" : i === 14 ? "idle" : "running") as Machine["status"],
  }));
  const maintenance: MaintenanceLog[] = Array.from({ length: 22 }, (_, i) => {
    const mc = r.pick(machines);
    const brk = r.chance(0.45);
    return { id: `MT-${String(i + 1).padStart(3, "0")}`, date: addDays(DEMO_TODAY, -r.int(0, 59)), machineId: mc.id, kind: (brk ? "breakdown" : "preventive") as MaintenanceLog["kind"], downtimeHrs: brk ? Number(r.between(1, 9).toFixed(1)) : Number(r.between(0.5, 3).toFixed(1)), cost: r.int(3, 60) * 1000, note: brk ? r.pick(["Rubber roll worn out", "Bearing failure", "Belt snapped", "Motor overheating", "Elevator bucket broken"]) : r.pick(["Scheduled lubrication", "Screen cleaning", "Rubber roll replacement", "Calibration"]) };
  }).sort((a, b) => b.date.localeCompare(a.date));
  maintenance.unshift({ id: "MT-023", date: DEMO_TODAY, machineId: "M11", kind: "breakdown", downtimeHrs: 3.5, cost: 0, note: "Whitener 2 screen torn, awaiting spare" });

  const spares: SparePart[] = [
    { id: "SP01", name: "Rubber roll 10\"", qty: 6, min: 8, unit: "pcs", rate: 7_800 },
    { id: "SP02", name: "Whitener screen", qty: 1, min: 2, unit: "pcs", rate: 14_500 },
    { id: "SP03", name: "Bearing 6310", qty: 24, min: 10, unit: "pcs", rate: 1_350 },
    { id: "SP04", name: "V-belt B-75", qty: 18, min: 12, unit: "pcs", rate: 650 },
    { id: "SP05", name: "Elevator bucket", qty: 40, min: 30, unit: "pcs", rate: 220 },
    { id: "SP06", name: "Sortex ejector valve", qty: 3, min: 4, unit: "pcs", rate: 22_000 },
    { id: "SP07", name: "Gear oil 68", qty: 60, min: 40, unit: "L", rate: 410 },
    { id: "SP08", name: "Boiler gasket set", qty: 2, min: 2, unit: "set", rate: 9_500 },
  ];

  const trucks: Truck[] = [
    { id: "T1", regNo: "Chatta Metro-Ta 11-4521", owned: true, driver: employees[19].name, capacityKg: 15_000, status: "available" },
    { id: "T2", regNo: "Chatta Metro-Ta 14-0987", owned: true, driver: employees[20].name, capacityKg: 15_000, status: "on_trip" },
    { id: "T3", regNo: "Chatta Metro-Da 12-3310", owned: true, driver: "Hired driver", capacityKg: 10_000, status: "available" },
    { id: "T4", regNo: "Dhaka Metro-Ta 22-6654", owned: false, driver: "Rental (Sohag Transport)", capacityKg: 20_000, status: "available" },
    { id: "T5", regNo: "Chatta Metro-Ma 51-2290", owned: true, driver: "Hired driver", capacityKg: 5_000, status: "service" },
  ];
  const trips: Trip[] = [];
  for (const o of orders.filter((x) => x.challanNo && x.date >= addDays(DEMO_TODAY, -14))) {
    const c = customers.find((x) => x.id === o.customerId)!;
    const kgv = o.lines.reduce((a, l) => a + l.kg, 0);
    if (c.type === "byproduct") continue;
    const t = r.pick(trucks.filter((x) => x.id !== "T5"));
    trips.push({ id: id("TR"), date: o.date, truckId: t.id, direction: "outbound", from: "Mill", to: `${c.name}, ${c.district}`, kg: kgv, freight: Math.round(kgv * (c.district === "Chattogram" ? 0.35 : r.between(0.6, 1.2))), ref: o.id });
  }

  const contractJobs: ContractJob[] = [
    ["Hazi Mokbul Traders", "brri28", 80_000, 45, "delivered"],
    ["Rupali Grain Co.", "miniket", 120_000, 50, "delivered"],
    ["Shah Amanat Rice", "brri29", 60_000, 45, "delivered"],
    ["Hazi Mokbul Traders", "paijam", 95_000, 45, "ready"],
    ["Bhai Bhai Agro", "brri28", 70_000, 45, "milling"],
    ["Rupali Grain Co.", "nazirshail", 50_000, 55, "received"],
  ].map(([trader, vid, pk, ch, st], i) => {
    const paddyKg = pk as number;
    const status = st as ContractJob["status"];
    return {
      id: `CM-${String(i + 1).padStart(3, "0")}`,
      date: addDays(DEMO_TODAY, -(40 - i * 7)),
      trader: trader as string,
      varietyId: vid as string,
      paddyKg,
      chargePerMaund: ch as number,
      riceReturnedKg: status === "delivered" || status === "ready" ? Math.round(paddyKg * 0.645) : 0,
      status,
      billed: status === "delivered" ? Math.round((paddyKg / 40) * (ch as number)) : 0,
    };
  });

  const licences: Licence[] = [
    { id: "L1", name: "Trade Licence", authority: "Chattogram City Corporation", number: "TRAD/CCC/2026/04417", expiry: "2027-06-30" },
    { id: "L2", name: "Food Grain Licence (Miller)", authority: "Directorate General of Food", number: "DGF/CTG/MIL/0832", expiry: addDays(DEMO_TODAY, 18) },
    { id: "L3", name: "Boiler Certificate", authority: "Office of the Chief Inspector of Boilers", number: "BOI/CTG/4TPH/221", expiry: addDays(DEMO_TODAY, 9) },
    { id: "L4", name: "Fire Licence", authority: "Fire Service & Civil Defence", number: "FSCD/CTG/2026/1189", expiry: "2027-02-28" },
    { id: "L5", name: "BSTI Certification (packaged rice)", authority: "BSTI", number: "BSTI/CM/2025/6621", expiry: addDays(DEMO_TODAY, 52) },
    { id: "L6", name: "Environmental Clearance", authority: "Department of Environment", number: "DOE/CTG/ECC/7781", expiry: "2027-09-15" },
    { id: "L7", name: "VAT Registration (BIN)", authority: "NBR", number: "000123456-0101", expiry: "2099-12-31" },
    { id: "L8", name: "Factory Licence", authority: "DIFE", number: "DIFE/CTG/FL/3390", expiry: addDays(DEMO_TODAY, -3) },
  ];

  const govContracts: GovContract[] = [
    { id: "GC1", ref: "DGF/Aman-2026/CTG/118", office: "Directorate of Food - CSD Halishahar", season: "Aman 2026-27", quotaKg: 1_200_000, deliveredKg: 310_000, rate: 49, billed: 310_000 * 49, received: 180_000 * 49 },
    { id: "GC2", ref: "DGF/Boro-2026/CTG/077", office: "Directorate of Food - LSD Patiya", season: "Boro 2026", quotaKg: 900_000, deliveredKg: 900_000, rate: 47, billed: 900_000 * 47, received: 780_000 * 47 },
  ];
  // government receivables reflect contract dues
  customers[19].receivable = govContracts[0].billed - govContracts[0].received;
  customers[20].receivable = govContracts[1].billed - govContracts[1].received;

  const bags: BagStock[] = [
    { item: "bag:jute50", label: "Jute bag 50 kg (new)", inStock: 18_400, withDealers: 6_200, rate: 72, min: 10_000 },
    { item: "bag:jute25", label: "Jute bag 25 kg (new)", inStock: 9_800, withDealers: 1_900, rate: 48, min: 6_000 },
    { item: "bag:used50", label: "Jute bag 50 kg (used / returned)", inStock: 7_300, withDealers: 0, rate: 30, min: 0 },
    { item: "bag:pp10", label: "Branded bag 10 kg", inStock: 4_100, withDealers: 0, rate: 22, min: 5_000 },
    { item: "bag:pp5", label: "Branded bag 5 kg", inStock: 6_600, withDealers: 0, rate: 15, min: 5_000 },
    { item: "bag:lam2", label: "Laminated pouch 2 kg (Premium)", inStock: 3_800, withDealers: 0, rate: 18, min: 2_000 },
    { item: "bag:lam1", label: "Laminated pouch 1 kg (Premium)", inStock: 1_400, withDealers: 0, rate: 11, min: 2_000 },
  ];

  const stockCounts: StockCount[] = [
    { id: "SC-01", date: addDays(DEMO_TODAY, -21), godownId: "G1", item: "paddy:miniket", systemKg: 0, physicalKg: 0, countedBy: "Godown keeper (Monir)" },
    { id: "SC-02", date: addDays(DEMO_TODAY, -7), godownId: "G3", item: "rice:brri28:parboiled", systemKg: 0, physicalKg: 0, countedBy: "Godown keeper (Faruk)" },
    { id: "SC-03", date: addDays(DEMO_TODAY, -7), godownId: "G5", item: "bran", systemKg: 0, physicalKg: 0, countedBy: "Godown keeper (Faruk)" },
  ];
  for (const sc of stockCounts) {
    const sys = Math.round(stock[`${sc.godownId}|${sc.item}`] ?? 50_000);
    sc.systemKg = sys;
    sc.physicalKg = Math.round(sys * (sc.item === "bran" ? 0.984 : sc.item.startsWith("rice") ? 0.991 : 0.996));
  }

  const audit: AuditLog[] = [
    { id: id("AU"), at: `${addDays(DEMO_TODAY, -1)} 18:42`, role: "accountant", action: "Edited payment voucher amount", ref: payments.at(-5)?.id ?? "" },
    { id: id("AU"), at: `${addDays(DEMO_TODAY, -1)} 16:10`, role: "sales", action: "Changed rate on order line", ref: orders.at(-8)?.id ?? "" },
    { id: id("AU"), at: `${addDays(DEMO_TODAY, -2)} 11:05`, role: "gate", action: "Re-captured tare weight", ref: receipts.at(-6)?.id ?? "" },
    { id: id("AU"), at: `${addDays(DEMO_TODAY, -3)} 09:30`, role: "owner", action: "Approved purchase request", ref: "APR-0102" },
  ];

  // Size the CC balance against hypothecated stock so utilisation looks healthy (~78% of drawing power)
  {
    const f = priceFactor(DEMO_TODAY);
    let eligible = lots.reduce((a, l) => a + l.kgLeft * l.costPerKg, 0);
    for (const [k, v] of Object.entries(stock)) {
      const item = k.split("|")[1];
      if (item.startsWith("rice:")) eligible += v * itemRate(item, VARIETIES, f);
    }
    const dp = eligible * (1 - loan.marginPct / 100);
    loan.outstanding = Math.round((dp * 0.78) / 100_000) * 100_000;
  }
  {
    // Shift the simulated daily path so it ends at today's sized balance
    const shift = loan.outstanding - (loanLog.at(-1)?.balance ?? loan.outstanding);
    for (const e of loanLog) e.balance = Math.max(0, Math.round((e.balance + shift) / 100_000) * 100_000);
    loanLog[loanLog.length - 1].balance = loan.outstanding;
    loan.balanceLog = loanLog;
    // The bank debits each month's interest on the 5th of the following month
    for (const e of expenses) {
      if (e.head !== "interest") continue;
      const prevEnd = addDays(e.date.slice(0, 8) + "01", -1);
      const amount = interestAccrued(loan, prevEnd.slice(0, 8) + "01", prevEnd);
      balances.bank += e.amount - amount;
      e.amount = amount;
      e.note = `CC interest for ${prevEnd.slice(0, 7)} debited`;
    }
  }
  loan.monthInterest = interestAccrued(loan, DEMO_TODAY.slice(0, 8) + "01", DEMO_TODAY);
  const proc = buildProcurement({ suppliers, receipts, varieties: VARIETIES, brokers, truckTares, payments, lots, stock, moves });
  buildParboil(batches);
  const setup = buildSetup(VARIETIES.map((v) => v.id), machines.map((m) => m.id));
  const lab = buildLab({ qc, receipts, batches, varieties: VARIETIES, grades: setup.grades });
  const commerce = buildCommerce({ customers, orders, varieties: VARIETIES, payments, stock, moves });
  const bp = buildByproducts({ batches, receipts, stock, moves, varieties: VARIETIES });
  const fg = buildFg({ batches, stock, moves, qc, products: setup.riceProducts, varieties: VARIETIES });
  const fp = priceFactor(DEMO_TODAY);
  const wh = buildWarehouse({ godowns: GODOWNS, lots, receipts, batches, orders, stock, stockCounts, varietyIds: VARIETIES.map((v) => v.id), rate: (item) => itemRate(item, VARIETIES, fp) });
  const gateVisits = buildGateVisits({ receipts, orders, customers, suppliers, truckTares, trucks, trips });

  const state: DbState = {
    contras,
    journals: [],
    budgets: [],
    taxRecords: [],
    bankRecon: { matched: [] },
    closings: [],
    bankExtra: { AC3: 2_450_000, AC7: 25_000 },
    ...proc,
    ...lab,
    ...commerce,
    ...bp,
    ...fg,
    ...wh,
    gateVisits,
    varieties: VARIETIES,
    suppliers,
    customers,
    brokers,
    godowns: GODOWNS,
    receipts,
    lots,
    batches,
    stock,
    moves,
    orders,
    payments,
    expenses,
    cheques,
    approvals,
    sms: sms.reverse(),
    audit,
    history,
    qc,
    employees,
    machines,
    maintenance,
    spares,
    trucks,
    trips,
    contractJobs,
    licences,
    govContracts,
    bags,
    loan,
    balances,
    stockCounts,
    truckTares,
    capital: 250_000_000,
    fixedAssets: 420_000_000,
    counters,
    setup,
  };
  Object.assign(state, buildFinanceSeed(state));
  return state;
}
