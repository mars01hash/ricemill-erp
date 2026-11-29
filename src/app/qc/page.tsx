"use client";

import { AlertOctagon, CheckCircle2, Droplets, FlaskConical, Plus, Ruler } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { Callout, Pills, n } from "@/components/commercial-ui";
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Stat, Table, Toast, type Col, PageBanner } from "@/components/ui";
import { DEMO_TODAY } from "@/lib/config";
import { STD_DUST, STD_MOISTURE, paddyDeduction } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { IMG, photoCredit } from "@/lib/images";
import { useDb } from "@/lib/store";
import type { QcTest } from "@/lib/types";
import { cn, fmtDate, kg, pct } from "@/lib/util";

type Result = QcTest["result"];
const RESULT_TONE: Record<Result, "ok" | "warn" | "danger"> = { pass: "ok", hold: "warn", fail: "danger" };
const RESULT_LABEL: Record<Result, string> = { pass: "Pass", hold: "Hold", fail: "Fail" };

/** Suggested result from QC standards. */
function suggest(kind: QcTest["refKind"], moisture: number, broken: number, foreign: number): Result {
  if (kind === "receipt") {
    if (moisture > 20 || foreign > 3) return "fail";
    if (moisture > 17.5 || foreign > 2) return "hold";
    return "pass";
  }
  if (moisture > 14 || broken > 10) return "fail";
  if (moisture > 13 || broken > 7) return "hold";
  return "pass";
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export default function QcPage() {
  const t = useT();
  const db = useDb();
  const updateRecord = useDb((s) => s.updateRecord);
  const [kind, setKind] = useState<"all" | QcTest["refKind"]>("all");
  const [result, setResult] = useState<"all" | Result>("all");
  const [adding, setAdding] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);

  const vName = useCallback((id: string) => db.varieties.find((v) => v.id === id)?.name ?? id, [db.varieties]);

  const refInfo = useCallback(
    (q: QcTest) => {
      if (q.refKind === "receipt") {
        const r = db.receipts.find((x) => x.id === q.refId);
        if (!r) return { title: q.refId, sub: "" };
        const s = db.suppliers.find((x) => x.id === r.supplierId);
        return { title: `${vName(r.varietyId)} paddy · ${kg(r.netKg)}`, sub: `${s?.name ?? r.supplierId} · ${r.truckNo}` };
      }
      const b = db.batches.find((x) => x.id === q.refId);
      if (!b) return { title: q.refId, sub: "" };
      return { title: `${vName(b.varietyId)} ${b.process} · ${kg(b.out?.rice ?? b.paddyKg)}`, sub: `${t("Shift")} ${b.shift} · ${b.supervisor}${b.flagged ? ` · ${b.flagged}` : ""}` };
    },
    [db.receipts, db.suppliers, db.batches, vName, t],
  );

  const filtered = useMemo(
    () => [...db.qc].filter((q) => (kind === "all" || q.refKind === kind) && (result === "all" || q.result === result)).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)),
    [db.qc, kind, result],
  );

  const agg = useMemo(() => {
    const rec = db.qc.filter((q) => q.refKind === "receipt");
    const bat = db.qc.filter((q) => q.refKind === "batch");
    const base = kind === "all" ? db.qc : kind === "receipt" ? rec : bat;
    const passRate = base.length ? (base.filter((q) => q.result === "pass").length / base.length) * 100 : 0;
    return {
      paddyMoist: avg(rec.map((q) => q.moisture)),
      riceMoist: avg(bat.map((q) => q.moisture)),
      broken: avg(base.map((q) => q.broken)),
      chalky: avg(base.map((q) => q.chalky)),
      passRate,
      count: base.length,
      held: db.qc.filter((q) => q.result === "hold"),
      today: db.qc.filter((q) => q.date === DEMO_TODAY).length,
    };
  }, [db.qc, kind]);

  const setRes = (q: QcTest, r: Result) => {
    updateRecord("qc", q.id, { result: r });
    setToast(`${q.refId}: ${t(r === "pass" ? "released" : "rejected")}`);
  };

  const cols: Col<QcTest>[] = [
    { key: "id", header: t("Test"), cell: (q) => <div><div className="font-medium">{q.id}</div><div className="text-xs text-muted">{fmtDate(q.date)}</div></div> },
    {
      key: "ref",
      header: t("Lot / batch"),
      cell: (q) => {
        const info = refInfo(q);
        return (
          <div className="max-w-[280px]">
            <div className="flex items-center gap-1.5">
              <Badge tone={q.refKind === "receipt" ? "gold" : "info"}>{q.refKind === "receipt" ? t("Receipt") : t("Batch")}</Badge>
              <span className="font-medium">{q.refId}</span>
            </div>
            <div className="mt-0.5 truncate text-xs text-muted">{info.title}</div>
          </div>
        );
      },
    },
    {
      key: "moist",
      header: t("Moisture"),
      align: "right",
      cell: (q) => {
        const lim = q.refKind === "receipt" ? STD_MOISTURE : 13;
        return <span className={cn(q.moisture > lim && "font-semibold text-warn")}>{pct(q.moisture)}</span>;
      },
    },
    { key: "broken", header: t("Broken"), align: "right", cell: (q) => <span className={cn(q.broken > 5 && "text-warn")}>{pct(q.broken)}</span> },
    { key: "chalky", header: t("Chalky"), align: "right", cell: (q) => pct(q.chalky) },
    { key: "len", header: t("Grain length"), align: "right", cell: (q) => `${q.grainLengthMm.toFixed(1)} mm` },
    { key: "fm", header: t("Foreign matter"), align: "right", cell: (q) => <span className={cn(q.foreign > STD_DUST && q.refKind === "receipt" && "text-warn")}>{pct(q.foreign)}</span> },
    { key: "res", header: t("Result"), align: "center", cell: (q) => <Badge tone={RESULT_TONE[q.result]}>{t(RESULT_LABEL[q.result])}</Badge> },
    { key: "officer", header: t("Officer"), cell: (q) => <span className="text-xs text-muted">{q.officer}</span> },
  ];

  const dedRows = [14, 15, 16, 17, 18].map((m) => ({ m, d: paddyDeduction(10_000, m, STD_DUST) }));

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("Quality Control")}
        subtitle={t("Paddy intake and finished rice tests: moisture, broken, chalky, grain length and foreign matter")}
        actions={
          <Button onClick={() => setAdding(true)}>
            <Plus size={16} /> {t("New test")}
          </Button>
        }
      />
      <PageBanner
        src={IMG.drying}
        alt="Workers spreading paddy to dry on a chatal yard"
        credit={photoCredit(IMG.drying)}
        eyebrow={`Moisture standard ${STD_MOISTURE}% · dust ${STD_DUST}%`}
        title="Paddy is dried and tested before it is priced"
      >
        Every truck is tested at the gate. Deductions follow the standard table, print on the weighbridge slip and reach the supplier by SMS.
      </PageBanner>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t("Avg moisture")} value={pct(agg.paddyMoist)} sub={`${t("Paddy")} · ${t("rice")} ${pct(agg.riceMoist)}`} icon={<Droplets size={16} />} tone="info" />
        <Stat label={t("Avg broken")} value={pct(agg.broken)} sub={kind === "all" ? t("All tests") : kind === "receipt" ? t("Paddy samples") : t("Milled rice")} icon={<Ruler size={16} />} tone={agg.broken > 5 ? "warn" : "ok"} />
        <Stat label={t("Avg chalky")} value={pct(agg.chalky)} sub={`${agg.count} ${t("tests")} · ${agg.today} ${t("today")}`} icon={<FlaskConical size={16} />} />
        <Stat label={t("Pass rate")} value={pct(agg.passRate, 0)} sub={`${agg.held.length} ${t("lots on hold")}`} icon={<CheckCircle2 size={16} />} tone={agg.held.length ? "warn" : "ok"} />
      </div>

      {agg.held.length > 0 && (
        <Card title={<span className="flex items-center gap-2">{t("Held lots")} <Badge tone="warn">{agg.held.length}</Badge></span>}>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {agg.held.map((q) => {
              const info = refInfo(q);
              return (
                <div key={q.id} className="rounded-xl border border-warn/30 bg-warn-soft p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Badge tone={q.refKind === "receipt" ? "gold" : "info"}>{q.refKind === "receipt" ? t("Receipt") : t("Batch")}</Badge>
                      <span className="font-semibold text-ink">{q.refId}</span>
                    </div>
                    <span className="text-xs text-muted">{fmtDate(q.date)}</span>
                  </div>
                  <div className="mt-1.5 text-sm text-ink">{info.title}</div>
                  <div className="truncate text-xs text-muted">{info.sub}</div>
                  <div className="mt-2 flex flex-wrap gap-x-3 text-xs text-ink/80">
                    <span>{t("Moisture")} <b className="num">{pct(q.moisture)}</b></span>
                    <span>{t("Broken")} <b className="num">{pct(q.broken)}</b></span>
                    <span>{t("FM")} <b className="num">{pct(q.foreign)}</b></span>
                  </div>
                  <div className="mt-3 flex gap-2">
                    <Button size="sm" variant="secondary" onClick={() => setRes(q, "pass")}>
                      {t(q.refKind === "receipt" ? "Release after drying" : "Release")}
                    </Button>
                    <Button size="sm" variant="ghost" className="text-danger" onClick={() => setRes(q, "fail")}>
                      {t("Reject")}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      <Card pad={false} title={t("QC tests")}>
        <div className="flex flex-col gap-3 border-b border-line p-4 md:flex-row md:items-center md:justify-between">
          <Pills
            value={kind}
            onChange={setKind}
            options={[
              { id: "all", label: t("All"), count: db.qc.length },
              { id: "receipt", label: t("Paddy receipts"), count: db.qc.filter((q) => q.refKind === "receipt").length },
              { id: "batch", label: t("Production batches"), count: db.qc.filter((q) => q.refKind === "batch").length },
            ]}
          />
          <Pills
            value={result}
            onChange={setResult}
            options={[
              { id: "all", label: t("Any result") },
              { id: "pass", label: t("Pass") },
              { id: "hold", label: t("Hold") },
              { id: "fail", label: t("Fail") },
            ]}
          />
        </div>
        <Table cols={cols} rows={filtered} rowKey={(q) => q.id} maxRows={60} empty={t("No tests match")} />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={t("Quality standards")} pad={false}>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                <th className="px-4 py-2 font-medium">{t("Parameter")}</th>
                <th className="px-4 py-2 font-medium">{t("Standard")}</th>
                <th className="px-4 py-2 font-medium">{t("Applies to")}</th>
              </tr>
            </thead>
            <tbody className="num">
              {[
                [t("Moisture (purchase basis)"), `≤ ${STD_MOISTURE}%`, t("Paddy purchase. Excess is deducted from weight")],
                [t("Moisture"), "≤ 13%", t("Milled rice for storage and dispatch")],
                [t("Foreign matter / dust"), `≤ ${STD_DUST}%`, t("Paddy purchase. Excess is deducted")],
                [t("Broken"), "≤ 5%", t("Premium grade rice")],
                [t("Broken"), "≤ 10%", t("Standard grade / government supply")],
                [t("Hold trigger"), "> 17.5%", t("Paddy moisture: dry before acceptance")],
              ].map(([p, s, a], i) => (
                <tr key={i} className="border-b border-line/70 last:border-0">
                  <td className="px-4 py-2.5 text-ink">{p}</td>
                  <td className="px-4 py-2.5 font-semibold text-brand">{s}</td>
                  <td className="px-4 py-2.5 text-muted">{a}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card title={t("Moisture deduction rule")}>
          <p className="text-sm text-muted">
            {t("Weight deducted to bring paddy to standard moisture")}: <span className="font-mono text-ink">net × (M − {STD_MOISTURE}) ÷ (100 − {STD_MOISTURE})</span>, {t("plus dust above")} {STD_DUST}%: <span className="font-mono text-ink">net × (D − {STD_DUST}) ÷ 100</span>.
          </p>
          <table className="mt-3 w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                <th className="py-2 font-medium">{t("Moisture")}</th>
                <th className="py-2 text-right font-medium">{t("Deduction on 10,000 kg")}</th>
                <th className="py-2 text-right font-medium">{t("Accepted")}</th>
              </tr>
            </thead>
            <tbody className="num">
              {dedRows.map((r) => (
                <tr key={r.m} className="border-b border-line/70 last:border-0">
                  <td className="py-2 text-ink">{r.m}%</td>
                  <td className={cn("py-2 text-right", r.d.total ? "text-danger" : "text-muted")}>{r.d.total ? `− ${kg(r.d.total)}` : "-"}</td>
                  <td className="py-2 text-right font-medium text-ink">{kg(10_000 - r.d.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Callout tone="info" icon={<AlertOctagon size={16} />} title={t("Applied automatically at the weighbridge")} className="mt-3">
            {t("The QC reading from the gate flows into the paddy bill, and the supplier receives the deduction by SMS.")}
          </Callout>
        </Card>
      </div>

      {adding && (
        <NewTestModal
          onClose={() => setAdding(false)}
          onSaved={(msg) => {
            setAdding(false);
            setToast(msg);
          }}
        />
      )}
      <Toast msg={toast} onDone={clearToast} />
    </div>
  );
}

function NewTestModal({ onClose, onSaved }: { onClose: () => void; onSaved: (msg: string) => void }) {
  const t = useT();
  const receipts = useDb((s) => s.receipts);
  const batches = useDb((s) => s.batches);
  const varieties = useDb((s) => s.varieties);
  const qc = useDb((s) => s.qc);
  const addRecord = useDb((s) => s.addRecord);
  const vName = useCallback((id: string) => varieties.find((v) => v.id === id)?.name ?? id, [varieties]);

  const recOpts = useMemo(() => [...receipts].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)).slice(0, 40).map((r) => ({ value: r.id, label: `${r.id} · ${vName(r.varietyId)} · ${fmtDate(r.date)}` })), [receipts, vName]);
  const batOpts = useMemo(() => [...batches].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)).slice(0, 40).map((b) => ({ value: b.id, label: `${b.id} · ${vName(b.varietyId)} ${b.process} · ${fmtDate(b.date)}` })), [batches, vName]);

  const [f, setF] = useState({ refKind: "receipt" as QcTest["refKind"], refId: recOpts[0]?.value ?? "", moisture: "14.5", broken: "3.5", chalky: "6", grain: "6.2", foreign: "0.8", officer: "Nasrin Akter" });
  const [override, setOverride] = useState<Result | "">("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((p) => ({ ...p, [k]: e.target.value }));
  const suggested = suggest(f.refKind, n(f.moisture), n(f.broken), n(f.foreign));
  const res: Result = override || suggested;
  const valid = !!f.refId && n(f.moisture) > 0;

  const save = () => {
    const maxNo = qc.reduce((a, q) => Math.max(a, Number(q.id.replace(/\D/g, "")) || 0), 0);
    const id = `QC-${maxNo + 1}`;
    addRecord("qc", {
      id,
      date: DEMO_TODAY,
      refKind: f.refKind,
      refId: f.refId,
      moisture: n(f.moisture),
      broken: n(f.broken),
      chalky: n(f.chalky),
      grainLengthMm: n(f.grain),
      foreign: n(f.foreign),
      result: res,
      officer: f.officer.trim() || "QC Officer",
    });
    onSaved(`${id} ${t("saved")}: ${f.refId} ${t(RESULT_LABEL[res])}`);
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={t("New QC test")}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t("Cancel")}</Button>
          <Button onClick={save} disabled={!valid}>
            {t("Save test")}
          </Button>
        </>
      }
    >
      <div className="mb-4">
        <Pills
          value={f.refKind}
          onChange={(k) => setF((p) => ({ ...p, refKind: k, refId: (k === "receipt" ? recOpts : batOpts)[0]?.value ?? "", moisture: k === "receipt" ? "14.5" : "12.8", broken: k === "receipt" ? "3.5" : "4.2", foreign: k === "receipt" ? "0.8" : "0.1" }))}
          options={[
            { id: "receipt", label: t("Paddy receipt") },
            { id: "batch", label: t("Production batch") },
          ]}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={f.refKind === "receipt" ? t("Receipt") : t("Batch")} className="sm:col-span-2">
          <Select value={f.refId} onChange={set("refId")} options={f.refKind === "receipt" ? recOpts : batOpts} />
        </Field>
        <Field label={t("Moisture %")} hint={`${t("Standard")} ≤ ${f.refKind === "receipt" ? STD_MOISTURE : 13}%`}>
          <Input value={f.moisture} onChange={set("moisture")} inputMode="decimal" />
        </Field>
        <Field label={t("Broken %")}>
          <Input value={f.broken} onChange={set("broken")} inputMode="decimal" />
        </Field>
        <Field label={t("Chalky %")}>
          <Input value={f.chalky} onChange={set("chalky")} inputMode="decimal" />
        </Field>
        <Field label={t("Grain length (mm)")}>
          <Input value={f.grain} onChange={set("grain")} inputMode="decimal" />
        </Field>
        <Field label={t("Foreign matter %")}>
          <Input value={f.foreign} onChange={set("foreign")} inputMode="decimal" />
        </Field>
        <Field label={t("Officer")}>
          <Input value={f.officer} onChange={set("officer")} />
        </Field>
      </div>
      {f.refKind === "receipt" && n(f.moisture) > STD_MOISTURE && (
        <div className="mt-3 text-xs text-muted">
          {t("Deduction on a 10,000 kg load")}: <b className="text-danger">{kg(paddyDeduction(10_000, n(f.moisture), n(f.foreign)).total)}</b>
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-card-2 p-3">
        <div className="text-sm text-ink">
          {t("Result")}: <Badge tone={RESULT_TONE[res]}>{t(RESULT_LABEL[res])}</Badge>
          {!override && <span className="ml-2 text-xs text-muted">{t("suggested from standards")}</span>}
        </div>
        <div className="flex gap-1">
          {(["pass", "hold", "fail"] as Result[]).map((r) => (
            <button
              key={r}
              onClick={() => setOverride(r === suggested ? "" : r)}
              className={cn("rounded-md border px-2 py-1 text-xs font-medium", res === r ? "border-brand bg-brand-soft text-brand" : "border-line text-muted hover:text-ink")}
            >
              {t(RESULT_LABEL[r])}
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}
