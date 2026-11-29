// General ledger: chart of accounts, journals derived from business transactions, and financial statements.
// Books go live on DETAIL_START with opening balances back-calculated so every control account ties to its sub-ledger today.
import { BYPRODUCT_RATES, itemRate, priceFactor } from "./domain";
import { DEMO_TODAY, DETAIL_START, KG_PER_MAUND, TAX_RATE } from "./config";
import { stockSummary } from "./calc";
import { interestAccrued, type DbState } from "./seed";
import type { Expense, JLine, Journal, PayMethod } from "./types";
import { addDays } from "./util";

export type AccType = "asset" | "liability" | "equity" | "income" | "expense";
export interface Account {
  code: string;
  name: string;
  type: AccType;
  group: string;
  cash?: boolean; // cash & bank (for cash book / cash flow)
}

export const COA: Account[] = [
  { code: "1110", name: "Cash in hand", type: "asset", group: "Cash & bank", cash: true },
  { code: "1120", name: "Islami Bank current a/c", type: "asset", group: "Cash & bank", cash: true },
  { code: "1121", name: "Sonali Bank SND a/c", type: "asset", group: "Cash & bank", cash: true },
  { code: "1130", name: "bKash merchant wallet", type: "asset", group: "Cash & bank", cash: true },
  { code: "1131", name: "Nagad merchant wallet", type: "asset", group: "Cash & bank", cash: true },
  { code: "1150", name: "Petty cash (imprest)", type: "asset", group: "Cash & bank", cash: true },
  { code: "1210", name: "Trade receivables", type: "asset", group: "Receivables" },
  { code: "1211", name: "Delivered, not yet invoiced", type: "asset", group: "Receivables" },
  { code: "1215", name: "Allowance for doubtful debts", type: "asset", group: "Receivables" },
  { code: "1220", name: "Advances to suppliers (dadon)", type: "asset", group: "Advances" },
  { code: "1250", name: "Other receivables (contract milling)", type: "asset", group: "Receivables" },
  { code: "1310", name: "Inventory: paddy", type: "asset", group: "Inventory" },
  { code: "1320", name: "Inventory: finished rice", type: "asset", group: "Inventory" },
  { code: "1330", name: "Inventory: by-products", type: "asset", group: "Inventory" },
  { code: "1410", name: "VAT current account (input)", type: "asset", group: "Tax assets" },
  { code: "1450", name: "AIT deducted at source (receivable)", type: "asset", group: "Tax assets" },
  { code: "1500", name: "Property, plant & equipment", type: "asset", group: "Fixed assets" },
  { code: "1510", name: "Accumulated depreciation", type: "asset", group: "Fixed assets" },
  { code: "2110", name: "Cash credit (hypothecation) loan", type: "liability", group: "Borrowings" },
  { code: "2120", name: "Trade payables: paddy suppliers", type: "liability", group: "Payables" },
  { code: "2125", name: "Broker commission payable", type: "liability", group: "Payables" },
  { code: "2130", name: "Accrued expenses", type: "liability", group: "Payables" },
  { code: "2210", name: "VAT payable", type: "liability", group: "Tax liabilities" },
  { code: "2220", name: "VDS / TDS payable", type: "liability", group: "Tax liabilities" },
  { code: "2240", name: "Provision for income tax", type: "liability", group: "Tax liabilities" },
  { code: "3100", name: "Share capital", type: "equity", group: "Equity" },
  { code: "3200", name: "Retained earnings", type: "equity", group: "Equity" },
  { code: "4100", name: "Sales: rice", type: "income", group: "Revenue" },
  { code: "4150", name: "Sales returns", type: "income", group: "Revenue" },
  { code: "4200", name: "Sales: by-products", type: "income", group: "Revenue" },
  { code: "4300", name: "Contract milling income", type: "income", group: "Revenue" },
  { code: "4400", name: "Other income", type: "income", group: "Other income" },
  { code: "5100", name: "Cost of goods sold", type: "expense", group: "Cost of sales" },
  { code: "6100", name: "Staff salary", type: "expense", group: "Administrative" },
  { code: "6110", name: "Labour wages (hazira)", type: "expense", group: "Production overheads" },
  { code: "6200", name: "Electricity", type: "expense", group: "Production overheads" },
  { code: "6210", name: "Generator diesel", type: "expense", group: "Production overheads" },
  { code: "6300", name: "Repairs & maintenance", type: "expense", group: "Production overheads" },
  { code: "6400", name: "Transport & freight", type: "expense", group: "Selling & distribution" },
  { code: "6500", name: "Bags & packaging", type: "expense", group: "Production overheads" },
  { code: "6600", name: "Office & administration", type: "expense", group: "Administrative" },
  { code: "6610", name: "Licence & fees", type: "expense", group: "Administrative" },
  { code: "6700", name: "Dealer commission & incentives", type: "expense", group: "Selling & distribution" },
  { code: "6710", name: "Broker commission", type: "expense", group: "Selling & distribution" },
  { code: "6800", name: "Bad & doubtful debts", type: "expense", group: "Administrative" },
  { code: "6900", name: "Depreciation", type: "expense", group: "Administrative" },
  { code: "6950", name: "Inventory losses & adjustments", type: "expense", group: "Production overheads" },
  { code: "7100", name: "Interest on CC loan", type: "expense", group: "Finance cost" },
  { code: "7200", name: "Bank charges", type: "expense", group: "Finance cost" },
  { code: "8000", name: "Income tax expense", type: "expense", group: "Tax" },
];
export const acc = (code: string) => COA.find((a) => a.code === code);
export const METHOD_GL: Record<PayMethod, string> = { cash: "1110", bank: "1120", cheque: "1120", bkash: "1130", nagad: "1131" };
export const LIQUID_GL: Record<"cash" | "bank" | "bkash" | "nagad", string> = { cash: "1110", bank: "1120", bkash: "1130", nagad: "1131" };
/** GL accounts that move a balance kept elsewhere in the system (posting a voucher keeps both in step). */
export const BALANCE_KEY: Record<string, "cash" | "bank" | "bkash" | "nagad" | "AC3" | "AC7"> = { "1110": "cash", "1120": "bank", "1130": "bkash", "1131": "nagad", "1121": "AC3", "1150": "AC7" };

