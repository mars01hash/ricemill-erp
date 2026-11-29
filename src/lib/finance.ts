// Receivables, payables, bank reconciliation, cash forecasting, budgets and tax records.
import { DEMO_TODAY, DETAIL_START, FY_LABEL, FY_START } from "./config";
import { dailyStats } from "./calc";
import { pnl, type Ledger } from "./ledger";
import type { DbState } from "./seed";
import type { Budget, Expense, Payment, Role, TaxRecord } from "./types";
import { addDays, daysBetween, rng } from "./util";

export const BUCKETS = ["0–30", "31–60", "61–90", "91–180", "180+"] as const;
export const bucketOf = (days: number) => (days <= 30 ? 0 : days <= 60 ? 1 : days <= 90 ? 2 : days <= 180 ? 3 : 4);
/** Provision rates by age bucket for doubtful debts. */
export const PROVISION_RATE = [0, 0, 0.1, 0.25, 0.5];

/* ------------------------------------------------------------------ */
/* Receivables                                                         */
/* ------------------------------------------------------------------ */
export interface OpenItem {
  id: string;
  date: string;
  due: string;
  amount: number;
  open: number;
  ref: string;
}
/** Open invoices per customer; anything the invoices don't explain is an older balance carried forward. */
export function customerOpenItems(db: Pick<DbState, "orders" | "customers">, customerId: string): OpenItem[] {
  const c = db.customers.find((x) => x.id === customerId);
  if (!c) return [];
  const terms = c.paymentDays ?? 15;
  const inv = db.orders.filter((o) => o.customerId === customerId && o.status === "invoiced" && o.paid < o.total).sort((a, b) => a.date.localeCompare(b.date));
  const items: OpenItem[] = inv.map((o) => ({ id: o.id, date: o.date, due: addDays(o.date, terms), amount: o.total, open: o.total - o.paid, ref: o.invoiceNo ?? o.id }));
  const explained = items.reduce((a, x) => a + x.open, 0);
  const rest = Math.round(c.receivable - explained);
  if (rest > 0) items.unshift({ id: `BF-${c.id}`, date: addDays(DETAIL_START, -20), due: addDays(DETAIL_START, -20 + terms), amount: rest, open: rest, ref: "Balance b/f (before go-live)" });
  return items;
}

export function arAgeing(db: Pick<DbState, "orders" | "customers">) {
  return db.customers
    .map((c) => {
      const items = customerOpenItems(db, c.id);
      const b = [0, 0, 0, 0, 0];
      let overdue = 0;
      for (const x of items) {
        b[bucketOf(daysBetween(x.date, DEMO_TODAY))] += x.open;
        if (x.due < DEMO_TODAY) overdue += x.open;
      }
      const provision = b.reduce((a, v, i) => a + v * PROVISION_RATE[i], 0);
      return { c, items, b, total: b.reduce((a, v) => a + v, 0), overdue, provision: Math.round(provision) };
    })
    .filter((r) => r.total > 0.5);
}

/** How each receipt was applied: oldest invoices first (same rule the cashier uses). */
export function receiptAllocation(db: Pick<DbState, "orders" | "payments">, customerId: string) {
  const inv = db.orders.filter((o) => o.customerId === customerId && o.status === "invoiced").sort((a, b) => a.date.localeCompare(b.date));
  const pays = db.payments.filter((p) => p.direction === "in" && p.partyKind === "customer" && p.partyId === customerId).sort((a, b) => a.date.localeCompare(b.date));
  const paidSoFar = new Map<string, number>(inv.map((o) => [o.id, 0]));
  const target = new Map(inv.map((o) => [o.id, o.paid]));
  const out: { p: Payment; alloc: { orderId: string; amount: number }[]; onAccount: number }[] = [];
  for (const p of pays) {
    let left = p.amount;
    const alloc: { orderId: string; amount: number }[] = [];
    for (const o of inv) {
      if (left <= 0) break;
      if (o.date > p.date) continue;
      const room = (target.get(o.id) ?? 0) - (paidSoFar.get(o.id) ?? 0);
      if (room <= 0) continue;
      const take = Math.min(room, left);
      alloc.push({ orderId: o.id, amount: take });
      paidSoFar.set(o.id, (paidSoFar.get(o.id) ?? 0) + take);
      left -= take;
    }
    out.push({ p, alloc, onAccount: Math.round(left) });
  }
  return out.reverse();
}

