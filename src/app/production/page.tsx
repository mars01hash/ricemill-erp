"use client";

import { Check, Factory, Flame, Plus, Zap } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Badge, Button, Card, Field, Input, KV, Modal, PageHeader, Select, Stat, Table, Toast, PageBanner } from "@/components/ui";
import { batchEconomics } from "@/lib/calc";
import { DEMO_TODAY, KG_PER_MAUND } from "@/lib/config";
import { PROC, STD_SHARES } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { IMG, photoCredit } from "@/lib/images";
import { processState } from "@/lib/parboil";
import { useDb, useUi } from "@/lib/store";
import { BATCH_STAGES, type Batch, type BatchStage, type Process } from "@/lib/types";
import { addDays, cn, fmtDate, fmtDay, kg, maund, num, pct, tk, tons } from "@/lib/util";

const STAGE_LABEL: Record<string, string> = {
  soaking: "Soaking",
  steaming: "Steaming",
  drying: "Drying",
  husking: "Husking",
  polishing: "Polishing",
  sorting: "Colour sorting",
  grading: "Grading & packing",
};

export default function ProductionPage() {
  const db = useDb();
  const t = useT();
  const [newOpen, setNewOpen] = useState(false);
  const [completeFor, setCompleteFor] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const vname = (id: string) => db.varieties.find((v) => v.id === id)?.name ?? id;

  const d = useMemo(() => {
    const since = addDays(DEMO_TODAY, -30);
    const done = db.batches.filter((b) => b.status === "completed" && b.date >= since);
    const paddy = done.reduce((a, b) => a + b.paddyKg, 0);
    const rice = done.reduce((a, b) => a + (b.out?.rice ?? 0), 0);
    const energy = done.reduce((a, b) => a + (b.kwh ?? 0) * PROC.tariff + (b.dieselL ?? 0) * PROC.dieselRate, 0);
    const husk = done.reduce((a, b) => a + (b.huskFuelKg ?? 0), 0);
    return { done, paddy, rice, energyPerT: energy / (paddy / 1000), husk, flagged: done.filter((b) => b.flagged).length };
  }, [db.batches]);

  const active = db.batches.filter((b) => b.status !== "completed");
  const list = db.batches.filter((b) => b.status === "completed").slice().reverse();

  return (
    <div>
      <PageHeader
        title={t("Production Batches")}
        actions={
          <Button onClick={() => setNewOpen(true)}>
            <Plus size={16} /> {t("New batch")}
          </Button>
        }
      />
      <PageBanner
        src={IMG.millYard}
        alt="Workers turning paddy at a parboiling rice mill with boiler chimney"
        credit={photoCredit(IMG.millYard)}
        eyebrow="Parboiling line · husk-fired boiler 4 TPH"
        title={`${d.done.length} batches · ${tons(d.paddy, 0)} paddy milled in 30 days`}
      />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Paddy milled (30d)" value={tons(d.paddy, 0)} sub={`${d.done.length} batches · ${maund(d.paddy)}`} icon={<Factory size={16} />} />
        <Stat label="Head rice yield (30d)" value={pct((d.rice / d.paddy) * 100)} sub={`${d.flagged} batches flagged low`} tone="gold" />
        <Stat label="Energy cost per tonne" value={tk(d.energyPerT)} sub="Electricity + generator diesel" icon={<Zap size={16} />} />
        <Stat label="Husk burnt in boiler (30d)" value={tons(d.husk)} sub="Free fuel from own husk" icon={<Flame size={16} />} tone="warn" />
      </div>

      <Card title="On the floor now" className="mb-5">
        {active.length === 0 && <div className="text-sm text-muted">No active batches. Create one to start.</div>}
        <div className="space-y-4">
          {active.map((b) => {
            const stages: readonly BatchStage[] = b.process === "atap" ? BATCH_STAGES.filter((s) => s !== "soaking" && s !== "steaming") : BATCH_STAGES;
            const idx = b.status === "planned" ? -1 : stages.indexOf(b.stage);
            const last = idx === stages.length - 1;
            const inPlant = b.process === "parboiled" && processState(b).stage !== "milling";
            return (
              <div key={b.id} className="rounded-lg border border-line p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-ink">{b.id}</span>
                  <Badge tone={b.status === "planned" ? "neutral" : "info"}>{b.status === "planned" ? "Planned" : "In progress"}</Badge>
                  <span className="text-sm text-muted">
                    {vname(b.varietyId)} · {b.process} · {kg(b.paddyKg)} ({maund(b.paddyKg)}) · Shift {b.shift} · {b.supervisor}
                  </span>
                  <div className="ml-auto flex gap-2">
                    {inPlant ? (
                      <Link href="/parboiling/" className="inline-flex h-8 items-center rounded-lg bg-brand-soft px-3 text-[12.5px] font-semibold text-brand hover:underline">
                        {b.status === "planned" ? "Start soaking" : `${STAGE_LABEL[b.stage]} in parboiling plant`} →
                      </Link>
                    ) : (
                      <>
                    {!last && (
                      <Button size="sm" variant="secondary" onClick={() => db.advanceBatch(b.id)}>
                        {b.status === "planned" ? "Start" : "Next stage"}
                      </Button>
                    )}
                    {b.status === "in_progress" && (
                      <Button size="sm" onClick={() => setCompleteFor(b.id)}>
                        Record output
                      </Button>
                    )}
                      </>
                    )}
                  </div>
                </div>
                <ol className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-7">
                  {stages.map((s, i) => (
                    <li key={s} className="flex flex-col items-center gap-1 text-center">
                      <span className={cn("grid h-8 w-8 place-items-center rounded-full border-2 text-xs font-bold", i < idx ? "border-brand bg-brand text-white dark:text-black" : i === idx ? "animate-pulse border-gold bg-gold-soft text-gold" : "border-line text-muted")}>
                        {i < idx ? <Check size={14} /> : i + 1}
                      </span>
                      <span className={cn("text-[11px]", i === idx ? "font-semibold text-ink" : "text-muted")}>{STAGE_LABEL[s]}</span>
                    </li>
                  ))}
                </ol>
                <div className="mt-3 text-xs text-muted">Paddy lots: {b.lots.map((l) => `${l.lotId} (${num(l.kg)} kg)`).join(", ")}</div>
              </div>
            );
          })}
        </div>
      </Card>

      <Card title="Completed batches" pad={false}>
        <Table
          rows={list}
          rowKey={(b) => b.id}
          onRowClick={(b) => setDetail(b.id)}
          cols={[
            { key: "id", header: "Batch", cell: (b) => <span className="font-medium">{b.id}</span> },
            { key: "d", header: "Date", cell: (b) => fmtDay(b.date) },
            { key: "v", header: "Variety", cell: (b) => vname(b.varietyId) },
            { key: "p", header: "Process", cell: (b) => <Badge tone={b.process === "parboiled" ? "gold" : "info"}>{b.process}</Badge> },
            { key: "s", header: "Shift", cell: (b) => b.shift },
            { key: "pk", header: "Paddy kg", align: "right", cell: (b) => num(b.paddyKg) },
            { key: "r", header: "Rice", align: "right", cell: (b) => pct((b.out!.rice / b.paddyKg) * 100) },
            { key: "br", header: "Broken", align: "right", cell: (b) => pct((b.out!.broken / b.paddyKg) * 100) },
            { key: "bn", header: "Bran", align: "right", cell: (b) => pct((b.out!.bran / b.paddyKg) * 100) },
            { key: "h", header: "Husk", align: "right", cell: (b) => pct((b.out!.husk / b.paddyKg) * 100) },
            { key: "l", header: "Loss", align: "right", cell: (b) => pct((b.out!.loss / b.paddyKg) * 100) },
            { key: "pr", header: "Profit", align: "right", cell: (b) => { const e = batchEconomics(db, b.id)!; return <span className={e.profit >= 0 ? "text-ok" : "text-danger"}>{tk(e.profit)}</span>; } },
            { key: "f", header: "", cell: (b) => (b.flagged ? <Badge tone="danger">Low yield</Badge> : null) },
            { key: "a", header: "Sign-off", cell: (b) => (b.approvedBy ? <Check size={15} className="text-ok" aria-label="Signed off" /> : <Badge tone="warn">Pending</Badge>) },
          ]}
        />
      </Card>

      {newOpen && <NewBatchModal open onClose={() => setNewOpen(false)} onDone={(id) => { setNewOpen(false); setToast(`${id} planned. Paddy issued from godown, oldest lots first (FIFO).`); }} />}
      {completeFor && <CompleteModal id={completeFor} onClose={() => setCompleteFor(null)} onDone={(flag) => { setCompleteFor(null); setDetail(completeFor); setToast(flag ? "Batch completed but FLAGGED for low yield. Owner alerted." : "Batch completed. Stock and costs updated."); }} />}
      {detail && <BatchDetail id={detail} onClose={() => setDetail(null)} />}
      <Toast msg={toast} onDone={() => setToast(null)} />
    </div>
  );
}

function NewBatchModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (id: string) => void }) {
  const db = useDb();
  const avail = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of db.lots) if (l.kgLeft > 0) m.set(l.varietyId, (m.get(l.varietyId) ?? 0) + l.kgLeft);
    return m;
  }, [db.lots]);
  const [vid, setVid] = useState("miniket");
  const [process, setProcess] = useState<Process>("parboiled");
  const [paddyKg, setKg] = useState(48000);
  const [shift, setShift] = useState<"A" | "B">("B");
  const [err, setErr] = useState("");
  const have = avail.get(vid) ?? 0;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New production batch"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button
            onClick={() => {
              const id = db.createBatch({ varietyId: vid, process, paddyKg, shift });
              if (!id) setErr("Not enough paddy of this variety in godowns.");
              else onDone(id);
            }}
          >
            Create & issue paddy
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Variety" className="col-span-2" hint={`Available in godowns: ${kg(have)} (${maund(have)})`}>
          <Select value={vid} onChange={(e) => setVid(e.target.value)} options={db.varieties.map((v) => ({ value: v.id, label: `${v.name} · ${tons(avail.get(v.id) ?? 0)} available` }))} />
        </Field>
        <Field label="Process">
          <Select value={process} onChange={(e) => setProcess(e.target.value as Process)} options={[{ value: "parboiled", label: "Parboiled (siddho)" }, { value: "atap", label: "Raw (atap)" }]} />
        </Field>
        <Field label="Shift">
          <Select value={shift} onChange={(e) => setShift(e.target.value as "A" | "B")} options={[{ value: "A", label: "A (6 am – 2 pm)" }, { value: "B", label: "B (2 pm – 10 pm)" }]} />
        </Field>
        <Field label="Paddy to mill (kg)" className="col-span-2" hint={`${(paddyKg / KG_PER_MAUND).toFixed(0)} maund`}>
          <Input type="number" value={paddyKg} onChange={(e) => setKg(Number(e.target.value))} />
        </Field>
      </div>
      {err && <div className="mt-3 rounded-lg bg-danger-soft p-2 text-sm text-danger">{err}</div>}
    </Modal>
  );
}

