// Weighbridge & gate: visit calculations, alerts and seed history.
import { DEMO_TODAY } from "./config";
import type { Customer, GateVisit, PaddyReceipt, Role, SalesOrder, Supplier, Trip, Truck, TruckTare, VisitPurpose, Weighment } from "./types";
import { addDays, rng } from "./util";

export const PURPOSE: Record<VisitPurpose, { label: string; inbound: boolean }> = {
  paddy_in: { label: "Paddy delivery", inbound: true },
  rice_out: { label: "Rice dispatch", inbound: false },
  byproduct_out: { label: "By-product dispatch", inbound: false },
  service: { label: "Service / supplies", inbound: true },
  visitor: { label: "Visitor", inbound: true },
};

/** Tolerances used for discrepancy detection. */
export const TOL = {
  tareVsRegisteredKg: 200, // tare lighter than registered = possible fraud
  tareVsHistoryPct: 1.5,
  declaredPct: 1, // supplier challan vs our net (inbound)
  orderPct: 0.5, // order quantity vs loaded net (outbound)
  reweighKg: 50, // two weighings of the same kind should agree
  waitMin: 45,
  insideMin: 180,
};

export const CAMERAS = [
  { id: "CAM-1", name: "Main gate (entry)", img: "/images/banner-truck.jpg" },
  { id: "CAM-2", name: "Weighbridge deck", img: "/images/banner-mill-yard.jpg" },
  { id: "CAM-3", name: "Paddy unloading bay", img: "/images/banner-godown.jpg" },
  { id: "CAM-4", name: "Rice loading dock", img: "/images/banner-rice-bags.jpg" },
];

export function nowStamp(): string {
  const d = new Date();
  return `${DEMO_TODAY} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
export function minutesBetween(a: string, b: string): number {
  return Math.round((Date.parse(b.replace(" ", "T") + ":00Z") - Date.parse(a.replace(" ", "T") + ":00Z")) / 60000);
}
export function fmtMin(m: number): string {
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} m`;
}
export function hhmm(stamp?: string) {
  return stamp ? stamp.slice(11, 16) : "-";
}

/** The weight in force for a kind: the latest reading that is not pending or rejected. */
export function activeWeight(v: GateVisit, kind: Weighment["kind"]): Weighment | undefined {
  return [...v.weighments].reverse().find((w) => w.kind === kind && (w.status === "ok" || w.status === "approved"));
}
export function netOf(v: GateVisit): number | null {
  const g = activeWeight(v, "gross");
  const t = activeWeight(v, "tare");
  return g && t ? g.kg - t.kg : null;
}
/** First weight is gross for an incoming load, tare for a vehicle coming in empty to load. */
export function weighOrder(v: GateVisit): [Weighment["kind"], Weighment["kind"]] {
  return PURPOSE[v.purpose].inbound ? ["gross", "tare"] : ["tare", "gross"];
}
export function weighingsDone(v: GateVisit): boolean {
  return !!activeWeight(v, "gross") && !!activeWeight(v, "tare");
}
export function needsWeighing(v: GateVisit): boolean {
  return v.purpose === "paddy_in" || v.purpose === "rice_out" || v.purpose === "byproduct_out";
}

export interface Alert {
  level: "danger" | "warn";
  code: string;
  text: string;
}

