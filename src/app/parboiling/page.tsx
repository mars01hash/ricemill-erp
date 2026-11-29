"use client";

import { AlertTriangle, Check, CheckCircle2, Circle, Droplets, Flame, Thermometer, Wind } from "lucide-react";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from "recharts";
import { ChartTooltip, SERIES, axisProps, gridProps, lineProps } from "@/components/charts";
import { Badge, Button, Card, Field, Input, KV, Modal, PageBanner, PageHeader, Select, Stat, Table, Tabs, Toast } from "@/components/ui";
import { DEMO_TODAY, KG_PER_MAUND } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { IMG, photoCredit } from "@/lib/images";
import { STAGE_LABEL, STD, UNITS, dryerHours, fmtDur, massBalance, minutes, occupancy, processState, stampNow } from "@/lib/parboil";
import { useDb, useUi } from "@/lib/store";
import type { Batch, ParboilStage } from "@/lib/types";
import { addDays, cn, fmtDate, kg, num, pct, tons } from "@/lib/util";

type TabId = "floor" | "soak" | "steam" | "dry" | "control" | "approvals" | "equipment";
const APPROVERS = ["owner", "manager", "qc"];
const hhmm = (s?: string) => (s ? s.slice(11, 16) : "-");
const dayTime = (s?: string) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)} ${s.slice(11, 16)}` : "-");

export default function ParboilingPage() {
  const t = useT();
  const db = useDb();
  const [tab, setTab] = useState<TabId>("floor");
  const [open, setOpen] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);
  const pb = useMemo(() => db.batches.filter((b) => b.process === "parboiled"), [db.batches]);
  const done = pb.filter((b) => b.parboil?.dry?.end);
  const recent = done.filter((b) => b.date >= addDays(DEMO_TODAY, -21));
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const devs7 = pb.flatMap((b) => b.parboil?.deviations ?? []).filter((d) => d.at >= addDays(DEMO_TODAY, -7));
  const pendingStage = pb.filter((b) => processState(b).needsApproval).length;
  const pendingDone = db.batches.filter((b) => b.status === "completed" && !b.approvedBy).length;

  return (
    <div>
      <PageHeader title={t("Parboiling & Drying")} actions={<Link href="/production/" className="text-[13px] font-semibold text-brand hover:underline">Production batches →</Link>} />
      <PageBanner src={IMG.drying} alt="Workers spreading parboiled paddy to dry" credit={photoCredit(IMG.drying)} eyebrow="Soak · steam · dry" title={`${pb.filter((b) => b.status === "in_progress" && processState(b).stage !== "milling").length} batches in the parboiling plant now`} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Water uptake (21 d)" value={pct(avg(recent.map((b) => massBalance(b).waterGainPct ?? 0)))} sub={`Standard ${STD.soak.gainMin}–${STD.soak.gainMax}%`} icon={<Droplets size={16} />} />
        <Stat label="Final moisture (21 d)" value={pct(avg(recent.map((b) => b.parboil!.dry!.finalMoisture ?? 0)))} sub={`Target ${STD.dry.target}%`} icon={<Wind size={16} />} />
        <Stat label="Re-dried batches" value={pct((recent.filter((b) => (b.parboil?.dry?.passes ?? 1) > 1).length / (recent.length || 1)) * 100, 0)} sub={`${recent.filter((b) => (b.parboil?.dry?.passes ?? 1) > 1).length} of ${recent.length}`} />
        <Stat label="Husk fuel per tonne" value={`${num(avg(recent.map((b) => massBalance(b).huskKg / (b.paddyKg / 1000))))} kg`} sub="Boiler + dryer furnace" icon={<Flame size={16} />} />
        <Stat label="Deviations (7 d)" value={devs7.length} sub={`${pendingStage + pendingDone} approvals waiting`} icon={<AlertTriangle size={16} />} />
      </div>
      <Tabs<TabId>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "floor", label: "Plant floor" },
          { id: "soak", label: "Soaking" },
          { id: "steam", label: "Steaming" },
          { id: "dry", label: "Drying" },
          { id: "control", label: "Process control" },
          { id: "approvals", label: `Deviations & approvals${pendingStage + pendingDone ? ` (${pendingStage + pendingDone})` : ""}` },
          { id: "equipment", label: "Tanks, boiler & dryers" },
        ]}
      />
      {tab === "floor" && <Floor onOpen={setOpen} onToast={setToast} />}
      {tab === "soak" && <SoakLog rows={pb} onOpen={setOpen} />}
      {tab === "steam" && <SteamLog rows={pb} onOpen={setOpen} />}
      {tab === "dry" && <DryLog rows={pb} onOpen={setOpen} />}
      {tab === "control" && <Control rows={pb} onOpen={setOpen} />}
      {tab === "approvals" && <Approvals rows={pb} onOpen={setOpen} onToast={setToast} />}
      {tab === "equipment" && <Equipment />}
      {open && <BatchModal id={open} onClose={() => setOpen(null)} onToast={setToast} />}
      <Toast msg={toast} onDone={clearToast} />
    </div>
  );
}

const useVName = () => {
  const v = useDb((s) => s.varieties);
  return (id: string) => v.find((x) => x.id === id)?.name ?? id;
};

/* ------------------------------------------------------------------ */
/* Plant floor                                                         */
/* ------------------------------------------------------------------ */
function Floor({ onOpen, onToast }: { onOpen: (id: string) => void; onToast: (m: string) => void }) {
  const db = useDb();
  const vName = useVName();
  const occ = occupancy(db.batches);
  const now = stampNow();
  const active = db.batches.filter((b) => b.process === "parboiled" && b.status !== "completed" && processState(b).stage !== "milling");
  const target = (b: Batch, stage: ParboilStage) => (stage === "soak" ? (b.parboil?.soak?.targetHrs ?? 3.5) * 60 : stage === "steam" ? b.parboil?.steam?.targetMin ?? 12 : STD.dry.hrsMax * 60);
  return (
    <div className="space-y-4">
      <Card title="Units">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 xl:grid-cols-10">
          {UNITS.map((u) => {
            const o = occ.get(u.id);
            const mc = db.machines.find((m) => m.id === u.machineId);
            const down = mc && (mc.status === "breakdown" || mc.status === "service");
            const el = o ? minutes(o.since, now) : 0;
            const over = o && el > target(o.batch, o.stage);
            const last = o ? (o.batch.parboil?.[o.stage]?.readings.at(-1)) : undefined;
            return (
              <button key={u.id} disabled={!o} onClick={() => o && onOpen(o.batch.id)} className={cn("rounded-xl border p-2.5 text-left", down ? "border-danger/40 bg-danger-soft" : o ? "border-gold/40 bg-gold-soft" : "border-line bg-card-2")}>
                <div className="flex items-center justify-between text-sm font-semibold text-ink">{u.id}{u.kind === "boiler" ? <Flame size={13} /> : u.kind === "tank" ? <Droplets size={13} /> : <Wind size={13} />}</div>
                <div className="truncate text-[11px] text-muted">{u.name}</div>
                {down ? (
                  <div className="mt-1 text-[11px] font-semibold text-danger">{mc!.status}</div>
                ) : o ? (
                  <>
                    <div className="mt-1 text-[11px] font-semibold text-ink">{o.batch.id}</div>
                    <div className={cn("num text-[11px]", over ? "font-semibold text-danger" : "text-muted")}>{fmtDur(el)}</div>
                    {last && <div className="num text-[11px] text-ink-2">{last.tempC != null ? `${last.tempC}°C ` : ""}{last.pressureBar != null ? `${last.pressureBar} bar ` : ""}{last.moisture != null ? `${last.moisture}%` : ""}</div>}
                  </>
                ) : (
                  <div className="mt-1 text-[11px] text-ok">Free</div>
                )}
              </button>
            );
          })}
        </div>
      </Card>
      <Card title={`Batches in the parboiling plant (${active.length})`}>
        {active.length === 0 && <div className="text-sm text-muted">Nothing in process. Plan a parboiled batch in Production to start soaking.</div>}
        <div className="space-y-3">
          {active.map((b) => <BatchRow key={b.id} b={b} vName={vName} onOpen={onOpen} onToast={onToast} />)}
        </div>
      </Card>
    </div>
  );
}

function Stepper({ b }: { b: Batch }) {
  const p = b.parboil;
  const st = processState(b);
  const steps: { k: ParboilStage | "milling"; label: string; done: boolean; at?: string }[] = [
    { k: "soak", label: "Soak", done: !!p?.approvals.some((a) => a.stage === "soak"), at: p?.soak?.start },
    { k: "steam", label: "Steam", done: !!p?.approvals.some((a) => a.stage === "steam"), at: p?.steam?.start },
    { k: "dry", label: (p?.dry?.passes ?? 1) > 1 ? `Dry (pass ${p!.dry!.passes})` : "Dry", done: !!p?.approvals.some((a) => a.stage === "dry"), at: p?.dry?.start },
    { k: "milling", label: "Milling", done: b.status === "completed", at: undefined },
  ];
  return (
    <ol className="flex flex-wrap items-center gap-1">
      {steps.map((s, i) => (
        <li key={s.k} className="flex items-center gap-1 text-xs">
          {i > 0 && <span className="mx-1 h-px w-5 bg-line-strong" />}
          {s.done ? <CheckCircle2 size={15} className="text-ok" /> : st.stage === s.k ? <Circle size={15} className={st.running ? "animate-pulse text-gold" : "text-warn"} /> : <Circle size={15} className="text-line-strong" />}
          <span className={st.stage === s.k ? "font-semibold text-ink" : s.done ? "text-ink" : "text-muted"}>{s.label}</span>
          {s.at && <span className="num text-muted">{hhmm(s.at)}</span>}
        </li>
      ))}
    </ol>
  );
}

type Dialog = { kind: "soakStart" | "reading" | "soakEnd" | "steamStart" | "steamEnd" | "dryStart" | "dryEnd" | "approve"; stage?: ParboilStage };

function BatchRow({ b, vName, onOpen, onToast }: { b: Batch; vName: (id: string) => string; onOpen: (id: string) => void; onToast: (m: string) => void }) {
  const role = useUi((s) => s.role);
  const [dlg, setDlg] = useState<Dialog | null>(null);
  const st = processState(b);
  const can = ["owner", "manager", "qc"].includes(role);
  const devs = b.parboil?.deviations.length ?? 0;
  return (
    <div className="rounded-lg border border-line p-3">
      <div className="flex flex-wrap items-center gap-2">
        <button className="font-semibold text-ink hover:text-brand" onClick={() => onOpen(b.id)}>{b.id}</button>
        <span className="text-sm text-muted">{vName(b.varietyId)} · {tons(b.paddyKg)} · Shift {b.shift}</span>
        {devs > 0 && <Badge tone="warn">{devs} deviation{devs > 1 ? "s" : ""}</Badge>}
        <div className="ml-auto flex flex-wrap gap-1.5">
          {st.stage === "planned" && <Button size="sm" onClick={() => setDlg({ kind: "soakStart" })}>Start soaking</Button>}
          {st.running && <Button size="sm" variant="secondary" onClick={() => setDlg({ kind: "reading", stage: st.stage as ParboilStage })}><Thermometer size={14} /> Reading</Button>}
          {st.stage === "soak" && st.running && <Button size="sm" onClick={() => setDlg({ kind: "soakEnd" })}>Drain & weigh</Button>}
          {st.stage === "steam" && !st.running && !st.needsApproval && <Button size="sm" onClick={() => setDlg({ kind: "steamStart" })}>Start steaming</Button>}
          {st.stage === "steam" && st.running && <Button size="sm" onClick={() => setDlg({ kind: "steamEnd" })}>End steaming</Button>}
          {st.stage === "dry" && !st.running && !st.needsApproval && <Button size="sm" onClick={() => setDlg({ kind: "dryStart" })}>Load dryers</Button>}
          {st.stage === "dry" && st.running && <Button size="sm" onClick={() => setDlg({ kind: "dryEnd" })}>Final moisture test</Button>}
          {st.needsApproval && (can ? <Button size="sm" variant="gold" onClick={() => setDlg({ kind: "approve", stage: st.needsApproval! })}>Approve {STAGE_LABEL[st.needsApproval].toLowerCase()}</Button> : <Badge tone="warn">Awaiting {STAGE_LABEL[st.needsApproval].toLowerCase()} approval</Badge>)}
        </div>
      </div>
      <div className="mt-2"><Stepper b={b} /></div>
      {dlg && <StageDialog b={b} dlg={dlg} onClose={() => setDlg(null)} onToast={onToast} />}
    </div>
  );
}

function StageDialog({ b, dlg, onClose, onToast }: { b: Batch; dlg: Dialog; onClose: () => void; onToast: (m: string) => void }) {
  const db = useDb();
  const occ = occupancy(db.batches);
  const p = b.parboil;
  const tankCount = Math.ceil(b.paddyKg / 10_000);
  const freeTanks = UNITS.filter((u) => u.kind === "tank" && !occ.has(u.id)).map((u) => u.id);
  const freeDryers = UNITS.filter((u) => (u.kind === "dryer" || u.kind === "chatal") && !occ.has(u.id));
  const wet = p?.soak?.wetKg ?? Math.round(b.paddyKg * 1.29);
  const [f, setF] = useState(() => ({
    tanks: freeTanks.slice(0, tankCount),
    waterL: Math.round(b.paddyKg * STD.soak.waterPerKg),
    waterTemp: 70,
    targetHrs: 3.5,
    operator: b.supervisor,
    tempC: dlg.stage === "steam" ? 108 : dlg.stage === "dry" ? 65 : 70,
    pressure: 0.9,
    moisture: dlg.stage === "dry" ? Math.max(14, (p?.dry?.readings.at(-1)?.moisture ?? 30) - 3) : 0,
    wetKg: Math.round(b.paddyKg * 1.29),
    targetMin: 12,
    fuel: dlg.kind === "steamEnd" ? Math.round((b.paddyKg / 1000) * STD.steam.huskPerT) : Math.round((b.paddyKg / 1000) * STD.dry.huskPerT),
    kwh: dlg.kind === "steamEnd" ? Math.round((b.paddyKg / 1000) * 2.2) : Math.round((b.paddyKg / 1000) * 8.5),
    dryers: freeDryers.filter((u) => u.kind === "dryer").map((u) => u.id),
    inlet: 65,
    targetMoisture: STD.dry.target,
    initial: 32,
    final: 13.6,
    dryKg: Math.round(b.paddyKg * 0.988),
    note: "",
  }));
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const toggle = (k: "tanks" | "dryers", id: string) => set(k, f[k].includes(id) ? f[k].filter((x) => x !== id) : [...f[k], id]);
  const dryCap = f.dryers.reduce((a, d) => a + (UNITS.find((u) => u.id === d)?.capacityKg ?? 0), 0);
  const titles: Record<Dialog["kind"], string> = { soakStart: "Start soaking", reading: `${STAGE_LABEL[dlg.stage ?? "soak"]} reading`, soakEnd: "Drain & weigh soaked paddy", steamStart: "Start steaming", steamEnd: "End steaming", dryStart: "Load dryers", dryEnd: "Final moisture test", approve: `Approve ${STAGE_LABEL[dlg.stage ?? "soak"].toLowerCase()}` };
  const save = () => {
    let err: string | null = null;
    if (dlg.kind === "soakStart") err = db.startSoak(b.id, { tankIds: f.tanks, waterL: f.waterL, waterTempC: f.waterTemp, targetHrs: f.targetHrs, operator: f.operator });
    if (dlg.kind === "reading") {
      const n = db.addProcessReading(b.id, dlg.stage!, dlg.stage === "soak" ? { tempC: f.tempC } : dlg.stage === "steam" ? { tempC: f.tempC, pressureBar: f.pressure } : { tempC: f.tempC, moisture: f.moisture });
      onToast(n ? `Reading saved with ${n} deviation${n > 1 ? "s" : ""}.` : "Reading saved: within standard.");
      return onClose();
    }
    if (dlg.kind === "soakEnd") db.endSoak(b.id, f.wetKg);
    if (dlg.kind === "steamStart") err = db.startSteam(b.id, { boilerId: "B1", targetMin: f.targetMin, operator: f.operator });
    if (dlg.kind === "steamEnd") db.endSteam(b.id, { fuelHuskKg: f.fuel, kwh: f.kwh });
    if (dlg.kind === "dryStart") err = db.startDry(b.id, { dryerIds: f.dryers, inletTempC: f.inlet, targetMoisture: f.targetMoisture, initialMoisture: f.initial, operator: f.operator });
    if (dlg.kind === "dryEnd") {
      const r = db.endDry(b.id, { finalMoisture: f.final, dryKg: f.dryKg, fuelHuskKg: f.fuel, kwh: f.kwh });
      onToast(r === "redry" ? `Moisture ${f.final}% is above ${STD.dry.finalMax}%. Tempering, then another pass.` : "Drying finished. Awaiting QC approval to release to milling.");
      return onClose();
    }
    if (dlg.kind === "approve") db.approveStage(b.id, dlg.stage!, f.note || undefined);
    if (err) return onToast(err);
    onToast(`${titles[dlg.kind]}: done.`);
    onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={`${titles[dlg.kind]} · ${b.id}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={save}>{dlg.kind === "approve" ? "Approve" : "Save"}</Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {dlg.kind === "soakStart" && (
          <>
            <div className="sm:col-span-2">
              <div className="mb-1.5 text-[12.5px] font-semibold text-ink-2">Tanks ({tankCount} needed for {tons(b.paddyKg)})</div>
              <div className="flex flex-wrap gap-1.5">
                {UNITS.filter((u) => u.kind === "tank").map((u) => {
                  const busy = occ.has(u.id);
                  const on = f.tanks.includes(u.id);
                  return <button key={u.id} disabled={busy} type="button" onClick={() => toggle("tanks", u.id)} className={cn("rounded-full border px-3 py-1 text-xs", busy ? "border-line text-muted line-through" : on ? "border-brand bg-brand-soft text-brand" : "border-line text-muted")}>{u.id}</button>;
                })}
              </div>
            </div>
            <Field label="Water filled (L)" hint={`${STD.soak.waterPerKg} L per kg standard`}><Input type="number" value={f.waterL} onChange={(e) => set("waterL", Number(e.target.value))} /></Field>
            <Field label="Water temperature °C" hint={`Hot soak ${STD.soak.tempMin}–${STD.soak.tempMax}°C`}><Input type="number" value={f.waterTemp} onChange={(e) => set("waterTemp", Number(e.target.value))} /></Field>
            <Field label="Target soaking time (h)"><Input type="number" step="0.5" value={f.targetHrs} onChange={(e) => set("targetHrs", Number(e.target.value))} /></Field>
            <Field label="Operator"><Input value={f.operator} onChange={(e) => set("operator", e.target.value)} /></Field>
          </>
        )}
        {dlg.kind === "reading" && (
          <>
            <Field label={dlg.stage === "dry" ? "Dryer air temperature °C" : dlg.stage === "steam" ? "Steam temperature °C" : "Water temperature °C"}><Input type="number" value={f.tempC} onChange={(e) => set("tempC", Number(e.target.value))} /></Field>
            {dlg.stage === "steam" && <Field label="Steam pressure (bar)" hint={`${STD.steam.barMin}–${STD.steam.barMax} bar`}><Input type="number" step="0.05" value={f.pressure} onChange={(e) => set("pressure", Number(e.target.value))} /></Field>}
            {dlg.stage === "dry" && <Field label="Grain moisture %"><Input type="number" step="0.1" value={f.moisture} onChange={(e) => set("moisture", Number(e.target.value))} /></Field>}
          </>
        )}
        {dlg.kind === "soakEnd" && (
          <Field label="Drained (wet) weight kg" className="sm:col-span-2" hint={`Water uptake ${pct((f.wetKg / b.paddyKg - 1) * 100)} · standard ${STD.soak.gainMin}–${STD.soak.gainMax}%`}><Input type="number" value={f.wetKg} onChange={(e) => set("wetKg", Number(e.target.value))} /></Field>
        )}
        {dlg.kind === "steamStart" && (
          <>
            <Field label="Boiler"><Select value="B1" onChange={() => undefined} options={UNITS.filter((u) => u.kind === "boiler").map((u) => ({ value: u.id, label: u.name }))} /></Field>
            <Field label="Target steaming time (min)" hint={`${STD.steam.minMin}–${STD.steam.minMax} min`}><Input type="number" value={f.targetMin} onChange={(e) => set("targetMin", Number(e.target.value))} /></Field>
            <Field label="Boiler operator" className="sm:col-span-2"><Input value={f.operator} onChange={(e) => set("operator", e.target.value)} /></Field>
          </>
        )}
        {(dlg.kind === "steamEnd" || dlg.kind === "dryEnd") && (
          <>
            {dlg.kind === "dryEnd" && (
              <>
                <Field label="Final moisture %" hint={`Release at ${STD.dry.finalMin}–${STD.dry.finalMax}%`}><Input type="number" step="0.1" value={f.final} onChange={(e) => set("final", Number(e.target.value))} /></Field>
                <Field label="Dried paddy weight kg" hint={`Process loss ${pct(((b.paddyKg - f.dryKg) / b.paddyKg) * 100)} of paddy in`}><Input type="number" value={f.dryKg} onChange={(e) => set("dryKg", Number(e.target.value))} /></Field>
              </>
            )}
            <Field label="Husk burnt (kg)" hint={`Standard ${dlg.kind === "steamEnd" ? STD.steam.huskPerT : STD.dry.huskPerT} kg per tonne`}><Input type="number" value={f.fuel} onChange={(e) => set("fuel", Number(e.target.value))} /></Field>
            <Field label="Electricity (kWh, sub-meter)"><Input type="number" value={f.kwh} onChange={(e) => set("kwh", Number(e.target.value))} /></Field>
          </>
        )}
        {dlg.kind === "dryStart" && (
          <>
            <div className="sm:col-span-2">
              <div className="mb-1.5 text-[12.5px] font-semibold text-ink-2">Dryers (wet paddy {tons(wet)}; selected hold {tons(dryCap)})</div>
              <div className="flex flex-wrap gap-1.5">
                {UNITS.filter((u) => u.kind === "dryer" || u.kind === "chatal").map((u) => {
                  const busy = occ.has(u.id);
                  const mc = db.machines.find((m) => m.id === u.machineId);
                  const down = mc && (mc.status === "breakdown" || mc.status === "service");
                  const on = f.dryers.includes(u.id);
                  return <button key={u.id} disabled={busy || !!down} type="button" onClick={() => toggle("dryers", u.id)} className={cn("rounded-full border px-3 py-1 text-xs", busy || down ? "border-line text-muted line-through" : on ? "border-brand bg-brand-soft text-brand" : "border-line text-muted")}>{u.name} · {tons(u.capacityKg, 0)}</button>;
                })}
              </div>
              {dryCap < wet && <div className="mt-1 text-xs text-danger">Not enough dryer capacity selected.</div>}
            </div>
            <Field label="Initial moisture %"><Input type="number" step="0.5" value={f.initial} onChange={(e) => set("initial", Number(e.target.value))} /></Field>
            <Field label="Target moisture %"><Input type="number" step="0.1" value={f.targetMoisture} onChange={(e) => set("targetMoisture", Number(e.target.value))} /></Field>
            <Field label="Hot-air temperature °C" hint={`Keep ${STD.dry.inletMin}–${STD.dry.inletMax}°C`}><Input type="number" value={f.inlet} onChange={(e) => set("inlet", Number(e.target.value))} /></Field>
            <Field label="Dryer operator"><Input value={f.operator} onChange={(e) => set("operator", e.target.value)} /></Field>
          </>
        )}
        {dlg.kind === "approve" && (
          <>
            <div className="text-sm text-muted sm:col-span-2">
              {dlg.stage === "soak" && `Soaked ${p?.soak?.end && p.soak.start ? fmtDur(minutes(p.soak.start, p.soak.end)) : "-"}, uptake ${pct(massBalance(b).waterGainPct ?? 0)}.`}
              {dlg.stage === "steam" && `Steamed ${p?.steam?.end ? fmtDur(minutes(p.steam.start, p.steam.end)) : "-"}, max ${Math.max(0, ...(p?.steam?.readings.map((r) => r.pressureBar ?? 0) ?? []))} bar.`}
              {dlg.stage === "dry" && `Final moisture ${p?.dry?.finalMoisture}% after ${p?.dry?.passes} pass(es). Approving releases the batch to milling.`}
              {(p?.deviations.filter((d) => d.stage === dlg.stage).length ?? 0) > 0 && <div className="mt-2 text-warn">{p!.deviations.filter((d) => d.stage === dlg.stage).length} deviation(s) on this stage. Check before approving.</div>}
            </div>
            <Field label="Note" className="sm:col-span-2"><Input value={f.note} onChange={(e) => set("note", e.target.value)} /></Field>
          </>
        )}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Stage logs                                                          */
