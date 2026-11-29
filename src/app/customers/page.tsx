"use client";

import { Plus, Search, Users } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { Pills } from "@/components/commercial-ui";
import { validPhone } from "@/components/party";
import { Badge, Button, Card, Field, Input, KV, Modal, PageHeader, Progress, Select, Stat, Table, Tabs, Toast } from "@/components/ui";
import { exposure, orderKg } from "@/lib/calc";
import { CUSTOMER_TYPE, dso, priceFor, priceListFor } from "@/lib/commerce";
import { DEMO_TODAY } from "@/lib/config";
import { itemLabel } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { useDb } from "@/lib/store";
import type { Customer } from "@/lib/types";
import { daysBetween, fmtDate, num, pct, tk, tkShort } from "@/lib/util";

type CType = Customer["type"];
const DISTRICTS = ["Chattogram", "Cox's Bazar", "Feni", "Noakhali", "Cumilla", "Rangamati", "Khagrachari", "Lakshmipur", "Chandpur", "Bandarban", "Dhaka", "Narayanganj", "Gazipur"];

export default function CustomersPage() {
  const t = useT();
  const db = useDb();
  const [filter, setFilter] = useState<"all" | CType>("all");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);
  const rows = useMemo(() => {
    const last = new Map<string, string>();
    for (const o of db.orders) if (o.status !== "cancelled" && (!last.get(o.customerId) || o.date > last.get(o.customerId)!)) last.set(o.customerId, o.date);
    return db.customers.map((c) => {
      const ex = exposure(db, c);
      return { c, exposure: ex, util: c.creditLimit ? (ex / c.creditLimit) * 100 : 0, lastOrder: last.get(c.id) ?? "", dso: dso(db, c) };
    });
  }, [db]);
  const shown = rows.filter((r) => (filter === "all" || r.c.type === filter) && (!q.trim() || [r.c.name, r.c.district, r.c.phone, r.c.id, r.c.contactPerson].some((v) => v?.toLowerCase().includes(q.trim().toLowerCase())))).sort((a, b) => b.c.receivable - a.c.receivable);
  const counts: Record<string, number> = { all: rows.length };
  for (const r of rows) counts[r.c.type] = (counts[r.c.type] ?? 0) + 1;
  return (
    <div>
      <PageHeader title={t("Customers")} actions={<Button onClick={() => setAdding(true)}><Plus size={16} /> Register customer</Button>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Customers" value={rows.length} sub={`${rows.filter((r) => r.lastOrder && daysBetween(r.lastOrder, DEMO_TODAY) <= 30).length} bought in 30 days`} icon={<Users size={16} />} />
        <Stat label="Total outstanding" value={tkShort(rows.reduce((a, r) => a + r.c.receivable, 0))} />
        <Stat label="Over credit limit" value={rows.filter((r) => r.util > 100).length} sub={`${rows.filter((r) => r.util > 80 && r.util <= 100).length} above 80%`} />
        <Stat label="Avg days outstanding" value={`${num(rows.filter((r) => r.dso).reduce((a, r) => a + r.dso, 0) / (rows.filter((r) => r.dso).length || 1))} d`} sub="Receivable ÷ daily credit sales" />
      </div>
      <Card pad={false}>
        <div className="flex flex-col gap-3 border-b border-line p-4 lg:flex-row lg:items-center lg:justify-between">
          <Pills value={filter} onChange={setFilter} options={[{ id: "all", label: "All", count: counts.all }, ...(Object.keys(CUSTOMER_TYPE) as CType[]).filter((k) => counts[k]).map((k) => ({ id: k, label: CUSTOMER_TYPE[k].label, count: counts[k] }))]} />
          <label className="relative block w-full lg:w-64"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, district, phone…" className="!pl-9" /></label>
        </div>
        <Table
          rows={shown}
          rowKey={(r) => r.c.id}
          onRowClick={(r) => setSel(r.c.id)}
          pageSize={25}
          cols={[
            { key: "n", header: "Customer", cell: (r) => <div className="min-w-[200px]"><div>{r.c.name}</div><div className="mt-0.5 flex items-center gap-1.5 text-xs font-normal text-muted">{r.c.id} <Badge tone={CUSTOMER_TYPE[r.c.type].tone}>{CUSTOMER_TYPE[r.c.type].label}</Badge></div></div> },
            { key: "z", header: "District / zone", cell: (r) => <div className="text-xs">{r.c.district}<div className="text-muted">{db.zones.find((z) => z.id === r.c.zoneId)?.name ?? "-"}</div></div> },
            { key: "p", header: "Price category", cell: (r) => <span className="text-xs">{priceListFor(db, r.c)?.name ?? "-"}</span> },
            { key: "rep", header: "Sales officer", cell: (r) => <span className="text-xs">{r.c.salesRep ?? "-"}</span> },
            { key: "l", header: "Credit limit", align: "right", cell: (r) => tkShort(r.c.creditLimit) },
            { key: "rec", header: "Outstanding", align: "right", cell: (r) => tk(r.c.receivable) },
            { key: "u", header: "Utilisation", cell: (r) => <div className="w-28"><div className={`mb-1 text-xs ${r.util > 100 ? "font-semibold text-danger" : r.util > 80 ? "text-warn" : "text-muted"}`}>{pct(r.util, 0)}</div><Progress value={r.util} tone={r.util > 100 ? "danger" : r.util > 80 ? "warn" : "brand"} /></div> },
            { key: "d", header: "Days out.", align: "right", cell: (r) => (r.dso ? <span className={r.dso > (r.c.paymentDays ?? 30) ? "text-danger" : ""}>{num(r.dso)}</span> : "-") },
            { key: "lo", header: "Last order", cell: (r) => (r.lastOrder ? fmtDate(r.lastOrder) : "-") },
          ]}
        />
      </Card>
      {sel && <CustomerModal id={sel} onClose={() => setSel(null)} />}
      {adding && <RegisterModal onClose={() => setAdding(false)} onSaved={(n) => { setAdding(false); setToast(`${n} registered.`); }} />}
      <Toast msg={toast} onDone={clearToast} />
    </div>
  );
}

