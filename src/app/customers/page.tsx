"use client";

import { AlertTriangle, Phone, Plus, Search, UserPlus, Users, Wallet } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { Callout, Pills, n } from "@/components/commercial-ui";
import { Badge, Button, Card, Field, Input, KV, Modal, PageHeader, Progress, Select, Stat, Table, Toast, type Col } from "@/components/ui";
import { exposure } from "@/lib/calc";
import { DEMO_TODAY } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { useDb } from "@/lib/store";
import type { Customer } from "@/lib/types";
import { daysBetween, fmtDate, pct, tk, tkShort } from "@/lib/util";

type CType = Customer["type"];
const TYPE_LABEL: Record<CType, string> = {
  dealer: "Dealer",
  aratdar: "Aratdar",
  retail: "Retail",
  government: "Government",
  byproduct: "By-product buyer",
};
const TYPE_TONE: Record<CType, "brand" | "gold" | "info" | "neutral" | "warn"> = {
  dealer: "brand",
  aratdar: "gold",
  retail: "info",
  government: "neutral",
  byproduct: "warn",
};

interface Row {
  c: Customer;
  exposure: number;
  util: number;
  lastOrder: string;
}

export default function CustomersPage() {
  const t = useT();
  const db = useDb();
  const [filter, setFilter] = useState<"all" | CType>("all");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Customer | null>(null);
  const [adding, setAdding] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);

  const rows = useMemo<Row[]>(() => {
    const last = new Map<string, string>();
    for (const o of db.orders) {
      if (o.status === "cancelled") continue;
      const cur = last.get(o.customerId);
      if (!cur || o.date > cur) last.set(o.customerId, o.date);
    }
    return db.customers.map((c) => {
      const ex = exposure(db, c);
      return { c, exposure: ex, util: c.creditLimit ? (ex / c.creditLimit) * 100 : 0, lastOrder: last.get(c.id) ?? "" };
    });
  }, [db]);

  const shown = useMemo(() => {
    const qq = q.trim().toLowerCase();
    return rows
      .filter((r) => filter === "all" || r.c.type === filter)
      .filter((r) => !qq || r.c.name.toLowerCase().includes(qq) || r.c.district.toLowerCase().includes(qq) || r.c.phone.includes(qq) || r.c.id.toLowerCase().includes(qq))
      .sort((a, b) => b.c.receivable - a.c.receivable);
  }, [rows, filter, q]);

  const totals = useMemo(() => {
    const totalRec = rows.reduce((a, r) => a + r.c.receivable, 0);
    const over = rows.filter((r) => r.util > 100);
    const nearing = rows.filter((r) => r.util > 80 && r.util <= 100);
    const active30 = rows.filter((r) => r.lastOrder && daysBetween(r.lastOrder, DEMO_TODAY) <= 30).length;
    return { totalRec, over, nearing, active30 };
  }, [rows]);

  const counts = useMemo(() => {
    const m: Record<string, number> = { all: rows.length };
    for (const r of rows) m[r.c.type] = (m[r.c.type] ?? 0) + 1;
    return m;
  }, [rows]);

  const cols: Col<Row>[] = [
    {
      key: "name",
      header: t("Customer"),
      cell: (r) => (
        <div className="min-w-[200px]">
          <div className="font-medium text-ink">{r.c.name}</div>
          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
            <span>{r.c.id}</span>
            <Badge tone={TYPE_TONE[r.c.type]}>{t(TYPE_LABEL[r.c.type])}</Badge>
          </div>
        </div>
      ),
    },
    { key: "district", header: t("District"), cell: (r) => r.c.district },
    {
      key: "phone",
      header: t("Phone"),
      cell: (r) => (
        <span className="inline-flex items-center gap-1 text-muted">
          <Phone size={12} /> {r.c.phone}
        </span>
      ),
    },
    { key: "limit", header: t("Credit limit"), align: "right", cell: (r) => tkShort(r.c.creditLimit) },
    { key: "rec", header: t("Receivable"), align: "right", cell: (r) => <span className="font-medium">{tk(r.c.receivable)}</span> },
    { key: "exp", header: t("Exposure"), align: "right", cell: (r) => tk(r.exposure) },
    {
      key: "util",
      header: t("Utilisation"),
      cell: (r) => (
        <div className="w-32">
          <div className="mb-1 flex justify-between text-xs">
            <span className={r.util > 100 ? "font-semibold text-danger" : r.util > 80 ? "text-warn" : "text-muted"}>{pct(r.util, 0)}</span>
            {r.util > 100 && <span className="text-danger">{t("Over")}</span>}
          </div>
          <Progress value={r.util} tone={r.util > 100 ? "danger" : r.util > 80 ? "warn" : "brand"} />
        </div>
      ),
    },
    {
      key: "last",
      header: t("Last order"),
      cell: (r) =>
        r.lastOrder ? (
          <div>
            <div>{fmtDate(r.lastOrder)}</div>
            <div className="text-xs text-muted">{daysBetween(r.lastOrder, DEMO_TODAY) === 0 ? t("Today") : `${daysBetween(r.lastOrder, DEMO_TODAY)} ${t("days ago")}`}</div>
          </div>
        ) : (
          <span className="text-muted">-</span>
        ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("Customers")}
        subtitle={t("Dealers, aratdars, retail, government and by-product buyers with credit control")}
        actions={
          <Button onClick={() => setAdding(true)}>
            <UserPlus size={16} /> {t("Add customer")}
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t("Customers")} value={rows.length} sub={`${totals.active30} ${t("ordered in last 30 days")}`} icon={<Users size={16} />} />
        <Stat label={t("Total receivable")} value={tkShort(totals.totalRec)} sub={t("All customer dues")} icon={<Wallet size={16} />} tone="gold" />
        <Stat label={t("Over credit limit")} value={totals.over.length} sub={totals.over.length ? tkShort(totals.over.reduce((a, r) => a + r.exposure - r.c.creditLimit, 0)) + " " + t("above limits") : t("None")} icon={<AlertTriangle size={16} />} tone="danger" />
        <Stat label={t("Above 80% of limit")} value={totals.nearing.length} sub={t("Watch before next order")} icon={<AlertTriangle size={16} />} tone="warn" />
      </div>

      {totals.over.length > 0 && (
        <Callout tone="danger" icon={<AlertTriangle size={18} />} title={t("Credit limit breached")}>
          {totals.over.map((r) => r.c.name).join(", ")}. {t("New orders for these customers are routed to the owner for approval automatically.")}
        </Callout>
      )}

      <Card pad={false}>
        <div className="flex flex-col gap-3 border-b border-line p-4 lg:flex-row lg:items-center lg:justify-between">
          <Pills
            value={filter}
            onChange={setFilter}
            options={[
              { id: "all", label: t("All"), count: counts.all },
              ...(Object.keys(TYPE_LABEL) as CType[]).map((k) => ({ id: k, label: t(TYPE_LABEL[k]), count: counts[k] ?? 0 })),
            ]}
          />
          <div className="relative w-full lg:w-72">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search name, district, phone")} className="pl-9" />
          </div>
        </div>
        <Table cols={cols} rows={shown} rowKey={(r) => r.c.id} onRowClick={(r) => setSel(r.c)} empty={t("No customers match")} />
      </Card>

      {sel && <LedgerModal customer={sel} onClose={() => setSel(null)} />}
      {adding && (
        <AddCustomerModal
          onClose={() => setAdding(false)}
          onSaved={(name) => {
            setAdding(false);
            setToast(`${name} ${t("added")}`);
          }}
        />
      )}
      <Toast msg={toast} onDone={clearToast} />
    </div>
  );
}