/* ------------------------------------------------------------------ */
/* Payables                                                            */
/* ------------------------------------------------------------------ */
export function supplierBills(db: Pick<DbState, "receipts" | "suppliers" | "agreements">) {
  return db.receipts
    .filter((r) => r.status === "accepted")
    .map((r) => {
      const ag = db.agreements.find((a) => a.supplierId === r.supplierId && a.status === "active");
      const days = ag?.paymentDays ?? 3;
      return { r, s: db.suppliers.find((x) => x.id === r.supplierId)!, due: addDays(r.date, days), net: r.amount - r.advanceDeducted };
    })
    .sort((a, b) => a.due.localeCompare(b.due));
}

export function apAgeing(db: Pick<DbState, "receipts" | "suppliers" | "agreements">) {
  const bills = supplierBills(db);
  return db.suppliers
    .map((s) => {
      const mine = bills.filter((x) => x.s.id === s.id);
      const b = [0, 0, 0, 0, 0];
      for (const x of mine) b[bucketOf(daysBetween(x.r.date, DEMO_TODAY))] += x.net;
      const explained = mine.reduce((a, x) => a + x.net, 0);
      const bf = Math.round(s.payable - explained);
      if (bf > 0) b[2] += bf;
      return { s, bills: mine, b, bf, total: b.reduce((a, v) => a + v, 0), overdue: mine.filter((x) => x.due < DEMO_TODAY).reduce((a, x) => a + x.net, 0) + Math.max(0, bf) };
    })
    .filter((x) => x.total > 0.5);
}

