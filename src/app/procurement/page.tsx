"use client";

import { HandCoins, Plus, Wheat } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTooltip, Legend as ChartLegend, SERIES, axisProps, barProps, gridProps, lineProps } from "@/components/charts";
import { Stars, SUP_TYPE } from "@/components/party";
import { Badge, Button, Card, Field, Input, Modal, PageBanner, PageHeader, Progress, Select, Sparkline, Stat, Table, Tabs, Toast } from "@/components/ui";
import { DEMO_TODAY, KG_PER_MAUND } from "@/lib/config";
import { priceFactor } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { IMG, photoCredit } from "@/lib/images";
import { MARKETS, marketRate, poReceivedMaund, purchaseType, supplierScore } from "@/lib/procurement";
import { useDb, useUi } from "@/lib/store";
import type { Negotiation, PayMethod, PurchaseOrder, PurchaseRequisition, Supplier } from "@/lib/types";
import { addDays, daysBetween, fmtDate, fmtDay, maund, num, pct, tk, tkShort, tons } from "@/lib/util";

type TabId = "monitor" | "orders" | "plan" | "prices" | "negotiations" | "returns" | "dadon";

export default function ProcurementPage() {
  const db = useDb();
  const t = useT();
  const [tab, setTab] = useState<TabId>("monitor");
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);
  const monthStart = DEMO_TODAY.slice(0, 8) + "01";
  const acc = useMemo(() => db.receipts.filter((r) => r.status === "accepted" || r.status === "paid"), [db.receipts]);
  const month = acc.filter((r) => r.date >= monthStart);
  const monthKg = month.reduce((a, r) => a + r.acceptedKg, 0);
  const monthAmt = month.reduce((a, r) => a + r.amount, 0);
  const openPo = db.purchaseOrders.filter((p) => p.status === "open");
  const pendingReq = db.requisitions.filter((r) => r.status === "pending").length;

  return (
    <div>
      <PageHeader title={t("Paddy Procurement")} />
      <PageBanner
        src={IMG.harvest}
        alt="Bullock carts bringing paddy harvest from the field"
        credit={photoCredit(IMG.harvest)}
        eyebrow="Aman season 2026 · paddy intake"
        title={`Paddy arriving from ${new Set(month.map((r) => db.suppliers.find((x) => x.id === r.supplierId)?.district)).size} districts this month`}
      />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Bought this month" value={tons(monthKg, 0)} sub={`${maund(monthKg)} · ${month.length} trucks`} icon={<Wheat size={16} />} />
        <Stat label="Purchase value" value={tkShort(monthAmt)} sub={`Avg ৳${num(monthAmt / (monthKg / KG_PER_MAUND || 1))}/md`} />
        <Stat label="Open purchase orders" value={openPo.length} sub={`${num(openPo.reduce((a, p) => a + Math.max(0, p.maund - poReceivedMaund(db.receipts, p.id)), 0))} md still to receive`} />
        <Stat label="Dadon outstanding" value={tkShort(db.suppliers.reduce((a, s) => a + s.advance, 0))} sub="Recovered from deliveries" icon={<HandCoins size={16} />} />
      </div>
      <Tabs<TabId>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "monitor", label: "Daily monitoring" },
          { id: "orders", label: `Requisitions & POs${pendingReq ? ` (${pendingReq})` : ""}` },
          { id: "plan", label: "Season plan & targets" },
          { id: "prices", label: "Market & variety prices" },
          { id: "negotiations", label: "Negotiations" },
          { id: "returns", label: "Returns & cancellations" },
          { id: "dadon", label: "Dadon advances" },
        ]}
      />
      {tab === "monitor" && <Monitor />}
      {tab === "orders" && <Orders onToast={setToast} />}
      {tab === "plan" && <Plan onToast={setToast} />}
      {tab === "prices" && <Prices onToast={setToast} />}
      {tab === "negotiations" && <Negotiations onToast={setToast} />}
      {tab === "returns" && <Returns onToast={setToast} />}
      {tab === "dadon" && <Dadon onToast={setToast} />}
      <Toast msg={toast} onDone={clearToast} />
    </div>
  );
}

type P = { onToast: (m: string) => void };
const useVName = () => {
  const varieties = useDb((s) => s.varieties);
  return (id: string) => varieties.find((v) => v.id === id)?.name ?? id;
};
const useSName = () => {
  const suppliers = useDb((s) => s.suppliers);
  return (id: string) => suppliers.find((v) => v.id === id)?.name ?? id;
};
const canManage = (r: string) => r === "owner" || r === "manager";

