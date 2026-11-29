"use client";

import { ageing, batchEconomics, dailyStats, monthly } from "@/lib/calc";
import { DEMO_TODAY, KG_PER_MAUND } from "@/lib/config";
import { BYPRODUCT_RATES, itemLabel, itemRate, priceFactor } from "@/lib/domain";
import type { DbState } from "@/lib/seed";
import { addDays, daysBetween, monthLabel } from "@/lib/util";
import { EXPENSE_HEAD_LABEL, type ReportData, type RRow, adjustedPL, partyName, voucherNo } from "./finance-common";

export type ReportGroup = "Procurement" | "Production" | "Inventory" | "Sales" | "Finance" | "Compliance";
export const REPORT_GROUPS: ReportGroup[] = ["Procurement", "Production", "Inventory", "Sales", "Finance", "Compliance"];

export interface ReportDef {
  id: string;
  group: ReportGroup;
  title: string;
  desc: string;
  period: string;
  build: (db: DbState) => ReportData;
}

const sumBy = (rows: RRow[], keys: string[]) => {
  const t: RRow = {};
  for (const k of keys) t[k] = rows.reduce((a, r) => a + (typeof r[k] === "number" ? (r[k] as number) : 0), 0);
  return t;
};
const varName = (db: DbState, id: string) => db.varieties.find((v) => v.id === id)?.name ?? id;
const custName = (db: DbState, id: string) => db.customers.find((c) => c.id === id)?.name ?? id;
const godownName = (db: DbState, id: string) => db.godowns.find((g) => g.id === id)?.name ?? id;
const last30 = addDays(DEMO_TODAY, -29);
const monthEnd = (ym: string) => addDays(addDays(ym + "-01", 32).slice(0, 7) + "-01", -1);
const completed = (db: DbState) => db.batches.filter((b) => b.status === "completed" && b.out);

