"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { Pills } from "@/components/commercial-ui";
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Stat, Table, Tabs, Toast } from "@/components/ui";
import { DEMO_TODAY, KG_PER_MAUND } from "@/lib/config";
import { BUCKETS, PROVISION_RATE, apAgeing, arAgeing, receiptAllocation, supplierBills } from "@/lib/finance";
import { useT } from "@/lib/i18n";
import { buildLedger } from "@/lib/ledger";
import { useDb, useUi } from "@/lib/store";
import type { PayMethod } from "@/lib/types";
import { addDays, daysBetween, fmtDate, num, tk, tkShort } from "@/lib/util";

type Side = "ar" | "ap";
type ArTab = "invoices" | "ageing" | "allocation" | "baddebt" | "notes";
type ApTab = "bills" | "ageing" | "schedule" | "allocation" | "liabilities";

export default function ArApPage() {
  const t = useT();
  const db = useDb();
  const [side, setSide] = useState<Side>("ar");
  const [arTab, setArTab] = useState<ArTab>("ageing");
  const [apTab, setApTab] = useState<ApTab>("schedule");
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);
  const ar = useMemo(() => arAgeing(db), [db]);
  const ap = useMemo(() => apAgeing(db), [db]);
  const L = useMemo(() => buildLedger(db), [db]);
  const allowance = -(L.balance.get("1215") ?? 0);
  return (
    <div>
      <PageHeader title={t("Receivables & Payables")} actions={<Link href="/collections/" className="text-[13px] font-semibold text-brand hover:underline">Collections & reminders →</Link>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Customers owe us" value={tkShort(ar.reduce((a, r) => a + r.total, 0))} sub={`${tkShort(ar.reduce((a, r) => a + r.overdue, 0))} overdue`} />
        <Stat label="Doubtful debt provision" value={tkShort(ar.reduce((a, r) => a + r.provision, 0))} sub={`Booked: ${tkShort(allowance)}`} />
        <Stat label="We owe suppliers" value={tkShort(ap.reduce((a, r) => a + r.total, 0))} sub={`${tkShort(ap.reduce((a, r) => a + r.overdue, 0))} due now`} />
        <Stat label="Dadon advances out" value={tkShort(db.suppliers.reduce((a, s) => a + s.advance, 0))} sub="Recovered from deliveries" />
      </div>
      <div className="mb-4"><Pills value={side} onChange={setSide} options={[{ id: "ar", label: "Accounts receivable" }, { id: "ap", label: "Accounts payable" }]} /></div>
      {side === "ar" ? (
        <>
          <Tabs<ArTab> value={arTab} onChange={setArTab} tabs={[{ id: "invoices", label: "Customer invoices" }, { id: "ageing", label: "Outstanding & ageing" }, { id: "allocation", label: "Receipt allocation" }, { id: "baddebt", label: "Bad debts" }, { id: "notes", label: "Credit & debit notes" }]} />
          {arTab === "invoices" && <Invoices />}
          {arTab === "ageing" && <ArAge rows={ar} />}
          {arTab === "allocation" && <Allocation />}
          {arTab === "baddebt" && <BadDebt rows={ar} allowance={allowance} onToast={setToast} />}
          {arTab === "notes" && <Notes side="customer" onToast={setToast} />}
        </>
      ) : (
        <>
          <Tabs<ApTab> value={apTab} onChange={setApTab} tabs={[{ id: "bills", label: "Supplier bills" }, { id: "ageing", label: "Outstanding & ageing" }, { id: "schedule", label: "Payment schedule" }, { id: "allocation", label: "Payment allocation" }, { id: "liabilities", label: "Advances & liabilities" }]} />
          {apTab === "bills" && <Bills />}
          {apTab === "ageing" && <ApAge rows={ap} />}
          {apTab === "schedule" && <Schedule onToast={setToast} />}
          {apTab === "allocation" && <PayAlloc />}
          {apTab === "liabilities" && <Liabilities onToast={setToast} />}
        </>
      )}
      <Toast msg={toast} onDone={clearToast} />
    </div>
  );
}