const HEAD_GL: Record<Expense["head"], { gl: string; cc: string; branch: string }> = {
  electricity: { gl: "6200", cc: "CC-100", branch: "BR2" },
  diesel: { gl: "6210", cc: "CC-100", branch: "BR2" },
  salary: { gl: "6100", cc: "CC-400", branch: "BR1" },
  wages: { gl: "6110", cc: "CC-100", branch: "BR2" },
  maintenance: { gl: "6300", cc: "CC-140", branch: "BR2" },
  transport: { gl: "6400", cc: "CC-210", branch: "BR2" },
  bags: { gl: "6500", cc: "CC-130", branch: "BR2" },
  interest: { gl: "7100", cc: "CC-300", branch: "BR1" },
  office: { gl: "6600", cc: "CC-400", branch: "BR1" },
  licence: { gl: "6610", cc: "CC-400", branch: "BR1" },
};
const SALES_BRANCH = (t?: string) => (t === "retail" || t === "corporate" || t === "institutional" ? "BR3" : t === "byproduct" ? "BR2" : "BR1");
export const GO_LIVE = DETAIL_START;
const DEP_RATE = 0.05;

const byCredit = (b: DbState["batches"][number]) => (b.out ? b.out.broken * BYPRODUCT_RATES.broken + b.out.bran * BYPRODUCT_RATES.bran + Math.max(0, b.out.husk - (b.huskFuelKg ?? 0)) * BYPRODUCT_RATES.husk : 0);
/**
 * Material cost of a kg of rice: paddy less the by-product credit, from recent batches.
 * Conversion costs (power, labour, fuel) are period overheads in these books, so they are not in inventory.
 */
