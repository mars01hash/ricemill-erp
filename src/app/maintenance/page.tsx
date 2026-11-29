"use client";

import { Clock, Flame, Fuel, Package, Plus, TriangleAlert, Wrench, Zap } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { DEMO_TODAY } from "@/lib/config";
import { PROC } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { useDb } from "@/lib/store";
import type { Machine, MaintenanceLog, SparePart } from "@/lib/types";
import { addDays, cn, daysBetween, fmtDate, fmtDay, kg, num, tk, tkShort, tons, uid } from "@/lib/util";
import { Badge, Button, Card, Field, Input, KV, Modal, PageHeader, Select, Stat, Table, Toast, type Col } from "@/components/ui";

const MONTH = DEMO_TODAY.slice(0, 7);
type MStatus = Machine["status"];
const STATUS: Record<MStatus, { label: string; tone: "ok" | "neutral" | "danger" | "warn"; bar: string }> = {
  running: { label: "Running", tone: "ok", bar: "bg-ok" },
  idle: { label: "Idle", tone: "neutral", bar: "bg-muted" },
  breakdown: { label: "Breakdown", tone: "danger", bar: "bg-danger" },
  service: { label: "In service", tone: "warn", bar: "bg-warn" },
};

export default function MaintenancePage() {
  const t = useT();
  const db = useDb();
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);

  const machineName = useMemo(() => new Map(db.machines.map((m) => [m.id, m.name])), [db.machines]);
  const sections = useMemo(() => {
    const m = new Map<string, Machine[]>();
    for (const x of db.machines) m.set(x.section, [...(m.get(x.section) ?? []), x]);
    return [...m.entries()];
  }, [db.machines]);

  const monthLogs = db.maintenance.filter((l) => l.date.startsWith(MONTH));
  const downtime = monthLogs.reduce((a, l) => a + l.downtimeHrs, 0);
  const breakdownHrs = monthLogs.filter((l) => l.kind === "breakdown").reduce((a, l) => a + l.downtimeHrs, 0);
  const mCost = monthLogs.reduce((a, l) => a + l.cost, 0);
  const running = db.machines.filter((m) => m.status === "running").length;
  const down = db.machines.filter((m) => m.status === "breakdown");
  const overdue = db.machines.filter((m) => m.nextService < DEMO_TODAY).length;
  const lowSpares = db.spares.filter((s) => s.qty < s.min);

  const util = useMemo(() => {
    const from = addDays(DEMO_TODAY, -29);
    const done = db.batches.filter((b) => b.status === "completed" && b.completedAt && b.completedAt >= from);
    let paddyKg = 0,
      kwh = 0,
      husk = 0,
      diesel = 0;
    const byDay = new Map<string, { kg: number; cost: number }>();
    for (const b of done) {
      paddyKg += b.paddyKg;
      kwh += b.kwh ?? 0;
      husk += b.huskFuelKg ?? 0;
      diesel += b.dieselL ?? 0;
      const d = byDay.get(b.completedAt!) ?? { kg: 0, cost: 0 };
      d.kg += b.paddyKg;
      d.cost += (b.kwh ?? 0) * PROC.tariff + (b.dieselL ?? 0) * PROC.dieselRate;
      byDay.set(b.completedAt!, d);
    }
    const tonnes = paddyKg / 1000 || 1;
    const series = [...byDay.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, v]) => ({ date: fmtDay(date), costPerTon: Math.round(v.cost / (v.kg / 1000)) }));
    const elecCost = kwh * PROC.tariff;
    const dieselCost = diesel * PROC.dieselRate;
    return { paddyKg, tonnes, kwh, husk, diesel, elecCost, dieselCost, series, batches: done.length };
  }, [db.batches]);

  const avgEnergy = (util.elecCost + util.dieselCost) / util.tonnes;

  const logCols: Col<MaintenanceLog>[] = [
    { key: "date", header: t("Date"), cell: (l) => fmtDate(l.date) },
    { key: "id", header: "Ref", cell: (l) => <span className="text-muted">{l.id}</span> },
    { key: "m", header: t("Machine"), cell: (l) => machineName.get(l.machineId) ?? l.machineId },
    { key: "kind", header: t("Type"), cell: (l) => <Badge tone={l.kind === "breakdown" ? "danger" : "info"}>{l.kind === "breakdown" ? "Breakdown" : "Preventive"}</Badge> },
    { key: "note", header: t("Note"), cell: (l) => <span className="text-muted">{l.note}</span> },
    { key: "dt", header: t("Downtime"), align: "right", cell: (l) => `${l.downtimeHrs.toFixed(1)} h` },
    { key: "cost", header: t("Cost"), align: "right", cell: (l) => (l.cost ? tk(l.cost) : <span className="text-muted">-</span>) },
  ];

  const spareCols: Col<SparePart>[] = [
    { key: "name", header: t("Part"), cell: (s) => <span className="font-medium">{s.name}</span> },
    {
      key: "qty",
      header: t("In stock"),
      align: "right",
      cell: (s) => (
        <span className={cn(s.qty < s.min && "font-semibold text-danger")}>
          {num(s.qty)} {s.unit}
        </span>
      ),
    },
    { key: "min", header: t("Minimum"), align: "right", cell: (s) => `${num(s.min)} ${s.unit}` },
    { key: "rate", header: t("Rate"), align: "right", cell: (s) => tk(s.rate) },
    { key: "val", header: t("Value"), align: "right", cell: (s) => tk(s.qty * s.rate) },
    { key: "st", header: t("Status"), align: "right", cell: (s) => (s.qty < s.min ? <Badge tone="danger">Below min · reorder {s.min * 2 - s.qty}</Badge> : <Badge tone="ok">OK</Badge>) },
  ];

  return (
    <div>
      <PageHeader
        title={t("Maintenance & Utilities")}
        subtitle={`${db.machines.length} ${t("machines")} · ${t("energy & fuel from completed batches")}`}
        actions={
          <Button variant="danger" onClick={() => setOpen(true)}>
            <Plus size={16} /> {t("Log breakdown")}
          </Button>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label={t("Machines running")} value={`${running}/${db.machines.length}`} sub={down.length ? `${down.length} ${t("in breakdown")}: ${down.map((m) => m.name).join(", ")}` : t("No breakdowns")} tone={down.length ? "danger" : "ok"} icon={<Wrench size={16} />} />
        <Stat label={t("Downtime this month")} value={`${downtime.toFixed(1)} h`} sub={`${breakdownHrs.toFixed(1)} h ${t("breakdown")} · ${(downtime - breakdownHrs).toFixed(1)} h ${t("planned")}`} tone="warn" icon={<Clock size={16} />} />
        <Stat label={t("Maintenance cost")} value={tkShort(mCost)} sub={`${monthLogs.length} ${t("jobs this month")}`} tone="gold" icon={<Wrench size={16} />} />
        <Stat label={t("Energy cost / tonne")} value={tk(avgEnergy)} sub={t("power + diesel, last 30 days")} tone="info" icon={<Zap size={16} />} />
        <Stat label={t("Spares below minimum")} value={lowSpares.length} sub={overdue ? `${overdue} ${t("machines overdue for service")}` : t("Service schedule on track")} tone={lowSpares.length ? "danger" : "ok"} icon={<Package size={16} />} />
      </div>

      <div className="space-y-5">
        {sections.map(([section, list]) => (
          <div key={section}>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">{section}</h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {list.map((m) => (
                <MachineCard key={m.id} m={m} onStatus={(s) => db.updateRecord("machines", m.id, { status: s })} />
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-6 grid gap-4 xl:grid-cols-3">
        <Card title={t("Utilities · last 30 days")} className="xl:col-span-1">
          <div className="mb-3 text-xs text-muted">
            {util.batches} {t("completed batches")} · {tons(util.paddyKg)} {t("paddy milled")}
          </div>
          <div className="space-y-4">
            <UtilRow icon={<Zap size={16} />} tone="text-info" label={t("Electricity")} main={`${num(util.kwh)} kWh`} sub={`${tk(util.elecCost)} @ ৳${PROC.tariff}/kWh`} perTon={`${num(util.kwh / util.tonnes, 1)} kWh/t · ${tk(util.elecCost / util.tonnes)}/t`} />
            <UtilRow icon={<Flame size={16} />} tone="text-gold" label={t("Husk fuel (boiler)")} main={kg(util.husk)} sub={t("Own husk, no cash cost")} perTon={`${num(util.husk / util.tonnes)} kg/t`} />
            <UtilRow icon={<Fuel size={16} />} tone="text-danger" label={t("Diesel (generator)")} main={`${num(util.diesel)} L`} sub={`${tk(util.dieselCost)} @ ৳${PROC.dieselRate}/L`} perTon={`${num(util.diesel / util.tonnes, 2)} L/t · ${tk(util.dieselCost / util.tonnes)}/t`} />
          </div>
          <div className="mt-4 border-t border-line pt-3">
            <KV
              items={[
                [t("Total energy cost"), tk(util.elecCost + util.dieselCost)],
                [t("Per tonne paddy"), tk(avgEnergy)],
              ]}
            />
          </div>
        </Card>
        <Card title={t("Daily energy cost per tonne (৳)")} className="xl:col-span-2">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={util.series} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="var(--grid)" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: "var(--axis)" }} tickLine={false} axisLine={false} minTickGap={16} />
                <YAxis tick={{ fontSize: 11, fill: "var(--axis)" }} tickLine={false} axisLine={false} width={48} domain={["auto", "auto"]} />
                <Tooltip
                  contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 10, fontSize: 12.5, boxShadow: "var(--shadow-lg)", padding: "8px 12px" }} labelStyle={{ color: "var(--text)", fontWeight: 600, marginBottom: 4 }} itemStyle={{ color: "var(--text-2)" }} cursor={{ stroke: "var(--axis)", strokeWidth: 1 }}
                  formatter={(v) => [tk(Number(v)), "Energy ৳/t"]}
                />
                <Line type="monotone" dataKey="costPerTon" stroke="var(--chart-1)" strokeWidth={2} dot={false} activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--card)" }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <div className="mt-6 grid gap-4 xl:grid-cols-5">
        <Card pad={false} title={t("Maintenance log")} className="xl:col-span-3">
          <Table cols={logCols} rows={db.maintenance} rowKey={(l) => l.id} maxRows={15} />
        </Card>
        <Card
          pad={false}
          title={t("Spare parts")}
          className="xl:col-span-2"
          actions={lowSpares.length > 0 && <Badge tone="danger"><TriangleAlert size={12} /> {lowSpares.length} {t("below min")}</Badge>}
        >
          <Table cols={spareCols} rows={db.spares} rowKey={(s) => s.id} />
        </Card>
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

