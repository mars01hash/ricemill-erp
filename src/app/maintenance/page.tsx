"use client";

import { ChevronRight } from "lucide-react";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTooltip, Legend as ChartLegend, SERIES, SegmentedBar, axisProps, gridProps, lineProps } from "@/components/charts";
import { Pills } from "@/components/commercial-ui";
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Stat, Table, Tabs, Toast, type Col } from "@/components/ui";
import { DEMO_TODAY } from "@/lib/config";
import { PROC } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { useDb } from "@/lib/store";
import type { Machine, MaintenanceLog, SparePart } from "@/lib/types";
import { addDays, cn, daysBetween, fmtDate, fmtDay, kg, monthLabel, num, tk, tkShort, tons, uid } from "@/lib/util";

const MONTH = DEMO_TODAY.slice(0, 7);
const SHIFT_HOURS = 20; // two 10-hour shifts, Fridays closed
const PROCESS_ORDER = ["Intake", "Parboiling", "Drying", "Milling", "Sorting", "Grading", "Packing", "Utility"];

type MStatus = Machine["status"];
const STATUS: Record<MStatus, { label: string; tone: "ok" | "neutral" | "danger" | "warn"; dot: string }> = {
  running: { label: "Running", tone: "ok", dot: "bg-ok" },
  idle: { label: "Idle", tone: "neutral", dot: "bg-muted" },
  breakdown: { label: "Breakdown", tone: "danger", dot: "bg-danger" },
  service: { label: "In service", tone: "warn", dot: "bg-warn" },
};
type TabId = "plant" | "utilities" | "maintenance" | "spares";

export default function MaintenancePage() {
  const t = useT();
  const db = useDb();
  const [tab, setTab] = useState<TabId>("plant");
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);
  const machineName = useMemo(() => new Map(db.machines.map((m) => [m.id, m.name])), [db.machines]);
  const lowSpares = db.spares.filter((s) => s.qty < s.min).length;

  return (
    <div>
      <PageHeader
        title={t("Maintenance & Utilities")}
        subtitle={`${db.machines.length} ${t("machines")} · ${num(db.machines.reduce((a, m) => a + m.kw, 0))} kW connected load`}
        actions={
          <Button variant="danger" onClick={() => setOpen(true)}>
            {t("Log breakdown")}
          </Button>
        }
      />
      <Tabs<TabId>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "plant", label: t("Plant") },
          { id: "utilities", label: t("Utilities") },
          { id: "maintenance", label: `${t("Maintenance")} (${db.maintenance.length})` },
          { id: "spares", label: lowSpares ? `${t("Spares")} · ${lowSpares} low` : t("Spares") },
        ]}
      />
      <div key={tab} className="animate-in">
        {tab === "plant" && <Plant db={db} />}
        {tab === "utilities" && <Utilities db={db} />}
        {tab === "maintenance" && <Maintenance db={db} machineName={machineName} />}
        {tab === "spares" && <Spares db={db} />}
      </div>

      <LogModal
        open={open}
        onClose={() => setOpen(false)}
        machines={db.machines}
        onSave={(rec, status) => {
          db.addRecord("maintenance", rec);
          if (status) db.updateRecord("machines", rec.machineId, { status });
          setOpen(false);
          setToast(`${rec.id} logged for ${machineName.get(rec.machineId)}${status ? `, status set to ${STATUS[status].label.toLowerCase()}` : ""}`);
        }}
      />
      <Toast msg={toast} onDone={clearToast} />
    </div>
  );
}

type DbProp = { db: ReturnType<typeof useDb.getState> };

/** Operating days so far this month (Fridays closed). */
function operatingDays() {
  let n = 0;
  for (let d = MONTH + "-01"; d <= DEMO_TODAY; d = addDays(d, 1)) if (new Date(d + "T00:00:00Z").getUTCDay() !== 5) n++;
  return n;
}