export function riceMaterialCost(db: Pick<DbState, "batches" | "varieties">, item: string): number {
  const [, vid, proc] = item.split(":");
  const bs = db.batches.filter((b) => b.out && b.varietyId === vid && b.process === proc).slice(-8);
  const rice = bs.reduce((a, b) => a + b.out!.rice, 0);
  if (rice) return bs.reduce((a, b) => a + b.paddyCost - byCredit(b), 0) / rice;
  const v = db.varieties.find((x) => x.id === vid);
  return v ? (v.paddyRate / KG_PER_MAUND) / v.yieldRice * 0.88 : 0;
}

function jl(account: string, dr: number, cr: number, extra?: Partial<JLine>): JLine {
  return { account, dr: Math.round(dr), cr: Math.round(cr), ...extra };
}

/** Journals generated from transactions recorded elsewhere in the system. */
export function systemJournals(db: DbState): Journal[] {
  const out: Journal[] = [];
  const push = (j: Journal) => {
    const lines = j.lines.filter((l) => l.dr || l.cr);
    if (lines.length) out.push({ ...j, lines, system: true });
  };
  const from = GO_LIVE;
  const custType = new Map(db.customers.map((c) => [c.id, c.type]));
  // purchases (GRN) and broker commission accrued on them
  for (const r of db.receipts) {
    if (r.date < from || (r.status !== "accepted" && r.status !== "paid")) continue;
    push({ id: `PUR-${r.id}`, date: r.date, type: "PUR", ref: r.grnNo ?? r.id, narration: `Paddy purchase ${r.id}: ${(r.acceptedKg / KG_PER_MAUND).toFixed(1)} md @ ৳${r.ratePerMaund}`, lines: [jl("1310", r.amount, 0, { cc: "CC-120", branch: "BR2" }), jl("2120", 0, r.amount - r.advanceDeducted, { party: { kind: "supplier", id: r.supplierId } }), jl("1220", 0, r.advanceDeducted, { party: { kind: "supplier", id: r.supplierId } })] });
    const b = db.brokers.find((x) => x.id === r.brokerId);
    if (b) {
      const c = (r.acceptedKg / KG_PER_MAUND) * b.ratePerMaund;
      push({ id: `BRK-${r.id}`, date: r.date, type: "PUR", ref: r.id, narration: `Broker commission ${b.name}`, lines: [jl("1310", c, 0, { cc: "CC-120", branch: "BR2" }), jl("2125", 0, c)] });
    }
  }
  for (const x of db.purchaseReturns) if (x.date >= from) push({ id: `PRT-${x.id}`, date: x.date, type: "DN", ref: x.id, narration: `Purchase return / debit note on ${x.receiptId}`, lines: [jl("2120", x.amount, 0, { party: { kind: "supplier", id: x.supplierId } }), jl("1310", 0, x.amount)] });
  // money in & out
  for (const p of db.payments) {
    if (p.date < from) continue;
    const bank = METHOD_GL[p.method];
    if (p.direction === "in") {
      const ct = p.partyKind === "customer" ? jl("1210", 0, p.amount, { party: { kind: "customer", id: p.partyId }, branch: SALES_BRANCH(custType.get(p.partyId)) }) : jl("4400", 0, p.amount, { branch: "BR1" });
      push({ id: `RCV-${p.id}`, date: p.date, type: "RCV", ref: p.id, narration: p.note || "Receipt", lines: [jl(bank, p.amount, 0), ct] });
    } else {
      const dr =
        p.partyKind === "supplier" ? jl(p.ref === "DADON" ? "1220" : "2120", p.amount, 0, { party: { kind: "supplier", id: p.partyId } })
        : p.partyKind === "broker" ? jl("2125", p.amount, 0)
        : p.partyKind === "employee" ? jl("6100", p.amount, 0, { cc: "CC-400", branch: "BR1" })
        : jl("6600", p.amount, 0, { cc: "CC-400", branch: "BR1" });
      push({ id: `PAY-${p.id}`, date: p.date, type: "PAY", ref: p.id, narration: p.note || "Payment", lines: [dr, jl(bank, 0, p.amount)] });
    }
  }
  for (const e of db.expenses) {
    if (e.date < from) continue;
    const h = HEAD_GL[e.head];
    push({ id: `EXP-${e.id}`, date: e.date, type: "EXP", ref: e.id, narration: e.note, lines: [jl(h.gl, e.amount, 0, { cc: h.cc, branch: h.branch }), jl(METHOD_GL[e.method], 0, e.amount)] });
  }
  for (const c of db.contras ?? []) if (c.date >= from) push({ id: `CON-${c.date}-${c.from}-${c.to}-${c.amount}`, date: c.date, type: "CONTRA", ref: "Contra", narration: c.note, lines: [jl(LIQUID_GL[c.to], c.amount, 0), jl(LIQUID_GL[c.from], 0, c.amount)] });
  // CC loan draws and repayments from the bank's daily balance
  const log = (db.loan.balanceLog ?? []).filter((x) => x.date >= addDays(from, -1));
  for (let i = 1; i < log.length; i++) {
    const d = log[i].balance - log[i - 1].balance;
    if (Math.abs(d) < 1) continue;
    push({ id: `CC-${log[i].date}`, date: log[i].date, type: "CC", ref: db.loan.account, narration: d > 0 ? "CC loan drawn into current account" : "CC loan repaid from current account", lines: d > 0 ? [jl("1120", d, 0), jl("2110", 0, d)] : [jl("2110", -d, 0), jl("1120", 0, -d)] });
  }
  // production: paddy into rice and by-products (by-products at net realisable value)
  for (const b of db.batches) {
    if (!b.out || !b.completedAt || b.completedAt < from) continue;
    const by = byCredit(b);
    push({ id: `PRD-${b.id}`, date: b.completedAt, type: "PRD", ref: b.id, narration: `Production ${b.id}: paddy issued, rice and by-products received`, lines: [jl("1320", b.paddyCost - by, 0, { cc: "CC-100", branch: "BR2" }), jl("1330", by, 0, { cc: "CC-100", branch: "BR2" }), jl("1310", 0, b.paddyCost)] });
  }
  // sales: revenue at delivery (unbilled until invoiced), cost of goods sold at delivery
  const unitCost = (item: string) => (item.startsWith("rice:") ? riceMaterialCost(db, item) : BYPRODUCT_RATES[item as keyof typeof BYPRODUCT_RATES] ?? 0);
  for (const o of db.orders) {
    if (o.date < from || !o.challanNo || o.status === "cancelled") continue;
    const br = SALES_BRANCH(custType.get(o.customerId));
    const rice = o.lines.filter((l) => l.item.startsWith("rice:")).reduce((a, l) => a + l.kg * l.rate, 0);
    const byp = o.lines.filter((l) => !l.item.startsWith("rice:")).reduce((a, l) => a + l.kg * l.rate, 0);
    const scale = o.subtotal ? o.total / o.subtotal : 0;
    if (o.total) push({ id: `SAL-${o.id}`, date: o.date, type: "SAL", ref: o.challanNo, narration: `Delivery ${o.challanNo} for ${o.id}`, lines: [jl("1211", o.total, 0), jl("4100", 0, rice * scale, { branch: br, cc: "CC-200" }), jl("4200", 0, byp * scale, { branch: br, cc: "CC-200" })] });
    if (o.status === "invoiced" && o.total) push({ id: `INV-${o.id}`, date: o.date, type: "INV", ref: o.invoiceNo ?? o.id, narration: `Invoice ${o.invoiceNo} (Mushak 6.3)`, lines: [jl("1210", o.total, 0, { party: { kind: "customer", id: o.customerId }, branch: br }), jl("1211", 0, o.total)] });
    const riceCostAmt = o.lines.filter((l) => l.item.startsWith("rice:")).reduce((a, l) => a + l.kg * unitCost(l.item), 0);
    const byCostAmt = o.lines.filter((l) => !l.item.startsWith("rice:")).reduce((a, l) => a + l.kg * unitCost(l.item), 0);
    push({ id: `COGS-${o.id}`, date: o.date, type: "COGS", ref: o.challanNo, narration: `Cost of goods sold ${o.id}`, lines: [jl("5100", riceCostAmt + byCostAmt, 0, { branch: br }), jl("1320", 0, riceCostAmt), jl("1330", 0, byCostAmt)] });
  }
  for (const r of db.salesReturns) {
    if (r.date < from) continue;
    const cost = r.kg * unitCost(r.item);
    const lines = [jl(r.condition === "resaleable" ? "1320" : "1330", r.condition === "resaleable" ? cost : r.kg * BYPRODUCT_RATES.broken, 0), jl("5100", 0, r.condition === "resaleable" ? cost : r.kg * BYPRODUCT_RATES.broken)];
    if (r.kind === "return") lines.push(jl("4150", r.amount, 0, { branch: SALES_BRANCH(custType.get(r.customerId)) }), jl("1210", 0, r.amount, { party: { kind: "customer", id: r.customerId } }));
    push({ id: `RET-${r.id}`, date: r.date, type: "RET", ref: r.id, narration: `Sales ${r.kind} ${r.id} on ${r.orderId} (credit note)`, lines });
  }
  for (const s of db.settlements) if (s.date >= from) push({ id: `SET-${s.id}`, date: s.date, type: "CN", ref: s.id, narration: `Dealer settlement ${s.period}: commission and incentive`, lines: [jl("6700", s.total, 0, { cc: "CC-200", branch: "BR1" }), jl("1210", 0, s.total, { party: { kind: "customer", id: s.customerId } })] });
  for (const j of db.contractJobs) if (j.billed && (j.deliveredOn ?? j.date) >= from) push({ id: `CMI-${j.id}`, date: j.deliveredOn ?? j.date, type: "SAL", ref: j.id, narration: `Contract milling bill ${j.trader}`, lines: [jl("1250", j.billed, 0), jl("4300", 0, j.billed, { branch: "BR2", cc: "CC-100" })] });
  for (const a of db.adjustments) {
    if (a.status !== "approved" || a.date < from) continue;
    const inv = a.item.startsWith("paddy:") ? "1310" : a.item.startsWith("rice:") ? "1320" : "1330";
    push({ id: `ADJ-${a.id}`, date: a.date, type: "ADJ", ref: a.id, narration: `Stock adjustment: ${a.reason}`, lines: a.value < 0 ? [jl("6950", -a.value, 0, { cc: "CC-130", branch: "BR2" }), jl(inv, 0, -a.value)] : [jl(inv, a.value, 0), jl("6950", 0, a.value, { cc: "CC-130", branch: "BR2" })] });
  }
  // month-end: depreciation; period-end accruals
  for (let m = from.slice(0, 7); m <= DEMO_TODAY.slice(0, 7); m = addDays(`${m}-28`, 7).slice(0, 7)) {
    const end = addDays(addDays(`${m}-28`, 7).slice(0, 8) + "01", -1);
    const date = end > DEMO_TODAY ? DEMO_TODAY : end;
    push({ id: `DEP-${m}`, date, type: "DEP", ref: m, narration: `Depreciation ${m} (straight line ${DEP_RATE * 100}% a year)`, lines: [jl("6900", (db.fixedAssets * DEP_RATE) / 12, 0, { cc: "CC-400", branch: "BR2" }), jl("1510", 0, (db.fixedAssets * DEP_RATE) / 12)] });
  }
  const acr = interestAccrued(db.loan, DEMO_TODAY.slice(0, 8) + "01", DEMO_TODAY);
  push({ id: `ACR-${DEMO_TODAY.slice(0, 7)}`, date: DEMO_TODAY, type: "ACR", ref: "Accrual", narration: "CC interest accrued this month (debited by the bank on the 5th)", lines: [jl("7100", acr, 0, { cc: "CC-300", branch: "BR1" }), jl("2130", 0, acr)] });
  return out;
}