interface LedgerLine {
  key: string;
  date: string;
  kind: "opening" | "invoice" | "payment";
  ref: string;
  detail: string;
  debit: number;
  credit: number;
  balance: number;
  due?: number;
}

function LedgerModal({ customer, onClose }: { customer: Customer; onClose: () => void }) {
  const t = useT();
  const db = useDb();
  const c = db.customers.find((x) => x.id === customer.id) ?? customer;

  const { lines, invoices, ex, invTotal, payTotal, unpaid } = useMemo(() => {
    const invs = db.orders.filter((o) => o.customerId === c.id && o.status === "invoiced").sort((a, b) => a.date.localeCompare(b.date));
    const pays = db.payments.filter((p) => p.partyKind === "customer" && p.partyId === c.id && p.direction === "in").sort((a, b) => a.date.localeCompare(b.date));
    const invTotal = invs.reduce((a, o) => a + o.total, 0);
    const payTotal = pays.reduce((a, p) => a + p.amount, 0);
    const opening = c.receivable - invTotal + payTotal;
    const events: Omit<LedgerLine, "balance">[] = [
      ...invs.map((o) => ({ key: o.id, date: o.date, kind: "invoice" as const, ref: o.invoiceNo ?? o.id, detail: `${o.id} · ${o.lines.map((l) => `${Math.round(l.kg / 1000 * 10) / 10} t`).join(" + ")}`, debit: o.total, credit: 0, due: o.total - o.paid })),
      ...pays.map((p) => ({ key: p.id, date: p.date, kind: "payment" as const, ref: p.id, detail: `${p.method.toUpperCase()}${p.ref ? ` · ${p.ref}` : ""} · ${p.note}`, debit: 0, credit: p.amount })),
    ].sort((a, b) => a.date.localeCompare(b.date) || (a.kind === "invoice" ? -1 : 1));
    let bal = opening;
    const out: LedgerLine[] = [{ key: "open", date: events[0]?.date ?? DEMO_TODAY, kind: "opening", ref: "-", detail: "Opening balance (brought forward)", debit: 0, credit: 0, balance: opening }];
    for (const e of events) {
      bal += e.debit - e.credit;
      out.push({ ...e, balance: bal });
    }
    const unpaid = invs.filter((o) => o.paid < o.total);
    return { lines: out.reverse(), invoices: invs, ex: exposure(db, c), invTotal, payTotal, unpaid };
  }, [db, c]);

  const cols: Col<LedgerLine>[] = [
    { key: "date", header: t("Date"), cell: (l) => fmtDate(l.date) },
    {
      key: "ref",
      header: t("Voucher"),
      cell: (l) => (
        <div>
          <div className="flex items-center gap-1.5">
            {l.kind === "invoice" && <Badge tone="gold">{t("Invoice")}</Badge>}
            {l.kind === "payment" && <Badge tone="ok">{t("Payment")}</Badge>}
            {l.kind === "opening" && <Badge>{t("Opening")}</Badge>}
            <span className="font-medium">{l.ref}</span>
          </div>
          <div className="mt-0.5 max-w-[280px] truncate text-xs text-muted">{t(l.detail)}</div>
        </div>
      ),
    },
    { key: "dr", header: t("Debit"), align: "right", cell: (l) => (l.debit ? tk(l.debit) : "") },
    { key: "cr", header: t("Credit"), align: "right", cell: (l) => (l.credit ? <span className="text-ok">{tk(l.credit)}</span> : "") },
    {
      key: "due",
      header: t("Due"),
      align: "right",
      cell: (l) => (l.kind === "invoice" ? l.due ? <span className="text-danger">{tk(l.due)}</span> : <Badge tone="ok">{t("Paid")}</Badge> : ""),
    },
    { key: "bal", header: t("Balance"), align: "right", cell: (l) => <span className="font-semibold">{tk(l.balance)}</span> },
  ];

  const util = c.creditLimit ? (ex / c.creditLimit) * 100 : 0;
  return (
    <Modal open onClose={onClose} wide title={<span>{c.name} <span className="text-sm font-normal text-muted">· {t("Customer ledger")}</span></span>}>
      <div className="grid gap-4 md:grid-cols-[1fr_1.3fr]">
        <div className="rounded-xl border border-line bg-card-2 p-4">
          <KV
            items={[
              [t("Type"), t(TYPE_LABEL[c.type])],
              [t("District"), c.district],
              [t("Phone"), c.phone],
              [t("Credit limit"), tk(c.creditLimit)],
              [t("Exposure"), <span key="e" className={util > 100 ? "text-danger" : ""}>{tk(ex)}</span>],
            ]}
          />
          <div className="mt-3">
            <Progress value={util} tone={util > 100 ? "danger" : util > 80 ? "warn" : "brand"} />
            <div className="mt-1 text-xs text-muted">{pct(util, 0)} {t("of credit limit used")}</div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <MiniStat label={t("Receivable")} value={tk(c.receivable)} tone="text-gold" />
          <MiniStat label={t("Invoices (60 days)")} value={tk(invTotal)} sub={`${invoices.length} ${t("invoices")}`} />
          <MiniStat label={t("Received (60 days)")} value={tk(payTotal)} tone="text-ok" />
          <MiniStat label={t("Unpaid invoices")} value={unpaid.length} sub={unpaid.length ? `${t("oldest")} ${fmtDate(unpaid[0].date)}` : t("All settled")} tone={unpaid.length ? "text-danger" : "text-ok"} />
        </div>
      </div>
      <div className="mt-4 rounded-xl border border-line">
        <Table cols={cols} rows={lines} rowKey={(l) => l.key} maxRows={60} empty={t("No transactions")} />
      </div>
    </Modal>
  );
}

