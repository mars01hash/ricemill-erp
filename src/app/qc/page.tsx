"use client";

import { CheckCircle2, Droplets, FlaskConical, Plus, Printer, Ruler, ShieldCheck } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTooltip, Legend as ChartLegend, SERIES, SegmentedBar, axisProps, gridProps, lineProps } from "@/components/charts";
import { Pills, n } from "@/components/commercial-ui";
import { QrCode } from "@/components/gate-ui";
import { DocHeader, PrintSheet } from "@/components/shell";
import { Badge, Button, Card, Field, Input, KV, Modal, PageBanner, PageHeader, Select, Sparkline, Stat, Table, Tabs, Toast, type Col } from "@/components/ui";
import { DEMO_TODAY } from "@/lib/config";
import { STD_DUST, STD_MOISTURE, paddyDeduction } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { IMG, photoCredit } from "@/lib/images";
import { qualityAdjustment } from "@/lib/procurement";
import { GRADE_LABEL, PADDY_GRADES, calStatus, gradeName, gradePaddy, gradeRice, qualityScore, suggestResult, type Result } from "@/lib/qc";
import { useDb, useUi } from "@/lib/store";
import type { LabEquipment, LabSample, QcTest } from "@/lib/types";
import { addDays, cn, fmtDate, fmtDay, kg, num, pct } from "@/lib/util";

const RESULT_TONE: Record<Result, "ok" | "warn" | "danger"> = { pass: "ok", hold: "warn", fail: "danger" };
const RESULT_LABEL: Record<Result, string> = { pass: "Pass", hold: "Hold", fail: "Fail" };
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
type TabId = "overview" | "samples" | "tests" | "approval" | "suppliers" | "compare" | "equipment" | "certs" | "standards";

export default function QcPage() {
  const t = useT();
  const db = useDb();
  const [tab, setTab] = useState<TabId>("overview");
  const [testFor, setTestFor] = useState<Partial<QcTest> | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);
  const pending = db.qc.filter((q) => q.approval?.status === "pending").length;
  const dueEq = db.labEquipment.filter((e) => ["overdue", "due soon"].includes(calStatus(e).state)).length;
  const waiting = db.samples.filter((s) => s.status === "registered" || s.status === "testing").length;

  return (
    <div className="space-y-5">
      <PageHeader title={t("Quality Control")} actions={<Button onClick={() => setTestFor({ refKind: "receipt" })}><Plus size={16} /> {t("New test")}</Button>} />
      <PageBanner src={IMG.drying} alt="Workers spreading paddy to dry on a chatal yard" credit={photoCredit(IMG.drying)} eyebrow={`Moisture standard ${STD_MOISTURE}% · dust ${STD_DUST}%`} title="Paddy & rice laboratory" />
      <Tabs<TabId>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "overview", label: "Overview & trends" },
          { id: "samples", label: `Samples${waiting ? ` (${waiting})` : ""}` },
          { id: "tests", label: "Test results" },
          { id: "approval", label: `Inspection approval${pending ? ` (${pending})` : ""}` },
          { id: "suppliers", label: "Supplier quality" },
          { id: "compare", label: "Historical comparison" },
          { id: "equipment", label: `Equipment & calibration${dueEq ? ` (${dueEq})` : ""}` },
          { id: "certs", label: "Certificates" },
          { id: "standards", label: "Standards & pricing" },
        ]}
      />
      {tab === "overview" && <Overview onToast={setToast} />}
      {tab === "samples" && <Samples onTest={(s) => setTestFor({ refKind: s.refKind === "batch" ? "batch" : "receipt", refId: s.refId, sampleId: s.id })} onToast={setToast} />}
      {tab === "tests" && <Tests />}
      {tab === "approval" && <Approval onToast={setToast} />}
      {tab === "suppliers" && <Suppliers />}
      {tab === "compare" && <Compare />}
      {tab === "equipment" && <Equipment onToast={setToast} />}
      {tab === "certs" && <Certificates onToast={setToast} />}
      {tab === "standards" && <Standards />}
      {testFor && <NewTestModal init={testFor} onClose={() => setTestFor(null)} onSaved={(m) => { setTestFor(null); setToast(m); }} />}
      <Toast msg={toast} onDone={clearToast} />
    </div>
  );
}

function useLabRefs() {
  const db = useDb();
  const vName = useCallback((id: string) => (id.includes("+") ? id.split("+").map((x) => db.varieties.find((v) => v.id === x)?.name ?? x).join(" + ") : db.varieties.find((v) => v.id === id)?.name ?? id), [db.varieties]);
  const info = useCallback(
    (q: Pick<QcTest, "refKind" | "refId">) => {
      if (q.refKind === "receipt") {
        const r = db.receipts.find((x) => x.id === q.refId);
        if (!r) return { title: q.refId, sub: "", varietyId: "", supplierId: "" };
        const s = db.suppliers.find((x) => x.id === r.supplierId);
        return { title: `${vName(r.varietyId)} paddy · ${kg(r.netKg)}`, sub: `${s?.name ?? r.supplierId} · ${r.truckNo}`, varietyId: r.varietyId, supplierId: r.supplierId };
      }
      const b = db.batches.find((x) => x.id === q.refId);
      if (!b) return { title: q.refId, sub: "", varietyId: "", supplierId: "" };
      return { title: `${vName(b.varietyId)} ${b.process === "parboiled" ? "siddho" : "atap"} · ${kg(b.out?.rice ?? b.paddyKg)}`, sub: `Shift ${b.shift} · ${b.supervisor}`, varietyId: b.varietyId, supplierId: "" };
    },
    [db.receipts, db.suppliers, db.batches, vName],
  );
  return { vName, info };
}