/** Tax withheld and VAT paid on inputs, from the tax register. */
function taxJournals(db: DbState): Journal[] {
  const out: Journal[] = [];
  for (const t of db.taxRecords ?? []) {
    if (t.date < GO_LIVE || !t.amount) continue;
    const lines =
      t.kind === "VDS" || t.kind === "TDS" ? [jl("1120", t.amount, 0), jl("2220", 0, t.amount)] // withheld from the payment, owed to the treasury
      : t.kind === "VAT-in" ? [jl("1410", t.amount, 0), jl(t.party.startsWith("Transport") ? "6400" : "6300", 0, t.amount)]
      : t.kind === "AIT" ? [jl("1450", t.amount, 0), jl("1210", 0, t.amount)] // the buyer paid us net of AIT
      : [];
    if (lines.length) out.push({ id: `TAXR-${t.id}`, date: t.date, type: "TAX", ref: t.ref, narration: `${t.kind} ${t.rate}% on ৳${t.base.toLocaleString("en-IN")} · ${t.party}`, lines, system: true });
  }
  return out;
}

export interface Ledger {
  journals: Journal[];
  balance: Map<string, number>; // debit positive
  opening: Map<string, number>;
  movement: Map<string, number>;
}

/** Targets every control account must close at (from the sub-ledgers and master data). */
function anchors(db: DbState, movement: Map<string, number>): Map<string, number> {
  const s = stockSummary(db);
  const riceKgCost = (() => {
    let v = 0;
    for (const [item, kgv] of Object.entries(s.by)) if (item.startsWith("rice:") && kgv > 0) v += kgv * Math.min(itemRate(item, db.varieties, priceFactor(DEMO_TODAY)), riceMaterialCost(db, item));
    return v;
  })();
  const dep = -(movement.get("1510") ?? 0);
  return new Map<string, number>([
    ["1110", db.balances.cash],
    ["1120", db.balances.bank],
    ["1130", db.balances.bkash],
    ["1131", db.balances.nagad],
    ["1121", db.bankExtra?.AC3 ?? 0],
    ["1150", db.bankExtra?.AC7 ?? 0],
    ["1210", db.customers.reduce((a, c) => a + c.receivable, 0)],
    ["1220", db.suppliers.reduce((a, x) => a + x.advance, 0)],
    ["2120", -db.suppliers.reduce((a, x) => a + x.payable, 0)],
    ["2110", -db.loan.outstanding],
    ["1310", s.paddyVal],
    ["1320", riceKgCost],
    ["1330", s.byVal],
    ["1500", db.fixedAssets + dep],
    ["3100", -db.capital],
  ]);
}

