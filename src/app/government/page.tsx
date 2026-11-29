"use client";

import { CheckCircle2, Circle, ClipboardCheck, FileText, Landmark, PackageCheck, Truck, Wallet } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { Callout, n } from "@/components/commercial-ui";
import { Badge, Button, Card, Field, Input, KV, Modal, PageHeader, Progress, Select, Stat, Table, Toast, type Col } from "@/components/ui";
import { DEMO_TODAY } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { useDb } from "@/lib/store";
import type { Customer, GovContract } from "@/lib/types";
import { cn, kg, pct, tk, tkShort, tons } from "@/lib/util";

const DOCS = [
  { id: "qc", label: "Quality certificate", hint: "Moisture ≤ 14%, broken within spec, signed by QC officer" },
  { id: "wb", label: "Weighbridge slip", hint: "Gross / tare / net from mill scale, countersigned at the CSD/LSD" },
  { id: "challan", label: "Delivery challan", hint: "Truck number, bag count (50 kg jute), contract reference" },
  { id: "bill", label: "Bill to Food Directorate", hint: "Quantity × contract rate, with the acknowledged receipt (WQSC)" },
] as const;

export default function GovernmentPage() {
  const t = useT();
  const db = useDb();
  const [deliver, setDeliver] = useState<GovContract | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);

  const govCustomers = useMemo(() => db.customers.filter((c) => c.type === "government"), [db.customers]);

  const sum = useMemo(() => {
    const quota = db.govContracts.reduce((a, c) => a + c.quotaKg, 0);
    const delivered = db.govContracts.reduce((a, c) => a + c.deliveredKg, 0);
    const billed = db.govContracts.reduce((a, c) => a + c.billed, 0);
    const received = db.govContracts.reduce((a, c) => a + c.received, 0);
    const govRec = govCustomers.reduce((a, c) => a + c.receivable, 0);
    return { quota, delivered, billed, received, outstanding: billed - received, govRec };
  }, [db.govContracts, govCustomers]);

  const custCols: Col<Customer>[] = [
    { key: "name", header: t("Office"), cell: (c) => <span className="font-medium">{c.name}</span> },
    { key: "district", header: t("District"), cell: (c) => c.district },
    { key: "phone", header: t("Phone"), cell: (c) => <span className="text-muted">{c.phone}</span> },
    {
      key: "contracts",
      header: t("Contracts"),
      cell: (c) => {
        const cs = db.govContracts.filter((g) => g.office === c.name);
        return cs.length ? cs.map((g) => <Badge key={g.id} className="mr-1">{g.season}</Badge>) : <span className="text-muted">-</span>;
      },
    },
    { key: "limit", header: t("Credit limit"), align: "right", cell: (c) => tkShort(c.creditLimit) },
    { key: "rec", header: t("Receivable"), align: "right", cell: (c) => <span className="font-semibold text-gold">{tk(c.receivable)}</span> },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("Government Supply")}
        subtitle={t("Food Directorate (DG Food) procurement contracts: quota, deliveries, bills and dues")}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t("Contracted quota")} value={tons(sum.quota, 0)} sub={`${db.govContracts.length} ${t("contracts")}`} icon={<Landmark size={16} />} />
        <Stat label={t("Delivered")} value={tons(sum.delivered, 0)} sub={`${pct(sum.quota ? (sum.delivered / sum.quota) * 100 : 0, 0)} ${t("of quota")}`} icon={<PackageCheck size={16} />} tone="ok" />
        <Stat label={t("Billed")} value={tkShort(sum.billed)} sub={`${tkShort(sum.received)} ${t("received")}`} icon={<FileText size={16} />} tone="info" />
        <Stat label={t("Outstanding bills")} value={tkShort(sum.outstanding)} sub={`${t("Govt. receivable")} ${tkShort(sum.govRec)}`} icon={<Wallet size={16} />} tone="gold" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {db.govContracts.map((g) => {
          const prog = g.quotaKg ? (g.deliveredKg / g.quotaKg) * 100 : 0;
          const remaining = Math.max(0, g.quotaKg - g.deliveredKg);
          const outstanding = g.billed - g.received;
          const done = remaining === 0;
          return (
            <Card
              key={g.id}
              title={
                <div className="flex flex-wrap items-center gap-2">
                  <span>{g.office}</span>
                  <Badge tone={done ? "ok" : "brand"}>{done ? t("Quota complete") : t("Active")}</Badge>
                </div>
              }
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                <span className="font-mono">{g.ref}</span>
                <span>{g.season} · {t("Rate")} <b className="text-ink">৳{g.rate}/kg</b> ({tk(g.rate * 40)}/md)</span>
              </div>
              <div className="mb-1 flex items-end justify-between">
                <div>
                  <div className="text-xs text-muted">{t("Delivered vs quota")}</div>
                  <div className="num text-lg font-semibold text-ink">
                    {tons(g.deliveredKg, 0)} <span className="text-sm font-normal text-muted">/ {tons(g.quotaKg, 0)}</span>
                  </div>
                </div>
                <div className="num text-2xl font-semibold text-brand">{pct(prog, 0)}</div>
              </div>
              <Progress value={prog} tone={done ? "ok" : "brand"} />
              <div className="mt-1 text-xs text-muted">{done ? t("All quota delivered") : `${tons(remaining, 0)} (${Math.round(remaining / 50).toLocaleString("en-IN")} ${t("bags of 50 kg")}) ${t("still to deliver")}`}</div>

              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-card-2 p-2">
                  <div className="text-[11px] uppercase tracking-wide text-muted">{t("Billed")}</div>
                  <div className="num text-sm font-semibold text-ink">{tkShort(g.billed)}</div>
                </div>
                <div className="rounded-lg bg-card-2 p-2">
                  <div className="text-[11px] uppercase tracking-wide text-muted">{t("Received")}</div>
                  <div className="num text-sm font-semibold text-ok">{tkShort(g.received)}</div>
                </div>
                <div className="rounded-lg bg-card-2 p-2">
                  <div className="text-[11px] uppercase tracking-wide text-muted">{t("Outstanding")}</div>
                  <div className={cn("num text-sm font-semibold", outstanding > 0 ? "text-gold" : "text-ink")}>{tkShort(outstanding)}</div>
                </div>
              </div>
              <div className="mt-2">
                <div className="mb-1 flex justify-between text-xs text-muted">
                  <span>{t("Collection against bills")}</span>
                  <span>{pct(g.billed ? (g.received / g.billed) * 100 : 0, 0)}</span>
                </div>
                <Progress value={g.billed ? (g.received / g.billed) * 100 : 0} tone="gold" />
              </div>
              <div className="mt-4 flex justify-end">
                <Button size="sm" onClick={() => setDeliver(g)} disabled={done}>
                  <Truck size={14} /> {t("Record delivery")}
                </Button>
              </div>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Card title={t("Government customers")} pad={false}>
          <Table cols={custCols} rows={govCustomers} rowKey={(c) => c.id} empty={t("No government customers")} />
        </Card>
        <Card title={<span className="flex items-center gap-2"><ClipboardCheck size={16} className="text-brand" /> {t("Documents needed per delivery")}</span>}>
          <ol className="space-y-3">
            {DOCS.map((d, i) => (
              <li key={d.id} className="flex gap-3">
                <span className="num grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-semibold text-brand">{i + 1}</span>
                <div>
                  <div className="text-sm font-medium text-ink">{t(d.label)}</div>
                  <div className="text-xs text-muted">{t(d.hint)}</div>
                </div>
              </li>
            ))}
          </ol>
        </Card>
      </div>

      <Callout tone="info" icon={<Landmark size={18} />} title={t("How government supply works")}>
        {t("The mill signs a procurement contract with the District/Regional Food Controller for a fixed quota at the government rate. Rice is delivered to the named CSD/LSD godown, checked by the Food Department inspector, and paid by bill after acknowledgement. Bills usually clear in 30 to 60 days, so dues are tracked separately from trade receivables.")}
      </Callout>

      {deliver && (
        <DeliveryModal
          contract={deliver}
          onClose={() => setDeliver(null)}
          onSaved={(msg) => {
            setDeliver(null);
            setToast(msg);
          }}
        />
      )}
      <Toast msg={toast} onDone={clearToast} />
    </div>
  );
}

function DeliveryModal({ contract, onClose, onSaved }: { contract: GovContract; onClose: () => void; onSaved: (msg: string) => void }) {
  const t = useT();
  const trucks = useDb((s) => s.trucks);
  const customers = useDb((s) => s.customers);
  const updateRecord = useDb((s) => s.updateRecord);
  const addRecord = useDb((s) => s.addRecord);
  const remaining = Math.max(0, contract.quotaKg - contract.deliveredKg);
  const [qty, setQty] = useState(String(Math.min(remaining, 15_000)));
  const [truckId, setTruckId] = useState(trucks.find((x) => x.status === "available")?.id ?? trucks[0]?.id ?? "");
  const [challan, setChallan] = useState("");
  const [docs, setDocs] = useState<Record<string, boolean>>({});

  const kgv = n(qty);
  const amount = kgv * contract.rate;
  const allDocs = DOCS.every((d) => docs[d.id]);
  const valid = kgv > 0 && kgv <= remaining && allDocs;

  const save = () => {
    updateRecord("govContracts", contract.id, { deliveredKg: contract.deliveredKg + kgv, billed: contract.billed + amount });
    const cust = customers.find((c) => c.name === contract.office);
    if (cust) updateRecord("customers", cust.id, { receivable: cust.receivable + amount });
    if (truckId) {
      addRecord("trips", {
        id: `TR-G${Date.now().toString().slice(-6)}`,
        date: DEMO_TODAY,
        truckId,
        direction: "outbound",
        from: "Mill",
        to: contract.office,
        kg: kgv,
        freight: Math.round(kgv * 0.35),
        ref: challan || contract.ref,
      });
    }
    onSaved(`${kg(kgv)} ${t("delivered to")} ${contract.office}. ${t("Bill")} ${tk(amount)}`);
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={t("Record delivery")}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t("Cancel")}</Button>
          <Button onClick={save} disabled={!valid}>
            <PackageCheck size={16} /> {t("Save delivery & bill")}
          </Button>
        </>
      }
    >
      <div className="mb-4 rounded-xl bg-card-2 p-3">
        <KV
          items={[
            [t("Contract"), contract.ref],
            [t("Office"), contract.office],
            [t("Remaining quota"), kg(remaining)],
            [t("Rate"), `৳${contract.rate}/kg`],
          ]}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("Quantity (kg)")} hint={kgv > remaining ? <span className="text-danger">{t("Exceeds remaining quota")}</span> : `${Math.round(kgv / 50).toLocaleString("en-IN")} ${t("jute bags of 50 kg")}`}>
          <Input value={qty} onChange={(e) => setQty(e.target.value)} inputMode="numeric" />
        </Field>
        <Field label={t("Truck")}>
          <Select value={truckId} onChange={(e) => setTruckId(e.target.value)} options={trucks.map((x) => ({ value: x.id, label: `${x.regNo}${x.status !== "available" ? ` (${x.status.replace("_", " ")})` : ""}` }))} />
        </Field>
        <Field label={t("Challan no.")} className="sm:col-span-2">
          <Input value={challan} onChange={(e) => setChallan(e.target.value)} placeholder="CH-GOV-..." />
        </Field>
      </div>
      <div className="mt-4">
        <div className="mb-2 text-xs font-medium text-muted">{t("Document checklist (all required)")}</div>
        <div className="space-y-2">
          {DOCS.map((d) => {
            const on = !!docs[d.id];
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => setDocs((p) => ({ ...p, [d.id]: !p[d.id] }))}
                className={cn("flex w-full items-start gap-2.5 rounded-lg border p-2.5 text-left transition", on ? "border-ok/40 bg-ok-soft" : "border-line hover:bg-card-2")}
              >
                {on ? <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-ok" /> : <Circle size={18} className="mt-0.5 shrink-0 text-muted" />}
                <span>
                  <span className="block text-sm font-medium text-ink">{t(d.label)}</span>
                  <span className="block text-xs text-muted">{t(d.hint)}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="mt-4 flex items-center justify-between rounded-xl border border-brand/30 bg-brand-soft p-3">
        <span className="text-sm text-ink">{t("Bill amount")}</span>
        <span className="num text-lg font-semibold text-brand">{tk(amount)}</span>
      </div>
    </Modal>
  );
}
