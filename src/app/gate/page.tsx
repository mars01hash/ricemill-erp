"use client";

import { AlertTriangle, BadgeCheck, Ban, Camera, FlaskConical, Plus, Scale, Truck } from "lucide-react";
import { useMemo, useState } from "react";
import { DocHeader, PrintSheet } from "@/components/shell";
import { ArrivalModal, PhotoPicker, STATUS_LABEL, STATUS_TONE, VehicleHistoryModal, VisitModal } from "@/components/gate-ui";
import { VerifyBadge } from "@/components/party";
import { Badge, Button, Card, Field, Input, KV, Modal, PageBanner, PageHeader, Select, Stat, Table, Tabs, Toast } from "@/components/ui";
import { DEMO_TODAY, KG_PER_MAUND } from "@/lib/config";
import { STD_DUST, STD_MOISTURE, paddyAmount, paddyDeduction, priceFactor } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { IMG, photoCredit } from "@/lib/images";
import { PURPOSE, activeWeight, fmtMin, hhmm, needsWeighing, netOf, passBlocker, turnaround, visitAlerts, weighOrder } from "@/lib/gate";
import { canApprovePurchase, marketRate, poReceivedMaund, purchaseType, qualityAdjustment } from "@/lib/procurement";
import { useDb, useUi } from "@/lib/store";
import type { GateVisit, PaddyReceipt, PayMethod, TruckTare } from "@/lib/types";
import { fmtDate, kg, maund, num, tk, tons } from "@/lib/util";

const STATUS: Record<PaddyReceipt["status"], { label: string; tone: "warn" | "info" | "gold" | "ok" }> = {
  weighed: { label: "Awaiting QC", tone: "warn" },
  qc_done: { label: "Awaiting price", tone: "info" },
  accepted: { label: "Awaiting payment", tone: "gold" },
  paid: { label: "Paid", tone: "ok" },
};
const statusOf = (r: PaddyReceipt) => (r.pendingAccept ? { label: "Awaiting approval", tone: "warn" as const } : STATUS[r.status]);
type TabId = "weighbridge" | "register" | "vehicles" | "history";

/** Max moisture before rejection, from the paddy variety master (falls back to 18%). */
function useRejectLimit() {
  const pv = useDb((s) => s.setup.paddyVarieties);
  return (varietyId: string) => pv.find((p) => p.riceVarietyId === varietyId && p.active)?.maxMoisture ?? 18;
}