export function buildLedger(db: DbState): Ledger {
  const journals = [...systemJournals(db), ...taxJournals(db), ...(db.journals ?? []).filter((j) => (j.status ?? "posted") === "posted")];
  const movement = new Map<string, number>();
  for (const j of journals) for (const l of j.lines) movement.set(l.account, (movement.get(l.account) ?? 0) + l.dr - l.cr);
  // pre-tax profit decides the tax provision
  let pbt = 0;
  for (const [code, v] of movement) {
    const a = acc(code);
    if (a && (a.type === "income" || a.type === "expense") && code !== "8000") pbt -= v;
  }
  const tax = Math.round(Math.max(0, pbt) * TAX_RATE);
  if (tax) {
    journals.push({ id: `TAX-${DEMO_TODAY.slice(0, 7)}`, date: DEMO_TODAY, type: "TAX", ref: "Provision", narration: `Income tax provision at ${(TAX_RATE * 100).toFixed(1)}% on profit since go-live`, lines: [jl("8000", tax, 0, { branch: "BR1" }), jl("2240", 0, tax)], system: true });
    movement.set("8000", (movement.get("8000") ?? 0) + tax);
    movement.set("2240", (movement.get("2240") ?? 0) - tax);
  }
  const target = anchors(db, movement);
  const opening = new Map<string, number>();
  let plug = 0;
  for (const [code, t] of target) {
    const o = Math.round(t - (movement.get(code) ?? 0));
    opening.set(code, o);
    plug += o;
  }
  opening.set("3200", -plug); // retained earnings balances the opening position
  const ob: Journal = {
    id: "OB-GOLIVE",
    date: addDays(GO_LIVE, -1),
    type: "OB",
    ref: "Opening",
    narration: `Opening balances at go-live (${GO_LIVE})`,
    lines: [...opening].map(([account, v]) => jl(account, Math.max(0, v), Math.max(0, -v))),
    system: true,
  };
  const all = [ob, ...journals].sort((a, b) => a.date.localeCompare(b.date) || (a.type === "OB" ? -1 : 0));
  const balance = new Map<string, number>();
  for (const j of all) for (const l of j.lines) balance.set(l.account, (balance.get(l.account) ?? 0) + l.dr - l.cr);
  return { journals: all, balance, opening, movement };
}