function MiniStat({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: string; tone?: string }) {
  return (
    <div className="rounded-xl border border-line p-3">
      <div className="text-xs text-muted">{label}</div>
      <div className={`num mt-1 text-lg font-semibold ${tone ?? "text-ink"}`}>{value}</div>
      {sub && <div className="text-xs text-muted">{sub}</div>}
    </div>
  );
}

const DISTRICTS = ["Chattogram", "Cox's Bazar", "Feni", "Noakhali", "Cumilla", "Rangamati", "Khagrachari", "Lakshmipur", "Chandpur", "Bandarban", "Dhaka", "Sylhet"];

function AddCustomerModal({ onClose, onSaved }: { onClose: () => void; onSaved: (name: string) => void }) {
  const t = useT();
  const customers = useDb((s) => s.customers);
  const addRecord = useDb((s) => s.addRecord);
  const [f, setF] = useState({ name: "", type: "dealer" as CType, district: "Chattogram", phone: "", creditLimit: "1000000", opening: "0" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((p) => ({ ...p, [k]: e.target.value }));
  const phoneOk = /^01[3-9]\d{8}$/.test(f.phone.replace(/[-\s]/g, ""));
  const valid = f.name.trim().length > 2 && phoneOk && n(f.creditLimit) >= 0;

  const save = () => {
    const maxNo = customers.reduce((a, c) => Math.max(a, Number(c.id.replace(/\D/g, "")) || 0), 0);
    const rec: Customer = {
      id: `C${String(maxNo + 1).padStart(3, "0")}`,
      name: f.name.trim(),
      type: f.type,
      district: f.district,
      phone: f.phone.replace(/[-\s]/g, ""),
      creditLimit: n(f.creditLimit),
      receivable: n(f.opening),
    };
    addRecord("customers", rec);
    onSaved(rec.name);
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={t("Add customer")}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t("Cancel")}</Button>
          <Button onClick={save} disabled={!valid}>
            <Plus size={16} /> {t("Save")}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("Business name")} className="sm:col-span-2">
          <Input value={f.name} onChange={set("name")} placeholder="e.g. Kalurghat Rice Agency" autoFocus />
        </Field>
        <Field label={t("Type")}>
          <Select value={f.type} onChange={set("type")} options={(Object.keys(TYPE_LABEL) as CType[]).map((k) => ({ value: k, label: t(TYPE_LABEL[k]) }))} />
        </Field>
        <Field label={t("District")}>
          <Select value={f.district} onChange={set("district")} options={DISTRICTS.map((d) => ({ value: d, label: d }))} />
        </Field>
        <Field label={t("Mobile")} hint={f.phone && !phoneOk ? <span className="text-danger">{t("Enter an 11-digit BD mobile number")}</span> : undefined}>
          <Input value={f.phone} onChange={set("phone")} placeholder="017XXXXXXXX" inputMode="tel" />
        </Field>
        <Field label={t("Credit limit (৳)")} hint={tk(n(f.creditLimit))}>
          <Input value={f.creditLimit} onChange={set("creditLimit")} inputMode="numeric" />
        </Field>
        <Field label={t("Opening balance (৳)")} hint={t("Dues carried over from the old ledger")} className="sm:col-span-2">
          <Input value={f.opening} onChange={set("opening")} inputMode="numeric" />
        </Field>
      </div>
    </Modal>
  );
}