/* ------------------------------------------------------------------ */
function SoakLog({ rows, onOpen }: { rows: Batch[]; onOpen: (id: string) => void }) {
  const vName = useVName();
  const list = rows.filter((b) => b.parboil?.soak).reverse();
  return (
    <Card pad={false} title="Soaking register">
      <Table
        rows={list}
        rowKey={(b) => b.id}
        onRowClick={(b) => onOpen(b.id)}
        pageSize={25}
        cols={[
          { key: "b", header: "Batch", cell: (b) => <div>{b.id}<div className="text-[11px] font-normal text-muted">{vName(b.varietyId)}</div></div> },
          { key: "t", header: "Tanks", cell: (b) => b.parboil!.soak!.tankIds.join(", ") },
          { key: "q", header: "Paddy", align: "right", cell: (b) => kg(b.parboil!.soak!.paddyKg) },
          { key: "w", header: "Water", align: "right", cell: (b) => `${num(b.parboil!.soak!.waterL)} L` },
          { key: "f", header: "Filled", cell: (b) => `${dayTime(b.parboil!.soak!.fillStart)}–${hhmm(b.parboil!.soak!.fillEnd)}` },
          { key: "s", header: "Soak start → end", cell: (b) => `${dayTime(b.parboil!.soak!.start)} → ${hhmm(b.parboil!.soak!.end)}` },
          { key: "d", header: "Duration", align: "right", cell: (b) => (b.parboil!.soak!.end ? fmtDur(minutes(b.parboil!.soak!.start, b.parboil!.soak!.end)) : "running") },
          { key: "tp", header: "Water temp", align: "right", cell: (b) => { const ts = b.parboil!.soak!.readings.map((r) => r.tempC ?? 0); return <span className={Math.min(...ts) < STD.soak.tempMin || Math.max(...ts) > STD.soak.tempMax ? "text-warn" : ""}>{Math.min(...ts)}–{Math.max(...ts)}°C</span>; } },
          { key: "g", header: "Gain", align: "right", cell: (b) => { const g = massBalance(b).waterGainPct; return g == null ? "-" : <span className={g < STD.soak.gainMin || g > STD.soak.gainMax ? "text-warn" : ""}>{pct(g)}</span>; } },
          { key: "o", header: "Operator", cell: (b) => <span className="text-xs">{b.parboil!.soak!.operator}</span> },
        ]}
      />
    </Card>
  );
}