const cname = (db: { customers: { id: string; name: string }[] }, id: string) => db.customers.find((c) => c.id === id)?.name ?? id;
const ageCols = <T extends { b: number[]; total: number }>() =>
  BUCKETS.map((b, i) => ({ key: `b${i}`, header: `${b} d`, align: "right" as const, cell: (r: T) => (r.b[i] ? <span className={i >= 3 ? "text-danger" : i === 2 ? "text-warn" : ""}>{num(r.b[i])}</span> : "-") }));

function Invoices() {
  const db = useDb();
  const [view, setView] = useState<"open" | "all">("open");
  const rows = db.orders.filter((o) => o.status === "invoiced" && (view === "all" || o.paid < o.total)).slice().reverse();
  return (
    <Card pad={false} title="Customer invoices (Mushak 6.3)" actions={<Pills value={view} onChange={setView} options={[{ id: "open", label: "Unpaid" }, { id: "all", label: "All" }]} />}>
      <Table
        rows={rows}
        rowKey={(o) => o.id}
        pageSize={25}
        cols={[
          { key: "i", header: "Invoice", cell: (o) => <div>{o.invoiceNo}<div className="text-[11px] font-normal text-muted">{o.id} · {fmtDate(o.date)}</div></div> },
          { key: "c", header: "Customer", cell: (o) => <span className="block max-w-[220px] truncate">{cname(db, o.customerId)}</span> },
          { key: "ty", header: "Sale", cell: (o) => <span className="text-xs capitalize">{o.saleType ?? "credit"}</span> },
          { key: "t", header: "Amount", align: "right", cell: (o) => tk(o.total) },
          { key: "p", header: "Received", align: "right", cell: (o) => tk(o.paid) },
          { key: "d", header: "Due", align: "right", cell: (o) => <b>{tk(o.total - o.paid)}</b> },
          { key: "dd", header: "Due date", cell: (o) => { const due = addDays(o.date, db.customers.find((c) => c.id === o.customerId)?.paymentDays ?? 15); return <span className={o.paid < o.total && due < DEMO_TODAY ? "font-semibold text-danger" : ""}>{fmtDate(due)}</span>; } },
        ]}
      />
    </Card>
  );
}

function ArAge({ rows }: { rows: ReturnType<typeof arAgeing> }) {
  const tot = BUCKETS.map((_, i) => rows.reduce((a, r) => a + r.b[i], 0));
  return (
    <Card pad={false} title="Customer outstanding & ageing" subtitle={`By invoice age. Totals: ${BUCKETS.map((b, i) => `${b} d ${tkShort(tot[i])}`).join(" · ")}`}>
      <Table
        rows={[...rows].sort((a, b) => b.total - a.total)}
        rowKey={(r) => r.c.id}
        pageSize={25}
        cols={[
          { key: "c", header: "Customer", cell: (r) => <div className="max-w-[220px] truncate">{r.c.name}<div className="text-[11px] font-normal text-muted">{r.c.paymentDays ? `${r.c.paymentDays}-day terms` : "Cash"} · limit {tkShort(r.c.creditLimit)}</div></div> },
          ...ageCols<(typeof rows)[number]>(),
          { key: "t", header: "Total", align: "right", cell: (r) => <b>{num(r.total)}</b> },
          { key: "o", header: "Overdue", align: "right", cell: (r) => (r.overdue ? <span className="text-danger">{num(r.overdue)}</span> : "-") },
        ]}
      />
    </Card>
  );
}

