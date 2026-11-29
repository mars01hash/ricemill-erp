"use client";

import { AlertTriangle, Plus, Recycle } from "lucide-react";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTooltip, Legend as ChartLegend, SERIES, axisProps, gridProps } from "@/components/charts";
import { Badge, Button, Card, Field, Input, KV, Modal, PageHeader, Progress, Select, Stat, Table, Tabs, Toast } from "@/components/ui";
import { BP_ITEMS, bpSales, branAge, generation, gradeBran, gradeBroken, gradeHusk, jointCost } from "@/lib/byproduct";
import { DEMO_TODAY } from "@/lib/config";
import { BYPRODUCT_RATES, itemLabel } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { useDb, useUi } from "@/lib/store";
import type { BpTest, WasteLog } from "@/lib/types";
import { addDays, fmtDate, fmtDay, kg, num, pct, tk, tkShort, tons } from "@/lib/util";

type TabId = "overview" | "generation" | "quality" | "warehouse" | "pricing" | "sales" | "costing" | "waste";
const ITEMS = BP_ITEMS.map((b) => b.item);

export default function ByproductsPage() {
  const t = useT();
  const db = useDb();
  const [tab, setTab] = useState<TabId>("overview");
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);
  const stock = (item: string) => Object.entries(db.stock).filter(([k]) => k.endsWith(`|${item}`)).reduce((a, [, v]) => a + v, 0);
  const rate = (item: string) => db.bpPrices.find((p) => p.item === item && p.grade === "A")?.rate ?? BYPRODUCT_RATES[item as keyof typeof BYPRODUCT_RATES];
  const month = DEMO_TODAY.slice(0, 8) + "01";
  const sales = bpSales(db, month, DEMO_TODAY);
  const ba = branAge(db);
  return (
    <div>
      <PageHeader title={t("By-products")} actions={<Link href="/sales/" className="text-[13px] font-semibold text-brand hover:underline">Sales orders →</Link>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="By-product stock value" value={tkShort(ITEMS.reduce((a, i) => a + Math.max(0, stock(i)) * rate(i), 0))} sub={`${tons(ITEMS.reduce((a, i) => a + Math.max(0, stock(i)), 0), 0)} across ${ITEMS.length} products`} icon={<Recycle size={16} />} />
        <Stat label="Sales this month" value={tkShort([...sales.values()].reduce((a, s) => a + s.value, 0))} sub={`${tons([...sales.values()].reduce((a, s) => a + s.kg, 0), 0)} sold`} />
        <Stat label="Bran in stock" value={tons(ba.stockKg)} sub={ba.oldestDays > 3 ? `Oldest ${ba.oldestDays} days: sell before FFA rises` : `Oldest ${ba.oldestDays} day(s): fresh`} />
        <Stat label="Waste disposed (30 d)" value={tons(db.wasteLogs.filter((w) => w.date >= addDays(DEMO_TODAY, -30)).reduce((a, w) => a + w.kg, 0), 0)} sub={`Cost ${tk(db.wasteLogs.filter((w) => w.date >= addDays(DEMO_TODAY, -30)).reduce((a, w) => a + w.cost, 0))}`} />
      </div>
      <Tabs<TabId>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "overview", label: "Inventory" },
          { id: "generation", label: "Generation by batch" },
          { id: "quality", label: "Quality & grading" },
          { id: "warehouse", label: "Warehouse & transfers" },
          { id: "pricing", label: "Pricing" },
          { id: "sales", label: "Sales & customers" },
          { id: "costing", label: "Cost & profitability" },
          { id: "waste", label: "Waste disposal" },
        ]}
      />
      {tab === "overview" && <Overview stock={stock} rate={rate} />}
      {tab === "generation" && <Generation />}
      {tab === "quality" && <Quality onToast={setToast} />}
      {tab === "warehouse" && <Warehouse stock={stock} onToast={setToast} />}
      {tab === "pricing" && <Pricing onToast={setToast} />}
      {tab === "sales" && <Sales rate={rate} onToast={setToast} />}
      {tab === "costing" && <Costing />}
      {tab === "waste" && <Waste onToast={setToast} />}
      <Toast msg={toast} onDone={clearToast} />
    </div>
  );
}