function SteamLog({ rows, onOpen }: { rows: Batch[]; onOpen: (id: string) => void }) {
  const vName = useVName();
  const list = rows.filter((b) => b.parboil?.steam).reverse();
  return (
    <Card pad={false} title="Steaming history">
      <Table
        rows={list}
        rowKey={(b) => b.id}
        onRowClick={(b) => onOpen(b.id)}
        pageSize={25}
        cols={[
          { key: "b", header: "Batch", cell: (b) => <div>{b.id}<div className="text-[11px] font-normal text-muted">{vName(b.varietyId)}</div></div> },
          { key: "bo", header: "Boiler", cell: (b) => b.parboil!.steam!.boilerId },
          { key: "s", header: "Start", cell: (b) => dayTime(b.parboil!.steam!.start) },
          { key: "d", header: "Duration", align: "right", cell: (b) => (b.parboil!.steam!.end ? fmtDur(minutes(b.parboil!.steam!.start, b.parboil!.steam!.end)) : "running") },
          { key: "p", header: "Pressure", align: "right", cell: (b) => { const ps = b.parboil!.steam!.readings.map((r) => r.pressureBar ?? 0); return ps.length ? <span className={Math.max(...ps) > STD.steam.barMax ? "text-danger" : ""}>{Math.min(...ps)}–{Math.max(...ps)} bar</span> : "-"; } },
          { key: "t", header: "Temp", align: "right", cell: (b) => { const ts = b.parboil!.steam!.readings.map((r) => r.tempC ?? 0); return ts.length ? `${Math.min(...ts)}–${Math.max(...ts)}°C` : "-"; } },
          { key: "f", header: "Husk", align: "right", cell: (b) => (b.parboil!.steam!.fuelHuskKg ? `${num(b.parboil!.steam!.fuelHuskKg)} kg` : "-") },
          { key: "k", header: "kWh", align: "right", cell: (b) => num(b.parboil!.steam!.kwh ?? 0) },
          { key: "o", header: "Operator", cell: (b) => <span className="text-xs">{b.parboil!.steam!.operator}</span> },
          { key: "dv", header: "", cell: (b) => (b.parboil!.deviations.some((d) => d.stage === "steam") ? <Badge tone="danger">Deviation</Badge> : null) },
        ]}
      />
    </Card>
  );
}