type PTab = "profile" | "ledger" | "history" | "outstanding" | "pricing";

function CustomerModal({ id, onClose }: { id: string; onClose: () => void }) {
  const db = useDb();
  const c = db.customers.find((x) => x.id === id)!;
  const [tab, setTab] = useState<PTab>("profile");
  const invs = db.orders.filter((o) => o.customerId === c.id && o.status === "invoiced").sort((a, b) => a.date.localeCompare(b.date));
  const pays = db.payments.filter((p) => p.partyKind === "customer" && p.partyId === c.id && p.direction === "in");
  const rets = db.salesReturns.filter((r) => r.customerId === c.id && r.kind === "return");
  const sets = db.settlements.filter((s) => s.customerId === c.id);
  const ledger = useMemo(() => {
    const ev = [
      ...invs.map((o) => ({ date: o.date, ref: o.invoiceNo ?? o.id, text: `Invoice ${o.id} · ${num(orderKg(o))} kg`, dr: o.total, cr: 0 })),
      ...pays.map((p) => ({ date: p.date, ref: p.id, text: `${p.method.toUpperCase()} ${p.ref ? `· ${p.ref}` : ""} ${p.note}`, dr: 0, cr: p.amount })),
      ...rets.map((r) => ({ date: r.date, ref: r.id, text: `Credit note: return on ${r.orderId} (${num(r.kg)} kg)`, dr: 0, cr: r.amount })),
      ...sets.map((s) => ({ date: s.date, ref: s.id, text: `Dealer settlement ${s.period}: commission + incentive`, dr: 0, cr: s.total })),
    ].sort((a, b) => a.date.localeCompare(b.date) || b.dr - a.dr);
    const net = ev.reduce((a, e) => a + e.dr - e.cr, 0);
    const opening = c.receivable - net;
    const lines: ((typeof ev)[number] & { bal: number })[] = [];
    for (const e of ev) lines.push({ ...e, bal: (lines.at(-1)?.bal ?? opening) + e.dr - e.cr });
    return { opening, lines: lines.reverse() };
  }, [invs, pays, rets, sets, c.receivable]);
  const unpaid = invs.filter((o) => o.paid < o.total);
  const pl = priceListFor(db, c);
  const items = db.setup.riceProducts.filter((p) => p.active).slice(0, 12).map((p) => `rice:${p.varietyId}:${p.process}`);
  return (
    <Modal open wide onClose={onClose} title={<span>{c.name} <Badge tone={CUSTOMER_TYPE[c.type].tone}>{CUSTOMER_TYPE[c.type].label}</Badge></span>}>
      <Tabs<PTab> value={tab} onChange={setTab} tabs={[{ id: "profile", label: "Profile" }, { id: "ledger", label: "Ledger" }, { id: "history", label: "Orders & payments" }, { id: "outstanding", label: `Outstanding (${unpaid.length})` }, { id: "pricing", label: "Prices" }]} />
      {tab === "profile" && (
        <div className="grid gap-x-8 md:grid-cols-2">
          <KV items={[["Customer no.", c.id], ["Category", CUSTOMER_TYPE[c.type].label], ["Contact", c.contactPerson ?? "-"], ["Phone", c.phone], ["Trade licence", c.tradeLicence ?? "-"], ["Registered", c.registeredOn ? fmtDate(c.registeredOn) : "-"]]} />
          <KV items={[["District", c.district], ["Zone", db.zones.find((z) => z.id === c.zoneId)?.name ?? "-"], ["Sales officer", c.salesRep ?? "-"], ["Price category", pl?.name ?? "-"], ["Credit limit", tk(c.creditLimit)], ["Payment terms", c.paymentDays ? `${c.paymentDays} days` : "Cash"]]} />
          <div className="mt-4 grid grid-cols-3 gap-3 md:col-span-2">
            <div className="rounded-xl border border-line p-3"><div className="text-[11px] text-muted">Outstanding</div><div className="num font-semibold">{tk(c.receivable)}</div></div>
            <div className="rounded-xl border border-line p-3"><div className="text-[11px] text-muted">Exposure incl. open orders</div><div className="num font-semibold">{tk(exposure(db, c))}</div></div>
            <div className="rounded-xl border border-line p-3"><div className="text-[11px] text-muted">Days outstanding</div><div className="num font-semibold">{num(dso(db, c))}</div></div>
          </div>
        </div>
      )}
      {tab === "ledger" && (
        <Table
          rows={[...ledger.lines, { date: "", ref: "", text: "Opening balance (brought forward)", dr: 0, cr: 0, bal: ledger.opening }]}
          rowKey={(l) => `${l.ref}-${l.date}-${l.text}`}
          pageSize={25}
          cols={[
            { key: "d", header: "Date", cell: (l) => (l.date ? fmtDate(l.date) : "") },
            { key: "r", header: "Ref", cell: (l) => <span className="font-mono text-xs">{l.ref}</span> },
            { key: "t", header: "Particulars", cell: (l) => <span className="block max-w-[300px] whitespace-normal text-xs">{l.text}</span> },
            { key: "dr", header: "Debit", align: "right", cell: (l) => (l.dr ? tk(l.dr) : "") },
            { key: "cr", header: "Credit", align: "right", cell: (l) => (l.cr ? tk(l.cr) : "") },
            { key: "b", header: "Balance", align: "right", cell: (l) => <b>{tk(l.bal)}</b> },
          ]}
        />
      )}
      {tab === "history" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Table rows={db.orders.filter((o) => o.customerId === c.id).slice().reverse()} rowKey={(o) => o.id} empty="No orders" cols={[{ key: "d", header: "Date", cell: (o) => fmtDate(o.date) }, { key: "id", header: "Order", cell: (o) => o.id }, { key: "k", header: "Qty", align: "right", cell: (o) => `${num(orderKg(o))} kg` }, { key: "t", header: "Total", align: "right", cell: (o) => tk(o.total) }, { key: "s", header: "Status", cell: (o) => o.status.replace("_", " ") }]} />
          <Table rows={pays.slice().reverse()} rowKey={(p) => p.id} empty="No payments" cols={[{ key: "d", header: "Date", cell: (p) => fmtDate(p.date) }, { key: "id", header: "Receipt", cell: (p) => p.id }, { key: "m", header: "Method", cell: (p) => p.method }, { key: "a", header: "Amount", align: "right", cell: (p) => tk(p.amount) }]} />
        </div>
      )}
      {tab === "outstanding" && (
        <Table
          rows={unpaid}
          rowKey={(o) => o.id}
          empty="Nothing outstanding on invoices"
          cols={[
            { key: "i", header: "Invoice", cell: (o) => o.invoiceNo ?? o.id },
            { key: "d", header: "Date", cell: (o) => fmtDate(o.date) },
            { key: "a", header: "Age", align: "right", cell: (o) => { const d = daysBetween(o.date, DEMO_TODAY); return <span className={d > (c.paymentDays ?? 30) ? "font-semibold text-danger" : ""}>{d} d</span>; } },
            { key: "t", header: "Invoice total", align: "right", cell: (o) => tk(o.total) },
            { key: "p", header: "Paid", align: "right", cell: (o) => tk(o.paid) },
            { key: "due", header: "Due", align: "right", cell: (o) => <b>{tk(o.total - o.paid)}</b> },
          ]}
        />
      )}
      {tab === "pricing" && (
        <Table
          rows={items}
          rowKey={(i) => i}
          cols={[
            { key: "i", header: "Product", cell: (i) => itemLabel(i, db.varieties) },
            ...([50, 25, 5] as const).map((b) => ({ key: String(b), header: `${b} kg ৳/kg`, align: "right" as const, cell: (i: string) => { const p = priceFor(db, { item: i, customerId: c.id, bagSize: b }); return <span>{num(p.list, 2)}{p.special && b === 50 ? <Badge tone="gold" className="ml-1">special</Badge> : null}</span>; } })),
            { key: "d", header: "Max discount", align: "right", cell: () => `৳${pl?.maxDiscount ?? 0}` },
          ]}
        />
      )}
    </Modal>
  );
}

