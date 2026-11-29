"use client";

import { Factory, Scale, ShieldAlert, Warehouse } from "lucide-react";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Badge, Card, PageHeader, Stat, Table, Tabs } from "@/components/ui";
import { leakageItems, type LeakItem } from "@/lib/calc";
import { DEMO_TODAY, KG_PER_MAUND } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { useDb } from "@/lib/store";
import { addDays, fmtDate, kg, maund, pct, tk, tkShort } from "@/lib/util";

type TabId = "flags" | "reconcile";

export default function LeakagePage() {
  const db = useDb();
  const t = useT();
  const [tab, setTab] = useState<TabId>("flags");
  const items = useMemo(() => leakageItems(db), [db]);
  const monthStart = DEMO_TODAY.slice(0, 8) + "01";
  const month = items.filter((i) => i.date >= monthStart);
  const byKind = (k: LeakItem["kind"]) => items.filter((i) => i.kind === k).reduce((a, i) => a + i.amount, 0);
  const shiftData = ["A", "B"].map((s) => ({ shift: `Shift ${s}`, loss: Math.round(items.filter((i) => i.shift === s).reduce((a, i) => a + i.amount, 0) / 1000) }));

  // 30-day mass balance reconciliation
  const rec = useMemo(() => {
    const since = addDays(DEMO_TODAY, -30);
    const wbNet = db.receipts.filter((r) => r.date >= since && r.status !== "weighed").reduce((a, r) => a + r.netKg, 0);
    const deductions = db.receipts.filter((r) => r.date >= since && r.status !== "weighed").reduce((a, r) => a + r.deductionKg, 0);
    const accepted = wbNet - deductions;
    const intoGodown = db.moves.filter((m) => m.date >= since && m.item.startsWith("paddy:") && m.kg > 0 && m.ref.startsWith("WB")).reduce((a, m) => a + m.kg, 0);
    const issued = -db.moves.filter((m) => m.date >= since && m.item.startsWith("paddy:") && m.kg < 0 && m.ref.startsWith("BT")).reduce((a, m) => a + m.kg, 0);
    const batches = db.batches.filter((b) => b.date >= since);
    const milled = batches.reduce((a, b) => a + b.paddyKg, 0);
    const done = batches.filter((b) => b.out);
    const expected = done.reduce((a, b) => {
      const v = db.varieties.find((x) => x.id === b.varietyId)!;
      return a + b.paddyKg * (v.yieldRice - (b.process === "atap" ? 0.01 : 0));
    }, 0);
    const actual = done.reduce((a, b) => a + (b.out?.rice ?? 0), 0);
    const intoRice = db.moves.filter((m) => m.date >= since && m.item.startsWith("rice:") && m.kg > 0 && m.ref.startsWith("BT")).reduce((a, m) => a + m.kg, 0);
    const dispatched = -db.moves.filter((m) => m.date >= since && m.item.startsWith("rice:") && m.kg < 0 && m.ref.startsWith("SO")).reduce((a, m) => a + m.kg, 0);
    const sold = db.orders.filter((o) => o.date >= since && o.challanNo).flatMap((o) => o.lines).filter((l) => l.item.startsWith("rice:")).reduce((a, l) => a + l.kg, 0);
    return { wbNet, deductions, accepted, intoGodown, issued, milled, expected, actual, intoRice, dispatched, sold };
  }, [db]);

  const icon = (k: LeakItem["kind"]) => (k === "yield" ? <Factory size={15} /> : k === "tare" ? <Scale size={15} /> : <Warehouse size={15} />);

  return (
    <div>
      <PageHeader title={t("Leakage Control")} subtitle="The system matches weighbridge, godown, mill floor and dispatch automatically and flags anything that does not add up, with the taka value, shift and batch." />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Flagged this month" value={tkShort(month.reduce((a, i) => a + i.amount, 0))} sub={`${month.length} cases`} tone="danger" icon={<ShieldAlert size={16} />} />
        <Stat label="Low-yield batches (60d)" value={tkShort(byKind("yield"))} sub="Rice short vs standard yield" icon={<Factory size={16} />} />
        <Stat label="Weighbridge tare mismatch" value={tkShort(byKind("tare"))} sub="Truck tare below registered" icon={<Scale size={16} />} />
        <Stat label="Godown count shortage" value={tkShort(byKind("count"))} sub="Physical vs system count" icon={<Warehouse size={16} />} />
      </div>
      <Tabs<TabId> value={tab} onChange={setTab} tabs={[{ id: "flags", label: `Flagged cases (${items.length})` }, { id: "reconcile", label: "30-day reconciliation" }]} />
      {tab === "flags" && (
        <div className="grid gap-4 xl:grid-cols-3">
          <div className="space-y-3 xl:col-span-2">
            {items.map((i) => (
              <div key={i.ref + i.kind} className="flex gap-3 rounded-xl border border-line bg-card p-4">
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-danger-soft text-danger">{icon(i.kind)}</div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink">{i.title}</span>
                    <Badge tone={i.kind === "yield" ? "warn" : i.kind === "tare" ? "danger" : "info"}>{i.kind === "yield" ? "Yield" : i.kind === "tare" ? "Weighbridge" : "Godown count"}</Badge>
                    {i.shift && <Badge>Shift {i.shift}</Badge>}
                  </div>
                  <div className="mt-0.5 text-sm text-muted">{i.detail}</div>
                  <div className="mt-1 text-xs text-muted">{fmtDate(i.date)} · {i.ref}</div>
                </div>
                <div className="num shrink-0 text-right">
                  <div className="text-lg font-bold text-danger">{tk(i.amount)}</div>
                  <div className="text-xs text-muted">est. loss</div>
                </div>
              </div>
            ))}
          </div>
          <Card title="Loss by shift (৳ thousand)">
            <div className="h-56">
              <ResponsiveContainer>
                <BarChart data={shiftData}>
                  <CartesianGrid stroke="var(--grid)" vertical={false} />
                  <XAxis dataKey="shift" tick={{ fill: "var(--axis)", fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: "var(--axis)", fontSize: 11 }} axisLine={false} tickLine={false} width={40} />
                  <Tooltip formatter={(v) => `৳${v}k`} contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 10, fontSize: 12.5, boxShadow: "var(--shadow-lg)", padding: "8px 12px" }} labelStyle={{ color: "var(--text)", fontWeight: 600, marginBottom: 4 }} itemStyle={{ color: "var(--text-2)" }} cursor={{ fill: "var(--card-3)", opacity: 0.6 }} />
                  <Bar maxBarSize={24} dataKey="loss" name="Estimated loss" fill="var(--series-1)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <p className="text-xs text-muted">When one shift keeps showing up, it points to a person or a process. Before, this stayed invisible until the year-end stock count.</p>
          </Card>
        </div>
      )}
      {tab === "reconcile" && (
        <Card title="Mass balance: gate → godown → mill → dispatch (last 30 days)" pad={false}>
          <Table
            rows={[
              { step: "1. Weighbridge net paddy", a: rec.wbNet, b: null, note: "All trucks weighed in" },
              { step: "2. Less moisture/dust deduction", a: rec.deductions, b: null, note: "Standard table" },
              { step: "3. Accepted paddy vs posted to godown", a: rec.accepted, b: rec.intoGodown, note: "Should match exactly" },
              { step: "4. Paddy issued vs batch input", a: rec.issued, b: rec.milled, note: "Includes today's planned batches" },
              { step: "5. Expected rice (std yield) vs actual rice", a: rec.expected, b: rec.actual, note: "Gap = yield leakage" },
              { step: "6. Rice produced vs posted to rice godown", a: rec.actual, b: rec.intoRice, note: "Should match exactly" },
              { step: "7. Rice on challans vs stock dispatched", a: rec.sold, b: rec.dispatched, note: "Should match exactly" },
            ]}
            rowKey={(r) => r.step}
            cols={[
              { key: "s", header: "Check", cell: (r) => <span className="font-medium">{r.step}</span> },
              { key: "a", header: "Source", align: "right", cell: (r) => kg(r.a) },
              { key: "b", header: "Compared to", align: "right", cell: (r) => (r.b == null ? "–" : kg(r.b)) },
              {
                key: "g",
                header: "Gap",
                align: "right",
                cell: (r) => {
                  if (r.b == null) return "–";
                  const gap = r.a - r.b;
                  const rel = Math.abs(gap) / Math.max(1, r.a);
                  return <span className={rel > 0.005 ? "font-semibold text-danger" : "text-ok"}>{kg(gap)} ({pct(rel * 100, 2)})</span>;
                },
              },
              { key: "m", header: "Maund", align: "right", cell: (r) => (r.b == null ? maund(r.a) : maund(r.a - r.b, 1)) },
              { key: "n", header: "", cell: (r) => <span className="text-xs text-muted">{r.note}</span> },
            ]}
          />
          <div className="border-t border-line px-4 py-3 text-sm text-muted">
            Yield gap this period: <b className="text-danger">{kg(rec.expected - rec.actual)}</b> of rice ≈ <b className="text-danger">{tk((rec.expected - rec.actual) * 52)}</b> at market rates ({((rec.expected - rec.actual) / KG_PER_MAUND).toFixed(0)} maund).
          </div>
        </Card>
      )}
    </div>
  );
}
