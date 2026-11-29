"use client";

import { AlertTriangle, CalendarClock, HandCoins, MessageSquareText, Plus, TrendingUp } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { METHOD_LABEL } from "@/components/finance-common";
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Progress, Select, Stat, Table, Toast } from "@/components/ui";
import { ageing, exposure } from "@/lib/calc";
import { BRAND, DEMO_TODAY } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { useDb } from "@/lib/store";
import type { Customer, PayMethod } from "@/lib/types";
import { addDays, cn, fmtDate, pct, tk, tkShort } from "@/lib/util";

type AgeRow = ReturnType<typeof ageing>[number];

const BANKS = ["Islami Bank", "Dutch-Bangla Bank", "Sonali Bank", "Pubali Bank", "AB Bank", "Uttara Bank", "City Bank", "Al-Arafah Islami Bank", "Janata Bank", "Agrani Bank"];

export default function CollectionsPage() {
  const t = useT();
  const db = useDb();
  const receivePayment = useDb((s) => s.receivePayment);
  const sendSms = useDb((s) => s.sendSms);
  const [payFor, setPayFor] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [reminded, setReminded] = useState<Record<string, boolean>>({});
  const clearToast = useCallback(() => setToast(null), []);

  const rows = useMemo(() => ageing(db), [db]);
  const util = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of db.customers) m.set(c.id, exposure(db, c));
    return m;
  }, [db]);
  const totals = useMemo(
    () =>
      rows.reduce(
        (a, r) => ({ d0_15: a.d0_15 + r.d0_15, d16_30: a.d16_30 + r.d16_30, d31_60: a.d31_60 + r.d31_60, d61_90: a.d61_90 + r.d61_90, d90p: a.d90p + r.d90p, total: a.total + r.total }),
        { d0_15: 0, d16_30: 0, d31_60: 0, d61_90: 0, d90p: 0, total: 0 },
      ),
    [rows],
  );
  const overdue = totals.d31_60 + totals.d61_90 + totals.d90p;
  const monthFrom = DEMO_TODAY.slice(0, 7) + "-01";
  const collections = useMemo(
    () => db.payments.filter((p) => p.direction === "in" && p.partyKind === "customer").sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)),
    [db.payments],
  );
  const mtd = collections.filter((p) => p.date >= monthFrom).reduce((a, p) => a + p.amount, 0);
  const pdc = db.cheques.filter((c) => c.kind === "received" && c.status === "pending" && c.dueDate > DEMO_TODAY);
  const overLimit = db.customers.filter((c) => c.creditLimit > 0 && (util.get(c.id) ?? 0) > c.creditLimit).length;

  const remind = (r: AgeRow) => {
    const c = r.customer;
    const od = r.d31_60 + r.d61_90 + r.d90p;
    const text = `Dear ${c.name}, this is a friendly reminder that ${tk(r.total)} is outstanding on your account with ${BRAND.company}, of which ${tk(od)} is over 30 days. We would be grateful if you could arrange payment at your earliest convenience. Please ignore if already paid. Thank you. -${BRAND.company}`;
    sendSms(c.name, c.phone, text);
    setReminded((m) => ({ ...m, [c.id]: true }));
    setToast(`Reminder SMS sent to ${c.name} (${c.phone})`);
  };

  return (
    <div>
      <PageHeader
        title={t("Collections")}
        subtitle={t("Receivable ageing, credit control and dues recovery")}
        actions={
          <Button onClick={() => setPayFor("")}>
            <Plus size={16} /> {t("Receive payment")}
          </Button>
        }
      />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t("Receivables")} value={tkShort(totals.total)} sub={`${rows.length} customers with dues`} icon={<HandCoins size={16} />} />
        <Stat label={t("Overdue > 30 days")} value={tkShort(overdue)} sub={`${pct((overdue / Math.max(1, totals.total)) * 100)} of book`} icon={<AlertTriangle size={16} />} tone="danger" />
        <Stat label={t("Collected this month")} value={tkShort(mtd)} sub={`${collections.filter((p) => p.date >= monthFrom).length} receipts`} icon={<TrendingUp size={16} />} tone="ok" />
        <Stat label={t("Post-dated cheques")} value={tkShort(pdc.reduce((a, c) => a + c.amount, 0))} sub={`${pdc.length} PDCs in hand · ${overLimit} over limit`} icon={<CalendarClock size={16} />} tone="gold" />
      </div>

      <Card title={t("Ageing buckets")} className="mb-5">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {(
            [
              ["0-15 days", totals.d0_15, "bg-ok"],
              ["16-30 days", totals.d16_30, "bg-brand-2"],
              ["31-60 days", totals.d31_60, "bg-gold"],
              ["61-90 days", totals.d61_90, "bg-warn"],
              ["90+ days", totals.d90p, "bg-danger"],
            ] as const
          ).map(([label, v, bg]) => (
            <div key={label} className="rounded-lg border border-line p-3">
              <div className="flex items-center gap-1.5 text-xs text-muted">
                <span className={cn("h-2 w-2 rounded-full", bg)} /> {label}
              </div>
              <div className="num mt-1 font-semibold text-ink">{tkShort(v)}</div>
              <div className="num text-[11px] text-muted">{pct((v / Math.max(1, totals.total)) * 100)}</div>
            </div>
          ))}
        </div>
        <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-card-2">
          {[
            [totals.d0_15, "bg-ok"],
            [totals.d16_30, "bg-brand-2"],
            [totals.d31_60, "bg-gold"],
            [totals.d61_90, "bg-warn"],
            [totals.d90p, "bg-danger"],
          ].map(([v, bg], i) => (
            <div key={i} className={bg as string} style={{ width: `${((v as number) / Math.max(1, totals.total)) * 100}%` }} />
          ))}
        </div>
      </Card>

      <Card title={t("Receivable ageing by customer")} pad={false} className="mb-5">
        <Table<AgeRow>
          rows={rows}
          rowKey={(r) => r.customer.id}
          cols={[
            {
              key: "c",
              header: t("Customer"),
              cell: (r) => (
                <div>
                  <div className="font-medium">{r.customer.name}</div>
                  <div className="text-xs text-muted">
                    {r.customer.district} · {r.customer.type} · {r.customer.phone}
                  </div>
                </div>
              ),
            },
            { key: "b1", header: "0-15", align: "right", cell: (r) => (r.d0_15 ? tk(r.d0_15) : <span className="text-muted">-</span>) },
            { key: "b2", header: "16-30", align: "right", cell: (r) => (r.d16_30 ? tk(r.d16_30) : <span className="text-muted">-</span>) },
            { key: "b3", header: "31-60", align: "right", cell: (r) => (r.d31_60 ? <span className="text-gold">{tk(r.d31_60)}</span> : <span className="text-muted">-</span>) },
            { key: "b4", header: "61-90", align: "right", cell: (r) => (r.d61_90 ? <span className="text-warn">{tk(r.d61_90)}</span> : <span className="text-muted">-</span>) },
            { key: "b5", header: "90+", align: "right", cell: (r) => (r.d90p ? <span className="font-medium text-danger">{tk(r.d90p)}</span> : <span className="text-muted">-</span>) },
            { key: "t", header: t("Total"), align: "right", cell: (r) => <span className="font-semibold">{tk(r.total)}</span> },
            {
              key: "u",
              header: t("Credit utilisation"),
              cell: (r) => <CreditBar c={r.customer} exp={util.get(r.customer.id) ?? 0} />,
            },
            {
              key: "a",
              header: "",
              cell: (r) => {
                const od = r.d31_60 + r.d61_90 + r.d90p;
                return (
                  <div className="flex justify-end gap-1.5">
                    <Button size="sm" variant="secondary" onClick={() => setPayFor(r.customer.id)}>
                      <HandCoins size={14} /> {t("Receive")}
                    </Button>
                    {od > 0 &&
                      (reminded[r.customer.id] ? (
                        <Badge tone="ok">SMS sent</Badge>
                      ) : (
                        <Button size="sm" variant="ghost" onClick={() => remind(r)} title="Send SMS reminder">
                          <MessageSquareText size={14} /> {t("Remind")}
                        </Button>
                      ))}
                  </div>
                );
              },
            },
          ]}
        />
        <div className="flex flex-wrap justify-between gap-2 border-t border-line px-4 py-2.5 text-sm">
          <span className="font-semibold text-ink">{t("Total")}</span>
          <span className="num flex flex-wrap gap-x-5 text-muted">
            <span>0-15 {tkShort(totals.d0_15)}</span>
            <span>16-30 {tkShort(totals.d16_30)}</span>
            <span>31-60 {tkShort(totals.d31_60)}</span>
            <span>61-90 {tkShort(totals.d61_90)}</span>
            <span className="text-danger">90+ {tkShort(totals.d90p)}</span>
            <b className="text-ink">{tk(totals.total)}</b>
          </span>
        </div>
      </Card>

      <Card title={t("Recent collections")} pad={false}>
        <Table
          rows={collections}
          rowKey={(p) => p.id}
          maxRows={15}
          cols={[
            { key: "d", header: t("Date"), cell: (p) => fmtDate(p.date) },
            { key: "i", header: t("Receipt no"), cell: (p) => <span className="font-mono text-xs">{p.id}</span> },
            { key: "c", header: t("Customer"), cell: (p) => db.customers.find((c) => c.id === p.partyId)?.name ?? p.partyId },
            { key: "m", header: t("Mode"), cell: (p) => <Badge tone={p.method === "cheque" ? "gold" : p.method === "cash" ? "neutral" : "info"}>{METHOD_LABEL[p.method]}</Badge> },
            { key: "r", header: t("Ref"), cell: (p) => <span className="text-xs text-muted">{[p.note, p.ref].filter(Boolean).join(" · ")}</span> },
            { key: "a", header: t("Amount"), align: "right", cell: (p) => <span className="font-medium text-ok">{tk(p.amount)}</span> },
          ]}
        />
      </Card>

      {payFor !== null && (
        <ReceiveModal
          customers={db.customers}
          initial={payFor}
          onClose={() => setPayFor(null)}
          onSave={(i, msg) => {
            receivePayment(i);
            setPayFor(null);
            setToast(msg);
          }}
        />
      )}
      <Toast msg={toast} onDone={clearToast} />
    </div>
  );
}