/* ------------------------------------------------------------------ */
/* Daily monitoring                                                    */
/* ------------------------------------------------------------------ */
function Monitor() {
  const db = useDb();
  const vName = useVName();
  const d = useMemo(() => {
    const acc = db.receipts.filter((r) => r.status !== "weighed");
    const season = db.procTargets;
    const seasonDays = season.length ? daysBetween(season[0].from, season[0].to) + 1 : 92;
    const dailyTarget = season.reduce((a, x) => a + x.targetMaund, 0) / seasonDays;
    const days = Array.from({ length: 14 }, (_, i) => addDays(DEMO_TODAY, i - 13)).map((day) => {
      const rs = acc.filter((r) => r.date === day);
      const kg = rs.reduce((a, r) => a + r.acceptedKg, 0);
      return { day: fmtDay(day), maund: Math.round(kg / KG_PER_MAUND), target: Math.round(dailyTarget), trucks: rs.length };
    });
    const today = acc.filter((r) => r.date === DEMO_TODAY);
    const todayKg = today.reduce((a, r) => a + r.acceptedKg, 0);
    const priced = today.filter((r) => r.ratePerMaund);
    const todayRate = priced.length ? priced.reduce((a, r) => a + r.ratePerMaund * r.acceptedKg, 0) / priced.reduce((a, r) => a + r.acceptedKg, 0) : 0;
    const monthStart = DEMO_TODAY.slice(0, 8) + "01";
    const month = acc.filter((r) => r.date >= monthStart && r.ratePerMaund);
    const byVar = new Map<string, { kg: number; amt: number; trucks: number }>();
    const byType = new Map<string, number>();
    for (const r of month) {
      const c = byVar.get(r.varietyId) ?? { kg: 0, amt: 0, trucks: 0 };
      c.kg += r.acceptedKg;
      c.amt += r.amount;
      c.trucks++;
      byVar.set(r.varietyId, c);
      const ty = purchaseType(r, db.suppliers.find((s) => s.id === r.supplierId));
      byType.set(ty, (byType.get(ty) ?? 0) + r.acceptedKg);
    }
    const varRows = [...byVar.entries()]
      .map(([vid, c]) => {
        const avg = c.amt / (c.kg / KG_PER_MAUND);
        const mkt = marketRate(db.marketPrices, vid);
        return { vid, maund: c.kg / KG_PER_MAUND, trucks: c.trucks, avg, mkt, amt: c.amt };
      })
      .sort((a, b) => b.maund - a.maund);
    const typeTotal = [...byType.values()].reduce((a, b) => a + b, 0) || 1;
    return { days, dailyTarget, today, todayKg, todayRate, varRows, byType: [...byType.entries()].map(([k, v]) => ({ k, pct: (v / typeTotal) * 100, md: v / KG_PER_MAUND })) };
  }, [db]);
  const queue = db.receipts.filter((r) => r.status === "weighed" || r.status === "qc_done").length;
  const todayMd = d.todayKg / KG_PER_MAUND;
  const mktToday = d.today.length ? marketRate(db.marketPrices, d.today[0].varietyId) : null;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Received today" value={`${num(todayMd)} md`} sub={`${pct((todayMd / d.dailyTarget) * 100, 0)} of ${num(d.dailyTarget)} md daily target`} />
        <Stat label="Trucks today" value={d.today.length} sub={`${queue} still at gate (QC / pricing)`} />
        <Stat label="Avg rate today" value={d.todayRate ? `৳${num(d.todayRate)}/md` : "-"} sub={mktToday ? `Market ৳${num(mktToday)} for ${vName(d.today[0].varietyId)}` : "No priced trucks yet"} />
        <Stat label="Deduction today" value={`${num(d.today.reduce((a, r) => a + r.deductionKg, 0))} kg`} sub="Moisture & dust, standard table" />
      </div>
      <div className="grid gap-4 xl:grid-cols-5">
        <Card title="Daily receipts vs target (maund)" className="xl:col-span-3">
          <div className="h-64">
            <ResponsiveContainer>
              <ComposedChart data={d.days} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="day" {...axisProps} interval={1} />
                <YAxis {...axisProps} width={48} />
                <Tooltip content={<ChartTooltip format={(v) => `${num(v)} md`} />} cursor={{ fill: "var(--card-3)", opacity: 0.5 }} />
                <Bar dataKey="maund" name="Received" fill={SERIES[0]} {...barProps} />
                <Line dataKey="target" name="Daily target" stroke={SERIES[2]} {...lineProps} strokeDasharray="5 4" />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <ChartLegend items={[{ label: "Received", color: SERIES[0] }, { label: "Daily target", color: SERIES[2], kind: "line" }]} />
        </Card>
        <Card title="Purchase channel this month" className="xl:col-span-2">
          <ul className="space-y-4">
            {d.byType.map((x) => (
              <li key={x.k}>
                <div className="mb-1 flex justify-between text-sm">
                  <span className="text-ink">{x.k}</span>
                  <span className="num text-muted">{num(x.md)} md · {pct(x.pct, 0)}</span>
                </div>
                <Progress value={x.pct} />
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <Card title="Variety-wise purchases this month" pad={false}>
        <Table
          rows={d.varRows}
          rowKey={(r) => r.vid}
          cols={[
            { key: "n", header: "Variety", cell: (r) => vName(r.vid) },
            { key: "t", header: "Trucks", align: "right", cell: (r) => r.trucks },
            { key: "m", header: "Maund", align: "right", cell: (r) => num(r.maund) },
            { key: "r", header: "Avg paid ৳/md", align: "right", cell: (r) => num(r.avg) },
            { key: "mk", header: "Market today", align: "right", cell: (r) => (r.mkt ? num(r.mkt) : "-") },
            { key: "vs", header: "vs market", align: "right", cell: (r) => (r.mkt ? <span className={r.avg > r.mkt ? "text-warn" : "text-ok"}>{r.avg > r.mkt ? "+" : ""}{pct(((r.avg - r.mkt) / r.mkt) * 100)}</span> : "-") },
            { key: "a", header: "Value", align: "right", cell: (r) => tk(r.amt) },
          ]}
        />
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Requisitions & purchase orders                                      */
/* ------------------------------------------------------------------ */
function Orders({ onToast }: P) {
  const db = useDb();
  const role = useUi((s) => s.role);
  const vName = useVName();
  const sName = useSName();
  const [req, setReq] = useState<PurchaseRequisition | null>(null);
  const [po, setPo] = useState<PurchaseOrder | null>(null);
  const traders = db.suppliers.filter((s) => s.type !== "farmer" && !s.profile?.blocked);
  const rateFor = (supplierId: string, varietyId: string) => {
    const a = db.agreements.find((x) => x.status === "active" && x.supplierId === supplierId && x.varietyIds.includes(varietyId));
    const m = marketRate(db.marketPrices, varietyId) ?? 0;
    return a ? (a.pricing === "fixed" ? a.rate : m + a.rate) : m;
  };
  const newPo = (r?: PurchaseRequisition): PurchaseOrder => {
    const v = r?.varietyId ?? "miniket";
    const sup = traders.find((s) => s.profile?.crops?.includes(v)) ?? traders[0];
    return { id: `PO-${2000 + db.purchaseOrders.length + 1}`, date: DEMO_TODAY, supplierId: sup.id, varietyId: v, maund: r?.maund ?? 1000, ratePerMaund: rateFor(sup.id, v), maxMoisture: 16, deliverBy: r?.neededBy ?? addDays(DEMO_TODAY, 14), requisitionId: r?.id, status: "open", terms: "Moisture above 14% deducted per standard table; payment within 3 days of GRN" };
  };
  const REQ_TONE = { pending: "warn", approved: "info", rejected: "danger", ordered: "ok" } as const;
  return (
    <div className="space-y-4">
      <Card
        pad={false}
        title="Purchase requisitions"
        actions={<Button size="sm" onClick={() => setReq({ id: `PRQ-${1000 + db.requisitions.length + 1}`, date: DEMO_TODAY, varietyId: "miniket", maund: 1000, neededBy: addDays(DEMO_TODAY, 10), reason: "", requestedBy: role, status: "pending" })}><Plus size={14} /> New requisition</Button>}
      >
        <Table
          rows={db.requisitions.slice().sort((a, b) => b.date.localeCompare(a.date))}
          rowKey={(r) => r.id}
          cols={[
            { key: "id", header: "No.", cell: (r) => r.id },
            { key: "d", header: "Date", cell: (r) => fmtDate(r.date) },
            { key: "v", header: "Variety", cell: (r) => vName(r.varietyId) },
            { key: "m", header: "Maund", align: "right", cell: (r) => num(r.maund) },
            { key: "n", header: "Needed by", cell: (r) => fmtDate(r.neededBy) },
            { key: "why", header: "Reason", cell: (r) => <span className="block max-w-[260px] truncate">{r.reason}</span> },
            { key: "s", header: "Status", cell: (r) => <Badge tone={REQ_TONE[r.status]}>{r.status === "ordered" ? `PO ${r.poId}` : r.status}</Badge> },
            {
              key: "x",
              header: "",
              cell: (r) => (
                <div className="flex justify-end gap-1.5">
                  {r.status === "pending" && canManage(role) && (
                    <>
                      <Button size="sm" variant="secondary" onClick={() => { db.updateRecord("requisitions", r.id, { status: "approved" }); onToast(`${r.id} approved.`); }}>Approve</Button>
                      <Button size="sm" variant="ghost" onClick={() => { db.updateRecord("requisitions", r.id, { status: "rejected" }); onToast(`${r.id} rejected.`); }}>Reject</Button>
                    </>
                  )}
                  {r.status === "approved" && canManage(role) && <Button size="sm" onClick={() => setPo(newPo(r))}>Raise PO</Button>}
                </div>
              ),
            },
          ]}
        />
      </Card>
      <Card pad={false} title="Paddy purchase orders" actions={canManage(role) && <Button size="sm" onClick={() => setPo(newPo())}><Plus size={14} /> New PO</Button>}>
        <Table
          rows={db.purchaseOrders.slice().sort((a, b) => b.date.localeCompare(a.date))}
          rowKey={(p) => p.id}
          cols={[
            { key: "id", header: "PO", cell: (p) => <div>{p.id}<div className="text-[11px] font-normal text-muted">{fmtDate(p.date)}</div></div> },
            { key: "s", header: "Supplier", cell: (p) => <div className="max-w-[200px] truncate">{sName(p.supplierId)}<div className="text-[11px] text-muted">{p.brokerId ? `via ${db.brokers.find((b) => b.id === p.brokerId)?.name}` : "Direct"}</div></div> },
            { key: "v", header: "Variety", cell: (p) => vName(p.varietyId) },
            { key: "r", header: "Rate ৳/md", align: "right", cell: (p) => num(p.ratePerMaund) },
            {
              key: "rc",
              header: "Received / ordered",
              cell: (p) => {
                const got = poReceivedMaund(db.receipts, p.id);
                return (
                  <div className="w-40">
                    <div className="num mb-1 text-xs">{num(got)} / {num(p.maund)} md</div>
                    <Progress value={(got / p.maund) * 100} tone={got >= p.maund ? "ok" : "brand"} />
                  </div>
                );
              },
            },
            { key: "db", header: "Deliver by", cell: (p) => <span className={p.status === "open" && p.deliverBy < DEMO_TODAY ? "text-danger" : ""}>{fmtDate(p.deliverBy)}</span> },
            { key: "st", header: "Status", cell: (p) => <Badge tone={p.status === "open" ? "info" : p.status === "closed" ? "ok" : "neutral"}>{p.status}</Badge> },
            {
              key: "x",
              header: "",
              cell: (p) =>
                p.status === "open" &&
                canManage(role) && (
                  <div className="flex justify-end gap-1.5">
                    <Button size="sm" variant="secondary" onClick={() => { db.updateRecord("purchaseOrders", p.id, { status: "closed" }); onToast(`${p.id} closed.`); }}>Close</Button>
                    <Button size="sm" variant="ghost" onClick={() => { db.updateRecord("purchaseOrders", p.id, { status: "cancelled", terms: `Cancelled ${DEMO_TODAY}` }); onToast(`${p.id} cancelled.`); }}>Cancel</Button>
                  </div>
                ),
            },
          ]}
        />
      </Card>
      {req && (
        <Modal
          open
          onClose={() => setReq(null)}
          title={`New requisition ${req.id}`}
          footer={
            <>
              <Button variant="secondary" onClick={() => setReq(null)}>Cancel</Button>
              <Button onClick={() => { if (!req.reason.trim() || req.maund <= 0) return onToast("Enter quantity and a reason."); db.addRecord("requisitions", req); onToast(`${req.id} sent for approval.`); setReq(null); }}>Submit</Button>
            </>
          }
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Variety"><Select value={req.varietyId} onChange={(e) => setReq({ ...req, varietyId: e.target.value })} options={db.varieties.map((v) => ({ value: v.id, label: v.name }))} /></Field>
            <Field label="Quantity (maund)"><Input type="number" value={req.maund} onChange={(e) => setReq({ ...req, maund: Number(e.target.value) })} /></Field>
            <Field label="Needed by"><Input type="date" value={req.neededBy} onChange={(e) => setReq({ ...req, neededBy: e.target.value })} /></Field>
            <Field label="Reason" className="sm:col-span-2"><Input value={req.reason} onChange={(e) => setReq({ ...req, reason: e.target.value })} placeholder="e.g. Dealer orders, stock cover low" /></Field>
          </div>
        </Modal>
      )}
      {po && (
        <Modal
          open
          wide
          onClose={() => setPo(null)}
          title={`Purchase order ${po.id}`}
          footer={
            <>
              <Button variant="secondary" onClick={() => setPo(null)}>Cancel</Button>
              <Button
                onClick={() => {
                  if (po.maund <= 0 || po.ratePerMaund <= 0) return onToast("Enter quantity and rate.");
                  db.addRecord("purchaseOrders", po);
                  if (po.requisitionId) db.updateRecord("requisitions", po.requisitionId, { status: "ordered", poId: po.id });
                  const s = db.suppliers.find((x) => x.id === po.supplierId)!;
                  db.sendSms(s.name, s.phone, `${po.id}: ${num(po.maund)} md ${vName(po.varietyId)} @ ৳${po.ratePerMaund}/md, deliver by ${fmtDate(po.deliverBy)}, max moisture ${po.maxMoisture}%.`);
                  onToast(`${po.id} issued. SMS sent to supplier.`);
                  setPo(null);
                }}
              >
                Issue PO
              </Button>
            </>
          }
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Supplier" className="sm:col-span-2">
              <Select value={po.supplierId} onChange={(e) => setPo({ ...po, supplierId: e.target.value, ratePerMaund: rateFor(e.target.value, po.varietyId) })} options={traders.map((s) => ({ value: s.id, label: `${s.name} (${SUP_TYPE[s.type]}, ${s.district})` }))} />
            </Field>
            <Field label="Broker"><Select value={po.brokerId ?? ""} onChange={(e) => setPo({ ...po, brokerId: e.target.value || undefined })} options={[{ value: "", label: "Direct (no broker)" }, ...db.brokers.map((b) => ({ value: b.id, label: `${b.name} · ৳${b.ratePerMaund}/md` }))]} /></Field>
            <Field label="Variety"><Select value={po.varietyId} onChange={(e) => setPo({ ...po, varietyId: e.target.value, ratePerMaund: rateFor(po.supplierId, e.target.value) })} options={db.varieties.map((v) => ({ value: v.id, label: v.name }))} /></Field>
            <Field label="Quantity (maund)"><Input type="number" value={po.maund} onChange={(e) => setPo({ ...po, maund: Number(e.target.value) })} /></Field>
            <Field label="Rate ৳ / maund" hint={`Market ৳${num(marketRate(db.marketPrices, po.varietyId) ?? 0)}${db.agreements.some((a) => a.status === "active" && a.supplierId === po.supplierId && a.varietyIds.includes(po.varietyId)) ? " · agreement rate applied" : ""}`}>
              <Input type="number" value={po.ratePerMaund} onChange={(e) => setPo({ ...po, ratePerMaund: Number(e.target.value) })} />
            </Field>
            <Field label="Max moisture %"><Input type="number" step="0.5" value={po.maxMoisture} onChange={(e) => setPo({ ...po, maxMoisture: Number(e.target.value) })} /></Field>
            <Field label="Deliver by"><Input type="date" value={po.deliverBy} onChange={(e) => setPo({ ...po, deliverBy: e.target.value })} /></Field>
            <Field label="Value"><div className="num flex h-10 items-center text-[15px] font-semibold text-ink">{tk(po.maund * po.ratePerMaund)}</div></Field>
            <Field label="Terms" className="sm:col-span-3"><Input value={po.terms} onChange={(e) => setPo({ ...po, terms: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Season plan & targets                                               */
/* ------------------------------------------------------------------ */
function Plan({ onToast }: P) {
  const db = useDb();
  const role = useUi((s) => s.role);
  const vName = useVName();
  const [edit, setEdit] = useState<{ id: string; targetMaund: number; maxRate: number } | null>(null);
  const rows = db.procTargets.map((tg) => {
    const rs = db.receipts.filter((r) => r.varietyId === tg.varietyId && r.date >= tg.from && r.date <= tg.to && r.status !== "weighed");
    const got = rs.reduce((a, r) => a + r.acceptedKg, 0) / KG_PER_MAUND;
    const priced = rs.filter((r) => r.ratePerMaund);
    const avg = priced.length ? priced.reduce((a, r) => a + r.amount, 0) / (priced.reduce((a, r) => a + r.acceptedKg, 0) / KG_PER_MAUND) : 0;
    const daysLeft = Math.max(1, daysBetween(DEMO_TODAY, tg.to));
    const elapsed = Math.max(1, daysBetween(tg.from, DEMO_TODAY) + 1);
    const total = daysBetween(tg.from, tg.to) + 1;
    const stockKg = Object.entries(db.stock).filter(([k]) => k.endsWith(`|paddy:${tg.varietyId}`)).reduce((a, [, v]) => a + v, 0);
    return { tg, got, avg, need: Math.max(0, tg.targetMaund - got) / daysLeft, pace: (got / tg.targetMaund) * 100, expected: (elapsed / total) * 100, stockMd: stockKg / KG_PER_MAUND };
  });
  const tot = rows.reduce((a, r) => ({ t: a.t + r.tg.targetMaund, g: a.g + r.got }), { t: 0, g: 0 });
  const tg0 = db.procTargets[0];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Season" value={tg0?.season ?? "-"} sub={tg0 ? `${fmtDate(tg0.from)} – ${fmtDate(tg0.to)}` : ""} />
        <Stat label="Season target" value={`${num(tot.t)} md`} sub={tons(tot.t * KG_PER_MAUND, 0)} />
        <Stat label="Procured so far" value={`${num(tot.g)} md`} sub={`${pct((tot.g / (tot.t || 1)) * 100, 0)} of target`} />
        <Stat label="Needed per day" value={`${num(rows.reduce((a, r) => a + r.need, 0))} md`} sub={tg0 ? `${daysBetween(DEMO_TODAY, tg0.to)} days left` : ""} />
      </div>
      <Card pad={false} title="Variety-wise procurement targets" subtitle="Marker on each bar shows where the season should be by today">
        <Table
          rows={rows}
          rowKey={(r) => r.tg.id}
          onRowClick={canManage(role) ? (r) => setEdit({ id: r.tg.id, targetMaund: r.tg.targetMaund, maxRate: r.tg.maxRate }) : undefined}
          cols={[
            { key: "v", header: "Variety", cell: (r) => vName(r.tg.varietyId) },
            { key: "t", header: "Target md", align: "right", cell: (r) => num(r.tg.targetMaund) },
            { key: "g", header: "Procured md", align: "right", cell: (r) => num(r.got) },
            {
              key: "p",
              header: "Progress",
              cell: (r) => (
                <div className="relative w-44">
                  <Progress value={r.pace} tone={r.pace >= r.expected ? "ok" : r.pace >= r.expected * 0.7 ? "gold" : "danger"} />
                  <span className="absolute -top-0.5 h-2.5 w-0.5 rounded bg-ink" style={{ left: `${Math.min(100, r.expected)}%` }} aria-hidden />
                  <div className="num mt-1 text-[11px] text-muted">{pct(r.pace, 0)} done · {pct(r.expected, 0)} expected</div>
                </div>
              ),
            },
            { key: "n", header: "Need / day", align: "right", cell: (r) => `${num(r.need)} md` },
            { key: "a", header: "Avg paid", align: "right", cell: (r) => (r.avg ? <span className={r.avg > r.tg.maxRate ? "text-danger" : ""}>৳{num(r.avg)}</span> : "-") },
            { key: "m", header: "Rate ceiling", align: "right", cell: (r) => `৳${num(r.tg.maxRate)}` },
            { key: "s", header: "Paddy in stock", align: "right", cell: (r) => `${num(r.stockMd)} md` },
          ]}
        />
      </Card>
      {edit && (
        <Modal
          open
          onClose={() => setEdit(null)}
          title={`Target · ${vName(db.procTargets.find((x) => x.id === edit.id)!.varietyId)}`}
          footer={
            <>
              <Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button>
              <Button onClick={() => { db.updateRecord("procTargets", edit.id, { targetMaund: edit.targetMaund, maxRate: edit.maxRate }); onToast("Target updated."); setEdit(null); }}>Save</Button>
            </>
          }
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Season target (maund)"><Input type="number" value={edit.targetMaund} onChange={(e) => setEdit({ ...edit, targetMaund: Number(e.target.value) })} /></Field>
            <Field label="Rate ceiling ৳ / maund"><Input type="number" value={edit.maxRate} onChange={(e) => setEdit({ ...edit, maxRate: Number(e.target.value) })} /></Field>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Market prices & variety-wise purchase pricing                       */
/* ------------------------------------------------------------------ */
function Prices({ onToast }: P) {
  const db = useDb();
  const role = useUi((s) => s.role);
  const [board, setBoard] = useState<{ id: string; rate: number } | null>(null);
  const [rec, setRec] = useState<{ market: string; varietyId: string; rate: number } | null>(null);
  const f = priceFactor(DEMO_TODAY);
  const rows = db.varieties.map((v) => {
    const ours = Math.round((v.paddyRate * f) / 5) * 5;
    const mkt = marketRate(db.marketPrices, v.id) ?? 0;
    const trend = Array.from({ length: 30 }, (_, i) => marketRate(db.marketPrices, v.id, addDays(DEMO_TODAY, i - 29)) ?? 0).filter(Boolean);
    const latest: Record<string, number> = {};
    for (const m of MARKETS) {
      const p = db.marketPrices.filter((x) => x.varietyId === v.id && x.market === m).sort((a, b) => b.date.localeCompare(a.date))[0];
      if (p) latest[m] = p.rate;
    }
    const wk = db.receipts.filter((r) => r.varietyId === v.id && r.ratePerMaund && r.date > addDays(DEMO_TODAY, -7));
    const paid7 = wk.length ? wk.reduce((a, r) => a + r.amount, 0) / (wk.reduce((a, r) => a + r.acceptedKg, 0) / KG_PER_MAUND) : 0;
    const chg = trend.length > 7 ? ((trend.at(-1)! - trend.at(-8)!) / trend.at(-8)!) * 100 : 0;
    return { v, ours, mkt, trend, latest, paid7, chg };
  });
  return (
    <>
      <Card
        pad={false}
        title="Mill buying rate vs market (৳ per maund)"
        subtitle="Our buying rate is the default at the gate; market rates come from field reports at each mokam"
        actions={<Button size="sm" variant="secondary" onClick={() => setRec({ market: MARKETS[0], varietyId: "miniket", rate: rows[0]?.mkt ?? 1500 })}><Plus size={14} /> Record market price</Button>}
      >
        <Table
          rows={rows}
          rowKey={(r) => r.v.id}
          pageSize={25}
          cols={[
            { key: "v", header: "Variety", cell: (r) => r.v.name },
            { key: "o", header: "Our rate", align: "right", cell: (r) => <b>{num(r.ours)}</b> },
            { key: "m", header: "Market avg", align: "right", cell: (r) => num(r.mkt) },
            { key: "g", header: "Gap", align: "right", cell: (r) => <span className={r.ours > r.mkt ? "text-warn" : "text-ok"}>{r.ours > r.mkt ? "+" : ""}{num(r.ours - r.mkt)}</span> },
            ...MARKETS.map((m) => ({ key: m, header: m, align: "right" as const, cell: (r: (typeof rows)[number]) => (r.latest[m] ? num(r.latest[m]) : "-") })),
            { key: "t", header: "30-day trend", cell: (r) => <div className="flex items-center gap-2"><Sparkline data={r.trend} /><span className={`num text-xs ${r.chg >= 0 ? "text-warn" : "text-ok"}`}>{r.chg >= 0 ? "+" : ""}{pct(r.chg)}</span></div> },
            { key: "p", header: "Paid (7d)", align: "right", cell: (r) => (r.paid7 ? num(r.paid7) : "-") },
            { key: "x", header: "", cell: (r) => canManage(role) && <Button size="sm" variant="ghost" onClick={() => setBoard({ id: r.v.id, rate: r.ours })}>Set rate</Button> },
          ]}
        />
      </Card>
      {board && (
        <Modal
          open
          onClose={() => setBoard(null)}
          title={`Buying rate · ${db.varieties.find((v) => v.id === board.id)?.name}`}
          footer={
            <>
              <Button variant="secondary" onClick={() => setBoard(null)}>Cancel</Button>
              <Button
                onClick={() => {
                  const v = db.varieties.find((x) => x.id === board.id)!;
                  useDb.setState({ varieties: db.varieties.map((x) => (x.id === board.id ? { ...x, paddyRate: Math.round(board.rate / f) } : x)) });
                  db.log(`Buying rate for ${v.name} set to ৳${board.rate}/md`, "PRICE");
                  onToast(`${v.name} buying rate set to ৳${num(board.rate)}/md.`);
                  setBoard(null);
                }}
              >
                Save
              </Button>
            </>
          }
        >
          <Field label="Today's buying rate ৳ / maund" hint="Used as the default rate when pricing trucks at the gate">
            <Input type="number" step="5" value={board.rate} onChange={(e) => setBoard({ ...board, rate: Number(e.target.value) })} />
          </Field>
        </Modal>
      )}
      {rec && (
        <Modal
          open
          onClose={() => setRec(null)}
          title="Record market price"
          footer={
            <>
              <Button variant="secondary" onClick={() => setRec(null)}>Cancel</Button>
              <Button
                onClick={() => {
                  const id = `MP-${DEMO_TODAY}-${rec.market.slice(0, 3)}-${rec.varietyId}`;
                  const rest = db.marketPrices.filter((x) => x.id !== id);
                  useDb.setState({ marketPrices: [...rest, { id, date: DEMO_TODAY, market: rec.market, varietyId: rec.varietyId, rate: rec.rate }] });
                  db.log(`Market price ${rec.market} ৳${rec.rate}/md recorded`, "PRICE");
                  onToast("Market price recorded.");
                  setRec(null);
                }}
              >
                Save
              </Button>
            </>
          }
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Market (mokam)"><Select value={rec.market} onChange={(e) => setRec({ ...rec, market: e.target.value })} options={MARKETS.map((m) => ({ value: m, label: m }))} /></Field>
            <Field label="Variety"><Select value={rec.varietyId} onChange={(e) => setRec({ ...rec, varietyId: e.target.value })} options={db.varieties.map((v) => ({ value: v.id, label: v.name }))} /></Field>
            <Field label="Rate ৳ / maund"><Input type="number" value={rec.rate} onChange={(e) => setRec({ ...rec, rate: Number(e.target.value) })} /></Field>
          </div>
        </Modal>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Negotiations                                                        */
/* ------------------------------------------------------------------ */
function Negotiations({ onToast }: P) {
  const db = useDb();
  const role = useUi((s) => s.role);
  const vName = useVName();
  const sName = useSName();
  const [draft, setDraft] = useState<Negotiation | null>(null);
  const OUT = { agreed: ["ok", "Agreed"], pending: ["warn", "Pending"], walked_away: ["neutral", "No deal"] } as const;
  const start = (): Negotiation => {
    const v = "miniket";
    const m = marketRate(db.marketPrices, v) ?? 1500;
    return { id: `NG-${String(db.negotiations.length + 1).padStart(3, "0")}`, date: DEMO_TODAY, supplierId: db.suppliers[0].id, varietyId: v, maund: 500, asked: m + 40, offered: m - 20, outcome: "pending", note: "", by: role };
  };
  const exists = draft && db.negotiations.some((n) => n.id === draft.id);
  return (
    <>
      <Card pad={false} title="Purchase negotiation records" actions={<Button size="sm" onClick={() => setDraft(start())}><Plus size={14} /> Record negotiation</Button>}>
        <Table
          rows={db.negotiations.slice().sort((a, b) => b.date.localeCompare(a.date))}
          rowKey={(n) => n.id}
          onRowClick={(n) => setDraft({ ...n })}
          cols={[
            { key: "d", header: "Date", cell: (n) => fmtDate(n.date) },
            { key: "s", header: "Supplier", cell: (n) => <span className="block max-w-[200px] truncate">{sName(n.supplierId)}</span> },
            { key: "v", header: "Variety", cell: (n) => vName(n.varietyId) },
            { key: "m", header: "Maund", align: "right", cell: (n) => num(n.maund) },
            { key: "a", header: "Asked", align: "right", cell: (n) => num(n.asked) },
            { key: "o", header: "Offered", align: "right", cell: (n) => num(n.offered) },
            { key: "ag", header: "Agreed", align: "right", cell: (n) => (n.agreed ? <b>{num(n.agreed)}</b> : "-") },
            { key: "mk", header: "Market then", align: "right", cell: (n) => num(marketRate(db.marketPrices, n.varietyId, n.date) ?? 0) },
            { key: "st", header: "Outcome", cell: (n) => <Badge tone={OUT[n.outcome][0]}>{OUT[n.outcome][1]}</Badge> },
            { key: "nt", header: "Note", cell: (n) => <span className="block max-w-[240px] truncate text-xs">{n.note}</span> },
          ]}
        />
      </Card>
      {draft && (
        <Modal
          open
          wide
          onClose={() => setDraft(null)}
          title={exists ? `Negotiation ${draft.id}` : "Record negotiation"}
          footer={
            <>
              <Button variant="secondary" onClick={() => setDraft(null)}>Cancel</Button>
              <Button
                onClick={() => {
                  const n = { ...draft, agreed: draft.outcome === "agreed" ? draft.agreed || Math.round((draft.asked + draft.offered) / 2) : undefined };
                  if (exists) db.updateRecord("negotiations", n.id, n);
                  else db.addRecord("negotiations", n);
                  onToast("Negotiation saved.");
                  setDraft(null);
                }}
              >
                Save
              </Button>
            </>
          }
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Supplier / farmer" className="sm:col-span-2"><Select value={draft.supplierId} onChange={(e) => setDraft({ ...draft, supplierId: e.target.value })} options={db.suppliers.map((s) => ({ value: s.id, label: `${s.name} (${SUP_TYPE[s.type]})` }))} /></Field>
            <Field label="Variety"><Select value={draft.varietyId} onChange={(e) => setDraft({ ...draft, varietyId: e.target.value })} options={db.varieties.map((v) => ({ value: v.id, label: v.name }))} /></Field>
            <Field label="Quantity (maund)"><Input type="number" value={draft.maund} onChange={(e) => setDraft({ ...draft, maund: Number(e.target.value) })} /></Field>
            <Field label="Supplier asked ৳/md"><Input type="number" value={draft.asked} onChange={(e) => setDraft({ ...draft, asked: Number(e.target.value) })} /></Field>
            <Field label="We offered ৳/md" hint={`Market ৳${num(marketRate(db.marketPrices, draft.varietyId) ?? 0)}`}><Input type="number" value={draft.offered} onChange={(e) => setDraft({ ...draft, offered: Number(e.target.value) })} /></Field>
            <Field label="Outcome"><Select value={draft.outcome} onChange={(e) => setDraft({ ...draft, outcome: e.target.value as Negotiation["outcome"] })} options={[{ value: "pending", label: "Pending" }, { value: "agreed", label: "Agreed" }, { value: "walked_away", label: "No deal" }]} /></Field>
            {draft.outcome === "agreed" && <Field label="Agreed ৳/md"><Input type="number" value={draft.agreed ?? Math.round((draft.asked + draft.offered) / 2)} onChange={(e) => setDraft({ ...draft, agreed: Number(e.target.value) })} /></Field>}
            <Field label="Notes" className="sm:col-span-3"><Input value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Returns & cancellations                                             */
/* ------------------------------------------------------------------ */
function Returns({ onToast }: P) {
  const db = useDb();
  const role = useUi((s) => s.role);
  const vName = useVName();
  const sName = useSName();
  const [ret, setRet] = useState<{ receiptId: string; kg: number; reason: string } | null>(null);
  const eligible = db.receipts.filter((r) => (r.status === "accepted" || r.status === "paid") && r.date >= addDays(DEMO_TODAY, -14) && (db.lots.find((l) => l.receiptId === r.id)?.kgLeft ?? 0) > 0).reverse();
  const sel = ret && db.receipts.find((r) => r.id === ret.receiptId);
  const lot = sel && db.lots.find((l) => l.receiptId === sel.id);
  return (
    <div className="space-y-4">
      <Card
        pad={false}
        title="Purchase returns (debit notes)"
        actions={canManage(role) && eligible.length > 0 && <Button size="sm" onClick={() => setRet({ receiptId: eligible[0].id, kg: 500, reason: "" })}><Plus size={14} /> New return</Button>}
      >
        <Table
          rows={db.purchaseReturns}
          rowKey={(x) => x.id}
          empty="No purchase returns"
          cols={[
            { key: "id", header: "Debit note", cell: (x) => x.id },
            { key: "d", header: "Date", cell: (x) => fmtDate(x.date) },
            { key: "r", header: "Against", cell: (x) => <span className="font-mono text-xs">{x.receiptId}</span> },
            { key: "s", header: "Supplier", cell: (x) => <span className="block max-w-[200px] truncate">{sName(x.supplierId)}</span> },
            { key: "v", header: "Variety", cell: (x) => vName(x.varietyId) },
            { key: "k", header: "Returned", align: "right", cell: (x) => `${num(x.kg)} kg` },
            { key: "a", header: "Amount", align: "right", cell: (x) => tk(x.amount) },
            { key: "why", header: "Reason", cell: (x) => <span className="block max-w-[240px] truncate">{x.reason}</span> },
          ]}
        />
      </Card>
      <Card pad={false} title="Cancelled & rejected gate entries">
        <Table
          rows={db.receiptCancellations}
          rowKey={(x) => x.id}
          empty="None"
          cols={[
            { key: "d", header: "Date", cell: (x) => fmtDate(x.date) },
            { key: "id", header: "Slip", cell: (x) => <span className="font-mono text-xs">{x.receipt.id}</span> },
            { key: "s", header: "Supplier", cell: (x) => <span className="block max-w-[200px] truncate">{sName(x.receipt.supplierId)}</span> },
            { key: "t", header: "Truck", cell: (x) => <span className="text-xs">{x.receipt.truckNo}</span> },
            { key: "n", header: "Net kg", align: "right", cell: (x) => num(x.receipt.netKg) },
            { key: "k", header: "Type", cell: (x) => <Badge tone={x.kind === "rejected" ? "danger" : "neutral"}>{x.kind}</Badge> },
            { key: "why", header: "Reason", cell: (x) => <span className="block max-w-[280px] truncate">{x.reason}</span> },
          ]}
        />
      </Card>
      {ret && (
        <Modal
          open
          onClose={() => setRet(null)}
          title="Purchase return"
          footer={
            <>
              <Button variant="secondary" onClick={() => setRet(null)}>Cancel</Button>
              <Button
                variant="danger"
                onClick={() => {
                  if (!ret.reason.trim()) return onToast("Enter the reason for return.");
                  const id = db.returnPurchase(ret.receiptId, ret.kg, ret.reason);
                  onToast(id ? `${id} issued. Supplier balance reduced.` : "Return quantity exceeds what is left in that lot.");
                  if (id) setRet(null);
                }}
              >
                Issue debit note
              </Button>
            </>
          }
        >
          <div className="grid gap-3">
            <Field label="Receipt (last 14 days)">
              <Select value={ret.receiptId} onChange={(e) => setRet({ ...ret, receiptId: e.target.value })} options={eligible.map((r) => ({ value: r.id, label: `${r.id} · ${sName(r.supplierId)} · ${vName(r.varietyId)} · ${maund(r.acceptedKg)}` }))} />
            </Field>
            <Field label="Quantity to return (kg)" hint={lot ? `Still in godown from this lot: ${num(lot.kgLeft)} kg` : undefined}>
              <Input type="number" value={ret.kg} onChange={(e) => setRet({ ...ret, kg: Number(e.target.value) })} />
            </Field>
            <Field label="Reason"><Input value={ret.reason} onChange={(e) => setRet({ ...ret, reason: e.target.value })} placeholder="e.g. Wet bags, mixed variety" /></Field>
            {sel && <div className="rounded-xl bg-card-2 p-3 text-sm">Debit note value: <b>{tk(Math.round((ret.kg / KG_PER_MAUND) * sel.ratePerMaund))}</b> at ৳{num(sel.ratePerMaund)}/md</div>}
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Dadon                                                               */
/* ------------------------------------------------------------------ */
function Dadon({ onToast }: P) {
  const db = useDb();
  const [advFor, setAdvFor] = useState<Supplier | null>(null);
  const rows = db.suppliers
    .filter((s) => s.type !== "farmer" || s.advance > 0)
    .map((s) => ({ s, sc: supplierScore(db, s.id) }))
    .sort((a, b) => b.s.advance - a.s.advance);
  return (
    <>
      <Card title="Dadon (advance) ledger" pad={false}>
        <Table
          rows={rows}
          rowKey={(r) => r.s.id}
          cols={[
            { key: "n", header: "Supplier", cell: (r) => <div className="max-w-[220px] truncate">{r.s.name}<div className="text-[11px] font-normal text-muted">{SUP_TYPE[r.s.type]} · {r.s.district}</div></div> },
            { key: "a", header: "Outstanding", align: "right", cell: (r) => <b className={r.s.advance ? "text-gold" : "text-muted"}>{tk(r.s.advance)}</b> },
            { key: "lim", header: "Credit limit", align: "right", cell: (r) => { const l = r.s.profile?.creditLimit ?? 0; return l ? <span className={r.s.advance > l ? "text-danger" : ""}>{tk(l)}</span> : "-"; } },
            { key: "r", header: "Rating", cell: (r) => <Stars value={r.sc.rating} /> },
            { key: "l", header: "Last delivery", cell: (r) => (r.sc.lastDate ? fmtDate(r.sc.lastDate) : "Never") },
            {
              key: "st",
              header: "Status",
              cell: (r) => {
                if (!r.s.advance) return <Badge>Clear</Badge>;
                const days = r.sc.lastDate ? daysBetween(r.sc.lastDate, DEMO_TODAY) : 99;
                return days > 14 ? <Badge tone="danger">No delivery {days}d</Badge> : <Badge tone="ok">Recovering</Badge>;
              },
            },
            { key: "x", header: "", cell: (r) => !r.s.profile?.blocked && <Button size="sm" variant="secondary" onClick={() => setAdvFor(r.s)}>Give dadon</Button> },
          ]}
        />
      </Card>
      {advFor && (
        <AdvanceModal
          s={advFor}
          onClose={() => setAdvFor(null)}
          onDone={(msg) => {
            setAdvFor(null);
            onToast(msg);
          }}
        />
      )}
    </>
  );
}

function AdvanceModal({ s, onClose, onDone }: { s: Supplier; onClose: () => void; onDone: (msg: string) => void }) {
  const db = useDb();
  const [amt, setAmt] = useState(100000);
  const [method, setMethod] = useState<PayMethod>("bank");
  const limit = s.profile?.creditLimit ?? 0;
  const overLimit = limit > 0 && s.advance + amt > limit;
  const needsApproval = amt > 200000 || overLimit;
  return (
    <Modal
      open
      onClose={onClose}
      title={`Give dadon · ${s.name}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button
            onClick={() => {
              if (needsApproval) {
                db.addRecord("approvals", { id: `APR-${Date.now().toString().slice(-4)}`, date: DEMO_TODAY, kind: "payment", refId: s.id, title: `Dadon to ${s.name}`, detail: `${tk(amt)} by ${method}; outstanding ${tk(s.advance)}${overLimit ? `, exceeds credit limit ${tk(limit)}` : ""}`, amount: amt, requestedBy: "manager", status: "pending" });
                onDone(overLimit ? "Over credit limit: sent to owner for approval." : "Dadon above ৳2 lakh: sent to owner for approval.");
              } else {
                db.giveAdvance(s.id, amt, method);
                onDone("Dadon paid and SMS sent.");
              }
            }}
          >
            {needsApproval ? "Send for approval" : "Pay dadon"}
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-muted">
        Outstanding {tk(s.advance)}{limit ? ` of ${tk(limit)} credit limit` : ""}. Dadon above ৳2,00,000 or beyond the credit limit needs owner approval.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Amount (৳)"><Input type="number" value={amt} onChange={(e) => setAmt(Number(e.target.value))} /></Field>
        <Field label="Method"><Select value={method} onChange={(e) => setMethod(e.target.value as PayMethod)} options={[{ value: "bank", label: "Bank" }, { value: "bkash", label: "bKash" }, { value: "cash", label: "Cash" }]} /></Field>
      </div>
      {overLimit && <div className="mt-3 rounded-lg bg-danger-soft p-2.5 text-sm text-danger">This takes dadon to {tk(s.advance + amt)}, above the {tk(limit)} limit.</div>}
    </Modal>
  );
}