function Allocation() {
  const db = useDb();
  const custs = db.customers.filter((c) => db.payments.some((p) => p.partyKind === "customer" && p.partyId === c.id));
  const [cid, setCid] = useState(custs[0]?.id ?? "");
  const rows = receiptAllocation(db, cid);
  return (
    <Card pad={false} title="How each receipt was applied" subtitle="Oldest invoice first; anything left over sits on account against the customer's older balance" actions={<Select value={cid} onChange={(e) => setCid(e.target.value)} className="!h-8 !w-auto !py-0 text-xs" options={custs.map((c) => ({ value: c.id, label: c.name }))} />}>
      <Table
        rows={rows}
        rowKey={(r) => r.p.id}
        pageSize={25}
        empty="No receipts"
        cols={[
          { key: "d", header: "Date", cell: (r) => fmtDate(r.p.date) },
          { key: "r", header: "Receipt", cell: (r) => <div className="font-mono text-xs">{r.p.id}<div className="text-muted">{r.p.method}</div></div> },
          { key: "a", header: "Amount", align: "right", cell: (r) => tk(r.p.amount) },
          { key: "al", header: "Applied to", cell: (r) => <span className="text-xs">{r.alloc.map((x) => `${x.orderId} ${num(x.amount)}`).join(" · ") || "-"}</span> },
          { key: "o", header: "On account", align: "right", cell: (r) => (r.onAccount ? <span className="text-warn">{num(r.onAccount)}</span> : "-") },
        ]}
      />
    </Card>
  );
}

function BadDebt({ rows, allowance, onToast }: { rows: ReturnType<typeof arAgeing>; allowance: number; onToast: (m: string) => void }) {
  const db = useDb();
  const role = useUi((s) => s.role);
  const [wo, setWo] = useState<{ customerId: string; amount: number; reason: string } | null>(null);
  const need = rows.reduce((a, r) => a + r.provision, 0);
  const risky = rows.filter((r) => r.provision > 0 || r.b[3] + r.b[4] > 0).sort((a, b) => b.provision - a.provision);
  const top = (amount: number) => db.postJournal({ date: DEMO_TODAY, type: "ADJ", ref: "Provision", narration: `Doubtful debt provision brought to ৳${num(need)}`, lines: amount > 0 ? [{ account: "6800", dr: amount, cr: 0, cc: "CC-300", branch: "BR1" }, { account: "1215", dr: 0, cr: amount }] : [{ account: "1215", dr: -amount, cr: 0 }, { account: "6800", dr: 0, cr: -amount, cc: "CC-300", branch: "BR1" }] });
  return (
    <>
      <Card title="Provision for doubtful debts" actions={["owner", "accountant"].includes(role) && Math.abs(need - allowance) > 100 && <Button size="sm" onClick={() => { const r = top(need - allowance); onToast(r.msg); }}>Post provision change ({tk(need - allowance)})</Button>}>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-line p-3"><div className="text-[11px] text-muted">Required by ageing policy</div><div className="num font-semibold">{tk(need)}</div><div className="text-[11px] text-muted">{BUCKETS.map((b, i) => `${b}: ${PROVISION_RATE[i] * 100}%`).join(" · ")}</div></div>
          <div className="rounded-xl border border-line p-3"><div className="text-[11px] text-muted">Booked in the ledger</div><div className="num font-semibold">{tk(allowance)}</div></div>
          <div className="rounded-xl border border-line p-3"><div className="text-[11px] text-muted">Difference to post</div><div className={`num font-semibold ${need - allowance > 0 ? "text-danger" : ""}`}>{tk(need - allowance)}</div></div>
        </div>
      </Card>
      <Card pad={false} title="Doubtful accounts" className="mt-4">
        <Table
          rows={risky}
          rowKey={(r) => r.c.id}
          empty="No doubtful accounts"
          cols={[
            { key: "c", header: "Customer", cell: (r) => r.c.name },
            { key: "o", header: "Over 90 days", align: "right", cell: (r) => tk(r.b[3] + r.b[4]) },
            { key: "t", header: "Total due", align: "right", cell: (r) => tk(r.total) },
            { key: "p", header: "Provision", align: "right", cell: (r) => tk(r.provision) },
            { key: "x", header: "", cell: (r) => ["owner", "accountant"].includes(role) && <Button size="sm" variant="ghost" onClick={() => setWo({ customerId: r.c.id, amount: r.b[4] || r.b[3], reason: "" })}>Write off</Button> },
          ]}
        />
      </Card>
      {wo && (
        <Modal open onClose={() => setWo(null)} title={`Write off · ${cname(db, wo.customerId)}`} footer={<><Button variant="secondary" onClick={() => setWo(null)}>Cancel</Button><Button variant="danger" onClick={() => { if (!wo.reason.trim() || wo.amount <= 0) return onToast("Enter an amount and the reason."); const r = db.postJournal({ date: DEMO_TODAY, type: "WO", ref: "Write-off", narration: `Bad debt written off: ${wo.reason}`, lines: [{ account: allowance >= wo.amount ? "1215" : "6800", dr: wo.amount, cr: 0, cc: "CC-300", branch: "BR1" }, { account: "1210", dr: 0, cr: wo.amount, party: { kind: "customer", id: wo.customerId } }] }); onToast(r.msg); if (r.ok) setWo(null); }}>Write off</Button></>}>
          <div className="grid gap-3">
            <Field label="Amount (৳)" hint={allowance >= wo.amount ? "Charged against the provision already booked" : "Charged to bad debts expense"}><Input type="number" value={wo.amount} onChange={(e) => setWo({ ...wo, amount: Number(e.target.value) })} /></Field>
            <Field label="Reason"><Input value={wo.reason} onChange={(e) => setWo({ ...wo, reason: e.target.value })} placeholder="e.g. Dealer closed business, legal recovery failed" /></Field>
            <div className="text-xs text-muted">The owner approves every write-off before it posts.</div>
          </div>
        </Modal>
      )}
    </>
  );
}

