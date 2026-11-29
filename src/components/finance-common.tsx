"use client";

import type { ReactNode } from "react";
import { dailyStats, periodPL } from "@/lib/calc";
import { TAX_RATE } from "@/lib/config";
import type { DbState } from "@/lib/seed";
import type { Expense, PayMethod, Payment } from "@/lib/types";
import { cn, fmtDate, kg, maund, num, pct, tk } from "@/lib/util";

// ---------- labels ----------
export const METHOD_LABEL: Record<PayMethod, string> = {
  cash: "Cash",
  bank: "Bank",
  bkash: "bKash",
  nagad: "Nagad",
  cheque: "Cheque",
};

/** Ledger account that a payment method books into. */
export const METHOD_ACCOUNT: Record<PayMethod, string> = {
  cash: "Cash in Hand",
  bank: "Bank (IBBL Current)",
  bkash: "bKash Merchant",
  nagad: "Nagad Merchant",
  cheque: "Bank (Cheque)",
};

export const EXPENSE_HEAD_LABEL: Record<Expense["head"], string> = {
  electricity: "Electricity (PDB)",
  diesel: "Generator diesel",
  salary: "Staff salary",
  wages: "Labour wages (hazira)",
  maintenance: "Repairs & maintenance",
  transport: "Transport & freight",
  bags: "Bags & packaging",
  interest: "CC loan interest",
  office: "Office & admin",
  licence: "Licence & fees",
};

export function partyName(db: Pick<DbState, "customers" | "suppliers" | "brokers" | "employees">, p: Payment): string {
  if (p.partyKind === "customer") return db.customers.find((c) => c.id === p.partyId)?.name ?? p.partyId;
  if (p.partyKind === "supplier") return db.suppliers.find((c) => c.id === p.partyId)?.name ?? p.partyId;
  if (p.partyKind === "broker") return db.brokers.find((c) => c.id === p.partyId)?.name ?? p.partyId;
  if (p.partyKind === "employee") return db.employees.find((c) => c.id === p.partyId)?.name ?? p.partyId;
  return p.partyId || "Sundry";
}

const PARTY_LEDGER: Record<Payment["partyKind"], string> = {
  customer: "Customer",
  supplier: "Supplier",
  broker: "Broker (faria)",
  employee: "Employee",
  other: "Sundry",
};

/** Voucher number like RV-2611-15023 (prefix-yymm-serial). */
export function voucherNo(prefix: string, date: string, id: string) {
  const serial = id.replace(/\D/g, "").slice(-5).padStart(5, "0");
  return `${prefix}-${date.slice(2, 4)}${date.slice(5, 7)}-${serial}`;
}

export interface DayBookEntry {
  key: string;
  date: string;
  voucher: string;
  type: "Receipt" | "Payment" | "Expense";
  dr: string;
  cr: string;
  narration: string;
  method: PayMethod;
  amount: number;
  inflow: boolean;
}

/** Payments (in/out) and expenses merged into journal-style entries, newest first. */
export function dayBook(db: Pick<DbState, "payments" | "expenses" | "customers" | "suppliers" | "brokers" | "employees">): DayBookEntry[] {
  const out: DayBookEntry[] = [];
  for (const p of db.payments) {
    const party = `${PARTY_LEDGER[p.partyKind]}: ${partyName(db, p)}`;
    const acct = METHOD_ACCOUNT[p.method];
    const inflow = p.direction === "in";
    out.push({
      key: p.id,
      date: p.date,
      voucher: voucherNo(inflow ? "RV" : "PV", p.date, p.id),
      type: inflow ? "Receipt" : "Payment",
      dr: inflow ? acct : party,
      cr: inflow ? party : acct,
      narration: [p.note, p.ref].filter(Boolean).join(" · "),
      method: p.method,
      amount: p.amount,
      inflow,
    });
  }
  for (const e of db.expenses) {
    out.push({
      key: e.id,
      date: e.date,
      voucher: voucherNo(e.method === "cash" ? "CPV" : "BPV", e.date, e.id),
      type: "Expense",
      dr: `${EXPENSE_HEAD_LABEL[e.head]} A/c`,
      cr: METHOD_ACCOUNT[e.method],
      narration: e.note,
      method: e.method,
      amount: e.amount,
      inflow: false,
    });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || b.voucher.localeCompare(a.voucher));
}

/**
 * periodPL plus the change in finished-rice inventory: rice produced but not yet sold is
 * carried at cost (by-product credit method) instead of being expensed in the period.
 */
