"use client";

import { Ban, Plus, Printer, ShieldAlert, ShoppingCart, Trash2, Truck, Undo2 } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { DocHeader, PrintSheet } from "@/components/shell";
import { Pills } from "@/components/commercial-ui";
import { Badge, Button, Card, Field, Input, KV, Modal, PageBanner, PageHeader, Progress, Select, Stat, Table, Tabs, Toast } from "@/components/ui";
import { exposure, orderKg, stockByItem } from "@/lib/calc";
import { CUSTOMER_TYPE, PACK_PREMIUM, dynamicSuggestion, isChannel, lineCheck, priceFor } from "@/lib/commerce";
import { DEMO_TODAY } from "@/lib/config";
import { itemLabel } from "@/lib/domain";
import { PACK_SIZES } from "@/lib/fg";
import { useT } from "@/lib/i18n";
import { IMG, photoCredit } from "@/lib/images";
import { useDb, useUi } from "@/lib/store";
import type { OrderLine, OrderStatus, PayMethod, Quotation, SalesContract, SalesInquiry, SalesOrder } from "@/lib/types";
import { addDays, fmtDate, kg, num, pct, tk, tkShort, tons } from "@/lib/util";

const ST: Record<OrderStatus, { label: string; tone: "danger" | "info" | "gold" | "ok" | "neutral" }> = {
  pending_approval: { label: "Needs approval", tone: "danger" },
  confirmed: { label: "To deliver", tone: "info" },
  delivered: { label: "To invoice", tone: "gold" },
  invoiced: { label: "Invoiced", tone: "ok" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};
const SALE_TYPE: Record<NonNullable<SalesOrder["saleType"]>, string> = { credit: "Credit", cash: "Cash", bulk: "Bulk", spot: "Spot market", contract: "Contract" };
type TabId = "orders" | "inquiries" | "quotes" | "contracts" | "returns" | "prices" | "commission";

export default function SalesPage() {
  const db = useDb();
  const t = useT();
  const [tab, setTab] = useState<TabId>("orders");
  const [newOpen, setNewOpen] = useState<null | { saleType: SalesOrder["saleType"]; lines?: OrderLine[]; customerId?: string; contractId?: string }>(null);
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);
  const monthStart = DEMO_TODAY.slice(0, 8) + "01";
  const stats = useMemo(() => {
    const m = db.orders.filter((o) => o.date >= monthStart && o.status !== "cancelled" && o.status !== "pending_approval");
    const rice = m.flatMap((o) => o.lines).filter((l) => l.item.startsWith("rice:"));
    return {
      riceKg: rice.reduce((a, l) => a + l.kg, 0),
      riceVal: rice.reduce((a, l) => a + l.kg * l.rate, 0),
      byVal: m.flatMap((o) => o.lines).filter((l) => !l.item.startsWith("rice:")).reduce((a, l) => a + l.kg * l.rate, 0),
      open: db.orders.filter((o) => o.status === "confirmed" || o.status === "delivered").length,
      pending: db.orders.filter((o) => o.status === "pending_approval").length,
    };
  }, [db.orders, monthStart]);
  return (
    <div>
      <PageHeader
        title={t("Sales Orders")}
        actions={
          <>
            <Button variant="secondary" onClick={() => setNewOpen({ saleType: "cash" })}>Cash / spot sale</Button>
            <Button onClick={() => setNewOpen({ saleType: "credit" })}><Plus size={16} /> {t("New order")}</Button>
          </>
        }
      />
      <PageBanner src={IMG.riceBags} alt="Stacked bags of packed rice ready for dispatch" credit={photoCredit(IMG.riceBags)} eyebrow="Dealers · distributors · wholesalers · retail · institutions" title={`${tons(stats.riceKg, 0)} of rice sold this month`} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Rice sold this month" value={tons(stats.riceKg, 0)} sub={tkShort(stats.riceVal)} icon={<ShoppingCart size={16} />} />
        <Stat label="By-product sales" value={tkShort(stats.byVal)} sub="Bran, husk, broken, dust" />
        <Stat label="Open orders" value={stats.open} sub="To deliver or invoice" icon={<Truck size={16} />} />
        <Stat label="Waiting for approval" value={stats.pending} sub="Credit limit or price policy" icon={<ShieldAlert size={16} />} />
      </div>
      <Tabs<TabId>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "orders", label: "Orders" },
          { id: "inquiries", label: `Inquiries (${db.inquiries.filter((i) => i.status === "open").length})` },
          { id: "quotes", label: "Quotations" },
          { id: "contracts", label: "Contracts" },
          { id: "returns", label: "Returns & exchanges" },
          { id: "prices", label: "Price board" },
          { id: "commission", label: "Sales commission" },
        ]}
      />
      {tab === "orders" && <Orders onToast={setToast} />}
      {tab === "inquiries" && <Inquiries onToast={setToast} />}
      {tab === "quotes" && <Quotes onToast={setToast} />}
      {tab === "contracts" && <Contracts onToast={setToast} onOrder={(c) => setNewOpen({ saleType: "contract", customerId: c.customerId, contractId: c.id, lines: [{ item: c.item, kg: Math.min(c.kg, 6000), rate: c.rate, listRate: c.rate, bagSize: c.bagSize }] })} />}
      {tab === "returns" && <Returns onToast={setToast} />}
      {tab === "prices" && <PriceBoard />}
      {tab === "commission" && <Commission />}
      {newOpen && (
        <OrderModal
          init={newOpen}
          onClose={() => setNewOpen(null)}
          onDone={(m) => { setNewOpen(null); setToast(m); }}
        />
      )}
      <Toast msg={toast} onDone={clearToast} />
    </div>
  );
}

const custName = (db: { customers: { id: string; name: string }[] }, id: string) => db.customers.find((c) => c.id === id)?.name ?? id;

