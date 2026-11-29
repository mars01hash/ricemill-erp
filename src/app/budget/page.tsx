"use client";

import { Plus, Target } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, ComposedChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTooltip, Legend as ChartLegend, SERIES, axisProps, barProps, gridProps, lineProps } from "@/components/charts";
import { Pills } from "@/components/commercial-ui";
import { Badge, Button, Card, Field, Input, KV, Modal, PageHeader, Progress, Select, Stat, Table, Tabs, Toast } from "@/components/ui";
import { DEMO_TODAY, FY_LABEL } from "@/lib/config";
import { FY_MONTHS, budgetActual, fyForecast } from "@/lib/finance";
import { useT } from "@/lib/i18n";
import { COA, buildLedger } from "@/lib/ledger";
import { useDb, useUi } from "@/lib/store";
import type { Budget } from "@/lib/types";
import { monthLabel, num, pct, tk, tkShort } from "@/lib/util";

type TabId = "bva" | "annual" | "approvals" | "forecast";
const KIND_LABEL: Record<Budget["kind"], string> = { sales: "Sales", production: "Production", procurement: "Procurement", expense: "Expenses", department: "Departments" };
const fmtU = (b: Budget, v: number) => (b.unit === "t" ? `${num(v)} t` : tkShort(v));

export default function BudgetPage() {
  const t = useT();
  const db = useDb();
  const [tab, setTab] = useState<TabId>("bva");
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);
  const L = useMemo(() => buildLedger(db), [db]);
  const approved = db.budgets.filter((b) => b.status === "approved");
  const sales = approved.find((b) => b.id === "BG-S1");
  const now = DEMO_TODAY.slice(0, 7);
  const ytdIdx = FY_MONTHS.filter((m) => m <= now).length;
  const salesAct = sales ? budgetActual(db, L, sales) : [];
  const salesYtdB = sales ? sales.monthly.slice(0, ytdIdx).reduce((a, v) => a + v, 0) : 0;
  const salesYtdA = salesAct.reduce<number>((a, v) => a + (v ?? 0), 0);
  const pending = db.budgets.filter((b) => b.status === "submitted").length;
  return (
    <div>
      <PageHeader title={t("Budget & Control")} subtitle={`${FY_LABEL} · approved by the owner · actuals from the books`} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Approved budgets" value={approved.length} sub={`${pending} waiting for approval`} icon={<Target size={16} />} />
        <Stat label="Sales: year to date" value={tkShort(salesYtdA)} sub={`Budget ${tkShort(salesYtdB)} · ${pct((salesYtdA / (salesYtdB || 1)) * 100, 0)}`} />
        <Stat label="Annual sales budget" value={tkShort(sales?.monthly.reduce((a, v) => a + v, 0) ?? 0)} />
        <Stat label="Months elapsed" value={`${ytdIdx} of 12`} sub={monthLabel(now)} />
      </div>
      <Tabs<TabId> value={tab} onChange={setTab} tabs={[{ id: "bva", label: "Budget vs actual" }, { id: "annual", label: "Annual budget" }, { id: "approvals", label: `Approvals${pending ? ` (${pending})` : ""}` }, { id: "forecast", label: "Forecast" }]} />
      {tab === "bva" && <Bva L={L} />}
      {tab === "annual" && <Annual onToast={setToast} />}
      {tab === "approvals" && <Approvals onToast={setToast} />}
      {tab === "forecast" && <Forecast L={L} />}
      <Toast msg={toast} onDone={clearToast} />
    </div>
  );
}