/* ------------------------------------------------------------------ */
/* Bank statement (simulated feed) & reconciliation                    */
/* ------------------------------------------------------------------ */
export interface StmtLine {
  id: string;
  date: string;
  desc: string;
  amount: number; // + credit to us, − debit
  bookRef?: string; // matching journal id
  bankOnly?: boolean;
}
function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}
/** What the bank's statement shows for the current account over the last 30 days. */
export function bankStatement(L: Ledger, account = "1120"): StmtLine[] {
  const from = addDays(DEMO_TODAY, -30);
  const out: StmtLine[] = [];
  for (const j of L.journals) {
    if (j.date < from || j.type === "OB") continue;
    for (const l of j.lines) {
      if (l.account !== account) continue;
      const amt = l.dr - l.cr;
      const h = hash(j.id);
      const cheque = j.narration.toLowerCase().includes("cheque") || j.ref.startsWith("CHQ");
      const lag = amt > 0 && cheque ? 2 : h % 3 === 0 ? 1 : 0;
      const date = addDays(j.date, lag);
      // recent outgoing cheques not yet presented; recent cheque deposits not yet credited
      if (date > DEMO_TODAY || (amt < 0 && j.date >= addDays(DEMO_TODAY, -2) && h % 4 === 0)) continue;
      out.push({ id: `BS-${j.id}`, date, desc: j.narration.slice(0, 60), amount: amt, bookRef: j.id });
    }
  }
  // items only the bank knows about
  const m = DEMO_TODAY.slice(0, 7);
  out.push({ id: `BS-CHG-${m}`, date: `${m}-25`, desc: "SMS alert & account maintenance charge", amount: -1150, bankOnly: true });
  out.push({ id: `BS-EXC-${m}`, date: `${m}-26`, desc: "Excise duty (balance slab)", amount: -3000, bankOnly: true });
  out.push({ id: `BS-RTGS-${m}`, date: addDays(DEMO_TODAY, -3), desc: "RTGS charges", amount: -460, bankOnly: true });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/* ------------------------------------------------------------------ */
/* Cash flow forecast                                                  */
/* ------------------------------------------------------------------ */
export function cashForecast(db: DbState, days = 30) {
  const start = db.balances.cash + db.balances.bank + db.balances.bkash + db.balances.nagad + (db.bankExtra?.AC3 ?? 0) + (db.bankExtra?.AC7 ?? 0);
  const ccRoom = db.loan.ccLimit - db.loan.outstanding;
  const since = addDays(DEMO_TODAY, -30);
  const avgPaddy = db.receipts.filter((r) => r.date >= since && r.status !== "weighed").reduce((a, r) => a + r.amount, 0) / 30;
  const avgCashSales = db.payments.filter((p) => p.direction === "in" && p.date >= since && (p.method === "cash" || p.method === "bkash")).reduce((a, p) => a + p.amount, 0) / 30;
  const avgWages = db.expenses.filter((e) => e.head === "wages" && e.date >= since).reduce((a, e) => a + e.amount, 0) / 30;
  const opex = db.expenses.filter((e) => e.date >= since && !["salary", "electricity", "interest", "wages"].includes(e.head)).reduce((a, e) => a + e.amount, 0) / 30;
  const open = arAgeing(db).flatMap((r) => r.items);
  const bills = supplierBills(db);
  const rows: { date: string; inflow: number; outflow: number; close: number; notes: string[] }[] = [];
  let bal = start;
  for (let i = 1; i <= days; i++) {
    const d = addDays(DEMO_TODAY, i);
    const notes: string[] = [];
    // customers pay on due date (older dues spread over the month)
    let inflow = open.filter((x) => (x.due < DEMO_TODAY ? addDays(DEMO_TODAY, 1 + (hash(x.id) % 20)) : x.due) === d).reduce((a, x) => a + x.open * 0.85, 0);
    inflow += db.cheques.filter((c) => c.kind === "received" && c.status === "pending" && c.dueDate === d).reduce((a, c) => a + c.amount, 0);
    const isFri = new Date(d + "T00:00:00Z").getUTCDay() === 5;
    if (!isFri) inflow += avgCashSales;
    let outflow = bills.filter((x) => (x.due < DEMO_TODAY ? addDays(DEMO_TODAY, 1) : x.due) === d).reduce((a, x) => a + x.net, 0);
    if (!isFri) outflow += avgPaddy * 0.8 + avgWages + opex;
    if (d.slice(8) === "05") {
      outflow += 1_480_000 + 2_700_000 + Math.round((db.loan.outstanding * db.loan.rate) / 1200);
      notes.push("Salary, electricity bill and CC interest");
    }
    outflow += db.cheques.filter((c) => c.kind === "issued" && c.status === "pending" && c.dueDate === d).reduce((a, c) => a + c.amount, 0);
    bal += inflow - outflow;
    rows.push({ date: d, inflow: Math.round(inflow), outflow: Math.round(outflow), close: Math.round(bal), notes });
  }
  return { start, ccRoom, rows, low: Math.min(...rows.map((r) => r.close)) };
}

/* ------------------------------------------------------------------ */
/* Budgets                                                             */
/* ------------------------------------------------------------------ */
export const FY_MONTHS = Array.from({ length: 12 }, (_, i) => {
  const d = new Date(Date.UTC(Number(FY_START.slice(0, 4)), 6 + i, 1));
  return d.toISOString().slice(0, 7);
});

/** Actual for a budget line, by month (null where the books don't hold the month). */
export function budgetActual(db: DbState, L: Ledger, b: Budget): (number | null)[] {
  const stats = dailyStats(db);
  return FY_MONTHS.map((m) => {
    if (m > DEMO_TODAY.slice(0, 7)) return null;
    const st = stats.filter((s) => s.date.startsWith(m));
    if (b.kind === "sales") return b.unit === "t" ? st.reduce((a, s) => a + s.salesKg, 0) / 1000 : st.reduce((a, s) => a + s.salesValue + s.byproductSales, 0);
    if (b.kind === "production") return st.reduce((a, s) => a + s.paddyMilledKg, 0) / 1000;
    if (b.kind === "procurement") return b.unit === "t" ? st.reduce((a, s) => a + s.paddyInKg, 0) / 1000 : st.reduce((a, s) => a + s.paddyCost, 0);
    if (m < L.journals.find((j) => j.type !== "OB")!.date.slice(0, 7)) return null; // expenses only since go-live
    let v = 0;
    for (const j of L.journals) {
      if (!j.date.startsWith(m) || j.type === "OB") continue;
      for (const l of j.lines) if ((b.kind === "expense" && l.account === b.head) || (b.kind === "department" && l.cc === b.head && l.account >= "5000")) v += l.dr - l.cr;
    }
    return v;
  });
}

/* ------------------------------------------------------------------ */
/* Seed: budgets & tax records                                         */
/* ------------------------------------------------------------------ */
export function buildFinanceSeed(db: DbState): { budgets: Budget[]; taxRecords: TaxRecord[] } {
  const r = rng(5150);
  const season = [0.9, 0.85, 0.8, 0.95, 1.2, 1.25, 1.15, 0.95, 0.9, 1.0, 1.1, 0.95]; // Jul–Jun: Aman harvest Nov–Jan
  const spread = (annual: number, f = season) => f.map((x) => Math.round((annual / 12) * x));
  const stats = dailyStats(db);
  const daysN = stats.length || 1;
  const salesYr = (stats.reduce((a, s) => a + s.salesValue + s.byproductSales, 0) / daysN) * 365 * 1.04;
  const salesT = (stats.reduce((a, s) => a + s.salesKg, 0) / daysN) * 365 / 1000;
  const milledT = (stats.reduce((a, s) => a + s.paddyMilledKg, 0) / daysN) * 365 / 1000;
  const boughtT = (stats.reduce((a, s) => a + s.paddyInKg, 0) / daysN) * 365 / 1000;
  const boughtV = (stats.reduce((a, s) => a + s.paddyCost, 0) / daysN) * 365;
  const exp = (head: Expense["head"]) => (db.expenses.filter((e) => e.head === head).reduce((a, e) => a + e.amount, 0) / 60) * 365;
  const fy = FY_LABEL;
  const mk = (id: string, kind: Budget["kind"], head: string, label: string, unit: Budget["unit"], monthly: number[], status: Budget["status"] = "approved", by: Role = "accountant"): Budget => ({ id, fy, kind, head, label, unit, monthly, status, by, approvedBy: status === "approved" ? "owner" : undefined, version: 1 });
  const flat = new Array(12).fill(1);
  const budgets: Budget[] = [
    mk("BG-S1", "sales", "sales-value", "Sales revenue (rice + by-products)", "tk", spread(salesYr)),
    mk("BG-S2", "sales", "sales-qty", "Rice sales quantity", "t", spread(salesT * 1.03)),
    mk("BG-P1", "production", "milled", "Paddy milled", "t", spread(milledT * 1.02)),
    mk("BG-R1", "procurement", "paddy-qty", "Paddy purchase quantity", "t", spread(boughtT)),
    mk("BG-R2", "procurement", "paddy-value", "Paddy purchase value", "tk", spread(boughtV * 0.98)),
    mk("BG-E1", "expense", "6200", "Electricity", "tk", spread(exp("electricity") * 0.95)),
    mk("BG-E2", "expense", "6110", "Labour wages", "tk", spread(exp("wages"))),
    mk("BG-E3", "expense", "6100", "Staff salary", "tk", spread(exp("salary"), flat)),
    mk("BG-E4", "expense", "6300", "Repairs & maintenance", "tk", spread(Math.max(1_200_000, exp("maintenance") * 1.2), flat)),
    mk("BG-E5", "expense", "7100", "Interest on CC loan", "tk", spread(exp("interest") * 0.9)),
    mk("BG-E6", "expense", "6700", "Dealer commission & incentives", "tk", spread(3_600_000)),
    mk("BG-D1", "department", "CC-100", "Production department", "tk", spread((exp("electricity") + exp("wages") + exp("diesel")) * 0.97)),
    mk("BG-D2", "department", "CC-140", "Maintenance department", "tk", spread(1_500_000, flat)),
    mk("BG-D3", "department", "CC-400", "Admin & HR", "tk", spread(exp("salary") + 21_000_000 + 600_000, flat)),
    { ...mk("BG-D4", "department", "CC-140", "Maintenance (revised: boiler re-tubing)", "tk", spread(2_400_000, flat), "submitted", "manager"), version: 2, note: "Boiler tubes due for replacement before Boro season" },
  ];
  // tax: VDS on service bills, VAT on spares, TDS on salary, AIT deducted by government buyers
  const taxRecords: TaxRecord[] = [];
  let n = 0;
  const rec = (t: Omit<TaxRecord, "id">) => taxRecords.push({ ...t, id: `TX-${String(++n).padStart(4, "0")}` });
  for (const e of db.expenses) {
    const period = e.date.slice(0, 7);
    const deposited = period < DEMO_TODAY.slice(0, 7);
    const ch = deposited ? { challanNo: `TR-${period.replace("-", "")}-${r.int(1000, 9999)}`, depositedOn: `${addDays(period + "-28", 10).slice(0, 7)}-1${r.int(0, 4)}` } : {};
    if (e.head === "maintenance" || e.head === "transport") {
      const base = Math.round(e.amount / 1.15);
      rec({ date: e.date, kind: "VAT-in", party: e.head === "maintenance" ? "Spares & service suppliers" : "Transport contractor", ref: e.id, base, rate: 15, amount: e.amount - base, period });
      rec({ date: e.date, kind: "VDS", party: e.head === "maintenance" ? "Maintenance contractor" : "Transport contractor", ref: e.id, base, rate: 7.5, amount: Math.round(base * 0.075), period, ...ch });
    }
    if (e.head === "salary") rec({ date: e.date, kind: "TDS", party: "Staff (salaries above threshold)", ref: e.id, base: e.amount, rate: 3, amount: Math.round(e.amount * 0.03), period, ...ch });
  }
  // government buyers deduct AIT from each bill they settle and deposit it for us
  for (const g of db.govContracts) {
    if (!g.received) continue;
    const parts = 3;
    for (let k = 0; k < parts; k++) {
      const date = addDays(DEMO_TODAY, -10 - k * 17);
      const base = Math.round(g.received / parts / 0.98);
      rec({ date, kind: "AIT", party: g.office, ref: g.ref, base, rate: 2, amount: Math.round(base * 0.02), period: date.slice(0, 7), challanNo: `Buyer challan ${r.int(10000, 99999)}`, depositedOn: date });
    }
  }
  for (const o of db.orders.filter((x) => x.status === "invoiced" && x.date >= addDays(DEMO_TODAY, -60))) {
    rec({ date: o.date, kind: "VAT-out", party: db.customers.find((c) => c.id === o.customerId)?.name ?? o.customerId, ref: o.invoiceNo ?? o.id, base: o.total, rate: 0, amount: 0, period: o.date.slice(0, 7) });
  }
  return { budgets, taxRecords: taxRecords.sort((a, b) => b.date.localeCompare(a.date)) };
}

/** Pre-tax profit forecast for the year: actual so far plus budget for the rest. */
export function fyForecast(db: DbState, L: Ledger) {
  const sales = db.budgets.find((b) => b.id === "BG-S1");
  const now = DEMO_TODAY.slice(0, 7);
  const p = pnl(L, FY_START, DEMO_TODAY);
  const done = FY_MONTHS.filter((m) => m <= now).length;
  const salesActual = dailyStats(db).filter((s) => s.date >= FY_START).reduce((a, s) => a + s.salesValue + s.byproductSales, 0);
  const salesRest = sales ? sales.monthly.slice(done).reduce((a, v) => a + v, 0) : 0;
  const marginPct = p.revenue ? p.gross / p.revenue : 0.09;
  const overheadPerMonth = (p.prodOh + p.selling + p.admin + p.finance) / Math.max(1, daysBetween(L.journals[1]?.date ?? FY_START, DEMO_TODAY) / 30);
  const rest = 12 - done;
  return { salesActual, salesRest, salesFY: salesActual + salesRest, marginPct, grossFY: (salesActual + salesRest) * marginPct, overheadFY: overheadPerMonth * 12, pbtFY: (salesActual + salesRest) * marginPct - overheadPerMonth * 12, rest };
}

