"use client";

import { AlertTriangle, Camera, CheckCircle2, Circle, Printer, QrCode as QrIcon, ScanLine, ShieldAlert } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useMemo, useRef, useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTooltip, SERIES, axisProps, gridProps, lineProps } from "@/components/charts";
import { DocHeader, PrintSheet } from "@/components/shell";
import { Badge, Button, Field, Input, KV, Modal, Select, Table } from "@/components/ui";
import { DEMO_TODAY, KG_PER_MAUND } from "@/lib/config";
import { CAMERAS, PURPOSE, activeWeight, canOverrideWeight, fmtMin, hhmm, minutesBetween, needsWeighing, netOf, nowStamp, passBlocker, passPayload, turnaround, visitAlerts, weighOrder, type Alert } from "@/lib/gate";
import { useDb, useUi } from "@/lib/store";
import type { GateVisit, VisitPurpose, Weighment } from "@/lib/types";
import { cn, fmtDate, num } from "@/lib/util";

/* ------------------------------------------------------------------ */
/* Small pieces                                                        */
/* ------------------------------------------------------------------ */
export function QrCode({ text, size = 132 }: { text: string; size?: number }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(text, { margin: 1, width: size * 2, errorCorrectionLevel: "M" }).then((u) => live && setSrc(u));
    return () => {
      live = false;
    };
  }, [text, size]);
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt={`QR code: ${text}`} width={size} height={size} /> : <div style={{ width: size, height: size }} className="bg-gray-100" />;
}

export const STATUS_TONE: Record<GateVisit["status"], "warn" | "info" | "ok" | "danger"> = { waiting: "warn", inside: "info", exited: "ok", denied: "danger" };
export const STATUS_LABEL: Record<GateVisit["status"], string> = { waiting: "Waiting at gate", inside: "Inside", exited: "Exited", denied: "Denied" };

export function AlertList({ alerts, empty }: { alerts: Alert[]; empty?: string }) {
  if (!alerts.length) return empty ? <div className="text-sm text-muted">{empty}</div> : null;
  return (
    <ul className="space-y-1.5">
      {alerts.map((a, i) => (
        <li key={i} className={cn("flex items-start gap-2 rounded-lg px-2.5 py-1.5 text-[13px]", a.level === "danger" ? "bg-danger-soft text-danger" : "bg-warn-soft text-warn")}>
          <AlertTriangle size={14} className="mt-0.5 shrink-0" /> {a.text}
        </li>
      ))}
    </ul>
  );
}

function useClock() {
  const [t, setT] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setT(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return t;
}

/** Simulated CCTV wall: real cameras connect through the NVR's RTSP/ONVIF stream in Phase 2. */
export function CctvWall({ compact }: { compact?: boolean }) {
  const now = useClock();
  const ts = `${DEMO_TODAY} ${now.toTimeString().slice(0, 8)}`;
  return (
    <div className={cn("grid gap-2", compact ? "grid-cols-2" : "grid-cols-2 xl:grid-cols-4")}>
      {CAMERAS.map((c) => (
        <figure key={c.id} className="relative overflow-hidden rounded-lg bg-black">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={c.img} alt={c.name} className="aspect-video w-full object-cover opacity-80 grayscale-[35%]" />
          <figcaption className="absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/70 to-transparent px-2 py-1 font-mono text-[10px] text-white">
            <span>{c.id} · {c.name}</span>
            <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-500" />REC</span>
          </figcaption>
          <div className="absolute bottom-1 right-2 font-mono text-[10px] text-white/90">{ts}</div>
        </figure>
      ))}
    </div>
  );
}

/** Grab a still from a (simulated) camera with timestamp and plate burned in. */
export function cctvSnapshot(camId: string, plate: string): Promise<string> {
  const cam = CAMERAS.find((c) => c.id === camId) ?? CAMERAS[0];
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = 480;
      c.height = 270;
      const ctx = c.getContext("2d")!;
      const s = Math.max(c.width / img.width, c.height / img.height);
      ctx.drawImage(img, (c.width - img.width * s) / 2, (c.height - img.height * s) / 2, img.width * s, img.height * s);
      ctx.fillStyle = "rgba(0,0,0,0.6)";
      ctx.fillRect(0, 0, c.width, 22);
      ctx.fillRect(0, c.height - 26, c.width, 26);
      ctx.fillStyle = "#fff";
      ctx.font = "12px monospace";
      ctx.fillText(`${cam.id} ${cam.name}`, 6, 15);
      ctx.fillText(`${nowStamp()}:${String(new Date().getSeconds()).padStart(2, "0")}`, c.width - 150, 15);
      ctx.font = "bold 15px monospace";
      ctx.fillText(plate || "PLATE NOT READ", 6, c.height - 8);
      resolve(c.toDataURL("image/jpeg", 0.7));
    };
    img.onerror = () => resolve("");
    img.src = cam.img;
  });
}