function Bva({ L }: { L: ReturnType<typeof buildLedger> }) {
  const db = useDb();
  const [kind, setKind] = useState<Budget["kind"]>("sales");
  const rows = db.budgets.filter((b) => b.status === "approved" && b.kind === kind);
  const [sel, setSel] = useState<string>("");
  const b = rows.find((x) => x.id === sel) ?? rows[0];
  const act = b ? budgetActual(db, L, b) : [];
  const now = DEMO_TODAY.slice(0, 7);
  const chart = b ? FY_MONTHS.map((m, i) => ({ m: monthLabel(m).slice(0, 3), budget: b.unit === "t" ? b.monthly[i] : Math.round(b.monthly[i] / 1e5) / 10, actual: act[i] == null ? null : b.unit === "t" ? Math.round(act[i]!) : Math.round(act[i]! / 1e5) / 10 })) : [];
  const ytd = (x: Budget) => {
    const a = budgetActual(db, L, x);
    const idx = a.map((v, i) => (v != null ? i : -1)).filter((i) => i >= 0);
    const bud = idx.reduce((s, i) => s + x.monthly[i], 0);
    const actual = idx.reduce((s, i) => s + (a[i] ?? 0), 0);
    return { bud, actual, months: idx.length };
  };
  const goodWhenOver = kind === "sales" || kind === "production" || kind === "procurement";
  return (
    <div className="space-y-4">
      <Pills value={kind} onChange={(k) => { setKind(k); setSel(""); }} options={(Object.keys(KIND_LABEL) as Budget["kind"][]).map((k) => ({ id: k, label: KIND_LABEL[k] }))} />
      <Card pad={false} title={`${KIND_LABEL[kind]} budget vs actual (year to date)`} subtitle={kind === "expense" || kind === "department" ? "Expense actuals start at go-live (1 Oct); earlier months are left out of the comparison" : undefined}>
        <Table
          rows={rows}
          rowKey={(x) => x.id}
          onRowClick={(x) => setSel(x.id)}
          cols={[
            { key: "l", header: "Line", cell: (x) => <div>{x.label}<div className="text-[11px] font-normal text-muted">{x.kind === "expense" ? `GL ${x.head}` : x.kind === "department" ? x.head : x.head} · v{x.version}</div></div> },
            { key: "y", header: "Annual budget", align: "right", cell: (x) => fmtU(x, x.monthly.reduce((a, v) => a + v, 0)) },
            { key: "b", header: "Budget to date", align: "right", cell: (x) => fmtU(x, ytd(x).bud) },
            { key: "a", header: "Actual to date", align: "right", cell: (x) => fmtU(x, ytd(x).actual) },
            {
              key: "v",
              header: "Variance",
              align: "right",
              cell: (x) => {
                const y = ytd(x);
                const v = y.actual - y.bud;
                const good = goodWhenOver ? v >= 0 : v <= 0;
                return y.months ? <span className={good ? "text-ok" : "text-danger"}>{v >= 0 ? "+" : ""}{fmtU(x, v)} ({pct((v / (y.bud || 1)) * 100, 0)})</span> : "-";
              },
            },
            { key: "u", header: "Used of annual", cell: (x) => { const y = ytd(x); const p = (y.actual / (x.monthly.reduce((a, v) => a + v, 0) || 1)) * 100; return <div className="w-28"><div className="num mb-1 text-xs">{pct(p, 0)}</div><Progress value={p} tone={!goodWhenOver && p > 60 ? "warn" : "brand"} /></div>; } },
          ]}
        />
      </Card>
      {b && (
        <Card title={`${b.label} by month (${b.unit === "t" ? "tonnes" : "৳ million"})`}>
          <div className="h-60">
            <ResponsiveContainer>
              <ComposedChart data={chart} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="m" {...axisProps} />
                <YAxis {...axisProps} width={44} />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--card-3)", opacity: 0.5 }} />
                <Bar dataKey="actual" name="Actual" fill={SERIES[0]} {...barProps} />
                <Line dataKey="budget" name="Budget" stroke={SERIES[2]} {...lineProps} strokeDasharray="5 4" />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <ChartLegend items={[{ label: "Actual", color: SERIES[0] }, { label: "Budget", color: SERIES[2], kind: "line" }]} />
          <div className="mt-1 text-xs text-muted">Months after {monthLabel(now)} show budget only.</div>
        </Card>
      )}
    </div>
  );
}

