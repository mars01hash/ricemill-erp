"use client";

import { Plus, Printer, ShieldAlert, ShoppingCart, Trash2, Truck } from "lucide-react";
import { useMemo, useState } from "react";
import { DocHeader, PrintSheet } from "@/components/shell";
import { Badge, Button, Card, Field, Input, KV, Modal, PageHeader, Progress, Select, Stat, Table, Tabs, Toast, PageBanner } from "@/components/ui";
import { exposure, orderKg, stockByItem } from "@/lib/calc";
import { DEMO_TODAY } from "@/lib/config";
import { itemLabel, itemRate, priceFactor } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { IMG, photoCredit } from "@/lib/images";
import { useDb, useUi } from "@/lib/store";
import type { OrderLine, OrderStatus, PayMethod, SalesOrder } from "@/lib/types";
import { addDays, fmtDate, kg, num, tk, tkShort, tons } from "@/lib/util";

const ST: Record<OrderStatus, { label: string; tone: "danger" | "info" | "gold" | "ok" | "neutral" }> = {
  pending_approval: { label: "Needs approval", tone: "danger" },
  confirmed: { label: "To deliver", tone: "info" },
  delivered: { label: "To invoice", tone: "gold" },
  invoiced: { label: "Invoiced", tone: "ok" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

type TabId = "open" | "all" | "byproduct";

export default function SalesPage() {
  const db = useDb();
  const t = useT();
  const role = useUi((s) => s.role);
  const [tab, setTab] = useState<TabId>("open");
  const [newOpen, setNewOpen] = useState(false);
  const [doc, setDoc] = useState<{ id: string; kind: "challan" | "invoice" } | null>(null);
  const [payFor, setPayFor] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const cust = (id: string) => db.customers.find((c) => c.id === id);

  const monthStart = DEMO_TODAY.slice(0, 8) + "01";
  const stats = useMemo(() => {
    const m = db.orders.filter((o) => o.date >= monthStart && o.status !== "cancelled" && o.status !== "pending_approval");
    const rice = m.flatMap((o) => o.lines).filter((l) => l.item.startsWith("rice:"));
    const by = m.flatMap((o) => o.lines).filter((l) => !l.item.startsWith("rice:"));
    return {
      riceKg: rice.reduce((a, l) => a + l.kg, 0),
      riceVal: rice.reduce((a, l) => a + l.kg * l.rate, 0),
      byVal: by.reduce((a, l) => a + l.kg * l.rate, 0),
      open: db.orders.filter((o) => o.status === "confirmed" || o.status === "delivered").length,
      pending: db.orders.filter((o) => o.status === "pending_approval").length,
    };
  }, [db.orders, monthStart]);

  const rows = useMemo(() => {
    const all = db.orders.slice().reverse();
    if (tab === "open") return all.filter((o) => o.status !== "cancelled" && (o.status !== "invoiced" || (o.date === DEMO_TODAY && o.paid < o.total)));
    if (tab === "byproduct") return all.filter((o) => cust(o.customerId)?.type === "byproduct");
    return all.filter((o) => o.date >= addDays(DEMO_TODAY, -30));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db.orders, tab]);

  return (
    <div>
      <PageHeader
        title={t("Sales Orders")}
        subtitle="Quote → order → credit check → delivery challan → Mushak 6.3 invoice → collection."
        actions={
          <Button onClick={() => setNewOpen(true)}>
            <Plus size={16} /> {t("New order")}
          </Button>
        }
      />
      <PageBanner
        src={IMG.riceSamples}
        alt="Sample bowls of milled rice varieties on a wholesale counter"
        credit={photoCredit(IMG.riceSamples)}
        eyebrow="Dealers · aratdars · retail · government"
        title={`${tons(stats.riceKg, 0)} of rice sold this month`}
      >
        Credit is checked on every order. The challan, Mushak 6.3 invoice and collection all follow from the same record.
      </PageBanner>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Rice sold this month" value={tons(stats.riceKg, 0)} sub={tkShort(stats.riceVal)} icon={<ShoppingCart size={16} />} />
        <Stat label="By-product sales" value={tkShort(stats.byVal)} sub="Bran, husk, broken" tone="gold" />
        <Stat label="Open orders" value={stats.open} sub="To deliver or invoice" icon={<Truck size={16} />} />
        <Stat label="Blocked by credit limit" value={stats.pending} sub="Waiting for owner approval" tone="danger" icon={<ShieldAlert size={16} />} />
      </div>
      <Tabs<TabId> value={tab} onChange={setTab} tabs={[{ id: "open", label: "Open" }, { id: "all", label: "Last 30 days" }, { id: "byproduct", label: "By-product sales" }]} />
      <Card pad={false}>
        <Table
          rows={rows}
          rowKey={(o) => o.id}
          maxRows={60}
          cols={[
            { key: "id", header: "Order", cell: (o) => <div><div className="font-medium">{o.id}</div><div className="text-xs text-muted">{fmtDate(o.date)}</div></div> },
            { key: "c", header: "Customer / items", cell: (o) => <div className="max-w-[190px]"><div className="truncate">{cust(o.customerId)?.name}</div><div className="truncate text-xs text-muted">{o.lines.map((l) => itemLabel(l.item, db.varieties)).join(", ")}</div></div> },
            { key: "k", header: "Qty", align: "right", cell: (o) => kg(orderKg(o)) },
            { key: "t", header: "Total", align: "right", cell: (o) => tk(o.total) },
            { key: "s", header: "Status", cell: (o) => <Badge tone={ST[o.status].tone}>{ST[o.status].label}</Badge> },
            {
              key: "a",
              header: "",
              cell: (o) => (
                <div className="flex gap-1.5">
                  {o.status === "confirmed" && (role === "godown" || role === "owner" || role === "manager" || role === "sales") && (
                    <Button size="sm" onClick={() => { db.deliverOrder(o.id, "T1"); setDoc({ id: o.id, kind: "challan" }); setToast("Delivery challan issued, stock reduced, trip logged."); }}>
                      Deliver
                    </Button>
                  )}
                  {o.status === "delivered" && (role === "accountant" || role === "owner" || role === "sales") && (
                    <Button size="sm" variant="gold" onClick={() => { db.invoiceOrder(o.id); setDoc({ id: o.id, kind: "invoice" }); setToast("Mushak 6.3 invoice issued. Receivable updated."); }}>
                      Invoice
                    </Button>
                  )}
                  {o.status === "invoiced" && o.paid < o.total && (
                    <Button size="sm" variant="secondary" onClick={() => setPayFor(o.customerId)}>
                      Collect
                    </Button>
                  )}
                  {o.challanNo && (
                    <Button size="sm" variant="ghost" onClick={() => setDoc({ id: o.id, kind: o.invoiceNo ? "invoice" : "challan" })} aria-label="Print">
                      <Printer size={13} />
                    </Button>
                  )}
                </div>
              ),
            },
          ]}
        />
      </Card>
      {newOpen && (
        <NewOrderModal
          onClose={() => setNewOpen(false)}
          onDone={(r) => {
            setNewOpen(false);
            setToast(r.needsApproval ? `${r.id} BLOCKED: over credit limit. Approval request sent to owner's phone.` : `${r.id} confirmed. Godown notified to deliver.`);
          }}
        />
      )}
      {doc && <DocModal id={doc.id} kind={doc.kind} onClose={() => setDoc(null)} />}
      {payFor && <QuickPay customerId={payFor} onClose={() => setPayFor(null)} onDone={() => { setPayFor(null); setToast("Payment received, receivable updated, SMS receipt sent."); }} />}
      <Toast msg={toast} onDone={() => setToast(null)} />
    </div>
  );
}

function NewOrderModal({ onClose, onDone }: { onClose: () => void; onDone: (r: { id: string; needsApproval: boolean }) => void }) {
  const db = useDb();
  const f = priceFactor(DEMO_TODAY);
  // Default to the dealer closest to (but under) their credit limit, so a normal-size order trips the credit check
  const [customerId, setCustomer] = useState(() => {
    const cands = db.customers
      .filter((x) => x.type === "dealer" || x.type === "aratdar")
      .map((x) => ({ id: x.id, u: exposure(db, x) / x.creditLimit }))
      .filter((x) => x.u < 0.95)
      .sort((a, b) => b.u - a.u);
    return cands[0]?.id ?? "C001";
  });
  const c = db.customers.find((x) => x.id === customerId)!;
  const stock = useMemo(() => stockByItem(db.stock), [db.stock]);
  const sellable = Object.entries(stock)
    .filter(([k, v]) => (k.startsWith("rice:") || ["broken", "bran", "husk"].includes(k)) && v > 500)
    .map(([k, v]) => ({ item: k, kg: v }));
  const [lines, setLines] = useState<OrderLine[]>([{ item: "rice:miniket:parboiled", kg: 15000, rate: itemRate("rice:miniket:parboiled", db.varieties, f), bagSize: 50 }]);
  const total = lines.reduce((a, l) => a + l.kg * l.rate, 0);
  const exp = exposure(db, c);
  const after = exp + total;
  const over = after > c.creditLimit;
  const upd = (i: number, p: Partial<OrderLine>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...p } : l)));

  return (
    <Modal
      open
      onClose={onClose}
      title="New sales order"
      wide
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant={over ? "danger" : "primary"} disabled={!lines.length || lines.some((l) => l.kg <= 0)} onClick={() => onDone(db.createOrder({ customerId, lines }))}>
            {over ? "Submit for owner approval" : "Confirm order"}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 md:grid-cols-3">
        <div className="md:col-span-2">
          <Field label="Customer">
            <Select value={customerId} onChange={(e) => setCustomer(e.target.value)} options={db.customers.filter((x) => x.type !== "government").map((x) => ({ value: x.id, label: `${x.name} · ${x.type}` }))} />
          </Field>
          <div className="mt-4 space-y-2">
            {lines.map((l, i) => (
              <div key={i} className="grid grid-cols-12 items-end gap-2 rounded-lg border border-line p-2">
                <Field label="Item" className="col-span-12 sm:col-span-5">
                  <Select value={l.item} onChange={(e) => upd(i, { item: e.target.value, rate: itemRate(e.target.value, db.varieties, f) })} options={sellable.map((s) => ({ value: s.item, label: `${itemLabel(s.item, db.varieties)} (${tons(s.kg)})` }))} />
                </Field>
                <Field label="Qty kg" className="col-span-4 sm:col-span-2">
                  <Input type="number" value={l.kg} onChange={(e) => upd(i, { kg: Number(e.target.value) })} />
                </Field>
                <Field label="Bag" className="col-span-3 sm:col-span-2">
                  <Select value={String(l.bagSize)} onChange={(e) => upd(i, { bagSize: Number(e.target.value) as OrderLine["bagSize"] })} options={[50, 25, 10, 5].map((b) => ({ value: String(b), label: `${b} kg` }))} />
                </Field>
                <Field label="৳/kg" className="col-span-3 sm:col-span-2">
                  <Input type="number" step="0.5" value={l.rate} onChange={(e) => upd(i, { rate: Number(e.target.value) })} />
                </Field>
                <button className="col-span-2 mb-2 justify-self-center text-muted hover:text-danger sm:col-span-1" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} aria-label="Remove line">
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
            <Button size="sm" variant="secondary" onClick={() => setLines((ls) => [...ls, { item: sellable[0].item, kg: 5000, rate: itemRate(sellable[0].item, db.varieties, f), bagSize: 50 }])}>
              <Plus size={14} /> Add line
            </Button>
          </div>
        </div>
        <div className="space-y-3">
          <div className="rounded-lg bg-card-2 p-3">
            <div className="text-xs text-muted">Order total</div>
            <div className="num text-2xl font-bold text-ink">{tk(total)}</div>
            <div className="text-xs text-muted">{num(lines.reduce((a, l) => a + l.kg / l.bagSize, 0))} bags · VAT exempt (rice)</div>
          </div>
          <div className={`rounded-lg p-3 ${over ? "bg-danger-soft" : "bg-ok-soft"}`}>
            <div className="mb-1 text-xs font-semibold uppercase text-muted">Credit check</div>
            <KV items={[["Credit limit", tk(c.creditLimit)], ["Current dues + open orders", tk(exp)], ["After this order", <span key="a" className={over ? "text-danger" : "text-ok"}>{tk(after)}</span>]]} />
            <div className="mt-2">
              <Progress value={(after / c.creditLimit) * 100} tone={over ? "danger" : "ok"} />
            </div>
            {over && <p className="mt-2 text-xs text-danger">Over limit by {tk(after - c.creditLimit)}. The sales officer cannot confirm this order. It goes to the owner for approval.</p>}
          </div>
        </div>
      </div>
    </Modal>
  );
}

function DocModal({ id, kind, onClose }: { id: string; kind: "challan" | "invoice"; onClose: () => void }) {
  const db = useDb();
  const o = db.orders.find((x) => x.id === id) as SalesOrder;
  const c = db.customers.find((x) => x.id === o.customerId)!;
  const truck = db.trucks.find((x) => x.id === o.truckId);
  const isInv = kind === "invoice" && o.invoiceNo;
  return (
    <Modal open onClose={onClose} title={isInv ? `Tax invoice (Mushak 6.3) · ${o.invoiceNo}` : `Delivery challan · ${o.challanNo}`} wide>
      <PrintSheet>
        <DocHeader title={isInv ? "Tax Invoice · Mushak 6.3" : "Delivery Challan"} no={(isInv ? o.invoiceNo : o.challanNo) ?? o.id} date={o.date} />
        <div className="mb-3 grid grid-cols-2 gap-x-6 gap-y-1">
          <div>Buyer: <b>{c.name}</b></div>
          <div>Order: {o.id}</div>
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
              {isInv && <th className="text-right">VAT</th>}
              {isInv && <th className="text-right">Amount</th>}
            </tr>
          </thead>
          <tbody>
            {o.lines.map((l, i) => (
              <tr key={i} className="border-b border-gray-300">
                <td className="py-1.5">{i + 1}</td>
                <td>{itemLabel(l.item, db.varieties)} · {l.bagSize} kg {l.bagSize >= 25 ? "jute" : "branded"} bag</td>
                <td className="text-right">{num(l.kg / l.bagSize)}</td>
                <td className="text-right">{num(l.kg)}</td>
                {isInv && <td className="text-right">{l.rate.toFixed(2)}</td>}
                {isInv && <td className="text-right">0%</td>}
                {isInv && <td className="text-right">{num(l.kg * l.rate)}</td>}
              </tr>
            ))}
          </tbody>
          {isInv && (
            <tfoot>
              <tr>
                <td colSpan={6} className="py-1.5 text-right font-semibold">Total (VAT exempt: rice is a basic food)</td>
                <td className="text-right font-bold">{tk(o.total)}</td>
              </tr>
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
    <Modal
      open
      onClose={onClose}
      title={`Receive payment · ${c.name}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={() => { db.receivePayment({ customerId, amount, method, cheque: method === "cheque" ? chq : undefined }); onDone(); }}>Receive {tk(amount)}</Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-muted">Outstanding: <b className="text-ink">{tk(c.receivable)}</b></p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Amount (৳)">
          <Input type="number" value={amount} onChange={(e) => setAmount(Number(e.target.value))} />
        </Field>
        <Field label="Method">
          <Select value={method} onChange={(e) => setMethod(e.target.value as PayMethod)} options={[{ value: "bkash", label: "bKash" }, { value: "nagad", label: "Nagad" }, { value: "bank", label: "Bank" }, { value: "cash", label: "Cash" }, { value: "cheque", label: "Cheque / PDC" }]} />
        </Field>
        {method === "cheque" && (
          <>
            <Field label="Bank">
              <Input value={chq.bank} onChange={(e) => setChq({ ...chq, bank: e.target.value })} />
            </Field>
            <Field label="Cheque no.">
              <Input value={chq.chequeNo} onChange={(e) => setChq({ ...chq, chequeNo: e.target.value })} />
            </Field>
            <Field label="Cheque date (future = post-dated)" className="col-span-2">
              <Input type="date" value={chq.dueDate} onChange={(e) => setChq({ ...chq, dueDate: e.target.value })} />
            </Field>
          </>
        )}
      </div>
    </Modal>
  );
}