export function visitAlerts(v: GateVisit, vehicles: TruckTare[], now = nowStamp()): Alert[] {
  const out: Alert[] = [];
  const reg = vehicles.find((x) => x.truckNo === v.vehicleNo);
  if (!reg && v.purpose !== "visitor") out.push({ level: "danger", code: "unregistered", text: "Unregistered vehicle" });
  if (reg?.blocked) out.push({ level: "danger", code: "blocked", text: "Blocked vehicle at gate" });
  const tare = activeWeight(v, "tare");
  if (tare && reg && reg.tareKg - tare.kg > TOL.tareVsRegisteredKg)
    out.push({ level: "danger", code: "tare_low", text: `Tare ${reg.tareKg - tare.kg} kg below registered weight` });
  const hist = reg?.tareLog?.filter((x) => x.ref !== v.id && x.ref !== v.refId).slice(-10) ?? [];
  if (tare && hist.length >= 3) {
    const avg = hist.reduce((a, x) => a + x.kg, 0) / hist.length;
    const dev = ((tare.kg - avg) / avg) * 100;
    if (Math.abs(dev) > TOL.tareVsHistoryPct && !out.some((a) => a.code === "tare_low"))
      out.push({ level: "warn", code: "tare_hist", text: `Tare ${dev > 0 ? "+" : ""}${dev.toFixed(1)}% vs this vehicle's history` });
  }
  const net = netOf(v);
  if (net !== null && v.declaredKg) {
    // outbound net includes the empty bags; take them off before comparing with the order
    const pack = !PURPOSE[v.purpose].inbound && v.check ? v.check.bags * bagTareKg(v.check.bagKg) : 0;
    const d = ((net - pack - v.declaredKg) / v.declaredKg) * 100;
    const tol = PURPOSE[v.purpose].inbound ? TOL.declaredPct : TOL.orderPct;
    if (Math.abs(d) > tol)
      out.push({
        level: PURPOSE[v.purpose].inbound ? "warn" : "danger",
        code: "net_diff",
        text: PURPOSE[v.purpose].inbound ? `Net ${d > 0 ? "+" : ""}${d.toFixed(1)}% vs supplier's challan` : `Loaded ${d > 0 ? "+" : ""}${d.toFixed(1)}% vs order quantity`,
      });
  }
  for (const kind of ["gross", "tare"] as const) {
    const ws = v.weighments.filter((w) => w.kind === kind && w.status !== "rejected");
    if (ws.length > 1) {
      const spread = Math.max(...ws.map((w) => w.kg)) - Math.min(...ws.map((w) => w.kg));
      if (spread > TOL.reweighKg) out.push({ level: "warn", code: "reweigh", text: `${kind === "gross" ? "Gross" : "Tare"} re-weighed, readings differ by ${spread} kg` });
    }
  }
  if (v.weighments.some((w) => w.status === "pending")) out.push({ level: "warn", code: "override", text: "Manual weight awaiting approval" });
  if (v.weighments.some((w) => w.status === "rejected")) out.push({ level: "warn", code: "override_rej", text: "Manual weight rejected: re-weigh on scale" });
  if (v.check && !v.check.ok) out.push({ level: "danger", code: "check", text: `Bag count mismatch: ${v.check.note}` });
  if (v.status === "waiting" && minutesBetween(v.arrivedAt, now) > TOL.waitMin) out.push({ level: "warn", code: "wait", text: `Waiting ${fmtMin(minutesBetween(v.arrivedAt, now))} at gate` });
  if (v.status === "inside" && v.inAt && minutesBetween(v.inAt, now) > TOL.insideMin) out.push({ level: "warn", code: "overstay", text: `Inside ${fmtMin(minutesBetween(v.inAt, now))}` });
  for (const f of v.flags ?? []) out.push({ level: "danger", code: "flag", text: f });
  return out;
}

/** Empty weight of one bag: jute for 25/50 kg, printed PP for retail packs. */
export function bagTareKg(bagKg: number): number {
  return bagKg >= 25 ? 0.65 : 0.09;
}

export function turnaround(v: GateVisit): number | null {
  return v.inAt && v.outAt ? minutesBetween(v.inAt, v.outAt) : null;
}

/** What must happen before a gate pass can be issued, or null if ready. */
export function passBlocker(v: GateVisit): string | null {
  if (v.status !== "inside") return "Vehicle is not inside";
  if (needsWeighing(v) && !weighingsDone(v)) return "Both weighments are needed";
  if (v.weighments.some((w) => w.status === "pending")) return "A manual weight is awaiting approval";
  if (needsWeighing(v) && !v.check) return v.purpose === "paddy_in" ? "Unloading not verified by godown" : "Loading not verified by godown";
  if (v.check && !v.check.ok) return "Bag count mismatch must be resolved";
  if (v.purpose === "paddy_in" && v.refKind !== "receipt") return "Purchase receipt not created";
  if ((v.purpose === "rice_out" || v.purpose === "byproduct_out") && v.refKind !== "order") return "No sales order linked";
  return null;
}

