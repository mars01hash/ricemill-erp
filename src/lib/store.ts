"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { idbStorage, safeLocalStorage } from "./idb-storage";
import { BRAND, DEMO_TODAY, FY_LABEL, KG_PER_MAUND } from "./config";
import { PROC, itemRate, paddyAmount, paddyDeduction, priceFactor, riceKey } from "./domain";
import { nowStamp as nowStampFull, passBlocker } from "./gate";
import { STD, UNITS, occupancy, processState, readingDeviations, stageEndDeviations, stampNow } from "./parboil";
import { ASH_SHARE, DUST_SHARE } from "./byproduct";
import { lineCheck, priceFor } from "./commerce";
import { BAG_ITEM, MACHINES, TOL_G, bestBefore, brandFor, fgRecon, lotNumber, simulateWeigh, skuOf, weighStats } from "./fg";
import { BALANCE_KEY, COA, GO_LIVE, buildLedger, pnl } from "./ledger";
import { qualityAdjustment } from "./procurement";
import { gradePaddy, gradeRice, suggestResult } from "./qc";
import { COUNT_TOLERANCE_PCT } from "./warehouse";
import { previewNumber } from "./setup";
import { buildSeed, type DbState } from "./seed";
import { addDays } from "./util";
import type { SetupState } from "./setup";
import type {
  Approval,
  Budget,
  Journal,
  BpPrice,
  SalesReturn,
  WasteLog,
  ParboilRecord,
  ParboilStage,
  ProcessReading,
  Calibration,
  Lot,
  PestCheck,
  QcTest,
  Reservation,
  StockAdjustment,
  GateVisit,
  Weighment,
  Batch,
  BatchStage,
  OrderLine,
  PayMethod,
  Process,
  Role,
  SalesOrder,
} from "./types";
import { BATCH_STAGES } from "./types";

type Collections = {
  [K in keyof DbState]: DbState[K] extends unknown[] ? K : never;
}[keyof DbState];

function nowTime() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export interface DbActions {
  reset: () => void;
  gateEntry: (i: {
    supplierId: string;
    varietyId: string;
    truckNo: string;
    driver: string;
    grossKg: number;
    tareKg: number;
    brokerId?: string;
    poId?: string;
    visitId?: string;
  }) => string;
  arriveVehicle: (i: Omit<GateVisit, "id" | "arrivedAt" | "status" | "weighments">) => string;
  admitVehicle: (visitId: string) => void;
  denyVehicle: (visitId: string, reason: string) => void;
  recordWeighment: (visitId: string, kind: Weighment["kind"], kg: number, mode: Weighment["mode"], reason?: string) => Weighment["status"];
  verifyLoad: (visitId: string, bags: number, bagKg: number, note: string) => boolean;
  receiptFromVisit: (visitId: string) => string | null;
  dispatchFromVisit: (visitId: string) => string | null;
  issueGatePass: (visitId: string) => { ok: boolean; msg: string; no?: string };
  exitByPass: (code: string, vehicleNo?: string) => { ok: boolean; msg: string; visitId?: string };
  flagVisit: (visitId: string, text: string) => void;
  recordQc: (receiptId: string, moisture: number, dust: number, quality?: { broken: number; immature: number; damaged?: number; discolored?: number; purity?: number }) => void;
  addLabTest: (t: Omit<QcTest, "id" | "date" | "grade" | "approval">) => string;
  decideQc: (testId: string, approve: boolean, note?: string) => void;
  issueCertificate: (testId: string) => string | null;
  calibrate: (equipmentId: string, c: Calibration) => void;
  reserveLots: (lots: { lotId: string; kg: number }[], purpose: Reservation["purpose"], ref: string) => void;
  releaseReservation: (id: string) => void;
  moveLot: (lotId: string, locationId: string) => void;
  requestAdjustment: (a: Omit<StockAdjustment, "id" | "date" | "status" | "requestedBy" | "value">) => { id: string; applied: boolean };
  recordCount: (i: { godownId: string; item: string; physicalKg: number; lotId?: string; countedBy: string }) => { id: string; variancePct: number; adjustmentId?: string };
  addPestCheck: (p: Omit<PestCheck, "id">) => string;
  requestAccept: (receiptId: string, rate: number, godownId: string, deductAdvance: boolean) => string;
  cancelReceipt: (receiptId: string, kind: "cancelled" | "rejected", reason: string) => void;
  returnPurchase: (receiptId: string, kg: number, reason: string) => string | null;
  settleSupplier: (supplierId: string, method: PayMethod) => number;
  payBrokerCommission: (brokerId: string, amount: number, method: PayMethod) => void;
  acceptReceipt: (receiptId: string, ratePerMaund: number, godownId: string, deductAdvance: boolean) => void;
  payReceipt: (receiptId: string, method: PayMethod) => void;
  createBatch: (i: { varietyId: string; process: Process; paddyKg: number; shift: "A" | "B"; lots?: { lotId: string; kg: number }[]; reservationRef?: string }) => string | null;
  advanceBatch: (id: string) => void;
  startSoak: (id: string, i: { tankIds: string[]; waterL: number; waterTempC: number; targetHrs: number; operator: string }) => string | null;
  addProcessReading: (id: string, stage: ParboilStage, r: Omit<ProcessReading, "at" | "by">) => number;
  endSoak: (id: string, wetKg: number) => void;
  startSteam: (id: string, i: { boilerId: string; targetMin: number; operator: string }) => string | null;
  endSteam: (id: string, i: { fuelHuskKg: number; kwh: number }) => void;
  startDry: (id: string, i: { dryerIds: string[]; inletTempC: number; targetMoisture: number; initialMoisture: number; operator: string }) => string | null;
  endDry: (id: string, i: { finalMoisture: number; dryKg: number; fuelHuskKg: number; kwh: number }) => "done" | "redry";
  approveStage: (id: string, stage: ParboilStage, note?: string) => void;
  approveBatch: (id: string, note?: string) => void;
  completeBatch: (
    id: string,
    out: { rice: number; broken: number; bran: number; husk: number },
    kwh: number,
  ) => void;
  createOrder: (i: { customerId: string; lines: OrderLine[]; govContractId?: string; saleType?: SalesOrder["saleType"]; quotationId?: string; contractId?: string; dealerPoNo?: string; exchangeOf?: string }) => { id: string; needsApproval: boolean; reasons: string[] };
  cashSale: (i: { customerId: string; lines: OrderLine[]; method: PayMethod; saleType: "cash" | "spot" }) => string | null;
  cancelOrder: (id: string, reason: string) => void;
  convertQuotation: (quotationId: string) => { id: string; needsApproval: boolean; reasons: string[] } | null;
  salesReturn: (i: { orderId: string; item: string; kg: number; reason: string; condition: SalesReturn["condition"]; exchange?: { item: string; bagSize: OrderLine["bagSize"] } }) => string | null;
  settleDealer: (customerId: string, period: string, amounts: { commission: number; incentive: number }) => string;
  packRun: (i: { batchId?: string; item: string; packSize: OrderLine["bagSize"]; bags: number; shift: "A" | "B"; operator: string; brand: string }) => { ok: boolean; msg: string; lotId?: string };
  inspectLot: (lotId: string, i: { moisture?: number; broken?: number; sealOk: boolean; labelOk: boolean; note?: string }) => void;
  releaseLot: (lotId: string, approve: boolean, note?: string) => void;
  repackLot: (i: { fromLotId: string; fromBags: number; toPackSize: OrderLine["bagSize"]; reason: string }) => string | null;
  setBpPrice: (item: string, grade: BpPrice["grade"], rate: number) => void;
  applyStockLevels: (levels: { item: string; minKg: number; maxKg: number }[]) => void;
  postJournal: (j: Omit<Journal, "id" | "status" | "by">, opts?: { approvalOver?: number }) => { ok: boolean; msg: string; id?: string; pending?: boolean };
  transferFunds: (fromGL: string, toGL: string, amount: number, note: string, date?: string) => { ok: boolean; msg: string };
  closePeriod: (month: string) => { ok: boolean; msg: string };
  saveBudget: (b: Budget, submit: boolean) => void;
  decideBudget: (id: string, approve: boolean) => void;
  depositTax: (ids: string[], challanNo: string) => void;
  reconMatch: (ids: string[], through?: string) => void;
  fetchStatement: () => void;
  recordWaste: (w: Omit<WasteLog, "id">) => string;
  decideApproval: (id: string, approve: boolean) => void;
  deliverOrder: (id: string, truckId?: string) => void;
  invoiceOrder: (id: string) => void;
  receivePayment: (i: {
    customerId: string;
    amount: number;
    method: PayMethod;
    cheque?: { bank: string; chequeNo: string; dueDate: string };
    note?: string;
    orderId?: string; // settle this invoice first (cash sales)
  }) => void;
  setChequeStatus: (id: string, status: "pending" | "deposited" | "cleared" | "bounced") => void;
  giveAdvance: (supplierId: string, amount: number, method: PayMethod) => void;
  transferStock: (from: string, to: string, item: string, kg: number) => void;
  addRecord: <K extends Collections>(collection: K, record: DbState[K] extends Array<infer T> ? T : never) => void;
  updateRecord: <K extends Collections>(collection: K, id: string, patch: Record<string, unknown>) => void;
  setSetup: <K extends keyof SetupState>(key: K, value: SetupState[K], note: string) => void;
  log: (action: string, ref: string) => void;
  sendSms: (to: string, phone: string, text: string) => void;
}

export type Db = DbState & DbActions & { role: Role };

let actingRole: Role = "owner";
const ROLES_PHONE = { owner: "01711-000000" };
export function setActingRole(r: Role) {
  actingRole = r;
}