/** Balance of each account within a date range (no opening) plus balance up to a date. */
export function trialBalance(L: Ledger, to = DEMO_TODAY) {
  const m = new Map<string, number>();
  for (const j of L.journals) {
    if (j.date > to) continue;
    for (const l of j.lines) m.set(l.account, (m.get(l.account) ?? 0) + l.dr - l.cr);
  }
  return COA.map((a) => ({ a, bal: Math.round(m.get(a.code) ?? 0) })).filter((x) => x.bal !== 0);
}

export function pnl(L: Ledger, from: string, to: string, filter?: (l: JLine) => boolean) {
  const m = new Map<string, number>();
  for (const j of L.journals) {
    if (j.date < from || j.date > to || j.type === "OB" || j.type === "CLS") continue;
    for (const l of j.lines) {
      const a = acc(l.account);
      if (!a || (a.type !== "income" && a.type !== "expense")) continue;
      if (filter && !filter(l)) continue;
      m.set(l.account, (m.get(l.account) ?? 0) + l.cr - l.dr);
    }
  }
  const v = (code: string) => m.get(code) ?? 0;
  const sumG = (g: string) => COA.filter((a) => a.group === g).reduce((x, a) => x + v(a.code), 0);
  const revenue = v("4100") + v("4150") + v("4200") + v("4300");
  const cogs = -v("5100");
  const gross = revenue - cogs;
  const prodOh = -sumG("Production overheads");
  const selling = -sumG("Selling & distribution");
  const admin = -sumG("Administrative");
  const other = v("4400");
  const ebit = gross - prodOh - selling - admin + other;
  const finance = -sumG("Finance cost");
  const pbt = ebit - finance;
  const tax = -v("8000");
  return { m, revenue, cogs, gross, prodOh, selling, admin, other, ebit, finance, pbt, tax, pat: pbt - tax };
}