function Overview({ stock, rate }: { stock: (i: string) => number; rate: (i: string) => number }) {
  const db = useDb();
  const since = addDays(DEMO_TODAY, -13);
  const days = Array.from({ length: 14 }, (_, i) => addDays(since, i)).map((d) => {
    const row: Record<string, number | string> = { d: fmtDay(d) };
    for (const b of db.batches.filter((x) => x.date === d && x.out)) {
      const g = generation(b)!;
      for (const k of ["bran", "broken", "dust", "husk"] as const) row[k] = ((row[k] as number) ?? 0) + Math.round(g[k] / 1000 * 10) / 10;
    }
    return row;
  });
  const genDay = (item: string) => {
    const bs = db.batches.filter((b) => b.out && b.date >= addDays(DEMO_TODAY, -14));
    return bs.reduce((a, b) => a + ((generation(b) as unknown as Record<string, number>)[item] ?? 0), 0) / 14;
  };
  const latestTest = (item: string) => db.bpTests.filter((x) => x.item === item).sort((a, b) => b.date.localeCompare(a.date))[0];
  return (
    <div className="space-y-4">
      <Card pad={false} title="By-product inventory">
        <Table
          rows={BP_ITEMS}
          rowKey={(b) => b.item}
          cols={[
            { key: "i", header: "Product", cell: (b) => <div>{b.label}<div className="text-[11px] font-normal text-muted">{b.use}</div></div> },
            { key: "s", header: "In stock", align: "right", cell: (b) => tons(Math.max(0, stock(b.item))) },
            { key: "g", header: "Made per day", align: "right", cell: (b) => (genDay(b.item) ? `${num(genDay(b.item) / 1000, 1)} t` : "-") },
            { key: "c", header: "Days of output", align: "right", cell: (b) => { const g = genDay(b.item); const d = g ? stock(b.item) / g : 0; return g ? <span className={b.keepsDays && d > b.keepsDays ? "font-semibold text-danger" : ""}>{num(d, 1)}</span> : "-"; } },
            { key: "gr", header: "Latest grade", cell: (b) => { const tt = latestTest(b.item); return tt ? <Badge tone={tt.grade === "A" ? "ok" : tt.grade === "B" ? "warn" : "danger"}>{tt.grade} · {fmtDate(tt.date)}</Badge> : "-"; } },
            { key: "r", header: "Price ৳/kg", align: "right", cell: (b) => num(rate(b.item), 1) },
            { key: "v", header: "Value", align: "right", cell: (b) => tk(Math.max(0, stock(b.item)) * rate(b.item)) },
            { key: "k", header: "Keeps", cell: (b) => (b.keepsDays ? `${b.keepsDays} days` : "Stable") },
          ]}
        />
      </Card>
      <Card title="Daily generation (tonnes)">
        <div className="h-60">
          <ResponsiveContainer>
            <BarChart data={days} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="d" {...axisProps} />
              <YAxis {...axisProps} width={40} />
              <Tooltip content={<ChartTooltip format={(v) => `${v} t`} />} cursor={{ fill: "var(--card-3)", opacity: 0.5 }} />
              {(["husk", "bran", "broken", "dust"] as const).map((k, i) => <Bar key={k} dataKey={k} stackId="a" name={itemLabel(k, db.varieties)} fill={SERIES[i]} maxBarSize={24} />)}
            </BarChart>
          </ResponsiveContainer>
        </div>
        <ChartLegend items={(["husk", "bran", "broken", "dust"] as const).map((k, i) => ({ label: itemLabel(k, db.varieties), color: SERIES[i] }))} />
      </Card>
    </div>
  );
}

