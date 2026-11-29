"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { BRAND, DEMO_TODAY, KG_PER_MAUND } from "./config";
import { PROC, paddyAmount, paddyDeduction, riceKey } from "./domain";
import { buildSeed, type DbState } from "./seed";
import type {
  Approval,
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
  }) => string;
  recordQc: (receiptId: string, moisture: number, dust: number) => void;
  acceptReceipt: (receiptId: string, ratePerMaund: number, godownId: string, deductAdvance: boolean) => void;
  payReceipt: (receiptId: string, method: PayMethod) => void;
  createBatch: (i: { varietyId: string; process: Process; paddyKg: number; shift: "A" | "B" }) => string | null;
  advanceBatch: (id: string) => void;
  completeBatch: (
    id: string,
    out: { rice: number; broken: number; bran: number; husk: number },
    kwh: number,
  ) => void;
  createOrder: (i: { customerId: string; lines: OrderLine[]; govContractId?: string }) => { id: string; needsApproval: boolean };
  decideApproval: (id: string, approve: boolean) => void;
  deliverOrder: (id: string, truckId?: string) => void;
  invoiceOrder: (id: string) => void;
  receivePayment: (i: {
    customerId: string;
    amount: number;
    method: PayMethod;
    cheque?: { bank: string; chequeNo: string; dueDate: string };
    note?: string;
  }) => void;
  setChequeStatus: (id: string, status: "pending" | "deposited" | "cleared" | "bounced") => void;
  giveAdvance: (supplierId: string, amount: number, method: PayMethod) => void;
  transferStock: (from: string, to: string, item: string, kg: number) => void;
  addRecord: <K extends Collections>(collection: K, record: DbState[K] extends Array<infer T> ? T : never) => void;
  updateRecord: <K extends Collections>(collection: K, id: string, patch: Record<string, unknown>) => void;
  log: (action: string, ref: string) => void;
  sendSms: (to: string, phone: string, text: string) => void;
}

export type Db = DbState & DbActions & { role: Role };