/** QR payload printed on the gate pass and checked at exit. */
export function passPayload(v: GateVisit): string {
  return `TBERP-GP|${v.gatePass?.no}|${v.vehicleNo}|${v.refId ?? ""}|${netOf(v) ?? 0}`;
}

/* ------------------------------------------------------------------ */
/* Seed history (last 14 days)                                          */
/* ------------------------------------------------------------------ */
export function buildGateVisits(i: {
  receipts: PaddyReceipt[];
  orders: SalesOrder[];
  customers: Customer[];
  suppliers: Supplier[];
  truckTares: TruckTare[];
  trucks: Truck[];
  trips: Trip[];
}): GateVisit[] {
  const r = rng(7311);
  const from = addDays(DEMO_TODAY, -13);
  const visits: GateVisit[] = [];
  let n = 5000;
  let gp = 400;
  const stamp = (d: string, mins: number) => `${d} ${String(Math.floor(mins / 60) % 24).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const names = ["Md. Alam", "Babul Mia", "Rafiq", "Shahjahan", "Kamal Hossain", "Jewel", "Rubel", "Sumon", "Liton Das", "Hanif"];
  const driverFor = new Map<string, { name: string; phone: string; licence: string }>();
  const driverOf = (plate: string) => {
    if (!driverFor.has(plate)) driverFor.set(plate, { name: r.pick(names), phone: `01${r.pick(["7", "8", "9", "5"])}${r.int(10000000, 99999999)}`, licence: `DK${r.int(1000000, 9999999)}L${r.int(10, 99)}` });
    return driverFor.get(plate)!;
  };

  // own fleet must be in the vehicle register
  for (const t of i.trucks) {
    if (!i.truckTares.some((x) => x.truckNo === t.regNo))
      i.truckTares.unshift({ truckNo: t.regNo, tareKg: t.capacityKg >= 15_000 ? 7200 : t.capacityKg >= 10_000 ? 5600 : 3400, owner: "Own fleet", capacityKg: t.capacityKg, kind: t.capacityKg <= 5000 ? "mini-truck" : "truck", registeredOn: "2024-02-01", driver: t.driver });
  }
  // empty-weight history: every past weighment of the vehicle
  for (const rec of i.receipts) {
    const v = i.truckTares.find((x) => x.truckNo === rec.truckNo);
    if (v) (v.tareLog ??= []).push({ date: rec.date, kg: rec.tareKg, ref: rec.id });
  }
  for (const v of i.truckTares) {
    const d = driverOf(v.truckNo);
    v.driver ??= d.name;
    v.driverPhone = d.phone;
    v.licence = d.licence;
  }

  // paddy deliveries
  for (const rec of i.receipts.filter((x) => x.date >= from)) {
    const s = i.suppliers.find((x) => x.id === rec.supplierId);
    const t0 = 6 * 60 + ((toMin(rec.time) - 6 * 60) % (12 * 60));
    const today = rec.date === DEMO_TODAY;
    const lastToday = today && rec === i.receipts.filter((x) => x.date === DEMO_TODAY).at(-1);
    const done = (!today || rec.status === "accepted" || rec.status === "paid") && !lastToday;
    const g = t0 + r.int(3, 10);
    const tr = g + r.int(55, 140);
    const out = tr + r.int(8, 25);
    visits.push({
      id: `GV-${++n}`,
      vehicleNo: rec.truckNo,
      driver: { name: rec.driver, ...(() => { const d = driverOf(rec.truckNo); return { phone: d.phone, licence: d.licence }; })() },
      purpose: "paddy_in",
      party: s?.name ?? rec.supplierId,
      refKind: "receipt",
      refId: rec.id,
      supplierId: rec.supplierId,
      varietyId: rec.varietyId,
      declaredKg: Math.round((rec.netKg * (1 + (r.chance(0.08) ? r.between(0.012, 0.02) : r.between(-0.005, 0.006)))) / 10) * 10,
      arrivedAt: stamp(rec.date, t0 - r.int(5, 35)),
      inAt: stamp(rec.date, t0),
      outAt: done ? stamp(rec.date, out) : undefined,
      status: done ? "exited" : "inside",
      camera: "CAM-1",
      weighments: [
        { id: `WM-${n}-1`, at: stamp(rec.date, g), kind: "gross", kg: rec.grossKg, mode: "scale", status: "ok", by: "gate" },
        { id: `WM-${n}-2`, at: stamp(rec.date, tr), kind: "tare", kg: rec.tareKg, mode: "scale", status: "ok", by: "gate" },
      ],
      check: { bags: Math.round(rec.netKg / 75), bagKg: 75, ok: true, note: "Unloaded into godown", by: "godown", at: stamp(rec.date, tr - 10) },
      gatePass: done ? { no: `GP-${rec.date.slice(2, 4)}${rec.date.slice(5, 7)}-${String(++gp).padStart(4, "0")}`, issuedAt: stamp(rec.date, out - 4), usedAt: stamp(rec.date, out) } : undefined,
    });
  }

  // rice & by-product dispatches
  const hired = i.truckTares.filter((x) => x.owner !== "Own fleet");
  for (const o of i.orders.filter((x) => x.challanNo && x.date >= from)) {
    const c = i.customers.find((x) => x.id === o.customerId);
    const kgv = o.lines.reduce((a, l) => a + l.kg, 0);
    const trip = i.trips.find((t) => t.ref === o.id);
    const plate = trip ? i.trucks.find((t) => t.id === trip.truckId)!.regNo : r.pick(hired).truckNo;
    const veh = i.truckTares.find((x) => x.truckNo === plate)!;
    const bagSize = o.lines[0].bagSize;
    const bags = Math.round(kgv / bagSize);
    const packKg = Math.round(bags * bagTareKg(bagSize));
    const tare = veh.tareKg + r.int(-25, 25);
    const t0 = r.int(9 * 60, 16 * 60);
    const loadEnd = t0 + r.int(50, 120);
    const out = loadEnd + r.int(10, 25);
    visits.push({
      id: `GV-${++n}`,
      vehicleNo: plate,
      driver: { name: trip ? i.trucks.find((t) => t.id === trip.truckId)!.driver : driverOf(plate).name, phone: driverOf(plate).phone, licence: driverOf(plate).licence },
      purpose: c?.type === "byproduct" ? "byproduct_out" : "rice_out",
      party: c?.name ?? o.customerId,
      refKind: "order",
      refId: o.id,
      declaredKg: kgv,
      arrivedAt: stamp(o.date, t0 - r.int(5, 30)),
      inAt: stamp(o.date, t0),
      outAt: stamp(o.date, out),
      status: "exited",
      camera: "CAM-4",
      weighments: [
        { id: `WM-${n}-1`, at: stamp(o.date, t0 + 5), kind: "tare", kg: tare, mode: "scale", status: "ok", by: "gate" },
        { id: `WM-${n}-2`, at: stamp(o.date, loadEnd), kind: "gross", kg: tare + kgv + packKg + Math.round(kgv * r.between(-0.002, 0.002)), mode: "scale", status: "ok", by: "gate" },
      ],
      check: { bags, bagKg: bagSize, ok: true, note: `${bags} bags loaded as per challan ${o.challanNo}`, by: "godown", at: stamp(o.date, loadEnd - 5) },
      gatePass: { no: `GP-${o.date.slice(2, 4)}${o.date.slice(5, 7)}-${String(++gp).padStart(4, "0")}`, issuedAt: stamp(o.date, out - 5), usedAt: stamp(o.date, out) },
    });
    (veh.tareLog ??= []).push({ date: o.date, kg: tare, ref: `GV-${n}` });
  }

  // a rice truck on site now: tare done, loading in progress
  const open = i.orders.find((o) => o.status === "confirmed" && i.customers.find((c) => c.id === o.customerId)?.type !== "byproduct");
  if (open) {
    const own = i.trucks.find((t) => t.status === "available") ?? i.trucks[0];
    const veh = i.truckTares.find((x) => x.truckNo === own.regNo)!;
    const t1 = 10 * 60 + 10;
    visits.push({
      id: `GV-${++n}`,
      vehicleNo: own.regNo,
      driver: { name: own.driver, phone: veh.driverPhone, licence: veh.licence },
      purpose: "rice_out",
      party: i.customers.find((c) => c.id === open.customerId)?.name ?? open.customerId,
      refKind: "order",
      refId: open.id,
      declaredKg: open.lines.reduce((a, l) => a + l.kg, 0),
      arrivedAt: stamp(DEMO_TODAY, t1 - 12),
      inAt: stamp(DEMO_TODAY, t1),
      status: "inside",
      camera: "CAM-4",
      weighments: [{ id: `WM-${n}-1`, at: stamp(DEMO_TODAY, t1 + 6), kind: "tare", kg: veh.tareKg + 15, mode: "scale", status: "ok", by: "gate" }],
    });
  }

  // a few stories for the demo
  const past = visits.filter((v) => v.status === "exited" && v.purpose === "rice_out");
  if (past[3]) {
    const v = past[3];
    const g = v.weighments.find((w) => w.kind === "gross")!;
    g.kg += Math.round((v.declaredKg ?? 0) * 0.009); // over-loaded vs order: caught at gate
    v.flags = ["Over-loaded vs challan: 6 extra bags off-loaded before exit"];
    v.check = { ...v.check!, ok: true, note: "Re-counted after off-loading 6 extra bags" };
  }
  const paddyPast = visits.filter((v) => v.status === "exited" && v.purpose === "paddy_in");
  if (paddyPast[5]) {
    const v = paddyPast[5];
    v.weighments.push({ id: `${v.weighments[1].id}-M`, at: v.weighments[1].at, kind: "tare", kg: v.weighments[1].kg, mode: "manual", reason: "Scale indicator offline (power cut), weight from second bridge", status: "approved", approvalId: "APR-0099", by: "gate" });
  }
  const t = (m: number) => stamp(DEMO_TODAY, m);
  visits.push(
    { id: `GV-${++n}`, vehicleNo: "Dhaka Metro-Ta 19-0071", driver: { name: "Unknown", phone: "" }, purpose: "visitor", party: "Says: delivering for 'Hossain Traders'", arrivedAt: t(7 * 60 + 40), status: "denied", denyReason: "No purpose or appointment; vehicle not registered", weighments: [], camera: "CAM-1", flags: ["Unregistered vehicle tried to enter"] },
    { id: `GV-${++n}`, vehicleNo: hired[2].truckNo, driver: { name: driverOf(hired[2].truckNo).name, phone: driverOf(hired[2].truckNo).phone, licence: driverOf(hired[2].truckNo).licence }, purpose: "paddy_in", party: i.suppliers[6].name, supplierId: i.suppliers[6].id, varietyId: "brri28", declaredKg: 12_400, arrivedAt: t(8 * 60 + 50), status: "waiting", weighments: [], camera: "CAM-1" },
    { id: `GV-${++n}`, vehicleNo: "Chatta Metro-Na 11-3388", driver: { name: "Sohel", phone: "01819456120" }, purpose: "service", party: "Thermax service engineer (boiler)", arrivedAt: t(9 * 60 + 5), status: "waiting", weighments: [], camera: "CAM-1" },
  );
  return visits;
}

export function canOverrideWeight(role: Role) {
  return role === "owner" || role === "manager";
}