function Notes({ side, onToast }: { side: "customer" | "supplier"; onToast: (m: string) => void }) {
  const db = useDb();
  const [d, setD] = useState<{ kind: "credit" | "debit"; partyId: string; amount: number; reason: string } | null>(null);
  const list = db.journals.filter((j) => (j.type === "CN" || j.type === "DN") && j.lines.some((l) => l.party?.kind === side));
  const parties = side === "customer" ? db.customers : db.suppliers;
  const post = () => {
    if (!d || d.amount <= 0 || !d.reason.trim()) return onToast("Enter an amount and the reason.");
    const party = { kind: side, id: d.partyId } as const;
    const lines =
      side === "customer"
        ? d.kind === "credit" ? [{ account: "4150", dr: d.amount, cr: 0, branch: "BR1" }, { account: "1210", dr: 0, cr: d.amount, party }] : [{ account: "1210", dr: d.amount, cr: 0, party }, { account: "4400", dr: 0, cr: d.amount, branch: "BR1" }]
        : d.kind === "debit" ? [{ account: "2120", dr: d.amount, cr: 0, party }, { account: "1310", dr: 0, cr: d.amount }] : [{ account: "1310", dr: d.amount, cr: 0 }, { account: "2120", dr: 0, cr: d.amount, party }];
    const r = db.postJournal({ date: DEMO_TODAY, type: d.kind === "credit" ? "CN" : "DN", ref: `${d.kind === "credit" ? "CN" : "DN"}`, narration: `${d.kind === "credit" ? "Credit" : "Debit"} note: ${d.reason}`, lines });
    onToast(r.msg);
    if (r.ok) setD(null);
  };
  const auto = side === "customer" ? db.salesReturns.filter((r) => r.kind === "return").map((r) => ({ id: r.id, date: r.date, party: cname(db, r.customerId), kind: "Credit note (return)", amount: r.amount })) : db.purchaseReturns.map((r) => ({ id: r.id, date: r.date, party: db.suppliers.find((s) => s.id === r.supplierId)?.name ?? r.supplierId, kind: "Debit note (purchase return)", amount: r.amount }));
  const rows = [...list.map((j) => ({ id: j.id, date: j.date, party: (side === "customer" ? db.customers : db.suppliers).find((p) => p.id === j.lines.find((l) => l.party)?.party?.id)?.name ?? "-", kind: `${j.type === "CN" ? "Credit" : "Debit"} note`, amount: j.lines.reduce((a, l) => a + l.dr, 0), reason: j.narration })), ...auto.map((a) => ({ ...a, reason: "" }))].sort((a, b) => b.date.localeCompare(a.date));
  return (
    <>
      <Card pad={false} title={`${side === "customer" ? "Customer" : "Supplier"} credit & debit notes`} actions={<Button size="sm" onClick={() => setD({ kind: side === "customer" ? "credit" : "debit", partyId: parties[0].id, amount: 5000, reason: "" })}><Plus size={14} /> New note</Button>}>
        <Table rows={rows} rowKey={(r) => r.id} empty="None" cols={[{ key: "id", header: "No.", cell: (r) => <span className="font-mono text-xs">{r.id}</span> }, { key: "d", header: "Date", cell: (r) => fmtDate(r.date) }, { key: "p", header: side === "customer" ? "Customer" : "Supplier", cell: (r) => <span className="block max-w-[220px] truncate">{r.party}</span> }, { key: "k", header: "Type", cell: (r) => r.kind }, { key: "a", header: "Amount", align: "right", cell: (r) => tk(r.amount) }, { key: "r", header: "Reason", cell: (r) => <span className="block max-w-[260px] truncate text-xs">{r.reason}</span> }]} />
      </Card>
      {d && (
        <Modal open onClose={() => setD(null)} title={`New ${side} note`} footer={<><Button variant="secondary" onClick={() => setD(null)}>Cancel</Button><Button onClick={post}>Post</Button></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Type"><Select value={d.kind} onChange={(e) => setD({ ...d, kind: e.target.value as "credit" | "debit" })} options={side === "customer" ? [{ value: "credit", label: "Credit note (reduce what they owe)" }, { value: "debit", label: "Debit note (charge them more)" }] : [{ value: "debit", label: "Debit note (claim from supplier)" }, { value: "credit", label: "Credit note (supplier charges more)" }]} /></Field>
            <Field label={side === "customer" ? "Customer" : "Supplier"}><Select value={d.partyId} onChange={(e) => setD({ ...d, partyId: e.target.value })} options={parties.map((p) => ({ value: p.id, label: p.name }))} /></Field>
            <Field label="Amount (৳)"><Input type="number" value={d.amount} onChange={(e) => setD({ ...d, amount: Number(e.target.value) })} /></Field>
            <Field label="Reason"><Input value={d.reason} onChange={(e) => setD({ ...d, reason: e.target.value })} placeholder={side === "customer" ? "Price difference, short delivery…" : "Moisture claim, short weight…"} /></Field>
          </div>
        </Modal>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
function Bills() {
  const db = useDb();
  const bills = supplierBills(db);
  return (
    <Card pad={false} title="Supplier bills (from GRNs)" subtitle="Each accepted truck is a supplier invoice; dadon recovered is netted off">
      <Table
        rows={bills}
        rowKey={(x) => x.r.id}
        pageSize={25}
        empty="No unpaid bills"
        cols={[
          { key: "g", header: "GRN / slip", cell: (x) => <div>{x.r.grnNo ?? x.r.id}<div className="text-[11px] font-normal text-muted">{x.r.id} · {fmtDate(x.r.date)}</div></div> },
          { key: "s", header: "Supplier", cell: (x) => <span className="block max-w-[220px] truncate">{x.s.name}</span> },
          { key: "q", header: "Maund", align: "right", cell: (x) => num(x.r.acceptedKg / KG_PER_MAUND, 1) },
          { key: "a", header: "Bill", align: "right", cell: (x) => tk(x.r.amount) },
          { key: "d", header: "Dadon off", align: "right", cell: (x) => (x.r.advanceDeducted ? tk(x.r.advanceDeducted) : "-") },
          { key: "n", header: "Net payable", align: "right", cell: (x) => <b>{tk(x.net)}</b> },
          { key: "due", header: "Due", cell: (x) => <span className={x.due < DEMO_TODAY ? "font-semibold text-danger" : ""}>{fmtDate(x.due)}</span> },
        ]}
      />
    </Card>
  );
}

function ApAge({ rows }: { rows: ReturnType<typeof apAgeing> }) {
  return (
    <Card pad={false} title="Supplier outstanding & ageing">
      <Table
        rows={[...rows].sort((a, b) => b.total - a.total)}
        rowKey={(r) => r.s.id}
        pageSize={25}
        cols={[
          { key: "s", header: "Supplier", cell: (r) => <div className="max-w-[220px] truncate">{r.s.name}<div className="text-[11px] font-normal text-muted">{r.bills.length} open bills{r.bf > 0 ? ` · b/f ${tkShort(r.bf)}` : ""}</div></div> },
          ...ageCols<(typeof rows)[number]>(),
          { key: "t", header: "Total", align: "right", cell: (r) => <b>{num(r.total)}</b> },
          { key: "o", header: "Due now", align: "right", cell: (r) => (r.overdue ? <span className="text-danger">{num(r.overdue)}</span> : "-") },
        ]}
      />
    </Card>
  );
}

function Schedule({ onToast }: { onToast: (m: string) => void }) {
  const db = useDb();
  const role = useUi((s) => s.role);
  const [sel, setSel] = useState<string[]>([]);
  const [method, setMethod] = useState<PayMethod>("bank");
  const bills = supplierBills(db);
  const days = Array.from({ length: 10 }, (_, i) => addDays(DEMO_TODAY, i));
  const due = (d: string) => bills.filter((x) => (x.due < DEMO_TODAY ? DEMO_TODAY : x.due) === d);
  const cash = db.balances.bank + db.balances.cash;
  const can = ["owner", "accountant", "manager"].includes(role);
  const selTotal = bills.filter((x) => sel.includes(x.r.id)).reduce((a, x) => a + x.net, 0);
  return (
    <div className="space-y-4">
      <Card title="Payments due in the next 10 days">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {days.map((d) => {
            const v = due(d).reduce((a, x) => a + x.net, 0);
            return (
              <div key={d} className={`rounded-xl border p-2.5 ${v ? "border-gold/40 bg-gold-soft" : "border-line"}`}>
                <div className="text-[11px] text-muted">{d === DEMO_TODAY ? "Today (incl. overdue)" : fmtDate(d)}</div>
                <div className="num text-sm font-semibold">{v ? tkShort(v) : "-"}</div>
                <div className="text-[11px] text-muted">{due(d).length} bills</div>
              </div>
            );
          })}
        </div>
        <div className="mt-3 text-xs text-muted">Bank + cash available {tk(cash)} · CC headroom {tk(db.loan.ccLimit - db.loan.outstanding)}</div>
      </Card>
      <Card
        pad={false}
        title="Bills to pay"
        actions={
          can && sel.length > 0 && (
            <div className="flex items-center gap-2">
              <Select value={method} onChange={(e) => setMethod(e.target.value as PayMethod)} className="!h-8 !w-auto !py-0 text-xs" options={[{ value: "bank", label: "Bank (BEFTN)" }, { value: "bkash", label: "bKash" }, { value: "cash", label: "Cash" }, { value: "cheque", label: "Cheque" }]} />
              <Button size="sm" variant="gold" onClick={() => { for (const id of sel) db.payReceipt(id, method); onToast(`${sel.length} bills paid: ${tk(selTotal)} by ${method}.`); setSel([]); }}>Pay {sel.length} · {tk(selTotal)}</Button>
            </div>
          )
        }
      >
        <Table
          rows={bills}
          rowKey={(x) => x.r.id}
          pageSize={25}
          empty="Nothing due"
          cols={[
            { key: "x", header: "", cell: (x) => <input type="checkbox" aria-label={`Select ${x.r.id}`} checked={sel.includes(x.r.id)} onChange={(e) => setSel(e.target.checked ? [...sel, x.r.id] : sel.filter((y) => y !== x.r.id))} /> },
            { key: "due", header: "Due", cell: (x) => <span className={x.due < DEMO_TODAY ? "font-semibold text-danger" : ""}>{fmtDate(x.due)}</span> },
            { key: "s", header: "Supplier", cell: (x) => <span className="block max-w-[220px] truncate">{x.s.name}</span> },
            { key: "g", header: "GRN", cell: (x) => x.r.grnNo ?? x.r.id },
            { key: "pay", header: "Pay to", cell: (x) => <span className="text-xs">{x.s.type === "farmer" ? `bKash ${x.s.profile?.mfsNo ?? x.s.phone}` : x.s.profile?.bankAccount ?? "Bank details missing"}</span> },
            { key: "n", header: "Net", align: "right", cell: (x) => <b>{tk(x.net)}</b> },
            { key: "age", header: "Age", align: "right", cell: (x) => `${daysBetween(x.r.date, DEMO_TODAY)} d` },
          ]}
        />
      </Card>
    </div>
  );
}

function PayAlloc() {
  const db = useDb();
  const pays = db.payments.filter((p) => p.direction === "out" && (p.partyKind === "supplier" || p.partyKind === "broker")).slice(-120).reverse();
  return (
    <Card pad={false} title="Supplier payments & what they settled">
      <Table
        rows={pays}
        rowKey={(p) => p.id}
        pageSize={25}
        cols={[
          { key: "d", header: "Date", cell: (p) => fmtDate(p.date) },
          { key: "v", header: "Voucher", cell: (p) => <span className="font-mono text-xs">{p.id}</span> },
          { key: "s", header: "Paid to", cell: (p) => <span className="block max-w-[220px] truncate">{p.partyKind === "broker" ? db.brokers.find((b) => b.id === p.partyId)?.name : db.suppliers.find((s) => s.id === p.partyId)?.name}</span> },
          { key: "f", header: "Settled", cell: (p) => (p.ref === "DADON" ? <Badge tone="gold">Dadon advance</Badge> : p.ref === "COMMISSION" ? <Badge tone="info">Broker commission</Badge> : <span className="font-mono text-xs">{p.ref}{db.receipts.find((r) => r.id === p.ref)?.grnNo ? ` · ${db.receipts.find((r) => r.id === p.ref)!.grnNo}` : ""}</span>) },
          { key: "m", header: "Method", cell: (p) => p.method },
          { key: "a", header: "Amount", align: "right", cell: (p) => tk(p.amount) },
        ]}
      />
    </Card>
  );
}

function Liabilities({ onToast }: { onToast: (m: string) => void }) {
  const db = useDb();
  const L = useMemo(() => buildLedger(db), [db]);
  const bal = (c: string) => -(L.balance.get(c) ?? 0);
  return (
    <div className="space-y-4">
      <Card title="Purchase liabilities & advances">
        <Table
          rows={[
            { k: "Trade payables: paddy suppliers", v: bal("2120"), n: "Accepted trucks not yet paid" },
            { k: "Broker commission payable", v: bal("2125"), n: "Accrued on each brokered truck" },
            { k: "Accrued expenses", v: bal("2130"), n: "CC interest this month" },
            { k: "VDS / TDS payable", v: bal("2220"), n: "Tax withheld, due to the treasury by the 15th" },
            { k: "Advances to suppliers (dadon)", v: -bal("1220"), n: "An asset: recovered from deliveries" },
          ]}
          rowKey={(r) => r.k}
          cols={[{ key: "k", header: "Account", cell: (r) => r.k }, { key: "n", header: "What it is", cell: (r) => <span className="text-xs text-muted">{r.n}</span> }, { key: "v", header: "Balance", align: "right", cell: (r) => <b>{tk(r.v)}</b> }]}
        />
      </Card>
      <Notes side="supplier" onToast={onToast} />
    </div>
  );
}
