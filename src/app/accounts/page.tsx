"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTooltip, Legend as ChartLegend, SERIES, SegmentedBar, axisProps, barProps, gridProps } from "@/components/charts";
import { type DayBookEntry, EXPENSE_HEAD_LABEL, METHOD_LABEL, StmtRow, adjustedPL, dayBook } from "@/components/finance-common";
import { Badge, Card, Delta, Input, PageHeader, Select, Stat, Table, Tabs } from "@/components/ui";
import { dailyStats, drawingPower, monthly, stockSummary } from "@/lib/calc";
import { DEMO_TODAY } from "@/lib/config";
import { HISTORY_START } from "@/lib/seed";
import { useDb } from "@/lib/store";
import { useT } from "@/lib/i18n";
import type { Expense } from "@/lib/types";
import { addDays, cn, fmtDate, fmtDay, monthLabel, tk, tkShort } from "@/lib/util";

type TabId = "overview" | "pl" | "bs" | "daybook" | "expenses";

function monthStart(iso: string) {
  return iso.slice(0, 7) + "-01";
}
const pctOf = (a: number, b: number) => (a / Math.max(1, b)) * 100;

export default function AccountsPage() {
  const t = useT();
  const db = useDb();
  const [tab, setTab] = useState<TabId>("overview");

  return (
    <div>
      <PageHeader title={t("Accounts & Finance")} subtitle={`${t("Books of account")} · ${fmtDate(DEMO_TODAY)}`} />
      <Tabs<TabId>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "overview", label: t("Overview") },
          { id: "pl", label: t("Profit & Loss") },
          { id: "bs", label: t("Balance Sheet") },
          { id: "daybook", label: t("Day Book") },
          { id: "expenses", label: t("Expenses") },
        ]}
      />
      <div key={tab} className="animate-in">
        {tab === "overview" && <Overview db={db} />}
        {tab === "pl" && <ProfitLoss db={db} />}
        {tab === "bs" && <BalanceSheet db={db} />}
        {tab === "daybook" && <DayBook db={db} />}
        {tab === "expenses" && <Expenses db={db} />}
      </div>
      <div className="mt-6 flex items-center gap-2.5 rounded-xl border border-line bg-card-2/70 px-4 py-2.5 text-[12px] text-muted">
        <span className="rounded-md bg-brand-soft px-1.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-brand">VAT</span>
        Rice is a VAT-exempt basic food; Mushak 6.3 invoices are issued at 0%.
      </div>
    </div>
  );
}

type DbProp = { db: ReturnType<typeof useDb.getState> };

/* ------------------------------------------------------------------ */
/* Shared bits                                                         */
/* ------------------------------------------------------------------ */
function SectionHead({ children }: { children: ReactNode }) {
  return <div className="mb-1 mt-5 text-[11px] font-semibold uppercase tracking-[0.08em] text-brand first:mt-0">{children}</div>;
}

