"use client";

// Leakage views shared by AI Intelligence → Risk & fraud: 30-day mass balance from gate to dispatch.
import { useMemo } from "react";
import { Card, Table } from "@/components/ui";
import { DEMO_TODAY, KG_PER_MAUND } from "@/lib/config";
import { useDb } from "@/lib/store";
import { addDays, kg, maund, pct, tk } from "@/lib/util";

export function MassBalance() {
  const db = useDb();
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
  return (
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
  );
}