function fileToPhoto(file: File): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const c = document.createElement("canvas");
      const s = Math.min(1, 480 / img.width);
      c.width = img.width * s;
      c.height = img.height * s;
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.7));
    };
    img.onerror = () => resolve("");
    img.src = url;
  });
}

export function PhotoPicker({ value, onChange, plate }: { value?: string; onChange: (v?: string) => void; plate: string }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="flex items-center gap-3">
      {value ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={value} alt="Vehicle" className="h-20 w-32 rounded-lg object-cover ring-1 ring-line" />
      ) : (
        <div className="grid h-20 w-32 place-items-center rounded-lg border border-dashed border-line-strong text-xs text-muted">No photo</div>
      )}
      <div className="flex flex-col gap-1.5">
        <Button size="sm" variant="secondary" onClick={() => ref.current?.click()}><Camera size={14} /> Take photo</Button>
        <Button size="sm" variant="ghost" onClick={async () => onChange((await cctvSnapshot("CAM-1", plate)) || undefined)}>Snapshot from CAM-1</Button>
      </div>
      <input
        ref={ref}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) onChange((await fileToPhoto(f)) || undefined);
          e.target.value = "";
        }}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Arrival                                                             */
/* ------------------------------------------------------------------ */
export function ArrivalModal({ onClose, onDone }: { onClose: () => void; onDone: (msg: string, id: string) => void }) {
  const db = useDb();
  const [plate, setPlate] = useState("");
  const reg = db.truckTares.find((x) => x.truckNo.toLowerCase() === plate.trim().toLowerCase());
  const [driver, setDriver] = useState({ name: "", phone: "", licence: "" });
  const [purpose, setPurpose] = useState<VisitPurpose>("paddy_in");
  const traders = db.suppliers.filter((s) => !s.profile?.blocked);
  const [supplierId, setSupplierId] = useState(traders[0]?.id ?? "");
  const [poId, setPoId] = useState("");
  const [varietyId, setVarietyId] = useState("miniket");
  const [orderId, setOrderId] = useState("");
  const [party, setParty] = useState("");
  const [declared, setDeclared] = useState(0);
  const [photo, setPhoto] = useState<string | undefined>();
  const [err, setErr] = useState("");
  const openPos = db.purchaseOrders.filter((p) => p.status === "open" && p.supplierId === supplierId);
  const orders = db.orders.filter((o) => o.status === "confirmed" && (purpose === "byproduct_out") === (db.customers.find((c) => c.id === o.customerId)?.type === "byproduct"));
  const order = db.orders.find((o) => o.id === orderId);
  const plateKnown = !!reg;
  const lastVisit = db.gateVisits.find((v) => v.vehicleNo === reg?.truckNo);

  const pickPlate = (p: string) => {
    setPlate(p);
    const r = db.truckTares.find((x) => x.truckNo.toLowerCase() === p.trim().toLowerCase());
    if (r) setDriver({ name: r.driver ?? "", phone: r.driverPhone ?? "", licence: r.licence ?? "" });
  };
  const submit = (letIn: boolean) => {
    const no = reg?.truckNo ?? plate.trim();
    if (!no) return setErr("Enter the vehicle number plate.");
    if (!driver.name.trim()) return setErr("Enter the driver's name.");
    if (reg?.blocked && letIn) return setErr("This vehicle is blocked. Deny entry or ask the manager.");
    if (purpose === "paddy_in" && !supplierId) return setErr("Pick the supplier.");
    if ((purpose === "rice_out" || purpose === "byproduct_out") && !order) return setErr("Pick the sales order being collected.");
    if ((purpose === "service" || purpose === "visitor") && !party.trim()) return setErr("Enter who the visit is for.");
    const sup = db.suppliers.find((s) => s.id === supplierId);
    const id = db.arriveVehicle({
      vehicleNo: no,
      driver: { name: driver.name.trim(), phone: driver.phone || undefined, licence: driver.licence || undefined },
      purpose,
      party: purpose === "paddy_in" ? sup!.name : order ? db.customers.find((c) => c.id === order.customerId)?.name ?? order.customerId : party.trim(),
      refKind: purpose === "paddy_in" && poId ? "po" : order ? "order" : undefined,
      refId: purpose === "paddy_in" ? poId || undefined : order?.id,
      supplierId: purpose === "paddy_in" ? supplierId : undefined,
      varietyId: purpose === "paddy_in" ? varietyId : undefined,
      declaredKg: order ? order.lines.reduce((a, l) => a + l.kg, 0) : declared || undefined,
      photo,
      camera: "CAM-1",
    });
    if (letIn) db.admitVehicle(id);
    onDone(!plateKnown && purpose !== "visitor" ? `Unregistered vehicle ${no} logged. Owner alerted by SMS.` : letIn ? `${no} let in.` : `${no} added to the waiting queue.`, id);
  };
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title="Vehicle arrival"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant="secondary" onClick={() => submit(false)}>Add to queue</Button>
          <Button onClick={() => submit(true)} disabled={!!reg?.blocked}>Log & let in</Button>
        </>
      }
    >
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-3">
          <Field label="Number plate">
            <Input list="plates" value={plate} onChange={(e) => pickPlate(e.target.value)} placeholder="e.g. Naogaon-Ta 14-2231" />
            <datalist id="plates">{db.truckTares.map((t) => <option key={t.truckNo} value={t.truckNo} />)}</datalist>
          </Field>
          {plate.trim() && (
            <div className={cn("rounded-lg border p-2.5 text-xs", reg?.blocked ? "border-danger/40 bg-danger-soft text-danger" : reg ? "border-line bg-card-2 text-muted" : "border-danger/40 bg-danger-soft text-danger")}>
              {reg ? (
                reg.blocked ? (
                  <b>Blocked vehicle. Do not let in.</b>
                ) : (
                  <>
                    <span className="font-semibold text-ink">Registered</span> · {reg.owner ?? "-"} · tare {num(reg.tareKg)} kg · {reg.tareLog?.length ?? 0} past weighments
                    {lastVisit && <> · last here {fmtDate(lastVisit.arrivedAt.slice(0, 10))}</>}
                  </>
                )
              ) : (
                <b>Not in the vehicle register. Entry will be flagged and the owner alerted; register it under Gate → Vehicles.</b>
              )}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Driver name"><Input value={driver.name} onChange={(e) => setDriver({ ...driver, name: e.target.value })} /></Field>
            <Field label="Driver mobile"><Input value={driver.phone} onChange={(e) => setDriver({ ...driver, phone: e.target.value })} /></Field>
            <Field label="Driving licence no." className="col-span-2"><Input value={driver.licence} onChange={(e) => setDriver({ ...driver, licence: e.target.value })} /></Field>
          </div>
          <Field label="Vehicle photo"><PhotoPicker value={photo} onChange={setPhoto} plate={reg?.truckNo ?? plate} /></Field>
        </div>
        <div className="space-y-3">
          <Field label="Purpose">
            <Select value={purpose} onChange={(e) => { setPurpose(e.target.value as VisitPurpose); setOrderId(""); }} options={Object.entries(PURPOSE).map(([value, p]) => ({ value, label: p.label }))} />
          </Field>
          {purpose === "paddy_in" && (
            <>
              <Field label="Supplier"><Select value={supplierId} onChange={(e) => { setSupplierId(e.target.value); setPoId(""); }} options={traders.map((s) => ({ value: s.id, label: `${s.name} (${s.district})` }))} /></Field>
              <Field label="Purchase order">
                <Select value={poId} onChange={(e) => { setPoId(e.target.value); const p = db.purchaseOrders.find((x) => x.id === e.target.value); if (p) setVarietyId(p.varietyId); }} options={[{ value: "", label: openPos.length ? "No PO (spot purchase)" : "No open PO" }, ...openPos.map((p) => ({ value: p.id, label: `${p.id} · ${db.varieties.find((v) => v.id === p.varietyId)?.name}` }))]} />
              </Field>
              <Field label="Variety"><Select value={varietyId} disabled={!!poId} onChange={(e) => setVarietyId(e.target.value)} options={db.varieties.map((v) => ({ value: v.id, label: v.name }))} /></Field>
              <Field label="Weight on supplier's challan (kg)" hint="Compared with our net weight to catch discrepancies"><Input type="number" value={declared || ""} onChange={(e) => setDeclared(Number(e.target.value))} /></Field>
            </>
          )}
          {(purpose === "rice_out" || purpose === "byproduct_out") && (
            <Field label="Sales order to collect" hint={orders.length ? undefined : "No confirmed orders waiting for dispatch"}>
              <Select value={orderId} onChange={(e) => setOrderId(e.target.value)} options={[{ value: "", label: "Select order" }, ...orders.map((o) => ({ value: o.id, label: `${o.id} · ${db.customers.find((c) => c.id === o.customerId)?.name} · ${num(o.lines.reduce((a, l) => a + l.kg, 0))} kg` }))]} />
            </Field>
          )}
          {(purpose === "service" || purpose === "visitor") && <Field label="Visiting / delivering for"><Input value={party} onChange={(e) => setParty(e.target.value)} /></Field>}
          {err && <div className="rounded-lg bg-danger-soft p-2.5 text-sm text-danger">{err}</div>}
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Visit console: weighing, verification, linking, gate pass           */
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

function ScaleCapture({ v, kind, onDone }: { v: GateVisit; kind: Weighment["kind"]; onDone: (m: string) => void }) {
  const db = useDb();
  const role = useUi((s) => s.role);
  const scale = useScale();
  const [manual, setManual] = useState(false);
  const [reason, setReason] = useState("");
  const reg = db.truckTares.find((x) => x.truckNo === v.vehicleNo);
  const base = reg?.tareKg ?? 6500;
  const target = () => (kind === "tare" ? base + (Math.random() - 0.5) * 60 : base + (v.declaredKg ?? 11_000) * (PURPOSE[v.purpose].inbound ? 1 : 1.006));
  const save = () => {
    if (!scale.val || scale.val <= 0) return;
    if (manual && !reason.trim()) return onDone("Give a reason for the manual weight.");
    const st = db.recordWeighment(v.id, kind, scale.val, manual ? "manual" : "scale", manual ? reason.trim() : undefined);
    scale.setVal(null);
    setReason("");
    setManual(false);
    onDone(st === "pending" ? "Manual weight sent to the manager for approval." : `${kind === "gross" ? "Gross" : "Tare"} weight recorded.`);
  };
  return (
    <div className="rounded-lg border border-line p-3">
      <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-muted">
        <span>{kind === "gross" ? "Gross weight (loaded)" : "Tare weight (empty)"}</span>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={manual} onChange={(e) => setManual(e.target.checked)} /> Manual override
        </label>
      </div>
      <div className="flex items-center gap-2">
        {manual ? (
          <Input type="number" value={scale.val ?? ""} onChange={(e) => scale.setVal(Number(e.target.value))} placeholder="kg" className="flex-1" />
        ) : (
          <>
            <div className="num flex-1 rounded-md bg-[#0b1a10] px-3 py-2 font-mono text-2xl tracking-wider text-[#4ade80]">{scale.val != null ? String(scale.val).padStart(6, "0") : "------"} <span className="text-sm">kg</span></div>
            <Button variant="gold" onClick={() => scale.capture(target())} disabled={scale.busy}>{scale.busy ? "Reading…" : "Read scale"}</Button>
          </>
        )}
        <Button onClick={save} disabled={!scale.val || scale.busy}>Save</Button>
      </div>
      {manual && (
        <Field label="Reason for manual weight" className="mt-2" hint={canOverrideWeight(role) ? "Recorded as approved by you" : "Needs owner or manager approval before it counts"}>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Indicator offline, weighed on backup bridge" />
        </Field>
      )}
    </div>
  );
}

export function VisitModal({ id, onClose, onToast }: { id: string; onClose: () => void; onToast: (m: string) => void }) {
  const db = useDb();
  const role = useUi((s) => s.role);
  const v = db.gateVisits.find((x) => x.id === id);
  const [pass, setPass] = useState(false);
  const [bags, setBags] = useState(0);
  const [note, setNote] = useState("");
  const [reweigh, setReweigh] = useState<Weighment["kind"] | null>(null);
  if (!v) return null;
  const reg = db.truckTares.find((x) => x.truckNo === v.vehicleNo);
  const alerts = visitAlerts(v, db.truckTares);
  const [first, second] = weighOrder(v);
  const net = netOf(v);
  const order = v.refKind === "order" ? db.orders.find((o) => o.id === v.refId) : undefined;
  const receipt = v.refKind === "receipt" ? db.receipts.find((r) => r.id === v.refId) : undefined;
  const bagKg = order?.lines[0]?.bagSize ?? 75;
  const nextKind = !activeWeight(v, first) ? first : !activeWeight(v, second) ? second : null;
  const blocker = passBlocker(v);
  const canWeigh = ["owner", "manager", "gate"].includes(role);
  const canCheck = ["owner", "manager", "godown"].includes(role);
  const wait = v.inAt ? minutesBetween(v.arrivedAt, v.inAt) : null;
  const ta = turnaround(v);
  const steps = [
    { label: "Arrived", at: v.arrivedAt, done: true },
    { label: "Let in", at: v.inAt, done: !!v.inAt },
    ...(needsWeighing(v)
      ? [
          { label: `1st weight (${first})`, at: activeWeight(v, first)?.at, done: !!activeWeight(v, first) },
          { label: v.purpose === "paddy_in" ? "Unloading checked" : "Loading checked", at: v.check?.at, done: !!v.check?.ok },
          { label: `2nd weight (${second})`, at: activeWeight(v, second)?.at, done: !!activeWeight(v, second) },
        ]
      : []),
    { label: "Gate pass", at: v.gatePass?.issuedAt, done: !!v.gatePass },
    { label: "Exited", at: v.outAt, done: v.status === "exited" },
  ];

  return (
    <>
      <Modal
        open
        wide
        onClose={onClose}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {v.vehicleNo} <Badge tone={STATUS_TONE[v.status]}>{STATUS_LABEL[v.status]}</Badge>
            <span className="text-xs font-normal text-muted">{v.id} · {PURPOSE[v.purpose].label} · {v.party}</span>
          </span>
        }
        footer={
          <>
            {v.status === "waiting" && ["owner", "manager", "gate", "security"].includes(role) && (
              <>
                <Button variant="ghost" onClick={() => { db.denyVehicle(v.id, "Denied at gate"); onToast(`${v.vehicleNo} denied entry.`); }}>Deny entry</Button>
                <Button disabled={!!reg?.blocked} onClick={() => { db.admitVehicle(v.id); onToast(`${v.vehicleNo} let in.`); }}>Let in</Button>
              </>
            )}
            {v.status === "inside" && !v.gatePass && (
              <Button
                disabled={!!blocker}
                title={blocker ?? undefined}
                onClick={() => {
                  const r = db.issueGatePass(v.id);
                  onToast(r.msg);
                  if (r.ok) setPass(true);
                }}
              >
                <QrIcon size={15} /> Issue gate pass
              </Button>
            )}
            {v.gatePass && <Button variant="secondary" onClick={() => setPass(true)}><Printer size={15} /> Gate pass {v.gatePass.no}</Button>}
          </>
        }
      >
        <ol className="mb-4 flex flex-wrap gap-x-1 gap-y-2">
          {steps.map((s, i) => (
            <li key={s.label} className="flex items-center gap-1 text-xs">
              {i > 0 && <span className="mx-1 h-px w-4 bg-line-strong" />}
              {s.done ? <CheckCircle2 size={15} className="text-ok" /> : <Circle size={15} className="text-line-strong" />}
              <span className={s.done ? "text-ink" : "text-muted"}>{s.label}</span>
              {s.at && <span className="num text-muted">{hhmm(s.at)}</span>}
            </li>
          ))}
        </ol>
        {alerts.length > 0 && <div className="mb-4"><AlertList alerts={alerts} /></div>}
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-3">
            <KV
              items={[
                ["Driver", `${v.driver.name}${v.driver.phone ? ` · ${v.driver.phone}` : ""}`],
                ["Licence", v.driver.licence ?? "-"],
                ["Vehicle", reg ? `${reg.owner ?? "-"} · registered tare ${num(reg.tareKg)} kg` : <span key="u" className="text-danger">Not registered</span>],
                ["Arrived / in / out", `${hhmm(v.arrivedAt)} / ${hhmm(v.inAt)} / ${hhmm(v.outAt)}`],
                ["Waited at gate", wait != null ? fmtMin(wait) : v.status === "waiting" ? fmtMin(minutesBetween(v.arrivedAt, nowStamp())) : "-"],
                ["Turnaround", ta != null ? fmtMin(ta) : v.inAt ? `${fmtMin(minutesBetween(v.inAt, nowStamp()))} so far` : "-"],
                ["Linked to", receipt ? `Purchase ${receipt.id}${receipt.grnNo ? ` · ${receipt.grnNo}` : ""}` : order ? `Order ${order.id}${order.challanNo ? ` · challan ${order.challanNo}` : ""}` : v.refId ?? "-"],
              ]}
            />
            {v.photo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={v.photo} alt={`Vehicle ${v.vehicleNo}`} className="w-full rounded-lg ring-1 ring-line" />
            )}
            {v.denyReason && <div className="rounded-lg bg-danger-soft p-2.5 text-sm text-danger">Denied: {v.denyReason}</div>}
          </div>
          <div className="space-y-3">
            {needsWeighing(v) && (
              <>
                <div className="rounded-lg bg-brand-soft p-3">
                  <KV
                    items={[
                      ["Gross", activeWeight(v, "gross") ? `${num(activeWeight(v, "gross")!.kg)} kg` : "-"],
                      ["Tare", activeWeight(v, "tare") ? `${num(activeWeight(v, "tare")!.kg)} kg` : "-"],
                      ["Net", net != null ? <b key="n" className="text-brand">{num(net)} kg · {(net / KG_PER_MAUND).toFixed(1)} md</b> : "-"],
                      [PURPOSE[v.purpose].inbound ? "Supplier challan" : "Order quantity", v.declaredKg ? `${num(v.declaredKg)} kg${net != null ? ` (${net - v.declaredKg >= 0 ? "+" : ""}${num(net - v.declaredKg)})` : ""}` : "-"],
                    ]}
                  />
                </div>
                {v.status === "inside" && canWeigh && nextKind && <ScaleCapture v={v} kind={nextKind} onDone={onToast} />}
                {v.status === "inside" && canWeigh && !nextKind && (
                  reweigh ? (
                    <ScaleCapture v={v} kind={reweigh} onDone={(m) => { setReweigh(null); onToast(m); }} />
                  ) : (
                    <div className="flex gap-2">
                      <Button size="sm" variant="ghost" onClick={() => setReweigh("gross")}>Re-weigh gross</Button>
                      <Button size="sm" variant="ghost" onClick={() => setReweigh("tare")}>Re-weigh tare</Button>
                    </div>
                  )
                )}
                {v.status === "inside" && canCheck && activeWeight(v, first) && (!v.check || !v.check.ok) && (
                  <div className="rounded-lg border border-line p-3">
                    <div className="mb-2 text-xs font-medium text-muted">{v.purpose === "paddy_in" ? "Unloading verification (godown)" : "Loading verification (godown)"}</div>
                    <div className="grid grid-cols-[1fr_auto] gap-2">
                      <Input type="number" value={bags || ""} onChange={(e) => setBags(Number(e.target.value))} placeholder={`Bags counted (${bagKg} kg)`} />
                      <Button onClick={() => { if (!bags) return; const ok = db.verifyLoad(v.id, bags, bagKg, note); onToast(ok ? "Bag count matches the weight." : "Bag count does not match the weight. Recount before the gate pass."); }}>Verify</Button>
                    </div>
                    <Input className="mt-2" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" />
                  </div>
                )}
                {v.check && <div className={cn("rounded-lg p-2.5 text-xs", v.check.ok ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger")}>{v.check.ok ? "Verified" : "Mismatch"}: {v.check.note}</div>}
                {v.status === "inside" && v.purpose === "paddy_in" && v.refKind !== "receipt" && net != null && (
                  <Button className="w-full" onClick={() => { const r = db.receiptFromVisit(v.id); onToast(r ? `Purchase receipt ${r} created. Sent to QC.` : "Supplier and variety are needed."); }}>Create purchase receipt</Button>
                )}
                {v.status === "inside" && order && !order.challanNo && net != null && v.check?.ok && ["owner", "manager", "godown", "sales"].includes(role) && (
                  <Button className="w-full" onClick={() => { const ch = db.dispatchFromVisit(v.id); onToast(ch ? `Delivery challan ${ch} issued. Stock reduced.` : "Order could not be dispatched."); }}>Issue delivery challan</Button>
                )}
              </>
            )}
            {v.status === "inside" && blocker && <div className="text-xs text-muted">Before gate pass: {blocker}</div>}
          </div>
        </div>
        {v.weighments.length > 0 && (
          <div className="mt-4">
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">All weighments ({v.weighments.length})</div>
            <Table
              rows={v.weighments}
              rowKey={(w) => w.id}
              cols={[
                { key: "t", header: "Time", cell: (w) => hhmm(w.at) },
                { key: "k", header: "Type", cell: (w) => <span className="capitalize">{w.kind}</span> },
                { key: "kg", header: "Weight", align: "right", cell: (w) => `${num(w.kg)} kg` },
                { key: "m", header: "Source", cell: (w) => (w.mode === "scale" ? "Scale" : <span title={w.reason}>Manual · {w.reason}</span>) },
                { key: "s", header: "Status", cell: (w) => <Badge tone={w.status === "ok" || w.status === "approved" ? "ok" : w.status === "pending" ? "warn" : "danger"}>{w.status}</Badge> },
              ]}
            />
          </div>
        )}
      </Modal>
      {pass && v.gatePass && <GatePassModal v={v} onClose={() => setPass(false)} />}
    </>
  );
}

export function GatePassModal({ v, onClose }: { v: GateVisit; onClose: () => void }) {
  const net = netOf(v);
  const gross = activeWeight(v, "gross");
  const tare = activeWeight(v, "tare");
  return (
    <Modal open onClose={onClose} title={`Gate pass ${v.gatePass!.no}`} wide>
      <PrintSheet>
        <DocHeader title="Gate Pass / Weighment Slip" no={v.gatePass!.no} date={v.gatePass!.issuedAt.slice(0, 10)} />
        <div className="flex items-start justify-between gap-6">
          <table className="w-full border-collapse text-[13px]">
            <tbody>
              {[
                ["Vehicle", v.vehicleNo],
                ["Driver", `${v.driver.name}${v.driver.phone ? ` · ${v.driver.phone}` : ""}${v.driver.licence ? ` · DL ${v.driver.licence}` : ""}`],
                ["Purpose", PURPOSE[v.purpose].label],
                ["Party", v.party],
                ["Reference", v.refId ?? "-"],
                ["In / pass issued", `${hhmm(v.inAt)} / ${hhmm(v.gatePass!.issuedAt)}`],
                ...(net != null
                  ? [
                      ["Gross weight", `${num(gross!.kg)} kg (${hhmm(gross!.at)})`],
                      ["Tare weight", `${num(tare!.kg)} kg (${hhmm(tare!.at)})`],
                      ["Net weight", `${num(net)} kg`],
                    ]
                  : []),
                ...(v.check ? [["Bags", `${num(v.check.bags)} × ${v.check.bagKg} kg · ${v.check.note}`]] : []),
              ].map(([k, val]) => (
                <tr key={k} className="border-b border-gray-300">
                  <td className="w-40 py-1.5 text-gray-600">{k}</td>
                  <td className="py-1.5 font-semibold">{val}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="shrink-0 text-center">
            <QrCode text={passPayload(v)} />
            <div className="mt-1 font-mono text-[11px]">{v.gatePass!.no}</div>
            <div className="text-[10px] text-gray-500">Scan at exit gate · valid once</div>
          </div>
        </div>
        <div className="mt-12 grid grid-cols-3 gap-6 text-center text-xs">
          <div className="border-t border-black pt-1">Weighbridge operator</div>
          <div className="border-t border-black pt-1">Godown / dispatch</div>
          <div className="border-t border-black pt-1">Security (exit)</div>
        </div>
      </PrintSheet>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Exit scan                                                           */
/* ------------------------------------------------------------------ */
type Detector = { detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
export function ExitScanModal({ onClose, onToast }: { onClose: () => void; onToast: (m: string) => void }) {
  const db = useDb();
  const [code, setCode] = useState("");
  const [plate, setPlate] = useState("");
  const [res, setRes] = useState<{ ok: boolean; msg: string } | null>(null);
  const [scanning, setScanning] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const supported = typeof window !== "undefined" && "BarcodeDetector" in window;
  const inside = db.gateVisits.filter((v) => v.status === "inside");

  useEffect(() => {
    if (!scanning) return;
    let stream: MediaStream | null = null;
    let stop = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (!videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        const Ctor = (window as unknown as { BarcodeDetector: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
        const det = new Ctor({ formats: ["qr_code"] });
        while (!stop) {
          const found = await det.detect(videoRef.current).catch(() => []);
          if (found[0]) {
            setCode(found[0].rawValue);
            setScanning(false);
            break;
          }
          await new Promise((r) => setTimeout(r, 250));
        }
      } catch {
        setRes({ ok: false, msg: "Camera not available. Type the gate pass number instead." });
        setScanning(false);
      }
    })();
    return () => {
      stop = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [scanning]);

  const check = () => {
    if (!code.trim()) {
      if (plate) {
        const v = inside.find((x) => x.vehicleNo === plate);
        if (v) db.flagVisit(v.id, "Tried to leave without a gate pass");
        setRes({ ok: false, msg: "No gate pass: hold the vehicle. Owner alerted." });
        onToast("Exit without gate pass: owner alerted.");
      }
      return;
    }
    const r = db.exitByPass(code, plate || undefined);
    setRes(r);
    if (r.ok) onToast(r.msg);
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Exit gate · scan pass"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Close</Button>
          <Button onClick={check}><ScanLine size={15} /> Check & release</Button>
        </>
      }
    >
      <div className="space-y-3">
        {supported && (
          <div>
            {scanning ? (
              <video ref={videoRef} className="aspect-video w-full rounded-lg bg-black" muted playsInline />
            ) : (
              <Button variant="secondary" onClick={() => { setRes(null); setScanning(true); }}><Camera size={15} /> Scan QR with camera</Button>
            )}
          </div>
        )}
        <Field label="Gate pass number or QR text" hint="A USB QR scanner types into this box"><Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="GP-2611-0412" autoFocus /></Field>
        <Field label="Vehicle at the exit (optional cross-check)">
          <Select value={plate} onChange={(e) => setPlate(e.target.value)} options={[{ value: "", label: "Take from the pass" }, ...inside.map((v) => ({ value: v.vehicleNo, label: `${v.vehicleNo}${v.gatePass ? "" : " · no pass yet"}` }))]} />
        </Field>
        {res && (
          <div className={cn("flex items-start gap-2 rounded-lg p-3 text-sm font-medium", res.ok ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger")}>
            {res.ok ? <CheckCircle2 size={17} className="shrink-0" /> : <ShieldAlert size={17} className="shrink-0" />} {res.msg}
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Vehicle history                                                     */
/* ------------------------------------------------------------------ */
export function VehicleHistoryModal({ plate, onClose, onOpenVisit }: { plate: string; onClose: () => void; onOpenVisit: (id: string) => void }) {
  const db = useDb();
  const reg = db.truckTares.find((x) => x.truckNo === plate);
  const visits = db.gateVisits.filter((v) => v.vehicleNo === plate);
  const tares = useMemo(() => (reg?.tareLog ?? []).map((t, i) => ({ i: i + 1, label: fmtDate(t.date), kg: t.kg, ref: t.ref })), [reg]);
  const avg = tares.length ? tares.reduce((a, t) => a + t.kg, 0) / tares.length : 0;
  const turn = visits.map(turnaround).filter((x): x is number => x != null);
  return (
    <Modal open wide onClose={onClose} title={plate}>
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Registered tare", reg ? `${num(reg.tareKg)} kg` : "Not registered"],
          ["Average tare", avg ? `${num(avg)} kg` : "-"],
          ["Visits (14 days)", num(visits.length)],
          ["Avg turnaround", turn.length ? fmtMin(Math.round(turn.reduce((a, b) => a + b, 0) / turn.length)) : "-"],
        ].map(([l, val]) => (
          <div key={l} className="rounded-xl border border-line px-3 py-2.5">
            <div className="text-[11px] text-muted">{l}</div>
            <div className="num mt-0.5 text-sm font-semibold text-ink">{val}</div>
          </div>
        ))}
      </div>
      {reg?.photo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={reg.photo} alt={plate} className="mb-4 h-32 rounded-lg object-cover ring-1 ring-line" />
      )}
      {tares.length > 1 && (
        <div className="mb-4">
          <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Empty-weight history</div>
          <div className="h-44">
            <ResponsiveContainer>
              <LineChart data={tares} margin={{ top: 8, right: 12, left: -4, bottom: 0 }}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="label" {...axisProps} />
                <YAxis {...axisProps} width={52} domain={["dataMin - 150", "dataMax + 150"]} />
                <Tooltip content={<ChartTooltip format={(x) => `${num(x)} kg`} />} />
                {reg && <ReferenceLine y={reg.tareKg} stroke={SERIES[2]} strokeDasharray="4 4" label={{ value: "Registered", fill: "var(--axis)", fontSize: 11, position: "insideTopRight" }} />}
                <Line dataKey="kg" name="Tare" stroke={SERIES[0]} {...lineProps} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
      <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Movement history</div>
      <Table
        rows={visits}
        rowKey={(v) => v.id}
        onRowClick={(v) => onOpenVisit(v.id)}
        empty="No visits recorded"
        cols={[
          { key: "d", header: "Date", cell: (v) => fmtDate(v.arrivedAt.slice(0, 10)) },
          { key: "p", header: "Purpose", cell: (v) => PURPOSE[v.purpose].label },
          { key: "pa", header: "Party", cell: (v) => <span className="block max-w-[200px] truncate">{v.party}</span> },
          { key: "io", header: "In → out", cell: (v) => `${hhmm(v.inAt)} → ${hhmm(v.outAt)}` },
          { key: "n", header: "Net", align: "right", cell: (v) => (netOf(v) != null ? `${num(netOf(v)!)} kg` : "-") },
          { key: "s", header: "Status", cell: (v) => <Badge tone={STATUS_TONE[v.status]}>{STATUS_LABEL[v.status]}</Badge> },
        ]}
      />
    </Modal>
  );
}