export function balanceSheet(L: Ledger) {
  const b = (code: string) => Math.round(L.balance.get(code) ?? 0);
  const group = (g: string) => COA.filter((a) => a.group === g).map((a) => ({ a, v: a.type === "asset" ? b(a.code) : -b(a.code) })).filter((x) => x.v !== 0);
  const p = pnl(L, GO_LIVE, DEMO_TODAY);
  const assets = ["Fixed assets", "Inventory", "Receivables", "Advances", "Tax assets", "Cash & bank"].map((g) => ({ g, rows: group(g) }));
  const liabs = ["Borrowings", "Payables", "Tax liabilities"].map((g) => ({ g, rows: group(g) }));
  const totalA = assets.reduce((a, x) => a + x.rows.reduce((y, r) => y + r.v, 0), 0);
  const totalL = liabs.reduce((a, x) => a + x.rows.reduce((y, r) => y + r.v, 0), 0);
  const capital = -b("3100");
  const re = -b("3200");
  return { assets, liabs, totalA, totalL, capital, re, profit: p.pat, equity: capital + re + p.pat };
}

/** Direct-method cash flow from every cash & bank posting, classified by the other side of the entry. */
export function cashFlow(L: Ledger, from: string, to: string) {
  const cashCodes = new Set(COA.filter((a) => a.cash).map((a) => a.code));
  const rows = new Map<string, number>();
  const add = (k: string, v: number) => rows.set(k, (rows.get(k) ?? 0) + v);
  let open = 0;
  for (const j of L.journals) {
    const cashNet = j.lines.filter((l) => cashCodes.has(l.account)).reduce((a, l) => a + l.dr - l.cr, 0);
    if (j.date < from || j.type === "OB") {
      if (j.date <= to) open += cashNet;
      continue;
    }
    if (j.date > to || !cashNet) continue;
    const other = j.lines.find((l) => !cashCodes.has(l.account))?.account ?? "";
    const k =
      other === "1210" || other === "4400" ? "Receipts from customers"
      : other === "2120" || other === "1220" || other === "2125" ? "Paid to paddy suppliers & brokers"
      : other === "6100" || other === "6110" ? "Paid to staff & labour"
      : other.startsWith("6") || other === "7200" ? "Operating expenses paid"
      : other === "7100" ? "Interest paid"
      : other === "2220" || other === "2210" || other === "2240" ? "Taxes paid"
      : other === "1500" ? "Purchase of plant & equipment"
      : other === "2110" ? "CC loan drawn / (repaid)"
      : other === "3100" ? "Capital introduced"
      : "Other";
    add(k, cashNet);
  }
  const section = (k: string) => (k.includes("plant") ? "Investing" : k.includes("loan") || k.includes("Capital") || k === "Interest paid" ? "Financing" : "Operating");
  const lines = [...rows].map(([k, v]) => ({ k, v, section: section(k) }));
  const net = lines.reduce((a, x) => a + x.v, 0);
  return { open, lines, net, close: open + net };
}