export default function GatePage() {
  const db = useDb();
  const t = useT();
  const role = useUi((s) => s.role);
  const [tab, setTab] = useState<TabId>("weighbridge");
  const [visitFor, setVisitFor] = useState<string | null>(null);
  const [arrive, setArrive] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [qcFor, setQcFor] = useState<string | null>(null);
  const [acceptFor, setAcceptFor] = useState<string | null>(null);
  const [payFor, setPayFor] = useState<string | null>(null);
  const [slipFor, setSlipFor] = useState<string | null>(null);
  const [grnFor, setGrnFor] = useState<string | null>(null);
  const [cancelFor, setCancelFor] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const recent = useMemo(() => db.receipts.filter((r) => r.date >= DEMO_TODAY.slice(0, 8) + "01" || r.status !== "paid").slice().reverse(), [db.receipts]);
  const today = db.receipts.filter((r) => r.date === DEMO_TODAY);
  const queue = db.receipts.filter((r) => r.status !== "paid").reverse();
  const sup = (id: string) => db.suppliers.find((s) => s.id === id);
  const vname = (id: string) => db.varieties.find((v) => v.id === id)?.name ?? id;
  const canPrice = role === "owner" || role === "manager" || role === "accountant";

  return (
    <div>
      <PageHeader
        title={t("Gate & Weighbridge")}
        actions={
          <>
            <Button variant="secondary" onClick={() => setNewOpen(true)}>{t("Quick paddy entry")}</Button>
            <Button onClick={() => setArrive(true)}>{t("Vehicle arrival")}</Button>
          </>
        }
      />
      <PageBanner
        src={IMG.truck}
        alt="Loaded truck parked at a rice-mill godown gate"
        credit={photoCredit(IMG.truck)}
        eyebrow="Main gate · weighbridge"
        title={`${today.length} trucks weighed today · ${tons(today.reduce((a, r) => a + r.netKg, 0))} of paddy`}
      />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Trucks today" value={today.length} icon={<Truck size={16} />} />
        <Stat label="Net weight today" value={tons(today.reduce((a, r) => a + r.netKg, 0))} sub={maund(today.reduce((a, r) => a + r.netKg, 0))} icon={<Scale size={16} />} />
        <Stat label="Moisture deduction today" value={kg(today.reduce((a, r) => a + r.deductionKg, 0))} sub="Standard table, same for every supplier" icon={<FlaskConical size={16} />} />
        <Stat label="In queue" value={queue.length} sub={`${queue.filter((r) => r.pendingAccept).length} awaiting approval`} icon={<AlertTriangle size={16} />} />
      </div>
      <Tabs<TabId>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "weighbridge", label: `Weighbridge (${db.gateVisits.filter((v) => v.status === "inside" && needsWeighing(v)).length})` },
          { id: "register", label: "Paddy queue & register" },
          { id: "vehicles", label: `Vehicles (${db.truckTares.length})` },
          { id: "history", label: "Movement history" },
        ]}
      />
      {tab === "weighbridge" && <Weighbridge onOpen={setVisitFor} />}
      {tab === "history" && <History onOpen={setVisitFor} />}

      {tab === "register" && (
        <>
          {queue.length > 0 && (
            <Card title="Live queue" className="mb-5" pad={false}>
              <div className="grid gap-3 p-4 md:grid-cols-2 xl:grid-cols-3">
                {queue.map((r) => {
                  const s = sup(r.supplierId);
                  const st = statusOf(r);
                  return (
                    <div key={r.id} className="rounded-lg border border-line bg-card-2 p-3">
                      <div className="flex items-start justify-between">
                        <div>
                          <div className="font-semibold text-ink">{r.id}</div>
                          <div className="text-xs text-muted">{r.date === DEMO_TODAY ? `Today ${r.time}` : r.date} · {r.truckNo}</div>
                        </div>
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </div>
                      <div className="mt-2 text-sm text-ink">{s?.name}</div>
                      <div className="text-xs text-muted">
                        {vname(r.varietyId)} · net {kg(r.netKg)} ({maund(r.netKg, 1)}) · {purchaseType(r, s)}
                        {r.poId && ` · ${r.poId}`}
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {r.status === "weighed" && ["qc", "owner", "manager", "gate"].includes(role) && <Button size="sm" onClick={() => setQcFor(r.id)}>Quality test</Button>}
                        {r.status === "qc_done" && !r.pendingAccept && canPrice && <Button size="sm" onClick={() => setAcceptFor(r.id)}>Price & accept</Button>}
                        {r.status === "accepted" && canPrice && <Button size="sm" variant="gold" onClick={() => setPayFor(r.id)}>Pay supplier</Button>}
                        {r.status === "accepted" && <Button size="sm" variant="secondary" onClick={() => setGrnFor(r.id)}>GRN</Button>}
                        {r.status !== "weighed" && <Button size="sm" variant="secondary" onClick={() => setSlipFor(r.id)}>Slip</Button>}
                        {(r.status === "weighed" || r.status === "qc_done") && ["owner", "manager", "qc"].includes(role) && (
                          <Button size="sm" variant="ghost" onClick={() => setCancelFor(r.id)}>Cancel / reject</Button>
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
              onRowClick={(r) => r.status !== "weighed" && setSlipFor(r.id)}
              cols={[
                { key: "id", header: "Slip", cell: (r) => <div>{r.id}<div className="font-mono text-[11px] font-normal text-muted">{r.grnNo ?? ""}</div></div> },
                { key: "d", header: "Date", cell: (r) => `${r.date.slice(5)} ${r.time}` },
                { key: "s", header: "Supplier", cell: (r) => <span className="block max-w-[200px] truncate">{sup(r.supplierId)?.name}</span> },
                { key: "v", header: "Variety", cell: (r) => vname(r.varietyId) },
                { key: "tr", header: "Truck", cell: (r) => <span className="text-xs">{r.truckNo}</span> },
                { key: "n", header: "Net kg", align: "right", cell: (r) => num(r.netKg) },
                { key: "m", header: "Moist.", align: "right", cell: (r) => (r.moisture ? <span className={r.moisture > 15 ? "text-warn" : ""}>{r.moisture}%</span> : "–") },
                { key: "b", header: "Broken", align: "right", cell: (r) => (r.broken != null ? <span className={r.broken > 5 ? "text-warn" : ""}>{r.broken}%</span> : "–") },
                { key: "dd", header: "Deduct kg", align: "right", cell: (r) => num(r.deductionKg) },
                { key: "a", header: "Accepted", align: "right", cell: (r) => maund(r.acceptedKg, 1) },
                { key: "rt", header: "৳/md", align: "right", cell: (r) => (r.ratePerMaund ? num(r.ratePerMaund) : "–") },
                { key: "amt", header: "Amount", align: "right", cell: (r) => (r.amount ? tk(r.amount) : "–") },
                { key: "st", header: "Status", cell: (r) => <Badge tone={statusOf(r).tone}>{statusOf(r).label}</Badge> },
              ]}
            />
          </Card>
        </>
      )}
      {tab === "vehicles" && <Vehicles onToast={setToast} onOpenVisit={setVisitFor} />}
      {arrive && <ArrivalModal onClose={() => setArrive(false)} onDone={(m, id) => { setArrive(false); setToast(m); setVisitFor(id); }} />}
      {visitFor && <VisitModal id={visitFor} onClose={() => setVisitFor(null)} onToast={setToast} />}

      {newOpen && <NewEntryModal onClose={() => setNewOpen(false)} onDone={(id) => { setNewOpen(false); setToast(`${id} weighed. Sent to QC for sampling.`); }} />}
      {qcFor && <QcModal id={qcFor} onClose={() => setQcFor(null)} onDone={(m) => { setQcFor(null); setToast(m); }} />}
      {acceptFor && (
        <AcceptModal
          id={acceptFor}
          onClose={() => setAcceptFor(null)}
          onDone={(approved) => {
            if (approved) setGrnFor(acceptFor);
            setAcceptFor(null);
            setToast(approved ? "Paddy accepted into godown. GRN issued and SMS sent to supplier." : "Above your approval limit: sent to Approvals.");
          }}
        />
      )}
      {payFor && <PayModal id={payFor} onClose={() => setPayFor(null)} onDone={() => { setPayFor(null); setToast("Supplier paid. Payment voucher posted to accounts."); }} />}
      {slipFor && <SlipModal id={slipFor} onClose={() => setSlipFor(null)} onGrn={() => { setGrnFor(slipFor); setSlipFor(null); }} />}
      {grnFor && <GrnModal id={grnFor} onClose={() => setGrnFor(null)} />}
      {cancelFor && <CancelModal id={cancelFor} onClose={() => setCancelFor(null)} onDone={(m) => { setCancelFor(null); setToast(m); }} />}
      <Toast msg={toast} onDone={() => setToast(null)} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Vehicles                                                            */
/* ------------------------------------------------------------------ */
function Vehicles({ onToast, onOpenVisit }: { onToast: (m: string) => void; onOpenVisit: (id: string) => void }) {
  const db = useDb();
  const role = useUi((s) => s.role);
  const [draft, setDraft] = useState<TruckTare | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [hist, setHist] = useState<string | null>(null);
  const trips = useMemo(() => {
    const m = new Map<string, { n: number; last: string }>();
    for (const v of db.gateVisits) if (v.inAt) m.set(v.vehicleNo, { n: (m.get(v.vehicleNo)?.n ?? 0) + 1, last: v.inAt.slice(0, 10) });
    return m;
  }, [db.gateVisits]);
  const save = () => {
    if (!draft) return;
    const no = draft.truckNo.trim();
    if (!/^[A-Za-z ]+-[A-Za-z]{1,3} \d{2}-\d{4}$/.test(no)) return onToast("Registration format: Dhaka Metro-Ta 11-1234");
    if (draft.tareKg < 1000 || draft.tareKg > 20000) return onToast("Tare weight must be between 1,000 and 20,000 kg.");
    if (isNew) {
      if (db.truckTares.some((x) => x.truckNo === no)) return onToast("This vehicle is already registered.");
      useDb.setState({ truckTares: [{ ...draft, truckNo: no, registeredOn: DEMO_TODAY }, ...db.truckTares] });
    } else useDb.setState({ truckTares: db.truckTares.map((x) => (x.truckNo === no ? draft : x)) });
    db.log(`Vehicle ${isNew ? "registered" : "updated"}: ${no}, tare ${draft.tareKg} kg`, "VEHICLE");
    onToast(isNew ? `${no} registered.` : `${no} updated.`);
    setDraft(null);
  };
  const editable = role === "owner" || role === "manager" || role === "gate";
  return (
    <>
      <Card
        pad={false}
        title="Vehicle register"
        subtitle="Registered tare is checked at every weighment to catch tare fraud"
        actions={editable && <Button size="sm" onClick={() => { setIsNew(true); setDraft({ truckNo: "", tareKg: 6500, owner: "", capacityKg: 15000, kind: "truck" }); }}><Plus size={14} /> Register vehicle</Button>}
      >
        <Table
          rows={db.truckTares}
          rowKey={(v) => v.truckNo}
          pageSize={25}
          onRowClick={(v) => setHist(v.truckNo)}
          cols={[
            { key: "no", header: "Registration no.", cell: (v) => <div className="flex items-center gap-2">{v.photo && <Camera size={13} className="text-muted" aria-label="Photo on file" />}{v.truckNo}</div> },
            { key: "k", header: "Type", cell: (v) => <span className="capitalize">{v.kind ?? "truck"}</span> },
            { key: "o", header: "Owner / transport", cell: (v) => v.owner ?? "-" },
            { key: "t", header: "Registered tare", align: "right", cell: (v) => `${num(v.tareKg)} kg` },
            { key: "c", header: "Capacity", align: "right", cell: (v) => (v.capacityKg ? `${num(v.capacityKg / 1000)} t` : "-") },
            { key: "tr", header: "Trips (60d)", align: "right", cell: (v) => trips.get(v.truckNo)?.n ?? 0 },
            { key: "l", header: "Last trip", cell: (v) => (trips.get(v.truckNo) ? fmtDate(trips.get(v.truckNo)!.last) : "-") },
            { key: "dr", header: "Usual driver", cell: (v) => <div className="text-xs">{v.driver ?? "-"}<div className="text-muted">{v.driverPhone ?? ""}</div></div> },
            { key: "s", header: "Status", cell: (v) => (v.blocked ? <Badge tone="danger">Blocked</Badge> : <Badge tone="ok">Allowed</Badge>) },
            { key: "e", header: "", cell: (v) => editable && <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); setIsNew(false); setDraft({ ...v }); }}>Edit</Button> },
          ]}
        />
      </Card>
      {hist && <VehicleHistoryModal plate={hist} onClose={() => setHist(null)} onOpenVisit={(id) => { setHist(null); onOpenVisit(id); }} />}
      {draft && (
        <Modal
          open
          onClose={() => setDraft(null)}
          title={isNew ? "Register vehicle" : draft.truckNo}
          footer={
            <>
              <Button variant="secondary" onClick={() => setDraft(null)}>Cancel</Button>
              <Button onClick={save}>Save</Button>
            </>
          }
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Registration no." className="sm:col-span-2" hint="e.g. Naogaon-Ta 14-2231">
              <Input value={draft.truckNo} disabled={!isNew} onChange={(e) => setDraft({ ...draft, truckNo: e.target.value })} />
            </Field>
            <Field label="Type"><Select value={draft.kind ?? "truck"} onChange={(e) => setDraft({ ...draft, kind: e.target.value as TruckTare["kind"] })} options={["truck", "mini-truck", "trawler", "nosimon"].map((x) => ({ value: x, label: x }))} /></Field>
            <Field label="Owner / transport"><Input value={draft.owner ?? ""} onChange={(e) => setDraft({ ...draft, owner: e.target.value })} /></Field>
            <Field label="Empty (tare) weight, kg" hint="Weigh empty on our bridge when registering"><Input type="number" value={draft.tareKg} onChange={(e) => setDraft({ ...draft, tareKg: Number(e.target.value) })} /></Field>
            <Field label="Load capacity, kg"><Input type="number" value={draft.capacityKg ?? 0} onChange={(e) => setDraft({ ...draft, capacityKg: Number(e.target.value) })} /></Field>
            <Field label="Usual driver"><Input value={draft.driver ?? ""} onChange={(e) => setDraft({ ...draft, driver: e.target.value })} /></Field>
            <Field label="Driver mobile"><Input value={draft.driverPhone ?? ""} onChange={(e) => setDraft({ ...draft, driverPhone: e.target.value })} /></Field>
            <Field label="Driving licence no." className="sm:col-span-2"><Input value={draft.licence ?? ""} onChange={(e) => setDraft({ ...draft, licence: e.target.value })} /></Field>
            <Field label="Vehicle photo" className="sm:col-span-2"><PhotoPicker value={draft.photo} onChange={(photo) => setDraft({ ...draft, photo })} plate={draft.truckNo} /></Field>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input type="checkbox" checked={!!draft.blocked} onChange={(e) => setDraft({ ...draft, blocked: e.target.checked })} /> Block this vehicle from entering
            </label>
          </div>
        </Modal>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Weighbridge & movement history                                      */
/* ------------------------------------------------------------------ */
function nextStep(v: GateVisit): string {
  const [first, second] = weighOrder(v);
  if (!activeWeight(v, first)) return `1st weight (${first})`;
  if (!v.check) return v.purpose === "paddy_in" ? "Unloading check" : "Loading check";
  if (!v.check.ok) return "Recount bags";
  if (!activeWeight(v, second)) return `2nd weight (${second})`;
  if (v.weighments.some((w) => w.status === "pending")) return "Awaiting approval";
  return passBlocker(v) ?? (v.gatePass ? "Pass issued: exit" : "Issue gate pass");
}

function Weighbridge({ onOpen }: { onOpen: (id: string) => void }) {
  const db = useDb();
  const rows = db.gateVisits.filter((v) => v.status === "inside" && needsWeighing(v));
  const pending = db.gateVisits.flatMap((v) => v.weighments.filter((w) => w.status === "pending").map((w) => ({ v, w })));
  return (
    <div className="space-y-4">
      <Card pad={false} title="Vehicles on site for weighing">
        <Table
          rows={rows}
          rowKey={(v) => v.id}
          onRowClick={(v) => onOpen(v.id)}
          empty="No vehicles waiting to be weighed"
          cols={[
            { key: "p", header: "Vehicle", cell: (v) => <div>{v.vehicleNo}<div className="text-[11px] font-normal text-muted">{v.id}</div></div> },
            { key: "pu", header: "Purpose", cell: (v) => <div className="max-w-[200px] truncate">{PURPOSE[v.purpose].label}<div className="truncate text-[11px] text-muted">{v.party}</div></div> },
            { key: "g", header: "Gross", align: "right", cell: (v) => (activeWeight(v, "gross") ? num(activeWeight(v, "gross")!.kg) : "–") },
            { key: "t", header: "Tare", align: "right", cell: (v) => (activeWeight(v, "tare") ? num(activeWeight(v, "tare")!.kg) : "–") },
            { key: "n", header: "Net", align: "right", cell: (v) => (netOf(v) != null ? <b>{num(netOf(v)!)}</b> : "–") },
            { key: "w", header: "Readings", align: "right", cell: (v) => v.weighments.length },
            { key: "s", header: "Next step", cell: (v) => <Badge tone="info">{nextStep(v)}</Badge> },
            { key: "a", header: "", cell: (v) => (visitAlerts(v, db.truckTares).length ? <AlertTriangle size={15} className="text-warn" aria-label="Has alerts" /> : null) },
          ]}
        />
      </Card>
      {pending.length > 0 && (
        <Card pad={false} title="Manual weights awaiting approval">
          <Table
            rows={pending}
            rowKey={(x) => x.w.id}
            onRowClick={(x) => onOpen(x.v.id)}
            cols={[
              { key: "v", header: "Vehicle", cell: (x) => x.v.vehicleNo },
              { key: "k", header: "Weight", cell: (x) => `${x.w.kind} · ${num(x.w.kg)} kg` },
              { key: "r", header: "Reason", cell: (x) => x.w.reason },
              { key: "a", header: "Approval", cell: (x) => <span className="font-mono text-xs">{x.w.approvalId}</span> },
            ]}
          />
        </Card>
      )}
    </div>
  );
}

function History({ onOpen }: { onOpen: (id: string) => void }) {
  const db = useDb();
  const [purpose, setPurpose] = useState("all");
  const [status, setStatus] = useState("all");
  const rows = db.gateVisits.filter((v) => (purpose === "all" || v.purpose === purpose) && (status === "all" || v.status === status));
  const turns = rows.map(turnaround).filter((x): x is number => x != null);
  return (
    <Card
      pad={false}
      title={`Vehicle movement history (${rows.length})`}
      subtitle={turns.length ? `Average turnaround ${fmtMin(Math.round(turns.reduce((a, b) => a + b, 0) / turns.length))}` : undefined}
      actions={
        <>
          <Select value={purpose} onChange={(e) => setPurpose(e.target.value)} className="!h-8 !w-auto !py-0 text-xs" options={[{ value: "all", label: "All purposes" }, ...Object.entries(PURPOSE).map(([value, p]) => ({ value, label: p.label }))]} />
          <Select value={status} onChange={(e) => setStatus(e.target.value)} className="!h-8 !w-auto !py-0 text-xs" options={[{ value: "all", label: "All statuses" }, ...Object.entries(STATUS_LABEL).map(([value, label]) => ({ value, label }))]} />
        </>
      }
    >
      <Table
        rows={rows}
        rowKey={(v) => v.id}
        onRowClick={(v) => onOpen(v.id)}
        pageSize={25}
        cols={[
          { key: "d", header: "Date", cell: (v) => fmtDate(v.arrivedAt.slice(0, 10)) },
          { key: "p", header: "Vehicle", cell: (v) => v.vehicleNo },
          { key: "pu", header: "Purpose", cell: (v) => PURPOSE[v.purpose].label },
          { key: "pa", header: "Party", cell: (v) => <span className="block max-w-[200px] truncate">{v.party}</span> },
          { key: "r", header: "Ref", cell: (v) => <span className="font-mono text-xs">{v.refId ?? "-"}</span> },
          { key: "io", header: "In → out", cell: (v) => `${hhmm(v.inAt)} → ${hhmm(v.outAt)}` },
          { key: "ta", header: "Turnaround", align: "right", cell: (v) => (turnaround(v) != null ? fmtMin(turnaround(v)!) : "-") },
          { key: "n", header: "Net kg", align: "right", cell: (v) => (netOf(v) != null ? num(netOf(v)!) : "-") },
          { key: "al", header: "Alerts", align: "center", cell: (v) => { const a = visitAlerts(v, db.truckTares); return a.length ? <Badge tone={a.some((x) => x.level === "danger") ? "danger" : "warn"}>{a.length}</Badge> : null; } },
          { key: "s", header: "Status", cell: (v) => <Badge tone={STATUS_TONE[v.status]}>{STATUS_LABEL[v.status]}</Badge> },
        ]}
      />
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Gate entry                                                          */
/* ------------------------------------------------------------------ */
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

function NewEntryModal({ onClose, onDone }: { onClose: () => void; onDone: (id: string) => void }) {
  const db = useDb();
  // Default to the bepari with the most dadon outstanding, so the advance adjustment shows in the demo
  const [supplierId, setSupplier] = useState(() => [...db.suppliers].filter((s) => !s.profile?.blocked).sort((a, b) => b.advance - a.advance)[0]?.id ?? "S001");
  const [varietyId, setVariety] = useState("miniket");
  const [truckNo, setTruck] = useState(db.truckTares.find((x) => !x.blocked)?.truckNo ?? "");
  const [driver, setDriver] = useState("Md. Alam");
  const [brokerId, setBroker] = useState("");
  const [poId, setPo] = useState("");
  const gross = useScale();
  const tare = useScale();
  const vehicle = db.truckTares.find((x) => x.truckNo === truckNo);
  const reg = vehicle?.tareKg;
  const net = gross.val && tare.val ? gross.val - tare.val : 0;
  const tareGap = reg && tare.val ? reg - tare.val : 0;
  const s = db.suppliers.find((x) => x.id === supplierId);
  const openPos = db.purchaseOrders.filter((p) => p.status === "open" && p.supplierId === supplierId);
  const blocked = !!s?.profile?.blocked || !!vehicle?.blocked;
  const pickPo = (id: string) => {
    setPo(id);
    const p = db.purchaseOrders.find((x) => x.id === id);
    if (p) {
      setVariety(p.varietyId);
      setBroker(p.brokerId ?? "");
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="New gate entry & weighment"
      wide
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button disabled={!net || net <= 0 || blocked} onClick={() => onDone(db.gateEntry({ supplierId, varietyId, truckNo, driver, grossKg: gross.val!, tareKg: tare.val!, brokerId: brokerId || undefined, poId: poId || undefined }))}>
            Save weighment
          </Button>
        </>
      }
    >
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-3">
          <Field label="Supplier / farmer">
            <Select value={supplierId} onChange={(e) => { setSupplier(e.target.value); setPo(""); }} options={db.suppliers.map((x) => ({ value: x.id, label: `${x.name} (${x.district})${x.profile?.blocked ? " · BLOCKED" : ""}` }))} />
          </Field>
          {s && (
            <div className={`rounded-lg border p-2.5 text-xs ${s.profile?.blocked ? "border-danger/40 bg-danger-soft" : s.profile?.verified ? "border-line bg-card-2" : "border-warn/40 bg-warn-soft"}`}>
              <div className="mb-1 flex items-center gap-2 font-semibold text-ink">
                {s.profile?.blocked ? <Ban size={14} className="text-danger" /> : <BadgeCheck size={14} className={s.profile?.verified ? "text-ok" : "text-warn"} />}
                Supplier verification <VerifyBadge s={s} />
              </div>
              <div className="text-muted">
                NID {s.profile?.nid ? `••••${s.profile.nid.slice(-4)}` : "not on file"} · {s.phone} · {s.type} · dadon {tk(s.advance)}
              </div>
              {s.profile?.blocked && <div className="mt-1 text-danger">{s.profile.notes ?? "Blocked by management. Entry not allowed."}</div>}
              {!s.profile?.verified && !s.profile?.blocked && <div className="mt-1 text-warn">Check NID card and mobile before unloading.</div>}
            </div>
          )}
          <Field label="Against purchase order">
            <Select
              value={poId}
              onChange={(e) => pickPo(e.target.value)}
              options={[{ value: "", label: openPos.length ? "No PO (spot purchase)" : "No open PO for this supplier" }, ...openPos.map((p) => ({ value: p.id, label: `${p.id} · ${db.varieties.find((v) => v.id === p.varietyId)?.name} · ${num(p.maund - poReceivedMaund(db.receipts, p.id))} md left @ ৳${p.ratePerMaund}` }))]}
            />
          </Field>
          <Field label="Paddy variety">
            <Select value={varietyId} disabled={!!poId} onChange={(e) => setVariety(e.target.value)} options={db.varieties.map((v) => ({ value: v.id, label: `${v.name} · ${v.nameBn}` }))} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Vehicle (registered)">
              <Select value={truckNo} onChange={(e) => setTruck(e.target.value)} options={db.truckTares.map((x) => ({ value: x.truckNo, label: `${x.truckNo}${x.blocked ? " · BLOCKED" : ""}` }))} />
            </Field>
            <Field label="Driver"><Input value={driver} onChange={(e) => setDriver(e.target.value)} /></Field>
          </div>
          <Field label="Broker (dalal), optional">
            <Select value={brokerId} onChange={(e) => setBroker(e.target.value)} options={[{ value: "", label: "None" }, ...db.brokers.filter((b) => b.active !== false).map((b) => ({ value: b.id, label: `${b.name} · ৳${b.ratePerMaund}/md` }))]} />
          </Field>
          <div className="text-xs text-muted">Purchase type: <b className="text-ink">{purchaseType({ brokerId: brokerId || undefined }, s)}</b>{vehicle?.blocked && <span className="ml-2 text-danger">Vehicle is blocked.</span>}</div>
        </div>
        <div className="space-y-3">
          <WeightBox label="Gross weight (loaded)" val={gross.val} busy={gross.busy} onCapture={() => gross.capture((reg ?? 6500) + 9000 + Math.random() * 6000)} onChange={gross.setVal} />
          <WeightBox label="Tare weight (empty)" val={tare.val} busy={tare.busy} onCapture={() => tare.capture((reg ?? 6500) + (Math.random() - 0.5) * 60)} onChange={tare.setVal} hint={reg ? `Registered tare for this vehicle: ${num(reg)} kg` : undefined} />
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
        <Button variant="gold" onClick={onCapture} disabled={busy}>{busy ? "Reading…" : "Capture weight"}</Button>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <span className="shrink-0 whitespace-nowrap text-xs text-muted">or type</span>
        <Input type="number" value={val ?? ""} onChange={(e) => onChange(Number(e.target.value))} className="!py-1" />
      </div>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Quality inspection                                                  */
/* ------------------------------------------------------------------ */
function QcModal({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: (m: string) => void }) {
  const db = useDb();
  const rejectAt = useRejectLimit();
  const r = db.receipts.find((x) => x.id === id)!;
  const [moisture, setM] = useState(16);
  const [dust, setD] = useState(1.5);
  const [broken, setB] = useState(4);
  const [immature, setI] = useState(2);
  const [damaged, setDm] = useState(1);
  const [discolored, setDc] = useState(1);
  const [purity, setPu] = useState(98);
  const ded = paddyDeduction(r.netKg, moisture, dust);
  const adj = qualityAdjustment(broken, immature, damaged, discolored);
  const limit = rejectAt(r.varietyId);
  const po = r.poId ? db.purchaseOrders.find((p) => p.id === r.poId) : undefined;
  const reject = moisture > limit || dust > 5 || purity < 85;
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={`Sample & quality test · ${id}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          {reject && (
            <Button variant="danger" onClick={() => { db.cancelReceipt(id, "rejected", moisture > limit ? `Moisture ${moisture}%: above ${limit}% reject limit` : dust > 5 ? `Foreign matter ${dust}%: above 5%` : `Variety purity ${purity}%: mixed paddy`); onDone("Truck rejected. Supplier notified by SMS."); }}>
              Reject truck
            </Button>
          )}
          <Button onClick={() => { db.recordQc(id, moisture, dust, { broken, immature, damaged, discolored, purity }); onDone("Sample recorded. Deduction and quality adjustment applied."); }}>Save test</Button>
        </>
      }
    >
      <div className="mb-3 text-sm text-muted">
        Sample drawn from 3 points of the load (top, middle, bottom) · sample no. assigned on save{po ? ` · PO ${po.id} allows max ${po.maxMoisture}% moisture` : ""}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Moisture % (meter)"><Input type="number" step="0.1" value={moisture} onChange={(e) => setM(Number(e.target.value))} /></Field>
        <Field label="Dust / foreign matter %"><Input type="number" step="0.1" value={dust} onChange={(e) => setD(Number(e.target.value))} /></Field>
        <Field label="Broken / unusable %"><Input type="number" step="0.1" value={broken} onChange={(e) => setB(Number(e.target.value))} /></Field>
        <Field label="Immature (chita) %"><Input type="number" step="0.1" value={immature} onChange={(e) => setI(Number(e.target.value))} /></Field>
        <Field label="Damaged %"><Input type="number" step="0.1" value={damaged} onChange={(e) => setDm(Number(e.target.value))} /></Field>
        <Field label="Discoloured %"><Input type="number" step="0.1" value={discolored} onChange={(e) => setDc(Number(e.target.value))} /></Field>
        <Field label="Variety purity %" hint="Grains true to the declared variety"><Input type="number" step="0.5" value={purity} onChange={(e) => setPu(Number(e.target.value))} /></Field>
      </div>
      {reject && (
        <div className="mt-3 flex items-start gap-2 rounded-lg bg-danger-soft p-2.5 text-sm text-danger">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" /> Above reject limit for this variety (moisture {limit}%, foreign matter 5%, purity 85%). Reject the truck or record and accept at a reduced rate.
        </div>
      )}
      {po && moisture > po.maxMoisture && !reject && <div className="mt-3 rounded-lg bg-warn-soft p-2.5 text-sm text-warn">Moisture above the {po.maxMoisture}% allowed in {po.id}.</div>}
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <div className="rounded-lg border border-line bg-card-2 p-3">
          <div className="mb-2 text-xs font-semibold uppercase text-muted">Weight deduction (standard table)</div>
          <KV
            items={[
              ["Net weight", kg(r.netKg)],
              [`Moisture above ${STD_MOISTURE}%`, kg(ded.moistKg)],
              [`Dust above ${STD_DUST}%`, kg(ded.dustKg)],
              ["Total deduction", <span key="t" className="text-danger">{kg(ded.total)}</span>],
              ["Accepted weight", <span key="a" className="text-brand">{kg(r.netKg - ded.total)} · {maund(r.netKg - ded.total, 2)}</span>],
            ]}
          />
        </div>
        <div className="rounded-lg border border-line bg-card-2 p-3">
          <div className="mb-2 text-xs font-semibold uppercase text-muted">Quality price adjustment</div>
          <KV
            items={[
              ["Broken above 5% (৳8 per %)", `৳${num(Math.max(0, broken - 5) * 8, 1)}/md`],
              ["Immature above 3% (৳6 per %)", `৳${num(Math.max(0, immature - 3) * 6, 1)}/md`],
              ["Damaged above 2% (৳5 per %)", `৳${num(Math.max(0, damaged - 2) * 5, 1)}/md`],
              ["Discoloured above 2% (৳3 per %)", `৳${num(Math.max(0, discolored - 2) * 3, 1)}/md`],
              ["Rate cut", <span key="q" className={adj ? "text-danger" : ""}>{adj ? `− ৳${adj}/md` : "None"}</span>],
              ["On this truck", adj ? tk(((r.netKg - ded.total) / KG_PER_MAUND) * adj) : "-"],
            ]}
          />
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Pricing, approval & acceptance                                      */
/* ------------------------------------------------------------------ */
function AcceptModal({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: (approved: boolean) => void }) {
  const db = useDb();
  const role = useUi((s) => s.role);
  const r = db.receipts.find((x) => x.id === id)!;
  const v = db.varieties.find((x) => x.id === r.varietyId)!;
  const s = db.suppliers.find((x) => x.id === r.supplierId)!;
  const po = r.poId ? db.purchaseOrders.find((p) => p.id === r.poId) : undefined;
  const agr = db.agreements.find((a) => a.status === "active" && a.supplierId === s.id && a.varietyIds.includes(r.varietyId));
  const board = Math.round((v.paddyRate * priceFactor(DEMO_TODAY)) / 5) * 5;
  const mkt = marketRate(db.marketPrices, r.varietyId);
  const base = po ? po.ratePerMaund : agr ? (agr.pricing === "fixed" ? agr.rate : (mkt ?? board) + agr.rate) : board;
  const basis = po ? `PO ${po.id}` : agr ? `Agreement ${agr.id}` : "Today's buying rate";
  const [rate, setRate] = useState(base - (r.qualityAdj ?? 0));
  const [godownId, setG] = useState("G1");
  const [deduct, setDeduct] = useState(s.advance > 0);
  const amount = paddyAmount(r.acceptedKg, rate);
  const adv = deduct ? Math.min(s.advance, Math.round((amount * 0.25) / 1000) * 1000) : 0;
  const ok = canApprovePurchase(db.setup.approvalLevels, role, amount);
  const target = db.procTargets.find((x) => x.varietyId === r.varietyId);
  const aboveCeiling = target && rate > target.maxRate;
  const needs = !ok || !!aboveCeiling;
  return (
    <Modal
      open
      onClose={onClose}
      title={`Price & accept · ${id}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          {needs ? (
            <Button onClick={() => { db.requestAccept(id, rate, godownId, deduct); onDone(false); }}>Send for approval</Button>
          ) : (
            <Button onClick={() => { db.acceptReceipt(id, rate, godownId, deduct); onDone(true); }}>Accept & issue GRN</Button>
          )}
        </>
      }
    >
      <div className="mb-3 text-sm text-muted">
        {s.name} · {v.name} · accepted {kg(r.acceptedKg)} after {kg(r.deductionKg)} deduction (moisture {r.moisture}%{r.broken != null ? `, broken ${r.broken}%` : ""})
      </div>
      <div className="mb-3 rounded-lg border border-line p-2.5 text-sm">
        <KV
          items={[
            [`Base rate (${basis})`, `৳${num(base)}/md`],
            ["Less quality adjustment", r.qualityAdj ? `− ৳${r.qualityAdj}/md` : "None"],
            ["Market average today", mkt ? `৳${num(mkt)}/md` : "-"],
          ]}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Rate per maund (৳)"><Input type="number" value={rate} onChange={(e) => setRate(Number(e.target.value))} /></Field>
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
      {needs && (
        <div className="mt-3 rounded-lg bg-warn-soft p-2.5 text-sm text-warn">
          {aboveCeiling ? `Rate is above the ৳${num(target!.maxRate)} season ceiling for ${v.name}. ` : ""}
          {!ok ? `${tk(amount)} is above your purchase approval limit. ` : ""}
          The truck waits in the queue until approved.
        </div>
      )}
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
      <KV items={[["GRN", r.grnNo ?? "-"], ["Bill", tk(r.amount)], ["Dadon adjusted", tk(r.advanceDeducted)], ["Net payable", tk(r.amount - r.advanceDeducted)], ["Pay to", method === "bkash" || method === "nagad" ? s.profile?.mfsNo ?? s.phone : method === "bank" ? s.profile?.bankAccount ?? "Bank details not on file" : s.name]]} />
      <Field label="Payment method" className="mt-4">
        <Select value={method} onChange={(e) => setMethod(e.target.value as PayMethod)} options={[{ value: "bank", label: "Bank transfer (BEFTN/NPSB)" }, { value: "bkash", label: "bKash" }, { value: "nagad", label: "Nagad" }, { value: "cash", label: "Cash" }, { value: "cheque", label: "Cheque" }]} />
      </Field>
    </Modal>
  );
}

function CancelModal({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: (m: string) => void }) {
  const db = useDb();
  const [kind, setKind] = useState<"cancelled" | "rejected">("cancelled");
  const [reason, setReason] = useState("");
  return (
    <Modal
      open
      onClose={onClose}
      title={`Cancel or reject · ${id}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Back</Button>
          <Button variant="danger" onClick={() => { if (!reason.trim()) return; db.cancelReceipt(id, kind, reason.trim()); onDone(`${id} ${kind}. Moved to Procurement → Returns & cancellations.`); }}>
            Confirm
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <Field label="Action"><Select value={kind} onChange={(e) => setKind(e.target.value as "cancelled" | "rejected")} options={[{ value: "cancelled", label: "Cancel entry (supplier withdrew / data error)" }, { value: "rejected", label: "Reject paddy (quality)" }]} /></Field>
        <Field label="Reason"><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Required" /></Field>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Documents                                                           */
/* ------------------------------------------------------------------ */
function SlipModal({ id, onClose, onGrn }: { id: string; onClose: () => void; onGrn: () => void }) {
  const db = useDb();
  const r = db.receipts.find((x) => x.id === id)!;
  const s = db.suppliers.find((x) => x.id === r.supplierId)!;
  const v = db.varieties.find((x) => x.id === r.varietyId)!;
  const b = db.brokers.find((x) => x.id === r.brokerId);
  return (
    <Modal open onClose={onClose} title="Weighbridge slip & purchase bill" wide footer={r.grnNo && <Button variant="secondary" onClick={onGrn}>Open GRN {r.grnNo}</Button>}>
      <PrintSheet>
        <DocHeader title="Weighbridge Slip / Purchase Bill" no={r.id} date={r.date} />
        <div className="mb-3 grid grid-cols-2 gap-x-6 gap-y-1">
          <div>Supplier: <b>{s.name}</b></div>
          <div>Truck: <b>{r.truckNo}</b> · Driver: {r.driver}</div>
          <div>Address: {s.profile?.village ? `${s.profile.village}, ${s.profile.upazila}, ` : ""}{s.district} · {s.phone}</div>
          <div>Time in: {r.time} · Shift {r.shift}</div>
          <div>Variety: <b>{v.name}</b>{r.poId ? ` · PO ${r.poId}` : ""}</div>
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
              [`Quality: broken ${r.broken ?? "-"}%, immature ${r.immature ?? "-"}%${r.sampleNo ? ` (sample ${r.sampleNo})` : ""}`, r.qualityAdj ? `− ৳${r.qualityAdj}/md` : "No cut"],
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

function GrnModal({ id, onClose }: { id: string; onClose: () => void }) {
  const db = useDb();
  const r = db.receipts.find((x) => x.id === id);
  if (!r || !r.grnNo) return null;
  const s = db.suppliers.find((x) => x.id === r.supplierId)!;
  const v = db.varieties.find((x) => x.id === r.varietyId)!;
  const g = db.godowns.find((x) => x.id === r.godownId);
  const lot = db.lots.find((l) => l.receiptId === r.id);
  return (
    <Modal open onClose={onClose} title={`Goods receipt note · ${r.grnNo}`} wide>
      <PrintSheet>
        <DocHeader title="Goods Receipt Note (GRN)" no={r.grnNo} date={r.date} />
        <div className="mb-4 grid grid-cols-2 gap-x-6 gap-y-1">
          <div>Received from: <b>{s.name}</b> ({s.id})</div>
          <div>Weighbridge slip: <b>{r.id}</b>{r.poId ? ` · PO ${r.poId}` : ""}</div>
          <div>NID: {s.profile?.nid ?? "-"} · {s.phone}</div>
          <div>Vehicle: {r.truckNo}</div>
          <div>Stored in: <b>{g?.name ?? r.godownId}</b></div>
          <div>Lot no.: <b>{lot?.id ?? "-"}</b></div>
        </div>
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className="border-b-2 border-black text-left">
              <th className="py-1.5">Item</th>
              <th className="py-1.5 text-right">Net kg</th>
              <th className="py-1.5 text-right">Deduction kg</th>
              <th className="py-1.5 text-right">Accepted kg</th>
              <th className="py-1.5 text-right">Maund</th>
              <th className="py-1.5 text-right">Rate ৳/md</th>
              <th className="py-1.5 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-gray-300">
              <td className="py-1.5">{v.name} paddy · moisture {r.moisture}%, broken {r.broken ?? "-"}%</td>
              <td className="py-1.5 text-right">{num(r.netKg)}</td>
              <td className="py-1.5 text-right">{num(r.deductionKg)}</td>
              <td className="py-1.5 text-right">{num(r.acceptedKg)}</td>
              <td className="py-1.5 text-right">{(r.acceptedKg / KG_PER_MAUND).toFixed(2)}</td>
              <td className="py-1.5 text-right">{num(r.ratePerMaund)}</td>
              <td className="py-1.5 text-right font-semibold">{tk(r.amount)}</td>
            </tr>
          </tbody>
        </table>
        <div className="mt-3 ml-auto w-72 text-[13px]">
          <div className="flex justify-between py-0.5"><span>Less dadon adjusted</span><span>{tk(r.advanceDeducted)}</span></div>
          <div className="flex justify-between border-t border-black py-1 font-bold"><span>Net payable</span><span>{tk(r.amount - r.advanceDeducted)}</span></div>
          <div className="text-right text-[11px] text-gray-600">{r.status === "paid" ? "Paid" : "Payment pending"}</div>
        </div>
        <div className="mt-12 grid grid-cols-4 gap-6 text-center text-xs">
          <div className="border-t border-black pt-1">Godown keeper</div>
          <div className="border-t border-black pt-1">QC officer</div>
          <div className="border-t border-black pt-1">Approved by</div>
          <div className="border-t border-black pt-1">Supplier</div>
        </div>
      </PrintSheet>
    </Modal>
  );
}
