"use client";

import { ArrowRight, CheckCircle2, Factory, Handshake, Plus, Wallet, Warehouse } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { Callout, Pills, n } from "@/components/commercial-ui";
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Stat, Table, Toast, type Col } from "@/components/ui";
import { DEMO_TODAY, KG_PER_MAUND } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { useDb } from "@/lib/store";
import type { ContractJob } from "@/lib/types";
import { fmtDate, kg, maund, tk, tons } from "@/lib/util";

const EXPECTED_YIELD = 0.645;
type Status = ContractJob["status"];
const FLOW: Status[] = ["received", "milling", "ready", "delivered"];
const STATUS_LABEL: Record<Status, string> = { received: "Received", milling: "Milling", ready: "Ready for pickup", delivered: "Delivered" };
const STATUS_TONE: Record<Status, "info" | "warn" | "gold" | "ok"> = { received: "info", milling: "warn", ready: "gold", delivered: "ok" };
const NEXT_LABEL: Partial<Record<Status, string>> = { received: "Start milling", milling: "Mark ready", ready: "Deliver & bill" };

/** Delivery date is stored on the record when the job is delivered (not in the base type). */
type Job = ContractJob & { deliveredOn?: string };

export default function ContractMillingPage() {
  const t = useT();
  const jobs = useDb((s) => s.contractJobs) as Job[];
  const varieties = useDb((s) => s.varieties);
  const updateRecord = useDb((s) => s.updateRecord);
  const [filter, setFilter] = useState<"all" | "active" | Status>("all");
  const [adding, setAdding] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);

  const vName = useCallback((id: string) => varieties.find((v) => v.id === id)?.name ?? id, [varieties]);

  const stats = useMemo(() => {
    const month = DEMO_TODAY.slice(0, 7);
    const active = jobs.filter((j) => j.status !== "delivered");
    const paddyHeld = jobs.filter((j) => j.status === "received" || j.status === "milling").reduce((a, j) => a + j.paddyKg, 0);
    const riceReady = jobs.filter((j) => j.status === "ready").reduce((a, j) => a + j.riceReturnedKg, 0);
    const monthDelivered = jobs.filter((j) => j.status === "delivered" && (j.deliveredOn ?? j.date).startsWith(month));
    const income = monthDelivered.reduce((a, j) => a + j.billed, 0);
    const pipeline = active.reduce((a, j) => a + (j.paddyKg / KG_PER_MAUND) * j.chargePerMaund, 0);
    const totalBilled = jobs.reduce((a, j) => a + j.billed, 0);
    return { active: active.length, paddyHeld, riceReady, income, monthJobs: monthDelivered.length, pipeline, totalBilled };
  }, [jobs]);

  const shown = useMemo(
    () =>
      [...jobs]
        .filter((j) => filter === "all" || (filter === "active" ? j.status !== "delivered" : j.status === filter))
        .sort((a, b) => FLOW.indexOf(a.status) - FLOW.indexOf(b.status) || b.date.localeCompare(a.date)),
    [jobs, filter],
  );

  const advance = (j: Job) => {
    const idx = FLOW.indexOf(j.status);
    const next = FLOW[idx + 1];
    if (!next) return;
    const patch: Record<string, unknown> = { status: next };
    if (next === "ready") patch.riceReturnedKg = Math.round(j.paddyKg * EXPECTED_YIELD);
    if (next === "delivered") {
      patch.billed = Math.round((j.paddyKg / KG_PER_MAUND) * j.chargePerMaund);
      patch.deliveredOn = DEMO_TODAY;
      if (!j.riceReturnedKg) patch.riceReturnedKg = Math.round(j.paddyKg * EXPECTED_YIELD);
    }
    updateRecord("contractJobs", j.id, patch);
    setToast(next === "delivered" ? `${j.id} ${t("delivered, billed")} ${tk(patch.billed as number)}` : `${j.id} → ${t(STATUS_LABEL[next])}`);
  };

  const cols: Col<Job>[] = [
    {
      key: "id",
      header: t("Job"),
      cell: (j) => (
        <div>
          <div className="font-medium">{j.id}</div>
          <div className="text-xs text-muted">{fmtDate(j.date)}</div>
        </div>
      ),
    },
    { key: "trader", header: t("Trader"), cell: (j) => <span className="font-medium">{j.trader}</span> },
    { key: "variety", header: t("Variety"), cell: (j) => vName(j.varietyId) },
    {
      key: "paddy",
      header: t("Paddy"),
      align: "right",
      cell: (j) => (
        <div>
          <div>{kg(j.paddyKg)}</div>
          <div className="text-xs text-muted">{maund(j.paddyKg)}</div>
        </div>
      ),
    },
    { key: "charge", header: t("Charge / md"), align: "right", cell: (j) => tk(j.chargePerMaund) },
    { key: "exp", header: t("Expected rice"), align: "right", cell: (j) => <span className="text-muted">{kg(j.paddyKg * EXPECTED_YIELD)}</span> },
    { key: "ret", header: t("Rice returned"), align: "right", cell: (j) => (j.riceReturnedKg ? kg(j.riceReturnedKg) : <span className="text-muted">-</span>) },
    { key: "status", header: t("Status"), cell: (j) => <Badge tone={STATUS_TONE[j.status]}>{t(STATUS_LABEL[j.status])}</Badge> },
    { key: "billed", header: t("Billed"), align: "right", cell: (j) => (j.billed ? <span className="font-semibold">{tk(j.billed)}</span> : <span className="text-muted">-</span>) },
    {
      key: "act",
      header: "",
      align: "right",
      cell: (j) =>
        j.status === "delivered" ? (
          <span className="inline-flex items-center gap-1 text-xs text-ok">
            <CheckCircle2 size={14} /> {t("Closed")}
          </span>
        ) : (
          <Button size="sm" variant={j.status === "ready" ? "primary" : "secondary"} onClick={() => advance(j)}>
            {t(NEXT_LABEL[j.status] ?? "")} <ArrowRight size={13} />
          </Button>
        ),
    },
  ];

  const counts = useMemo(() => {
    const m: Record<string, number> = { all: jobs.length, active: 0 };
    for (const j of jobs) {
      m[j.status] = (m[j.status] ?? 0) + 1;
      if (j.status !== "delivered") m.active++;
    }
    return m;
  }, [jobs]);

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("Contract Milling")}
        subtitle={t("Milling traders' own paddy for a per-maund charge. Trader paddy is held separately from mill stock")}
        actions={
          <Button onClick={() => setAdding(true)}>
            <Plus size={16} /> {t("New job")}
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t("Active jobs")} value={stats.active} sub={`${tk(stats.pipeline)} ${t("charges in pipeline")}`} icon={<Factory size={16} />} />
        <Stat label={t("Trader paddy at mill")} value={tons(stats.paddyHeld)} sub={`${maund(stats.paddyHeld)} · ${t("not in mill stock")}`} icon={<Warehouse size={16} />} tone="info" />
        <Stat label={t("Rice awaiting pickup")} value={tons(stats.riceReady)} sub={kg(stats.riceReady)} icon={<Handshake size={16} />} tone="gold" />
        <Stat label={t("Milling income this month")} value={tk(stats.income)} sub={`${stats.monthJobs} ${t("jobs delivered")} · ${tk(stats.totalBilled)} ${t("all time")}`} icon={<Wallet size={16} />} tone="ok" />
      </div>

      <Card pad={false}>
        <div className="border-b border-line p-4">
          <Pills
            value={filter}
            onChange={setFilter}
            options={[
              { id: "all", label: t("All"), count: counts.all },
              { id: "active", label: t("Active"), count: counts.active },
              ...FLOW.map((s) => ({ id: s, label: t(STATUS_LABEL[s]), count: counts[s] ?? 0 })),
            ]}
          />
        </div>
        <Table cols={cols} rows={shown} rowKey={(j) => j.id} empty={t("No jobs")} />
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title={t("Job flow")}>
          <div className="flex flex-wrap items-center gap-2">
            {FLOW.map((s, i) => (
              <div key={s} className="flex items-center gap-2">
                <Badge tone={STATUS_TONE[s]}>
                  {t(STATUS_LABEL[s])} · {counts[s] ?? 0}
                </Badge>
                {i < FLOW.length - 1 && <ArrowRight size={14} className="text-muted" />}
              </div>
            ))}
          </div>
          <p className="mt-3 text-sm text-muted">
            {t("Paddy is weighed in against the trader's name, milled as a separate batch, and the rice, broken and bran are returned. The charge is billed per maund of paddy on delivery.")}
          </p>
        </Card>
        <Callout tone="gold" icon={<Warehouse size={18} />} title={t("Kept out of the mill's own stock")}>
          {t("Trader paddy is a custody item: it does not count in stock value, bank drawing power or the mill's yield figures. Expected rice is shown at")} {Math.round(EXPECTED_YIELD * 1000) / 10}% {t("of paddy weight so shortfalls can be explained to the trader.")}
        </Callout>
      </div>

      {adding && (
        <NewJobModal
          onClose={() => setAdding(false)}
          onSaved={(id) => {
            setAdding(false);
            setToast(`${t("Job")} ${id} ${t("created")}`);
          }}
        />
      )}
      <Toast msg={toast} onDone={clearToast} />
    </div>
  );
}