function Meter({ value, tone = "brand" }: { value: number; tone?: "brand" | "warn" | "danger" | "ok" }) {
  const fill = { brand: "from-indigo to-brand", warn: "from-[#f5a742] to-warn", danger: "from-[#ef6b6b] to-danger", ok: "from-[#3fbf7f] to-ok" }[tone];
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-card-3">
      <div className={cn("h-full rounded-full bg-gradient-to-r transition-[width] duration-500", fill)} style={{ width: `${Math.max(2, Math.min(100, value))}%` }} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Overview                                                            */
/* ------------------------------------------------------------------ */
const WALLET_SHADES = ["#e6edff", "#9dbaff", "#5b8cff", "#3557d4"]; // one hue, light → dark; every slice is labelled

function FinanceHero({ db }: DbProp) {
  const b = db.balances;
  const liquid = b.cash + b.bank + b.bkash + b.nagad;
  const receivables = db.customers.reduce((a, c) => a + c.receivable, 0);
  const payables = db.suppliers.reduce((a, s) => a + s.payable, 0);
  const thisFrom = monthStart(DEMO_TODAY);
  const lastTo = addDays(thisFrom, -1);
  const [mtd, last] = useMemo(() => [adjustedPL(db, thisFrom, DEMO_TODAY), adjustedPL(db, monthStart(lastTo), lastTo)], [db, thisFrom, lastTo]);
  const dp = useMemo(() => drawingPower(db), [db]);
  const netMargin = pctOf(mtd.net, mtd.revenue);
  const lastMargin = pctOf(last.net, last.revenue);
  const wallets = [
    { label: "Bank", value: b.bank },
    { label: "Cash in hand", value: b.cash },
    { label: "bKash", value: b.bkash },
    { label: "Nagad", value: b.nagad },
  ];

  return (
    <section className="relative overflow-hidden rounded-2xl border border-[#1c2c4a] bg-gradient-to-br from-[#0f1d33] via-[#11244a] to-[#1a2f6b] p-5 text-white shadow-card sm:p-6">
      <div aria-hidden className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-[#4f5ef0]/25 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-28 left-1/3 h-64 w-64 rounded-full bg-[#2f6bf5]/15 blur-3xl" />
      <div className="relative grid items-end gap-6 lg:grid-cols-[1fr_1.15fr] lg:gap-10">
        <div>
          <div className="text-[11.5px] font-semibold uppercase tracking-[0.12em] text-[#8fb0ff]">Financial position · {fmtDate(DEMO_TODAY)}</div>
          <div className="mt-3 text-[13px] text-[#b4c2dc]">Total liquid funds</div>
          <div className="num mt-1 text-[38px] font-semibold leading-none tracking-tight sm:text-[44px]">{tk(liquid)}</div>
          <div className="mt-2 text-[12.5px] text-[#a3b1cc]">Across bank, cash and mobile wallets</div>
        </div>
        <div>
          <div>
            <div className="flex h-2.5 w-full gap-[2px] overflow-hidden rounded-full bg-white/10">
              {wallets.map((w, i) => (
                <div key={w.label} title={`${w.label}: ${tk(w.value)}`} style={{ width: `${pctOf(w.value, liquid)}%`, background: WALLET_SHADES[3 - i] }} />
              ))}
            </div>
            <div className="mt-3.5 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
              {wallets.map((w, i) => (
                <div key={w.label} className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11.5px] text-[#b4c2dc]">
                    <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: WALLET_SHADES[3 - i] }} />
                    <span className="truncate">{w.label}</span>
                  </div>
                  <div className="num mt-0.5 text-[15px] font-semibold">{tkShort(w.value)}</div>
                  <div className="num text-[11px] text-[#8193b3]">{pctOf(w.value, liquid).toFixed(0)}%</div>
                </div>
              ))}
            </div>
          </div>
        </div>

      </div>
      <div className="relative mt-6 grid gap-3 sm:grid-cols-3">
          <HeroTile label={`Net profit · ${monthLabel(thisFrom)}`} value={tkShort(mtd.net)} sub={`${netMargin.toFixed(1)}% net margin`}>
            <span className={cn("inline-flex rounded-md px-1.5 py-0.5 text-[11px] font-semibold", netMargin >= lastMargin ? "bg-[#22c55e]/15 text-[#7ee2a8]" : "bg-[#ef4444]/15 text-[#ffa3a3]")}>
              {netMargin >= lastMargin ? "▲" : "▼"} {Math.abs(netMargin - lastMargin).toFixed(1)} pts vs {monthLabel(monthStart(lastTo))}
            </span>
          </HeroTile>
          <HeroTile label="Receivables vs payables" value={`${(receivables / Math.max(1, payables)).toFixed(1)}×`} sub={`${tkShort(receivables)} due in · ${tkShort(payables)} due out`}>
            <div className="flex h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="bg-[#8fb0ff]" style={{ width: `${pctOf(receivables, receivables + payables)}%` }} />
            </div>
          </HeroTile>
          <HeroTile label="CC loan used" value={`${dp.utilisation.toFixed(0)}%`} sub={`${tkShort(db.loan.outstanding)} of ${tkShort(Math.min(dp.dp, db.loan.ccLimit))} drawing power`}>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className={cn("h-full rounded-full", dp.utilisation > 92 ? "bg-[#f5a742]" : "bg-[#8fb0ff]")} style={{ width: `${Math.min(100, dp.utilisation)}%` }} />
            </div>
          </HeroTile>
      </div>
    </section>
  );
}

function HeroTile({ label, value, sub, children }: { label: string; value: string; sub: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col rounded-xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur-sm transition duration-200 hover:border-white/20 hover:bg-white/[0.09]">
      <div className="text-[12px] font-medium text-[#b4c2dc]">{label}</div>
      <div className="num mt-1.5 text-[24px] font-semibold leading-none tracking-tight">{value}</div>
      <div className="mt-1.5 text-[11.5px] leading-snug text-[#a3b1cc]">{sub}</div>
      <div className="mt-auto pt-3">{children}</div>
    </div>
  );
}

function Overview({ db }: DbProp) {
  const t = useT();
  const b = db.balances;
  const liquid = b.cash + b.bank + b.bkash + b.nagad;
  const receivables = db.customers.reduce((a, c) => a + c.receivable, 0);
  const payables = db.suppliers.reduce((a, s) => a + s.payable, 0);
  const dadon = db.suppliers.reduce((a, s) => a + s.advance, 0);
  const nwc = liquid + receivables + dadon - payables - db.loan.outstanding;

  const chart = useMemo(
    () =>
      monthly(dailyStats(db)).map((x) => ({
        month: monthLabel(x.date),
        Sales: Number(((x.salesValue + x.byproductSales) / 1e7).toFixed(2)),
        Purchase: Number((x.paddyCost / 1e7).toFixed(2)),
        Collections: Number((x.collections / 1e7).toFixed(2)),
      })),
    [db],
  );

  const topRec = [...db.customers].sort((a, c) => c.receivable - a.receivable).slice(0, 6);
  const topPay = [...db.suppliers].filter((s) => s.payable > 0).sort((a, c) => c.payable - a.payable).slice(0, 6);
  const wc = [
    { label: "Liquid funds", value: liquid, sign: 1 },
    { label: "Trade receivables", value: receivables, sign: 1 },
    { label: "Dadon advances", value: dadon, sign: 1 },
    { label: "Supplier payables", value: payables, sign: -1 },
    { label: "CC loan outstanding", value: db.loan.outstanding, sign: -1 },
  ];
  const wcMax = Math.max(...wc.map((w) => w.value));

  return (
    <div className="space-y-5">
      <FinanceHero db={db} />
      <div className="grid gap-5 lg:grid-cols-3">
        <Card title={t("Working capital")} subtitle="What the mill holds versus what it owes">
          <ul className="space-y-3.5">
            {wc.map((w) => (
              <li key={w.label}>
                <div className="mb-1.5 flex items-baseline justify-between gap-2 text-[13px]">
                  <span className="text-ink-2">{w.label}</span>
                  <span className={cn("num font-semibold", w.sign < 0 ? "text-danger" : "text-ink")}>{w.sign < 0 ? `(${tkShort(w.value)})` : tkShort(w.value)}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-card-3">
                  <div className="h-full rounded-full" style={{ width: `${Math.max(2, pctOf(w.value, wcMax))}%`, background: w.sign < 0 ? "var(--neg)" : "var(--pos)" }} />
                </div>
              </li>
            ))}
          </ul>
          <div className={cn("mt-5 flex items-center justify-between rounded-xl px-4 py-3", nwc >= 0 ? "bg-brand-soft" : "bg-danger-soft")}>
            <span className="text-[13px] font-semibold text-ink">{t("Net working capital")}</span>
            <span className={cn("num whitespace-nowrap text-[16px] font-bold", nwc >= 0 ? "text-brand" : "text-danger")}>{tk(nwc)}</span>
          </div>
        </Card>
        <Card
          title={t("Sales, purchases & collections")}
          subtitle="Monthly, ৳ crore"
          className="lg:col-span-2"
          actions={<ChartLegend items={[{ label: "Sales", color: SERIES[0] }, { label: "Paddy purchase", color: SERIES[1] }, { label: "Collections", color: SERIES[2] }]} />}
        >
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart} barGap={2} margin={{ left: -8, right: 4, top: 8 }}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="month" {...axisProps} dy={6} />
                <YAxis {...axisProps} width={44} tickFormatter={(v) => `${v} Cr`} />
                <Tooltip cursor={{ fill: "var(--card-3)", opacity: 0.6 }} content={<ChartTooltip format={(v) => `৳${v.toFixed(2)} Cr`} />} />
                <Bar dataKey="Sales" fill={SERIES[0]} {...barProps} />
                <Bar dataKey="Purchase" name="Paddy purchase" fill={SERIES[1]} {...barProps} />
                <Bar dataKey="Collections" fill={SERIES[2]} {...barProps} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={t("Top receivables")} subtitle="Amount due against each customer's credit limit" pad={false}>
          <Table
            rows={topRec}
            rowKey={(c) => c.id}
            cols={[
              { key: "n", header: t("Customer"), cell: (c) => <div className="max-w-[200px] whitespace-normal"><div className="font-medium leading-snug text-ink">{c.name}</div><div className="text-xs text-muted">{c.district} · {c.type}</div></div> },
              {
                key: "u",
                header: t("Credit used"),
                cell: (c) => {
                  const u = pctOf(c.receivable, c.creditLimit);
                  return (
                    <div className="w-24">
                      <Meter value={u} tone={u > 90 ? "danger" : u > 70 ? "warn" : "brand"} />
                      <div className={cn("num mt-1 text-[11px]", u > 100 ? "font-semibold text-danger" : "text-muted")}>{u.toFixed(0)}% of {tkShort(c.creditLimit)}</div>
                    </div>
                  );
                },
              },
              { key: "r", header: t("Receivable"), align: "right", cell: (c) => <span className="font-semibold text-ink">{tk(c.receivable)}</span> },
            ]}
          />
        </Card>
        <Card title={t("Top payables")} subtitle="Paddy suppliers awaiting payment" pad={false}>
          <Table
            rows={topPay}
            rowKey={(s) => s.id}
            cols={[
              { key: "n", header: t("Supplier"), cell: (s) => <div><div className="font-medium text-ink">{s.name}</div><div className="text-xs text-muted">{s.district} · {s.type}</div></div> },
              { key: "a", header: t("Dadon"), align: "right", cell: (s) => <span className="text-muted">{s.advance ? tk(s.advance) : "-"}</span> },
              { key: "p", header: t("Payable"), align: "right", cell: (s) => <span className="font-semibold text-ink">{tk(s.payable)}</span> },
            ]}
          />
        </Card>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Profit & Loss                                                       */
/* ------------------------------------------------------------------ */
function ProfitLoss({ db }: DbProp) {
  const t = useT();
  const thisFrom = monthStart(DEMO_TODAY);
  const lastTo = addDays(thisFrom, -1);
  const lastFrom = monthStart(lastTo);
  const periods = useMemo(
    () => [adjustedPL(db, thisFrom, DEMO_TODAY), adjustedPL(db, lastFrom, lastTo), adjustedPL(db, HISTORY_START, DEMO_TODAY)],
    [db, thisFrom, lastFrom, lastTo],
  );
  const [mtd, last] = periods;
  const heads = [`${monthLabel(thisFrom)} (MTD)`, monthLabel(lastFrom), `6 months`];
  const v = (f: (p: (typeof periods)[number]) => number) => periods.map(f);
  const gm = (p: (typeof periods)[number]) => pctOf(p.gross, p.revenue);
  const nm = (p: (typeof periods)[number]) => pctOf(p.net, p.revenue);
  const perMd = (p: (typeof periods)[number]) => p.net / Math.max(1, p.milled / 40);
  const section = (label: string) => (
    <tr>
      <td colSpan={4} className="bg-card-2/70 px-5 py-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-brand">
        {t(label)}
      </td>
    </tr>
  );
  const spent = [
    { label: "Paddy", value: mtd.paddyConsumed, color: SERIES[1] },
    { label: "Processing", value: mtd.processing, color: SERIES[3] },
    { label: "Overheads", value: mtd.overheads, color: SERIES[4] },
    ...(mtd.net > 0 ? [{ label: "Net profit", value: mtd.net, color: SERIES[0] }] : []),
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={`${t("Revenue")} · MTD`} value={tkShort(mtd.revenue)} sub={`${monthLabel(lastFrom)}: ${tkShort(last.revenue)}`} />
        <Stat label={t("Gross margin")} value={`${gm(mtd).toFixed(1)}%`} delta={<Delta value={gm(mtd) - gm(last)} suffix=" pts" label={`vs ${monthLabel(lastFrom)}`} />} />
        <Stat label={t("Net margin")} value={`${nm(mtd).toFixed(1)}%`} delta={<Delta value={nm(mtd) - nm(last)} suffix=" pts" label={`vs ${monthLabel(lastFrom)}`} />} />
        <Stat label={t("Net profit per maund")} value={tk(perMd(mtd))} sub={`${(mtd.milled / 1000).toFixed(0)} t paddy milled MTD`} delta={<Delta value={pctOf(perMd(mtd) - perMd(last), Math.abs(perMd(last)))} label={`vs ${monthLabel(lastFrom)}`} />} />
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <Card title={t("Profit & Loss Statement")} subtitle="Figures in ৳ · brackets are deductions" pad={false} className="lg:col-span-2">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-[13px]">
              <thead>
                <tr className="border-b border-line text-[11px] uppercase tracking-[0.06em] text-muted">
                  <th className="px-5 py-3 text-left font-semibold">{t("Particulars")}</th>
                  {heads.map((h, i) => (
                    <th key={h} className={cn("px-3 py-3 text-right font-semibold", i === 0 && "text-brand", i === 2 && "pr-5")}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="[&_td:first-child]:pl-5 [&_td:last-child]:pr-5">
                {section("Revenue")}
                <StmtRow indent label="Rice sales" values={v((p) => p.sales)} />
                <StmtRow indent label="By-product sales (khud, kura, tush)" values={v((p) => p.bySales)} />
                <StmtRow strong label="Total revenue" values={v((p) => p.revenue)} />
                {section("Cost of production")}
                <StmtRow indent negative label="Paddy consumed" values={v((p) => p.paddyConsumed)} />
                <StmtRow indent negative label="Processing (power, diesel, labour, bags)" values={v((p) => p.processing)} />
                <StmtRow indent label="Add: increase in finished rice stock (at cost)" values={v((p) => p.stockChange)} />
                <StmtRow strong label="Gross margin" values={v((p) => p.gross)} />
                {section("Overheads")}
                <StmtRow indent negative label="Salaries" values={v((p) => p.salary)} />
                <StmtRow indent negative label="CC loan interest" values={v((p) => p.interest)} />
                <StmtRow indent negative label="Repairs & maintenance" values={v((p) => p.maintenance)} />
                <StmtRow indent negative label="Transport & distribution" values={v((p) => p.transport)} />
                <StmtRow indent negative label="Administration" values={v((p) => p.admin)} />
                <StmtRow indent negative label="Depreciation" values={v((p) => p.depreciation)} />
                <StmtRow strong negative label="Total overheads" values={v((p) => p.overheads)} />
                <tr className="bg-gradient-to-r from-brand-soft to-transparent">
                  <td className="border-t-2 border-brand/40 px-3 py-3.5 text-[14px] font-bold text-ink">{t("Net profit")}</td>
                  {periods.map((p, i) => (
                    <td key={i} className={cn("num border-t-2 border-brand/40 px-3 py-3.5 text-right text-[14px] font-bold", p.net >= 0 ? "text-brand" : "text-danger")}>
                      {tk(p.net)}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </Card>
        <div className="space-y-5">
          <Card title="Where the money went" subtitle={`${monthLabel(thisFrom)} to date, share of revenue plus stock build-up`}>
            <SegmentedBar parts={spent} format={tkShort} />
            {mtd.net <= 0 && <p className="mt-3 text-[12px] text-danger">Costs exceeded revenue this month: net loss of {tkShort(-mtd.net)}.</p>}
          </Card>
          <Card title="Margin comparison">
            <div className="space-y-4">
              {[
                { label: "Gross margin", a: gm(mtd), b: gm(last) },
                { label: "Net margin", a: nm(mtd), b: nm(last) },
              ].map((m) => (
                <div key={m.label}>
                  <div className="mb-2 text-[12.5px] font-medium text-ink-2">{t(m.label)}</div>
                  {[
                    { k: heads[0], val: m.a, color: SERIES[0] },
                    { k: heads[1], val: m.b, color: "var(--total)" },
                  ].map((r) => (
                    <div key={r.k} className="mb-1.5 flex items-center gap-2.5 text-[12px]">
                      <span className="w-[92px] shrink-0 truncate text-muted">{r.k}</span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-card-3">
                        <div className="h-full rounded-full" style={{ width: `${Math.max(2, Math.min(100, (r.val / 25) * 100))}%`, background: r.color }} />
                      </div>
                      <span className="num w-12 text-right font-semibold text-ink">{r.val.toFixed(1)}%</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </Card>
          <p className="px-1 text-[11.5px] leading-relaxed text-muted">
            Paddy consumed is valued at actual lot cost for batches in the period (FIFO), and at the seasonal average rate for earlier months. Rice produced but not yet sold is carried to stock at net cost per kg (by-product credit method).
          </p>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Balance Sheet                                                       */
/* ------------------------------------------------------------------ */
function Line({ label, value, sub, strong }: { label: string; value: number; sub?: string; strong?: boolean }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-3 border-b border-line/60 py-2.5 transition-colors hover:bg-card-2/60", strong && "font-semibold")}>
      <div className={cn("text-[13px]", strong ? "text-ink" : "text-ink-2")}>
        {label}
        {sub && <div className="mt-0.5 text-[11.5px] font-normal text-muted">{sub}</div>}
      </div>
      <div className="num text-right text-[13px] text-ink">{tk(value)}</div>
    </div>
  );
}

function TotalBar({ label, value }: { label: string; value: number }) {
  return (
    <div className="mt-4 flex items-center justify-between rounded-xl bg-gradient-to-r from-[#0f1d33] to-[#1d3470] px-4 py-3 text-white shadow-[0_8px_20px_-12px_rgba(15,29,51,0.6)]">
      <span className="text-[13px] font-semibold">{label}</span>
      <span className="num text-[16px] font-bold">{tk(value)}</span>
    </div>
  );
}

function BalanceSheet({ db }: DbProp) {
  const t = useT();
  const s = useMemo(() => stockSummary(db), [db]);
  const b = db.balances;
  const liquid = b.cash + b.bank + b.bkash + b.nagad;
  const receivables = db.customers.reduce((a, c) => a + c.receivable, 0);
  const dadon = db.suppliers.reduce((a, x) => a + x.advance, 0);
  const payables = db.suppliers.reduce((a, x) => a + x.payable, 0);
  const current = s.total + receivables + dadon + liquid;
  const totalAssets = db.fixedAssets + current;
  const totalLiab = payables + db.loan.outstanding;
  const reserves = totalAssets - totalLiab - db.capital;
  const totalEq = db.capital + reserves;
  const cr = current / Math.max(1, totalLiab);
  const de = db.loan.outstanding / Math.max(1, totalEq);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t("Total assets")} value={tkShort(totalAssets)} sub={`${pctOf(current, totalAssets).toFixed(0)}% current`} />
        <Stat label={t("Total equity")} value={tkShort(totalEq)} sub={`${pctOf(totalEq, totalAssets).toFixed(0)}% of assets funded by owners`} />
        <Stat label={t("Current ratio")} value={cr.toFixed(2)} sub={cr >= 1.5 ? "Comfortable (bank expects 1.5+)" : cr >= 1 ? "Adequate (bank expects 1.5+)" : "Below 1: watch liquidity"} />
        <Stat label={t("Debt / equity")} value={de.toFixed(2)} sub={de <= 1 ? "Low leverage" : "Leveraged"} />
      </div>
      <div className="flex items-center gap-2 text-[12.5px] text-muted">
        <Badge tone="ok">Balanced</Badge>
        {t("Statement of financial position as on")} {fmtDate(DEMO_TODAY)}
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={t("Assets")}>
          <div className="mb-5">
            <SegmentedBar
              format={tkShort}
              parts={[
                { label: "Plant & machinery", value: db.fixedAssets, color: SERIES[0] },
                { label: "Inventory", value: s.total, color: SERIES[1] },
                { label: "Receivables & dadon", value: receivables + dadon, color: SERIES[2] },
                { label: "Cash, bank & wallets", value: liquid, color: SERIES[3] },
              ]}
            />
          </div>
          <SectionHead>{t("Non-current assets")}</SectionHead>
          <Line label="Property, plant & machinery" sub="Land, building, Satake/Buhler line, dryer, boiler (net)" value={db.fixedAssets} />
          <SectionHead>{t("Current assets")}</SectionHead>
          <Line label="Inventory: paddy" sub={`${(s.paddyKg / 1000).toFixed(0)} t at cost`} value={s.paddyVal} />
          <Line label="Inventory: finished rice" sub={`${(s.riceKg / 1000).toFixed(0)} t at selling rate`} value={s.riceVal} />
          <Line label="Inventory: by-products" sub={`${(s.byKg / 1000).toFixed(0)} t`} value={s.byVal} />
          <Line label="Trade receivables" sub={`${db.customers.filter((c) => c.receivable > 0).length} customers`} value={receivables} />
          <Line label="Advances to suppliers (dadon)" value={dadon} />
          <Line label="Cash, bank & mobile wallets" sub={`Cash ${tkShort(b.cash)} · Bank ${tkShort(b.bank)} · bKash ${tkShort(b.bkash)} · Nagad ${tkShort(b.nagad)}`} value={liquid} />
          <TotalBar label={t("Total assets")} value={totalAssets} />
        </Card>
        <Card title={t("Liabilities & equity")}>
          <div className="mb-5">
            <SegmentedBar
              format={tkShort}
              parts={[
                { label: "Share capital", value: db.capital, color: SERIES[0] },
                { label: "Retained earnings", value: Math.max(0, reserves), color: SERIES[2] },
                { label: "CC loan", value: db.loan.outstanding, color: SERIES[1] },
                { label: "Supplier payables", value: payables, color: SERIES[4] },
              ]}
            />
          </div>
          <SectionHead>{t("Equity")}</SectionHead>
          <Line label="Paid-up share capital" value={db.capital} />
          <Line label="Retained earnings & reserves" sub="Balancing figure" value={reserves} />
          <Line strong label="Total equity" value={totalEq} />
          <SectionHead>{t("Current liabilities")}</SectionHead>
          <Line label="Cash credit (hypothecation)" sub={db.loan.bank} value={db.loan.outstanding} />
          <Line label="Trade payables: paddy suppliers" sub={`${db.suppliers.filter((x) => x.payable > 0).length} suppliers`} value={payables} />
          <Line strong label="Total liabilities" value={totalLiab} />
          <TotalBar label={t("Total liabilities & equity")} value={totalLiab + totalEq} />
        </Card>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Day Book                                                            */
/* ------------------------------------------------------------------ */
function DayBook({ db }: DbProp) {
  const t = useT();
  const [range, setRange] = useState("7");
  const [kind, setKind] = useState("all");
  const [q, setQ] = useState("");
  const all = useMemo(() => dayBook(db), [db]);
  const rows = useMemo(() => {
    const from = range === "all" ? "" : addDays(DEMO_TODAY, -(Number(range) - 1));
    const qq = q.trim().toLowerCase();
    return all.filter(
      (e) =>
        e.date >= from &&
        (kind === "all" || e.type === kind) &&
        (!qq || `${e.voucher} ${e.dr} ${e.cr} ${e.narration}`.toLowerCase().includes(qq)),
    );
  }, [all, range, kind, q]);
  const inflow = rows.filter((r) => r.inflow).reduce((a, r) => a + r.amount, 0);
  const outflow = rows.filter((r) => !r.inflow).reduce((a, r) => a + r.amount, 0);

  const flow = useMemo(() => {
    const days = Array.from({ length: 14 }, (_, i) => addDays(DEMO_TODAY, i - 13));
    return days.map((d) => {
      const day = all.filter((e) => e.date === d);
      return {
        day: fmtDay(d),
        Receipts: Number((day.filter((e) => e.inflow).reduce((a, e) => a + e.amount, 0) / 1e5).toFixed(2)),
        Payments: -Number((day.filter((e) => !e.inflow).reduce((a, e) => a + e.amount, 0) / 1e5).toFixed(2)),
      };
    });
  }, [all]);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t("Vouchers")} value={rows.length.toLocaleString("en-IN")} sub="In the selected range" />
        <Stat label={t("Receipts")} value={tkShort(inflow)} sub={`${rows.filter((r) => r.inflow).length} vouchers`} />
        <Stat label={t("Payments")} value={tkShort(outflow)} sub={`${rows.filter((r) => !r.inflow).length} vouchers`} />
        <Stat label={t("Net")} value={tkShort(inflow - outflow)} delta={<Delta value={pctOf(inflow - outflow, outflow)} label="of payments" />} />
      </div>
      <Card
        title="Daily cash flow"
        subtitle="Last 14 days, ৳ lakh · receipts above the line, payments below"
        actions={<ChartLegend items={[{ label: "Receipts", color: "var(--pos)" }, { label: "Payments", color: "var(--neg)" }]} />}
      >
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={flow} stackOffset="sign" margin={{ left: -8, right: 4, top: 8 }}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="day" {...axisProps} dy={6} interval={1} />
              <YAxis {...axisProps} width={44} tickFormatter={(v) => `${Math.abs(v)} L`} />
              <ReferenceLine y={0} stroke="var(--border-strong)" />
              <Tooltip cursor={{ fill: "var(--card-3)", opacity: 0.6 }} content={<ChartTooltip format={(v) => `৳${Math.abs(v).toFixed(2)} L`} />} />
              <Bar dataKey="Receipts" stackId="f" fill="var(--pos)" maxBarSize={20} radius={[4, 4, 0, 0]} />
              <Bar dataKey="Payments" stackId="f" fill="var(--neg)" maxBarSize={20} radius={[0, 0, 4, 4]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <Card
        pad={false}
        title={t("Day Book")}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Input placeholder="Search voucher, party…" value={q} onChange={(e) => setQ(e.target.value)} className="!h-9 !w-52" />
            <Select value={kind} onChange={(e) => setKind(e.target.value)} className="!h-9 !w-auto" options={[{ value: "all", label: "All types" }, { value: "Receipt", label: "Receipts" }, { value: "Payment", label: "Payments" }, { value: "Expense", label: "Expenses" }]} />
            <Select value={range} onChange={(e) => setRange(e.target.value)} className="!h-9 !w-auto" options={[{ value: "1", label: "Today" }, { value: "7", label: "Last 7 days" }, { value: "30", label: "Last 30 days" }, { value: "all", label: "All" }]} />
          </div>
        }
      >
        <Table<DayBookEntry>
          rows={rows}
          rowKey={(r) => r.key}
          cols={[
            { key: "d", header: t("Date"), cell: (r) => <span className="whitespace-nowrap">{fmtDate(r.date)}</span> },
            { key: "v", header: t("Voucher"), cell: (r) => <span className="rounded-md bg-card-3 px-1.5 py-0.5 font-mono text-[11.5px] text-ink-2">{r.voucher}</span> },
            { key: "t", header: t("Type"), cell: (r) => <Badge tone={r.type === "Receipt" ? "ok" : r.type === "Payment" ? "warn" : "neutral"}>{r.type}</Badge> },
            { key: "a", header: t("Account (Dr / Cr)"), cell: (r) => <div className="text-[12.5px] leading-relaxed"><div><span className="mr-1 font-semibold text-muted">Dr</span>{r.dr}</div><div className="pl-4"><span className="mr-1 font-semibold text-muted">Cr</span>{r.cr}</div></div> },
            { key: "n", header: t("Narration"), cell: (r) => <span className="text-xs text-muted">{r.narration}</span> },
            { key: "m", header: t("Mode"), cell: (r) => METHOD_LABEL[r.method] },
            { key: "dr", header: t("Receipt"), align: "right", cell: (r) => (r.inflow ? <span className="font-semibold text-ok">{tk(r.amount)}</span> : "") },
            { key: "cr", header: t("Payment"), align: "right", cell: (r) => (!r.inflow ? <span className="font-semibold text-ink">{tk(r.amount)}</span> : "") },
          ]}
        />
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Expenses                                                            */
/* ------------------------------------------------------------------ */
function Expenses({ db }: DbProp) {
  const t = useT();
  const [head, setHead] = useState("all");
  const [period, setPeriod] = useState("month");
  const thisFrom = monthStart(DEMO_TODAY);
  const lastFrom = monthStart(addDays(thisFrom, -1));
  const from = period === "month" ? thisFrom : period === "last" ? lastFrom : "";
  const to = period === "last" ? addDays(thisFrom, -1) : DEMO_TODAY;
  const inPeriod = useMemo(() => db.expenses.filter((e) => e.date >= from && e.date <= to), [db.expenses, from, to]);
  const byHead = useMemo(() => {
    const m = new Map<Expense["head"], { amount: number; count: number }>();
    for (const e of inPeriod) {
      const cur = m.get(e.head) ?? { amount: 0, count: 0 };
      cur.amount += e.amount;
      cur.count++;
      m.set(e.head, cur);
    }
    return [...m.entries()].map(([h, v]) => ({ head: h, ...v })).sort((a, b) => b.amount - a.amount);
  }, [inPeriod]);
  const total = byHead.reduce((a, x) => a + x.amount, 0);
  const rows = useMemo(() => inPeriod.filter((e) => head === "all" || e.head === head).sort((a, b) => b.date.localeCompare(a.date)), [inPeriod, head]);

  // Same number of days last month, for a fair month-to-date comparison
  const day = Number(DEMO_TODAY.slice(8, 10));
  const lastSame = db.expenses.filter((e) => e.date >= lastFrom && e.date <= addDays(lastFrom, day - 1)).reduce((a, e) => a + e.amount, 0);
  const mtdTotal = db.expenses.filter((e) => e.date >= thisFrom && e.date <= DEMO_TODAY).reduce((a, e) => a + e.amount, 0);
  const top = byHead[0];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={`${t("Expenses")} · MTD`} value={tkShort(mtdTotal)} delta={<Delta value={pctOf(mtdTotal - lastSame, lastSame)} goodWhenUp={false} label={`vs same days of ${monthLabel(lastFrom)}`} />} />
        <Stat label="Average per day" value={tkShort(mtdTotal / Math.max(1, day))} sub={`${day} days this month`} />
        <Stat label="Largest head" value={<span className="block truncate text-[20px] leading-[28px]">{top ? EXPENSE_HEAD_LABEL[top.head] : "-"}</span>} sub={top ? `${tkShort(top.amount)} · ${pctOf(top.amount, total).toFixed(0)}% of period` : ""} />
        <Stat label={t("Vouchers")} value={inPeriod.length.toLocaleString("en-IN")} sub="In the selected period" />
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <Card
          title={t("Expenses by head")}
          subtitle="Click a head to filter the list"
        >
          <div className="mb-4 rounded-xl bg-card-2 px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">{t("Total")}</div>
              <Select value={period} onChange={(e) => setPeriod(e.target.value)} className="!h-8 !w-auto !bg-card !text-[12.5px]" options={[{ value: "month", label: "This month" }, { value: "last", label: "Last month" }, { value: "all", label: "All (60 days)" }]} />
            </div>
            <div className="num mt-1 text-[24px] font-semibold tracking-tight text-ink">{tk(total)}</div>
          </div>
          <ul className="space-y-1">
            {byHead.map((h) => {
              const on = head === h.head;
              return (
                <li key={h.head}>
                  <button
                    className={cn("w-full rounded-xl px-3 py-2.5 text-left transition", on ? "bg-brand-soft ring-1 ring-brand/30" : "hover:bg-card-2")}
                    onClick={() => setHead(on ? "all" : h.head)}
                  >
                    <div className="mb-1.5 flex items-baseline justify-between gap-2 text-[13px]">
                      <span className={on ? "font-semibold text-brand" : "font-medium text-ink"}>{EXPENSE_HEAD_LABEL[h.head]}</span>
                      <span className="num font-semibold text-ink">{tkShort(h.amount)}</span>
                    </div>
                    <Meter value={pctOf(h.amount, byHead[0]?.amount ?? 1)} tone={h.head === "interest" ? "warn" : "brand"} />
                    <div className="mt-1 flex justify-between text-[11px] text-muted">
                      <span>{h.count} {h.count === 1 ? "voucher" : "vouchers"}</span>
                      <span className="num">{pctOf(h.amount, total).toFixed(1)}%</span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>
        <Card
          title={head === "all" ? t("All expenses") : EXPENSE_HEAD_LABEL[head as Expense["head"]]}
          pad={false}
          className="lg:col-span-2"
          actions={<Select value={head} onChange={(e) => setHead(e.target.value)} className="!h-9 !w-auto" options={[{ value: "all", label: "All heads" }, ...Object.entries(EXPENSE_HEAD_LABEL).map(([value, label]) => ({ value, label }))]} />}
        >
          <Table
            rows={rows}
            rowKey={(e) => e.id}
            cols={[
              { key: "d", header: t("Date"), cell: (e) => fmtDate(e.date) },
              { key: "i", header: t("Voucher"), cell: (e) => <span className="rounded-md bg-card-3 px-1.5 py-0.5 font-mono text-[11.5px] text-ink-2">{e.id}</span> },
              { key: "h", header: t("Head"), cell: (e) => EXPENSE_HEAD_LABEL[e.head] },
              { key: "n", header: t("Note"), cell: (e) => <span className="text-muted">{e.note}</span> },
              { key: "m", header: t("Mode"), cell: (e) => <Badge>{METHOD_LABEL[e.method]}</Badge> },
              { key: "a", header: t("Amount"), align: "right", cell: (e) => <span className="font-semibold text-ink">{tk(e.amount)}</span> },
            ]}
          />
        </Card>
      </div>
      <p className="px-1 text-[12px] text-muted">Interest is debited by the bank on the 5th of each month against the CC account.</p>
    </div>
  );
}