function Annual({ onToast }: { onToast: (m: string) => void }) {
  const db = useDb();
  const role = useUi((s) => s.role);
  const [edit, setEdit] = useState<Budget | null>(null);
  const kinds = Object.keys(KIND_LABEL) as Budget["kind"][];
  const heads = (k: Budget["kind"]) => (k === "expense" ? COA.filter((a) => a.type === "expense" && a.code !== "8000").map((a) => ({ value: a.code, label: `${a.code} ${a.name}` })) : k === "department" ? db.setup.departments.map((d) => ({ value: d.costCentre, label: `${d.costCentre} ${d.name}` })) : k === "sales" ? [{ value: "sales-value", label: "Sales revenue" }, { value: "sales-qty", label: "Rice sales quantity" }] : k === "production" ? [{ value: "milled", label: "Paddy milled" }] : [{ value: "paddy-qty", label: "Paddy quantity" }, { value: "paddy-value", label: "Paddy value" }]);
  const spreadEven = (b: Budget, annual: number) => ({ ...b, monthly: b.monthly.map((_, i, arr) => Math.round((annual / 12) * (arr.reduce((a, v) => a + v, 0) ? (12 * b.monthly[i]) / arr.reduce((a, v) => a + v, 0) : 1))) });
  return (
    <>
      <Card pad={false} title={`Annual budget ${FY_LABEL}`} actions={["owner", "accountant", "manager"].includes(role) && <Button size="sm" onClick={() => setEdit({ id: `BG-N${db.budgets.length + 1}`, fy: FY_LABEL, kind: "expense", head: "6600", label: "Office & administration", unit: "tk", monthly: new Array(12).fill(100_000), status: "draft", by: role, version: 1 })}><Plus size={14} /> New budget line</Button>}>
        {kinds.map((k) => {
          const rows = db.budgets.filter((b) => b.kind === k);
          if (!rows.length) return null;
          return (
            <div key={k} className="overflow-x-auto">
              <div className="bg-card-2 px-5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">{KIND_LABEL[k]}</div>
              <table className="w-full min-w-max text-[12.5px]">
                <tbody className="num">
                  {rows.map((b) => (
                    <tr key={b.id} className="cursor-pointer border-b border-line/60 hover:bg-brand-soft/40" onClick={() => b.status !== "approved" || role === "owner" ? setEdit({ ...b, monthly: [...b.monthly] }) : undefined}>
                      <td className="w-56 px-5 py-2 text-ink">{b.label} <Badge tone={b.status === "approved" ? "ok" : b.status === "submitted" ? "warn" : b.status === "rejected" ? "danger" : "neutral"}>{b.status}</Badge></td>
                      {b.monthly.map((v, i) => <td key={i} className="px-2 text-right text-ink-2">{b.unit === "t" ? num(v) : num(v / 1e5, 1)}</td>)}
                      <td className="px-5 text-right font-semibold">{fmtU(b, b.monthly.reduce((a, v) => a + v, 0))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })}
        <div className="border-t border-line px-5 py-2 text-xs text-muted">Columns Jul–Jun; money in ৳ lakh, quantities in tonnes.</div>
      </Card>
      {edit && (
        <Modal
          open
          wide
          onClose={() => setEdit(null)}
          title={`Budget line · ${edit.label}`}
          footer={
            <>
              <Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button>
              <Button variant="secondary" onClick={() => { db.saveBudget(edit, false); onToast("Saved as draft."); setEdit(null); }}>Save draft</Button>
              <Button onClick={() => { db.saveBudget({ ...edit, version: edit.status === "approved" ? edit.version + 1 : edit.version }, true); onToast("Submitted to the owner for approval."); setEdit(null); }}>Submit for approval</Button>
            </>
          }
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Type"><Select value={edit.kind} onChange={(e) => { const k = e.target.value as Budget["kind"]; setEdit({ ...edit, kind: k, head: heads(k)[0].value, unit: k === "production" || (k === "procurement" && edit.head === "paddy-qty") ? "t" : "tk" }); }} options={Object.entries(KIND_LABEL).map(([value, label]) => ({ value, label }))} /></Field>
            <Field label="Head"><Select value={edit.head} onChange={(e) => setEdit({ ...edit, head: e.target.value, label: heads(edit.kind).find((h) => h.value === e.target.value)?.label.replace(/^[\w-]+ /, "") ?? edit.label, unit: ["sales-qty", "milled", "paddy-qty"].includes(e.target.value) ? "t" : "tk" })} options={heads(edit.kind)} /></Field>
            <Field label="Annual total" hint="Spread keeping the current monthly pattern"><Input type="number" defaultValue={edit.monthly.reduce((a, v) => a + v, 0)} onBlur={(e) => setEdit(spreadEven(edit, Number(e.target.value)))} /></Field>
            {FY_MONTHS.map((m, i) => (
              <Field key={m} label={monthLabel(m)}><Input type="number" value={edit.monthly[i]} onChange={(e) => setEdit({ ...edit, monthly: edit.monthly.map((v, j) => (j === i ? Number(e.target.value) : v)) })} /></Field>
            ))}
            <Field label="Note" className="sm:col-span-3"><Input value={edit.note ?? ""} onChange={(e) => setEdit({ ...edit, note: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </>
  );
}

function Approvals({ onToast }: { onToast: (m: string) => void }) {
  const db = useDb();
  const role = useUi((s) => s.role);
  const rows = db.budgets.filter((b) => b.status === "submitted");
  return (
    <Card pad={false} title="Budgets waiting for approval">
      <Table
        rows={rows}
        rowKey={(b) => b.id}
        empty="Nothing waiting"
        cols={[
          { key: "l", header: "Budget", cell: (b) => <div>{b.label}<div className="text-[11px] font-normal text-muted">{KIND_LABEL[b.kind]} · v{b.version} · by {b.by}</div></div> },
          { key: "a", header: "Annual", align: "right", cell: (b) => fmtU(b, b.monthly.reduce((a, v) => a + v, 0)) },
          { key: "p", header: "Replaces", align: "right", cell: (b) => { const prev = db.budgets.find((x) => x.status === "approved" && x.kind === b.kind && x.head === b.head && x.id !== b.id); return prev ? fmtU(prev, prev.monthly.reduce((a, v) => a + v, 0)) : "New line"; } },
          { key: "n", header: "Reason", cell: (b) => <span className="text-xs">{b.note ?? "-"}</span> },
          { key: "x", header: "", cell: (b) => (role === "owner" ? <div className="flex justify-end gap-1.5"><Button size="sm" variant="ghost" onClick={() => { db.decideBudget(b.id, false); onToast("Budget sent back."); }}>Reject</Button><Button size="sm" onClick={() => { db.decideBudget(b.id, true); onToast(`${b.label} approved.`); }}>Approve</Button></div> : <span className="text-xs text-muted">Owner approves</span>) },
        ]}
      />
    </Card>
  );
}

function Forecast({ L }: { L: ReturnType<typeof buildLedger> }) {
  const db = useDb();
  const f = fyForecast(db, L);
  const chart = FY_MONTHS.map((m, i) => {
    const s = db.budgets.find((b) => b.id === "BG-S1");
    const a = s ? budgetActual(db, L, s)[i] : null;
    return { m: monthLabel(m).slice(0, 3), actual: a == null ? null : Math.round(a / 1e5) / 10, forecast: a == null && s ? Math.round(s.monthly[i] / 1e5) / 10 : null };
  });
  return (
    <div className="grid gap-4 xl:grid-cols-5">
      <Card title="Financial forecast for the year" className="xl:col-span-2">
        <KV
          items={[
            ["Sales so far", tk(f.salesActual)],
            ["Sales still to come (budget)", tk(f.salesRest)],
            ["Forecast sales for the year", <b key="s">{tk(f.salesFY)}</b>],
            ["Gross margin (books since go-live)", pct(f.marginPct * 100)],
            ["Forecast gross profit", tk(f.grossFY)],
            ["Overheads at current run-rate", tk(f.overheadFY)],
            ["Forecast profit before tax", <b key="p" className={f.pbtFY >= 0 ? "text-ok" : "text-danger"}>{tk(f.pbtFY)}</b>],
          ]}
        />
        <div className="mt-2 text-xs text-muted">Actual months from the books, remaining months from the approved sales budget at today&apos;s margin.</div>
      </Card>
      <Card title="Sales: actual and forecast (৳ million)" className="xl:col-span-3">
        <div className="h-64">
          <ResponsiveContainer>
            <BarChart data={chart} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="m" {...axisProps} />
              <YAxis {...axisProps} width={44} />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--card-3)", opacity: 0.5 }} />
              <Bar dataKey="actual" name="Actual" fill={SERIES[0]} {...barProps} />
              <Bar dataKey="forecast" name="Forecast" fill={SERIES[2]} {...barProps} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <ChartLegend items={[{ label: "Actual", color: SERIES[0] }, { label: "Forecast (budget)", color: SERIES[2] }]} />
      </Card>
    </div>
  );
}