function NewJobModal({ onClose, onSaved }: { onClose: () => void; onSaved: (id: string) => void }) {
  const t = useT();
  const varieties = useDb((s) => s.varieties);
  const jobs = useDb((s) => s.contractJobs);
  const addRecord = useDb((s) => s.addRecord);
  const [f, setF] = useState({ trader: "", varietyId: varieties[0]?.id ?? "", maunds: "1500", charge: "45" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((p) => ({ ...p, [k]: e.target.value }));
  const paddyKg = n(f.maunds) * KG_PER_MAUND;
  const charge = n(f.charge);
  const valid = f.trader.trim().length > 2 && paddyKg > 0 && charge > 0;
  const traders = useMemo(() => [...new Set(jobs.map((j) => j.trader))], [jobs]);

  const save = () => {
    const maxNo = jobs.reduce((a, j) => Math.max(a, Number(j.id.replace(/\D/g, "")) || 0), 0);
    const id = `CM-${String(maxNo + 1).padStart(3, "0")}`;
    addRecord("contractJobs", { id, date: DEMO_TODAY, trader: f.trader.trim(), varietyId: f.varietyId, paddyKg, chargePerMaund: charge, riceReturnedKg: 0, status: "received", billed: 0 });
    onSaved(id);
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={t("New contract milling job")}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t("Cancel")}</Button>
          <Button onClick={save} disabled={!valid}>
            <Plus size={16} /> {t("Create job")}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("Trader")} className="sm:col-span-2" hint={traders.length ? `${t("Regulars")}: ${traders.join(", ")}` : undefined}>
          <Input value={f.trader} onChange={set("trader")} list="cm-traders" placeholder="e.g. Hazi Mokbul Traders" autoFocus />
          <datalist id="cm-traders">
            {traders.map((x) => (
              <option key={x} value={x} />
            ))}
          </datalist>
        </Field>
        <Field label={t("Variety")}>
          <Select value={f.varietyId} onChange={set("varietyId")} options={varieties.map((v) => ({ value: v.id, label: v.name }))} />
        </Field>
        <Field label={t("Paddy (maund)")} hint={kg(paddyKg)}>
          <Input value={f.maunds} onChange={set("maunds")} inputMode="decimal" />
        </Field>
        <Field label={t("Charge per maund (৳)")}>
          <Input value={f.charge} onChange={set("charge")} inputMode="decimal" />
        </Field>
        <Field label={t("Expected rice")} hint={`@ ${EXPECTED_YIELD * 100}%`}>
          <Input value={kg(paddyKg * EXPECTED_YIELD)} readOnly className="bg-card-2" />
        </Field>
      </div>
      <div className="mt-4 flex items-center justify-between rounded-xl border border-brand/30 bg-brand-soft p-3">
        <span className="text-sm text-ink">{t("Milling charge on delivery")}</span>
        <span className="num text-lg font-semibold text-brand">{tk((paddyKg / KG_PER_MAUND) * charge)}</span>
      </div>
    </Modal>
  );
}