/* ------------------------------------------------------------------ */
/* Plant                                                               */
/* ------------------------------------------------------------------ */
function Plant({ db }: DbProp) {
  const monthLogs = db.maintenance.filter((l) => l.date.startsWith(MONTH));
  const breakdowns = monthLogs.filter((l) => l.kind === "breakdown");
  const breakdownHrs = breakdowns.reduce((a, l) => a + l.downtimeHrs, 0);
  const plannedHrs = monthLogs.filter((l) => l.kind === "preventive").reduce((a, l) => a + l.downtimeHrs, 0);
  const lineHours = operatingDays() * SHIFT_HOURS;
  const availability = Math.max(0, 1 - breakdownHrs / Math.max(1, lineHours)) * 100;
  const mttr = breakdowns.length ? breakdownHrs / breakdowns.length : 0;
  const mtbf = breakdowns.length ? lineHours / breakdowns.length : lineHours;
  const counts = (Object.keys(STATUS) as MStatus[]).map((s) => ({ s, n: db.machines.filter((m) => m.status === s).length }));
  const running = counts.find((c) => c.s === "running")?.n ?? 0;
  const overdue = db.machines.filter((m) => m.nextService < DEMO_TODAY);
  const dueSoon = db.machines.filter((m) => m.nextService >= DEMO_TODAY && daysBetween(DEMO_TODAY, m.nextService) <= 7);
  const down = db.machines.filter((m) => m.status === "breakdown");

  const sections = useMemo(() => {
    const m = new Map<string, Machine[]>();
    for (const x of db.machines) m.set(x.section, [...(m.get(x.section) ?? []), x]);
    return [...m.entries()].sort((a, b) => PROCESS_ORDER.indexOf(a[0]) - PROCESS_ORDER.indexOf(b[0]));
  }, [db.machines]);

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden rounded-2xl border border-[#1c2c4a] bg-gradient-to-br from-[#0f1d33] via-[#11244a] to-[#1a2f6b] p-5 text-white shadow-card sm:p-6">
        <div aria-hidden className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-[#4f5ef0]/25 blur-3xl" />
        <div className="relative grid items-end gap-6 lg:grid-cols-[1fr_1.2fr] lg:gap-10">
          <div>
            <div className="text-[11.5px] font-semibold uppercase tracking-[0.12em] text-[#8fb0ff]">Plant status · {monthLabel(MONTH + "-01")}</div>
            <div className="mt-3 text-[13px] text-[#b4c2dc]">Line availability</div>
            <div className="num mt-1 text-[44px] font-semibold leading-none tracking-tight">{availability.toFixed(1)}%</div>
            <div className="mt-2 text-[12.5px] text-[#a3b1cc]">
              {breakdownHrs.toFixed(1)} h breakdown in {num(lineHours)} scheduled line hours
            </div>
          </div>
          <div>
            <div className="flex h-2.5 w-full gap-[2px] overflow-hidden rounded-full bg-white/10">
              {counts.filter((c) => c.n).map((c) => (
                <div key={c.s} style={{ width: `${(c.n / db.machines.length) * 100}%` }} className={c.s === "running" ? "bg-[#7ee2a8]" : c.s === "breakdown" ? "bg-[#ff8a8a]" : c.s === "service" ? "bg-[#ffd27a]" : "bg-white/40"} />
              ))}
            </div>
            <div className="mt-3.5 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
              {counts.map((c) => (
                <div key={c.s}>
                  <div className="flex items-center gap-1.5 text-[11.5px] text-[#b4c2dc]">
                    <span className={cn("h-2 w-2 rounded-sm", c.s === "running" ? "bg-[#7ee2a8]" : c.s === "breakdown" ? "bg-[#ff8a8a]" : c.s === "service" ? "bg-[#ffd27a]" : "bg-white/40")} />
                    {STATUS[c.s].label}
                  </div>
                  <div className="num mt-0.5 text-[18px] font-semibold">{c.n}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="relative mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <HeroTile label="Machines running" value={`${running}/${db.machines.length}`} sub={down.length ? `Down: ${down.map((m) => m.name).join(", ")}` : "No breakdowns"} />
          <HeroTile label="Mean time to repair" value={`${mttr.toFixed(1)} h`} sub={`${breakdowns.length} breakdowns this month`} />
          <HeroTile label="Mean time between failures" value={`${num(mtbf)} h`} sub={`${plannedHrs.toFixed(1)} h planned maintenance`} />
          <HeroTile label="Service due" value={`${overdue.length + dueSoon.length}`} sub={`${overdue.length} overdue · ${dueSoon.length} within 7 days`} />
        </div>
      </section>

      <Card title="Process line">
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
          {sections.map(([section, list], i) => {
            const bad = list.some((m) => m.status === "breakdown");
            const warn = list.some((m) => m.status === "service" || m.nextService < DEMO_TODAY);
            return (
              <li key={section} className={cn("relative rounded-xl border px-3 py-2.5", bad ? "border-danger/40 bg-danger-soft" : warn ? "border-warn/40 bg-warn-soft" : "border-line bg-card-2")}>
                <div className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
                  <span className="num text-ink-2">{i + 1}</span>
                  <ChevronRight size={11} className="opacity-60" />
                  <span className="truncate">{section}</span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-1">
                  {list.map((m) => (
                    <span key={m.id} title={`${m.name}: ${STATUS[m.status].label}`} className={cn("h-2.5 w-2.5 rounded-full ring-2 ring-card", STATUS[m.status].dot)} />
                  ))}
                </div>
                <div className="mt-1 text-[11.5px] text-ink-2">
                  {bad ? "Breakdown" : warn ? "Service due" : `${list.length} ${list.length === 1 ? "machine" : "machines"}`}
                </div>
              </li>
            );
          })}
        </ol>
      </Card>

      <Card title="Machine register" pad={false}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-[13px]">
            <thead>
              <tr className="border-b border-line text-left text-[11px] uppercase tracking-[0.06em] text-muted">
                <th className="px-5 py-3 font-semibold">Machine</th>
                <th className="px-3 py-3 font-semibold">Status</th>
                <th className="px-3 py-3 text-right font-semibold">Run hours</th>
                <th className="px-3 py-3 font-semibold">Service cycle</th>
                <th className="px-3 py-3 font-semibold">Next service</th>
                <th className="px-5 py-3 text-right font-semibold">Set status</th>
              </tr>
            </thead>
            <tbody>
              {sections.map(([section, list]) => (
                <MachineGroup key={section} section={section} list={list} onStatus={(id, s) => db.updateRecord("machines", id, { status: s })} />
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function HeroTile({ label, value, sub }: { label: string; value: string; sub: ReactNode }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur-sm">
      <div className="text-[12px] font-medium text-[#b4c2dc]">{label}</div>
      <div className="num mt-1.5 text-[24px] font-semibold leading-none tracking-tight">{value}</div>
      <div className="mt-1.5 truncate text-[11.5px] text-[#a3b1cc]" title={typeof sub === "string" ? sub : undefined}>
        {sub}
      </div>
    </div>
  );
}

function MachineGroup({ section, list, onStatus }: { section: string; list: Machine[]; onStatus: (id: string, s: MStatus) => void }) {
  return (
    <>
      <tr>
        <td colSpan={6} className="bg-card-2/70 px-5 py-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-brand">
          {section}
        </td>
      </tr>
      {list.map((m) => {
        const st = STATUS[m.status];
        const cycle = Math.max(1, daysBetween(m.lastService, m.nextService));
        const used = Math.min(100, Math.max(0, (daysBetween(m.lastService, DEMO_TODAY) / cycle) * 100));
        const days = daysBetween(DEMO_TODAY, m.nextService);
        return (
          <tr key={m.id} className={cn("border-b border-line/60 transition-colors hover:bg-brand-soft/30", m.status === "breakdown" && "bg-danger-soft/40")}>
            <td className="px-5 py-3">
              <div className="font-medium text-ink">{m.name}</div>
              <div className="text-[11.5px] text-muted">
                {m.id} · {m.make}
                {m.kw ? ` · ${m.kw} kW` : ""}
              </div>
            </td>
            <td className="px-3 py-3">
              <Badge tone={st.tone}>{st.label}</Badge>
            </td>
            <td className="num px-3 py-3 text-right text-ink-2">{num(m.runHours)} h</td>
            <td className="px-3 py-3">
              <div className="w-36">
                <div className="h-1.5 overflow-hidden rounded-full bg-card-3">
                  <div className={cn("h-full rounded-full", days < 0 ? "bg-danger" : days <= 7 ? "bg-warn" : "bg-brand")} style={{ width: `${days < 0 ? 100 : used}%` }} />
                </div>
                <div className="num mt-1 text-[11px] text-muted">Serviced {fmtDay(m.lastService)}</div>
              </div>
            </td>
            <td className="px-3 py-3">
              <div className="num text-ink-2">{fmtDate(m.nextService)}</div>
              <div className={cn("text-[11.5px] font-medium", days < 0 ? "text-danger" : days <= 7 ? "text-warn" : "text-muted")}>{days < 0 ? `Overdue ${-days} ${days === -1 ? "day" : "days"}` : days === 0 ? "Due today" : `In ${days} ${days === 1 ? "day" : "days"}`}</div>
            </td>
            <td className="px-5 py-3 text-right">
              <select
                value={m.status}
                onChange={(e) => onStatus(m.id, e.target.value as MStatus)}
                className="tb-select h-8 cursor-pointer appearance-none rounded-lg border border-line-strong bg-card pl-2.5 pr-8 text-[12.5px] font-medium text-ink shadow-xs outline-none transition hover:border-brand/40 focus:border-brand"
                style={{ backgroundPosition: "right 0.5rem center", backgroundSize: "14px" }}
                aria-label={`Set status for ${m.name}`}
              >
                {(Object.keys(STATUS) as MStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {STATUS[s].label}
                  </option>
                ))}
              </select>
            </td>
          </tr>
        );
      })}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Utilities                                                           */
/* ------------------------------------------------------------------ */
function Utilities({ db }: DbProp) {
  const u = useMemo(() => {
    const from = addDays(DEMO_TODAY, -29);
    const done = db.batches.filter((b) => b.status === "completed" && b.completedAt && b.completedAt >= from);
    let paddyKg = 0,
      kwh = 0,
      husk = 0,
      diesel = 0;
    const byDay = new Map<string, { kg: number; cost: number; kwh: number }>();
    for (const b of done) {
      paddyKg += b.paddyKg;
      kwh += b.kwh ?? 0;
      husk += b.huskFuelKg ?? 0;
      diesel += b.dieselL ?? 0;
      const d = byDay.get(b.completedAt!) ?? { kg: 0, cost: 0, kwh: 0 };
      d.kg += b.paddyKg;
      d.kwh += b.kwh ?? 0;
      d.cost += (b.kwh ?? 0) * PROC.tariff + (b.dieselL ?? 0) * PROC.dieselRate;
      byDay.set(b.completedAt!, d);
    }
    const tonnes = paddyKg / 1000 || 1;
    const series = [...byDay.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, v]) => ({ date: fmtDay(date), cost: Math.round(v.cost / (v.kg / 1000)) }));
    return { paddyKg, tonnes, kwh, husk, diesel, elecCost: kwh * PROC.tariff, dieselCost: diesel * PROC.dieselRate, series, batches: done.length };
  }, [db.batches]);
  const perTon = (u.elecCost + u.dieselCost) / u.tonnes;

  const bills = useMemo(() => {
    const m = new Map<string, { elec: number; diesel: number }>();
    for (const e of db.expenses) {
      if (e.head !== "electricity" && e.head !== "diesel") continue;
      const k = e.date.slice(0, 7);
      const cur = m.get(k) ?? { elec: 0, diesel: 0 };
      if (e.head === "electricity") cur.elec += e.amount;
      else cur.diesel += e.amount;
      m.set(k, cur);
    }
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([month, v]) => ({ month, ...v }));
  }, [db.expenses]);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Energy cost per tonne" value={tk(perTon)} sub={`Power + diesel · ${u.batches} batches, 30 days`} />
        <Stat label="Electricity" value={`${num(u.kwh / u.tonnes, 1)} kWh/t`} sub={`${num(u.kwh)} kWh · ${tkShort(u.elecCost)}`} />
        <Stat label="Diesel (generator)" value={`${num(u.diesel / u.tonnes, 2)} L/t`} sub={`${num(u.diesel)} L · ${tkShort(u.dieselCost)}`} />
        <Stat label="Husk fuel (boiler)" value={`${num(u.husk / u.tonnes)} kg/t`} sub={`${kg(u.husk)} own husk · no cash cost`} />
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Daily energy cost per tonne" subtitle={`৳ per tonne of paddy · 30-day average ${tk(perTon)}`} className="lg:col-span-2">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={u.series} margin={{ top: 8, right: 12, left: -4, bottom: 0 }}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="date" {...axisProps} dy={6} minTickGap={18} />
                <YAxis {...axisProps} width={52} domain={["auto", "auto"]} tickFormatter={(v) => `৳${num(v)}`} />
                <ReferenceLine y={Math.round(perTon)} stroke="var(--total)" strokeDasharray="4 4" />
                <Tooltip cursor={{ stroke: "var(--axis)", strokeWidth: 1 }} content={<ChartTooltip format={(v) => `${tk(v)}/t`} />} />
                <Line type="monotone" dataKey="cost" name="Energy cost" stroke={SERIES[0]} {...lineProps} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title="Energy cost split" subtitle={`${tons(u.paddyKg)} paddy milled, last 30 days`}>
          <SegmentedBar
            format={tkShort}
            parts={[
              { label: `Electricity @ ৳${PROC.tariff}/kWh`, value: u.elecCost, color: SERIES[0] },
              { label: `Diesel @ ৳${PROC.dieselRate}/L`, value: u.dieselCost, color: SERIES[1] },
            ]}
          />
          <div className="mt-5 flex items-center justify-between rounded-xl bg-card-2 px-4 py-3">
            <span className="text-[13px] font-semibold text-ink">Total energy cost</span>
            <span className="num text-[16px] font-bold text-ink">{tk(u.elecCost + u.dieselCost)}</span>
          </div>
        </Card>
      </div>
      <Card title="Utility bills" pad={false}>
        <Table
          rows={bills}
          rowKey={(b) => b.month}
          empty="No utility bills"
          cols={[
            { key: "m", header: "Month paid", cell: (b) => monthLabel(b.month + "-01") },
            { key: "e", header: "Electricity (PDB)", align: "right", cell: (b) => (b.elec ? tk(b.elec) : "-") },
            { key: "k", header: "Implied units", align: "right", cell: (b) => (b.elec ? `${num(b.elec / PROC.tariff)} kWh` : "-") },
            { key: "d", header: "Generator diesel", align: "right", cell: (b) => (b.diesel ? tk(b.diesel) : "-") },
            { key: "t", header: "Total", align: "right", cell: (b) => <span className="font-semibold text-ink">{tk(b.elec + b.diesel)}</span> },
          ]}
        />
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Maintenance                                                         */
/* ------------------------------------------------------------------ */
function Maintenance({ db, machineName }: DbProp & { machineName: Map<string, string> }) {
  const t = useT();
  const [kind, setKind] = useState<"all" | MaintenanceLog["kind"]>("all");
  const monthLogs = db.maintenance.filter((l) => l.date.startsWith(MONTH));
  const cost = monthLogs.reduce((a, l) => a + l.cost, 0);
  const bdHrs = monthLogs.filter((l) => l.kind === "breakdown").reduce((a, l) => a + l.downtimeHrs, 0);
  const pmHrs = monthLogs.filter((l) => l.kind === "preventive").reduce((a, l) => a + l.downtimeHrs, 0);
  const pmShare = (monthLogs.filter((l) => l.kind === "preventive").length / Math.max(1, monthLogs.length)) * 100;

  const byMachine = useMemo(() => {
    const m = new Map<string, { breakdown: number; preventive: number }>();
    for (const l of db.maintenance) {
      const cur = m.get(l.machineId) ?? { breakdown: 0, preventive: 0 };
      cur[l.kind] += l.downtimeHrs;
      m.set(l.machineId, cur);
    }
    return [...m.entries()]
      .map(([id, v]) => ({ name: machineName.get(id) ?? id, Breakdown: Number(v.breakdown.toFixed(1)), Preventive: Number(v.preventive.toFixed(1)), total: v.breakdown + v.preventive }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 8);
  }, [db.maintenance, machineName]);

  const rows = db.maintenance.filter((l) => kind === "all" || l.kind === kind);
  const cols: Col<MaintenanceLog>[] = [
    { key: "date", header: t("Date"), cell: (l) => fmtDate(l.date) },
    { key: "id", header: "Job", cell: (l) => <span className="rounded-md bg-card-3 px-1.5 py-0.5 font-mono text-[11.5px] text-ink-2">{l.id}</span> },
    { key: "m", header: t("Machine"), cell: (l) => <span className="font-medium text-ink">{machineName.get(l.machineId) ?? l.machineId}</span> },
    { key: "kind", header: t("Type"), cell: (l) => <Badge tone={l.kind === "breakdown" ? "danger" : "info"}>{l.kind === "breakdown" ? "Breakdown" : "Preventive"}</Badge> },
    { key: "note", header: t("Work done"), cell: (l) => <span className="text-ink-2">{l.note}</span> },
    { key: "dt", header: t("Downtime"), align: "right", cell: (l) => `${l.downtimeHrs.toFixed(1)} h` },
    { key: "cost", header: t("Cost"), align: "right", cell: (l) => (l.cost ? <span className="font-semibold text-ink">{tk(l.cost)}</span> : <span className="text-muted">-</span>) },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Jobs this month" value={monthLogs.length} sub={`${monthLogs.filter((l) => l.kind === "breakdown").length} breakdown · ${monthLogs.filter((l) => l.kind === "preventive").length} preventive`} />
        <Stat label="Downtime this month" value={`${(bdHrs + pmHrs).toFixed(1)} h`} sub={`${bdHrs.toFixed(1)} h breakdown · ${pmHrs.toFixed(1)} h planned`} />
        <Stat label="Maintenance cost" value={tkShort(cost)} sub="Parts and labour, this month" />
        <Stat label="Planned maintenance share" value={`${pmShare.toFixed(0)}%`} sub="Of jobs; target 70% or more" />
      </div>
      <Card
        title="Downtime by machine"
        subtitle="Hours, last 60 days · top 8"
        actions={<ChartLegend items={[{ label: "Breakdown", color: SERIES[1] }, { label: "Preventive", color: SERIES[0] }]} />}
      >
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={byMachine} layout="vertical" margin={{ left: 8, right: 16, top: 4 }}>
              <CartesianGrid stroke="var(--grid)" horizontal={false} />
              <XAxis type="number" {...axisProps} tickFormatter={(v) => `${v} h`} />
              <YAxis type="category" dataKey="name" {...axisProps} width={170} />
              <Tooltip cursor={{ fill: "var(--card-3)", opacity: 0.6 }} content={<ChartTooltip format={(v) => `${v} h`} />} />
              <Bar dataKey="Breakdown" stackId="d" fill={SERIES[1]} maxBarSize={18} />
              <Bar dataKey="Preventive" stackId="d" fill={SERIES[0]} maxBarSize={18} radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <Card
        title={t("Maintenance log")}
        pad={false}
        actions={
          <Pills
            value={kind}
            onChange={setKind}
            options={[
              { id: "all", label: "All", count: db.maintenance.length },
              { id: "breakdown", label: "Breakdown", count: db.maintenance.filter((l) => l.kind === "breakdown").length },
              { id: "preventive", label: "Preventive", count: db.maintenance.filter((l) => l.kind === "preventive").length },
            ]}
          />
        }
      >
        <Table cols={cols} rows={rows} rowKey={(l) => l.id} />
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Spares                                                              */
/* ------------------------------------------------------------------ */
function Spares({ db }: DbProp) {
  const t = useT();
  const low = db.spares.filter((s) => s.qty < s.min);
  const value = db.spares.reduce((a, s) => a + s.qty * s.rate, 0);
  const reorder = low.reduce((a, s) => a + (s.min * 2 - s.qty) * s.rate, 0);
  const cols: Col<SparePart>[] = [
    { key: "name", header: t("Part"), cell: (s) => <span className="font-medium text-ink">{s.name}</span> },
    {
      key: "lvl",
      header: t("Stock level"),
      cell: (s) => {
        const pct = Math.min(100, (s.qty / Math.max(1, s.min * 2)) * 100);
        const below = s.qty < s.min;
        return (
          <div className="w-40">
            <div className="relative h-1.5 overflow-hidden rounded-full bg-card-3">
              <div className={cn("h-full rounded-full", below ? "bg-danger" : "bg-brand")} style={{ width: `${Math.max(3, pct)}%` }} />
              <span aria-hidden className="absolute inset-y-0 left-1/2 w-px bg-ink/30" />
            </div>
            <div className="num mt-1 text-[11px] text-muted">
              {num(s.qty)} {s.unit} · min {num(s.min)}
            </div>
          </div>
        );
      },
    },
    { key: "rate", header: t("Rate"), align: "right", cell: (s) => tk(s.rate) },
    { key: "val", header: t("Stock value"), align: "right", cell: (s) => <span className="font-semibold text-ink">{tk(s.qty * s.rate)}</span> },
    { key: "st", header: t("Action"), align: "right", cell: (s) => (s.qty < s.min ? <Badge tone="danger">Reorder {num(s.min * 2 - s.qty)} {s.unit}</Badge> : <Badge tone="ok">In stock</Badge>) },
  ];
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Spare parts stock value" value={tkShort(value)} sub={`${db.spares.length} items`} />
        <Stat label="Below minimum" value={low.length} sub={low.length ? low.map((s) => s.name).join(", ") : "All items above minimum"} />
        <Stat label="Reorder value" value={tkShort(reorder)} sub="To restore twice the minimum level" />
        <Stat label="Critical items" value={db.spares.filter((s) => /roll|bearing|belt/i.test(s.name)).length} sub="Rubber rolls, bearings, belts" />
      </div>
      <Card title={t("Spare parts")} subtitle="The line marks the minimum level" pad={false}>
        <Table cols={cols} rows={[...db.spares].sort((a, b) => a.qty / a.min - b.qty / b.min)} rowKey={(s) => s.id} />
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Log breakdown / maintenance                                         */
/* ------------------------------------------------------------------ */
function LogModal({ open, onClose, machines, onSave }: { open: boolean; onClose: () => void; machines: Machine[]; onSave: (r: MaintenanceLog, status: MStatus | null) => void }) {
  const t = useT();
  const [machineId, setMachineId] = useState(machines[0]?.id ?? "");
  const [kind, setKind] = useState<MaintenanceLog["kind"]>("breakdown");
  const [hrs, setHrs] = useState("2");
  const [cost, setCost] = useState("0");
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<"keep" | MStatus>("breakdown");
  const valid = machineId && Number(hrs) >= 0 && note.trim().length > 0;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("Log breakdown / maintenance")}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button
            disabled={!valid}
            onClick={() => {
              onSave(
                { id: uid("MT"), date: DEMO_TODAY, machineId, kind, downtimeHrs: Number(hrs) || 0, cost: Number(cost) || 0, note: note.trim() },
                status === "keep" ? null : status,
              );
              setNote("");
            }}
          >
            {t("Save")}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("Machine")} className="sm:col-span-2">
          <Select value={machineId} onChange={(e) => setMachineId(e.target.value)} options={machines.map((m) => ({ value: m.id, label: `${m.name} (${m.section})` }))} />
        </Field>
        <Field label={t("Type")}>
          <Select
            value={kind}
            onChange={(e) => {
              const k = e.target.value as MaintenanceLog["kind"];
              setKind(k);
              setStatus(k === "breakdown" ? "breakdown" : "service");
            }}
            options={[
              { value: "breakdown", label: "Breakdown" },
              { value: "preventive", label: "Preventive" },
            ]}
          />
        </Field>
        <Field label={t("Set machine status")}>
          <Select
            value={status}
            onChange={(e) => setStatus(e.target.value as "keep" | MStatus)}
            options={[{ value: "keep", label: "No change" }, ...(Object.keys(STATUS) as MStatus[]).map((s) => ({ value: s, label: STATUS[s].label }))]}
          />
        </Field>
        <Field label={t("Downtime (hours)")}>
          <Input type="number" min={0} step={0.5} value={hrs} onChange={(e) => setHrs(e.target.value)} />
        </Field>
        <Field label={t("Repair cost (৳)")}>
          <Input type="number" min={0} step={500} value={cost} onChange={(e) => setCost(e.target.value)} />
        </Field>
        <Field label={t("Note")} className="sm:col-span-2">
          <Input placeholder="e.g. Rubber roll worn out, replaced" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
