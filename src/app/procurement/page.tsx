"use client";

import { HandCoins, Wheat } from "lucide-react";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Stat, Table, Tabs, Toast, PageBanner } from "@/components/ui";
import { DEMO_TODAY, KG_PER_MAUND } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { IMG, photoCredit } from "@/lib/images";
import { useDb } from "@/lib/store";
import type { PayMethod, Supplier } from "@/lib/types";
import { addDays, daysBetween, fmtDate, maund, num, tk, tkShort, tons } from "@/lib/util";

type TabId = "overview" | "suppliers" | "dadon" | "brokers";

export default function ProcurementPage() {
  const db = useDb();
  const t = useT();
  const [tab, setTab] = useState<TabId>("overview");
  const [advFor, setAdvFor] = useState<Supplier | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const d = useMemo(() => {
    const monthStart = DEMO_TODAY.slice(0, 8) + "01";
    const acc = db.receipts.filter((r) => r.status === "accepted" || r.status === "paid");
    const month = acc.filter((r) => r.date >= monthStart);
    const byVar = new Map<string, { kg: number; amt: number }>();
    for (const r of month) {
      const c = byVar.get(r.varietyId) ?? { kg: 0, amt: 0 };
      c.kg += r.acceptedKg;
      c.amt += r.amount;
      byVar.set(r.varietyId, c);
    }
    const varRows = [...byVar.entries()]
      .map(([vid, c]) => ({ name: db.varieties.find((v) => v.id === vid)?.name ?? vid, maund: Math.round(c.kg / KG_PER_MAUND), avgRate: Math.round(c.amt / (c.kg / KG_PER_MAUND)), amt: c.amt }))
      .sort((a, b) => b.maund - a.maund);
    const supStats = db.suppliers.map((s) => {
      const rs = acc.filter((r) => r.supplierId === s.id);
      const last = rs.at(-1)?.date;
      const kgv = rs.reduce((a, r) => a + r.acceptedKg, 0);
      const avgMoist = rs.length ? rs.reduce((a, r) => a + r.moisture, 0) / rs.length : 0;
      return { s, kg: kgv, amt: rs.reduce((a, r) => a + r.amount, 0), trucks: rs.length, last, avgMoist };
    });
    const brokers = db.brokers.map((b) => {
      const rs = acc.filter((r) => r.brokerId === b.id);
      const md = rs.reduce((a, r) => a + r.acceptedKg, 0) / KG_PER_MAUND;
      const mdMonth = rs.filter((r) => r.date >= monthStart).reduce((a, r) => a + r.acceptedKg, 0) / KG_PER_MAUND;
      return { b, trucks: rs.length, md, commission: md * b.ratePerMaund, monthCommission: mdMonth * b.ratePerMaund };
    });
    return {
      month,
      varRows,
      supStats,
      brokers,
      monthKg: month.reduce((a, r) => a + r.acceptedKg, 0),
      monthAmt: month.reduce((a, r) => a + r.amount, 0),
      payable: db.suppliers.reduce((a, s) => a + s.payable, 0),
      dadon: db.suppliers.reduce((a, s) => a + s.advance, 0),
      deductKg: month.reduce((a, r) => a + r.deductionKg, 0),
    };
  }, [db]);

  return (
    <div>
      <PageHeader title={t("Paddy Procurement")} subtitle="Suppliers, purchases, dadon advances and broker commission in one place." />
      <PageBanner
        src={IMG.harvest}
        alt="Bullock carts bringing paddy harvest from the field"
        credit={photoCredit(IMG.harvest)}
        eyebrow="Aman season 2026 · paddy intake"
        title={`Paddy arriving from ${new Set(d.month.map((r) => db.suppliers.find((x) => x.id === r.supplierId)?.district)).size} districts this month`}
      >
        {tons(d.monthKg, 0)} bought from {new Set(d.month.map((r) => r.supplierId)).size} farmers, beparis and farias. Every truck is weighed and moisture-tested at the gate before it is priced.
      </PageBanner>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Bought this month" value={tons(d.monthKg, 0)} sub={`${maund(d.monthKg)} · ${d.month.length} trucks`} icon={<Wheat size={16} />} />
        <Stat label="Purchase value" value={tkShort(d.monthAmt)} sub={`Avg ৳${num(d.monthAmt / (d.monthKg / KG_PER_MAUND))}/md`} />
        <Stat label="Owed to suppliers" value={tkShort(d.payable)} tone="warn" />
        <Stat label="Dadon outstanding" value={tkShort(d.dadon)} sub="Recovered automatically from deliveries" tone="gold" icon={<HandCoins size={16} />} />
      </div>
      <Tabs<TabId>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "overview", label: "Overview" },
          { id: "suppliers", label: `Suppliers (${db.suppliers.length})` },
          { id: "dadon", label: "Dadon advances" },
          { id: "brokers", label: "Broker commission" },
        ]}
      />
      {tab === "overview" && (
        <div className="grid gap-4 xl:grid-cols-2">
          <Card title="Purchases by variety this month (maund)">
            <div className="h-72">
              <ResponsiveContainer>
                <BarChart data={d.varRows} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid stroke="var(--grid)" horizontal={false} />
                  <XAxis type="number" tick={{ fill: "var(--axis)", fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="name" tick={{ fill: "var(--axis)", fontSize: 12 }} axisLine={false} tickLine={false} width={80} />
                  <Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 10, fontSize: 12.5, boxShadow: "var(--shadow-lg)", padding: "8px 12px" }} labelStyle={{ color: "var(--text)", fontWeight: 600, marginBottom: 4 }} itemStyle={{ color: "var(--text-2)" }} cursor={{ fill: "var(--card-3)", opacity: 0.6 }} />
                  <Bar maxBarSize={24} dataKey="maund" fill="var(--chart-1)" radius={[0, 4, 4, 0]} name="Maund" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <Card title="Average rate paid this month" pad={false}>
            <Table
              rows={d.varRows}
              rowKey={(r) => r.name}
              cols={[
                { key: "n", header: "Variety", cell: (r) => r.name },
                { key: "m", header: "Maund", align: "right", cell: (r) => num(r.maund) },
                { key: "r", header: "Avg ৳/md", align: "right", cell: (r) => num(r.avgRate) },
                { key: "a", header: "Value", align: "right", cell: (r) => tk(r.amt) },
              ]}
            />
            <div className="border-t border-line px-4 py-3 text-sm text-muted">
              Moisture deductions this month: <b className="text-ink">{num(d.deductKg)} kg</b> ({maund(d.deductKg)}) worth about <b className="text-ink">{tk((d.deductKg / KG_PER_MAUND) * (d.monthAmt / (d.monthKg / KG_PER_MAUND)))}</b>, applied by the standard table instead of argument at the gate.
            </div>
          </Card>
        </div>
      )}
      {tab === "suppliers" && (
        <Card pad={false}>
          <Table
            rows={d.supStats.sort((a, b) => b.kg - a.kg)}
            rowKey={(r) => r.s.id}
            cols={[
              { key: "id", header: "ID", cell: (r) => r.s.id },
              { key: "n", header: "Supplier", cell: (r) => <span className="font-medium">{r.s.name}</span> },
              { key: "t", header: "Type", cell: (r) => <Badge tone={r.s.type === "bepari" ? "brand" : r.s.type === "faria" ? "info" : "neutral"}>{r.s.type}</Badge> },
              { key: "d", header: "District", cell: (r) => r.s.district },
              { key: "tr", header: "Trucks (60d)", align: "right", cell: (r) => r.trucks },
              { key: "k", header: "Maund (60d)", align: "right", cell: (r) => num(r.kg / KG_PER_MAUND) },
              { key: "m", header: "Avg moisture", align: "right", cell: (r) => (r.avgMoist ? `${r.avgMoist.toFixed(1)}%` : "–") },
              { key: "p", header: "Payable", align: "right", cell: (r) => tk(r.s.payable) },
              { key: "a", header: "Dadon", align: "right", cell: (r) => (r.s.advance ? <span className="text-gold">{tk(r.s.advance)}</span> : "–") },
              { key: "l", header: "Last delivery", cell: (r) => (r.last ? fmtDate(r.last) : "–") },
            ]}
          />
        </Card>
      )}
      {tab === "dadon" && (
        <Card title="Dadon (advance) ledger" pad={false}>
          <Table
            rows={d.supStats.filter((r) => r.s.type !== "farmer").sort((a, b) => b.s.advance - a.s.advance)}
            rowKey={(r) => r.s.id}
            cols={[
              { key: "n", header: "Bepari / faria", cell: (r) => <span className="font-medium">{r.s.name}</span> },
              { key: "d", header: "District", cell: (r) => r.s.district },
              { key: "a", header: "Outstanding", align: "right", cell: (r) => <b className={r.s.advance ? "text-gold" : "text-muted"}>{tk(r.s.advance)}</b> },
              { key: "l", header: "Last delivery", cell: (r) => (r.last ? fmtDate(r.last) : "Never") },
              {
                key: "st",
                header: "Status",
                cell: (r) => {
                  if (!r.s.advance) return <Badge>Clear</Badge>;
                  const days = r.last ? daysBetween(r.last, DEMO_TODAY) : 99;
                  return days > 14 ? <Badge tone="danger">No delivery {days}d</Badge> : <Badge tone="ok">Recovering</Badge>;
                },
              },
              { key: "x", header: "", cell: (r) => <Button size="sm" variant="secondary" onClick={() => setAdvFor(r.s)}>Give dadon</Button> },
            ]}
          />
          <p className="border-t border-line px-4 py-3 text-xs text-muted">Each delivery automatically deducts up to 25% of the bill against outstanding dadon. Beparis with no delivery for 14+ days are flagged.</p>
        </Card>
      )}
      {tab === "brokers" && (
        <Card title="Broker (dalali) commission, last 60 days" pad={false}>
          <Table
            rows={d.brokers}
            rowKey={(r) => r.b.id}
            cols={[
              { key: "n", header: "Broker", cell: (r) => <span className="font-medium">{r.b.name}</span> },
              { key: "p", header: "Phone", cell: (r) => r.b.phone },
              { key: "r", header: "Rate", align: "right", cell: (r) => `৳${r.b.ratePerMaund}/md` },
              { key: "t", header: "Trucks", align: "right", cell: (r) => r.trucks },
              { key: "m", header: "Maund", align: "right", cell: (r) => num(r.md) },
              { key: "c", header: "Commission (60d)", align: "right", cell: (r) => tk(r.commission) },
              { key: "mc", header: "This month", align: "right", cell: (r) => tk(r.monthCommission) },
            ]}
          />
        </Card>
      )}
      {advFor && (
        <AdvanceModal
          s={advFor}
          onClose={() => setAdvFor(null)}
          onDone={(amt) => {
            setAdvFor(null);
            setToast(amt > 200000 ? "Dadon above ৳2 lakh needs owner approval (sent)." : "Dadon paid and SMS sent.");
          }}
        />
      )}
      <Toast msg={toast} onDone={() => setToast(null)} />
    </div>
  );
}