/** P&L by branch or by cost centre. */
export function segmentPnl(L: Ledger, from: string, to: string, key: "branch" | "cc") {
  const out = new Map<string, { income: number; expense: number }>();
  for (const j of L.journals) {
    if (j.date < from || j.date > to || j.type === "OB") continue;
    for (const l of j.lines) {
      const a = acc(l.account);
      if (!a || (a.type !== "income" && a.type !== "expense")) continue;
      const k = l[key] ?? "Unassigned";
      const x = out.get(k) ?? { income: 0, expense: 0 };
      if (a.type === "income") x.income += l.cr - l.dr;
      else x.expense += l.dr - l.cr;
      out.set(k, x);
    }
  }
  return out;
}

/** Account statement lines with a running balance. */
export function accountLines(L: Ledger, code: string, from: string, to: string) {
  let bal = 0;
  const rows: { j: Journal; l: JLine; bal: number }[] = [];
  for (const j of L.journals) {
    if (j.date > to) break;
    for (const l of j.lines) {
      if (l.account !== code) continue;
      bal += l.dr - l.cr;
      if (j.date >= from) rows.push({ j, l, bal });
    }
  }
  const opening = rows.length ? rows[0].bal - rows[0].l.dr + rows[0].l.cr : bal;
  return { opening, rows, closing: bal };
}

