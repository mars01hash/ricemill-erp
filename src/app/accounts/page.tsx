"use client";

import { Banknote, Building2, Info, Landmark, Smartphone, Wallet } from "lucide-react";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTooltip, Legend as ChartLegend, SERIES, axisProps, barProps, gridProps } from "@/components/charts";
import { type DayBookEntry, EXPENSE_HEAD_LABEL, METHOD_LABEL, StmtRow, adjustedPL, dayBook } from "@/components/finance-common";
import { Badge, Card, Input, PageHeader, Progress, Select, Stat, Table, Tabs } from "@/components/ui";
import { monthly, dailyStats, stockSummary } from "@/lib/calc";
import { DEMO_TODAY } from "@/lib/config";
import { HISTORY_START } from "@/lib/seed";
import { useDb } from "@/lib/store";
import { useT } from "@/lib/i18n";
import type { Expense } from "@/lib/types";
import { addDays, fmtDate, monthLabel, tk, tkShort } from "@/lib/util";

type TabId = "overview" | "pl" | "bs" | "daybook" | "expenses";

function monthStart(iso: string) {
  return iso.slice(0, 7) + "-01";
}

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
      {tab === "overview" && <Overview db={db} />}
      {tab === "pl" && <ProfitLoss db={db} />}
      {tab === "bs" && <BalanceSheet db={db} />}
      {tab === "daybook" && <DayBook db={db} />}
      {tab === "expenses" && <Expenses db={db} />}
      <div className="mt-6 flex items-start gap-2 rounded-lg border border-line bg-card-2 px-3 py-2 text-xs text-muted">
        <Info size={14} className="mt-0.5 shrink-0 text-info" />
        <span>VAT: rice is a VAT-exempt basic food; Mushak 6.3 invoices issued at 0%.</span>
      </div>
    </div>
  );
}

type DbProp = { db: ReturnType<typeof useDb.getState> };

// ---------------- Overview ----------------
function Overview({ db }: DbProp) {
  const t = useT();
  const b = db.balances;
  const liquid = b.cash + b.bank + b.bkash + b.nagad;
  const receivables = db.customers.reduce((a, c) => a + c.receivable, 0);
  const payables = db.suppliers.reduce((a, s) => a + s.payable, 0);
  const dadon = db.suppliers.reduce((a, s) => a + s.advance, 0);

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

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t("Cash in hand")} value={tkShort(b.cash)} sub={tk(b.cash)} icon={<Banknote size={16} />} />
        <Stat label={t("Bank")} value={tkShort(b.bank)} sub={tk(b.bank)} icon={<Building2 size={16} />} tone="info" />
        <Stat label="bKash" value={tkShort(b.bkash)} sub={`${tk(b.bkash)} · merchant`} icon={<Smartphone size={16} />} tone="danger" />
        <Stat label="Nagad" value={tkShort(b.nagad)} sub={`${tk(b.nagad)} · merchant`} icon={<Wallet size={16} />} tone="warn" />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title={t("Position")}>
          <div className="space-y-4">
            <div>
              <div className="text-xs uppercase tracking-wide text-muted">{t("Total liquid funds")}</div>
              <div className="num mt-1 text-2xl font-semibold text-ink">{tk(liquid)}</div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg bg-ok-soft p-3">
                <div className="text-xs text-ok">{t("Receivables")}</div>
                <div className="num mt-1 font-semibold text-ink">{tkShort(receivables)}</div>
              </div>
              <div className="rounded-lg bg-danger-soft p-3">
                <div className="text-xs text-danger">{t("Payables")}</div>
                <div className="num mt-1 font-semibold text-ink">{tkShort(payables)}</div>
              </div>
            </div>
            <div>
              <div className="mb-1 flex justify-between text-xs text-muted">
                <span>{t("Receivables vs payables")}</span>
                <span className="num">{(receivables / Math.max(1, payables)).toFixed(1)}x</span>
              </div>
              <Progress value={(receivables / (receivables + payables)) * 100} tone="ok" />
            </div>
            <div className="space-y-1.5 border-t border-line pt-3 text-sm">
              <div className="flex justify-between"><span className="text-muted">{t("Dadon outstanding")}</span><span className="num font-medium text-ink">{tk(dadon)}</span></div>
              <div className="flex justify-between"><span className="text-muted">{t("CC loan outstanding")}</span><span className="num font-medium text-ink">{tk(db.loan.outstanding)}</span></div>
              <div className="flex justify-between"><span className="text-muted">{t("Net working capital")}</span><span className="num font-semibold text-ink">{tk(liquid + receivables + dadon - payables - db.loan.outstanding)}</span></div>
            </div>
          </div>
        </Card>
        <Card
          title={t("Sales, purchases & collections")}
          subtitle="Monthly, ৳ crore"
          className="lg:col-span-2"
          actions={<ChartLegend items={[{ label: "Sales", color: SERIES[0] }, { label: "Paddy purchase", color: SERIES[1] }, { label: "Collections", color: SERIES[2] }]} />}
        >
          <div className="h-72">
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
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={t("Top receivables")} pad={false}>
          <Table rows={topRec} rowKey={(c) => c.id} cols={[
            { key: "n", header: t("Customer"), cell: (c) => <div><div className="font-medium">{c.name}</div><div className="text-xs text-muted">{c.district} · {c.type}</div></div> },
            { key: "r", header: t("Receivable"), align: "right", cell: (c) => tk(c.receivable) },
            { key: "l", header: t("Limit"), align: "right", cell: (c) => <span className="text-muted">{tkShort(c.creditLimit)}</span> },
          ]} />
        </Card>
        <Card title={t("Top payables")} pad={false}>
          <Table rows={topPay} rowKey={(s) => s.id} cols={[
            { key: "n", header: t("Supplier"), cell: (s) => <div><div className="font-medium">{s.name}</div><div className="text-xs text-muted">{s.district} · {s.type}</div></div> },
            { key: "p", header: t("Payable"), align: "right", cell: (s) => tk(s.payable) },
            { key: "a", header: t("Dadon"), align: "right", cell: (s) => <span className="text-muted">{s.advance ? tk(s.advance) : "-"}</span> },
          ]} />
        </Card>
      </div>
    </div>
  );
}