let actingRole: Role = "owner";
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
          log("Gate entry & weighment", id);
          return id;
        },

        recordQc: (receiptId, moisture, dust) => {
          const rec = get().receipts.find((r) => r.id === receiptId);
          if (!rec) return;
          const ded = paddyDeduction(rec.netKg, moisture, dust);
          set((s) => ({
            receipts: s.receipts.map((r) =>
              r.id === receiptId ? { ...r, moisture, dust, deductionKg: ded.total, acceptedKg: r.netKg - ded.total, status: "qc_done" } : r,
            ),
            qc: [
              {
                id: `QC-${counter("QC")}`,
                date: DEMO_TODAY,
                refKind: "receipt",
                refId: receiptId,
                moisture,
                broken: 3.5,
                chalky: 6,
                grainLengthMm: 6.2,
                foreign: dust,
                result: moisture > 18 ? "hold" : "pass",
                officer: "Nasrin Akter",
              },
              ...s.qc,
            ],
          }));
          log(`QC recorded: moisture ${moisture}%, dust ${dust}%`, receiptId);
        },

        acceptReceipt: (receiptId, rate, godownId, deductAdvance) => {
          const s0 = get();
          const rec = s0.receipts.find((r) => r.id === receiptId);
          if (!rec) return;
          const sup = s0.suppliers.find((x) => x.id === rec.supplierId)!;
          const v = s0.varieties.find((x) => x.id === rec.varietyId)!;
          const amount = paddyAmount(rec.acceptedKg, rate);
          const adv = deductAdvance ? Math.min(sup.advance, Math.round((amount * 0.25) / 1000) * 1000) : 0;
          set((s) => ({
            receipts: s.receipts.map((r) =>
              r.id === receiptId ? { ...r, ratePerMaund: rate, amount, advanceDeducted: adv, godownId, status: "accepted" } : r,
            ),
            suppliers: s.suppliers.map((x) =>
              x.id === sup.id ? { ...x, advance: x.advance - adv, payable: x.payable + amount - adv } : x,
            ),
            lots: [
              ...s.lots,
              { id: `LOT-${receiptId.slice(3)}`, receiptId, date: DEMO_TODAY, varietyId: rec.varietyId, godownId, kgIn: rec.acceptedKg, kgLeft: rec.acceptedKg, costPerKg: amount / rec.acceptedKg },
            ],
          }));
          addStock(godownId, `paddy:${rec.varietyId}`, rec.acceptedKg, receiptId, `Paddy received from ${sup.name}`);
          sendSms(
            sup.name,
            sup.phone,
            `${receiptId}: ${(rec.acceptedKg / KG_PER_MAUND).toFixed(1)} md ${v.name} received. Moisture ${rec.moisture}% deduction ${rec.deductionKg}kg. Bill ৳${amount.toLocaleString("en-IN")}${adv ? `, dadon adjusted ৳${adv.toLocaleString("en-IN")}` : ""}. -${BRAND.company}`,
          );
          log(`Paddy accepted @ ৳${rate}/md into ${godownId}`, receiptId);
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

        createBatch: ({ varietyId, process, paddyKg, shift }) => {
          const s0 = get();
          const lots = s0.lots
            .filter((l) => l.varietyId === varietyId && l.kgLeft > 0)
            .sort((a, b) => a.date.localeCompare(b.date));
          let need = paddyKg;
          let cost = 0;
          const used: { lotId: string; kg: number }[] = [];
          const lotUpdates = new Map<string, number>();
          for (const l of lots) {
            if (need <= 0) break;
            const take = Math.min(l.kgLeft, need);
            need -= take;
            cost += take * l.costPerKg;
            used.push({ lotId: l.id, kg: take });
            lotUpdates.set(l.id, l.kgLeft - take);
          }
          if (need > 0) return null;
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
          log(`Production batch created (${paddyKg} kg)`, id);
          return id;
        },

        advanceBatch: (id) => {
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
          const huskFuel = b.process === "parboiled" ? Math.round(b.paddyKg * PROC.huskFuelShare) : 0;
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
          log(`Batch completed, yield ${(yr * 100).toFixed(1)}%${flagged ? " (FLAGGED)" : ""}`, id);
        },

        createOrder: ({ customerId, lines, govContractId }) => {
          const s0 = get();
          const c = s0.customers.find((x) => x.id === customerId)!;
          const subtotal = Math.round(lines.reduce((a, l) => a + l.kg * l.rate, 0));
          const openOrders = s0.orders
            .filter((o) => o.customerId === customerId && (o.status === "confirmed" || o.status === "delivered"))
            .reduce((a, o) => a + o.total, 0);
          const exposure = c.receivable + openOrders + subtotal;
          const needsApproval = exposure > c.creditLimit;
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
          };
          const approvals: Approval[] = needsApproval
            ? [
                {
                  id: `APR-${counter("APR")}`,
                  date: DEMO_TODAY,
                  kind: "credit_limit",
                  refId: id,
                  title: `Credit limit exceeded: ${c.name}`,
                  detail: `Exposure ৳${exposure.toLocaleString("en-IN")} vs limit ৳${c.creditLimit.toLocaleString("en-IN")}`,
                  amount: subtotal,
                  requestedBy: actingRole,
                  status: "pending",
                },
                ...s0.approvals,
              ]
            : s0.approvals;
          set((s) => ({ orders: [...s.orders, order], approvals }));
          log(needsApproval ? "Order blocked: credit limit, sent for approval" : "Sales order confirmed", id);
          if (needsApproval)
            sendSms("Owner", "01711-000000", `Approval needed: ${id} for ${c.name}, ৳${subtotal.toLocaleString("en-IN")} exceeds credit limit. Open TB-ERP to approve.`);
          return { id, needsApproval };
        },

        decideApproval: (id, approve) => {
          const a = get().approvals.find((x) => x.id === id);
          if (!a) return;
          set((s) => ({
            approvals: s.approvals.map((x) =>
              x.id === id ? { ...x, status: approve ? "approved" : "rejected", decidedAt: DEMO_TODAY } : x,
            ),
            orders:
              a.kind === "credit_limit"
                ? s.orders.map((o) => (o.id === a.refId ? { ...o, status: approve ? "confirmed" : "cancelled" } : o))
                : s.orders,
          }));
          log(`${approve ? "Approved" : "Rejected"}: ${a.title}`, id);
          if (approve && a.kind === "payment" && get().suppliers.some((x) => x.id === a.refId)) get().giveAdvance(a.refId, a.amount, "bank");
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

        receivePayment: ({ customerId, amount, method, cheque, note }) => {
          const s0 = get();
          const c = s0.customers.find((x) => x.id === customerId)!;
          const pid = `PAY-${counter("PAY")}`;
          // allocate oldest first
          let left = amount;
          const orders = [...s0.orders]
            .filter((o) => o.customerId === customerId && o.status === "invoiced" && o.paid < o.total)
            .sort((a, b) => a.date.localeCompare(b.date));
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
            set((s) => ({
              lots: s.lots.flatMap((l) => {
                if (left <= 0 || l.godownId !== from || l.varietyId !== item.slice(6) || l.kgLeft <= 0) return [l];
                const take = Math.min(left, l.kgLeft);
                left -= take;
                if (take === l.kgLeft) return [{ ...l, godownId: to }];
                return [{ ...l, kgLeft: l.kgLeft - take, kgIn: l.kgIn - take }, { ...l, id: `${l.id}-T`, godownId: to, kgIn: take, kgLeft: take }];
              }),
            }));
          }
          log(`Stock transfer ${kgv} kg ${item} ${from} → ${to}`, ref);
        },

        addRecord: (collection, record) => {
          set((s) => ({ [collection]: [record, ...(s[collection] as unknown[])] }) as Partial<Db>);
          log(`Added record to ${String(collection)}`, (record as { id?: string }).id ?? "");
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
      name: "dhanerp-db-v5",
      storage: createJSONStorage(() => localStorage),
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
  authed: boolean;
  signIn: (r: Role) => void;
  signOut: () => void;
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
      authed: false,
      signIn: (role) => {
        setActingRole(role);
        set({ role, authed: true });
      },
      signOut: () => set({ authed: false, sidebarOpen: false }),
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
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ role: s.role, lang: s.lang, theme: s.theme, authed: s.authed }),
      onRehydrateStorage: () => (s) => {
        if (s) setActingRole(s.role);
      },
    },
  ),
);