function MachineCard({ m, onStatus }: { m: Machine; onStatus: (s: MStatus) => void }) {
  const st = STATUS[m.status];
  const days = daysBetween(DEMO_TODAY, m.nextService);
  return (
    <div className="relative overflow-hidden rounded-xl border border-line bg-card p-3.5">
      <span className={cn("absolute inset-y-0 left-0 w-1", st.bar)} />
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-ink">{m.name}</div>
          <div className="text-xs text-muted">
            {m.id} · {m.make}
            {m.kw ? ` · ${m.kw} kW` : ""}
          </div>
        </div>
        <Badge tone={st.tone}>
          <span className={cn("h-1.5 w-1.5 rounded-full", st.bar, m.status === "running" && "animate-pulse")} />
          {st.label}
        </Badge>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
        <div>
          <div className="text-muted">Run hours</div>
          <div className="num font-medium text-ink">{num(m.runHours)} h</div>
        </div>
        <div>
          <div className="text-muted">Next service</div>
          <div className="num font-medium text-ink">{fmtDay(m.nextService)}</div>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        {days < 0 ? <Badge tone="danger">Overdue {-days}d</Badge> : days <= 7 ? <Badge tone="warn">Due in {days}d</Badge> : <Badge tone="neutral">In {days}d</Badge>}
        <select
          value={m.status}
          onChange={(e) => onStatus(e.target.value as MStatus)}
          className="rounded-md border border-line bg-card px-1.5 py-1 text-xs text-ink"
          aria-label="Set status"
        >
          {(Object.keys(STATUS) as MStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS[s].label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

function UtilRow({ icon, tone, label, main, sub, perTon }: { icon: React.ReactNode; tone: string; label: string; main: string; sub: string; perTon: string }) {
  return (
    <div className="flex gap-3">
      <span className={cn("mt-0.5 rounded-lg bg-card-2 p-1.5", tone)}>{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-sm text-muted">{label}</span>
          <span className="num font-semibold text-ink">{main}</span>
        </div>
        <div className="flex justify-between gap-2 text-xs text-muted">
          <span>{sub}</span>
          <span className="num">{perTon}</span>
        </div>
      </div>
    </div>
  );
}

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