// ---------------- Profit & Loss ----------------
function ProfitLoss({ db }: DbProp) {
  const t = useT();
  const thisFrom = monthStart(DEMO_TODAY);
  const lastTo = addDays(thisFrom, -1);
  const lastFrom = monthStart(lastTo);
  const periods = useMemo(
    () => [adjustedPL(db, thisFrom, DEMO_TODAY), adjustedPL(db, lastFrom, lastTo), adjustedPL(db, HISTORY_START, DEMO_TODAY)],
    [db, thisFrom, lastFrom, lastTo],
  );
  const heads = [`${monthLabel(thisFrom)} (MTD)`, monthLabel(lastFrom), `6 months (${monthLabel(HISTORY_START)} to ${monthLabel(DEMO_TODAY)})`];
  const v = (f: (p: (typeof periods)[number]) => number) => periods.map(f);

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card title={t("Profit & Loss Statement")} pad={false} className="lg:col-span-2">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                <th className="px-3 py-2 text-left font-medium">{t("Particulars")}</th>
                {heads.map((h) => <th key={h} className="px-3 py-2 text-right font-medium">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              <tr><td colSpan={4} className="px-3 pt-3 text-xs font-semibold uppercase tracking-wide text-brand">{t("Revenue")}</td></tr>
              <StmtRow indent label="Rice sales" values={v((p) => p.sales)} />
              <StmtRow indent label="By-product sales (khud, kura, tush)" values={v((p) => p.bySales)} />
              <StmtRow strong label="Total revenue" values={v((p) => p.revenue)} />
              <tr><td colSpan={4} className="px-3 pt-3 text-xs font-semibold uppercase tracking-wide text-brand">{t("Cost of production")}</td></tr>
              <StmtRow indent negative label="Paddy consumed" values={v((p) => p.paddyConsumed)} />
              <StmtRow indent negative label="Processing (power, diesel, labour, bags)" values={v((p) => p.processing)} />
              <StmtRow indent label="Add: increase in finished rice stock (at cost)" values={v((p) => p.stockChange)} />
              <StmtRow strong label="Gross margin" values={v((p) => p.gross)} />
              <tr><td colSpan={4} className="px-3 pt-3 text-xs font-semibold uppercase tracking-wide text-brand">{t("Overheads")}</td></tr>
              <StmtRow indent negative label="Salaries" values={v((p) => p.salary)} />
              <StmtRow indent negative label="CC loan interest" values={v((p) => p.interest)} />
              <StmtRow indent negative label="Repairs & maintenance" values={v((p) => p.maintenance)} />
              <StmtRow indent negative label="Transport & distribution" values={v((p) => p.transport)} />
              <StmtRow indent negative label="Administration" values={v((p) => p.admin)} />
              <StmtRow indent negative label="Depreciation" values={v((p) => p.depreciation)} />
              <StmtRow strong negative label="Total overheads" values={v((p) => p.overheads)} />
              <tr className="border-t-2 border-ink/40 bg-brand-soft font-bold">
                <td className="px-3 py-3 text-ink">{t("Net profit")}</td>
                {periods.map((p, i) => (
                  <td key={i} className={`num px-3 py-3 text-right ${p.net >= 0 ? "text-brand" : "text-danger"}`}>{tk(p.net)}</td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </Card>
      <div className="space-y-4">
        {periods.slice(0, 2).map((p, i) => (
          <Card key={i} title={heads[i]}>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between"><span className="text-muted">{t("Gross margin")}</span><span className="num font-medium text-ink">{((p.gross / Math.max(1, p.revenue)) * 100).toFixed(1)}%</span></div>
              <div className="flex justify-between"><span className="text-muted">{t("Net margin")}</span><span className={`num font-semibold ${p.net >= 0 ? "text-ok" : "text-danger"}`}>{((p.net / Math.max(1, p.revenue)) * 100).toFixed(1)}%</span></div>
              <div className="flex justify-between"><span className="text-muted">{t("Paddy milled")}</span><span className="num text-ink">{(p.milled / 1000).toFixed(0)} t</span></div>
              <div className="flex justify-between"><span className="text-muted">{t("Net profit per maund")}</span><span className="num text-ink">{tk(p.net / Math.max(1, p.milled / 40))}</span></div>
            </div>
          </Card>
        ))}
        <p className="text-xs text-muted">Paddy consumed is valued at actual lot cost for batches in the period (FIFO), and at the seasonal average rate for earlier months. Rice produced but not yet sold is carried to stock at net cost per kg (by-product credit method).</p>
      </div>
    </div>
  );
}

// ---------------- Balance Sheet ----------------
function Line({ label, value, sub, strong }: { label: string; value: number; sub?: string; strong?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 border-b border-line/60 py-2 ${strong ? "font-semibold" : ""}`}>
      <div className={strong ? "text-ink" : "text-ink/90"}>
        {label}
        {sub && <div className="text-xs font-normal text-muted">{sub}</div>}
      </div>
      <div className="num text-right text-ink">{tk(value)}</div>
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
  const totalAssets = db.fixedAssets + s.total + receivables + dadon + liquid;
  const totalLiab = payables + db.loan.outstanding;
  const reserves = totalAssets - totalLiab - db.capital;
  const totalEq = db.capital + reserves;

  return (
    <div>
      <div className="mb-3 text-sm text-muted">{t("Statement of financial position as on")} {fmtDate(DEMO_TODAY)}</div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={t("Assets")}>
          <div className="text-xs font-semibold uppercase tracking-wide text-brand">{t("Non-current assets")}</div>
          <Line label="Property, plant & machinery" sub="Land, building, Satake/Buhler line, dryer, boiler (net)" value={db.fixedAssets} />
          <div className="mt-4 text-xs font-semibold uppercase tracking-wide text-brand">{t("Current assets")}</div>
          <Line label="Inventory: paddy" sub={`${(s.paddyKg / 1000).toFixed(0)} t at cost`} value={s.paddyVal} />
          <Line label="Inventory: finished rice" sub={`${(s.riceKg / 1000).toFixed(0)} t at selling rate`} value={s.riceVal} />
          <Line label="Inventory: by-products" sub={`${(s.byKg / 1000).toFixed(0)} t`} value={s.byVal} />
          <Line label="Trade receivables" sub={`${db.customers.filter((c) => c.receivable > 0).length} customers`} value={receivables} />
          <Line label="Advances to suppliers (dadon)" value={dadon} />
          <Line label="Cash, bank & mobile wallets" sub={`Cash ${tkShort(b.cash)} · Bank ${tkShort(b.bank)} · bKash ${tkShort(b.bkash)} · Nagad ${tkShort(b.nagad)}`} value={liquid} />
          <div className="mt-3 flex justify-between rounded-lg bg-brand-soft px-3 py-2.5 font-bold text-ink">
            <span>{t("Total assets")}</span>
            <span className="num">{tk(totalAssets)}</span>
          </div>
        </Card>
        <Card title={t("Liabilities & equity")}>
          <div className="text-xs font-semibold uppercase tracking-wide text-brand">{t("Equity")}</div>
          <Line label="Paid-up share capital" value={db.capital} />
          <Line label="Retained earnings & reserves" sub="Balancing figure" value={reserves} />
          <Line strong label="Total equity" value={totalEq} />
          <div className="mt-4 text-xs font-semibold uppercase tracking-wide text-brand">{t("Current liabilities")}</div>
          <Line label="Cash credit (hypothecation)" sub={db.loan.bank} value={db.loan.outstanding} />
          <Line label="Trade payables: paddy suppliers" sub={`${db.suppliers.filter((x) => x.payable > 0).length} suppliers`} value={payables} />
          <Line strong label="Total liabilities" value={totalLiab} />
          <div className="mt-3 flex justify-between rounded-lg bg-brand-soft px-3 py-2.5 font-bold text-ink">
            <span>{t("Total liabilities & equity")}</span>
            <span className="num">{tk(totalLiab + totalEq)}</span>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-lg border border-line p-3">
              <div className="text-xs text-muted">{t("Current ratio")}</div>
              <div className="num mt-1 font-semibold text-ink">{((s.total + receivables + dadon + liquid) / totalLiab).toFixed(2)}</div>
            </div>
            <div className="rounded-lg border border-line p-3">
              <div className="text-xs text-muted">{t("Debt / equity")}</div>
              <div className="num mt-1 font-semibold text-ink">{(db.loan.outstanding / totalEq).toFixed(2)}</div>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

// ---------------- Day Book ----------------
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

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t("Vouchers")} value={rows.length.toLocaleString("en-IN")} />
        <Stat label={t("Receipts")} value={tkShort(inflow)} tone="ok" />
        <Stat label={t("Payments")} value={tkShort(outflow)} tone="danger" />
        <Stat label={t("Net")} value={tkShort(inflow - outflow)} />
      </div>
      <Card pad={false} title={t("Day Book")} actions={
        <div className="flex flex-wrap items-center gap-2">
          <Input placeholder="Search voucher, party..." value={q} onChange={(e) => setQ(e.target.value)} className="!w-48 !py-1.5" />
          <Select value={kind} onChange={(e) => setKind(e.target.value)} className="!w-auto !py-1.5" options={[{ value: "all", label: "All types" }, { value: "Receipt", label: "Receipts" }, { value: "Payment", label: "Payments" }, { value: "Expense", label: "Expenses" }]} />
          <Select value={range} onChange={(e) => setRange(e.target.value)} className="!w-auto !py-1.5" options={[{ value: "1", label: "Today" }, { value: "7", label: "Last 7 days" }, { value: "30", label: "Last 30 days" }, { value: "all", label: "All" }]} />
        </div>
      }>
        <Table<DayBookEntry>
          rows={rows}
          rowKey={(r) => r.key}
          maxRows={200}
          cols={[
            { key: "d", header: t("Date"), cell: (r) => <span className="whitespace-nowrap">{fmtDate(r.date)}</span> },
            { key: "v", header: t("Voucher"), cell: (r) => <span className="font-mono text-xs">{r.voucher}</span> },
            { key: "t", header: t("Type"), cell: (r) => <Badge tone={r.type === "Receipt" ? "ok" : r.type === "Payment" ? "warn" : "neutral"}>{r.type}</Badge> },
            { key: "a", header: t("Account (Dr / Cr)"), cell: (r) => <div className="text-sm"><div><span className="text-muted">Dr</span> {r.dr}</div><div className="pl-4"><span className="text-muted">Cr</span> {r.cr}</div></div> },
            { key: "n", header: t("Narration"), cell: (r) => <span className="text-xs text-muted">{r.narration}</span> },
            { key: "m", header: t("Mode"), cell: (r) => METHOD_LABEL[r.method] },
            { key: "dr", header: t("Receipt"), align: "right", cell: (r) => (r.inflow ? <span className="text-ok">{tk(r.amount)}</span> : "") },
            { key: "cr", header: t("Payment"), align: "right", cell: (r) => (!r.inflow ? tk(r.amount) : "") },
          ]}
        />
      </Card>
    </div>
  );
}

// ---------------- Expenses ----------------
function Expenses({ db }: DbProp) {
  const t = useT();
  const [head, setHead] = useState("all");
  const [period, setPeriod] = useState("month");
  const from = period === "month" ? monthStart(DEMO_TODAY) : period === "last" ? monthStart(addDays(monthStart(DEMO_TODAY), -1)) : "";
  const to = period === "last" ? addDays(monthStart(DEMO_TODAY), -1) : DEMO_TODAY;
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

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card title={t("Expenses by head")} actions={
        <Select value={period} onChange={(e) => setPeriod(e.target.value)} className="!w-auto !py-1.5" options={[{ value: "month", label: "This month" }, { value: "last", label: "Last month" }, { value: "all", label: "All (60 days)" }]} />
      }>
        <div className="mb-4">
          <div className="text-xs uppercase tracking-wide text-muted">{t("Total")}</div>
          <div className="num text-2xl font-semibold text-ink">{tk(total)}</div>
        </div>
        <ul className="space-y-3">
          {byHead.map((h) => (
            <li key={h.head}>
              <button className="w-full text-left" onClick={() => setHead(head === h.head ? "all" : h.head)}>
                <div className="mb-1 flex justify-between text-sm">
                  <span className={head === h.head ? "font-semibold text-brand" : "text-ink"}>{EXPENSE_HEAD_LABEL[h.head]}</span>
                  <span className="num text-ink">{tkShort(h.amount)}</span>
                </div>
                <Progress value={(h.amount / Math.max(1, total)) * 100} tone={h.head === "interest" ? "gold" : "brand"} />
                <div className="mt-0.5 text-[11px] text-muted">{h.count} vouchers · {((h.amount / Math.max(1, total)) * 100).toFixed(1)}%</div>
              </button>
            </li>
          ))}
        </ul>
      </Card>
      <Card title={head === "all" ? t("All expenses") : EXPENSE_HEAD_LABEL[head as Expense["head"]]} pad={false} className="lg:col-span-2" actions={
        <Select value={head} onChange={(e) => setHead(e.target.value)} className="!w-auto !py-1.5" options={[{ value: "all", label: "All heads" }, ...Object.entries(EXPENSE_HEAD_LABEL).map(([value, label]) => ({ value, label }))]} />
      }>
        <Table
          rows={rows}
          rowKey={(e) => e.id}
          maxRows={120}
          cols={[
            { key: "d", header: t("Date"), cell: (e) => fmtDate(e.date) },
            { key: "i", header: t("Voucher"), cell: (e) => <span className="font-mono text-xs">{e.id}</span> },
            { key: "h", header: t("Head"), cell: (e) => EXPENSE_HEAD_LABEL[e.head] },
            { key: "n", header: t("Note"), cell: (e) => <span className="text-muted">{e.note}</span> },
            { key: "m", header: t("Mode"), cell: (e) => <Badge>{METHOD_LABEL[e.method]}</Badge> },
            { key: "a", header: t("Amount"), align: "right", cell: (e) => tk(e.amount) },
          ]}
        />
      </Card>
      <div className="lg:col-span-3 flex items-center gap-2 text-xs text-muted">
        <Landmark size={14} /> Interest is debited by the bank on the 5th of each month against the CC account.
      </div>
    </div>
  );
}