function CompleteModal({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: (flagged: boolean) => void }) {
  const db = useDb();
  const b = db.batches.find((x) => x.id === id)!;
  const v = db.varieties.find((x) => x.id === b.varietyId)!;
  const std = v.yieldRice - (b.process === "atap" ? 0.01 : 0);
  const [rice, setRice] = useState(Math.round(b.paddyKg * std));
  const [broken, setBroken] = useState(Math.round(b.paddyKg * STD_SHARES.broken));
  const [bran, setBran] = useState(Math.round(b.paddyKg * STD_SHARES.bran));
  const [husk, setHusk] = useState(Math.round(b.paddyKg * STD_SHARES.husk));
  const [kwh, setKwh] = useState(Math.round(b.paddyKg * PROC.kwhPerKg));
  const loss = b.paddyKg - rice - broken - bran - husk;
  const y = (rice / b.paddyKg) * 100;
  const low = y < std * 100 - 2;
  return (
    <Modal
      open
      onClose={onClose}
      title={`Record output · ${id}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={() => { db.completeBatch(id, { rice, broken, bran, husk }, kwh); onDone(low); }}>Complete batch</Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-muted">
        {v.name} · {b.process} · paddy {kg(b.paddyKg)}. Standard head rice for this variety: <b>{pct(std * 100)}</b>.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Head rice (kg)" hint={pct(y)}>
          <Input type="number" value={rice} onChange={(e) => setRice(Number(e.target.value))} />
        </Field>
        <Field label="Broken / khud (kg)" hint={pct((broken / b.paddyKg) * 100)}>
          <Input type="number" value={broken} onChange={(e) => setBroken(Number(e.target.value))} />
        </Field>
        <Field label="Bran / kura (kg)" hint={pct((bran / b.paddyKg) * 100)}>
          <Input type="number" value={bran} onChange={(e) => setBran(Number(e.target.value))} />
        </Field>
        <Field label="Husk / tush (kg)" hint={pct((husk / b.paddyKg) * 100)}>
          <Input type="number" value={husk} onChange={(e) => setHusk(Number(e.target.value))} />
        </Field>
        <Field label="Electricity (kWh, from meter)">
          <Input type="number" value={kwh} onChange={(e) => setKwh(Number(e.target.value))} />
        </Field>
        <div className="rounded-lg bg-card-2 p-2 text-sm">
          <div className="text-xs text-muted">Process loss</div>
          <div className={cn("num font-semibold", loss / b.paddyKg > 0.035 ? "text-danger" : "text-ink")}>{kg(loss)} · {pct((loss / b.paddyKg) * 100)}</div>
        </div>
      </div>
      {low && <div className="mt-3 rounded-lg bg-danger-soft p-2.5 text-sm text-danger">Yield is {(std * 100 - y).toFixed(1)} points below standard. This batch will be flagged in Leakage Control and the owner alerted.</div>}
    </Modal>
  );
}

function BatchDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const db = useDb();
  const role = useUi((s) => s.role);
  const b = db.batches.find((x) => x.id === id) as Batch;
  const e = batchEconomics(db, id);
  const v = db.varieties.find((x) => x.id === b.varietyId)!;
  return (
    <Modal open onClose={onClose} title={`Batch ${id} · ${v.name} ${b.process}`} wide>
      {b.flagged && <div className="mb-3 rounded-lg bg-danger-soft p-2.5 text-sm text-danger">{b.flagged}. Check shift {b.shift} ({b.supervisor}) and the paddy lots below.</div>}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line px-3 py-2 text-sm">
        <span>
          {b.approvedBy ? <>Signed off by <b>{b.approvedBy.role}</b> on {b.approvedBy.at}</> : b.status === "completed" ? "Awaiting manager sign-off" : "Not completed yet"}
          {b.parboil && <> · <Link href="/parboiling/" className="text-brand hover:underline">Parboiling record ({b.parboil.deviations.length} deviations)</Link></>}
        </span>
        {b.status === "completed" && !b.approvedBy && (role === "owner" || role === "manager") && <Button size="sm" onClick={() => db.approveBatch(b.id)}>Sign off batch</Button>}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Output">
          {b.out && (
            <KV
              items={[
                ["Paddy in", kg(b.paddyKg)],
                ["Head rice", `${kg(b.out.rice)} · ${pct((b.out.rice / b.paddyKg) * 100)}`],
                ["Broken", `${kg(b.out.broken)} · ${pct((b.out.broken / b.paddyKg) * 100)}`],
                ["Bran", `${kg(b.out.bran)} · ${pct((b.out.bran / b.paddyKg) * 100)}`],
                ["Husk (incl. boiler fuel)", `${kg(b.out.husk)} · ${pct((b.out.husk / b.paddyKg) * 100)}`],
                ["Process loss", `${kg(b.out.loss)} · ${pct((b.out.loss / b.paddyKg) * 100)}`],
                ["Electricity", `${num(b.kwh ?? 0)} kWh`],
              ]}
            />
          )}
        </Card>
        <Card title="Batch profit">
          {e && (
            <KV
              items={[
                ["Rice sales value", tk(e.revRice)],
                ["By-product value", tk(e.revBy)],
                ["Paddy cost", `− ${tk(e.paddyCost)}`],
                ["Power + diesel", `− ${tk(e.power + e.diesel)}`],
                ["Labour + bags", `− ${tk(e.labour + e.bags)}`],
                [<b key="p">Batch profit</b>, <b key="pv" className={e.profit >= 0 ? "text-ok" : "text-danger"}>{tk(e.profit)}</b>],
                ["Net cost per kg rice", `৳${e.costPerKgRice.toFixed(2)}`],
              ]}
            />
          )}
        </Card>
      </div>
      <Card title="Traceability: batch → paddy lots → supplier" className="mt-4" pad={false}>
        <Table
          rows={b.lots}
          rowKey={(l) => l.lotId}
          cols={[
            { key: "l", header: "Lot", cell: (l) => l.lotId },
            { key: "k", header: "Used", align: "right", cell: (l) => kg(l.kg) },
            {
              key: "s",
              header: "Supplier / receipt",
              cell: (l) => {
                const lot = db.lots.find((x) => x.id === l.lotId);
                const r = db.receipts.find((x) => x.id === lot?.receiptId);
                const s = db.suppliers.find((x) => x.id === r?.supplierId);
                return r ? `${s?.name} · ${r.id} · ${fmtDate(r.date)} · moisture ${r.moisture}%` : "Opening stock";
              },
            },
          ]}
        />
      </Card>
    </Modal>
  );
}