/* ------------------------------------------------------------------ */
function Orders({ onToast }: { onToast: (m: string) => void }) {
  const db = useDb();
  const role = useUi((s) => s.role);
  const [view, setView] = useState<"open" | "all" | "byproduct" | "cancelled">("open");
  const [doc, setDoc] = useState<{ id: string; kind: "challan" | "invoice" } | null>(null);
  const [payFor, setPayFor] = useState<string | null>(null);
  const [cancel, setCancel] = useState<SalesOrder | null>(null);
  const [reason, setReason] = useState("");
  const rows = useMemo(() => {
    const all = db.orders.slice().reverse();
    if (view === "open") return all.filter((o) => o.status !== "cancelled" && (o.status !== "invoiced" || (o.date === DEMO_TODAY && o.paid < o.total)));
    if (view === "byproduct") return all.filter((o) => o.lines.some((l) => !l.item.startsWith("rice:")));
    if (view === "cancelled") return all.filter((o) => o.status === "cancelled");
    return all.filter((o) => o.date >= addDays(DEMO_TODAY, -30));
  }, [db.orders, view]);
  return (
    <>
      <div className="mb-3"><Pills value={view} onChange={setView} options={[{ id: "open", label: "Open" }, { id: "all", label: "Last 30 days" }, { id: "byproduct", label: "By-product" }, { id: "cancelled", label: "Cancelled" }]} /></div>
      <Card pad={false}>
        <Table
          rows={rows}
          rowKey={(o) => o.id}
          pageSize={25}
          cols={[
            { key: "id", header: "Order", cell: (o) => <div>{o.id}<div className="text-xs font-normal text-muted">{fmtDate(o.date)}{o.dealerPoNo ? ` · ${o.dealerPoNo}` : ""}</div></div> },
            { key: "c", header: "Customer / items", cell: (o) => <div className="max-w-[220px]"><div className="truncate">{custName(db, o.customerId)}</div><div className="truncate text-xs text-muted">{o.lines.map((l) => `${itemLabel(l.item, db.varieties)} · ${l.bagSize} kg`).join(", ")}</div></div> },
            { key: "ty", header: "Type", cell: (o) => <span className="text-xs">{SALE_TYPE[o.saleType ?? "credit"]}{o.contractId ? ` · ${o.contractId}` : ""}{o.quotationId ? ` · ${o.quotationId}` : ""}{o.exchangeOf ? " · exchange" : ""}</span> },
            { key: "k", header: "Qty", align: "right", cell: (o) => kg(orderKg(o)) },
            { key: "t", header: "Total", align: "right", cell: (o) => tk(o.total) },
            { key: "s", header: "Status", cell: (o) => <span title={o.cancelReason}><Badge tone={ST[o.status].tone}>{ST[o.status].label}</Badge></span> },
            {
              key: "a",
              header: "",
              cell: (o) => (
                <div className="flex gap-1.5">
                  {o.status === "confirmed" && ["godown", "owner", "manager", "sales"].includes(role) && (
                    <Button size="sm" onClick={() => { db.deliverOrder(o.id, "T1"); setDoc({ id: o.id, kind: "challan" }); onToast("Delivery note issued, packed stock reduced FEFO, trip logged."); }}>Deliver</Button>
                  )}
                  {o.status === "delivered" && ["accountant", "owner", "sales"].includes(role) && (
                    <Button size="sm" variant="gold" onClick={() => { db.invoiceOrder(o.id); setDoc({ id: o.id, kind: "invoice" }); onToast("Mushak 6.3 invoice issued. Receivable updated."); }}>Invoice</Button>
                  )}
                  {o.status === "invoiced" && o.paid < o.total && <Button size="sm" variant="secondary" onClick={() => setPayFor(o.customerId)}>Collect</Button>}
                  {(o.status === "confirmed" || o.status === "pending_approval") && <Button size="sm" variant="ghost" aria-label="Cancel order" onClick={() => { setReason(""); setCancel(o); }}><Ban size={13} /></Button>}
                  {o.challanNo && <Button size="sm" variant="ghost" onClick={() => setDoc({ id: o.id, kind: o.invoiceNo ? "invoice" : "challan" })} aria-label="Print"><Printer size={13} /></Button>}
                </div>
              ),
            },
          ]}
        />
      </Card>
      {doc && <DocModal id={doc.id} kind={doc.kind} onClose={() => setDoc(null)} />}
      {payFor && <QuickPay customerId={payFor} onClose={() => setPayFor(null)} onDone={() => { setPayFor(null); onToast("Payment received, receivable updated, SMS receipt sent."); }} />}
      {cancel && (
        <Modal open onClose={() => setCancel(null)} title={`Cancel ${cancel.id}`} footer={<><Button variant="secondary" onClick={() => setCancel(null)}>Back</Button><Button variant="danger" onClick={() => { if (!reason.trim()) return; db.cancelOrder(cancel.id, reason.trim()); onToast(`${cancel.id} cancelled. Reserved stock released.`); setCancel(null); }}>Cancel order</Button></>}>
          <Field label="Reason"><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Customer postponed, price disagreement" /></Field>
        </Modal>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Order entry                                                         */
/* ------------------------------------------------------------------ */
function OrderModal({ init, onClose, onDone }: { init: { saleType: SalesOrder["saleType"]; lines?: OrderLine[]; customerId?: string; contractId?: string }; onClose: () => void; onDone: (m: string) => void }) {
  const db = useDb();
  const isCash = init.saleType === "cash";
  const [saleType, setSaleType] = useState<NonNullable<SalesOrder["saleType"]>>(init.saleType ?? "credit");
  const [customerId, setCustomer] = useState(() => init.customerId ?? (isCash ? db.customers.find((c) => c.type === "retail")?.id : db.customers.filter((x) => isChannel(x) || x.type === "aratdar").map((x) => ({ id: x.id, u: exposure(db, x) / x.creditLimit })).filter((x) => x.u < 0.95).sort((a, b) => b.u - a.u)[0]?.id) ?? "C001");
  const [method, setMethod] = useState<PayMethod>("cash");
  const [dealerPo, setDealerPo] = useState("");
  const c = db.customers.find((x) => x.id === customerId)!;
  const stock = useMemo(() => stockByItem(db.stock), [db.stock]);
  const reserved = useMemo(() => {
    const m: Record<string, number> = {};
    for (const r of db.reservations) if (r.status === "active" && r.purpose === "sales") m[r.item] = (m[r.item] ?? 0) + r.kg;
    return m;
  }, [db.reservations]);
  const packed = (item: string, size: number) => db.fgLots.filter((l) => l.item === item && l.packSize === size && l.status === "released" && l.godownId === "G3").reduce((a, l) => a + l.bagsLeft, 0);
  const sellable = Object.entries(stock).filter(([k, v]) => (k.startsWith("rice:") || ["broken", "bran", "husk", "dust", "ash", "damaged"].includes(k)) && v > 200).map(([k, v]) => ({ item: k, kg: v }));
  const mk = (item: string, bagSize: OrderLine["bagSize"], kgv: number, cid = customerId): OrderLine => {
    const p = priceFor(db, { item, customerId: cid, bagSize });
    const rate = saleType === "spot" && p.market ? Math.round(p.market * 2) / 2 : p.list;
    return { item, kg: kgv, rate, listRate: p.list, bagSize, grade: item.startsWith("rice:") ? "A" : undefined };
  };
  const [lines, setLines] = useState<OrderLine[]>(() => init.lines ?? [mk("rice:miniket:parboiled", 50, isCash ? 50 : 15000)]);
  const upd = (i: number, p: Partial<OrderLine>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...p } : l)));
  const reprice = (cid: string) => setLines((ls) => ls.map((l) => (init.contractId ? l : mk(l.item, l.bagSize, l.kg, cid))));
  const total = lines.reduce((a, l) => a + l.kg * l.rate, 0);
  const exp = exposure(db, c);
  const credit = saleType !== "cash" && saleType !== "spot";
  const over = credit && exp + total > c.creditLimit;
  const checks = lines.map((l) => {
    const p = priceFor(db, { item: l.item, customerId, grade: l.grade, bagSize: l.bagSize });
    return { p, ...lineCheck(p, l.rate) };
  });
  const priceIssue = !init.contractId && checks.some((x) => x.belowMin || x.overDiscount);
  const alloc = (item: string) => db.allocations.find((a) => a.customerId === customerId && a.item === item && a.month === DEMO_TODAY.slice(0, 7));
  const allocUsed = (item: string) => db.orders.filter((o) => o.customerId === customerId && o.date.startsWith(DEMO_TODAY.slice(0, 7)) && o.status !== "cancelled").flatMap((o) => o.lines).filter((l) => l.item === item).reduce((a, l) => a + l.kg, 0);
  const submit = () => {
    if (!lines.length || lines.some((l) => l.kg <= 0 || l.kg % l.bagSize !== 0)) return onDone("Quantities must be whole bags.");
    if (saleType === "cash" || saleType === "spot") {
      if (priceIssue) return onDone("Cash sales cannot go below the price floor or allowed discount.");
      const id = db.cashSale({ customerId, lines, method, saleType });
      return onDone(id ? `${id}: delivered, invoiced and paid by ${method}.` : "Could not complete the sale.");
    }
    const r = db.createOrder({ customerId, lines, saleType, contractId: init.contractId, dealerPoNo: dealerPo || undefined });
    onDone(r.needsApproval ? `${r.id} waiting for owner approval: ${r.reasons.join("; ")}.` : `${r.id} confirmed. Stock reserved; godown notified.`);
  };
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={init.contractId ? `Call-off against ${init.contractId}` : saleType === "cash" || saleType === "spot" ? "Cash / spot sale" : "New sales order"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant={over || priceIssue ? "danger" : "primary"} onClick={submit}>{saleType === "cash" || saleType === "spot" ? `Sell & collect ${tk(total)}` : over || priceIssue ? "Submit for owner approval" : "Confirm order"}</Button>
        </>
      }
    >
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Customer" className="sm:col-span-2">
              <Select value={customerId} onChange={(e) => { setCustomer(e.target.value); reprice(e.target.value); }} options={db.customers.filter((x) => x.type !== "government").map((x) => ({ value: x.id, label: `${x.name} · ${CUSTOMER_TYPE[x.type].label}` }))} />
            </Field>
            <Field label="Sale type">
              <Select value={saleType} onChange={(e) => setSaleType(e.target.value as NonNullable<SalesOrder["saleType"]>)} options={(init.contractId ? ["contract"] : isCash ? ["cash", "spot"] : ["credit", "bulk"]).map((x) => ({ value: x, label: SALE_TYPE[x as keyof typeof SALE_TYPE] }))} />
            </Field>
          </div>
          {lines.map((l, i) => {
            const ck = checks[i];
            const free = (stock[l.item] ?? 0) - (reserved[l.item] ?? 0);
            const bagsPacked = l.item.startsWith("rice:") ? packed(l.item, l.bagSize) : null;
            const a = alloc(l.item);
            return (
              <div key={i} className="rounded-lg border border-line p-2.5">
                <div className="grid grid-cols-12 items-end gap-2">
                  <Field label="Item" className="col-span-12 sm:col-span-5">
                    <Select value={l.item} onChange={(e) => upd(i, mk(e.target.value, e.target.value.startsWith("rice:") ? l.bagSize : 50, l.kg))} options={sellable.map((s) => ({ value: s.item, label: `${itemLabel(s.item, db.varieties)} (${tons(s.kg)})` }))} />
                  </Field>
                  <Field label="Pack" className="col-span-4 sm:col-span-2">
                    <Select value={String(l.bagSize)} onChange={(e) => { const b = Number(e.target.value) as OrderLine["bagSize"]; upd(i, { ...mk(l.item, b, Math.max(b, Math.round(l.kg / b) * b)), kg: Math.max(b, Math.round(l.kg / b) * b) }); }} options={(l.item.startsWith("rice:") ? PACK_SIZES : [50]).map((b) => ({ value: String(b), label: `${b} kg` }))} />
                  </Field>
                  <Field label="Qty kg" className="col-span-4 sm:col-span-2"><Input type="number" step={l.bagSize} value={l.kg} onChange={(e) => upd(i, { kg: Number(e.target.value) })} /></Field>
                  <Field label="৳/kg" className="col-span-3 sm:col-span-2"><Input type="number" step="0.5" value={l.rate} onChange={(e) => upd(i, { rate: Number(e.target.value) })} /></Field>
                  <button className="col-span-1 mb-2 justify-self-center text-muted hover:text-danger" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} aria-label="Remove line"><Trash2 size={16} /></button>
                </div>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-muted">
                  <span className={free < l.kg ? "font-semibold text-danger" : ""}>Free stock {tons(free)}{reserved[l.item] ? ` (${tons(reserved[l.item])} reserved)` : ""}</span>
                  {bagsPacked != null && <span className={bagsPacked * l.bagSize < l.kg ? "text-warn" : ""}>Packed {num(bagsPacked)} × {l.bagSize} kg released</span>}
                  <span>List ৳{num(ck.p.list, 2)}{ck.p.special ? " (dealer rate)" : ""}</span>
                  {ck.p.minPrice != null && <span>Floor ৳{num(ck.p.minPrice, 2)}</span>}
                  {ck.marginPct != null && <span className={ck.marginPct < 2 ? "text-danger" : "text-ok"}>Margin {pct(ck.marginPct)}</span>}
                  {ck.p.market && <span>Market ৳{num(ck.p.market, 2)}</span>}
                  {a && <span className={allocUsed(l.item) + l.kg > a.kg ? "font-semibold text-danger" : ""}>Allocation {num(allocUsed(l.item))}/{num(a.kg)} kg this month</span>}
                </div>
                {(ck.belowMin || ck.overDiscount) && !init.contractId && <div className="mt-1 text-xs text-danger">{ck.belowMin ? "Below the minimum selling price." : `Discount ৳${num(ck.p.list - l.rate, 2)}/kg exceeds the ৳${ck.p.maxDiscount} allowed.`} Needs owner approval.</div>}
              </div>
            );
          })}
          <Button size="sm" variant="secondary" onClick={() => setLines((ls) => [...ls, mk(sellable[0].item, 50, 5000)])}><Plus size={14} /> Add line</Button>
        </div>
        <div className="space-y-3">
          <div className="rounded-lg bg-card-2 p-3">
            <div className="text-xs text-muted">Order total</div>
            <div className="num text-2xl font-bold text-ink">{tk(total)}</div>
            <div className="text-xs text-muted">{num(lines.reduce((a, l) => a + l.kg / l.bagSize, 0))} bags · VAT exempt (rice)</div>
          </div>
          {lines[0] && (
            <div className="rounded-lg border border-line p-3 text-sm">
              <div className="mb-1 text-xs font-semibold uppercase text-muted">Price build-up (line 1)</div>
              <KV items={[["Variety base", `৳${num(checks[0].p.base, 2)}`], ["Grade", `${checks[0].p.gradeAdj >= 0 ? "+" : ""}${checks[0].p.gradeAdj}`], ["Customer category", `${checks[0].p.categoryAdj >= 0 ? "+" : ""}${checks[0].p.categoryAdj}`], ["Region", `+${checks[0].p.zoneAdj}`], ["Pack size", `+${checks[0].p.packAdj}`], ["List price", <b key="l">৳{num(checks[0].p.list, 2)}</b>]]} />
            </div>
          )}
          {credit ? (
            <div className={`rounded-lg p-3 ${over ? "bg-danger-soft" : "bg-ok-soft"}`}>
              <div className="mb-1 text-xs font-semibold uppercase text-muted">Credit check</div>
              <KV items={[["Credit limit", tk(c.creditLimit)], ["Dues + open orders", tk(exp)], ["After this order", <span key="a" className={over ? "text-danger" : "text-ok"}>{tk(exp + total)}</span>]]} />
              <div className="mt-2"><Progress value={((exp + total) / c.creditLimit) * 100} tone={over ? "danger" : "ok"} /></div>
              {isChannel(c) && <Field label="Dealer PO no. (optional)" className="mt-2"><Input value={dealerPo} onChange={(e) => setDealerPo(e.target.value)} /></Field>}
            </div>
          ) : (
            <Field label="Payment"><Select value={method} onChange={(e) => setMethod(e.target.value as PayMethod)} options={[{ value: "cash", label: "Cash" }, { value: "bkash", label: "bKash" }, { value: "nagad", label: "Nagad" }]} /></Field>
          )}
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
function Inquiries({ onToast }: { onToast: (m: string) => void }) {
  const db = useDb();
  const [draft, setDraft] = useState<SalesInquiry | null>(null);
  const toQuote = (i: SalesInquiry) => {
    const cid = i.customerId ?? db.customers.find((c) => c.type === "retail")?.id ?? db.customers[0].id;
    const size: OrderLine["bagSize"] = i.kg >= 5000 ? 50 : i.kg >= 1000 ? 25 : 5;
    const p = priceFor(db, { item: i.item, customerId: cid, bagSize: size });
    const kgv = Math.round(i.kg / size) * size;
    const q: Quotation = { id: `QTN-${200 + db.quotations.length + 1}`, date: DEMO_TODAY, validTo: addDays(DEMO_TODAY, 7), customerId: cid, lines: [{ item: i.item, kg: kgv, rate: p.list, listRate: p.list, bagSize: size }], total: Math.round(kgv * p.list), status: "sent", inquiryId: i.id, terms: "Ex-mill Kalurghat. Prices valid 7 days. Credit as per agreement." };
    db.addRecord("quotations", q);
    db.updateRecord("inquiries", i.id, { status: "quoted", quotationId: q.id });
    onToast(`${q.id} sent at ৳${p.list}/kg.`);
  };
  return (
    <>
      <Card pad={false} title="Sales inquiries" actions={<Button size="sm" onClick={() => setDraft({ id: `INQ-${300 + db.inquiries.length + 1}`, date: DEMO_TODAY, prospect: "", phone: "", item: "rice:miniket:parboiled", kg: 5000, needBy: addDays(DEMO_TODAY, 7), channel: "phone", status: "open", note: "" })}><Plus size={14} /> Log inquiry</Button>}>
        <Table
          rows={[...db.inquiries].reverse()}
          rowKey={(i) => i.id}
          cols={[
            { key: "id", header: "No.", cell: (i) => <div>{i.id}<div className="text-[11px] font-normal text-muted">{fmtDate(i.date)} · {i.channel}</div></div> },
            { key: "c", header: "From", cell: (i) => <div className="max-w-[220px] truncate">{i.customerId ? custName(db, i.customerId) : <>{i.prospect} <Badge tone="info">prospect</Badge></>}</div> },
            { key: "i", header: "Wants", cell: (i) => `${itemLabel(i.item, db.varieties)} · ${tons(i.kg)}` },
            { key: "n", header: "Needed by", cell: (i) => fmtDate(i.needBy) },
            { key: "note", header: "Note", cell: (i) => <span className="block max-w-[220px] truncate text-xs">{i.note}</span> },
            { key: "s", header: "Status", cell: (i) => <Badge tone={i.status === "open" ? "warn" : i.status === "quoted" ? "ok" : "neutral"}>{i.status === "quoted" ? `Quoted ${i.quotationId}` : i.status}</Badge> },
            { key: "x", header: "", cell: (i) => i.status === "open" && <div className="flex gap-1.5"><Button size="sm" onClick={() => toQuote(i)}>Quote</Button><Button size="sm" variant="ghost" onClick={() => db.updateRecord("inquiries", i.id, { status: "lost" })}>Lost</Button></div> },
          ]}
        />
      </Card>
      {draft && (
        <Modal open onClose={() => setDraft(null)} title="Log sales inquiry" footer={<><Button variant="secondary" onClick={() => setDraft(null)}>Cancel</Button><Button onClick={() => { if (!draft.customerId && !draft.prospect?.trim()) return onToast("Pick a customer or name the prospect."); db.addRecord("inquiries", draft); onToast(`${draft.id} logged.`); setDraft(null); }}>Save</Button></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Existing customer"><Select value={draft.customerId ?? ""} onChange={(e) => setDraft({ ...draft, customerId: e.target.value || undefined })} options={[{ value: "", label: "New prospect" }, ...db.customers.map((c) => ({ value: c.id, label: c.name }))]} /></Field>
            {!draft.customerId && <Field label="Prospect name"><Input value={draft.prospect ?? ""} onChange={(e) => setDraft({ ...draft, prospect: e.target.value })} /></Field>}
            <Field label="Phone"><Input value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} /></Field>
            <Field label="Channel"><Select value={draft.channel} onChange={(e) => setDraft({ ...draft, channel: e.target.value as SalesInquiry["channel"] })} options={["phone", "visit", "whatsapp", "tender"].map((x) => ({ value: x, label: x }))} /></Field>
            <Field label="Product"><Select value={draft.item} onChange={(e) => setDraft({ ...draft, item: e.target.value })} options={db.setup.riceProducts.filter((p) => p.active).map((p) => ({ value: `rice:${p.varietyId}:${p.process}`, label: itemLabel(`rice:${p.varietyId}:${p.process}`, db.varieties) }))} /></Field>
            <Field label="Quantity kg"><Input type="number" value={draft.kg} onChange={(e) => setDraft({ ...draft, kg: Number(e.target.value) })} /></Field>
            <Field label="Needed by"><Input type="date" value={draft.needBy} onChange={(e) => setDraft({ ...draft, needBy: e.target.value })} /></Field>
            <Field label="Note" className="sm:col-span-2"><Input value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </>
  );
}

function Quotes({ onToast }: { onToast: (m: string) => void }) {
  const db = useDb();
  const [view, setView] = useState<Quotation | null>(null);
  const TONE = { sent: "info", accepted: "ok", expired: "neutral", lost: "danger" } as const;
  return (
    <>
      <Card pad={false} title="Quotations">
        <Table
          rows={[...db.quotations].reverse()}
          rowKey={(q) => q.id}
          onRowClick={setView}
          cols={[
            { key: "id", header: "No.", cell: (q) => <div>{q.id}<div className="text-[11px] font-normal text-muted">{fmtDate(q.date)}</div></div> },
            { key: "c", header: "Customer", cell: (q) => <span className="block max-w-[220px] truncate">{custName(db, q.customerId)}</span> },
            { key: "i", header: "Items", cell: (q) => <span className="text-xs">{q.lines.map((l) => `${itemLabel(l.item, db.varieties)} ${tons(l.kg)} @ ৳${l.rate}`).join("; ")}</span> },
            { key: "t", header: "Value", align: "right", cell: (q) => tk(q.total) },
            { key: "v", header: "Valid to", cell: (q) => <span className={q.status === "sent" && q.validTo < DEMO_TODAY ? "text-danger" : ""}>{fmtDate(q.validTo)}</span> },
            { key: "s", header: "Status", cell: (q) => <Badge tone={TONE[q.status]}>{q.status === "accepted" ? `Order ${q.orderId ?? ""}` : q.status}</Badge> },
            { key: "x", header: "", cell: (q) => q.status === "sent" && q.validTo >= DEMO_TODAY && <Button size="sm" onClick={(e) => { e.stopPropagation(); const r = db.convertQuotation(q.id); onToast(r ? (r.needsApproval ? `${r.id} created, waiting for approval.` : `${r.id} confirmed from ${q.id}.`) : "Could not convert."); }}>Convert to order</Button> },
          ]}
        />
      </Card>
      {view && (
        <Modal open wide onClose={() => setView(null)} title={`Quotation ${view.id}`}>
          <PrintSheet>
            <DocHeader title="Quotation" no={view.id} date={view.date} />
            <div className="mb-3">To: <b>{custName(db, view.customerId)}</b> · valid until {fmtDate(view.validTo)}</div>
            <table className="w-full border-collapse text-[13px]">
              <thead><tr className="border-b-2 border-black text-left"><th className="py-1">Product</th><th>Pack</th><th className="text-right">Qty kg</th><th className="text-right">৳/kg</th><th className="text-right">Amount</th></tr></thead>
              <tbody>{view.lines.map((l, i) => <tr key={i} className="border-b border-gray-300"><td className="py-1.5">{itemLabel(l.item, db.varieties)}</td><td>{l.bagSize} kg</td><td className="text-right">{num(l.kg)}</td><td className="text-right">{l.rate.toFixed(2)}</td><td className="text-right">{num(l.kg * l.rate)}</td></tr>)}</tbody>
              <tfoot><tr><td colSpan={4} className="py-1.5 text-right font-semibold">Total</td><td className="text-right font-bold">{tk(view.total)}</td></tr></tfoot>
            </table>
            <p className="mt-3 text-xs text-gray-600">{view.terms}</p>
          </PrintSheet>
        </Modal>
      )}
    </>
  );
}

function Contracts({ onToast, onOrder }: { onToast: (m: string) => void; onOrder: (c: SalesContract) => void }) {
  const db = useDb();
  const [draft, setDraft] = useState<SalesContract | null>(null);
  const done = (c: SalesContract) => db.orders.filter((o) => o.contractId === c.id && o.status !== "cancelled").flatMap((o) => o.lines).filter((l) => l.item === c.item).reduce((a, l) => a + l.kg, 0);
  return (
    <>
      <Card pad={false} title="Sales contracts" actions={<Button size="sm" onClick={() => setDraft({ id: `SCN-${13 + db.contracts.length}`, date: DEMO_TODAY, customerId: db.customers[0].id, item: "rice:miniket:parboiled", kg: 60_000, rate: priceFor(db, { item: "rice:miniket:parboiled", customerId: db.customers[0].id, bagSize: 50 }).list, bagSize: 50, from: DEMO_TODAY, to: addDays(DEMO_TODAY, 60), status: "active", note: "" })}><Plus size={14} /> New contract</Button>}>
        <Table
          rows={db.contracts}
          rowKey={(c) => c.id}
          cols={[
            { key: "id", header: "No.", cell: (c) => c.id },
            { key: "c", header: "Customer", cell: (c) => <span className="block max-w-[220px] truncate">{custName(db, c.customerId)}</span> },
            { key: "i", header: "Product", cell: (c) => `${itemLabel(c.item, db.varieties)} · ${c.bagSize} kg` },
            { key: "r", header: "Fixed rate", align: "right", cell: (c) => `৳${num(c.rate, 2)}` },
            { key: "p", header: "Period", cell: (c) => <span className="text-xs">{fmtDate(c.from)} – {fmtDate(c.to)}</span> },
            { key: "d", header: "Delivered / contracted", cell: (c) => { const d = done(c); return <div className="w-40"><div className="num mb-1 text-xs">{tons(d)} / {tons(c.kg)}</div><Progress value={(d / c.kg) * 100} tone={d >= c.kg ? "ok" : "brand"} /></div>; } },
            { key: "s", header: "Status", cell: (c) => <Badge tone={c.status === "active" ? "ok" : "neutral"}>{c.status}</Badge> },
            { key: "x", header: "", cell: (c) => c.status === "active" && c.to >= DEMO_TODAY && <Button size="sm" variant="secondary" onClick={() => onOrder(c)}>Call-off order</Button> },
          ]}
        />
      </Card>
      {draft && (
        <Modal open onClose={() => setDraft(null)} title="New sales contract" footer={<><Button variant="secondary" onClick={() => setDraft(null)}>Cancel</Button><Button onClick={() => { db.addRecord("contracts", draft); onToast(`${draft.id} signed.`); setDraft(null); }}>Save</Button></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Customer" className="sm:col-span-2"><Select value={draft.customerId} onChange={(e) => setDraft({ ...draft, customerId: e.target.value })} options={db.customers.filter((c) => c.type !== "byproduct").map((c) => ({ value: c.id, label: c.name }))} /></Field>
            <Field label="Product"><Select value={draft.item} onChange={(e) => setDraft({ ...draft, item: e.target.value })} options={db.setup.riceProducts.filter((p) => p.active).map((p) => ({ value: `rice:${p.varietyId}:${p.process}`, label: itemLabel(`rice:${p.varietyId}:${p.process}`, db.varieties) }))} /></Field>
            <Field label="Pack"><Select value={String(draft.bagSize)} onChange={(e) => setDraft({ ...draft, bagSize: Number(e.target.value) as OrderLine["bagSize"] })} options={PACK_SIZES.map((b) => ({ value: String(b), label: `${b} kg` }))} /></Field>
            <Field label="Total quantity kg"><Input type="number" value={draft.kg} onChange={(e) => setDraft({ ...draft, kg: Number(e.target.value) })} /></Field>
            <Field label="Fixed rate ৳/kg"><Input type="number" step="0.5" value={draft.rate} onChange={(e) => setDraft({ ...draft, rate: Number(e.target.value) })} /></Field>
            <Field label="From"><Input type="date" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} /></Field>
            <Field label="To"><Input type="date" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} /></Field>
            <Field label="Note" className="sm:col-span-2"><Input value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
function Returns({ onToast }: { onToast: (m: string) => void }) {
  const db = useDb();
  const [draft, setDraft] = useState<{ orderId: string; item: string; kg: number; reason: string; condition: "resaleable" | "damaged"; exchange: boolean; exItem: string; exBag: OrderLine["bagSize"] } | null>(null);
  const eligible = db.orders.filter((o) => (o.status === "delivered" || o.status === "invoiced") && o.date >= addDays(DEMO_TODAY, -30) && o.lines.some((l) => l.item.startsWith("rice:"))).reverse();
  const order = draft && db.orders.find((o) => o.id === draft.orderId);
  return (
    <>
      <Card pad={false} title="Sales returns & exchanges" actions={<Button size="sm" onClick={() => { const o = eligible[0]; setDraft({ orderId: o.id, item: o.lines[0].item, kg: o.lines[0].bagSize * 10, reason: "", condition: "resaleable", exchange: false, exItem: o.lines[0].item, exBag: o.lines[0].bagSize }); }}><Undo2 size={14} /> New return</Button>}>
        <Table
          rows={db.salesReturns}
          rowKey={(r) => r.id}
          cols={[
            { key: "id", header: "Credit note", cell: (r) => <div>{r.id}<div className="text-[11px] font-normal text-muted">{fmtDate(r.date)}</div></div> },
            { key: "c", header: "Customer", cell: (r) => <span className="block max-w-[200px] truncate">{custName(db, r.customerId)}</span> },
            { key: "o", header: "Order", cell: (r) => r.orderId },
            { key: "i", header: "Item", cell: (r) => itemLabel(r.item, db.varieties) },
            { key: "k", header: "Qty", align: "right", cell: (r) => kg(r.kg) },
            { key: "a", header: "Credit", align: "right", cell: (r) => (r.kind === "exchange" ? <span className="text-muted">Exchanged</span> : tk(r.amount)) },
            { key: "cd", header: "Condition", cell: (r) => <Badge tone={r.condition === "resaleable" ? "ok" : "danger"}>{r.condition === "resaleable" ? "Back to stock" : "Downgraded to khud"}</Badge> },
            { key: "k2", header: "Type", cell: (r) => (r.kind === "exchange" ? <Badge tone="info">Exchange {r.exchangeOrderId ?? ""}</Badge> : "Return") },
            { key: "r", header: "Reason", cell: (r) => <span className="block max-w-[200px] truncate text-xs">{r.reason}</span> },
          ]}
        />
      </Card>
      {draft && order && (
        <Modal
          open
          onClose={() => setDraft(null)}
          title={draft.exchange ? "Sales exchange" : "Sales return"}
          footer={
            <>
              <Button variant="secondary" onClick={() => setDraft(null)}>Cancel</Button>
              <Button onClick={() => { if (!draft.reason.trim()) return onToast("Enter the reason."); const id = db.salesReturn({ orderId: draft.orderId, item: draft.item, kg: draft.kg, reason: draft.reason, condition: draft.condition, exchange: draft.exchange ? { item: draft.exItem, bagSize: draft.exBag } : undefined }); onToast(id ? (draft.exchange ? `${id}: replacement order created.` : `${id}: credit note issued, receivable reduced.`) : "Quantity exceeds what was delivered."); if (id) setDraft(null); }}>Save</Button>
            </>
          }
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Order" className="sm:col-span-2"><Select value={draft.orderId} onChange={(e) => { const o = db.orders.find((x) => x.id === e.target.value)!; setDraft({ ...draft, orderId: o.id, item: o.lines[0].item, kg: o.lines[0].bagSize * 10, exItem: o.lines[0].item, exBag: o.lines[0].bagSize }); }} options={eligible.map((o) => ({ value: o.id, label: `${o.id} · ${custName(db, o.customerId)} · ${fmtDate(o.date)}` }))} /></Field>
            <Field label="Item"><Select value={draft.item} onChange={(e) => setDraft({ ...draft, item: e.target.value })} options={order.lines.map((l) => ({ value: l.item, label: `${itemLabel(l.item, db.varieties)} (${kg(l.kg)})` }))} /></Field>
            <Field label="Quantity kg"><Input type="number" value={draft.kg} onChange={(e) => setDraft({ ...draft, kg: Number(e.target.value) })} /></Field>
            <Field label="Condition"><Select value={draft.condition} onChange={(e) => setDraft({ ...draft, condition: e.target.value as "resaleable" | "damaged" })} options={[{ value: "resaleable", label: "Resaleable: back to godown (quarantine)" }, { value: "damaged", label: "Damaged: downgrade to khud" }]} /></Field>
            <label className="flex items-center gap-2 pt-6 text-sm"><input type="checkbox" checked={draft.exchange} onChange={(e) => setDraft({ ...draft, exchange: e.target.checked })} /> Exchange for another product</label>
            {draft.exchange && (
              <>
                <Field label="Replacement product"><Select value={draft.exItem} onChange={(e) => setDraft({ ...draft, exItem: e.target.value })} options={db.setup.riceProducts.filter((p) => p.active).map((p) => ({ value: `rice:${p.varietyId}:${p.process}`, label: itemLabel(`rice:${p.varietyId}:${p.process}`, db.varieties) }))} /></Field>
                <Field label="Pack"><Select value={String(draft.exBag)} onChange={(e) => setDraft({ ...draft, exBag: Number(e.target.value) as OrderLine["bagSize"] })} options={PACK_SIZES.map((b) => ({ value: String(b), label: `${b} kg` }))} /></Field>
              </>
            )}
            <Field label="Reason" className="sm:col-span-2"><Input value={draft.reason} onChange={(e) => setDraft({ ...draft, reason: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
function PriceBoard() {
  const db = useDb();
  const [cat, setCat] = useState("PL1");
  const [zone, setZone] = useState("Z1");
  const [size, setSize] = useState<OrderLine["bagSize"]>(50);
  const [grade, setGrade] = useState("A");
  const pl = db.setup.priceLists.find((p) => p.id === cat);
  const probe = db.customers.find((c) => c.priceListId === cat || c.type === pl?.customerType);
  const stock = stockByItem(db.stock);
  const since = addDays(DEMO_TODAY, -30);
  const sold: Record<string, number> = {};
  for (const o of db.orders) if (o.date >= since && o.status !== "cancelled") for (const l of o.lines) sold[l.item] = (sold[l.item] ?? 0) + l.kg;
  const items = db.setup.riceProducts.filter((p) => p.active).map((p) => `rice:${p.varietyId}:${p.process}`);
  const fake = probe ? { ...probe, zoneId: zone, priceListId: cat } : undefined;
  const pdb = { ...db, customers: fake ? db.customers.map((c) => (c.id === fake.id ? fake : c)) : db.customers };
  return (
    <Card
      pad={false}
      title="Sales price board"
      subtitle="Base by variety, then grade, customer category, region and pack size. Floor = recent cost + 2% margin."
      actions={
        <>
          <Select value={cat} onChange={(e) => setCat(e.target.value)} className="!h-8 !w-auto !py-0 text-xs" options={db.setup.priceLists.filter((p) => p.active && p.customerType !== "government" && p.customerType !== "byproduct").map((p) => ({ value: p.id, label: p.name }))} />
          <Select value={zone} onChange={(e) => setZone(e.target.value)} className="!h-8 !w-auto !py-0 text-xs" options={db.zones.map((z) => ({ value: z.id, label: z.name }))} />
          <Select value={grade} onChange={(e) => setGrade(e.target.value)} className="!h-8 !w-auto !py-0 text-xs" options={db.setup.grades.filter((g) => g.active && g.code !== "GOV" && g.code !== "R").map((g) => ({ value: g.code, label: `Grade ${g.code}` }))} />
          <Select value={String(size)} onChange={(e) => setSize(Number(e.target.value) as OrderLine["bagSize"])} className="!h-8 !w-auto !py-0 text-xs" options={PACK_SIZES.map((b) => ({ value: String(b), label: `${b} kg` }))} />
        </>
      }
    >
      <Table
        rows={items}
        rowKey={(i) => i}
        pageSize={25}
        cols={[
          { key: "i", header: "Product", cell: (i) => itemLabel(i, db.varieties) },
          { key: "b", header: "Base", align: "right", cell: (i) => num(priceFor(pdb, { item: i, customerId: fake?.id, grade, bagSize: size }).base, 2) },
          { key: "l", header: "List ৳/kg", align: "right", cell: (i) => <b>{num(priceFor(pdb, { item: i, customerId: fake?.id, grade, bagSize: size }).list, 2)}</b> },
          { key: "p", header: `Per ${size} kg`, align: "right", cell: (i) => tk(priceFor(pdb, { item: i, customerId: fake?.id, grade, bagSize: size }).list * size) },
          { key: "f", header: "Floor", align: "right", cell: (i) => { const p = priceFor(pdb, { item: i, customerId: fake?.id, grade, bagSize: size }); return p.minPrice != null ? num(p.minPrice, 2) : "-"; } },
          { key: "m", header: "Margin", align: "right", cell: (i) => { const p = priceFor(pdb, { item: i, customerId: fake?.id, grade, bagSize: size }); const c = lineCheck(p, p.list); return c.marginPct != null ? <span className={c.marginPct < 3 ? "text-danger" : "text-ok"}>{pct(c.marginPct)}</span> : "-"; } },
          { key: "mk", header: "Wholesale market", align: "right", cell: (i) => { const p = priceFor(pdb, { item: i, customerId: fake?.id, grade, bagSize: 50 }); return p.market ? num(p.market, 2) : "-"; } },
          { key: "cv", header: "Stock cover", align: "right", cell: (i) => (sold[i] ? `${num((stock[i] ?? 0) / (sold[i] / 30))} d` : "-") },
          {
            key: "s",
            header: "Suggested move",
            cell: (i) => {
              const p = priceFor(pdb, { item: i, customerId: fake?.id, grade, bagSize: 50 });
              const sg = dynamicSuggestion(p.list - PACK_PREMIUM[50], p.market, sold[i] ? (stock[i] ?? 0) / (sold[i] / 30) : null);
              return sg.delta ? <span className={sg.delta < 0 ? "text-danger" : "text-ok"} title={sg.why}>{sg.delta > 0 ? "+" : ""}{sg.delta} · <span className="text-xs text-muted">{sg.why}</span></span> : <span className="text-xs text-muted">Hold</span>;
            },
          },
        ]}
      />
    </Card>
  );
}

function Commission() {
  const db = useDb();
  const month = DEMO_TODAY.slice(0, 7);
  const rows = db.salesReps.map((r) => {
    const cs = db.customers.filter((c) => c.salesRep === r.name).map((c) => c.id);
    const os = db.orders.filter((o) => cs.includes(o.customerId) && o.date.startsWith(month) && o.status !== "cancelled" && o.status !== "pending_approval");
    const sales = os.reduce((a, o) => a + o.total, 0);
    const collected = db.payments.filter((p) => p.direction === "in" && p.partyKind === "customer" && cs.includes(p.partyId) && p.date.startsWith(month)).reduce((a, p) => a + p.amount, 0);
    return { r, customers: cs.length, orders: os.length, kgv: os.reduce((a, o) => a + orderKg(o), 0), sales, collected, commission: Math.round((collected * r.commissionPct) / 100) };
  });
  return (
    <Card pad={false} title={`Sales commission · ${month}`} subtitle="Paid on money collected, not on invoices raised">
      <Table
        rows={rows}
        rowKey={(x) => x.r.id}
        cols={[
          { key: "n", header: "Sales officer", cell: (x) => <div>{x.r.name}<div className="text-[11px] font-normal text-muted">{db.zones.find((z) => z.id === x.r.zoneId)?.name}</div></div> },
          { key: "c", header: "Customers", align: "right", cell: (x) => x.customers },
          { key: "o", header: "Orders", align: "right", cell: (x) => x.orders },
          { key: "k", header: "Quantity", align: "right", cell: (x) => tons(x.kgv) },
          { key: "s", header: "Sales", align: "right", cell: (x) => tk(x.sales) },
          { key: "cl", header: "Collected", align: "right", cell: (x) => tk(x.collected) },
          { key: "r", header: "Rate", align: "right", cell: (x) => `${x.r.commissionPct}%` },
          { key: "cm", header: "Commission", align: "right", cell: (x) => <b>{tk(x.commission)}</b> },
        ]}
      />
    </Card>
  );
}

/* ------------------------------------------------------------------ */
function DocModal({ id, kind, onClose }: { id: string; kind: "challan" | "invoice"; onClose: () => void }) {
  const db = useDb();
  const o = db.orders.find((x) => x.id === id) as SalesOrder;
  const c = db.customers.find((x) => x.id === o.customerId)!;
  const truck = db.trucks.find((x) => x.id === o.truckId);
  const isInv = kind === "invoice" && o.invoiceNo;
  const lots = (item: string, size: number) => db.fgLots.filter((l) => l.item === item && l.packSize === size && l.status === "released").sort((a, b) => a.bestBefore.localeCompare(b.bestBefore)).slice(0, 2).map((l) => l.id).join(", ");
  return (
    <Modal open onClose={onClose} title={isInv ? `Tax invoice (Mushak 6.3) · ${o.invoiceNo}` : `Delivery note · ${o.challanNo}`} wide>
      <PrintSheet>
        <DocHeader title={isInv ? "Tax Invoice · Mushak 6.3" : "Delivery Note / Challan"} no={(isInv ? o.invoiceNo : o.challanNo) ?? o.id} date={o.date} />
        <div className="mb-3 grid grid-cols-2 gap-x-6 gap-y-1">
          <div>Buyer: <b>{c.name}</b></div>
          <div>Order: {o.id}{o.dealerPoNo ? ` · your PO ${o.dealerPoNo}` : ""}</div>
          <div>Address: {c.district} · {c.phone}</div>
          <div>{truck ? `Vehicle: ${truck.regNo} · ${truck.driver}` : "Vehicle: Customer's own"}</div>
        </div>
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className="border-b-2 border-black text-left">
              <th className="py-1">#</th>
              <th>Description</th>
              <th className="text-right">Bags</th>
              <th className="text-right">Qty (kg)</th>
              {isInv && <th className="text-right">Rate</th>}
              {isInv && <th className="text-right">Amount</th>}
            </tr>
          </thead>
          <tbody>
            {o.lines.map((l, i) => (
              <tr key={i} className="border-b border-gray-300">
                <td className="py-1.5">{i + 1}</td>
                <td>{itemLabel(l.item, db.varieties)} · {l.bagSize} kg {l.bagSize >= 25 ? "jute" : l.bagSize <= 2 ? "pouch" : "branded"}{!isInv && l.item.startsWith("rice:") && <div className="text-[10.5px] text-gray-500">Batch: {lots(l.item, l.bagSize) || "loose"}</div>}</td>
                <td className="text-right">{num(l.kg / l.bagSize)}</td>
                <td className="text-right">{num(l.kg)}</td>
                {isInv && <td className="text-right">{l.rate.toFixed(2)}</td>}
                {isInv && <td className="text-right">{num(l.kg * l.rate)}</td>}
              </tr>
            ))}
          </tbody>
          {isInv && (
            <tfoot>
              <tr><td colSpan={5} className="py-1.5 text-right font-semibold">Total (VAT exempt: rice is a basic food)</td><td className="text-right font-bold">{tk(o.total)}</td></tr>
            </tfoot>
          )}
        </table>
        <div className="mt-10 grid grid-cols-3 gap-6 text-center text-xs">
          <div className="border-t border-black pt-1">{isInv ? "Prepared by" : "Godown keeper"}</div>
          <div className="border-t border-black pt-1">Authorised signatory</div>
          <div className="border-t border-black pt-1">Received by (buyer)</div>
        </div>
      </PrintSheet>
    </Modal>
  );
}

function QuickPay({ customerId, onClose, onDone }: { customerId: string; onClose: () => void; onDone: () => void }) {
  const db = useDb();
  const c = db.customers.find((x) => x.id === customerId)!;
  const [amount, setAmount] = useState(Math.min(c.receivable, 300000));
  const [method, setMethod] = useState<PayMethod>("bkash");
  const [chq, setChq] = useState({ bank: "Islami Bank", chequeNo: "", dueDate: addDays(DEMO_TODAY, 15) });
  return (
    <Modal open onClose={onClose} title={`Receive payment · ${c.name}`} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => { db.receivePayment({ customerId, amount, method, cheque: method === "cheque" ? chq : undefined }); onDone(); }}>Receive {tk(amount)}</Button></>}>
      <p className="mb-3 text-sm text-muted">Outstanding: <b className="text-ink">{tk(c.receivable)}</b></p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Amount (৳)"><Input type="number" value={amount} onChange={(e) => setAmount(Number(e.target.value))} /></Field>
        <Field label="Method"><Select value={method} onChange={(e) => setMethod(e.target.value as PayMethod)} options={[{ value: "bkash", label: "bKash" }, { value: "nagad", label: "Nagad" }, { value: "bank", label: "Bank" }, { value: "cash", label: "Cash" }, { value: "cheque", label: "Cheque / PDC" }]} /></Field>
        {method === "cheque" && (
          <>
            <Field label="Bank"><Input value={chq.bank} onChange={(e) => setChq({ ...chq, bank: e.target.value })} /></Field>
            <Field label="Cheque no."><Input value={chq.chequeNo} onChange={(e) => setChq({ ...chq, chequeNo: e.target.value })} /></Field>
            <Field label="Cheque date (future = post-dated)" className="col-span-2"><Input type="date" value={chq.dueDate} onChange={(e) => setChq({ ...chq, dueDate: e.target.value })} /></Field>
          </>
        )}
      </div>
    </Modal>
  );
}