export function adjustedPL(db: DbState, from: string, to: string) {
  const p = periodPL(db, from, to);
  const st = dailyStats(db).filter((s) => s.date >= from && s.date <= to);
  const riceOut = st.reduce((a, s) => a + s.riceOutKg, 0);
  const salesKg = st.reduce((a, s) => a + s.salesKg, 0);
  const costPerKgRice = riceOut ? (p.paddyConsumed + p.processing - p.bySales) / riceOut : 0;
  const stockChange = Math.round((riceOut - salesKg) * costPerKgRice);
  const overheads = p.salary + p.interest + p.maintenance + p.transport + p.admin + p.depreciation;
  const opex = overheads - p.interest;
  const gross = p.gross + stockChange;
  const ebit = gross - opex;
  const pbt = p.net + stockChange;
  const tax = Math.round(Math.max(0, pbt) * TAX_RATE);
  return { ...p, riceOut, salesKg, costPerKgRice, stockChange, overheads, opex, gross, ebit, pbt, tax, pat: pbt - tax, net: pbt };
}

// ---------- generic report data ----------
export type CellType = "text" | "tk" | "kg" | "md" | "pct" | "date" | "num";
export interface RCol {
  key: string;
  header: string;
  type?: CellType;
}
export type RRow = Record<string, string | number>;
export interface ReportData {
  cols: RCol[];
  rows: RRow[];
  totals?: RRow;
  note?: string;
}

export function fmtCell(v: string | number | undefined, type: CellType = "text"): string {
  if (v === undefined || v === "") return "";
  if (typeof v === "string") return type === "date" ? fmtDate(v) : v;
  switch (type) {
    case "tk":
      return tk(v);
    case "kg":
      return kg(v);
    case "md":
      return maund(v);
    case "pct":
      return pct(v);
    case "num":
      return num(v);
    default:
      return String(v);
  }
}

const isNumType = (t?: CellType) => t && t !== "text" && t !== "date";

/** Plain table for printable sheets (white paper, so neutral print colours). */
export function PrintTable({ data, maxRows }: { data: ReportData; maxRows?: number }) {
  const rows = maxRows ? data.rows.slice(0, maxRows) : data.rows;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-max border-collapse text-[12px]">
        <thead>
          <tr className="border-y border-black/70 text-left">
            {data.cols.map((c) => (
              <th key={c.key} className={cn("px-2 py-1.5 font-semibold", isNumType(c.type) && "text-right")}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={data.cols.length} className="px-2 py-6 text-center text-black/60">
                No records in this period
              </td>
            </tr>
          )}
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-black/10">
              {data.cols.map((c) => (
                <td key={c.key} className={cn("px-2 py-1 tabular-nums", isNumType(c.type) && "text-right")}>
                  {fmtCell(r[c.key], c.type)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {data.totals && (
          <tfoot>
            <tr className="border-y-2 border-black/70 font-semibold">
              {data.cols.map((c) => (
                <td key={c.key} className={cn("px-2 py-1.5 tabular-nums", isNumType(c.type) && "text-right")}>
                  {fmtCell(data.totals![c.key], c.type)}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
      {maxRows && data.rows.length > maxRows && (
        <div className="mt-1 text-[11px] text-black/60">
          Showing first {maxRows} of {data.rows.length} rows. Export Excel for the full list.
        </div>
      )}
    </div>
  );
}

function csvEscape(v: string | number | undefined) {
  if (v === undefined) return "";
  const s = typeof v === "number" ? String(Math.round(v * 100) / 100) : v;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Build a CSV from report data (raw numbers) and download it. */
export function downloadCsv(name: string, data: ReportData) {
  const lines = [data.cols.map((c) => csvEscape(c.header)).join(",")];
  for (const r of data.rows) lines.push(data.cols.map((c) => csvEscape(r[c.key])).join(","));
  if (data.totals) lines.push(data.cols.map((c) => csvEscape(data.totals![c.key])).join(","));
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").toLowerCase()}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Signature block for printed documents. */
export function SignatureLines({ names }: { names: string[] }) {
  return (
    <div className="mt-12 grid gap-8" style={{ gridTemplateColumns: `repeat(${names.length}, minmax(0, 1fr))` }}>
      {names.map((n) => (
        <div key={n} className="border-t border-black pt-1 text-center text-[11px]">
          {n}
        </div>
      ))}
    </div>
  );
}

/** Statement line used in P&L / balance sheet layouts. */
export function StmtRow({ label, values, strong, indent, negative, tone }: { label: ReactNode; values: number[]; strong?: boolean; indent?: boolean; negative?: boolean; tone?: "ok" | "danger" }) {
  return (
    <tr className={cn("border-b border-line/60", strong && "bg-card-2 font-semibold")}>
      <td className={cn("px-3 py-2.5 text-ink", indent && "pl-8 text-ink-2")}>{label}</td>
      {values.map((v, i) => (
        <td key={i} className={cn("num px-3 py-2 text-right", tone === "ok" && "text-ok", tone === "danger" && "text-danger", !tone && "text-ink")}>
          {negative && v !== 0 ? `(${tk(Math.abs(v))})` : tk(v)}
        </td>
      ))}
    </tr>
  );
}