function RegisterModal({ onClose, onSaved }: { onClose: () => void; onSaved: (name: string) => void }) {
  const db = useDb();
  const [f, setF] = useState({ name: "", type: "dealer" as CType, district: "Chattogram", phone: "", contactPerson: "", tradeLicence: "", creditLimit: 1_000_000, paymentDays: 15, priceListId: "", salesRep: "" });
  const [err, setErr] = useState("");
  const zone = db.zones.find((z) => z.districts.includes(f.district));
  const save = () => {
    if (!f.name.trim()) return setErr("Enter the name.");
    if (!validPhone(f.phone)) return setErr("Mobile must be 11 digits starting with 01.");
    if (db.customers.some((c) => c.phone.replace(/\D/g, "") === f.phone.replace(/\D/g, ""))) return setErr("A customer with this mobile already exists.");
    const id = `C${String(db.customers.length + 1).padStart(3, "0")}`;
    db.addRecord("customers", { id, name: f.name.trim(), type: f.type, district: f.district, phone: f.phone, creditLimit: f.type === "retail" ? 0 : f.creditLimit, receivable: 0, zoneId: zone?.id, priceListId: f.priceListId || undefined, salesRep: f.salesRep || db.salesReps.find((r) => r.zoneId === zone?.id)?.name, contactPerson: f.contactPerson || undefined, tradeLicence: f.tradeLicence || undefined, paymentDays: f.type === "retail" ? 0 : f.paymentDays, registeredOn: DEMO_TODAY });
    onSaved(f.name);
  };
  return (
    <Modal open wide onClose={onClose} title="Register customer" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save}>Register</Button></>}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Business name" className="sm:col-span-2"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Category"><Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as CType })} options={(Object.keys(CUSTOMER_TYPE) as CType[]).map((k) => ({ value: k, label: CUSTOMER_TYPE[k].label }))} /></Field>
        <Field label="Contact person"><Input value={f.contactPerson} onChange={(e) => setF({ ...f, contactPerson: e.target.value })} /></Field>
        <Field label="Mobile"><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="01XXXXXXXXX" /></Field>
        <Field label="Trade licence"><Input value={f.tradeLicence} onChange={(e) => setF({ ...f, tradeLicence: e.target.value })} /></Field>
        <Field label="District" hint={zone ? `Zone: ${zone.name}` : "Outside current zones"}><Select value={f.district} onChange={(e) => setF({ ...f, district: e.target.value })} options={DISTRICTS.map((d) => ({ value: d, label: d }))} /></Field>
        <Field label="Price category"><Select value={f.priceListId} onChange={(e) => setF({ ...f, priceListId: e.target.value })} options={[{ value: "", label: "By category (default)" }, ...db.setup.priceLists.filter((p) => p.active).map((p) => ({ value: p.id, label: p.name }))]} /></Field>
        <Field label="Sales officer"><Select value={f.salesRep} onChange={(e) => setF({ ...f, salesRep: e.target.value })} options={[{ value: "", label: "By zone" }, ...db.salesReps.map((r) => ({ value: r.name, label: r.name }))]} /></Field>
        <Field label="Credit limit (৳)"><Input type="number" value={f.creditLimit} onChange={(e) => setF({ ...f, creditLimit: Number(e.target.value) })} disabled={f.type === "retail"} /></Field>
        <Field label="Payment terms (days)"><Input type="number" value={f.paymentDays} onChange={(e) => setF({ ...f, paymentDays: Number(e.target.value) })} disabled={f.type === "retail"} /></Field>
      </div>
      {err && <div className="mt-3 rounded-lg bg-danger-soft p-2.5 text-sm text-danger">{err}</div>}
    </Modal>
  );
}