function DryLog({ rows, onOpen }: { rows: Batch[]; onOpen: (id: string) => void }) {
  const vName = useVName();
  const list = rows.filter((b) => b.parboil?.dry).reverse();
  return (
    <Card pad={false} title="Batch-wise drying">
      <Table
        rows={list}
        rowKey={(b) => b.id}
        onRowClick={(b) => onOpen(b.id)}
        pageSize={25}
        cols={[
          { key: "b", header: "Batch", cell: (b) => <div>{b.id}<div className="text-[11px] font-normal text-muted">{vName(b.varietyId)}</div></div> },
          { key: "dr", header: "Dryers", cell: (b) => b.parboil!.dry!.dryerIds.join(" + ") },
          { key: "w", header: "Wet in", align: "right", cell: (b) => kg(b.parboil!.dry!.wetKg) },
          { key: "m", header: "Moisture", align: "right", cell: (b) => `${b.parboil!.dry!.initialMoisture}% → ${b.parboil!.dry!.finalMoisture ?? b.parboil!.dry!.readings.at(-1)?.moisture ?? "-"}%` },
          { key: "tg", header: "Target", align: "right", cell: (b) => `${b.parboil!.dry!.targetMoisture}%` },
          { key: "t", header: "Max air", align: "right", cell: (b) => { const m = Math.max(...b.parboil!.dry!.readings.map((r) => r.tempC ?? 0)); return <span className={m > STD.dry.inletMax ? "text-danger" : ""}>{m}°C</span>; } },
          { key: "d", header: "Duration", align: "right", cell: (b) => (b.parboil!.dry!.end ? fmtDur(minutes(b.parboil!.dry!.start, b.parboil!.dry!.end)) : `${fmtDur(minutes(b.parboil!.dry!.start, stampNow()))} so far`) },
          { key: "l", header: "Water removed", align: "right", cell: (b) => (massBalance(b).dryingLossKg ? kg(massBalance(b).dryingLossKg!) : "-") },
          { key: "p", header: "Passes", align: "right", cell: (b) => (b.parboil!.dry!.passes > 1 ? <Badge tone="warn">Re-dried ×{b.parboil!.dry!.passes - 1}</Badge> : "1") },
          { key: "f", header: "Husk / kWh", align: "right", cell: (b) => (b.parboil!.dry!.fuelHuskKg ? `${num(b.parboil!.dry!.fuelHuskKg)} kg · ${num(b.parboil!.dry!.kwh ?? 0)}` : "-") },
        ]}
      />
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Process control                                                     */
/* ------------------------------------------------------------------ */
function Control({ rows, onOpen }: { rows: Batch[]; onOpen: (id: string) => void }) {
  const db = useDb();
  const vName = useVName();
  const done = rows.filter((b) => b.parboil?.dry?.end).reverse();
  const t = done.reduce((a, b) => a + b.paddyKg / 1000, 0) || 1;
  const sumF = (f: (b: Batch) => number) => done.reduce((a, b) => a + f(b), 0);
  const brokenOf = (b: Batch) => (b.out ? (b.out.broken / (b.out.rice + b.out.broken)) * 100 : null);
  const scatter = done.filter((b) => b.out).map((b) => ({ x: b.parboil!.dry!.finalMoisture!, y: +brokenOf(b)!.toFixed(2), z: Math.max(...b.parboil!.dry!.readings.map((r) => r.tempC ?? 0)), id: b.id }));
  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Material & energy per tonne of paddy">
          <KV
            items={[
              ["Water (soaking)", `${num(sumF((b) => b.parboil!.soak!.waterL) / t)} L`],
              ["Husk: boiler", `${num(sumF((b) => b.parboil!.steam!.fuelHuskKg ?? 0) / t, 1)} kg`],
              ["Husk: dryer furnace", `${num(sumF((b) => b.parboil!.dry!.fuelHuskKg ?? 0) / t, 1)} kg`],
              ["Electricity: steaming", `${num(sumF((b) => b.parboil!.steam!.kwh ?? 0) / t, 1)} kWh`],
              ["Electricity: drying", `${num(sumF((b) => b.parboil!.dry!.kwh ?? 0) / t, 1)} kWh`],
              ["Process loss (paddy → dried)", pct((sumF((b) => massBalance(b).processLossKg ?? 0) / (t * 1000)) * 100, 2)],
            ]}
          />
        </Card>
        <Card title="Quality variation: final moisture vs broken rice" subtitle="Each dot is a batch; larger dots had hotter dryer air" className="xl:col-span-2">
          <div className="h-64">
            <ResponsiveContainer>
              <ScatterChart margin={{ top: 8, right: 12, left: -6, bottom: 4 }}>
                <CartesianGrid {...gridProps} vertical />
                <XAxis type="number" dataKey="x" name="Final moisture" unit="%" domain={["dataMin - 0.2", "dataMax + 0.2"]} {...axisProps} />
                <YAxis type="number" dataKey="y" name="Broken" unit="%" {...axisProps} width={44} />
                <ZAxis type="number" dataKey="z" range={[40, 200]} name="Max air °C" />
                <ReferenceLine x={STD.dry.finalMin} stroke={SERIES[4]} strokeDasharray="4 4" />
                <Tooltip content={<ChartTooltip />} cursor={{ strokeDasharray: "3 3" }} />
                <Scatter data={scatter} fill={SERIES[0]} fillOpacity={0.7} />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
      <Card pad={false} title="Batch mass balance & yield">
        <Table
          rows={done}
          rowKey={(b) => b.id}
          onRowClick={(b) => onOpen(b.id)}
          pageSize={25}
          cols={[
            { key: "b", header: "Batch", cell: (b) => <div>{b.id}<div className="text-[11px] font-normal text-muted">{vName(b.varietyId)} · {fmtDate(b.date)}</div></div> },
            { key: "p", header: "Paddy in", align: "right", cell: (b) => kg(b.paddyKg) },
            { key: "w", header: "Soaked (wet)", align: "right", cell: (b) => kg(massBalance(b).wet ?? 0) },
            { key: "d", header: "Dried", align: "right", cell: (b) => kg(massBalance(b).dried ?? 0) },
            { key: "l", header: "Process loss", align: "right", cell: (b) => { const x = massBalance(b).processLossPct ?? 0; return <span className={x > 2 ? "text-danger" : ""}>{pct(x, 2)}</span>; } },
            { key: "fm", header: "Final moist.", align: "right", cell: (b) => `${b.parboil!.dry!.finalMoisture}%` },
            { key: "y", header: "Head rice", align: "right", cell: (b) => (b.out ? pct((b.out.rice / b.paddyKg) * 100) : <span className="text-muted">milling</span>) },
            { key: "br", header: "Broken", align: "right", cell: (b) => (brokenOf(b) != null ? pct(brokenOf(b)!) : "-") },
            { key: "q", header: "QC grade", cell: (b) => db.qc.find((q) => q.refKind === "batch" && q.refId === b.id)?.grade ?? "-" },
            { key: "dv", header: "Deviations", align: "right", cell: (b) => (b.parboil!.deviations.length ? <Badge tone="warn">{b.parboil!.deviations.length}</Badge> : "0") },
            { key: "a", header: "Signed off", cell: (b) => (b.approvedBy ? <Check size={15} className="text-ok" /> : b.status === "completed" ? <Badge tone="warn">Pending</Badge> : "-") },
          ]}
        />
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
function Approvals({ rows, onOpen, onToast }: { rows: Batch[]; onOpen: (id: string) => void; onToast: (m: string) => void }) {
  const db = useDb();
  const role = useUi((s) => s.role);
  const stage = rows.filter((b) => processState(b).needsApproval);
  const done = db.batches.filter((b) => b.status === "completed" && !b.approvedBy);
  const devs = rows.flatMap((b) => (b.parboil?.deviations ?? []).map((d) => ({ ...d, b }))).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 80);
  const can = APPROVERS.includes(role);
  const canClose = role === "owner" || role === "manager";
  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-2">
        <Card pad={false} title={`Stage approvals (${stage.length})`} subtitle="Each stage is signed off before the next one starts">
          <Table
            rows={stage}
            rowKey={(b) => b.id}
            empty="Nothing waiting"
            cols={[
              { key: "b", header: "Batch", cell: (b) => <button className="font-medium hover:text-brand" onClick={() => onOpen(b.id)}>{b.id}</button> },
              { key: "s", header: "Stage", cell: (b) => STAGE_LABEL[processState(b).needsApproval!] },
              { key: "d", header: "Deviations", align: "right", cell: (b) => b.parboil!.deviations.filter((d) => d.stage === processState(b).needsApproval).length },
              { key: "x", header: "", cell: (b) => (can ? <Button size="sm" onClick={() => { const s = processState(b).needsApproval!; db.approveStage(b.id, s); onToast(`${STAGE_LABEL[s]} approved for ${b.id}.`); }}>Approve</Button> : null) },
            ]}
          />
        </Card>
        <Card pad={false} title={`Batch completion sign-off (${done.length})`} subtitle="Manager confirms yield, loss and QC before the batch is closed">
          <Table
            rows={done}
            rowKey={(b) => b.id}
            empty="All completed batches are signed off"
            cols={[
              { key: "b", header: "Batch", cell: (b) => b.id },
              { key: "y", header: "Head rice", align: "right", cell: (b) => (b.out ? pct((b.out.rice / b.paddyKg) * 100) : "-") },
              { key: "l", header: "Loss", align: "right", cell: (b) => (b.out ? pct((b.out.loss / b.paddyKg) * 100) : "-") },
              { key: "f", header: "", cell: (b) => (b.flagged ? <Badge tone="danger">Low yield</Badge> : null) },
              { key: "x", header: "", cell: (b) => (canClose ? <Button size="sm" onClick={() => { db.approveBatch(b.id); onToast(`${b.id} signed off.`); }}>Sign off</Button> : null) },
            ]}
          />
        </Card>
      </div>
      <Card pad={false} title="Process deviation log">
        <Table
          rows={devs}
          rowKey={(d) => `${d.b.id}-${d.at}-${d.text}`}
          onRowClick={(d) => onOpen(d.b.id)}
          pageSize={25}
          empty="No deviations"
          cols={[
            { key: "t", header: "When", cell: (d) => dayTime(d.at) },
            { key: "b", header: "Batch", cell: (d) => d.b.id },
            { key: "s", header: "Stage", cell: (d) => STAGE_LABEL[d.stage] },
            { key: "l", header: "Level", cell: (d) => <Badge tone={d.level === "danger" ? "danger" : "warn"}>{d.level === "danger" ? "Critical" : "Warning"}</Badge> },
            { key: "x", header: "Deviation", cell: (d) => <span className="block max-w-[460px] whitespace-normal">{d.text}</span> },
          ]}
        />
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
function Equipment() {
  const db = useDb();
  const occ = occupancy(db.batches);
  const since7 = addDays(DEMO_TODAY, -7);
  const logs = db.maintenance.filter((m) => ["M03", "M04", "M05", "M06"].includes(m.machineId)).slice(0, 12);
  return (
    <div className="space-y-4">
      <Card pad={false} title="Parboiling & drying units" subtitle="Maintenance status comes from the machine register">
        <Table
          rows={UNITS}
          rowKey={(u) => u.id}
          cols={[
            { key: "u", header: "Unit", cell: (u) => <div>{u.id} · {u.name}<div className="text-[11px] font-normal capitalize text-muted">{u.kind}</div></div> },
            { key: "c", header: "Capacity", align: "right", cell: (u) => (u.kind === "boiler" ? `${num(u.capacityKg)} kg steam/h` : tons(u.capacityKg, 0)) },
            { key: "o", header: "Now", cell: (u) => (occ.get(u.id) ? <Badge tone="gold">{occ.get(u.id)!.batch.id} · {STAGE_LABEL[occ.get(u.id)!.stage]}</Badge> : <Badge tone="ok">Free</Badge>) },
            { key: "h", header: "Run hours (7 d)", align: "right", cell: (u) => (u.kind === "dryer" || u.kind === "chatal" ? num(dryerHours(db.batches, u.id, since7), 1) : "-") },
            {
              key: "m",
              header: "Maintenance",
              cell: (u) => {
                const mc = db.machines.find((m) => m.id === u.machineId);
                if (!mc) return <span className="text-xs text-muted">Not tracked</span>;
                const due = mc.nextService < DEMO_TODAY;
                return (
                  <div className="text-xs">
                    <Badge tone={mc.status === "running" || mc.status === "idle" ? (due ? "warn" : "ok") : "danger"}>{mc.status}</Badge>
                    <div className={cn("mt-0.5", due ? "text-warn" : "text-muted")}>Next service {fmtDate(mc.nextService)}</div>
                  </div>
                );
              },
            },
            { key: "s", header: "Hours since service", align: "right", cell: (u) => { const mc = db.machines.find((m) => m.id === u.machineId); return mc && (u.kind === "dryer") ? num(dryerHours(db.batches, u.id, mc.lastService), 0) : "-"; } },
          ]}
        />
      </Card>
      <Card pad={false} title="Maintenance on tanks, boiler & dryers" actions={<Link href="/maintenance/" className="text-xs font-semibold text-brand hover:underline">Maintenance →</Link>}>
        <Table
          rows={logs}
          rowKey={(m) => m.id}
          empty="No maintenance recorded"
          cols={[
            { key: "d", header: "Date", cell: (m) => fmtDate(m.date) },
            { key: "m", header: "Machine", cell: (m) => db.machines.find((x) => x.id === m.machineId)?.name ?? m.machineId },
            { key: "k", header: "Type", cell: (m) => <Badge tone={m.kind === "breakdown" ? "danger" : "info"}>{m.kind}</Badge> },
            { key: "h", header: "Downtime", align: "right", cell: (m) => `${m.downtimeHrs} h` },
            { key: "n", header: "Note", cell: (m) => m.note },
          ]}
        />
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Batch detail                                                        */
/* ------------------------------------------------------------------ */
function BatchModal({ id, onClose, onToast }: { id: string; onClose: () => void; onToast: (m: string) => void }) {
  const db = useDb();
  const vName = useVName();
  const b = db.batches.find((x) => x.id === id);
  if (!b) return null;
  const p = b.parboil;
  const mb = massBalance(b);
  const dryCurve = (p?.dry?.readings ?? []).map((r) => ({ t: hhmm(r.at), moisture: r.moisture, temp: r.tempC }));
  return (
    <Modal open wide onClose={onClose} title={`${b.id} · ${vName(b.varietyId)} parboiled · ${tons(b.paddyKg)}`}>
      <div className="mb-4"><Stepper b={b} /></div>
      {!p ? (
        <div className="text-sm text-muted">Not started in the parboiling plant yet.</div>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            <Card title="Soaking">
              {p.soak ? (
                <KV items={[["Tanks", p.soak.tankIds.join(", ")], ["Water", `${num(p.soak.waterL)} L`], ["Time", `${dayTime(p.soak.start)} → ${hhmm(p.soak.end)}`], ["Duration", p.soak.end ? fmtDur(minutes(p.soak.start, p.soak.end)) : "running"], ["Uptake", mb.waterGainPct != null ? pct(mb.waterGainPct) : "-"], ["Operator", p.soak.operator]]} />
              ) : "-"}
            </Card>
            <Card title="Steaming">
              {p.steam ? (
                <KV items={[["Boiler", p.steam.boilerId], ["Time", `${dayTime(p.steam.start)} → ${hhmm(p.steam.end)}`], ["Duration", p.steam.end ? fmtDur(minutes(p.steam.start, p.steam.end)) : "running"], ["Pressure", `${p.steam.readings.map((r) => r.pressureBar).filter(Boolean).join(" / ") || "-"} bar`], ["Husk", `${num(p.steam.fuelHuskKg ?? 0)} kg`], ["Operator", p.steam.operator]]} />
              ) : "-"}
            </Card>
            <Card title="Drying">
              {p.dry ? (
                <KV items={[["Dryers", p.dry.dryerIds.join(" + ")], ["Moisture", `${p.dry.initialMoisture}% → ${p.dry.finalMoisture ?? "…"}% (target ${p.dry.targetMoisture}%)`], ["Time", `${dayTime(p.dry.start)} → ${hhmm(p.dry.end)}`], ["Passes", p.dry.passes], ["Water removed", mb.dryingLossKg ? kg(mb.dryingLossKg) : "-"], ["Husk / kWh", `${num(p.dry.fuelHuskKg ?? 0)} kg · ${num(p.dry.kwh ?? 0)}`]]} />
              ) : "-"}
            </Card>
          </div>
          {dryCurve.length > 1 && (
            <Card title="Drying curve" className="mt-4">
              <div className="h-52">
                <ResponsiveContainer>
                  <LineChart data={dryCurve} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
                    <CartesianGrid {...gridProps} />
                    <XAxis dataKey="t" {...axisProps} />
                    <YAxis yAxisId="m" {...axisProps} width={36} />
                    <YAxis yAxisId="t" orientation="right" {...axisProps} width={36} />
                    <Tooltip content={<ChartTooltip />} />
                    <ReferenceLine yAxisId="m" y={p.dry!.targetMoisture} stroke={SERIES[2]} strokeDasharray="4 4" />
                    <Line yAxisId="m" dataKey="moisture" name="Moisture %" stroke={SERIES[0]} {...lineProps} dot={{ r: 3 }} />
                    <Line yAxisId="t" dataKey="temp" name="Air °C" stroke={SERIES[3]} {...lineProps} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Card>
          )}
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <Card title="Mass balance">
              <KV items={[["Paddy in", kg(mb.paddy)], ["After soaking (wet)", mb.wet ? kg(mb.wet) : "-"], ["After drying", mb.dried ? kg(mb.dried) : "-"], ["Process loss", mb.processLossKg != null ? `${kg(mb.processLossKg)} · ${pct(mb.processLossPct!, 2)}` : "-"], ["Head rice", b.out ? `${kg(b.out.rice)} · ${pct((b.out.rice / b.paddyKg) * 100)}` : "Not milled yet"], ["Husk fuel / electricity", `${num(mb.huskKg)} kg · ${num(mb.kwh)} kWh`]]} />
            </Card>
            <Card title="Approvals & deviations">
              <ul className="space-y-1 text-sm">
                {p.approvals.map((a) => <li key={a.stage} className="flex items-center gap-2"><Check size={14} className="text-ok" /> {STAGE_LABEL[a.stage]} approved by {a.by} at {dayTime(a.at)}{a.note ? ` · ${a.note}` : ""}</li>)}
                {b.approvedBy && <li className="flex items-center gap-2"><Check size={14} className="text-ok" /> Batch signed off by {b.approvedBy.role}</li>}
                {p.deviations.map((d, i) => <li key={i} className={cn("flex items-start gap-2", d.level === "danger" ? "text-danger" : "text-warn")}><AlertTriangle size={14} className="mt-0.5 shrink-0" /> {dayTime(d.at)} · {d.text}</li>)}
                {!p.approvals.length && !p.deviations.length && <li className="text-muted">None yet</li>}
              </ul>
            </Card>
          </div>
          <Card pad={false} title="All readings" className="mt-4">
            <Table
              rows={(["soak", "steam", "dry"] as const).flatMap((s) => (p[s]?.readings ?? []).map((r) => ({ ...r, s })))}
              rowKey={(r) => `${r.s}-${r.at}-${r.tempC}-${r.moisture}`}
              cols={[
                { key: "t", header: "Time", cell: (r) => dayTime(r.at) },
                { key: "s", header: "Stage", cell: (r) => STAGE_LABEL[r.s] },
                { key: "tc", header: "Temp", align: "right", cell: (r) => (r.tempC != null ? `${r.tempC}°C` : "-") },
                { key: "p", header: "Pressure", align: "right", cell: (r) => (r.pressureBar != null ? `${r.pressureBar} bar` : "-") },
                { key: "m", header: "Moisture", align: "right", cell: (r) => (r.moisture != null ? `${r.moisture}%` : "-") },
                { key: "n", header: "Note", cell: (r) => <span className="text-xs">{r.note ?? ""}</span> },
              ]}
            />
          </Card>
        </>
      )}
      <div className="mt-3 text-right text-xs text-muted">
        {num(b.paddyKg / KG_PER_MAUND)} md paddy ·{" "}
        <Link href="/production/" className="text-brand hover:underline" onClick={() => onToast(`Open ${b.id} in Production to record milling output.`)}>Milling & output in Production →</Link>
      </div>
    </Modal>
  );
}