function Generation() {
  const db = useDb();
  const rows = db.batches.filter((b) => b.out && b.date >= addDays(DEMO_TODAY, -21)).slice().reverse();
  const p = (x: number, b: { paddyKg: number }) => <span>{num(x)} <span className="text-[11px] text-muted">{pct((x / b.paddyKg) * 100, 1)}</span></span>;
  return (
    <Card pad={false} title="Batch-wise by-product records" subtitle="Husk burnt in the boiler is taken off before stock; dust is recovered from the polishing cyclone; ash is left from burnt husk">
      <Table
        rows={rows}
        rowKey={(b) => b.id}
        pageSize={25}
        cols={[
          { key: "b", header: "Batch", cell: (b) => <div>{b.id}<div className="text-[11px] font-normal text-muted">{fmtDate(b.date)} · {db.varieties.find((v) => v.id === b.varietyId)?.name} {b.process === "parboiled" ? "siddho" : "atap"}</div></div> },
          { key: "p", header: "Paddy", align: "right", cell: (b) => kg(b.paddyKg) },
          { key: "br", header: "Broken", align: "right", cell: (b) => p(generation(b)!.broken, b) },
          { key: "bn", header: "Bran", align: "right", cell: (b) => p(generation(b)!.bran, b) },
          { key: "hg", header: "Husk made", align: "right", cell: (b) => p(generation(b)!.huskGross, b) },
          { key: "hf", header: "Burnt as fuel", align: "right", cell: (b) => num(generation(b)!.huskFuel) },
          { key: "hn", header: "Husk to stock", align: "right", cell: (b) => num(generation(b)!.husk) },
          { key: "d", header: "Dust", align: "right", cell: (b) => num(generation(b)!.dust) },
          { key: "a", header: "Ash", align: "right", cell: (b) => num(generation(b)!.ash) },
          { key: "q", header: "Bran grade", cell: (b) => { const x = db.bpTests.find((y) => y.batchId === b.id && y.item === "bran"); return x ? `${x.grade} · FFA ${x.ffaPct}%` : "-"; } },
        ]}
      />
    </Card>
  );
}