export const REPORTS: ReportDef[] = [
  // ---------------- Procurement ----------------
  {
    id: "daily-paddy-intake",
    group: "Procurement",
    title: "Daily Paddy Intake",
    desc: "Trucks, net weight, moisture deductions and paddy bill value per day.",
    period: "Last 30 days",
    build: (db) => {
      const m = new Map<string, RRow>();
      for (const r of db.receipts) {
        if (r.date < last30) continue;
        const cur = m.get(r.date) ?? { date: r.date, trucks: 0, net: 0, ded: 0, acc: 0, md: 0, amount: 0, rate: 0 };
        cur.trucks = (cur.trucks as number) + 1;
        cur.net = (cur.net as number) + r.netKg;
        cur.ded = (cur.ded as number) + r.deductionKg;
        cur.acc = (cur.acc as number) + r.acceptedKg;
        cur.md = (cur.md as number) + r.acceptedKg;
        cur.amount = (cur.amount as number) + r.amount;
        m.set(r.date, cur);
      }
      const rows = [...m.values()].sort((a, b) => String(b.date).localeCompare(String(a.date)));
      for (const r of rows) r.rate = (r.md as number) ? ((r.amount as number) / (r.md as number)) * KG_PER_MAUND : 0;
      const totals: RRow = { date: "Total", ...sumBy(rows, ["trucks", "net", "ded", "acc", "md", "amount"]) };
      totals.rate = (totals.md as number) ? ((totals.amount as number) / (totals.md as number)) * KG_PER_MAUND : 0;
      return {
        cols: [
          { key: "date", header: "Date", type: "date" },
          { key: "trucks", header: "Trucks", type: "num" },
          { key: "net", header: "Net weight", type: "kg" },
          { key: "ded", header: "Deduction", type: "kg" },
          { key: "acc", header: "Accepted", type: "kg" },
          { key: "md", header: "Maund", type: "md" },
          { key: "amount", header: "Bill value", type: "tk" },
          { key: "rate", header: "Avg ৳/md", type: "tk" },
        ],
        rows,
        totals,
      };
    },
  },
  {
    id: "supplier-wise-purchase",
    group: "Procurement",
    title: "Supplier-wise Purchase",
    desc: "Paddy bought per farmer/bepari with average rate, dadon and dues.",
    period: "Last 60 days",
    build: (db) => {
      const rows: RRow[] = db.suppliers
        .map((s) => {
          const rs = db.receipts.filter((r) => r.supplierId === s.id && r.status !== "weighed" && r.status !== "qc_done");
          const acc = rs.reduce((a, r) => a + r.acceptedKg, 0);
          const amount = rs.reduce((a, r) => a + r.amount, 0);
          return { name: s.name, type: s.type, district: s.district, trucks: rs.length, acc, md: acc, amount, rate: acc ? (amount / acc) * KG_PER_MAUND : 0, advance: s.advance, payable: s.payable };
        })
        .filter((r) => r.trucks > 0 || r.advance > 0 || r.payable > 0)
        .sort((a, b) => b.amount - a.amount);
      return {
        cols: [
          { key: "name", header: "Supplier" },
          { key: "type", header: "Type" },
          { key: "district", header: "District" },
          { key: "trucks", header: "Trucks", type: "num" },
          { key: "acc", header: "Accepted", type: "kg" },
          { key: "md", header: "Maund", type: "md" },
          { key: "amount", header: "Purchase value", type: "tk" },
          { key: "rate", header: "Avg ৳/md", type: "tk" },
          { key: "advance", header: "Dadon", type: "tk" },
          { key: "payable", header: "Payable", type: "tk" },
        ],
        rows,
        totals: { name: "Total", ...sumBy(rows, ["trucks", "acc", "md", "amount", "advance", "payable"]) },
      };
    },
  },
  {
    id: "moisture-deduction",
    group: "Procurement",
    title: "Moisture & Deduction Analysis",
    desc: "Average moisture and weight deducted by variety (14% standard basis).",
    period: "Last 60 days",
    build: (db) => {
      const m = new Map<string, { n: number; net: number; ded: number; moist: number; high: number }>();
      for (const r of db.receipts) {
        if (r.status === "weighed") continue;
        const cur = m.get(r.varietyId) ?? { n: 0, net: 0, ded: 0, moist: 0, high: 0 };
        cur.n++;
        cur.net += r.netKg;
        cur.ded += r.deductionKg;
        cur.moist += r.moisture;
        if (r.moisture > 17) cur.high++;
        m.set(r.varietyId, cur);
      }
      const rows: RRow[] = [...m.entries()]
        .map(([v, x]) => ({ variety: varName(db, v), n: x.n, moist: x.moist / x.n, net: x.net, ded: x.ded, dedPct: (x.ded / x.net) * 100, high: x.high, value: (x.ded / KG_PER_MAUND) * (db.varieties.find((y) => y.id === v)?.paddyRate ?? 0) * priceFactor(DEMO_TODAY) }))
        .sort((a, b) => b.net - a.net);
      return {
        cols: [
          { key: "variety", header: "Variety" },
          { key: "n", header: "Trucks", type: "num" },
          { key: "moist", header: "Avg moisture", type: "pct" },
          { key: "high", header: "Trucks >17%", type: "num" },
          { key: "net", header: "Net weight", type: "kg" },
          { key: "ded", header: "Deducted", type: "kg" },
          { key: "dedPct", header: "Deduction %", type: "pct" },
          { key: "value", header: "Value saved", type: "tk" },
        ],
        rows,
        totals: { variety: "Total", ...sumBy(rows, ["n", "high", "net", "ded", "value"]) },
      };
    },
  },
  {
    id: "dadon-outstanding",
    group: "Procurement",
    title: "Dadon (Advance) Outstanding",
    desc: "Advances given to beparis against paddy commitments, still to be adjusted.",
    period: "As on date",
    build: (db) => {
      const rows: RRow[] = db.suppliers
        .filter((s) => s.advance > 0)
        .map((s) => {
          const lastAdv = db.payments.filter((p) => p.partyKind === "supplier" && p.partyId === s.id && p.ref === "DADON").map((p) => p.date).sort().at(-1) ?? "";
          return { name: s.name, type: s.type, district: s.district, phone: s.phone, last: lastAdv, days: lastAdv ? daysBetween(lastAdv, DEMO_TODAY) : 0, advance: s.advance };
        })
        .sort((a, b) => b.advance - a.advance);
      return {
        cols: [
          { key: "name", header: "Supplier" },
          { key: "type", header: "Type" },
          { key: "district", header: "District" },
          { key: "phone", header: "Phone" },
          { key: "last", header: "Last advance", type: "date" },
          { key: "days", header: "Days", type: "num" },
          { key: "advance", header: "Outstanding", type: "tk" },
        ],
        rows,
        totals: { name: "Total", ...sumBy(rows, ["advance"]) },
      };
    },
  },
  // ---------------- Production ----------------
  {
    id: "batch-yield",
    group: "Production",
    title: "Batch Yield Report",
    desc: "Head rice, broken, bran and husk out-turn per batch against variety standard.",
    period: "Last 60 days",
    build: (db) => {
      const rows: RRow[] = completed(db)
        .map((b) => {
          const v = db.varieties.find((x) => x.id === b.varietyId)!;
          const std = (v.yieldRice - (b.process === "atap" ? 0.01 : 0)) * 100;
          const y = (b.out!.rice / b.paddyKg) * 100;
          return { id: b.id, date: b.completedAt ?? b.date, variety: v.name, process: b.process, shift: b.shift, paddy: b.paddyKg, rice: b.out!.rice, broken: b.out!.broken, bran: b.out!.bran, yield: y, std, varPct: y - std, flag: b.flagged ? "Low yield" : "" };
        })
        .sort((a, b) => b.date.localeCompare(a.date));
      const totals: RRow = { id: "Total", ...sumBy(rows, ["paddy", "rice", "broken", "bran"]) };
      totals.yield = (totals.paddy as number) ? ((totals.rice as number) / (totals.paddy as number)) * 100 : 0;
      return {
        cols: [
          { key: "id", header: "Batch" },
          { key: "date", header: "Completed", type: "date" },
          { key: "variety", header: "Variety" },
          { key: "process", header: "Process" },
          { key: "shift", header: "Shift" },
          { key: "paddy", header: "Paddy", type: "kg" },
          { key: "rice", header: "Head rice", type: "kg" },
          { key: "broken", header: "Broken", type: "kg" },
          { key: "bran", header: "Bran", type: "kg" },
          { key: "yield", header: "Yield", type: "pct" },
          { key: "std", header: "Standard", type: "pct" },
          { key: "varPct", header: "Variance", type: "pct" },
          { key: "flag", header: "Flag" },
        ],
        rows,
        totals,
      };
    },
  },
  {
    id: "variety-margin",
    group: "Production",
    title: "Variety-wise Margin",
    desc: "Revenue, full cost and profit by variety from completed batches.",
    period: "Last 60 days",
    build: (db) => {
      const m = new Map<string, { paddy: number; rice: number; revenue: number; cost: number; profit: number; revBy: number; n: number }>();
      for (const b of completed(db)) {
        const e = batchEconomics(db, b.id);
        if (!e) continue;
        const cur = m.get(b.varietyId) ?? { paddy: 0, rice: 0, revenue: 0, cost: 0, profit: 0, revBy: 0, n: 0 };
        cur.n++;
        cur.paddy += b.paddyKg;
        cur.rice += b.out!.rice;
        cur.revenue += e.revenue;
        cur.revBy += e.revBy;
        cur.cost += e.cost;
        cur.profit += e.profit;
        m.set(b.varietyId, cur);
      }
      const rows: RRow[] = [...m.entries()]
        .map(([v, x]) => ({ variety: varName(db, v), n: x.n, paddy: x.paddy, rice: x.rice, yield: (x.rice / x.paddy) * 100, revenue: x.revenue, cost: x.cost, profit: x.profit, margin: (x.profit / x.revenue) * 100, perMd: (x.profit / x.paddy) * KG_PER_MAUND, cpk: (x.cost - x.revBy) / x.rice }))
        .sort((a, b) => b.profit - a.profit);
      const totals: RRow = { variety: "Total", ...sumBy(rows, ["n", "paddy", "rice", "revenue", "cost", "profit"]) };
      totals.margin = ((totals.profit as number) / Math.max(1, totals.revenue as number)) * 100;
      totals.perMd = ((totals.profit as number) / Math.max(1, totals.paddy as number)) * KG_PER_MAUND;
      return {
        cols: [
          { key: "variety", header: "Variety" },
          { key: "n", header: "Batches", type: "num" },
          { key: "paddy", header: "Paddy", type: "kg" },
          { key: "rice", header: "Rice", type: "kg" },
          { key: "yield", header: "Yield", type: "pct" },
          { key: "revenue", header: "Revenue", type: "tk" },
          { key: "cost", header: "Total cost", type: "tk" },
          { key: "profit", header: "Profit", type: "tk" },
          { key: "margin", header: "Margin", type: "pct" },
          { key: "perMd", header: "Profit ৳/md", type: "tk" },
          { key: "cpk", header: "Net cost ৳/kg rice", type: "tk" },
        ],
        rows,
        totals,
      };
    },
  },
  {
    id: "energy-per-ton",
    group: "Production",
    title: "Energy & Fuel per Tonne",
    desc: "Electricity, generator diesel and boiler husk consumed per tonne of paddy.",
    period: "Last 60 days",
    build: (db) => {
      const rows: RRow[] = completed(db)
        .map((b) => {
          const e = batchEconomics(db, b.id)!;
          const t = b.paddyKg / 1000;
          return { id: b.id, date: b.completedAt ?? b.date, variety: varName(db, b.varietyId), paddy: b.paddyKg, kwh: b.kwh ?? 0, kwht: (b.kwh ?? 0) / t, diesel: b.dieselL ?? 0, husk: b.huskFuelKg ?? 0, cost: e.power + e.diesel, costT: e.energyPerTon };
        })
        .sort((a, b) => b.date.localeCompare(a.date));
      const totals: RRow = { id: "Total", ...sumBy(rows, ["paddy", "kwh", "diesel", "husk", "cost"]) };
      totals.kwht = (totals.kwh as number) / Math.max(1, (totals.paddy as number) / 1000);
      totals.costT = (totals.cost as number) / Math.max(1, (totals.paddy as number) / 1000);
      return {
        cols: [
          { key: "id", header: "Batch" },
          { key: "date", header: "Date", type: "date" },
          { key: "variety", header: "Variety" },
          { key: "paddy", header: "Paddy", type: "kg" },
          { key: "kwh", header: "kWh", type: "num" },
          { key: "kwht", header: "kWh / t", type: "num" },
          { key: "diesel", header: "Diesel (L)", type: "num" },
          { key: "husk", header: "Husk fuel", type: "kg" },
          { key: "cost", header: "Energy cost", type: "tk" },
          { key: "costT", header: "৳ / t", type: "tk" },
        ],
        rows,
        totals,
      };
    },
  },
  {
    id: "shift-production",
    group: "Production",
    title: "Shift-wise Production",
    desc: "Shift A vs Shift B throughput, yield and flagged batches.",
    period: "Last 60 days",
    build: (db) => {
      const rows: RRow[] = (["A", "B"] as const).map((s) => {
        const bs = completed(db).filter((b) => b.shift === s);
        const paddy = bs.reduce((a, b) => a + b.paddyKg, 0);
        const rice = bs.reduce((a, b) => a + b.out!.rice, 0);
        return { shift: `Shift ${s}`, sup: bs[0]?.supervisor ?? "", n: bs.length, paddy, rice, yield: paddy ? (rice / paddy) * 100 : 0, flagged: bs.filter((b) => b.flagged).length, kwh: bs.reduce((a, b) => a + (b.kwh ?? 0), 0) };
      });
      return {
        cols: [
          { key: "shift", header: "Shift" },
          { key: "sup", header: "Supervisor" },
          { key: "n", header: "Batches", type: "num" },
          { key: "paddy", header: "Paddy milled", type: "kg" },
          { key: "rice", header: "Rice out", type: "kg" },
          { key: "yield", header: "Yield", type: "pct" },
          { key: "flagged", header: "Flagged", type: "num" },
          { key: "kwh", header: "kWh", type: "num" },
        ],
        rows,
      };
    },
  },
  // ---------------- Inventory ----------------
  {
    id: "stock-by-godown",
    group: "Inventory",
    title: "Stock Position by Godown",
    desc: "Closing stock per godown and item with quantity in kg, maund and value.",
    period: "As on date",
    build: (db) => {
      const f = priceFactor(DEMO_TODAY);
      const rows: RRow[] = Object.entries(db.stock)
        .filter(([, v]) => v > 0)
        .map(([k, v]) => {
          const [g, item] = k.split("|");
          const rate = item.startsWith("bag:") ? 0 : itemRate(item, db.varieties, f);
          return { godown: godownName(db, g), gid: g, item: itemLabel(item, db.varieties), kg: item.startsWith("bag:") ? 0 : v, md: item.startsWith("bag:") ? 0 : v, rate, value: item.startsWith("bag:") ? 0 : v * rate };
        })
        .filter((r) => (r.kg as number) > 0)
        .sort((a, b) => String(a.gid).localeCompare(String(b.gid)) || (b.value as number) - (a.value as number));
      return {
        cols: [
          { key: "godown", header: "Godown" },
          { key: "item", header: "Item" },
          { key: "kg", header: "Quantity", type: "kg" },
          { key: "md", header: "Maund", type: "md" },
          { key: "rate", header: "Rate ৳/kg", type: "tk" },
          { key: "value", header: "Value", type: "tk" },
        ],
        rows,
        totals: { godown: "Total", ...sumBy(rows, ["kg", "md", "value"]) },
        note: "Paddy at current purchase rate, rice at current wholesale rate, by-products at yard rate.",
      };
    },
  },
  {
    id: "stock-movement",
    group: "Inventory",
    title: "Stock Movement Register",
    desc: "Every receipt, issue to production, output and dispatch in the last 7 days.",
    period: "Last 7 days",
    build: (db) => {
      const from = addDays(DEMO_TODAY, -6);
      const rows: RRow[] = db.moves
        .filter((m) => m.date >= from && m.ref !== "OPENING")
        .map((m) => ({ date: m.date, ref: m.ref, godown: m.godownId, item: itemLabel(m.item, db.varieties), inKg: m.kg > 0 ? m.kg : 0, outKg: m.kg < 0 ? -m.kg : 0, note: m.note }))
        .sort((a, b) => String(b.date).localeCompare(String(a.date)));
      return {
        cols: [
          { key: "date", header: "Date", type: "date" },
          { key: "ref", header: "Ref" },
          { key: "godown", header: "Godown" },
          { key: "item", header: "Item" },
          { key: "inKg", header: "In", type: "kg" },
          { key: "outKg", header: "Out", type: "kg" },
          { key: "note", header: "Narration" },
        ],
        rows,
        totals: { date: "Total", ...sumBy(rows, ["inKg", "outKg"]) },
      };
    },
  },
  {
    id: "bag-reconciliation",
    group: "Inventory",
    title: "Bag Reconciliation",
    desc: "Jute and branded bags in store and with dealers, against reorder level.",
    period: "As on date",
    build: (db) => {
      const rows: RRow[] = db.bags.map((b) => ({ label: b.label, inStock: b.inStock, withDealers: b.withDealers, total: b.inStock + b.withDealers, min: b.min, rate: b.rate, value: b.inStock * b.rate, status: b.inStock < b.min ? "Reorder" : "OK" }));
      return {
        cols: [
          { key: "label", header: "Bag" },
          { key: "inStock", header: "In store", type: "num" },
          { key: "withDealers", header: "With dealers", type: "num" },
          { key: "total", header: "Total", type: "num" },
          { key: "min", header: "Reorder level", type: "num" },
          { key: "rate", header: "Rate", type: "tk" },
          { key: "value", header: "Store value", type: "tk" },
          { key: "status", header: "Status" },
        ],
        rows,
        totals: { label: "Total", ...sumBy(rows, ["inStock", "withDealers", "total", "value"]) },
      };
    },
  },
  {
    id: "count-variance",
    group: "Inventory",
    title: "Physical Count Variance",
    desc: "System vs physical godown counts with shortage value.",
    period: "Last 60 days",
    build: (db) => {
      const rows: RRow[] = db.stockCounts
        .map((c) => {
          const diff = c.physicalKg - c.systemKg;
          return { date: c.date, godown: godownName(db, c.godownId), item: itemLabel(c.item, db.varieties), sys: c.systemKg, phy: c.physicalKg, diff, value: diff * itemRate(c.item, db.varieties, priceFactor(c.date)), by: c.countedBy };
        })
        .sort((a, b) => b.date.localeCompare(a.date));
      return {
        cols: [
          { key: "date", header: "Date", type: "date" },
          { key: "godown", header: "Godown" },
          { key: "item", header: "Item" },
          { key: "sys", header: "System", type: "kg" },
          { key: "phy", header: "Physical", type: "kg" },
          { key: "diff", header: "Variance", type: "kg" },
          { key: "value", header: "Value", type: "tk" },
          { key: "by", header: "Counted by" },
        ],
        rows,
        totals: { date: "Total", ...sumBy(rows, ["diff", "value"]) },
      };
    },
  },
  // ---------------- Sales ----------------
  {
    id: "sales-register",
    group: "Sales",
    title: "Sales Register",
    desc: "All confirmed, delivered and invoiced orders with challan and invoice numbers.",
    period: "Last 30 days",
    build: (db) => {
      const rows: RRow[] = db.orders
        .filter((o) => o.date >= last30 && o.status !== "cancelled" && o.status !== "pending_approval")
        .map((o) => ({ date: o.date, id: o.id, inv: o.invoiceNo ?? "", challan: o.challanNo ?? "", customer: custName(db, o.customerId), kg: o.lines.reduce((a, l) => a + l.kg, 0), total: o.total, paid: o.paid, due: o.status === "invoiced" ? o.total - o.paid : 0, status: o.status }))
        .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
      return {
        cols: [
          { key: "date", header: "Date", type: "date" },
          { key: "id", header: "Order" },
          { key: "inv", header: "Invoice" },
          { key: "challan", header: "Challan" },
          { key: "customer", header: "Customer" },
          { key: "kg", header: "Quantity", type: "kg" },
          { key: "total", header: "Amount", type: "tk" },
          { key: "paid", header: "Paid", type: "tk" },
          { key: "due", header: "Due", type: "tk" },
          { key: "status", header: "Status" },
        ],
        rows,
        totals: { date: "Total", ...sumBy(rows, ["kg", "total", "paid", "due"]) },
      };
    },
  },
  {
    id: "customer-ledger",
    group: "Sales",
    title: "Customer Ledger Summary",
    desc: "Invoiced, collected and closing balance per customer against credit limit.",
    period: "Last 60 days",
    build: (db) => {
      const rows: RRow[] = db.customers
        .map((c) => {
          const inv = db.orders.filter((o) => o.customerId === c.id && o.status === "invoiced").reduce((a, o) => a + o.total, 0);
          const col = db.payments.filter((p) => p.direction === "in" && p.partyKind === "customer" && p.partyId === c.id).reduce((a, p) => a + p.amount, 0);
          return { name: c.name, type: c.type, district: c.district, opening: c.receivable - inv + col, inv, col, closing: c.receivable, limit: c.creditLimit, util: c.creditLimit ? (c.receivable / c.creditLimit) * 100 : 0 };
        })
        .filter((r) => r.inv || r.col || r.closing)
        .sort((a, b) => b.closing - a.closing);
      return {
        cols: [
          { key: "name", header: "Customer" },
          { key: "type", header: "Type" },
          { key: "district", header: "District" },
          { key: "opening", header: "Opening", type: "tk" },
          { key: "inv", header: "Invoiced", type: "tk" },
          { key: "col", header: "Collected", type: "tk" },
          { key: "closing", header: "Closing", type: "tk" },
          { key: "limit", header: "Credit limit", type: "tk" },
          { key: "util", header: "Utilisation", type: "pct" },
        ],
        rows,
        totals: { name: "Total", ...sumBy(rows, ["opening", "inv", "col", "closing", "limit"]) },
      };
    },
  },
  {
    id: "receivable-ageing",
    group: "Sales",
    title: "Receivable Ageing",
    desc: "Outstanding dues per customer in 0-15 / 16-30 / 31-60 / 61-90 / 90+ day buckets.",
    period: "As on date",
    build: (db) => {
      const rows: RRow[] = ageing(db).map((r) => ({ name: r.customer.name, district: r.customer.district, b1: r.d0_15, b2: r.d16_30, b3: r.d31_60, b4: r.d61_90, b5: r.d90p, total: r.total }));
      return {
        cols: [
          { key: "name", header: "Customer" },
          { key: "district", header: "District" },
          { key: "b1", header: "0-15", type: "tk" },
          { key: "b2", header: "16-30", type: "tk" },
          { key: "b3", header: "31-60", type: "tk" },
          { key: "b4", header: "61-90", type: "tk" },
          { key: "b5", header: "90+", type: "tk" },
          { key: "total", header: "Total", type: "tk" },
        ],
        rows,
        totals: { name: "Total", ...sumBy(rows, ["b1", "b2", "b3", "b4", "b5", "total"]) },
      };
    },
  },
  {
    id: "byproduct-sales",
    group: "Sales",
    title: "By-product Sales",
    desc: "Broken rice (khud), bran (kura) and husk (tush) sold, by item and buyer.",
    period: "Last 60 days",
    build: (db) => {
      const m = new Map<string, { item: string; customer: string; kg: number; value: number; n: number }>();
      for (const o of db.orders) {
        if (o.status === "cancelled" || o.status === "pending_approval") continue;
        for (const l of o.lines) {
          if (!(l.item in BYPRODUCT_RATES)) continue;
          const k = `${l.item}|${o.customerId}`;
          const cur = m.get(k) ?? { item: itemLabel(l.item, db.varieties), customer: custName(db, o.customerId), kg: 0, value: 0, n: 0 };
          cur.kg += l.kg;
          cur.value += l.kg * l.rate;
          cur.n++;
          m.set(k, cur);
        }
      }
      const rows: RRow[] = [...m.values()].map((x) => ({ ...x, rate: x.value / x.kg })).sort((a, b) => a.item.localeCompare(b.item) || b.value - a.value);
      return {
        cols: [
          { key: "item", header: "Item" },
          { key: "customer", header: "Buyer" },
          { key: "n", header: "Orders", type: "num" },
          { key: "kg", header: "Quantity", type: "kg" },
          { key: "rate", header: "Avg ৳/kg", type: "tk" },
          { key: "value", header: "Value", type: "tk" },
        ],
        rows,
        totals: { item: "Total", ...sumBy(rows, ["n", "kg", "value"]) },
      };
    },
  },
  // ---------------- Finance ----------------
  {
    id: "cash-book",
    group: "Finance",
    title: "Cash Book",
    desc: "Cash receipts and payments with voucher numbers.",
    period: "Last 14 days",
    build: (db) => {
      const from = addDays(DEMO_TODAY, -13);
      const rows: RRow[] = [
        ...db.payments
          .filter((p) => p.method === "cash" && p.date >= from)
          .map((p) => ({ date: p.date, v: voucherNo(p.direction === "in" ? "RV" : "PV", p.date, p.id), part: `${partyName(db, p)} (${p.note})`, rec: p.direction === "in" ? p.amount : 0, pay: p.direction === "out" ? p.amount : 0 })),
        ...db.expenses
          .filter((e) => e.method === "cash" && e.date >= from)
          .map((e) => ({ date: e.date, v: voucherNo("CPV", e.date, e.id), part: `${EXPENSE_HEAD_LABEL[e.head]}: ${e.note}`, rec: 0, pay: e.amount })),
      ].sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.v).localeCompare(String(a.v)));
      return {
        cols: [
          { key: "date", header: "Date", type: "date" },
          { key: "v", header: "Voucher" },
          { key: "part", header: "Particulars" },
          { key: "rec", header: "Receipts", type: "tk" },
          { key: "pay", header: "Payments", type: "tk" },
        ],
        rows,
        totals: { date: "Total", ...sumBy(rows, ["rec", "pay"]) },
        note: `Closing cash in hand ৳${Math.round(db.balances.cash).toLocaleString("en-IN")}. Bank-to-cash contra transfers are posted in the bank book.`,
      };
    },
  },
  {
    id: "monthly-pl",
    group: "Finance",
    title: "Monthly P&L Trend",
    desc: "Production, revenue, cost of paddy, processing, overheads, tax and profit after tax by month.",
    period: "6 months",
    build: (db) => {
      const ms = monthly(dailyStats(db));
      const rows: RRow[] = ms.map((m) => {
        const p = adjustedPL(db, m.date + "-01", m.date === DEMO_TODAY.slice(0, 7) ? DEMO_TODAY : monthEnd(m.date));
        return { month: monthLabel(m.date) + (m.date === DEMO_TODAY.slice(0, 7) ? " (MTD)" : ""), milled: m.paddyMilledKg, rice: m.riceOutKg, yield: m.yieldPct, revenue: p.revenue, paddy: p.paddyConsumed, proc: p.processing, stock: p.stockChange, gross: p.gross, oh: p.overheads, pbt: p.pbt, tax: p.tax, net: p.pat, margin: (p.pat / Math.max(1, p.revenue)) * 100 };
      });
      const totals: RRow = { month: "Total", ...sumBy(rows, ["milled", "rice", "revenue", "paddy", "proc", "stock", "gross", "oh", "pbt", "tax", "net"]) };
      totals.yield = ((totals.rice as number) / Math.max(1, totals.milled as number)) * 100;
      totals.margin = ((totals.net as number) / Math.max(1, totals.revenue as number)) * 100;
      return {
        cols: [
          { key: "month", header: "Month" },
          { key: "milled", header: "Paddy milled", type: "kg" },
          { key: "rice", header: "Rice out", type: "kg" },
          { key: "yield", header: "Yield", type: "pct" },
          { key: "revenue", header: "Revenue", type: "tk" },
          { key: "paddy", header: "Paddy consumed", type: "tk" },
          { key: "proc", header: "Processing", type: "tk" },
          { key: "stock", header: "Stock change", type: "tk" },
          { key: "gross", header: "Gross margin", type: "tk" },
          { key: "oh", header: "Overheads & interest", type: "tk" },
          { key: "pbt", header: "Profit before tax", type: "tk" },
          { key: "tax", header: "Income tax", type: "tk" },
          { key: "net", header: "Profit after tax", type: "tk" },
          { key: "margin", header: "Net %", type: "pct" },
        ],
        rows,
        totals,
      };
    },
  },
  {
    id: "expense-by-head",
    group: "Finance",
    title: "Expense by Head",
    desc: "Month-wise expenses for power, salary, wages, diesel, interest and repairs.",
    period: "Last 60 days",
    build: (db) => {
      const months = [...new Set(db.expenses.map((e) => e.date.slice(0, 7)))].sort();
      const heads = [...new Set(db.expenses.map((e) => e.head))];
      const rows: RRow[] = heads.map((h) => {
        const r: RRow = { head: EXPENSE_HEAD_LABEL[h] };
        let tot = 0;
        for (const m of months) {
          const v = db.expenses.filter((e) => e.head === h && e.date.slice(0, 7) === m).reduce((a, e) => a + e.amount, 0);
          r[m] = v;
          tot += v;
        }
        r.total = tot;
        return r;
      }).sort((a, b) => (b.total as number) - (a.total as number));
      return {
        cols: [{ key: "head", header: "Expense head" }, ...months.map((m) => ({ key: m, header: monthLabel(m), type: "tk" as const })), { key: "total", header: "Total", type: "tk" }],
        rows,
        totals: { head: "Total", ...sumBy(rows, [...months, "total"]) },
      };
    },
  },
  {
    id: "cheque-register",
    group: "Finance",
    title: "Cheque Register",
    desc: "Received and issued cheques with bank, due date and clearing status.",
    period: "Last 60 days",
    build: (db) => {
      const rows: RRow[] = [...db.cheques]
        .sort((a, b) => b.dueDate.localeCompare(a.dueDate))
        .map((c) => ({ kind: c.kind === "received" ? "Received" : "Issued", party: c.partyName, bank: c.bank, no: c.chequeNo, issue: c.issueDate, due: c.dueDate, amount: c.amount, status: c.status }));
      return {
        cols: [
          { key: "kind", header: "Type" },
          { key: "party", header: "Party" },
          { key: "bank", header: "Bank" },
          { key: "no", header: "Cheque no" },
          { key: "issue", header: "Issued", type: "date" },
          { key: "due", header: "Due", type: "date" },
          { key: "amount", header: "Amount", type: "tk" },
          { key: "status", header: "Status" },
        ],
        rows,
        totals: { kind: "Total", ...sumBy(rows, ["amount"]) },
      };
    },
  },
  // ---------------- Compliance ----------------
  {
    id: "mushak-6-3-register",
    group: "Compliance",
    title: "Mushak 6.3 Sales Register",
    desc: "Tax invoices issued with VAT. Rice is exempt basic food, so VAT is 0%.",
    period: "Last 30 days",
    build: (db) => {
      const rows: RRow[] = db.orders
        .filter((o) => o.status === "invoiced" && o.date >= last30)
        .map((o) => ({ date: o.date, inv: o.invoiceNo ?? o.id, customer: custName(db, o.customerId), kg: o.lines.reduce((a, l) => a + l.kg, 0), value: o.subtotal, rate: 0, vat: o.vat, total: o.total }))
        .sort((a, b) => b.date.localeCompare(a.date));
      return {
        cols: [
          { key: "date", header: "Date", type: "date" },
          { key: "inv", header: "Invoice (6.3)" },
          { key: "customer", header: "Buyer" },
          { key: "kg", header: "Quantity", type: "kg" },
          { key: "value", header: "Taxable value", type: "tk" },
          { key: "rate", header: "VAT rate", type: "pct" },
          { key: "vat", header: "VAT", type: "tk" },
          { key: "total", header: "Invoice total", type: "tk" },
        ],
        rows,
        totals: { date: "Total", ...sumBy(rows, ["kg", "value", "vat", "total"]) },
        note: "Rice is a VAT-exempt basic food; Mushak 6.3 invoices issued at 0%.",
      };
    },
  },
  {
    id: "licence-validity",
    group: "Compliance",
    title: "Licence Validity",
    desc: "Trade licence, food grain licence, BSTI, fire, environment and boiler certificates.",
    period: "As on date",
    build: (db) => {
      const rows: RRow[] = [...db.licences]
        .sort((a, b) => a.expiry.localeCompare(b.expiry))
        .map((l) => {
          const d = daysBetween(DEMO_TODAY, l.expiry);
          return { name: l.name, authority: l.authority, number: l.number, expiry: l.expiry, days: d, status: d < 0 ? "Expired" : d <= 45 ? "Renew soon" : "Valid" };
        });
      return {
        cols: [
          { key: "name", header: "Licence" },
          { key: "authority", header: "Authority" },
          { key: "number", header: "Number" },
          { key: "expiry", header: "Expiry", type: "date" },
          { key: "days", header: "Days left", type: "num" },
          { key: "status", header: "Status" },
        ],
        rows,
      };
    },
  },
  {
    id: "government-supply",
    group: "Compliance",
    title: "Government Supply (Procurement Contracts)",
    desc: "Quota, delivered quantity, billing and receipts against food directorate contracts.",
    period: "Current season",
    build: (db) => {
      const rows: RRow[] = db.govContracts.map((g) => ({ ref: g.ref, office: g.office, season: g.season, quota: g.quotaKg, delivered: g.deliveredKg, pct: (g.deliveredKg / g.quotaKg) * 100, rate: g.rate, billed: g.billed, received: g.received, due: g.billed - g.received }));
      return {
        cols: [
          { key: "ref", header: "Contract" },
          { key: "office", header: "Office" },
          { key: "season", header: "Season" },
          { key: "quota", header: "Quota", type: "kg" },
          { key: "delivered", header: "Delivered", type: "kg" },
          { key: "pct", header: "Done", type: "pct" },
          { key: "rate", header: "Rate ৳/kg", type: "tk" },
          { key: "billed", header: "Billed", type: "tk" },
          { key: "received", header: "Received", type: "tk" },
          { key: "due", header: "Due", type: "tk" },
        ],
        rows,
        totals: { ref: "Total", ...sumBy(rows, ["quota", "delivered", "billed", "received", "due"]) },
      };
    },
  },
];