function CreditBar({ c, exp }: { c: Customer; exp: number }) {
  if (!c.creditLimit) return <span className="text-xs text-muted">No limit set</span>;
  const u = (exp / c.creditLimit) * 100;
  const tone = u > 100 ? "danger" : u > 85 ? "warn" : "brand";
  return (
    <div className="w-40">
      <div className="mb-1 flex justify-between text-[11px]">
        <span className={u > 100 ? "font-semibold text-danger" : "text-muted"}>{pct(u, 0)}</span>
        <span className="text-muted">of {tkShort(c.creditLimit)}</span>
      </div>
      <Progress value={u} tone={tone} />
    </div>
  );
}

type PayInput = Parameters<ReturnType<typeof useDb.getState>["receivePayment"]>[0];

function ReceiveModal({ customers, initial, onClose, onSave }: { customers: Customer[]; initial: string; onClose: () => void; onSave: (i: PayInput, msg: string) => void }) {
  const t = useT();
  const withDues = useMemo(() => [...customers].sort((a, b) => b.receivable - a.receivable), [customers]);
  const [customerId, setCustomerId] = useState(initial || withDues[0]?.id || "");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PayMethod>("bank");
  const [bank, setBank] = useState(BANKS[0]);
  const [chequeNo, setChequeNo] = useState("");
  const [dueDate, setDueDate] = useState(DEMO_TODAY);
  const c = customers.find((x) => x.id === customerId);
  const amt = Number(amount);
  const isCheque = method === "cheque";
  const pdc = isCheque && dueDate > DEMO_TODAY;
  const valid = !!c && amt > 0 && (!isCheque || (chequeNo.trim().length >= 4 && !!dueDate));

  const save = () => {
    if (!valid || !c) return;
    onSave(
      { customerId, amount: amt, method, cheque: isCheque ? { bank, chequeNo: chequeNo.trim(), dueDate } : undefined },
      pdc ? `Post-dated cheque ${chequeNo} of ${tk(amt)} recorded, due ${fmtDate(dueDate)}` : `${tk(amt)} received from ${c.name} by ${METHOD_LABEL[method]}`,
    );
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={t("Receive payment")}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t("Cancel")}</Button>
          <Button onClick={save} disabled={!valid}>{pdc ? t("Record PDC") : t("Save")}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label={t("Customer")}>
          <Select value={customerId} onChange={(e) => setCustomerId(e.target.value)} options={withDues.map((x) => ({ value: x.id, label: `${x.name} (${tkShort(x.receivable)})` }))} />
        </Field>
        {c && (
          <div className="grid grid-cols-3 gap-2 rounded-lg bg-card-2 p-3 text-xs">
            <div><div className="text-muted">Outstanding</div><div className="num mt-0.5 font-semibold text-ink">{tk(c.receivable)}</div></div>
            <div><div className="text-muted">Credit limit</div><div className="num mt-0.5 font-semibold text-ink">{tk(c.creditLimit)}</div></div>
            <div><div className="text-muted">Phone</div><div className="num mt-0.5 font-semibold text-ink">{c.phone}</div></div>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label={`${t("Amount")} (৳)`} hint={c && c.receivable > 0 ? <button type="button" className="text-brand" onClick={() => setAmount(String(c.receivable))}>Full dues {tk(c.receivable)}</button> : undefined}>
            <Input type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" autoFocus />
          </Field>
          <Field label={t("Method")}>
            <Select value={method} onChange={(e) => setMethod(e.target.value as PayMethod)} options={(Object.keys(METHOD_LABEL) as PayMethod[]).map((m) => ({ value: m, label: METHOD_LABEL[m] }))} />
          </Field>
        </div>
        {isCheque && (
          <div className="space-y-3 rounded-lg border border-line p-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("Bank")}>
                <Select value={bank} onChange={(e) => setBank(e.target.value)} options={BANKS.map((b) => ({ value: b, label: b }))} />
              </Field>
              <Field label={t("Cheque no")}>
                <Input value={chequeNo} onChange={(e) => setChequeNo(e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="e.g. 4417825" />
              </Field>
            </div>
            <Field label={t("Due date")} hint={pdc ? "Future date: recorded as a post-dated cheque. Receivable reduces when it clears." : "Current-dated: booked as collection today."}>
              <Input type="date" value={dueDate} min={addDays(DEMO_TODAY, -7)} onChange={(e) => setDueDate(e.target.value)} />
            </Field>
            {pdc && <Badge tone="gold">Post-dated cheque (PDC)</Badge>}
          </div>
        )}
        <p className="text-xs text-muted">Payment is allocated to the oldest unpaid invoices first. An SMS receipt is sent to the customer automatically.</p>
      </div>
    </Modal>
  );
}