function Quality({ onToast }: { onToast: (m: string) => void }) {
  const db = useDb();
  const [d, setD] = useState<Omit<BpTest, "id" | "grade"> | null>(null);
  const grade = d ? (d.item === "bran" ? gradeBran(d.oilPct ?? 0, d.ffaPct ?? 0) : d.item === "broken" ? gradeBroken(d.sizeGrade ?? "medium", d.moisture) : d.item === "husk" ? gradeHusk(d.moisture, d.ashPct ?? 0) : d.moisture <= 13 ? "A" : "B") : "A";
  return (
    <>
      <div className="mb-4 grid gap-3 md:grid-cols-3">
        <Card title="Bran"><KV items={[["Grade A", "Oil ≥ 16%, FFA ≤ 8%"], ["Grade B", "Oil ≥ 14%, FFA ≤ 15%"], ["Grade C", "Otherwise (feed only)"]]} /></Card>
        <Card title="Broken rice"><KV items={[["Grade A", "Big pieces (½–¾ grain)"], ["Grade B", "Medium pieces"], ["Grade C", "Small pieces or moisture > 14%"]]} /></Card>
        <Card title="Husk"><KV items={[["Grade A", "Moisture ≤ 10%, ash ≤ 20%"], ["Grade B", "Moisture ≤ 13%"], ["Grade C", "Wet husk"]]} /></Card>
      </div>
      <Card pad={false} title="Moisture & quality tests" actions={<Button size="sm" onClick={() => setD({ date: DEMO_TODAY, item: "bran", moisture: 10.5, oilPct: 16.5, ffaPct: 6, by: "Nasrin Akter" })}><Plus size={14} /> New test</Button>}>
        <Table
          rows={[...db.bpTests].reverse()}
          rowKey={(x) => x.id}
          pageSize={25}
          cols={[
            { key: "d", header: "Date", cell: (x) => fmtDate(x.date) },
            { key: "i", header: "Product", cell: (x) => itemLabel(x.item, db.varieties) },
            { key: "b", header: "Batch", cell: (x) => x.batchId ?? "Bin sample" },
            { key: "m", header: "Moisture", align: "right", cell: (x) => `${x.moisture}%` },
            { key: "o", header: "Oil", align: "right", cell: (x) => (x.oilPct != null ? `${x.oilPct}%` : "-") },
            { key: "f", header: "FFA", align: "right", cell: (x) => (x.ffaPct != null ? <span className={x.ffaPct > 8 ? "text-warn" : ""}>{x.ffaPct}%</span> : "-") },
            { key: "a", header: "Ash", align: "right", cell: (x) => (x.ashPct != null ? `${x.ashPct}%` : "-") },
            { key: "s", header: "Size", cell: (x) => x.sizeGrade ?? "-" },
            { key: "g", header: "Grade", cell: (x) => <Badge tone={x.grade === "A" ? "ok" : x.grade === "B" ? "warn" : "danger"}>{x.grade}</Badge> },
            { key: "by", header: "By", cell: (x) => <span className="text-xs">{x.by}</span> },
          ]}
        />
      </Card>
      {d && (
        <Modal open onClose={() => setD(null)} title="By-product test" footer={<><Button variant="secondary" onClick={() => setD(null)}>Cancel</Button><Button onClick={() => { db.addRecord("bpTests", { ...d, id: `BPT-${db.bpTests.length + 1}`, grade }); onToast(`Test saved: grade ${grade}.`); setD(null); }}>Save</Button></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Product"><Select value={d.item} onChange={(e) => setD({ ...d, item: e.target.value })} options={BP_ITEMS.map((b) => ({ value: b.item, label: b.label }))} /></Field>
            <Field label="Batch (optional)"><Select value={d.batchId ?? ""} onChange={(e) => setD({ ...d, batchId: e.target.value || undefined })} options={[{ value: "", label: "Bin sample" }, ...db.batches.filter((b) => b.out).slice(-10).reverse().map((b) => ({ value: b.id, label: b.id }))]} /></Field>
            <Field label="Moisture %"><Input type="number" step="0.1" value={d.moisture} onChange={(e) => setD({ ...d, moisture: Number(e.target.value) })} /></Field>
            {d.item === "bran" && <><Field label="Oil content %"><Input type="number" step="0.1" value={d.oilPct ?? 0} onChange={(e) => setD({ ...d, oilPct: Number(e.target.value) })} /></Field><Field label="Free fatty acid %"><Input type="number" step="0.1" value={d.ffaPct ?? 0} onChange={(e) => setD({ ...d, ffaPct: Number(e.target.value) })} /></Field></>}
            {d.item === "broken" && <Field label="Piece size"><Select value={d.sizeGrade ?? "medium"} onChange={(e) => setD({ ...d, sizeGrade: e.target.value as BpTest["sizeGrade"] })} options={["big", "medium", "small"].map((x) => ({ value: x, label: x }))} /></Field>}
            {d.item === "husk" && <Field label="Ash content %"><Input type="number" step="0.1" value={d.ashPct ?? 0} onChange={(e) => setD({ ...d, ashPct: Number(e.target.value) })} /></Field>}
            <Field label="Tested by"><Input value={d.by} onChange={(e) => setD({ ...d, by: e.target.value })} /></Field>
            <div className="flex items-end text-sm">Grade: <Badge tone={grade === "A" ? "ok" : grade === "B" ? "warn" : "danger"} className="ml-2">{grade}</Badge></div>
          </div>
        </Modal>
      )}
    </>
  );
}

function Warehouse({ stock, onToast }: { stock: (i: string) => number; onToast: (m: string) => void }) {
  const db = useDb();
  const [trf, setTrf] = useState<{ item: string; to: string; kg: number } | null>(null);
  const bins = db.locations.filter((l) => l.godownId === "G5");
  const binItem: Record<string, string[]> = { BR: ["broken"], BN: ["bran", "dust"], HK: ["husk", "ash"], DMG: ["damaged"] };
  const moves = db.moves.filter((m) => ITEMS.includes(m.item as (typeof ITEMS)[number])).slice(-60).reverse();
  return (
    <div className="space-y-4">
      <Card title="By-product yard (G5)" actions={<Button size="sm" variant="secondary" onClick={() => setTrf({ item: "broken", to: "G4", kg: 2000 })}>Stock transfer</Button>}>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {bins.map((b) => {
            const items = binItem[b.code] ?? [];
            const k = items.reduce((a, i) => a + Math.max(0, db.stock[`G5|${i}`] ?? 0), 0);
            const p = (k / b.capacityKg) * 100;
            return (
              <div key={b.id} className="rounded-xl border border-line p-3">
                <div className="flex justify-between text-sm font-semibold text-ink">{b.code}<span className="text-xs font-normal text-muted">{b.kind}</span></div>
                <div className="text-xs text-muted">{b.note}</div>
                <div className="num mt-2 text-sm">{tons(k)} / {tons(b.capacityKg, 0)}</div>
                <Progress value={p} tone={p > 90 ? "danger" : p > 75 ? "gold" : "brand"} />
                <div className="mt-1 text-[11px] text-muted">{items.map((i) => `${itemLabel(i, db.varieties)}: ${tons(Math.max(0, db.stock[`G5|${i}`] ?? 0))}`).join(" · ")}</div>
              </div>
            );
          })}
        </div>
        <div className="mt-3 text-xs text-muted">Stock outside G5: {ITEMS.map((i) => { const o = stock(i) - (db.stock[`G5|${i}`] ?? 0); return o > 1 ? `${itemLabel(i, db.varieties)} ${tons(o)}` : null; }).filter(Boolean).join(" · ") || "none"}</div>
      </Card>
      <Card pad={false} title="By-product movements">
        <Table rows={moves} rowKey={(m) => m.id} pageSize={25} cols={[{ key: "d", header: "Date", cell: (m) => fmtDate(m.date) }, { key: "g", header: "Godown", cell: (m) => m.godownId }, { key: "i", header: "Item", cell: (m) => itemLabel(m.item, db.varieties) }, { key: "k", header: "Qty", align: "right", cell: (m) => <span className={m.kg >= 0 ? "text-ok" : "text-danger"}>{m.kg >= 0 ? "+" : ""}{num(m.kg)} kg</span> }, { key: "r", header: "Ref", cell: (m) => m.ref }, { key: "n", header: "Note", cell: (m) => <span className="text-xs text-muted">{m.note}</span> }]} />
      </Card>
      {trf && (
        <Modal open onClose={() => setTrf(null)} title="By-product transfer" footer={<><Button variant="secondary" onClick={() => setTrf(null)}>Cancel</Button><Button disabled={trf.kg <= 0 || trf.kg > (db.stock[`G5|${trf.item}`] ?? 0)} onClick={() => { db.transferStock("G5", trf.to, trf.item, trf.kg); onToast(`${tons(trf.kg)} ${trf.item} moved to ${trf.to}.`); setTrf(null); }}>Transfer</Button></>}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Item"><Select value={trf.item} onChange={(e) => setTrf({ ...trf, item: e.target.value })} options={BP_ITEMS.map((b) => ({ value: b.item, label: b.label }))} /></Field>
            <Field label="To"><Select value={trf.to} onChange={(e) => setTrf({ ...trf, to: e.target.value })} options={db.godowns.filter((g) => g.id !== "G5" && g.kind !== "bags").map((g) => ({ value: g.id, label: g.name }))} /></Field>
            <Field label="Quantity kg" hint={`G5 has ${num(db.stock[`G5|${trf.item}`] ?? 0)} kg`}><Input type="number" value={trf.kg} onChange={(e) => setTrf({ ...trf, kg: Number(e.target.value) })} /></Field>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Pricing({ onToast }: { onToast: (m: string) => void }) {
  const db = useDb();
  const role = useUi((s) => s.role);
  const can = role === "owner" || role === "manager" || role === "sales";
  return (
    <Card pad={false} title="By-product price list (৳ per kg, ex-mill)" subtitle="Grade-wise; the sales order picks the price from the grade on the line">
      <Table
        rows={BP_ITEMS}
        rowKey={(b) => b.item}
        cols={[
          { key: "i", header: "Product", cell: (b) => b.label },
          ...(["A", "B", "C"] as const).map((g) => ({
            key: g,
            header: `Grade ${g}`,
            align: "right" as const,
            cell: (b: (typeof BP_ITEMS)[number]) => {
              const p = db.bpPrices.find((x) => x.item === b.item && x.grade === g);
              return can ? <Input type="number" step="0.5" defaultValue={p?.rate ?? ""} placeholder="-" className="!h-8 !w-24 !py-0 text-right" onBlur={(e) => { const v = Number(e.target.value); if (v && v !== p?.rate) { db.setBpPrice(b.item, g, v); onToast(`${b.label} grade ${g}: ৳${v}/kg`); } }} /> : p ? num(p.rate, 1) : "-";
            },
          })),
          { key: "v", header: "Book value rate", align: "right", cell: (b) => `৳${BYPRODUCT_RATES[b.item]}` },
        ]}
      />
    </Card>
  );
}

function Sales({ rate, onToast }: { rate: (i: string) => number; onToast: (m: string) => void }) {
  const db = useDb();
  const [d, setD] = useState<{ customerId: string; item: string; grade: "A" | "B" | "C"; kg: number } | null>(null);
  const buyers = db.customers.filter((c) => c.type === "byproduct");
  const since = addDays(DEMO_TODAY, -30);
  const orders = db.orders.filter((o) => o.date >= since && o.lines.some((l) => !l.item.startsWith("rice:"))).reverse();
  const by = (cid: string) => db.orders.filter((o) => o.customerId === cid && o.date >= since && o.status !== "cancelled").flatMap((o) => o.lines).filter((l) => !l.item.startsWith("rice:"));
  const price = d ? db.bpPrices.find((p) => p.item === d.item && p.grade === d.grade)?.rate ?? rate(d.item) : 0;
  return (
    <div className="space-y-4">
      <Card pad={false} title="By-product customers" actions={<Button size="sm" onClick={() => setD({ customerId: buyers[0]?.id ?? "", item: "bran", grade: "A", kg: 5000 })}><Plus size={14} /> New by-product sale</Button>}>
        <Table
          rows={buyers}
          rowKey={(c) => c.id}
          cols={[
            { key: "n", header: "Customer", cell: (c) => <div>{c.name}<div className="text-[11px] font-normal text-muted">{c.district} · {c.phone}</div></div> },
            { key: "i", header: "Buys", cell: (c) => [...new Set(by(c.id).map((l) => itemLabel(l.item, db.varieties)))].join(", ") || "-" },
            { key: "k", header: "Qty (30 d)", align: "right", cell: (c) => tons(by(c.id).reduce((a, l) => a + l.kg, 0)) },
            { key: "v", header: "Value (30 d)", align: "right", cell: (c) => tk(by(c.id).reduce((a, l) => a + l.kg * l.rate, 0)) },
            { key: "r", header: "Outstanding", align: "right", cell: (c) => tk(c.receivable) },
            { key: "l", header: "Credit limit", align: "right", cell: (c) => tkShort(c.creditLimit) },
          ]}
        />
      </Card>
      <Card pad={false} title="By-product sales (30 days)">
        <Table rows={orders} rowKey={(o) => o.id} pageSize={25} cols={[{ key: "d", header: "Date", cell: (o) => fmtDate(o.date) }, { key: "o", header: "Order", cell: (o) => o.id }, { key: "c", header: "Customer", cell: (o) => db.customers.find((c) => c.id === o.customerId)?.name }, { key: "i", header: "Items", cell: (o) => o.lines.map((l) => `${itemLabel(l.item, db.varieties)} ${tons(l.kg)} @ ৳${l.rate}`).join("; ") }, { key: "t", header: "Total", align: "right", cell: (o) => tk(o.total) }, { key: "s", header: "Status", cell: (o) => o.status.replace("_", " ") }]} />
      </Card>
      {d && (
        <Modal open onClose={() => setD(null)} title="By-product sale" footer={<><Button variant="secondary" onClick={() => setD(null)}>Cancel</Button><Button onClick={() => { const r = db.createOrder({ customerId: d.customerId, lines: [{ item: d.item, kg: d.kg, rate: price, listRate: price, bagSize: 50, grade: d.grade }], saleType: "credit" }); onToast(r.needsApproval ? `${r.id} waiting for approval: ${r.reasons.join("; ")}` : `${r.id} confirmed: ${tons(d.kg)} ${d.item} @ ৳${price}/kg.`); setD(null); }}>Create order</Button></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Customer" className="sm:col-span-2"><Select value={d.customerId} onChange={(e) => setD({ ...d, customerId: e.target.value })} options={db.customers.filter((c) => c.type === "byproduct" || c.type === "aratdar").map((c) => ({ value: c.id, label: c.name }))} /></Field>
            <Field label="Product"><Select value={d.item} onChange={(e) => setD({ ...d, item: e.target.value })} options={BP_ITEMS.map((b) => ({ value: b.item, label: b.label }))} /></Field>
            <Field label="Grade"><Select value={d.grade} onChange={(e) => setD({ ...d, grade: e.target.value as "A" | "B" | "C" })} options={["A", "B", "C"].map((g) => ({ value: g, label: `Grade ${g}` }))} /></Field>
            <Field label="Quantity kg" hint={`In stock ${num(db.stock[`G5|${d.item}`] ?? 0)} kg`}><Input type="number" value={d.kg} onChange={(e) => setD({ ...d, kg: Number(e.target.value) })} /></Field>
            <Field label="Price ৳/kg"><Input value={price} disabled /></Field>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Costing() {
  const db = useDb();
  const [days, setDays] = useState(30);
  const from = addDays(DEMO_TODAY, -days + 1);
  const jc = useMemo(() => jointCost(db, from, DEMO_TODAY), [db, from]);
  const sold = bpSales(db, from, DEMO_TODAY);
  const prof = jc.rows.filter((r) => r.item !== "rice").map((r) => {
    const s = sold.get(r.item);
    const handling = (s?.kg ?? 0) * 0.3;
    const cost = (s?.kg ?? 0) * r.perKgSv;
    return { ...r, soldKg: s?.kg ?? 0, revenue: s?.value ?? 0, cost, handling, margin: (s?.value ?? 0) - cost - handling };
  });
  return (
    <div className="space-y-4">
      <Card
        pad={false}
        title="Joint production cost allocation"
        subtitle={`${jc.batches} batches · ${tons(jc.paddyKg, 0)} paddy · joint cost ${tk(jc.jointCost)} (paddy, power, diesel, labour)`}
        actions={<Select value={String(days)} onChange={(e) => setDays(Number(e.target.value))} className="!h-8 !w-auto !py-0 text-xs" options={[14, 30, 60].map((d) => ({ value: String(d), label: `Last ${d} days` }))} />}
      >
        <Table
          rows={jc.rows}
          rowKey={(r) => r.item}
          cols={[
            { key: "i", header: "Product", cell: (r) => r.label },
            { key: "k", header: "Produced", align: "right", cell: (r) => tons(r.kg) },
            { key: "sv", header: "Sales value", align: "right", cell: (r) => tk(r.salesValue) },
            { key: "sh", header: "Share", align: "right", cell: (r) => pct(r.shareSv) },
            { key: "c1", header: "Cost (sales-value method)", align: "right", cell: (r) => tk(r.costSv) },
            { key: "pk", header: "৳/kg", align: "right", cell: (r) => num(r.perKgSv, 2) },
            { key: "c2", header: "Cost (by-product credit method)", align: "right", cell: (r) => tk(r.costNrv) },
          ]}
        />
        <div className="border-t border-line px-5 py-2 text-xs text-muted">Sales-value method spreads the joint cost by what each product sells for. The by-product credit method values by-products at their sales value and loads the rest on rice; the mill uses it for rice costing.</div>
      </Card>
      <Card pad={false} title="By-product profitability">
        <Table
          rows={prof}
          rowKey={(r) => r.item}
          cols={[
            { key: "i", header: "Product", cell: (r) => r.label },
            { key: "s", header: "Sold", align: "right", cell: (r) => tons(r.soldKg) },
            { key: "r", header: "Revenue", align: "right", cell: (r) => tk(r.revenue) },
            { key: "c", header: "Allocated cost", align: "right", cell: (r) => tk(r.cost) },
            { key: "h", header: "Handling & loading", align: "right", cell: (r) => tk(r.handling) },
            { key: "m", header: "Margin", align: "right", cell: (r) => <b className={r.margin >= 0 ? "text-ok" : "text-danger"}>{tk(r.margin)}</b> },
            { key: "mp", header: "Margin %", align: "right", cell: (r) => (r.revenue ? pct((r.margin / r.revenue) * 100) : "-") },
          ]}
        />
      </Card>
    </div>
  );
}

function Waste({ onToast }: { onToast: (m: string) => void }) {
  const db = useDb();
  const [d, setD] = useState<Omit<WasteLog, "id"> | null>(null);
  const tot = (k: "cost" | "revenue" | "kg") => db.wasteLogs.filter((w) => w.date >= addDays(DEMO_TODAY, -30)).reduce((a, w) => a + w[k], 0);
  return (
    <>
      <div className="mb-4 grid grid-cols-3 gap-3">
        <Stat label="Disposed (30 d)" value={tons(tot("kg"), 0)} />
        <Stat label="Disposal cost" value={tk(tot("cost"))} />
        <Stat label="Recovered (sold)" value={tk(tot("revenue"))} />
      </div>
      <Card pad={false} title="Waste disposal register" actions={<Button size="sm" onClick={() => setD({ date: DEMO_TODAY, kind: "boiler ash", source: "Boiler & dryer furnace", kg: 1000, method: "brick kiln", party: "Seacom Brick Fields", cost: 0, revenue: 1500, docNo: "" })}><Plus size={14} /> Record disposal</Button>}>
        <Table
          rows={db.wasteLogs}
          rowKey={(w) => w.id}
          pageSize={25}
          cols={[
            { key: "d", header: "Date", cell: (w) => fmtDate(w.date) },
            { key: "k", header: "Waste", cell: (w) => <span className="capitalize">{w.kind}</span> },
            { key: "s", header: "Source", cell: (w) => <span className="text-xs">{w.source}</span> },
            { key: "q", header: "Qty", align: "right", cell: (w) => kg(w.kg) },
            { key: "m", header: "Method", cell: (w) => <Badge tone={w.method === "sold" || w.method === "brick kiln" ? "ok" : w.method === "landfill" ? "warn" : "info"}>{w.method}</Badge> },
            { key: "p", header: "Taken by", cell: (w) => <span className="text-xs">{w.party}</span> },
            { key: "c", header: "Cost", align: "right", cell: (w) => (w.cost ? tk(w.cost) : "-") },
            { key: "r", header: "Revenue", align: "right", cell: (w) => (w.revenue ? tk(w.revenue) : "-") },
            { key: "doc", header: "Doc", cell: (w) => <span className="font-mono text-xs">{w.docNo}</span> },
          ]}
        />
      </Card>
      {d && (
        <Modal open onClose={() => setD(null)} title="Record waste disposal" footer={<><Button variant="secondary" onClick={() => setD(null)}>Cancel</Button><Button onClick={() => { if (d.kg <= 0) return; db.recordWaste(d); onToast("Disposal recorded."); setD(null); }}>Save</Button></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Waste type"><Select value={d.kind} onChange={(e) => setD({ ...d, kind: e.target.value as WasteLog["kind"] })} options={["stones & sand", "chaff & straw", "floor sweepings", "boiler ash", "spoiled grain"].map((x) => ({ value: x, label: x }))} /></Field>
            <Field label="Source"><Input value={d.source} onChange={(e) => setD({ ...d, source: e.target.value })} /></Field>
            <Field label="Quantity kg" hint={d.kind === "boiler ash" ? `Ash in stock ${num(db.stock["G5|ash"] ?? 0)} kg` : undefined}><Input type="number" value={d.kg} onChange={(e) => setD({ ...d, kg: Number(e.target.value) })} /></Field>
            <Field label="Method"><Select value={d.method} onChange={(e) => setD({ ...d, method: e.target.value as WasteLog["method"] })} options={["landfill", "sold", "brick kiln", "compost", "burnt in boiler"].map((x) => ({ value: x, label: x }))} /></Field>
            <Field label="Taken by"><Input value={d.party} onChange={(e) => setD({ ...d, party: e.target.value })} /></Field>
            <Field label="Document no."><Input value={d.docNo} onChange={(e) => setD({ ...d, docNo: e.target.value })} /></Field>
            <Field label="Disposal cost ৳"><Input type="number" value={d.cost} onChange={(e) => setD({ ...d, cost: Number(e.target.value) })} /></Field>
            <Field label="Revenue ৳"><Input type="number" value={d.revenue} onChange={(e) => setD({ ...d, revenue: Number(e.target.value) })} /></Field>
          </div>
          {d.kind === "spoiled grain" && <div className="mt-3 flex items-start gap-2 text-xs text-warn"><AlertTriangle size={13} className="mt-0.5" /> Spoiled grain comes out of the damaged-paddy bin.</div>}
        </Modal>
      )}
    </>
  );
}