export const useDb = create<Db>()(
  persist(
    (set, get) => {
      const counter = (k: string) => {
        const c = { ...get().counters };
        c[k] = (c[k] ?? 1000) + 1;
        set({ counters: c });
        return c[k];
      };
      const addStock = (godownId: string, item: string, kgv: number, ref: string, note: string) => {
        const key = `${godownId}|${item}`;
        set((s) => ({
          stock: { ...s.stock, [key]: (s.stock[key] ?? 0) + kgv },
          moves: [
            ...s.moves,
            { id: `MV-${Date.now()}${Math.floor(Math.random() * 1000)}`, date: DEMO_TODAY, item, godownId, kg: Math.round(kgv), ref, note },
          ],
        }));
      };
      const moveMoney = (dir: "in" | "out", amount: number, method: PayMethod) => {
        const b = { ...get().balances };
        const sign = dir === "in" ? 1 : -1;
        if (method === "cash") b.cash += sign * amount;
        else if (method === "bkash") b.bkash += sign * amount;
        else if (method === "nagad") b.nagad += sign * amount;
        else b.bank += sign * amount;
        set({ balances: b });
      };
      const log = (action: string, ref: string) =>
        set((s) => ({
          audit: [{ id: `AU-${Date.now()}`, at: `${DEMO_TODAY} ${nowTime()}`, role: actingRole, action, ref }, ...s.audit],
        }));
      /** Paddy silo / bay in a godown with the most free space. */
      const leastFilledLocation = (godownId: string) => {
        const s = get();
        const fill = (id: string) => s.lots.filter((l) => l.locationId === id).reduce((a, l) => a + l.kgLeft, 0);
        return s.locations.filter((l) => l.godownId === godownId && l.forItem === "paddy").sort((a, b) => a.capacityKg - fill(a.id) - (b.capacityKg - fill(b.id))).at(-1)?.id;
      };
      const applyJournal = (j: Journal) => {
        set((s) => {
          const balances = { ...s.balances };
          const bankExtra = { ...s.bankExtra };
          let customers = s.customers;
          let suppliers = s.suppliers;
          for (const l of j.lines) {
            const k = BALANCE_KEY[l.account];
            if (k === "AC3" || k === "AC7") bankExtra[k] = (bankExtra[k] ?? 0) + l.dr - l.cr;
            else if (k) balances[k] += l.dr - l.cr;
            if (l.party?.kind === "customer" && l.account === "1210") customers = customers.map((c) => (c.id === l.party!.id ? { ...c, receivable: c.receivable + l.dr - l.cr } : c));
            if (l.party?.kind === "supplier" && l.account === "2120") suppliers = suppliers.map((x) => (x.id === l.party!.id ? { ...x, payable: x.payable + l.cr - l.dr } : x));
            if (l.party?.kind === "supplier" && l.account === "1220") suppliers = suppliers.map((x) => (x.id === l.party!.id ? { ...x, advance: x.advance + l.dr - l.cr } : x));
          }
          return { balances, bankExtra, customers, suppliers };
        });
      };
      const applyAdjustment = (adjId: string) => {
        const a = get().adjustments.find((x) => x.id === adjId);
        if (!a) return;
        addStock(a.godownId, a.item, a.kg, adjId, `Adjustment: ${a.reason}`);
        if (a.reason === "damaged to feed") addStock("G5", "damaged", -a.kg, adjId, `Damaged paddy from ${a.lotId ?? a.godownId}`);
        if (a.lotId)
          set((s) => ({
            lots: s.lots.map((l) => (l.id === a.lotId ? { ...l, kgLeft: Math.max(0, l.kgLeft + a.kg), damagedKg: a.reason === "damaged to feed" || a.reason === "pest damage" ? (l.damagedKg ?? 0) - a.kg : l.damagedKg } : l)),
          }));
      };
      const addTareLog = (truckNo: string, kg: number, ref: string) =>
        set((s) => ({ truckTares: s.truckTares.map((x) => (x.truckNo === truckNo ? { ...x, tareLog: [...(x.tareLog ?? []), { date: DEMO_TODAY, kg, ref }] } : x)) }));
      const sendSms = (to: string, phone: string, text: string) =>
        set((s) => ({ sms: [{ id: `SMS-${Date.now()}`, at: `${DEMO_TODAY} ${nowTime()}`, to, phone, text }, ...s.sms] }));

      return {
        ...buildSeed(),
        role: "owner" as Role,
        log,
        sendSms,
        reset: () => set({ ...buildSeed() }),

        gateEntry: (i) => {
          const id = `WB-${counter("WB")}`;
          const net = i.grossKg - i.tareKg;
          set((s) => ({
            receipts: [
              ...s.receipts,
              {
                id,
                date: DEMO_TODAY,
                time: nowTime(),
                supplierId: i.supplierId,
                varietyId: i.varietyId,
                brokerId: i.brokerId,
                poId: i.poId,
                truckNo: i.truckNo,
                driver: i.driver,
                grossKg: i.grossKg,
                tareKg: i.tareKg,
                netKg: net,
                moisture: 0,
                dust: 0,
                deductionKg: 0,
                acceptedKg: net,
                ratePerMaund: 0,
                amount: 0,
                advanceDeducted: 0,
                godownId: "G1",
                status: "weighed",
                shift: new Date().getHours() < 14 ? "A" : "B",
              },
            ],
          }));
          const vehicle = get().truckTares.find((x) => x.truckNo === i.truckNo);
          if (i.visitId) {
            set((s) => ({ gateVisits: s.gateVisits.map((v) => (v.id === i.visitId ? { ...v, refKind: "receipt", refId: id } : v)) }));
          } else {
            const at = nowStampFull();
            const sup = get().suppliers.find((x) => x.id === i.supplierId);
            const vid = `GV-${counter("GV")}`;
            set((s) => ({
              gateVisits: [
                {
                  id: vid,
                  vehicleNo: i.truckNo,
                  driver: { name: i.driver, phone: vehicle?.driverPhone, licence: vehicle?.licence },
                  purpose: "paddy_in",
                  party: sup?.name ?? i.supplierId,
                  refKind: "receipt",
                  refId: id,
                  supplierId: i.supplierId,
                  varietyId: i.varietyId,
                  arrivedAt: at,
                  inAt: at,
                  status: "inside",
                  camera: "CAM-1",
                  weighments: [
                    { id: `WM-${vid}-1`, at, kind: "gross", kg: i.grossKg, mode: "scale", status: "ok", by: actingRole },
                    { id: `WM-${vid}-2`, at, kind: "tare", kg: i.tareKg, mode: "scale", status: "ok", by: actingRole },
                  ],
                },
                ...s.gateVisits,
              ],
            }));
          }
          if (vehicle) addTareLog(i.truckNo, i.tareKg, id);
          log("Gate entry & weighment", id);
          return id;
        },

        arriveVehicle: (i) => {
          const id = `GV-${counter("GV")}`;
          const reg = get().truckTares.find((x) => x.truckNo === i.vehicleNo);
          const flags = [...(i.flags ?? [])];
          if (!reg && i.purpose !== "visitor") flags.push("Unregistered vehicle at gate");
          if (reg?.blocked) flags.push("Blocked vehicle at gate");
          set((s) => ({ gateVisits: [{ ...i, id, arrivedAt: nowStampFull(), status: "waiting", weighments: [], flags: flags.length ? flags : undefined }, ...s.gateVisits] }));
          if (flags.length) {
            const owner = ROLES_PHONE.owner;
            sendSms("Owner", owner, `GATE ALERT ${nowStampFull().slice(11)}: ${flags.join("; ")}. Vehicle ${i.vehicleNo}, driver ${i.driver.name}. -${BRAND.product}`);
          }
          log(`Vehicle arrived at gate: ${i.vehicleNo}${flags.length ? ` (${flags.join("; ")})` : ""}`, id);
          return id;
        },

        admitVehicle: (visitId) => {
          set((s) => ({ gateVisits: s.gateVisits.map((v) => (v.id === visitId && v.status === "waiting" ? { ...v, status: "inside", inAt: nowStampFull() } : v)) }));
          log("Vehicle let in", visitId);
        },

        denyVehicle: (visitId, reason) => {
          set((s) => ({ gateVisits: s.gateVisits.map((v) => (v.id === visitId ? { ...v, status: "denied", denyReason: reason } : v)) }));
          log(`Vehicle denied entry: ${reason}`, visitId);
        },

        recordWeighment: (visitId, kind, kg, mode, reason) => {
          const v = get().gateVisits.find((x) => x.id === visitId);
          if (!v) return "rejected";
          const manual = mode === "manual";
          const trusted = actingRole === "owner" || actingRole === "manager";
          const status: Weighment["status"] = !manual ? "ok" : trusted ? "approved" : "pending";
          const wid = `WM-${counter("WM")}`;
          const approvalId = manual && !trusted ? `APR-${counter("APR")}` : undefined;
          set((s) => ({
            gateVisits: s.gateVisits.map((x) => (x.id === visitId ? { ...x, weighments: [...x.weighments, { id: wid, at: nowStampFull(), kind, kg, mode, reason, status, approvalId, by: actingRole }] } : x)),
            approvals: approvalId
              ? [
                  { id: approvalId, date: DEMO_TODAY, kind: "weight_override", refId: `${visitId}:${wid}`, title: `Manual ${kind} weight · ${v.vehicleNo}`, detail: `${kg.toLocaleString("en-IN")} kg typed in. Reason: ${reason ?? "-"}`, amount: 0, requestedBy: actingRole, status: "pending" },
                  ...s.approvals,
                ]
              : s.approvals,
          }));
          if (kind === "tare" && status !== "pending") addTareLog(v.vehicleNo, kg, visitId);
          log(`${kind === "gross" ? "Gross" : "Tare"} weight ${kg} kg (${manual ? `manual: ${reason}` : "scale"})`, visitId);
          return status;
        },

        verifyLoad: (visitId, bags, bagKg, note) => {
          const v = get().gateVisits.find((x) => x.id === visitId);
          if (!v) return false;
          const gross = [...v.weighments].reverse().find((w) => w.kind === "gross" && (w.status === "ok" || w.status === "approved"));
          const tare = [...v.weighments].reverse().find((w) => w.kind === "tare" && (w.status === "ok" || w.status === "approved"));
          const reg = get().truckTares.find((x) => x.truckNo === v.vehicleNo);
          const expected = gross && tare ? gross.kg - tare.kg : gross && reg ? gross.kg - reg.tareKg : (v.declaredKg ?? 0);
          const counted = bags * bagKg;
          const tol = v.purpose === "paddy_in" ? 0.04 : 0.01; // paddy sacks vary; rice bags are packed to weight
          const ok = expected > 0 ? Math.abs(counted - expected) / expected <= tol : bags > 0;
          const text = ok ? note || `${bags} bags verified` : `${bags} × ${bagKg} kg = ${counted.toLocaleString("en-IN")} kg vs ${expected.toLocaleString("en-IN")} kg expected${note ? `. ${note}` : ""}`;
          set((s) => ({ gateVisits: s.gateVisits.map((x) => (x.id === visitId ? { ...x, check: { bags, bagKg, ok, note: text, by: actingRole, at: nowStampFull() } } : x)) }));
          log(`${v.purpose === "paddy_in" ? "Unloading" : "Loading"} ${ok ? "verified" : "MISMATCH"}: ${text}`, visitId);
          return ok;
        },

        receiptFromVisit: (visitId) => {
          const v = get().gateVisits.find((x) => x.id === visitId);
          if (!v || v.purpose !== "paddy_in" || v.refKind === "receipt" || !v.supplierId || !v.varietyId) return null;
          const g = [...v.weighments].reverse().find((w) => w.kind === "gross" && (w.status === "ok" || w.status === "approved"));
          const t = [...v.weighments].reverse().find((w) => w.kind === "tare" && (w.status === "ok" || w.status === "approved"));
          if (!g || !t) return null;
          return get().gateEntry({ supplierId: v.supplierId, varietyId: v.varietyId, truckNo: v.vehicleNo, driver: v.driver.name, grossKg: g.kg, tareKg: t.kg, poId: v.refKind === "po" ? v.refId : undefined, visitId });
        },

        dispatchFromVisit: (visitId) => {
          const v = get().gateVisits.find((x) => x.id === visitId);
          if (!v || v.refKind !== "order" || !v.refId) return null;
          const o = get().orders.find((x) => x.id === v.refId);
          if (!o) return null;
          if (o.status === "confirmed") {
            const own = get().trucks.find((t) => t.regNo === v.vehicleNo);
            get().deliverOrder(o.id, own?.id);
          }
          return get().orders.find((x) => x.id === v.refId)?.challanNo ?? null;
        },

        issueGatePass: (visitId) => {
          const v = get().gateVisits.find((x) => x.id === visitId);
          if (!v) return { ok: false, msg: "Visit not found" };
          const block = passBlocker(v);
          if (block) return { ok: false, msg: block };
          if (v.refKind === "order") {
            const o = get().orders.find((x) => x.id === v.refId);
            if (!o?.challanNo) return { ok: false, msg: "Issue the delivery challan first" };
          }
          if (v.gatePass) return { ok: true, msg: "Already issued", no: v.gatePass.no };
          const series = get().setup.numbering.find((x) => x.prefix === "GP");
          const seq = series?.next ?? counter("GP");
          const no = series ? previewNumber(series, DEMO_TODAY, FY_LABEL) : `GP-${seq}`;
          set((s) => ({
            gateVisits: s.gateVisits.map((x) => (x.id === visitId ? { ...x, gatePass: { no, issuedAt: nowStampFull() } } : x)),
            setup: series ? { ...s.setup, numbering: s.setup.numbering.map((x) => (x.id === series.id ? { ...x, next: x.next + 1 } : x)) } : s.setup,
          }));
          log(`Gate pass ${no} issued`, visitId);
          return { ok: true, msg: `Gate pass ${no} issued`, no };
        },

        exitByPass: (code, vehicleNo) => {
          const raw = code.trim();
          const parts = raw.startsWith("TBERP-GP|") ? raw.split("|") : null;
          const no = parts ? parts[1] : raw.toUpperCase();
          const v = get().gateVisits.find((x) => x.gatePass?.no === no);
          if (!v) return { ok: false, msg: `No gate pass ${no} in the system. Hold the vehicle.` };
          if (v.gatePass?.usedAt) {
            get().flagVisit(v.id, `Gate pass ${no} presented again after use`);
            return { ok: false, msg: `Gate pass ${no} was already used at ${v.gatePass.usedAt.slice(11)}. Hold the vehicle.`, visitId: v.id };
          }
          const plate = vehicleNo ?? (parts ? parts[2] : v.vehicleNo);
          if (plate !== v.vehicleNo) {
            get().flagVisit(v.id, `Gate pass ${no} shown on a different vehicle (${plate})`);
            return { ok: false, msg: `This pass belongs to ${v.vehicleNo}, not ${plate}. Hold the vehicle.`, visitId: v.id };
          }
          if (v.status !== "inside") return { ok: false, msg: "Vehicle is not recorded as inside.", visitId: v.id };
          const at = nowStampFull();
          set((s) => ({ gateVisits: s.gateVisits.map((x) => (x.id === v.id ? { ...x, status: "exited", outAt: at, gatePass: { ...x.gatePass!, usedAt: at } } : x)) }));
          log(`Vehicle exited on gate pass ${no}`, v.id);
          return { ok: true, msg: `${v.vehicleNo} cleared to exit.`, visitId: v.id };
        },

        flagVisit: (visitId, text) => {
          set((s) => ({ gateVisits: s.gateVisits.map((x) => (x.id === visitId ? { ...x, flags: [...(x.flags ?? []), text] } : x)) }));
          sendSms("Owner", ROLES_PHONE.owner, `GATE ALERT ${nowStampFull().slice(11)}: ${text}. -${BRAND.product}`);
          log(`Security alert: ${text}`, visitId);
        },

        recordQc: (receiptId, moisture, dust, quality) => {
          const rec = get().receipts.find((r) => r.id === receiptId);
          if (!rec) return;
          const ded = paddyDeduction(rec.netKg, moisture, dust);
          const broken = quality?.broken ?? 3.5;
          const immature = quality?.immature ?? 1.5;
          const damaged = quality?.damaged ?? 1;
          const discolored = quality?.discolored ?? 1;
          const purity = quality?.purity ?? 98;
          const sampleNo = `LS-${counter("LS")}`;
          const qcId = `QC-${counter("QC")}`;
          const tst = { refKind: "receipt" as const, moisture, broken, foreign: dust, damaged, purity };
          const result = suggestResult(tst);
          set((s) => ({
            receipts: s.receipts.map((r) =>
              r.id === receiptId
                ? { ...r, moisture, dust, broken, immature, sampleNo, qualityAdj: qualityAdjustment(broken, immature, damaged, discolored), deductionKg: ded.total, acceptedKg: r.netKg - ded.total, status: "qc_done" }
                : r,
            ),
            qc: [
              {
                id: qcId,
                date: DEMO_TODAY,
                refKind: "receipt",
                refId: receiptId,
                moisture,
                broken,
                chalky: 6,
                grainLengthMm: 6.2,
                foreign: dust,
                result,
                officer: actingRole === "qc" ? "Nasrin Akter" : actingRole,
                sampleId: sampleNo,
                immature,
                damaged,
                discolored,
                varietyFound: rec.varietyId,
                purity,
                grade: gradePaddy({ moisture, foreign: dust, broken, immature, damaged, discolored, purity }),
                equipmentIds: ["EQ-02", "EQ-03"],
                approval: result === "pass" ? { status: "approved", by: actingRole, at: DEMO_TODAY } : { status: "pending" },
              },
              ...s.qc,
            ],
            samples: [
              { id: sampleNo, date: DEMO_TODAY, time: nowTime(), refKind: "receipt", refId: receiptId, source: "Truck: top, middle and bottom probes (3 points)", qtyG: 1000, sealNo: `S${Date.now().toString().slice(-6)}`, collectedBy: "Gate", status: "tested", testId: qcId, retainUntil: addDays(DEMO_TODAY, 30) },
              ...s.samples,
            ],
          }));
          log(`QC recorded (${sampleNo}): moisture ${moisture}%, dust ${dust}%, broken ${broken}%`, receiptId);
        },

        acceptReceipt: (receiptId, rate, godownId, deductAdvance) => {
          const s0 = get();
          const rec = s0.receipts.find((r) => r.id === receiptId);
          if (!rec) return;
          const sup = s0.suppliers.find((x) => x.id === rec.supplierId)!;
          const v = s0.varieties.find((x) => x.id === rec.varietyId)!;
          const amount = paddyAmount(rec.acceptedKg, rate);
          const adv = deductAdvance ? Math.min(sup.advance, Math.round((amount * 0.25) / 1000) * 1000) : 0;
          const grnNo = `GRN-${counter("GRN")}`;
          set((s) => ({
            receipts: s.receipts.map((r) =>
              r.id === receiptId ? { ...r, ratePerMaund: rate, amount, advanceDeducted: adv, godownId, grnNo, pendingAccept: undefined, status: "accepted" } : r,
            ),
            suppliers: s.suppliers.map((x) =>
              x.id === sup.id ? { ...x, advance: x.advance - adv, payable: x.payable + amount - adv } : x,
            ),
            lots: [
              ...s.lots,
              {
                id: `LOT-${receiptId.slice(3)}`,
                receiptId,
                date: DEMO_TODAY,
                varietyId: rec.varietyId,
                godownId,
                kgIn: rec.acceptedKg,
                kgLeft: rec.acceptedKg,
                costPerKg: amount / rec.acceptedKg,
                locationId: leastFilledLocation(godownId),
                moistureIn: rec.moisture,
                moistureNow: Math.min(rec.moisture, 14),
              },
            ],
          }));
          addStock(godownId, `paddy:${rec.varietyId}`, rec.acceptedKg, receiptId, `Paddy received from ${sup.name}`);
          sendSms(
            sup.name,
            sup.phone,
            `${receiptId}: ${(rec.acceptedKg / KG_PER_MAUND).toFixed(1)} md ${v.name} received. Moisture ${rec.moisture}% deduction ${rec.deductionKg}kg. Bill ৳${amount.toLocaleString("en-IN")}${adv ? `, dadon adjusted ৳${adv.toLocaleString("en-IN")}` : ""}. -${BRAND.company}`,
          );
          log(`Paddy accepted @ ৳${rate}/md into ${godownId} (${grnNo})`, receiptId);
        },

        requestAccept: (receiptId, rate, godownId, deductAdvance) => {
          const s0 = get();
          const rec = s0.receipts.find((r) => r.id === receiptId)!;
          const sup = s0.suppliers.find((x) => x.id === rec.supplierId)!;
          const amount = paddyAmount(rec.acceptedKg, rate);
          const approvalId = `APR-${counter("APR")}`;
          set((s) => ({
            approvals: [
              {
                id: approvalId,
                date: DEMO_TODAY,
                kind: "purchase",
                refId: receiptId,
                title: `Paddy purchase ${receiptId} · ${sup.name}`,
                detail: `${(rec.acceptedKg / KG_PER_MAUND).toFixed(1)} md @ ৳${rate}/md into ${godownId}${rec.qualityAdj ? `, quality cut ৳${rec.qualityAdj}/md` : ""}`,
                amount,
                requestedBy: actingRole,
                status: "pending",
              },
              ...s.approvals,
            ],
            receipts: s.receipts.map((r) => (r.id === receiptId ? { ...r, pendingAccept: { rate, godownId, deduct: deductAdvance, approvalId } } : r)),
          }));
          log(`Purchase approval requested (${approvalId})`, receiptId);
          return approvalId;
        },

        cancelReceipt: (receiptId, kind, reason) => {
          const s0 = get();
          const rec = s0.receipts.find((r) => r.id === receiptId);
          if (!rec || (rec.status !== "weighed" && rec.status !== "qc_done")) return;
          const sup = s0.suppliers.find((x) => x.id === rec.supplierId);
          const pending = rec.pendingAccept?.approvalId;
          set((s) => ({
            receipts: s.receipts.filter((r) => r.id !== receiptId),
            receiptCancellations: [{ id: `CNL-${counter("CNL")}`, date: DEMO_TODAY, kind, reason, receipt: rec, by: actingRole }, ...s.receiptCancellations],
            approvals: pending ? s.approvals.map((a) => (a.id === pending ? { ...a, status: "rejected" as const, decidedAt: DEMO_TODAY } : a)) : s.approvals,
          }));
          if (sup && kind === "rejected") sendSms(sup.name, sup.phone, `${receiptId}: paddy rejected at QC (${reason}). Please collect truck ${rec.truckNo}. -${BRAND.company}`);
          log(`Gate entry ${kind}: ${reason}`, receiptId);
        },

        returnPurchase: (receiptId, kgv, reason) => {
          const s0 = get();
          const rec = s0.receipts.find((r) => r.id === receiptId);
          const lot = s0.lots.find((l) => l.receiptId === receiptId);
          if (!rec || !lot || kgv <= 0 || kgv > lot.kgLeft) return null;
          const amount = Math.round((kgv / KG_PER_MAUND) * rec.ratePerMaund);
          const id = `PRT-${counter("PRT")}`;
          set((s) => ({
            lots: s.lots.map((l) => (l.id === lot.id ? { ...l, kgLeft: l.kgLeft - kgv } : l)),
            suppliers: s.suppliers.map((x) => (x.id === rec.supplierId ? { ...x, payable: x.payable - amount } : x)),
            purchaseReturns: [{ id, date: DEMO_TODAY, receiptId, supplierId: rec.supplierId, varietyId: rec.varietyId, kg: kgv, rate: rec.ratePerMaund, amount, reason }, ...s.purchaseReturns],
          }));
          addStock(lot.godownId, `paddy:${rec.varietyId}`, -kgv, id, `Purchase return on ${receiptId}`);
          log(`Purchase return ${kgv} kg, debit note ৳${amount}`, id);
          return id;
        },

        settleSupplier: (supplierId, method) => {
          const due = get().receipts.filter((r) => r.supplierId === supplierId && r.status === "accepted");
          for (const r of due) get().payReceipt(r.id, method);
          return due.length;
        },

        payBrokerCommission: (brokerId, amount, method) => {
          const b = get().brokers.find((x) => x.id === brokerId);
          if (!b || amount <= 0) return;
          const pid = `PAY-${counter("PAY")}`;
          set((s) => ({
            brokers: s.brokers.map((x) => (x.id === brokerId ? { ...x, commissionPaid: (x.commissionPaid ?? 0) + amount } : x)),
            payments: [...s.payments, { id: pid, date: DEMO_TODAY, direction: "out", partyKind: "broker", partyId: brokerId, amount, method, ref: "COMMISSION", note: "Broker (dalali) commission" }],
          }));
          moveMoney("out", amount, method);
          sendSms(b.name, b.phone, `Commission ৳${amount.toLocaleString("en-IN")} paid by ${method}. -${BRAND.company}`);
          log(`Broker commission ৳${amount} paid`, pid);
        },

        payReceipt: (receiptId, method) => {
          const s0 = get();
          const rec = s0.receipts.find((r) => r.id === receiptId);
          if (!rec || rec.status !== "accepted") return;
          const sup = s0.suppliers.find((x) => x.id === rec.supplierId)!;
          const amt = rec.amount - rec.advanceDeducted;
          const pid = `PAY-${counter("PAY")}`;
          set((s) => ({
            receipts: s.receipts.map((r) => (r.id === receiptId ? { ...r, status: "paid" } : r)),
            suppliers: s.suppliers.map((x) => (x.id === sup.id ? { ...x, payable: x.payable - amt } : x)),
            payments: [
              ...s.payments,
              { id: pid, date: DEMO_TODAY, direction: "out", partyKind: "supplier", partyId: sup.id, amount: amt, method, ref: receiptId, note: "Paddy bill" },
            ],
          }));
          moveMoney("out", amt, method);
          sendSms(sup.name, sup.phone, `Payment ৳${amt.toLocaleString("en-IN")} sent by ${method} for ${receiptId}. Thank you. -${BRAND.company}`);
          log(`Supplier paid ৳${amt} by ${method}`, pid);
        },

        createBatch: ({ varietyId, process, paddyKg, shift, lots: chosen, reservationRef }) => {
          const s0 = get();
          // stock held for another plan or order is not issued
          const held = new Map<string, number>();
          for (const x of s0.reservations) if (x.status === "active" && x.lotId && x.ref !== reservationRef) held.set(x.lotId, (held.get(x.lotId) ?? 0) + x.kg);
          const plan: { lot: Lot; kg: number }[] = [];
          if (chosen) {
            for (const c of chosen) {
              const l = s0.lots.find((x) => x.id === c.lotId);
              if (!l || l.varietyId !== varietyId || c.kg > l.kgLeft - (held.get(l.id) ?? 0) + 0.5) return null;
              plan.push({ lot: l, kg: c.kg });
            }
            if (Math.abs(plan.reduce((a, x) => a + x.kg, 0) - paddyKg) > 1) return null;
          } else {
            let need = paddyKg;
            for (const l of s0.lots.filter((x) => x.varietyId === varietyId && x.kgLeft > 0).sort((a, b) => a.date.localeCompare(b.date))) {
              if (need <= 0) break;
              const take = Math.min(l.kgLeft - (held.get(l.id) ?? 0), need);
              if (take <= 0) continue;
              plan.push({ lot: l, kg: take });
              need -= take;
            }
            if (need > 0) return null;
          }
          let cost = 0;
          const used: { lotId: string; kg: number }[] = [];
          const lotUpdates = new Map<string, number>();
          for (const { lot: l, kg: take } of plan) {
            cost += take * l.costPerKg;
            used.push({ lotId: l.id, kg: take });
            lotUpdates.set(l.id, l.kgLeft - take);
          }
          const id = `BT-${counter("BT")}`;
          set((s) => ({
            lots: s.lots.map((l) => (lotUpdates.has(l.id) ? { ...l, kgLeft: lotUpdates.get(l.id)! } : l)),
            batches: [
              ...s.batches,
              { id, date: DEMO_TODAY, varietyId, process, lots: used, paddyKg, paddyCost: Math.round(cost), stage: "soaking", status: "planned", shift, supervisor: shift === "A" ? "Md. Rafiq (A)" : "Shahin Alam (B)" },
            ],
          }));
          for (const u of used) {
            const lot = s0.lots.find((l) => l.id === u.lotId)!;
            addStock(lot.godownId, `paddy:${varietyId}`, -u.kg, id, "Issued to production");
          }
          if (reservationRef) set((s) => ({ reservations: s.reservations.map((x) => (x.ref === reservationRef && x.status === "active" ? { ...x, status: "consumed" } : x)) }));
          log(`Production batch created (${paddyKg} kg${chosen ? ", lots chosen" : ", FIFO"})`, id);
          return id;
        },

        startSoak: (id, i) => {
          const s0 = get();
          const b = s0.batches.find((x) => x.id === id);
          if (!b || b.status !== "planned") return "Batch is not waiting to start";
          const busy = occupancy(s0.batches);
          const taken = i.tankIds.filter((t) => busy.has(t));
          if (taken.length) return `Tank ${taken.join(", ")} is in use`;
          if (s0.machines.find((m) => m.id === "M03")?.status === "breakdown") return "Soaking tanks are under breakdown repair";
          const cap = i.tankIds.length * (UNITS.find((u) => u.kind === "tank")?.capacityKg ?? 10_000);
          if (cap < b.paddyKg) return `Selected tanks hold ${cap.toLocaleString("en-IN")} kg; batch is ${b.paddyKg.toLocaleString("en-IN")} kg`;
          const at = stampNow();
          const first = { at, tempC: i.waterTempC, by: actingRole };
          const devs = readingDeviations("soak", first).map((d) => ({ at, stage: "soak" as const, ...d }));
          const rec: ParboilRecord = { soak: { tankIds: i.tankIds, paddyKg: b.paddyKg, waterL: i.waterL, fillStart: at, fillEnd: at, start: at, targetHrs: i.targetHrs, readings: [first], operator: i.operator }, approvals: [], deviations: devs };
          set((s) => ({ batches: s.batches.map((x) => (x.id === id ? { ...x, status: "in_progress", stage: "soaking", parboil: rec } : x)) }));
          log(`Soaking started in ${i.tankIds.join(", ")} (${i.waterL} L at ${i.waterTempC}°C)`, id);
          return null;
        },

        addProcessReading: (id, stage, r) => {
          const b = get().batches.find((x) => x.id === id);
          const p = b?.parboil;
          const st = p?.[stage];
          if (!b || !p || !st) return 0;
          const reading = { ...r, at: stampNow(), by: actingRole };
          const devs = readingDeviations(stage, reading, { targetMoisture: p.dry?.targetMoisture }).map((d) => ({ at: reading.at, stage, ...d }));
          set((s) => ({
            batches: s.batches.map((x) => (x.id === id ? { ...x, parboil: { ...p, [stage]: { ...st, readings: [...st.readings, reading] }, deviations: [...p.deviations, ...devs] } } : x)),
          }));
          for (const d of devs.filter((x) => x.level === "danger")) sendSms("Owner", ROLES_PHONE.owner, `PROCESS ALERT ${id}: ${d.text}. -${BRAND.product}`);
          log(`${stage} reading${r.tempC != null ? ` ${r.tempC}°C` : ""}${r.pressureBar != null ? ` ${r.pressureBar} bar` : ""}${r.moisture != null ? ` ${r.moisture}%` : ""}`, id);
          return devs.length;
        },

        endSoak: (id, wetKg) => {
          const b = get().batches.find((x) => x.id === id);
          const p = b?.parboil;
          if (!b || !p?.soak || p.soak.end) return;
          const next: ParboilRecord = { ...p, soak: { ...p.soak, end: stampNow(), wetKg } };
          next.deviations = [...p.deviations, ...stageEndDeviations("soak", next).map((d) => ({ at: next.soak!.end!, stage: "soak" as const, ...d }))];
          set((s) => ({ batches: s.batches.map((x) => (x.id === id ? { ...x, parboil: next } : x)) }));
          log(`Soaking ended, drained weight ${wetKg} kg`, id);
        },

        startSteam: (id, i) => {
          const s0 = get();
          const b = s0.batches.find((x) => x.id === id);
          const p = b?.parboil;
          if (!b || !p?.soak?.end) return "Finish soaking first";
          if (!p.approvals.some((a) => a.stage === "soak")) return "Soaking is not approved yet";
          if (occupancy(s0.batches).has(i.boilerId)) return "Boiler is steaming another batch";
          const unit = UNITS.find((u) => u.id === i.boilerId);
          const mc = s0.machines.find((m) => m.id === unit?.machineId);
          if (mc && (mc.status === "breakdown" || mc.status === "service")) return `${mc.name} is under ${mc.status}`;
          set((s) => ({ batches: s.batches.map((x) => (x.id === id ? { ...x, stage: "steaming", parboil: { ...p, steam: { boilerId: i.boilerId, start: stampNow(), targetMin: i.targetMin, readings: [], operator: i.operator } } } : x)) }));
          log("Steaming started", id);
          return null;
        },

        endSteam: (id, i) => {
          const b = get().batches.find((x) => x.id === id);
          const p = b?.parboil;
          if (!b || !p?.steam || p.steam.end) return;
          const next: ParboilRecord = { ...p, steam: { ...p.steam, end: stampNow(), fuelHuskKg: i.fuelHuskKg, kwh: i.kwh } };
          next.deviations = [...p.deviations, ...stageEndDeviations("steam", next).map((d) => ({ at: next.steam!.end!, stage: "steam" as const, ...d }))];
          set((s) => ({ batches: s.batches.map((x) => (x.id === id ? { ...x, parboil: next } : x)) }));
          log(`Steaming ended (${i.fuelHuskKg} kg husk, ${i.kwh} kWh)`, id);
        },

        startDry: (id, i) => {
          const s0 = get();
          const b = s0.batches.find((x) => x.id === id);
          const p = b?.parboil;
          if (!b || !p?.steam?.end) return "Finish steaming first";
          if (!p.approvals.some((a) => a.stage === "steam")) return "Steaming is not approved yet";
          const busy = occupancy(s0.batches);
          const taken = i.dryerIds.filter((d) => busy.has(d));
          if (taken.length) return `${taken.join(", ")} in use`;
          for (const d of i.dryerIds) {
            const mc = s0.machines.find((m) => m.id === UNITS.find((u) => u.id === d)?.machineId);
            if (mc && (mc.status === "breakdown" || mc.status === "service")) return `${mc.name} is under ${mc.status}`;
          }
          const wetKg = p.soak?.wetKg ?? Math.round(b.paddyKg * 1.29);
          const cap = i.dryerIds.reduce((a, d) => a + (UNITS.find((u) => u.id === d)?.capacityKg ?? 0), 0);
          if (cap < wetKg) return `Selected dryers hold ${cap.toLocaleString("en-IN")} kg; wet paddy is ${wetKg.toLocaleString("en-IN")} kg`;
          const at = stampNow();
          const first = { at, tempC: i.inletTempC, moisture: i.initialMoisture, by: actingRole };
          const devs = readingDeviations("dry", first, { targetMoisture: i.targetMoisture }).map((d) => ({ at, stage: "dry" as const, ...d }));
          set((s) => ({
            batches: s.batches.map((x) =>
              x.id === id ? { ...x, stage: "drying", parboil: { ...p, dry: { dryerIds: i.dryerIds, start: at, initialMoisture: i.initialMoisture, targetMoisture: i.targetMoisture, inletTempC: i.inletTempC, wetKg, passes: 1, readings: [first], operator: i.operator }, deviations: [...p.deviations, ...devs] } } : x,
            ),
          }));
          log(`Drying started in ${i.dryerIds.join(", ")} at ${i.inletTempC}°C`, id);
          return null;
        },

        endDry: (id, i) => {
          const b = get().batches.find((x) => x.id === id);
          const p = b?.parboil;
          if (!b || !p?.dry || p.dry.end) return "done";
          const at = stampNow();
          const reading = { at, moisture: i.finalMoisture, by: actingRole, note: "Final moisture test" };
          if (i.finalMoisture > STD.dry.finalMax) {
            // not dry enough: temper and send back for another pass
            const next: ParboilRecord = {
              ...p,
              dry: { ...p.dry, passes: p.dry.passes + 1, readings: [...p.dry.readings, reading], fuelHuskKg: (p.dry.fuelHuskKg ?? 0) + i.fuelHuskKg, kwh: (p.dry.kwh ?? 0) + i.kwh },
              deviations: [...p.deviations, { at, stage: "dry", level: "danger", text: `Final moisture ${i.finalMoisture}%, above ${STD.dry.finalMax}%: re-drying (pass ${p.dry.passes + 1})` }],
            };
            set((s) => ({ batches: s.batches.map((x) => (x.id === id ? { ...x, parboil: next } : x)) }));
            log(`Moisture ${i.finalMoisture}%: sent for re-drying`, id);
            return "redry";
          }
          const next: ParboilRecord = { ...p, dry: { ...p.dry, end: at, finalMoisture: i.finalMoisture, dryKg: i.dryKg, fuelHuskKg: (p.dry.fuelHuskKg ?? 0) + i.fuelHuskKg, kwh: (p.dry.kwh ?? 0) + i.kwh, readings: [...p.dry.readings, reading] } };
          next.deviations = [...p.deviations, ...stageEndDeviations("dry", next).map((d) => ({ at, stage: "dry" as const, ...d }))];
          set((s) => ({ batches: s.batches.map((x) => (x.id === id ? { ...x, parboil: next } : x)) }));
          log(`Drying finished at ${i.finalMoisture}%, ${i.dryKg} kg dried paddy`, id);
          return "done";
        },

        approveStage: (id, stage, note) => {
          const b = get().batches.find((x) => x.id === id);
          const p = b?.parboil;
          if (!b || !p || p.approvals.some((a) => a.stage === stage)) return;
          set((s) => ({
            batches: s.batches.map((x) => (x.id === id ? { ...x, stage: stage === "dry" ? "husking" : x.stage, parboil: { ...p, approvals: [...p.approvals, { stage, by: actingRole, at: stampNow(), note }] } } : x)),
          }));
          log(`${stage} approved${stage === "dry" ? ": released to milling" : ""}${note ? ` (${note})` : ""}`, id);
        },

        approveBatch: (id, note) => {
          set((s) => ({ batches: s.batches.map((x) => (x.id === id && x.status === "completed" ? { ...x, approvedBy: { role: actingRole, at: stampNow(), note } } : x)) }));
          log(`Batch completion approved${note ? `: ${note}` : ""}`, id);
        },

        advanceBatch: (id) => {
          const cur = get().batches.find((x) => x.id === id);
          if (cur?.parboil && processState(cur).stage !== "milling") return;
          if (cur?.process === "parboiled" && cur.status === "planned") return; // starts with soaking in the parboiling module
          set((s) => ({
            batches: s.batches.map((b) => {
              if (b.id !== id || b.status === "completed") return b;
              if (b.status === "planned") return { ...b, status: "in_progress" };
              const idx = BATCH_STAGES.indexOf(b.stage);
              let stages: readonly BatchStage[] = BATCH_STAGES;
              if (b.process === "atap") stages = BATCH_STAGES.filter((x) => x !== "soaking" && x !== "steaming");
              const cur = stages.indexOf(b.stage);
              const nxt = stages.at(Math.min(stages.length - 1, (cur < 0 ? idx : cur) + 1))!;
              return { ...b, stage: nxt };
            }),
          }));
          log("Batch moved to next stage", id);
        },

        completeBatch: (id, out, kwh) => {
          const s0 = get();
          const b = s0.batches.find((x) => x.id === id);
          if (!b) return;
          const v = s0.varieties.find((x) => x.id === b.varietyId)!;
          const loss = b.paddyKg - out.rice - out.broken - out.bran - out.husk;
          const yr = out.rice / b.paddyKg;
          const std = v.yieldRice - (b.process === "atap" ? 0.01 : 0);
          const flagged = yr < std - 0.02 ? `Head rice ${(yr * 100).toFixed(1)}% vs standard ${(std * 100).toFixed(1)}%` : undefined;
          if (b.parboil && processState(b).stage !== "milling") return;
          const pb = b.parboil ? (b.parboil.steam?.fuelHuskKg ?? 0) + (b.parboil.dry?.fuelHuskKg ?? 0) : 0;
          const huskFuel = b.process === "parboiled" ? pb || Math.round(b.paddyKg * PROC.huskFuelShare) : 0;
          const upd: Batch = {
            ...b,
            out: { ...out, loss },
            kwh,
            huskFuelKg: huskFuel,
            dieselL: Math.round(b.paddyKg * PROC.dieselPerKg),
            labourCost: Math.round((b.paddyKg / 40) * PROC.labourPerMaund),
            status: "completed",
            stage: "grading",
            completedAt: DEMO_TODAY,
            flagged,
          };
          set((s) => ({ batches: s.batches.map((x) => (x.id === id ? upd : x)) }));
          addStock("G3", riceKey(b.varietyId, b.process), out.rice, id, "Production output");
          addStock("G5", "broken", out.broken, id, "Production output");
          addStock("G5", "bran", out.bran, id, "Production output");
          addStock("G5", "husk", out.husk - huskFuel, id, "Production output (net of boiler fuel)");
          addStock("G5", "dust", Math.min(Math.max(0, loss), Math.round(b.paddyKg * DUST_SHARE)), id, "Polish dust from cyclone");
          addStock("G5", "ash", Math.round(huskFuel * ASH_SHARE), id, "Boiler ash");
          log(`Batch completed, yield ${(yr * 100).toFixed(1)}%${flagged ? " (FLAGGED)" : ""}`, id);
        },

        createOrder: ({ customerId, lines, govContractId, saleType, quotationId, contractId, dealerPoNo, exchangeOf }) => {
          const s0 = get();
          const c = s0.customers.find((x) => x.id === customerId)!;
          // price controls: below the cost floor or beyond the allowed discount needs the owner
          const priceIssues: string[] = [];
          for (const l of lines) {
            if (contractId || govContractId || exchangeOf) break;
            const pb = priceFor(s0, { item: l.item, customerId, grade: l.grade, bagSize: l.bagSize });
            const chk = lineCheck(pb, l.rate);
            if (chk.belowMin) priceIssues.push(`${l.item} at ৳${l.rate}/kg is below the ৳${pb.minPrice}/kg floor`);
            else if (chk.overDiscount) priceIssues.push(`${l.item}: ৳${(pb.list - l.rate).toFixed(2)}/kg off list (max ৳${pb.maxDiscount})`);
          }
          const subtotal = Math.round(lines.reduce((a, l) => a + l.kg * l.rate, 0));
          const openOrders = s0.orders
            .filter((o) => o.customerId === customerId && (o.status === "confirmed" || o.status === "delivered"))
            .reduce((a, o) => a + o.total, 0);
          const exposure = c.receivable + openOrders + subtotal;
          const overCredit = !exchangeOf && saleType !== "cash" && saleType !== "spot" && exposure > c.creditLimit;
          const needsApproval = overCredit || priceIssues.length > 0;
          const id = `SO-${counter("SO")}`;
          const order: SalesOrder = {
            id,
            date: DEMO_TODAY,
            customerId,
            lines,
            subtotal,
            vat: 0,
            total: subtotal,
            status: needsApproval ? "pending_approval" : "confirmed",
            paid: 0,
            createdBy: actingRole,
            govContractId,
            saleType: saleType ?? (c.type === "retail" ? "cash" : "credit"),
            quotationId,
            contractId,
            dealerPoNo,
            exchangeOf,
            salesRep: c.salesRep,
          };
          const newApprovals: Approval[] = [];
          if (overCredit)
            newApprovals.push({ id: `APR-${counter("APR")}`, date: DEMO_TODAY, kind: "credit_limit", refId: id, title: `Credit limit exceeded: ${c.name}`, detail: `Exposure ৳${exposure.toLocaleString("en-IN")} vs limit ৳${c.creditLimit.toLocaleString("en-IN")}`, amount: subtotal, requestedBy: actingRole, status: "pending" });
          if (priceIssues.length)
            newApprovals.push({ id: `APR-${counter("APR")}`, date: DEMO_TODAY, kind: "discount", refId: id, title: `Price below policy: ${c.name}`, detail: priceIssues.join("; "), amount: subtotal, requestedBy: actingRole, status: "pending" });
          const approvals = [...newApprovals, ...s0.approvals];
          const resv: Reservation[] = lines
            .filter((l) => l.item.startsWith("rice:"))
            .map((l) => ({ id: `RSV-${counter("RSV")}`, date: DEMO_TODAY, item: l.item, godownId: "G3", kg: l.kg, purpose: "sales", ref: id, status: "active", by: actingRole }));
          set((s) => ({ orders: [...s.orders, order], approvals, reservations: [...resv, ...s.reservations], quotations: quotationId ? s.quotations.map((q) => (q.id === quotationId ? { ...q, status: "accepted", orderId: id } : q)) : s.quotations }));
          log(needsApproval ? "Order blocked: credit limit, sent for approval" : "Sales order confirmed", id);
          if (needsApproval)
            sendSms("Owner", "01711-000000", `Approval needed: ${id} for ${c.name}, ৳${subtotal.toLocaleString("en-IN")}${overCredit ? " exceeds credit limit" : ""}${priceIssues.length ? " below price policy" : ""}. Open TB-ERP to approve.`);
          return { id, needsApproval, reasons: [...(overCredit ? ["credit limit"] : []), ...priceIssues] };
        },

        cashSale: (i) => {
          const r = get().createOrder({ customerId: i.customerId, lines: i.lines, saleType: i.saleType });
          if (r.needsApproval) return null;
          get().deliverOrder(r.id);
          get().invoiceOrder(r.id);
          const o = get().orders.find((x) => x.id === r.id)!;
          get().receivePayment({ customerId: i.customerId, amount: o.total, method: i.method, note: `${i.saleType === "spot" ? "Spot" : "Cash"} sale ${r.id}`, orderId: r.id });
          return r.id;
        },

        cancelOrder: (id, reason) => {
          const o = get().orders.find((x) => x.id === id);
          if (!o || (o.status !== "pending_approval" && o.status !== "confirmed")) return;
          set((s) => ({
            orders: s.orders.map((x) => (x.id === id ? { ...x, status: "cancelled", cancelReason: reason } : x)),
            reservations: s.reservations.map((x) => (x.ref === id && x.status === "active" ? { ...x, status: "released" } : x)),
            approvals: s.approvals.map((a) => (a.refId === id && a.status === "pending" ? { ...a, status: "rejected", decidedAt: DEMO_TODAY } : a)),
          }));
          log(`Order cancelled: ${reason}`, id);
        },

        convertQuotation: (quotationId) => {
          const q = get().quotations.find((x) => x.id === quotationId);
          if (!q || q.status !== "sent") return null;
          const r = get().createOrder({ customerId: q.customerId, lines: q.lines, quotationId, saleType: q.lines.reduce((a, l) => a + l.kg, 0) >= 25_000 ? "bulk" : "credit" });
          if (q.inquiryId) set((s) => ({ inquiries: s.inquiries.map((x) => (x.id === q.inquiryId ? { ...x, status: "quoted" } : x)) }));
          return r;
        },

        salesReturn: (i) => {
          const s0 = get();
          const o = s0.orders.find((x) => x.id === i.orderId);
          const line = o?.lines.find((l) => l.item === i.item);
          if (!o || !line || (o.status !== "delivered" && o.status !== "invoiced")) return null;
          const already = s0.salesReturns.filter((x) => x.orderId === o.id && x.item === i.item).reduce((a, x) => a + x.kg, 0);
          if (i.kg <= 0 || i.kg + already > line.kg) return null;
          const id = `SRN-${counter("SRN")}`;
          const amount = Math.round(i.kg * line.rate);
          const c = s0.customers.find((x) => x.id === o.customerId)!;
          if (i.condition === "resaleable") {
            addStock("G3", i.item, i.kg, id, `Sales return from ${c.name}`);
            const sku = skuOf(s0.setup.riceProducts, i.item);
            const lotId = lotNumber(sku, DEMO_TODAY, "R", line.bagSize, `-${id.slice(4)}`);
            set((s) => ({ fgLots: [{ id: lotId, item: i.item, grade: line.grade ?? "A", packSize: line.bagSize, bagsIn: Math.floor(i.kg / line.bagSize), bagsLeft: Math.floor(i.kg / line.bagSize), mfgDate: DEMO_TODAY, bestBefore: bestBefore(i.item, DEMO_TODAY), godownId: "G3", brand: brandFor(i.item, line.bagSize), status: "quarantine", source: "return" }, ...s.fgLots] }));
          } else addStock("G5", "broken", i.kg, id, `Damaged return from ${c.name}, downgraded to khud`);
          set((s) => ({
            salesReturns: [{ id, date: DEMO_TODAY, orderId: o.id, customerId: o.customerId, item: i.item, kg: i.kg, rate: line.rate, amount, reason: i.reason, condition: i.condition, kind: i.exchange ? "exchange" : "return" }, ...s.salesReturns],
            customers: o.status === "invoiced" && !i.exchange ? s.customers.map((x) => (x.id === c.id ? { ...x, receivable: x.receivable - amount } : x)) : s.customers,
          }));
          if (i.exchange) {
            // replacement goes out at the same value; nothing new to invoice
            const rate = line.rate;
            const r = get().createOrder({ customerId: c.id, lines: [{ item: i.exchange.item, kg: i.kg, rate, listRate: rate, bagSize: i.exchange.bagSize }], exchangeOf: o.id, saleType: "credit" });
            set((s) => ({ salesReturns: s.salesReturns.map((x) => (x.id === id ? { ...x, exchangeOrderId: r.id } : x)), orders: s.orders.map((x) => (x.id === r.id ? { ...x, total: 0, subtotal: 0 } : x)) }));
          }
          log(`Sales ${i.exchange ? "exchange" : "return"} ${i.kg} kg (${i.condition}): credit ৳${amount}`, id);
          return id;
        },

        settleDealer: (customerId, period, amounts) => {
          const id = `DST-${counter("DST")}`;
          const total = amounts.commission + amounts.incentive;
          set((s) => ({
            settlements: [{ id, date: DEMO_TODAY, customerId, period, commission: amounts.commission, incentive: amounts.incentive, returnsCredit: 0, total }, ...s.settlements],
            customers: s.customers.map((x) => (x.id === customerId ? { ...x, receivable: x.receivable - total } : x)),
          }));
          const c = get().customers.find((x) => x.id === customerId);
          if (c) sendSms(c.name, c.phone, `${period} settlement: commission ৳${amounts.commission.toLocaleString("en-IN")} + incentive ৳${amounts.incentive.toLocaleString("en-IN")} credited to your account. -${BRAND.company}`);
          log(`Dealer settlement ${period}: ৳${total} credited`, id);
          return id;
        },

        packRun: (i) => {
          const s0 = get();
          const loose = fgRecon(s0).find((r) => r.godownId === "G3" && r.item === i.item)?.loose ?? 0;
          const kgv = i.bags * i.packSize;
          if (kgv > loose + 1) return { ok: false, msg: `Only ${Math.floor(loose).toLocaleString("en-IN")} kg of unpacked ${i.item.split(":")[1]} rice in G3` };
          const bagItem = BAG_ITEM[i.packSize];
          const bag = s0.bags.find((b) => b.item === bagItem);
          const rejects = Math.max(0, Math.round(i.bags * 0.004));
          if (bag && bag.inStock < i.bags + rejects) return { ok: false, msg: `Only ${bag.inStock} ${bag.label} in store` };
          const samples = simulateWeigh(i.packSize);
          const weigh = weighStats(samples, i.packSize * 1000, TOL_G[i.packSize]);
          const runId = `PKR-${counter("PKR")}`;
          const lotId = lotNumber(skuOf(s0.setup.riceProducts, i.item), DEMO_TODAY, i.shift, i.packSize, `-${runId.slice(4)}`);
          const grade = i.batchId ? s0.qc.find((q) => q.refKind === "batch" && q.refId === i.batchId)?.grade ?? "A" : "A";
          set((s) => ({
            packRuns: [{ id: runId, date: DEMO_TODAY, shift: i.shift, batchId: i.batchId, item: i.item, packSize: i.packSize, machine: MACHINES[i.packSize], operator: i.operator, targetBags: i.bags, packedBags: i.bags, rejectBags: rejects, weigh, sealOk: true, printOk: true, lotId, bagItem, brand: i.brand }, ...s.packRuns],
            fgLots: [{ id: lotId, item: i.item, grade, batchId: i.batchId, packSize: i.packSize, bagsIn: i.bags, bagsLeft: i.bags, mfgDate: DEMO_TODAY, bestBefore: bestBefore(i.item, DEMO_TODAY), godownId: "G3", brand: i.brand, status: "quarantine", packRunId: runId, source: "production" }, ...s.fgLots],
            bags: s.bags.map((b) => (b.item === bagItem ? { ...b, inStock: b.inStock - i.bags - rejects } : b)),
          }));
          log(`Packing run ${runId}: ${i.bags} × ${i.packSize} kg, ${weigh.under} light of ${weigh.n} check-weighed`, lotId);
          return { ok: true, msg: weigh.under ? `${i.bags} bags packed. ${weigh.under} of ${weigh.n} check-weighs were underweight: hold for inspection.` : `${i.bags} bags packed into lot ${lotId}. Awaiting inspection.`, lotId };
        },

        inspectLot: (lotId, i) => {
          set((s) => ({ fgLots: s.fgLots.map((l) => (l.id === lotId ? { ...l, inspection: { ...i, by: actingRole, at: DEMO_TODAY } } : l)) }));
          log(`Finished goods inspected: seal ${i.sealOk ? "OK" : "FAIL"}, label ${i.labelOk ? "OK" : "FAIL"}`, lotId);
        },

        releaseLot: (lotId, approve, note) => {
          set((s) => ({ fgLots: s.fgLots.map((l) => (l.id === lotId ? { ...l, status: approve ? "released" : "rejected", release: { by: actingRole, at: DEMO_TODAY } } : l)) }));
          log(`${approve ? "Released for sale" : "Rejected: send for repacking"}${note ? ` (${note})` : ""}`, lotId);
        },

        repackLot: (i) => {
          const s0 = get();
          const src = s0.fgLots.find((l) => l.id === i.fromLotId);
          if (!src || i.fromBags <= 0 || i.fromBags > src.bagsLeft) return null;
          const kgIn = i.fromBags * src.packSize;
          const lossKg = Math.round(kgIn * 0.005);
          const toBags = Math.floor((kgIn - lossKg) / i.toPackSize);
          const bagItem = BAG_ITEM[i.toPackSize];
          const id = `RPK-${counter("RPK")}`;
          const newLotId = lotNumber(skuOf(s0.setup.riceProducts, src.item), DEMO_TODAY, "R", i.toPackSize, `-${id.slice(4)}`);
          set((s) => ({
            fgLots: [
              { ...src, id: newLotId, packSize: i.toPackSize, bagsIn: toBags, bagsLeft: toBags, brand: brandFor(src.item, i.toPackSize), status: "quarantine", source: "repack", packRunId: undefined, inspection: undefined, release: undefined },
              ...s.fgLots.map((l) => (l.id === src.id ? { ...l, bagsLeft: l.bagsLeft - i.fromBags } : l)),
            ],
            repacks: [{ id, date: DEMO_TODAY, fromLotId: src.id, fromBags: i.fromBags, toPackSize: i.toPackSize, toBags, lossKg, reason: i.reason, newLotId }, ...s.repacks],
            bags: s.bags.map((b) => (b.item === bagItem ? { ...b, inStock: b.inStock - toBags } : b)),
          }));
          addStock(src.godownId, src.item, -lossKg, id, "Repacking loss");
          log(`Repacked ${i.fromBags} × ${src.packSize} kg into ${toBags} × ${i.toPackSize} kg (${lossKg} kg loss)`, id);
          return id;
        },

        setBpPrice: (item, grade, rate) => {
          set((s) => ({ bpPrices: s.bpPrices.some((p) => p.item === item && p.grade === grade) ? s.bpPrices.map((p) => (p.item === item && p.grade === grade ? { ...p, rate } : p)) : [...s.bpPrices, { item, grade, rate }] }));
          log(`By-product price ${item} grade ${grade}: ৳${rate}/kg`, "PRICE");
        },

        applyStockLevels: (levels) => {
          set((s) => {
            const m = new Map(s.stockLevels.map((l) => [l.item, l]));
            for (const l of levels) m.set(l.item, { item: l.item, minKg: Math.round(l.minKg / 100) * 100, maxKg: Math.round(l.maxKg / 100) * 100 });
            return { stockLevels: [...m.values()] };
          });
          log(`Reorder levels updated from AI suggestion (${levels.length} items)`, "STOCK");
        },

        recordWaste: (w) => {
          const id = `WD-${counter("WD")}`;
          set((s) => ({ wasteLogs: [{ ...w, id }, ...s.wasteLogs] }));
          if (w.kind === "boiler ash") addStock("G5", "ash", -w.kg, id, `Ash disposed: ${w.method}`);
          if (w.kind === "spoiled grain") addStock("G5", "damaged", -Math.min(w.kg, Math.max(0, get().stock["G5|damaged"] ?? 0)), id, `Spoiled grain disposed: ${w.method}`);
          log(`Waste disposal: ${w.kg} kg ${w.kind} (${w.method})`, id);
          return id;
        },

        decideApproval: (id, approve) => {
          const a = get().approvals.find((x) => x.id === id);
          if (!a) return;
          set((s) => ({
            approvals: s.approvals.map((x) =>
              x.id === id ? { ...x, status: approve ? "approved" : "rejected", decidedAt: DEMO_TODAY } : x,
            ),
            orders:
              a.kind === "credit_limit" || a.kind === "discount"
                ? s.orders.map((o) => {
                    if (o.id !== a.refId || o.status !== "pending_approval") return o;
                    if (!approve) return { ...o, status: "cancelled", cancelReason: `${a.kind === "discount" ? "Price" : "Credit"} not approved` };
                    const others = s.approvals.some((x) => x.id !== id && x.refId === o.id && x.status === "pending");
                    return others ? o : { ...o, status: "confirmed" };
                  })
                : s.orders,
            reservations: !approve && (a.kind === "credit_limit" || a.kind === "discount") ? s.reservations.map((x) => (x.ref === a.refId && x.status === "active" ? { ...x, status: "released" } : x)) : s.reservations,
          }));
          log(`${approve ? "Approved" : "Rejected"}: ${a.title}`, id);
          if (approve && a.kind === "payment" && get().suppliers.some((x) => x.id === a.refId)) get().giveAdvance(a.refId, a.amount, "bank");
          if (a.kind === "journal") {
            const j = get().journals.find((x) => x.id === a.refId);
            if (j && j.status === "draft") {
              set((s) => ({ journals: s.journals.map((x) => (x.id === j.id ? { ...x, status: approve ? "posted" : "rejected" } : x)) }));
              if (approve) applyJournal({ ...j, status: "posted" });
            }
          }
          if (a.kind === "budget") {
            set((s) => ({ budgets: s.budgets.map((b) => (b.id === a.refId ? { ...b, status: approve ? "approved" : "rejected", approvedBy: approve ? actingRole : undefined } : b)) }));
          }
          if (a.kind === "stock_adjustment") {
            set((s) => ({ adjustments: s.adjustments.map((x) => (x.id === a.refId ? { ...x, status: approve ? "approved" : "rejected" } : x)) }));
            if (approve) applyAdjustment(a.refId);
          }
          if (a.kind === "qc_inspection") {
            set((s) => ({ qc: s.qc.map((q) => (q.id === a.refId ? { ...q, approval: { status: approve ? "approved" : "rejected", by: actingRole, at: DEMO_TODAY } } : q)) }));
          }
          if (a.kind === "weight_override") {
            const [vid, wid] = a.refId.split(":");
            const v = get().gateVisits.find((x) => x.id === vid);
            const w = v?.weighments.find((x) => x.id === wid);
            set((s) => ({ gateVisits: s.gateVisits.map((x) => (x.id === vid ? { ...x, weighments: x.weighments.map((y) => (y.id === wid ? { ...y, status: approve ? "approved" : "rejected" } : y)) } : x)) }));
            if (approve && v && w?.kind === "tare") addTareLog(v.vehicleNo, w.kg, vid);
          }
          if (a.kind === "purchase") {
            const rec = get().receipts.find((r) => r.id === a.refId);
            const p = rec?.pendingAccept;
            if (rec && p) {
              if (approve) get().acceptReceipt(rec.id, p.rate, p.godownId, p.deduct);
              else set((s) => ({ receipts: s.receipts.map((r) => (r.id === rec.id ? { ...r, pendingAccept: undefined } : r)) }));
            }
          }
        },

        deliverOrder: (id, truckId) => {
          const s0 = get();
          const o = s0.orders.find((x) => x.id === id);
          if (!o || o.status !== "confirmed") return;
          const c = s0.customers.find((x) => x.id === o.customerId)!;
          const ch = `CH-${counter("CH")}`;
          for (const l of o.lines) {
            const gd = l.item.startsWith("rice:") ? "G3" : "G5";
            addStock(gd, l.item, -l.kg, id, `Delivered to ${c.name}`);
          }
          // packed stock leaves first-expiry-first within the ordered pack size
          const fg = get().fgLots.map((x) => ({ ...x }));
          for (const l of o.lines.filter((x) => x.item.startsWith("rice:"))) {
            let bags = Math.ceil(l.kg / l.bagSize);
            for (const lot of fg.filter((x) => x.item === l.item && x.packSize === l.bagSize && x.status === "released" && x.godownId === "G3" && x.bagsLeft > 0).sort((a, b) => a.bestBefore.localeCompare(b.bestBefore))) {
              if (bags <= 0) break;
              const take = Math.min(bags, lot.bagsLeft);
              lot.bagsLeft -= take;
              bags -= take;
            }
          }
          set((s) => ({ fgLots: fg, reservations: s.reservations.map((x) => (x.ref === id && x.status === "active" ? { ...x, status: "consumed" } : x)) }));
          const kgv = o.lines.reduce((a, l) => a + l.kg, 0);
          set((s) => ({
            orders: s.orders.map((x) => (x.id === id ? { ...x, status: "delivered", challanNo: ch, truckId } : x)),
            trips: truckId
              ? [
                  { id: `TR-${Date.now()}`, date: DEMO_TODAY, truckId, direction: "outbound", from: "Mill", to: `${c.name}, ${c.district}`, kg: kgv, freight: Math.round(kgv * 0.8), ref: id },
                  ...s.trips,
                ]
              : s.trips,
          }));
          log(`Delivery challan ${ch} issued`, id);
        },

        invoiceOrder: (id) => {
          const s0 = get();
          const o = s0.orders.find((x) => x.id === id);
          if (!o || o.status !== "delivered") return;
          const inv = `INV-${counter("INV")}`;
          set((s) => ({
            orders: s.orders.map((x) => (x.id === id ? { ...x, status: "invoiced", invoiceNo: inv } : x)),
            customers: s.customers.map((c) => (c.id === o.customerId ? { ...c, receivable: c.receivable + o.total } : c)),
          }));
          log(`Invoice ${inv} (Mushak 6.3) issued`, id);
        },

        receivePayment: ({ customerId, amount, method, cheque, note, orderId }) => {
          const s0 = get();
          const c = s0.customers.find((x) => x.id === customerId)!;
          const pid = `PAY-${counter("PAY")}`;
          // allocate oldest first
          let left = amount;
          const orders = [...s0.orders]
            .filter((o) => o.customerId === customerId && o.status === "invoiced" && o.paid < o.total)
            .sort((a, b) => (a.id === orderId ? -1 : b.id === orderId ? 1 : a.date.localeCompare(b.date)));
          const paidMap = new Map<string, number>();
          for (const o of orders) {
            if (left <= 0) break;
            const take = Math.min(left, o.total - o.paid);
            paidMap.set(o.id, o.paid + take);
            left -= take;
          }
          const isPdc = method === "cheque" && cheque && cheque.dueDate > DEMO_TODAY;
          set((s) => ({
            payments: isPdc
              ? s.payments
              : [...s.payments, { id: pid, date: DEMO_TODAY, direction: "in", partyKind: "customer", partyId: customerId, amount, method, ref: cheque?.chequeNo ?? "", note: note ?? "Collection" }],
            customers: isPdc ? s.customers : s.customers.map((x) => (x.id === customerId ? { ...x, receivable: x.receivable - amount } : x)),
            orders: isPdc ? s.orders : s.orders.map((o) => (paidMap.has(o.id) ? { ...o, paid: paidMap.get(o.id)! } : o)),
            cheques: cheque
              ? [
                  { id: `CHQ-${Date.now().toString().slice(-4)}`, kind: "received", partyName: c.name, bank: cheque.bank, chequeNo: cheque.chequeNo, amount, issueDate: DEMO_TODAY, dueDate: cheque.dueDate, status: "pending" },
                  ...s.cheques,
                ]
              : s.cheques,
          }));
          if (!isPdc) moveMoney("in", amount, method);
          sendSms(c.name, c.phone, isPdc
            ? `Post-dated cheque ${cheque!.chequeNo} for ৳${amount.toLocaleString("en-IN")} received, due ${cheque!.dueDate}. -${BRAND.company}`
            : `Payment ৳${amount.toLocaleString("en-IN")} received by ${method}. Thank you. -${BRAND.company}`);
          log(isPdc ? `PDC received ৳${amount}` : `Collection ৳${amount} by ${method}`, pid);
        },

        setChequeStatus: (id, status) => {
          const ch = get().cheques.find((x) => x.id === id);
          if (!ch) return;
          set((s) => ({ cheques: s.cheques.map((x) => (x.id === id ? { ...x, status } : x)) }));
          if (status === "cleared" && ch.kind === "received") {
            const c = get().customers.find((x) => x.name === ch.partyName);
            if (c) {
              set((s) => ({
                customers: s.customers.map((x) => (x.id === c.id ? { ...x, receivable: x.receivable - ch.amount } : x)),
                payments: [...s.payments, { id: `PAY-${counter("PAY")}`, date: DEMO_TODAY, direction: "in", partyKind: "customer", partyId: c.id, amount: ch.amount, method: "cheque", ref: ch.chequeNo, note: "Cheque cleared" }],
              }));
              moveMoney("in", ch.amount, "bank");
            }
          }
          log(`Cheque ${ch.chequeNo} marked ${status}`, id);
        },

        giveAdvance: (supplierId, amount, method) => {
          const sup = get().suppliers.find((x) => x.id === supplierId);
          if (!sup) return;
          const pid = `PAY-${counter("PAY")}`;
          set((s) => ({
            suppliers: s.suppliers.map((x) => (x.id === supplierId ? { ...x, advance: x.advance + amount } : x)),
            payments: [...s.payments, { id: pid, date: DEMO_TODAY, direction: "out", partyKind: "supplier", partyId: supplierId, amount, method, ref: "DADON", note: "Advance (dadon) for paddy commitment" }],
          }));
          moveMoney("out", amount, method);
          sendSms(sup.name, sup.phone, `Dadon ৳${amount.toLocaleString("en-IN")} paid by ${method}. Outstanding dadon now ৳${(sup.advance + amount).toLocaleString("en-IN")}. -${BRAND.company}`);
          log(`Dadon advance ৳${amount} paid`, pid);
        },

        transferStock: (from, to, item, kgv) => {
          const ref = `TRF-${Date.now().toString().slice(-5)}`;
          addStock(from, item, -kgv, ref, `Transfer to ${to}`);
          addStock(to, item, kgv, ref, `Transfer from ${from}`);
          if (item.startsWith("paddy:")) {
            // move FIFO lots between godowns
            let left = kgv;
            const dest = leastFilledLocation(to);
            set((s) => ({
              lots: s.lots.flatMap((l) => {
                if (left <= 0 || l.godownId !== from || l.varietyId !== item.slice(6) || l.kgLeft <= 0) return [l];
                const take = Math.min(left, l.kgLeft);
                left -= take;
                if (take === l.kgLeft) return [{ ...l, godownId: to, locationId: dest }];
                return [{ ...l, kgLeft: l.kgLeft - take, kgIn: l.kgIn - take }, { ...l, id: `${l.id}-T`, godownId: to, locationId: dest, kgIn: take, kgLeft: take }];
              }),
            }));
          }
          log(`Stock transfer ${kgv} kg ${item} ${from} → ${to}`, ref);
        },

        addLabTest: (t) => {
          const s0 = get();
          const id = `QC-${counter("QC")}`;
          const grade = t.refKind === "batch" ? gradeRice(t, s0.setup.grades) : gradePaddy(t);
          const trusted = actingRole === "owner" || actingRole === "manager";
          const needs = t.result !== "pass" && !trusted;
          const approvalId = needs ? `APR-${counter("APR")}` : undefined;
          set((s) => ({
            qc: [{ ...t, id, date: DEMO_TODAY, grade, approval: needs ? { status: "pending" } : { status: "approved", by: actingRole, at: DEMO_TODAY } }, ...s.qc],
            samples: t.sampleId ? s.samples.map((x) => (x.id === t.sampleId ? { ...x, status: "tested", testId: id } : x)) : s.samples,
            approvals: approvalId
              ? [{ id: approvalId, date: DEMO_TODAY, kind: "qc_inspection", refId: id, title: `QC ${t.result.toUpperCase()}: ${t.refId}`, detail: `Moisture ${t.moisture}%, broken ${t.broken}%, FM ${t.foreign}%${t.purity != null ? `, purity ${t.purity}%` : ""}. Grade ${grade}`, amount: 0, requestedBy: actingRole, status: "pending" }, ...s.approvals]
              : s.approvals,
          }));
          log(`Lab test ${id} on ${t.refId}: ${t.result}, grade ${grade}`, id);
          return id;
        },

        decideQc: (testId, approve, note) => {
          set((s) => ({
            qc: s.qc.map((q) => (q.id === testId ? { ...q, approval: { status: approve ? "approved" : "rejected", by: actingRole, at: DEMO_TODAY, note } } : q)),
            approvals: s.approvals.map((a) => (a.kind === "qc_inspection" && a.refId === testId && a.status === "pending" ? { ...a, status: approve ? "approved" : "rejected", decidedAt: DEMO_TODAY } : a)),
          }));
          log(`QC inspection ${approve ? "approved" : "sent back for re-test"}${note ? `: ${note}` : ""}`, testId);
        },

        issueCertificate: (testId) => {
          const q = get().qc.find((x) => x.id === testId);
          if (!q || q.result !== "pass" || q.approval?.status === "pending") return null;
          if (q.certNo) return q.certNo;
          const no = `QCC-${DEMO_TODAY.slice(2, 4)}${DEMO_TODAY.slice(5, 7)}-${counter("QCC")}`;
          set((s) => ({ qc: s.qc.map((x) => (x.id === testId ? { ...x, certNo: no } : x)) }));
          log(`Quality certificate ${no} issued`, testId);
          return no;
        },

        calibrate: (equipmentId, c) => {
          set((s) => ({ labEquipment: s.labEquipment.map((e) => (e.id === equipmentId ? { ...e, calibrations: [...e.calibrations, c], status: c.result === "fail" ? "faulty" : "in use" } : e)) }));
          log(`Calibration recorded (${c.result})`, equipmentId);
        },

        reserveLots: (lots, purpose, ref) => {
          const s0 = get();
          const recs = lots
            .filter((x) => x.kg > 0)
            .map((x) => {
              const l = s0.lots.find((y) => y.id === x.lotId)!;
              return { id: `RSV-${counter("RSV")}`, date: DEMO_TODAY, lotId: l.id, item: `paddy:${l.varietyId}`, godownId: l.godownId, kg: x.kg, purpose, ref, status: "active" as const, by: actingRole };
            });
          set((s) => ({ reservations: [...recs, ...s.reservations] }));
          log(`Reserved ${recs.reduce((a, x) => a + x.kg, 0)} kg for ${ref}`, recs[0]?.id ?? "");
        },

        releaseReservation: (id) => {
          set((s) => ({ reservations: s.reservations.map((x) => (x.id === id ? { ...x, status: "released" } : x)) }));
          log("Reservation released", id);
        },

        moveLot: (lotId, locationId) => {
          const s0 = get();
          const l = s0.lots.find((x) => x.id === lotId);
          const to = s0.locations.find((x) => x.id === locationId);
          if (!l || !to) return;
          if (to.godownId !== l.godownId) {
            const ref = `TRF-${counter("TRF")}`;
            addStock(l.godownId, `paddy:${l.varietyId}`, -l.kgLeft, ref, `Lot ${l.id} moved to ${to.godownId}-${to.code}`);
            addStock(to.godownId, `paddy:${l.varietyId}`, l.kgLeft, ref, `Lot ${l.id} moved from ${l.godownId}`);
          }
          set((s) => ({ lots: s.lots.map((x) => (x.id === lotId ? { ...x, godownId: to.godownId, locationId } : x)), reservations: s.reservations.map((x) => (x.lotId === lotId ? { ...x, godownId: to.godownId } : x)) }));
          log(`Lot moved to ${to.godownId}-${to.code}`, lotId);
        },

        requestAdjustment: (a) => {
          const s0 = get();
          const id = `ADJ-${counter("ADJ")}`;
          const lot = a.lotId ? s0.lots.find((x) => x.id === a.lotId) : undefined;
          const rate = lot ? lot.costPerKg : itemRate(a.item, s0.varieties, priceFactor(DEMO_TODAY));
          const value = Math.round(a.kg * rate);
          const applied = actingRole === "owner";
          const approvalId = applied ? undefined : `APR-${counter("APR")}`;
          set((s) => ({
            adjustments: [{ ...a, id, date: DEMO_TODAY, value, status: applied ? "approved" : "pending", approvalId, requestedBy: actingRole }, ...s.adjustments],
            approvals: approvalId
              ? [{ id: approvalId, date: DEMO_TODAY, kind: "stock_adjustment", refId: id, title: `Stock adjustment: ${a.reason}`, detail: `${a.godownId} · ${a.item}${a.lotId ? ` · ${a.lotId}` : ""}: ${a.kg > 0 ? "+" : ""}${a.kg.toLocaleString("en-IN")} kg. ${a.note}`, amount: Math.abs(value), requestedBy: actingRole, status: "pending" }, ...s.approvals]
              : s.approvals,
          }));
          if (applied) applyAdjustment(id);
          log(`Stock adjustment ${applied ? "posted" : "requested"}: ${a.kg} kg ${a.item} (${a.reason})`, id);
          return { id, applied };
        },

        recordCount: (i) => {
          const s0 = get();
          const lot = i.lotId ? s0.lots.find((x) => x.id === i.lotId) : undefined;
          const systemKg = Math.round(lot ? lot.kgLeft : (s0.stock[`${i.godownId}|${i.item}`] ?? 0));
          const id = `SC-${counter("SC")}`;
          const variancePct = systemKg ? ((i.physicalKg - systemKg) / systemKg) * 100 : 0;
          set((s) => ({ stockCounts: [{ id, date: DEMO_TODAY, godownId: i.godownId, item: i.item, systemKg, physicalKg: i.physicalKg, countedBy: i.countedBy, lotId: i.lotId }, ...s.stockCounts] }));
          log(`Physical count: ${i.item} ${i.physicalKg} kg vs system ${systemKg} kg`, id);
          let adjustmentId: string | undefined;
          if (Math.abs(variancePct) > COUNT_TOLERANCE_PCT) {
            adjustmentId = get().requestAdjustment({ godownId: i.godownId, item: i.item, lotId: i.lotId, kg: i.physicalKg - systemKg, reason: "count variance", note: `Physical count ${id} by ${i.countedBy}`, countId: id }).id;
            set((s) => ({ stockCounts: s.stockCounts.map((c) => (c.id === id ? { ...c, adjustmentId } : c)) }));
          }
          return { id, variancePct, adjustmentId };
        },

        addPestCheck: (p) => {
          const id = `PC-${counter("PC")}`;
          set((s) => ({
            pestChecks: [...s.pestChecks, { ...p, id }],
            lots: p.locationId ? s.lots.map((l) => (l.locationId === p.locationId && l.kgLeft > 0 ? { ...l, moistureNow: p.moisture } : l)) : s.lots,
          }));
          if (p.severity >= 2) sendSms("Owner", ROLES_PHONE.owner, `GODOWN ALERT: ${p.finding} (severity ${p.severity}) at ${p.locationId ?? p.godownId}. Action: ${p.action}. -${BRAND.product}`);
          log(`Pest inspection: ${p.finding}, severity ${p.severity}, action ${p.action}`, id);
          return id;
        },

        postJournal: (j, opts) => {
          const s0 = get();
          const dr = j.lines.reduce((a, l) => a + l.dr, 0);
          const cr = j.lines.reduce((a, l) => a + l.cr, 0);
          if (!j.lines.length || Math.abs(dr - cr) > 0.5 || dr <= 0) return { ok: false, msg: `Not balanced: debits ৳${dr.toLocaleString("en-IN")}, credits ৳${cr.toLocaleString("en-IN")}` };
          if (j.lines.some((l) => !COA.some((a) => a.code === l.account))) return { ok: false, msg: "Unknown account on a line" };
          if (j.lines.some((l) => (l.account === "1210" || l.account === "2120") && !l.party)) return { ok: false, msg: "Receivable and payable lines need a customer or supplier" };
          const period = s0.setup.periods.find((p) => p.month === j.date.slice(0, 7));
          if (j.date < GO_LIVE) return { ok: false, msg: `Books start on ${GO_LIVE}` };
          if (period?.status === "closed") return { ok: false, msg: `${j.date.slice(0, 7)} is closed. Re-open it in Master Data → Fiscal periods.` };
          if (period?.status === "soft_closed" && actingRole !== "accountant" && actingRole !== "owner") return { ok: false, msg: `${j.date.slice(0, 7)} is soft-closed: only accounts can post` };
          const id = `${j.type}-${counter(`J${j.type}`)}`;
          const needs = actingRole !== "owner" && (j.type === "WO" || (opts?.approvalOver != null && dr > opts.approvalOver));
          const rec: Journal = { ...j, id, by: actingRole, status: needs ? "draft" : "posted" };
          set((s) => ({ journals: [...s.journals, rec] }));
          if (needs) {
            const aid = `APR-${counter("APR")}`;
            set((s) => ({ approvals: [{ id: aid, date: DEMO_TODAY, kind: "journal", refId: id, title: `${j.type === "WO" ? "Bad debt write-off" : "Voucher"} ${id}`, detail: `${j.narration} · ৳${dr.toLocaleString("en-IN")}`, amount: dr, requestedBy: actingRole, status: "pending" }, ...s.approvals] }));
            log(`Voucher ${id} sent for approval`, id);
            return { ok: true, msg: `${id} saved as draft: waiting for owner approval`, id, pending: true };
          }
          applyJournal(rec);
          log(`Voucher ${id} posted: ${j.narration} (৳${dr})`, id);
          return { ok: true, msg: `${id} posted`, id };
        },

        transferFunds: (fromGL, toGL, amount, note, date = DEMO_TODAY) => {
          if (fromGL === toGL || amount <= 0) return { ok: false, msg: "Pick two different accounts and an amount" };
          const key = BALANCE_KEY[fromGL];
          const s0 = get();
          const have = key === "AC3" || key === "AC7" ? s0.bankExtra[key] ?? 0 : key ? s0.balances[key] : 0;
          if (amount > have) return { ok: false, msg: `Only ৳${Math.round(have).toLocaleString("en-IN")} available` };
          const r = get().postJournal({ date, type: "CONTRA", ref: "Fund transfer", narration: note, lines: [{ account: toGL, dr: amount, cr: 0 }, { account: fromGL, dr: 0, cr: amount }] });
          return { ok: r.ok, msg: r.msg };
        },

        closePeriod: (month) => {
          const s0 = get();
          if (actingRole !== "owner" && actingRole !== "accountant") return { ok: false, msg: "Only accounts or the owner can close a period" };
          if (s0.journals.some((j) => j.status === "draft" && j.date.startsWith(month))) return { ok: false, msg: "Draft vouchers in this month are waiting for approval" };
          if (month >= DEMO_TODAY.slice(0, 7)) return { ok: false, msg: "The current month cannot be closed yet" };
          const L = buildLedger(s0);
          const profit = pnl(L, `${month}-01`, `${month}-31`).pat;
          set((s) => ({
            setup: { ...s.setup, periods: s.setup.periods.map((p) => (p.month === month ? { ...p, status: "closed" } : p)) },
            closings: [...s.closings, { period: month, by: actingRole, at: DEMO_TODAY, profit: Math.round(profit) }],
          }));
          log(`Accounting period ${month} closed (profit ৳${Math.round(profit)})`, month);
          return { ok: true, msg: `${month} closed. No more postings to it.` };
        },

        saveBudget: (b, submit) => {
          const exists = get().budgets.some((x) => x.id === b.id);
          const rec: Budget = { ...b, status: submit ? "submitted" : "draft", by: actingRole };
          set((s) => ({ budgets: exists ? s.budgets.map((x) => (x.id === b.id ? rec : x)) : [...s.budgets, rec] }));
          if (submit) set((s) => ({ approvals: [{ id: `APR-${counter("APR")}`, date: DEMO_TODAY, kind: "budget", refId: b.id, title: `Budget: ${b.label}`, detail: `${b.fy} · ৳${b.monthly.reduce((a, v) => a + v, 0).toLocaleString("en-IN")} for the year`, amount: b.monthly.reduce((a, v) => a + v, 0), requestedBy: actingRole, status: "pending" }, ...s.approvals] }));
          log(`Budget ${b.id} ${submit ? "submitted" : "saved"}`, b.id);
        },

        decideBudget: (id, approve) => {
          set((s) => ({
            budgets: s.budgets.map((b) => (b.id === id ? { ...b, status: approve ? "approved" : "rejected", approvedBy: approve ? actingRole : undefined } : b)),
            approvals: s.approvals.map((a) => (a.kind === "budget" && a.refId === id && a.status === "pending" ? { ...a, status: approve ? "approved" : "rejected", decidedAt: DEMO_TODAY } : a)),
          }));
          log(`Budget ${id} ${approve ? "approved" : "rejected"}`, id);
        },

        depositTax: (ids, challanNo) => {
          const recs = get().taxRecords.filter((t) => ids.includes(t.id) && !t.depositedOn);
          const total = recs.reduce((a, t) => a + t.amount, 0);
          if (!total) return;
          set((s) => ({ taxRecords: s.taxRecords.map((t) => (ids.includes(t.id) && !t.depositedOn ? { ...t, challanNo, depositedOn: DEMO_TODAY } : t)) }));
          get().postJournal({ date: DEMO_TODAY, type: "JV", ref: challanNo, narration: `Treasury challan ${challanNo}: VDS/TDS deposited`, lines: [{ account: "2220", dr: total, cr: 0 }, { account: "1120", dr: 0, cr: total }] });
          log(`Tax deposited ৳${total} by challan ${challanNo}`, challanNo);
        },

        reconMatch: (ids, through) => {
          set((s) => ({ bankRecon: { ...s.bankRecon, matched: [...new Set([...s.bankRecon.matched, ...ids])], reconciledThrough: through ?? s.bankRecon.reconciledThrough } }));
          if (through) log(`Bank reconciled up to ${through}`, "BANK");
        },

        fetchStatement: () => {
          set((s) => ({ bankRecon: { ...s.bankRecon, fetchedAt: `${DEMO_TODAY} ${nowTime()}` } }));
          log("Bank statement fetched from the bank", "BANK");
        },

        addRecord: (collection, record) => {
          set((s) => ({ [collection]: [record, ...(s[collection] as unknown[])] }) as Partial<Db>);
          log(`Added record to ${String(collection)}`, (record as { id?: string }).id ?? "");
        },
        setSetup: (key, value, note) => {
          set((s) => ({ setup: { ...s.setup, [key]: value } }));
          log(note, "SETUP");
        },
        updateRecord: (collection, id, patch) => {
          set(
            (s) =>
              ({
                [collection]: (s[collection] as { id: string }[]).map((x) => (x.id === id ? { ...x, ...patch } : x)),
              }) as Partial<Db>,
          );
          log(`Updated ${String(collection)} record`, id);
        },
      };
    },
    {
      name: "dhanerp-db-v12",
      storage: createJSONStorage(() => idbStorage),
      version: 1,
      partialize: (s) => {
        // persist data only (functions are recreated)
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(s)) if (typeof v !== "function") out[k] = v;
        return out as Partial<Db>;
      },
    },
  ),
);

// ---------------- UI store ----------------
export interface UiState {
  role: Role;
  lang: "en" | "bn";
  theme: "light" | "dark";
  sidebarOpen: boolean;
  collapsed: boolean;
  setCollapsed: (c: boolean) => void;
  setRole: (r: Role) => void;
  setLang: (l: "en" | "bn") => void;
  setTheme: (t: "light" | "dark") => void;
  setSidebar: (o: boolean) => void;
}

export const useUi = create<UiState>()(
  persist(
    (set) => ({
      role: "owner",
      lang: "en",
      theme: "light",
      sidebarOpen: false,
      collapsed: false,
      setCollapsed: (collapsed) => set({ collapsed }),
      setRole: (role) => {
        setActingRole(role);
        set({ role });
      },
      setLang: (lang) => set({ lang }),
      setTheme: (theme) => set({ theme }),
      setSidebar: (sidebarOpen) => set({ sidebarOpen }),
    }),
    {
      name: "dhanerp-ui",
      storage: createJSONStorage(() => safeLocalStorage),
      partialize: (s) => ({ role: s.role, lang: s.lang, theme: s.theme, collapsed: s.collapsed }),
      onRehydrateStorage: () => (s) => {
        if (s) setActingRole(s.role);
      },
    },
  ),
);