function AdvanceModal({ s, onClose, onDone }: { s: Supplier; onClose: () => void; onDone: (amt: number) => void }) {
  const db = useDb();
  const [amt, setAmt] = useState(100000);
  const [method, setMethod] = useState<PayMethod>("bank");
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
              if (amt > 200000) {
                db.addRecord("approvals", { id: `APR-${Date.now().toString().slice(-4)}`, date: DEMO_TODAY, kind: "payment", refId: s.id, title: `Dadon to ${s.name}`, detail: `${tk(amt)} by ${method}; outstanding now ${tk(s.advance)}`, amount: amt, requestedBy: "manager", status: "pending" });
              } else db.giveAdvance(s.id, amt, method);
              onDone(amt);
            }}
          >
            {amt > 200000 ? "Send for approval" : "Pay dadon"}
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-muted">Outstanding dadon: {tk(s.advance)}. Rule: dadon above ৳2,00,000 needs owner approval.</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Amount (৳)">
          <Input type="number" value={amt} onChange={(e) => setAmt(Number(e.target.value))} />
        </Field>
        <Field label="Method">
          <Select value={method} onChange={(e) => setMethod(e.target.value as PayMethod)} options={[{ value: "bank", label: "Bank" }, { value: "bkash", label: "bKash" }, { value: "cash", label: "Cash" }]} />
        </Field>
      </div>
      <p className="mt-2 text-xs text-muted">Expected recovery: about {Math.ceil(amt / ((s.type === "bepari" ? 12000 : 8000) / KG_PER_MAUND * 1400 * 0.25))} deliveries · first by {fmtDate(addDays(DEMO_TODAY, 7))}</p>
    </Modal>
  );
}
