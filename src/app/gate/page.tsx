"use client";

import { AlertTriangle, FlaskConical, Scale, Truck } from "lucide-react";
import { useMemo, useState } from "react";
import { DocHeader, PrintSheet } from "@/components/shell";
import { Badge, Button, Card, Field, Input, KV, Modal, PageHeader, Select, Stat, Table, Toast, PageBanner } from "@/components/ui";
import { DEMO_TODAY, KG_PER_MAUND } from "@/lib/config";
import { STD_DUST, STD_MOISTURE, paddyAmount, paddyDeduction, priceFactor } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { IMG, photoCredit } from "@/lib/images";
import { useDb, useUi } from "@/lib/store";
import type { PaddyReceipt, PayMethod } from "@/lib/types";
import { kg, maund, num, tk, tons } from "@/lib/util";

const STATUS: Record<PaddyReceipt["status"], { label: string; tone: "warn" | "info" | "gold" | "ok" }> = {
  weighed: { label: "Awaiting QC", tone: "warn" },
  qc_done: { label: "Awaiting price", tone: "info" },
  accepted: { label: "Awaiting payment", tone: "gold" },
  paid: { label: "Paid", tone: "ok" },
};

export default function GatePage() {
  const db = useDb();
  const t = useT();
  const role = useUi((s) => s.role);
  const [newOpen, setNewOpen] = useState(false);
  const [qcFor, setQcFor] = useState<string | null>(null);
  const [acceptFor, setAcceptFor] = useState<string | null>(null);
  const [payFor, setPayFor] = useState<string | null>(null);
  const [slipFor, setSlipFor] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const recent = useMemo(
    () => db.receipts.filter((r) => r.date >= DEMO_TODAY.slice(0, 8) + "01" || r.status !== "paid").slice().reverse(),
    [db.receipts],
  );
  const today = db.receipts.filter((r) => r.date === DEMO_TODAY);
  const queue = db.receipts.filter((r) => r.status !== "paid").reverse(); // newest truck first
  const sup = (id: string) => db.suppliers.find((s) => s.id === id);
  const vname = (id: string) => db.varieties.find((v) => v.id === id)?.name ?? id;

  return (
    <div>
      <PageHeader
        title={t("Gate & Weighbridge")}
        subtitle="Gate entry → weighment → moisture test → price & godown → supplier payment. Every step is time-stamped and logged."
        actions={
          <Button onClick={() => setNewOpen(true)}>
            {t("New gate entry")}
          </Button>
        }
      />
      <PageBanner
        src={IMG.truck}
        alt="Sacks being unloaded from a truck at a trading warehouse"
        credit={photoCredit(IMG.truck)}
        eyebrow="Main gate · weighbridge"
        title={`${today.length} trucks weighed today · ${tons(today.reduce((a, r) => a + r.netKg, 0))} of paddy`}
      >
        Gross, tare and net weights are captured at the scale, and every tare is checked against the truck&apos;s registered weight to stop weight fraud.
      </PageBanner>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Trucks today" value={today.length} icon={<Truck size={16} />} />
        <Stat label="Net weight today" value={tons(today.reduce((a, r) => a + r.netKg, 0))} sub={maund(today.reduce((a, r) => a + r.netKg, 0))} icon={<Scale size={16} />} />
        <Stat label="Moisture deduction today" value={kg(today.reduce((a, r) => a + r.deductionKg, 0))} sub="Standard table, same for every supplier" tone="gold" icon={<FlaskConical size={16} />} />
        <Stat label="In queue" value={queue.length} sub="Awaiting QC, price or payment" tone="warn" icon={<AlertTriangle size={16} />} />
      </div>

      {queue.length > 0 && (
        <Card title="Live queue" className="mb-5" pad={false}>
          <div className="grid gap-3 p-4 md:grid-cols-2 xl:grid-cols-3">
            {queue.map((r) => {
              const s = sup(r.supplierId);
              return (
                <div key={r.id} className="rounded-lg border border-line bg-card-2 p-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="font-semibold text-ink">{r.id}</div>
                      <div className="text-xs text-muted">
                        {r.date === DEMO_TODAY ? `Today ${r.time}` : r.date} · {r.truckNo}
                      </div>
                    </div>
                    <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>
                  </div>
                  <div className="mt-2 text-sm text-ink">{s?.name}</div>
                  <div className="text-xs text-muted">
                    {vname(r.varietyId)} · net {kg(r.netKg)} ({maund(r.netKg, 1)})
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {r.status === "weighed" && (role === "qc" || role === "owner" || role === "manager" || role === "gate") && (
                      <Button size="sm" onClick={() => setQcFor(r.id)}>
                        Record moisture
                      </Button>
                    )}
                    {r.status === "qc_done" && (
                      <Button size="sm" onClick={() => setAcceptFor(r.id)}>
                        Price & accept
                      </Button>
                    )}
                    {r.status === "accepted" && (role === "owner" || role === "accountant" || role === "manager") && (
                      <Button size="sm" variant="gold" onClick={() => setPayFor(r.id)}>
                        Pay supplier
                      </Button>
                    )}
                    {r.status !== "weighed" && (
                      <Button size="sm" variant="secondary" onClick={() => setSlipFor(r.id)}>
                        Slip
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      <Card title="Weighbridge register (this month)" pad={false}>
        <Table
          rows={recent}
          rowKey={(r) => r.id}
          maxRows={60}
          onRowClick={(r) => r.status !== "weighed" && setSlipFor(r.id)}
          cols={[
            { key: "id", header: "Slip", cell: (r) => <span className="font-medium">{r.id}</span> },
            { key: "d", header: "Date", cell: (r) => `${r.date.slice(5)} ${r.time}` },
            { key: "s", header: "Supplier", cell: (r) => <span className="block max-w-[220px] truncate">{sup(r.supplierId)?.name}</span> },
            { key: "v", header: "Variety", cell: (r) => vname(r.varietyId) },
            { key: "tr", header: "Truck", cell: (r) => <span className="text-xs">{r.truckNo}</span> },
            { key: "n", header: "Net kg", align: "right", cell: (r) => num(r.netKg) },
            { key: "m", header: "Moist.", align: "right", cell: (r) => (r.moisture ? <span className={r.moisture > 15 ? "text-warn" : ""}>{r.moisture}%</span> : "–") },
            { key: "dd", header: "Deduct kg", align: "right", cell: (r) => num(r.deductionKg) },
            { key: "a", header: "Accepted", align: "right", cell: (r) => maund(r.acceptedKg, 1) },
            { key: "rt", header: "৳/md", align: "right", cell: (r) => (r.ratePerMaund ? num(r.ratePerMaund) : "–") },
            { key: "amt", header: "Amount", align: "right", cell: (r) => (r.amount ? tk(r.amount) : "–") },
            { key: "st", header: "Status", cell: (r) => <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge> },
          ]}
        />
      </Card>

      {newOpen && <NewEntryModal open onClose={() => setNewOpen(false)} onDone={(id) => { setNewOpen(false); setToast(`${id} weighed. Sent to QC for moisture test.`); }} />}
      {qcFor && <QcModal id={qcFor} onClose={() => setQcFor(null)} onDone={() => { setQcFor(null); setToast("Moisture recorded. Deduction applied automatically."); }} />}
      {acceptFor && <AcceptModal id={acceptFor} onClose={() => setAcceptFor(null)} onDone={() => { setSlipFor(acceptFor); setAcceptFor(null); setToast("Paddy accepted into godown. SMS sent to supplier."); }} />}
      {payFor && <PayModal id={payFor} onClose={() => setPayFor(null)} onDone={() => { setPayFor(null); setToast("Supplier paid. Payment voucher posted to accounts."); }} />}
      {slipFor && <SlipModal id={slipFor} onClose={() => setSlipFor(null)} />}
      <Toast msg={toast} onDone={() => setToast(null)} />
    </div>
  );
}

function useScale() {
  const [val, setVal] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const capture = (target: number) => {
    setBusy(true);
    let i = 0;
    const id = setInterval(() => {
      i++;
      setVal(Math.round(target + (Math.random() - 0.5) * 400 * (1 - i / 12)));
      if (i >= 12) {
        clearInterval(id);
        setVal(Math.round(target / 10) * 10);
        setBusy(false);
      }
    }, 90);
  };
  return { val, setVal, busy, capture };
}

function NewEntryModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (id: string) => void }) {
  const db = useDb();
  // Default to the bepari with the most dadon outstanding, so the advance adjustment shows in the demo
  const [supplierId, setSupplier] = useState(() => [...db.suppliers].sort((a, b) => b.advance - a.advance)[0]?.id ?? "S001");
  const [varietyId, setVariety] = useState("miniket");
  const [truckNo, setTruck] = useState(db.truckTares[5].truckNo);
  const [driver, setDriver] = useState("Md. Alam");
  const [brokerId, setBroker] = useState("");
  const gross = useScale();
  const tare = useScale();
  const reg = db.truckTares.find((x) => x.truckNo === truckNo)?.tareKg;
  const net = gross.val && tare.val ? gross.val - tare.val : 0;
  const tareGap = reg && tare.val ? reg - tare.val : 0;
  const s = db.suppliers.find((x) => x.id === supplierId);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New gate entry & weighment"
      wide
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button
            disabled={!net || net <= 0}
            onClick={() => onDone(db.gateEntry({ supplierId, varietyId, truckNo, driver, grossKg: gross.val!, tareKg: tare.val!, brokerId: brokerId || undefined }))}
          >
            Save weighment
          </Button>
        </>
      }
    >
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-3">
          <Field label="Supplier" hint={s ? `${s.type} · ${s.district} · dadon outstanding ${tk(s.advance)}` : undefined}>
            <Select value={supplierId} onChange={(e) => setSupplier(e.target.value)} options={db.suppliers.map((x) => ({ value: x.id, label: `${x.name} (${x.district})` }))} />
          </Field>
          <Field label="Paddy variety">
            <Select value={varietyId} onChange={(e) => setVariety(e.target.value)} options={db.varieties.map((v) => ({ value: v.id, label: `${v.name} · ${v.nameBn}` }))} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Truck no.">
              <Select value={truckNo} onChange={(e) => setTruck(e.target.value)} options={db.truckTares.slice(0, 25).map((x) => ({ value: x.truckNo, label: x.truckNo }))} />
            </Field>
            <Field label="Driver">
              <Input value={driver} onChange={(e) => setDriver(e.target.value)} />
            </Field>
          </div>
          <Field label="Broker (dalal), optional">
            <Select value={brokerId} onChange={(e) => setBroker(e.target.value)} options={[{ value: "", label: "None" }, ...db.brokers.map((b) => ({ value: b.id, label: `${b.name} · ৳${b.ratePerMaund}/md` }))]} />
          </Field>
        </div>
        <div className="space-y-3">
          <WeightBox label="Gross weight (loaded)" val={gross.val} busy={gross.busy} onCapture={() => gross.capture((reg ?? 6500) + 9000 + Math.random() * 6000)} onChange={gross.setVal} />
          <WeightBox label="Tare weight (empty)" val={tare.val} busy={tare.busy} onCapture={() => tare.capture((reg ?? 6500) + (Math.random() - 0.5) * 60)} onChange={tare.setVal} hint={reg ? `Registered tare for this truck: ${num(reg)} kg` : undefined} />
          {tareGap > 200 && (
            <div className="flex items-start gap-2 rounded-lg bg-danger-soft p-2.5 text-sm text-danger">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" /> Tare is {num(tareGap)} kg below this truck&apos;s registered tare. Possible weight fraud. Will be flagged in Leakage Control.
            </div>
          )}
          <div className="rounded-lg bg-brand-soft p-3">
            <div className="text-xs text-muted">Net paddy</div>
            <div className="num text-2xl font-bold text-brand">{net > 0 ? `${num(net)} kg` : "–"}</div>
            {net > 0 && <div className="text-sm text-ink">{(net / KG_PER_MAUND).toFixed(2)} maund</div>}
          </div>
        </div>
      </div>
    </Modal>
  );
}

function WeightBox({ label, val, busy, onCapture, onChange, hint }: { label: string; val: number | null; busy: boolean; onCapture: () => void; onChange: (v: number) => void; hint?: string }) {
  return (
    <div className="rounded-lg border border-line p-3">
      <div className="mb-1.5 text-xs font-medium text-muted">{label}</div>
      <div className="flex items-center gap-2">
        <div className="num flex-1 rounded-md bg-[#0b1a10] px-3 py-2 font-mono text-2xl tracking-wider text-[#4ade80]">{val != null ? String(val).padStart(6, "0") : "------"} <span className="text-sm">kg</span></div>
        <Button variant="gold" onClick={onCapture} disabled={busy}>
          {busy ? "Reading…" : "Capture weight"}
        </Button>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <span className="shrink-0 whitespace-nowrap text-xs text-muted">or type</span>
        <Input type="number" value={val ?? ""} onChange={(e) => onChange(Number(e.target.value))} className="!py-1" />
      </div>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </div>
  );
}

function QcModal({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: () => void }) {
  const db = useDb();
  const r = db.receipts.find((x) => x.id === id)!;
  const [moisture, setM] = useState(16);
  const [dust, setD] = useState(1.5);
  const ded = paddyDeduction(r.netKg, moisture, dust);
  return (
    <Modal
      open
      onClose={onClose}
      title={`Moisture & quality test · ${id}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={() => { db.recordQc(id, moisture, dust); onDone(); }}>Save test</Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Moisture % (meter reading)">
          <Input type="number" step="0.1" value={moisture} onChange={(e) => setM(Number(e.target.value))} />
        </Field>
        <Field label="Dust / foreign matter %">
          <Input type="number" step="0.1" value={dust} onChange={(e) => setD(Number(e.target.value))} />
        </Field>
      </div>
      <div className="mt-4 rounded-lg border border-line bg-card-2 p-3">
        <div className="mb-2 text-xs font-semibold uppercase text-muted">Automatic deduction (standard table)</div>
        <KV
          items={[
            ["Net weight", kg(r.netKg)],
            [`Moisture above ${STD_MOISTURE}%`, `${kg(ded.moistKg)}`],
            [`Dust above ${STD_DUST}%`, `${kg(ded.dustKg)}`],
            ["Total deduction", <span key="t" className="text-danger">{kg(ded.total)}</span>],
            ["Accepted weight", <span key="a" className="text-brand">{kg(r.netKg - ded.total)} · {maund(r.netKg - ded.total, 2)}</span>],
          ]}
        />
        <p className="mt-2 text-xs text-muted">Formula: net × (moisture − 14) ÷ (100 − 14). Printed on the slip and sent to the supplier by SMS, so there is nothing to argue about.</p>
      </div>
    </Modal>
  );
}

function AcceptModal({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: () => void }) {
  const db = useDb();
  const r = db.receipts.find((x) => x.id === id)!;
  const v = db.varieties.find((x) => x.id === r.varietyId)!;
  const s = db.suppliers.find((x) => x.id === r.supplierId)!;
  const [rate, setRate] = useState(Math.round((v.paddyRate * priceFactor(DEMO_TODAY)) / 5) * 5);
  const [godownId, setG] = useState("G1");
  const [deduct, setDeduct] = useState(s.advance > 0);
  const amount = paddyAmount(r.acceptedKg, rate);
  const adv = deduct ? Math.min(s.advance, Math.round((amount * 0.25) / 1000) * 1000) : 0;
  return (
    <Modal
      open
      onClose={onClose}
      title={`Price & accept · ${id}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={() => { db.acceptReceipt(id, rate, godownId, deduct); onDone(); }}>Accept into godown</Button>
        </>
      }
    >
      <div className="mb-3 text-sm text-muted">
        {s.name} · {v.name} · accepted {kg(r.acceptedKg)} after {kg(r.deductionKg)} deduction (moisture {r.moisture}%)
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Rate per maund (৳)" hint={`Today's market ≈ ৳${Math.round(v.paddyRate * priceFactor(DEMO_TODAY))}`}>
          <Input type="number" value={rate} onChange={(e) => setRate(Number(e.target.value))} />
        </Field>
        <Field label="Store in godown">
          <Select value={godownId} onChange={(e) => setG(e.target.value)} options={db.godowns.filter((g) => g.kind === "paddy").map((g) => ({ value: g.id, label: g.name }))} />
        </Field>
      </div>
      <label className="mt-3 flex items-center gap-2 rounded-lg border border-line p-2.5 text-sm">
        <input type="checkbox" checked={deduct} onChange={(e) => setDeduct(e.target.checked)} disabled={s.advance <= 0} />
        Adjust dadon (advance) · outstanding <b>{tk(s.advance)}</b>
      </label>
      <div className="mt-3 rounded-lg bg-brand-soft p-3">
        <KV
          items={[
            ["Bill amount", tk(amount)],
            ["Less dadon adjusted", adv ? `− ${tk(adv)}` : "–"],
            ["Net payable to supplier", <span key="n" className="text-lg text-brand">{tk(amount - adv)}</span>],
          ]}
        />
      </div>
    </Modal>
  );
}

function PayModal({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: () => void }) {
  const db = useDb();
  const r = db.receipts.find((x) => x.id === id)!;
  const s = db.suppliers.find((x) => x.id === r.supplierId)!;
  const [method, setMethod] = useState<PayMethod>(s.type === "farmer" ? "bkash" : "bank");
  return (
    <Modal
      open
      onClose={onClose}
      title={`Pay supplier · ${s.name}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant="gold" onClick={() => { db.payReceipt(id, method); onDone(); }}>Pay {tk(r.amount - r.advanceDeducted)}</Button>
        </>
      }
    >
      <KV items={[["Bill", tk(r.amount)], ["Dadon adjusted", tk(r.advanceDeducted)], ["Net payable", tk(r.amount - r.advanceDeducted)]]} />
      <Field label="Payment method" className="mt-4">
        <Select value={method} onChange={(e) => setMethod(e.target.value as PayMethod)} options={[{ value: "bank", label: "Bank transfer (BEFTN/NPSB)" }, { value: "bkash", label: "bKash" }, { value: "nagad", label: "Nagad" }, { value: "cash", label: "Cash" }, { value: "cheque", label: "Cheque" }]} />
      </Field>
      <p className="mt-2 text-xs text-muted">A payment voucher is posted automatically: Dr Supplier, Cr {method === "cash" ? "Cash" : method === "bkash" ? "bKash" : method === "nagad" ? "Nagad" : "Bank"}.</p>
    </Modal>
  );
}

function SlipModal({ id, onClose }: { id: string; onClose: () => void }) {
  const db = useDb();
  const r = db.receipts.find((x) => x.id === id)!;
  const s = db.suppliers.find((x) => x.id === r.supplierId)!;
  const v = db.varieties.find((x) => x.id === r.varietyId)!;
  const b = db.brokers.find((x) => x.id === r.brokerId);
  return (
    <Modal open onClose={onClose} title="Weighbridge slip & purchase bill" wide>
      <PrintSheet>
        <DocHeader title="Weighbridge Slip / Purchase Bill" no={r.id} date={r.date} />
        <div className="mb-3 grid grid-cols-2 gap-x-6 gap-y-1">
          <div>Supplier: <b>{s.name}</b></div>
          <div>Truck: <b>{r.truckNo}</b> · Driver: {r.driver}</div>
          <div>Address: {s.district} · {s.phone}</div>
          <div>Time in: {r.time} · Shift {r.shift}</div>
          <div>Variety: <b>{v.name}</b></div>
          <div>Broker: {b ? `${b.name} (৳${b.ratePerMaund}/md)` : "None"}</div>
        </div>
        <table className="w-full border-collapse text-[13px]">
          <tbody>
            {[
              ["Gross weight", `${num(r.grossKg)} kg`],
              ["Tare weight", `${num(r.tareKg)} kg`],
              ["Net weight", `${num(r.netKg)} kg`],
              [`Moisture ${r.moisture}% (std ${STD_MOISTURE}%) / dust ${r.dust}% (std ${STD_DUST}%)`, `− ${num(r.deductionKg)} kg`],
              ["Accepted weight", `${num(r.acceptedKg)} kg = ${(r.acceptedKg / KG_PER_MAUND).toFixed(2)} maund`],
              ["Rate", r.ratePerMaund ? `৳${num(r.ratePerMaund)} per maund` : "Pending"],
              ["Bill amount", r.amount ? tk(r.amount) : "Pending"],
              ["Less dadon adjusted", tk(r.advanceDeducted)],
              ["Net payable", r.amount ? tk(r.amount - r.advanceDeducted) : "Pending"],
            ].map(([k, val]) => (
              <tr key={k} className="border-b border-gray-300">
                <td className="py-1.5">{k}</td>
                <td className="py-1.5 text-right font-semibold">{val}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-10 grid grid-cols-3 gap-6 text-center text-xs">
          <div className="border-t border-black pt-1">Weighbridge operator</div>
          <div className="border-t border-black pt-1">QC officer</div>
          <div className="border-t border-black pt-1">Supplier signature</div>
        </div>
      </PrintSheet>
    </Modal>
  );
}