/* ------------------------------------------------------------------ */
function Overview({ onToast }: { onToast: (m: string) => void }) {
  const db = useDb();
  const updateRecord = useDb((s) => s.updateRecord);
  const { info } = useLabRefs();
  const since = addDays(DEMO_TODAY, -29);
  const recent = db.qc.filter((q) => q.date >= since);
  const rec = recent.filter((q) => q.refKind === "receipt");
  const bat = recent.filter((q) => q.refKind === "batch");
  const days = Array.from({ length: 30 }, (_, i) => addDays(since, i)).map((d) => {
    const p = rec.filter((q) => q.date === d);
    const b = bat.filter((q) => q.date === d);
    return { d: fmtDay(d), moisture: p.length ? +avg(p.map((q) => q.moisture)).toFixed(2) : null, foreign: p.length ? +avg(p.map((q) => q.foreign)).toFixed(2) : null, broken: b.length ? +avg(b.map((q) => q.broken)).toFixed(2) : null };
  });
  const gradeMix = (["P1", "P2", "P3", "REJ"] as const).map((g, i) => ({ label: GRADE_LABEL[g], value: rec.filter((q) => q.grade === g).length, color: [SERIES[0], SERIES[1], SERIES[3], SERIES[4]][i] }));
  const held = db.qc.filter((q) => q.result === "hold");
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Paddy moisture (30 d)" value={pct(avg(rec.map((q) => q.moisture)))} sub={`${rec.length} paddy samples`} icon={<Droplets size={16} />} />
        <Stat label="Rice broken (30 d)" value={pct(avg(bat.map((q) => q.broken)))} sub={`${bat.length} batch samples`} icon={<Ruler size={16} />} />
        <Stat label="Pass rate" value={pct((recent.filter((q) => q.result === "pass").length / (recent.length || 1)) * 100, 0)} sub={`${held.length} lots on hold`} icon={<CheckCircle2 size={16} />} />
        <Stat label="Variety purity (paddy)" value={pct(avg(rec.map((q) => q.purity ?? 100)))} sub={`${rec.filter((q) => (q.purity ?? 100) < 90).length} mixed lots found`} icon={<FlaskConical size={16} />} />
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Quality trend (daily average, %)" className="xl:col-span-2">
          <div className="h-64">
            <ResponsiveContainer>
              <LineChart data={days} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="d" {...axisProps} interval={4} />
                <YAxis {...axisProps} width={40} />
                <Tooltip content={<ChartTooltip format={(v) => `${v}%`} />} />
                <Line dataKey="moisture" name="Paddy moisture" stroke={SERIES[0]} {...lineProps} connectNulls />
                <Line dataKey="broken" name="Rice broken" stroke={SERIES[1]} {...lineProps} connectNulls />
                <Line dataKey="foreign" name="Paddy foreign matter" stroke={SERIES[2]} {...lineProps} connectNulls />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <ChartLegend items={[{ label: "Paddy moisture", color: SERIES[0], kind: "line" }, { label: "Rice broken", color: SERIES[1], kind: "line" }, { label: "Paddy foreign matter", color: SERIES[2], kind: "line" }]} />
        </Card>
        <Card title="Paddy grade mix (30 days)">
          <SegmentedBar parts={gradeMix} format={(v) => `${v} lots`} />
        </Card>
      </div>
      {held.length > 0 && (
        <Card title={<span className="flex items-center gap-2">Held lots <Badge tone="warn">{held.length}</Badge></span>}>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {held.slice(0, 9).map((q) => {
              const x = info(q);
              return (
                <div key={q.id} className="rounded-xl border border-warn/30 bg-warn-soft p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-ink">{q.refId}</span>
                    <span className="text-xs text-muted">{fmtDate(q.date)}</span>
                  </div>
                  <div className="mt-1 text-sm text-ink">{x.title}</div>
                  <div className="truncate text-xs text-muted">{x.sub}</div>
                  <div className="mt-2 flex flex-wrap gap-x-3 text-xs text-ink/80">
                    <span>Moisture <b className="num">{pct(q.moisture)}</b></span>
                    <span>Broken <b className="num">{pct(q.broken)}</b></span>
                    {q.purity != null && <span>Purity <b className="num">{pct(q.purity)}</b></span>}
                  </div>
                  <div className="mt-3 flex gap-2">
                    <Button size="sm" variant="secondary" onClick={() => { updateRecord("qc", q.id, { result: "pass" }); onToast(`${q.refId} released.`); }}>Release after re-test</Button>
                    <Button size="sm" variant="ghost" className="text-danger" onClick={() => { updateRecord("qc", q.id, { result: "fail" }); onToast(`${q.refId} rejected.`); }}>Reject</Button>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
function Samples({ onTest, onToast }: { onTest: (s: LabSample) => void; onToast: (m: string) => void }) {
  const db = useDb();
  const { info } = useLabRefs();
  const [reg, setReg] = useState<LabSample | null>(null);
  const newSample = (): LabSample => ({ id: `LS-${String(db.samples.length + 1).padStart(5, "0")}`, date: DEMO_TODAY, time: new Date().toTimeString().slice(0, 5), refKind: "receipt", refId: db.receipts.at(-1)?.id ?? "", source: "Truck: top, middle and bottom probes (3 points)", qtyG: 1000, sealNo: "", collectedBy: "Nasrin Akter", status: "registered", retainUntil: addDays(DEMO_TODAY, 30) });
  const TONE = { registered: "warn", testing: "info", tested: "ok", retained: "neutral", disposed: "neutral" } as const;
  return (
    <>
      <Card pad={false} title="Sample register" actions={<Button size="sm" onClick={() => setReg(newSample())}><Plus size={14} /> Register sample</Button>}>
        <Table
          rows={db.samples}
          rowKey={(s) => s.id}
          pageSize={25}
          cols={[
            { key: "id", header: "Sample", cell: (s) => <div>{s.id}<div className="text-[11px] font-normal text-muted">{fmtDate(s.date)} {s.time}</div></div> },
            { key: "r", header: "From", cell: (s) => <div className="max-w-[240px]"><Badge tone={s.refKind === "receipt" ? "gold" : "info"}>{s.refKind}</Badge> <span className="font-medium">{s.refId}</span><div className="truncate text-xs text-muted">{info({ refKind: s.refKind === "batch" ? "batch" : "receipt", refId: s.refId }).title}</div></div> },
            { key: "src", header: "Drawn from", cell: (s) => <span className="block max-w-[220px] truncate text-xs">{s.source}</span> },
            { key: "q", header: "Qty", align: "right", cell: (s) => `${num(s.qtyG)} g` },
            { key: "seal", header: "Seal", cell: (s) => <span className="font-mono text-xs">{s.sealNo || "-"}</span> },
            { key: "by", header: "Collected by", cell: (s) => <span className="text-xs">{s.collectedBy}</span> },
            { key: "ret", header: "Keep until", cell: (s) => (s.retainUntil ? fmtDate(s.retainUntil) : "-") },
            { key: "st", header: "Status", cell: (s) => <Badge tone={TONE[s.status]}>{s.status}</Badge> },
            { key: "x", header: "", cell: (s) => (s.status === "registered" || s.status === "testing" ? <Button size="sm" onClick={() => onTest(s)}>Enter results</Button> : <span className="font-mono text-xs text-muted">{s.testId}</span>) },
          ]}
        />
      </Card>
      {reg && (
        <Modal
          open
          onClose={() => setReg(null)}
          title={`Register sample ${reg.id}`}
          footer={
            <>
              <Button variant="secondary" onClick={() => setReg(null)}>Cancel</Button>
              <Button onClick={() => { if (!reg.refId || !reg.sealNo.trim()) return onToast("Pick the source and enter the seal number."); db.addRecord("samples", reg); onToast(`${reg.id} registered and sealed.`); setReg(null); }}>Register</Button>
            </>
          }
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Sample of"><Select value={reg.refKind} onChange={(e) => setReg({ ...reg, refKind: e.target.value as LabSample["refKind"], refId: e.target.value === "batch" ? db.batches.at(-1)?.id ?? "" : db.receipts.at(-1)?.id ?? "", source: e.target.value === "batch" ? "Packing line: every 30 minutes (composite)" : "Truck: top, middle and bottom probes (3 points)" })} options={[{ value: "receipt", label: "Paddy receipt (truck)" }, { value: "batch", label: "Production batch (rice)" }]} /></Field>
            <Field label={reg.refKind === "batch" ? "Batch" : "Receipt"}>
              <Select value={reg.refId} onChange={(e) => setReg({ ...reg, refId: e.target.value })} options={(reg.refKind === "batch" ? db.batches.slice(-30).reverse().map((b) => ({ value: b.id, label: `${b.id} · ${b.varietyId} ${b.process}` })) : db.receipts.slice(-30).reverse().map((r) => ({ value: r.id, label: `${r.id} · ${r.varietyId} · ${r.truckNo}` })))} />
            </Field>
            <Field label="Drawn from" className="sm:col-span-2"><Input value={reg.source} onChange={(e) => setReg({ ...reg, source: e.target.value })} /></Field>
            <Field label="Quantity (g)"><Input type="number" value={reg.qtyG} onChange={(e) => setReg({ ...reg, qtyG: Number(e.target.value) })} /></Field>
            <Field label="Seal no."><Input value={reg.sealNo} onChange={(e) => setReg({ ...reg, sealNo: e.target.value })} placeholder="Tamper-evident seal" /></Field>
            <Field label="Collected by"><Input value={reg.collectedBy} onChange={(e) => setReg({ ...reg, collectedBy: e.target.value })} /></Field>
            <Field label="Keep retention sample until"><Input type="date" value={reg.retainUntil ?? ""} onChange={(e) => setReg({ ...reg, retainUntil: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
function Tests() {
  const db = useDb();
  const { vName, info } = useLabRefs();
  const [kind, setKind] = useState<"all" | QcTest["refKind"]>("all");
  const [result, setResult] = useState<"all" | Result>("all");
  const rows = useMemo(() => db.qc.filter((q) => (kind === "all" || q.refKind === kind) && (result === "all" || q.result === result)).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)), [db.qc, kind, result]);
  const cols: Col<QcTest>[] = [
    { key: "id", header: "Test", cell: (q) => <div>{q.id}<div className="text-xs font-normal text-muted">{fmtDate(q.date)} · {q.sampleId ?? ""}</div></div> },
    { key: "ref", header: "Lot / batch", cell: (q) => <div className="max-w-[230px]"><Badge tone={q.refKind === "receipt" ? "gold" : "info"}>{q.refKind === "receipt" ? "Receipt" : "Batch"}</Badge> <span className="font-medium">{q.refId}</span><div className="truncate text-xs text-muted">{info(q).title}</div></div> },
    { key: "m", header: "Moist.", align: "right", cell: (q) => <span className={cn(q.moisture > (q.refKind === "receipt" ? STD_MOISTURE : 13) && "font-semibold text-warn")}>{pct(q.moisture)}</span> },
    { key: "fm", header: "FM", align: "right", cell: (q) => pct(q.foreign) },
    { key: "im", header: "Immat.", align: "right", cell: (q) => (q.immature != null ? pct(q.immature) : "-") },
    { key: "dm", header: "Dmg.", align: "right", cell: (q) => (q.damaged != null ? pct(q.damaged) : "-") },
    { key: "dc", header: "Discol.", align: "right", cell: (q) => (q.discolored != null ? pct(q.discolored) : "-") },
    { key: "b", header: "Broken", align: "right", cell: (q) => <span className={cn(q.broken > 5 && "text-warn")}>{pct(q.broken)}</span> },
    { key: "c", header: "Chalky", align: "right", cell: (q) => pct(q.chalky) },
    { key: "sz", header: "L × B mm", align: "right", cell: (q) => `${q.grainLengthMm.toFixed(1)} × ${q.breadthMm?.toFixed(2) ?? "-"}` },
    { key: "v", header: "Variety found", cell: (q) => (q.varietyFound ? <span className={cn("text-xs", q.varietyFound.includes("+") && "font-semibold text-danger")}>{vName(q.varietyFound)}{q.purity != null ? ` · ${q.purity}%` : ""}</span> : "-") },
    { key: "g", header: "Grade", cell: (q) => <Badge tone={q.grade === "REJ" || q.grade === "R" ? "danger" : "neutral"}>{q.grade ?? "-"}</Badge> },
    { key: "r", header: "Result", cell: (q) => <Badge tone={RESULT_TONE[q.result]}>{RESULT_LABEL[q.result]}</Badge> },
    { key: "ap", header: "Approval", cell: (q) => (q.approval ? <Badge tone={q.approval.status === "approved" ? "ok" : q.approval.status === "pending" ? "warn" : "danger"}>{q.approval.status}</Badge> : "-") },
  ];
  return (
    <Card pad={false} title={`Laboratory test results (${rows.length})`}>
      <div className="flex flex-col gap-3 border-b border-line p-4 md:flex-row md:items-center md:justify-between">
        <Pills value={kind} onChange={setKind} options={[{ id: "all", label: "All", count: db.qc.length }, { id: "receipt", label: "Paddy receipts", count: db.qc.filter((q) => q.refKind === "receipt").length }, { id: "batch", label: "Production batches", count: db.qc.filter((q) => q.refKind === "batch").length }]} />
        <Pills value={result} onChange={setResult} options={[{ id: "all", label: "Any result" }, { id: "pass", label: "Pass" }, { id: "hold", label: "Hold" }, { id: "fail", label: "Fail" }]} />
      </div>
      <Table cols={cols} rows={rows} rowKey={(q) => q.id} pageSize={25} empty="No tests match" />
    </Card>
  );
}

/* ------------------------------------------------------------------ */
function Approval({ onToast }: { onToast: (m: string) => void }) {
  const db = useDb();
  const role = useUi((s) => s.role);
  const { info } = useLabRefs();
  const [note, setNote] = useState("");
  const rows = db.qc.filter((q) => q.approval?.status === "pending");
  const can = role === "owner" || role === "manager";
  return (
    <Card pad={false} title="Inspections awaiting approval" subtitle="Hold and fail results, and overrides, need the mill manager's sign-off">
      <Table
        rows={rows}
        rowKey={(q) => q.id}
        empty="Nothing waiting"
        cols={[
          { key: "id", header: "Test", cell: (q) => <div>{q.id}<div className="text-xs font-normal text-muted">{fmtDate(q.date)} · {q.officer}</div></div> },
          { key: "r", header: "Lot / batch", cell: (q) => <div>{q.refId}<div className="text-xs text-muted">{info(q).title}</div></div> },
          { key: "p", header: "Findings", cell: (q) => <span className="text-xs">M {q.moisture}% · FM {q.foreign}% · broken {q.broken}%{q.damaged != null ? ` · dmg ${q.damaged}%` : ""}{q.purity != null ? ` · purity ${q.purity}%` : ""}</span> },
          { key: "g", header: "Grade", cell: (q) => q.grade ?? "-" },
          { key: "res", header: "Result", cell: (q) => <Badge tone={RESULT_TONE[q.result]}>{RESULT_LABEL[q.result]}</Badge> },
          {
            key: "x",
            header: "",
            cell: (q) =>
              can ? (
                <div className="flex justify-end gap-1.5">
                  <Button size="sm" variant="ghost" onClick={() => { db.decideQc(q.id, false, note || "Re-test ordered"); onToast(`${q.id} sent back for re-test.`); }}>Re-test</Button>
                  <Button size="sm" onClick={() => { db.decideQc(q.id, true, note || undefined); onToast(`${q.id} approved.`); }}>Approve</Button>
                </div>
              ) : (
                <span className="text-xs text-muted">Manager to approve</span>
              ),
          },
        ]}
      />
      {can && rows.length > 0 && (
        <div className="border-t border-line p-4">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Approval note (optional), e.g. Dry to 14% in silo S2 before milling" />
        </div>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ */
function Suppliers() {
  const db = useDb();
  const rows = useMemo(() => {
    const recSup = new Map(db.receipts.map((r) => [r.id, r.supplierId]));
    const by = new Map<string, QcTest[]>();
    for (const q of db.qc) if (q.refKind === "receipt") {
      const s = recSup.get(q.refId);
      if (s) by.set(s, [...(by.get(s) ?? []), q]);
    }
    const mid = addDays(DEMO_TODAY, -15);
    return [...by.entries()]
      .map(([sid, ts]) => {
        const sorted = ts.sort((a, b) => a.date.localeCompare(b.date));
        const now = qualityScore(sorted.filter((q) => q.date > mid));
        const before = qualityScore(sorted.filter((q) => q.date <= mid));
        return {
          s: db.suppliers.find((x) => x.id === sid)!,
          tests: sorted,
          score: qualityScore(sorted) ?? 0,
          now,
          before,
          m: avg(sorted.map((q) => q.moisture)),
          fm: avg(sorted.map((q) => q.foreign)),
          im: avg(sorted.map((q) => q.immature ?? 0)),
          dm: avg(sorted.map((q) => q.damaged ?? 0)),
          pu: avg(sorted.map((q) => q.purity ?? 100)),
          p1: sorted.filter((q) => q.grade === "P1").length / sorted.length,
          adj: avg(sorted.map((q) => qualityAdjustment(q.broken, q.immature ?? 0, q.damaged ?? 0, q.discolored ?? 0))),
        };
      })
      .filter((x) => x.s)
      .sort((a, b) => b.score - a.score);
  }, [db.qc, db.receipts, db.suppliers]);
  return (
    <Card pad={false} title="Supplier-wise quality score" subtitle="Out of 100, from every lab result on the supplier's paddy (last 60 days). Change compares the last 15 days with before.">
      <Table
        rows={rows}
        rowKey={(r) => r.s.id}
        pageSize={25}
        cols={[
          { key: "n", header: "Supplier", cell: (r) => <div className="max-w-[220px] truncate">{r.s.name}<div className="text-[11px] font-normal text-muted">{r.tests.length} samples</div></div> },
          { key: "sc", header: "Score", align: "right", cell: (r) => <b className={r.score >= 85 ? "text-ok" : r.score >= 70 ? "text-warn" : "text-danger"}>{r.score}</b> },
          { key: "ch", header: "Change", align: "right", cell: (r) => (r.now != null && r.before != null ? <span className={r.now >= r.before ? "text-ok" : "text-danger"}>{r.now >= r.before ? "+" : ""}{r.now - r.before}</span> : "-") },
          { key: "tr", header: "Moisture trend", cell: (r) => <Sparkline data={r.tests.slice(-12).map((q) => q.moisture)} /> },
          { key: "m", header: "Moist.", align: "right", cell: (r) => pct(r.m) },
          { key: "fm", header: "FM", align: "right", cell: (r) => pct(r.fm) },
          { key: "im", header: "Immat.", align: "right", cell: (r) => pct(r.im) },
          { key: "dm", header: "Dmg.", align: "right", cell: (r) => pct(r.dm) },
          { key: "pu", header: "Purity", align: "right", cell: (r) => <span className={r.pu < 93 ? "text-danger" : ""}>{pct(r.pu)}</span> },
          { key: "p1", header: "Grade 1 share", align: "right", cell: (r) => pct(r.p1 * 100, 0) },
          { key: "adj", header: "Avg price cut", align: "right", cell: (r) => (r.adj ? `৳${num(r.adj, 1)}/md` : "-") },
        ]}
      />
    </Card>
  );
}

/* ------------------------------------------------------------------ */
function Compare() {
  const db = useDb();
  const { vName, info } = useLabRefs();
  const [vid, setVid] = useState("all");
  const [kind, setKind] = useState<QcTest["refKind"]>("receipt");
  const [days, setDays] = useState(14);
  const pick = (from: string, to: string) => db.qc.filter((q) => q.refKind === kind && q.date >= from && q.date <= to && (vid === "all" || info(q).varietyId === vid));
  const a = pick(addDays(DEMO_TODAY, -days + 1), DEMO_TODAY);
  const b = pick(addDays(DEMO_TODAY, -2 * days + 1), addDays(DEMO_TODAY, -days));
  const params: [string, (q: QcTest) => number, boolean][] = [
    ["Moisture %", (q) => q.moisture, false],
    ["Foreign matter %", (q) => q.foreign, false],
    ["Broken %", (q) => q.broken, false],
    ["Chalky %", (q) => q.chalky, false],
    ...(kind === "receipt"
      ? ([
          ["Immature %", (q: QcTest) => q.immature ?? 0, false],
          ["Damaged %", (q: QcTest) => q.damaged ?? 0, false],
          ["Discoloured %", (q: QcTest) => q.discolored ?? 0, false],
          ["Variety purity %", (q: QcTest) => q.purity ?? 100, true],
        ] as [string, (q: QcTest) => number, boolean][])
      : []),
    ["Grain length mm", (q) => q.grainLengthMm, true],
    ["Pass rate %", (q) => (q.result === "pass" ? 100 : 0), true],
  ];
  return (
    <Card
      pad={false}
      title="Historical quality comparison"
      actions={
        <>
          <Select value={kind} onChange={(e) => setKind(e.target.value as QcTest["refKind"])} className="!h-8 !w-auto !py-0 text-xs" options={[{ value: "receipt", label: "Paddy" }, { value: "batch", label: "Milled rice" }]} />
          <Select value={vid} onChange={(e) => setVid(e.target.value)} className="!h-8 !w-auto !py-0 text-xs" options={[{ value: "all", label: "All varieties" }, ...db.varieties.map((v) => ({ value: v.id, label: v.name }))]} />
          <Select value={String(days)} onChange={(e) => setDays(Number(e.target.value))} className="!h-8 !w-auto !py-0 text-xs" options={[7, 14, 30].map((d) => ({ value: String(d), label: `${d} days vs previous ${d}` }))} />
        </>
      }
    >
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
            <th className="px-5 py-2 font-medium">Parameter {vid !== "all" ? `· ${vName(vid)}` : ""}</th>
            <th className="px-3 py-2 text-right font-medium">Previous ({b.length})</th>
            <th className="px-3 py-2 text-right font-medium">Current ({a.length})</th>
            <th className="px-5 py-2 text-right font-medium">Change</th>
          </tr>
        </thead>
        <tbody className="num">
          {params.map(([label, f, upGood]) => {
            const pa = avg(a.map(f));
            const pb = avg(b.map(f));
            const d = pa - pb;
            const good = Math.abs(d) < 0.05 ? null : upGood ? d > 0 : d < 0;
            return (
              <tr key={label} className="border-b border-line/70 last:border-0">
                <td className="px-5 py-2.5 text-ink">{label}</td>
                <td className="px-3 py-2.5 text-right">{b.length ? num(pb, 2) : "-"}</td>
                <td className="px-3 py-2.5 text-right font-semibold">{a.length ? num(pa, 2) : "-"}</td>
                <td className={cn("px-5 py-2.5 text-right", good === true && "text-ok", good === false && "text-danger")}>{a.length && b.length ? `${d >= 0 ? "+" : ""}${num(d, 2)}` : "-"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
function Equipment({ onToast }: { onToast: (m: string) => void }) {
  const db = useDb();
  const [hist, setHist] = useState<LabEquipment | null>(null);
  const [cal, setCal] = useState<{ eq: LabEquipment; by: string; agency: string; result: "pass" | "adjusted" | "fail"; certNo: string; note: string } | null>(null);
  const STATE_TONE = { ok: "ok", "due soon": "warn", overdue: "danger", away: "info" } as const;
  return (
    <>
      <Card pad={false} title="Laboratory equipment & calibration">
        <Table
          rows={db.labEquipment}
          rowKey={(e) => e.id}
          onRowClick={setHist}
          cols={[
            { key: "n", header: "Equipment", cell: (e) => <div>{e.name}<div className="text-[11px] font-normal text-muted">{e.id} · {e.make} · S/N {e.serial}</div></div> },
            { key: "k", header: "Type", cell: (e) => <span className="capitalize">{e.kind}</span> },
            { key: "i", header: "Interval", align: "right", cell: (e) => `${e.intervalDays} d` },
            { key: "l", header: "Last calibrated", cell: (e) => { const c = e.calibrations.at(-1); return c ? <div>{fmtDate(c.date)}<div className="text-[11px] text-muted">{c.agency}</div></div> : "Never"; } },
            { key: "d", header: "Due", cell: (e) => { const s = calStatus(e); return s.due ? fmtDate(s.due) : "-"; } },
            { key: "s", header: "Status", cell: (e) => { const s = calStatus(e); return <Badge tone={STATE_TONE[s.state]}>{s.state === "away" ? "At calibration lab" : s.state === "overdue" ? `Overdue ${-s.days} d` : s.state === "due soon" ? `Due in ${s.days} d` : "Valid"}</Badge>; } },
            { key: "x", header: "", cell: (e) => <Button size="sm" variant="secondary" onClick={(ev) => { ev.stopPropagation(); setCal({ eq: e, by: "Nasrin Akter", agency: e.kind === "moisture meter" ? "In-house vs oven method" : "BSTI (external)", result: "pass", certNo: "", note: "" }); }}>Record calibration</Button> },
          ]}
        />
        <div className="border-t border-line px-5 py-2 text-xs text-muted">Tests done with overdue equipment are flagged on the certificate. Moisture meters are checked against the oven method every 90 days.</div>
      </Card>
      {hist && (
        <Modal open onClose={() => setHist(null)} title={`${hist.name} · calibration history`}>
          <Table
            rows={[...hist.calibrations].reverse()}
            rowKey={(c) => c.date + c.agency}
            cols={[
              { key: "d", header: "Date", cell: (c) => fmtDate(c.date) },
              { key: "a", header: "By", cell: (c) => <div className="text-xs">{c.by}<div className="text-muted">{c.agency}</div></div> },
              { key: "r", header: "Result", cell: (c) => <Badge tone={c.result === "pass" ? "ok" : c.result === "adjusted" ? "warn" : "danger"}>{c.result}</Badge> },
              { key: "c", header: "Certificate", cell: (c) => <span className="font-mono text-xs">{c.certNo ?? "-"}</span> },
              { key: "n", header: "Note", cell: (c) => <span className="text-xs">{c.note ?? ""}</span> },
            ]}
          />
        </Modal>
      )}
      {cal && (
        <Modal
          open
          onClose={() => setCal(null)}
          title={`Calibration · ${cal.eq.name}`}
          footer={
            <>
              <Button variant="secondary" onClick={() => setCal(null)}>Cancel</Button>
              <Button onClick={() => { db.calibrate(cal.eq.id, { date: DEMO_TODAY, by: cal.by, agency: cal.agency, result: cal.result, certNo: cal.certNo || undefined, note: cal.note || undefined }); onToast(`Calibration recorded for ${cal.eq.name}.`); setCal(null); }}>Save</Button>
            </>
          }
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Done by"><Input value={cal.by} onChange={(e) => setCal({ ...cal, by: e.target.value })} /></Field>
            <Field label="Agency / method"><Input value={cal.agency} onChange={(e) => setCal({ ...cal, agency: e.target.value })} /></Field>
            <Field label="Result"><Select value={cal.result} onChange={(e) => setCal({ ...cal, result: e.target.value as "pass" | "adjusted" | "fail" })} options={[{ value: "pass", label: "Pass (within tolerance)" }, { value: "adjusted", label: "Adjusted (offset corrected)" }, { value: "fail", label: "Fail (take out of use)" }]} /></Field>
            <Field label="Certificate no."><Input value={cal.certNo} onChange={(e) => setCal({ ...cal, certNo: e.target.value })} /></Field>
            <Field label="Note" className="sm:col-span-2"><Input value={cal.note} onChange={(e) => setCal({ ...cal, note: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
function Certificates({ onToast }: { onToast: (m: string) => void }) {
  const db = useDb();
  const { vName, info } = useLabRefs();
  const [view, setView] = useState<{ test: QcTest; orderId?: string } | null>(null);
  const [orderId, setOrderId] = useState("");
  const issued = db.qc.filter((q) => q.certNo);
  const eligible = db.qc.filter((q) => !q.certNo && q.refKind === "batch" && q.result === "pass" && q.approval?.status !== "pending").slice(0, 20);
  const orders = db.orders.filter((o) => (o.status === "confirmed" || o.status === "delivered") && o.lines.some((l) => l.item.startsWith("rice:"))).slice(-20).reverse();
  const forOrder = (oid: string) => {
    const o = db.orders.find((x) => x.id === oid);
    const item = o?.lines.find((l) => l.item.startsWith("rice:"))?.item;
    if (!item) return null;
    const [, v, p] = item.split(":");
    const batchIds = new Set(db.batches.filter((b) => b.varietyId === v && b.process === p).map((b) => b.id));
    return db.qc.filter((q) => q.refKind === "batch" && batchIds.has(q.refId) && q.result === "pass" && q.approval?.status !== "pending").sort((a, b) => b.date.localeCompare(a.date))[0] ?? null;
  };
  return (
    <div className="space-y-4">
      <Card title="Certificate for a sales order" subtitle="Uses the latest passed, approved test of the batch the order's rice came from">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Sales order" className="min-w-[280px] flex-1">
            <Select value={orderId} onChange={(e) => setOrderId(e.target.value)} options={[{ value: "", label: "Select order" }, ...orders.map((o) => ({ value: o.id, label: `${o.id} · ${db.customers.find((c) => c.id === o.customerId)?.name} · ${o.lines.map((l) => l.item.split(":")[1]).join(", ")}` }))]} />
          </Field>
          <Button
            disabled={!orderId}
            onClick={() => {
              const q = forOrder(orderId);
              if (!q) return onToast("No passed test for this rice yet. Test the batch first.");
              const no = db.issueCertificate(q.id);
              const fresh = useDb.getState().qc.find((x) => x.id === q.id)!;
              if (no) setView({ test: fresh, orderId });
            }}
          >
            Issue certificate
          </Button>
        </div>
      </Card>
      <Card pad={false} title={`Issued certificates (${issued.length})`}>
        <Table
          rows={issued}
          rowKey={(q) => q.id}
          onRowClick={(q) => setView({ test: q })}
          cols={[
            { key: "c", header: "Certificate", cell: (q) => <span className="font-mono text-xs">{q.certNo}</span> },
            { key: "d", header: "Test date", cell: (q) => fmtDate(q.date) },
            { key: "b", header: "Batch", cell: (q) => <div>{q.refId}<div className="text-xs text-muted">{info(q).title}</div></div> },
            { key: "g", header: "Grade", cell: (q) => q.grade ?? "-" },
            { key: "m", header: "Moisture", align: "right", cell: (q) => pct(q.moisture) },
            { key: "b2", header: "Broken", align: "right", cell: (q) => pct(q.broken) },
          ]}
        />
      </Card>
      {eligible.length > 0 && (
        <Card pad={false} title="Passed batches without a certificate">
          <Table
            rows={eligible}
            rowKey={(q) => q.id}
            cols={[
              { key: "b", header: "Batch", cell: (q) => `${q.refId} · ${vName(info(q).varietyId)}` },
              { key: "d", header: "Tested", cell: (q) => fmtDate(q.date) },
              { key: "g", header: "Grade", cell: (q) => q.grade ?? "-" },
              { key: "x", header: "", cell: (q) => <Button size="sm" variant="secondary" onClick={() => { const no = db.issueCertificate(q.id); if (no) { onToast(`Certificate ${no} issued.`); setView({ test: useDb.getState().qc.find((x) => x.id === q.id)! }); } }}>Issue</Button> },
            ]}
          />
        </Card>
      )}
      {view && <CertificateModal test={view.test} orderId={view.orderId} onClose={() => setView(null)} />}
    </div>
  );
}

function CertificateModal({ test, orderId, onClose }: { test: QcTest; orderId?: string; onClose: () => void }) {
  const db = useDb();
  const { info } = useLabRefs();
  const order = orderId ? db.orders.find((o) => o.id === orderId) : undefined;
  const cust = order ? db.customers.find((c) => c.id === order.customerId) : undefined;
  const eqs = (test.equipmentIds ?? []).map((id) => db.labEquipment.find((e) => e.id === id)).filter(Boolean) as LabEquipment[];
  const overdue = eqs.filter((e) => calStatus(e, test.date).state === "overdue");
  return (
    <Modal open wide onClose={onClose} title={`Quality certificate ${test.certNo}`}>
      <PrintSheet>
        <DocHeader title="Certificate of Quality Analysis" no={test.certNo ?? ""} date={test.date} />
        <div className="flex items-start justify-between gap-6">
          <div className="flex-1">
            <div className="mb-3 grid grid-cols-2 gap-x-6 gap-y-1">
              <div>Product: <b>{info(test).title}</b></div>
              <div>Batch: <b>{test.refId}</b> · sample {test.sampleId}</div>
              {order && <div>Sales order: <b>{order.id}</b>{order.challanNo ? ` · challan ${order.challanNo}` : ""}</div>}
              {cust && <div>Customer: <b>{cust.name}</b></div>}
              <div>Grade: <b>{gradeName(test.grade ?? "", db.setup.grades)}</b></div>
              <div>Analysed by: {test.officer}</div>
            </div>
            <table className="w-full border-collapse text-[13px]">
              <thead>
                <tr className="border-b-2 border-black text-left"><th className="py-1.5">Parameter</th><th className="py-1.5 text-right">Result</th><th className="py-1.5 text-right">Specification</th></tr>
              </thead>
              <tbody>
                {[
                  ["Moisture", `${test.moisture}%`, "≤ 13–14%"],
                  ["Broken", `${test.broken}%`, `≤ ${db.setup.grades.find((g) => g.code === test.grade)?.maxBroken ?? 10}%`],
                  ["Chalky grains", `${test.chalky}%`, `≤ ${db.setup.grades.find((g) => g.code === test.grade)?.maxChalky ?? 8}%`],
                  ["Average grain length", `${test.grainLengthMm.toFixed(1)} mm`, `≥ ${db.setup.grades.find((g) => g.code === test.grade)?.minLengthMm ?? 0} mm`],
                  ["Grain breadth", test.breadthMm ? `${test.breadthMm} mm` : "-", "-"],
                  ["Length / breadth ratio", test.breadthMm ? (test.grainLengthMm / test.breadthMm).toFixed(2) : "-", "-"],
                  ["Foreign matter", `${test.foreign}%`, "≤ 0.25%"],
                ].map(([k, v, sp]) => (
                  <tr key={k} className="border-b border-gray-300"><td className="py-1.5">{k}</td><td className="py-1.5 text-right font-semibold">{v}</td><td className="py-1.5 text-right text-gray-600">{sp}</td></tr>
                ))}
              </tbody>
            </table>
            <div className="mt-3 text-[11px] text-gray-600">
              Instruments: {eqs.map((e) => `${e.name} (cal. ${fmtDate(e.calibrations.at(-1)?.date ?? "")})`).join("; ")}
              {overdue.length > 0 && <div className="font-semibold text-red-700">Note: {overdue.map((e) => e.name).join(", ")} was past its calibration date on the test day.</div>}
            </div>
          </div>
          <div className="shrink-0 text-center">
            <QrCode text={`TBERP-QCC|${test.certNo}|${test.refId}|${test.grade}|${test.date}`} size={110} />
            <div className="mt-1 text-[10px] text-gray-500">Scan to verify</div>
          </div>
        </div>
        <div className="mt-12 grid grid-cols-2 gap-10 text-center text-xs">
          <div className="border-t border-black pt-1">QC officer</div>
          <div className="border-t border-black pt-1">Mill manager (approved)</div>
        </div>
      </PrintSheet>
      <div className="no-print mt-2 flex items-center gap-2 text-xs text-muted"><Printer size={13} /> Print or save as PDF to send with the delivery.</div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
function Standards() {
  const db = useDb();
  const dedRows = [14, 15, 16, 17, 18].map((m) => ({ m, d: paddyDeduction(10_000, m, STD_DUST) }));
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Paddy grading" pad={false}>
        <table className="w-full text-sm">
          <thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><th className="px-4 py-2 font-medium">Grade</th><th className="px-2 py-2 text-right">Moist.</th><th className="px-2 py-2 text-right">FM</th><th className="px-2 py-2 text-right">Immat.</th><th className="px-2 py-2 text-right">Dmg.</th><th className="px-2 py-2 text-right">Discol.</th><th className="px-4 py-2 text-right">Purity</th></tr></thead>
          <tbody className="num">
            {PADDY_GRADES.map((g) => (
              <tr key={g.code} className="border-b border-line/70"><td className="px-4 py-2 text-ink">{g.name}</td><td className="px-2 text-right">≤{g.moisture}</td><td className="px-2 text-right">≤{g.foreign}</td><td className="px-2 text-right">≤{g.immature}</td><td className="px-2 text-right">≤{g.damaged}</td><td className="px-2 text-right">≤{g.discolored}</td><td className="px-4 text-right">≥{g.purity}</td></tr>
            ))}
            <tr><td className="px-4 py-2 text-danger" colSpan={7}>Anything worse is graded Reject</td></tr>
          </tbody>
        </table>
      </Card>
      <Card title="Rice grades (from Master Data)" pad={false}>
        <Table
          rows={db.setup.grades.filter((g) => g.active)}
          rowKey={(g) => g.id}
          cols={[
            { key: "c", header: "Grade", cell: (g) => `${g.code} · ${g.name}` },
            { key: "b", header: "Broken", align: "right", cell: (g) => `≤${g.maxBroken}%` },
            { key: "ch", header: "Chalky", align: "right", cell: (g) => `≤${g.maxChalky}%` },
            { key: "l", header: "Length", align: "right", cell: (g) => (g.minLengthMm ? `≥${g.minLengthMm} mm` : "-") },
            { key: "p", header: "Price", align: "right", cell: (g) => (g.priceAdj ? `${g.priceAdj > 0 ? "+" : ""}৳${g.priceAdj}/kg` : "-") },
          ]}
        />
      </Card>
      <Card title="Quality-based purchase price">
        <KV
          items={[
            ["Broken above 5%", "− ৳8 per % per maund"],
            ["Immature above 3%", "− ৳6 per % per maund"],
            ["Damaged above 2%", "− ৳5 per % per maund"],
            ["Discoloured above 2%", "− ৳3 per % per maund"],
            ["Moisture above 14% / dust above 1%", "Weight deducted (table)"],
            ["Purity below 92% (mixed variety)", "Hold: price at the lower variety"],
          ]}
        />
      </Card>
      <Card title="Moisture deduction table">
        <table className="w-full text-sm">
          <thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><th className="py-2 font-medium">Moisture</th><th className="py-2 text-right font-medium">Deduction on 10,000 kg</th><th className="py-2 text-right font-medium">Accepted</th></tr></thead>
          <tbody className="num">
            {dedRows.map((r) => (
              <tr key={r.m} className="border-b border-line/70 last:border-0"><td className="py-2 text-ink">{r.m}%</td><td className={cn("py-2 text-right", r.d.total ? "text-danger" : "text-muted")}>{r.d.total ? `− ${kg(r.d.total)}` : "-"}</td><td className="py-2 text-right font-medium text-ink">{kg(10_000 - r.d.total)}</td></tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* New test (full lab sheet)                                           */
/* ------------------------------------------------------------------ */
function NewTestModal({ init, onClose, onSaved }: { init: Partial<QcTest>; onClose: () => void; onSaved: (msg: string) => void }) {
  const db = useDb();
  const role = useUi((s) => s.role);
  const { info } = useLabRefs();
  const recOpts = useMemo(() => [...db.receipts].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 40).map((r) => ({ value: r.id, label: `${r.id} · ${r.varietyId} · ${fmtDate(r.date)}` })), [db.receipts]);
  const batOpts = useMemo(() => [...db.batches].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 40).map((b) => ({ value: b.id, label: `${b.id} · ${b.varietyId} ${b.process} · ${fmtDate(b.date)}` })), [db.batches]);
  const [refKind, setRefKind] = useState<QcTest["refKind"]>(init.refKind ?? "receipt");
  const [refId, setRefId] = useState(init.refId ?? (refKind === "receipt" ? recOpts[0]?.value : batOpts[0]?.value) ?? "");
  const [f, setF] = useState({ moisture: "14.5", foreign: "0.8", immature: "2", damaged: "1.2", discolored: "1", broken: "3.5", chalky: "6", length: "6.2", breadth: "2.1", purity: "97", officer: "Nasrin Akter" });
  const declared = info({ refKind, refId }).varietyId;
  const [found, setFound] = useState(declared);
  const [eq, setEq] = useState<string[]>(refKind === "receipt" ? ["EQ-01", "EQ-03", "EQ-04"] : ["EQ-01", "EQ-03", "EQ-04", "EQ-06"]);
  const [override, setOverride] = useState<Result | "">("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((p) => ({ ...p, [k]: e.target.value }));
  const sheet = { refKind, moisture: n(f.moisture), foreign: n(f.foreign), broken: n(f.broken), chalky: n(f.chalky), grainLengthMm: n(f.length), immature: n(f.immature), damaged: n(f.damaged), discolored: n(f.discolored), purity: refKind === "receipt" ? n(f.purity) : undefined };
  const suggested = suggestResult(sheet);
  const res: Result = override || suggested;
  const grade = refKind === "batch" ? gradeRice(sheet, db.setup.grades) : gradePaddy(sheet);
  const badEq = eq.map((id) => db.labEquipment.find((e) => e.id === id)!).filter((e) => e && ["overdue", "away"].includes(calStatus(e).state));
  const needsApproval = (res !== "pass" || !!override) && role !== "owner" && role !== "manager";
  const save = () => {
    const id = db.addLabTest({
      refKind,
      refId,
      moisture: sheet.moisture,
      broken: sheet.broken,
      chalky: sheet.chalky,
      grainLengthMm: sheet.grainLengthMm,
      foreign: sheet.foreign,
      result: res,
      officer: f.officer.trim() || "QC officer",
      sampleId: init.sampleId,
      immature: refKind === "receipt" ? sheet.immature : undefined,
      damaged: refKind === "receipt" ? sheet.damaged : undefined,
      discolored: refKind === "receipt" ? sheet.discolored : undefined,
      breadthMm: n(f.breadth),
      varietyFound: found || undefined,
      purity: sheet.purity,
      equipmentIds: eq,
    });
    onSaved(`${id} saved: ${RESULT_LABEL[res]}, grade ${grade}${needsApproval ? ". Sent for inspection approval." : ""}`);
  };
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={`Lab test${init.sampleId ? ` · sample ${init.sampleId}` : ""}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={!refId || n(f.moisture) <= 0}>Save results</Button>
        </>
      }
    >
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Pills value={refKind} onChange={(k) => { setRefKind(k); setRefId((k === "receipt" ? recOpts : batOpts)[0]?.value ?? ""); setF((p) => ({ ...p, moisture: k === "receipt" ? "14.5" : "12.8", foreign: k === "receipt" ? "0.8" : "0.1", broken: k === "receipt" ? "3.5" : "4.2" })); }} options={[{ id: "receipt", label: "Paddy receipt" }, { id: "batch", label: "Production batch" }]} />
        <Field label={refKind === "receipt" ? "Receipt" : "Batch"} className="min-w-[260px] flex-1"><Select value={refId} onChange={(e) => { setRefId(e.target.value); setFound(info({ refKind, refId: e.target.value }).varietyId); }} options={refKind === "receipt" ? recOpts : batOpts} /></Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Field label="Moisture %"><Input value={f.moisture} onChange={set("moisture")} inputMode="decimal" /></Field>
        <Field label="Foreign matter %"><Input value={f.foreign} onChange={set("foreign")} inputMode="decimal" /></Field>
        {refKind === "receipt" && (
          <>
            <Field label="Immature %"><Input value={f.immature} onChange={set("immature")} inputMode="decimal" /></Field>
            <Field label="Damaged %"><Input value={f.damaged} onChange={set("damaged")} inputMode="decimal" /></Field>
            <Field label="Discoloured %"><Input value={f.discolored} onChange={set("discolored")} inputMode="decimal" /></Field>
          </>
        )}
        <Field label="Broken %"><Input value={f.broken} onChange={set("broken")} inputMode="decimal" /></Field>
        <Field label="Chalky %"><Input value={f.chalky} onChange={set("chalky")} inputMode="decimal" /></Field>
        <Field label="Grain length mm"><Input value={f.length} onChange={set("length")} inputMode="decimal" /></Field>
        <Field label="Grain breadth mm" hint={n(f.breadth) ? `L/B ratio ${(n(f.length) / n(f.breadth)).toFixed(2)}` : undefined}><Input value={f.breadth} onChange={set("breadth")} inputMode="decimal" /></Field>
        <Field label="Analyst"><Input value={f.officer} onChange={set("officer")} /></Field>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <Field label="Variety identified" hint={declared ? `Declared: ${declared}` : undefined}>
          <Select value={found} onChange={(e) => setFound(e.target.value)} options={[...db.varieties.map((v) => ({ value: v.id, label: v.name })), ...(declared ? db.varieties.filter((v) => v.id !== declared).slice(0, 4).map((v) => ({ value: `${declared}+${v.id}`, label: `Mixed: ${declared} + ${v.name}` })) : [])]} />
        </Field>
        {refKind === "receipt" && <Field label="Variety purity %" hint="Share of grains true to the declared variety"><Input value={f.purity} onChange={set("purity")} inputMode="decimal" /></Field>}
        <div>
          <div className="mb-1.5 text-[12.5px] font-semibold text-ink-2">Instruments used</div>
          <div className="flex flex-wrap gap-1">
            {db.labEquipment.map((e) => {
              const on = eq.includes(e.id);
              return (
                <button key={e.id} type="button" onClick={() => setEq(on ? eq.filter((x) => x !== e.id) : [...eq, e.id])} className={cn("rounded-full border px-2 py-0.5 text-[11px]", on ? "border-brand bg-brand-soft text-brand" : "border-line text-muted")}>
                  {e.id}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      {badEq.length > 0 && <div className="mt-3 rounded-lg bg-warn-soft p-2.5 text-sm text-warn">{badEq.map((e) => e.name).join(", ")}: calibration overdue or away. Results will be flagged.</div>}
      {found && declared && found !== declared && <div className="mt-3 rounded-lg bg-danger-soft p-2.5 text-sm text-danger">Variety does not match what was declared. Hold the lot and price at the lower variety.</div>}
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-line bg-card-2 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>Result: <Badge tone={RESULT_TONE[res]}>{RESULT_LABEL[res]}</Badge> {!override && <span className="text-xs text-muted">suggested</span>}</span>
            <span className="flex gap-1">
              {(["pass", "hold", "fail"] as Result[]).map((r) => (
                <button key={r} onClick={() => setOverride(r === suggested ? "" : r)} className={cn("rounded-md border px-2 py-1 text-xs font-medium", res === r ? "border-brand bg-brand-soft text-brand" : "border-line text-muted hover:text-ink")}>{RESULT_LABEL[r]}</button>
              ))}
            </span>
          </div>
          <div className="mt-2 text-sm">Grade: <b>{gradeName(grade, db.setup.grades)}</b></div>
          {needsApproval && <div className="mt-2 flex items-center gap-1.5 text-xs text-warn"><ShieldCheck size={13} /> Needs mill manager approval</div>}
        </div>
        {refKind === "receipt" && (
          <div className="rounded-xl border border-line bg-card-2 p-3 text-sm">
            <KV
              items={[
                ["Weight deduction (10 t load)", `${kg(paddyDeduction(10_000, sheet.moisture, sheet.foreign).total)}`],
                ["Quality price cut", `৳${qualityAdjustment(sheet.broken, sheet.immature, sheet.damaged, sheet.discolored)}/md`],
              ]}
            />
          </div>
        )}
      </div>
    </Modal>
  );
}
