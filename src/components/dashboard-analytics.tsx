"use client";

/**
 * Owner dashboard analytics. Chart conventions follow the dataviz method
 * (see components/charts.tsx): validated categorical slots, diverging blue/red
 * for gain/loss, ordinal blue ramp for ageing, one axis per chart, legends for
 * >= 2 series, tooltips everywhere, text in ink tokens.
 */
import Link from "next/link";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTooltip, Legend, SERIES, axisProps, barProps, gridProps, lineProps } from "@/components/charts";
import { Card } from "@/components/ui";
import { adjustedPL } from "@/components/finance-common";
import { ageing, batchEconomics, drawingPower, leakageItems, monthly } from "@/lib/calc";
import { BRAND, DEMO_TODAY, KG_PER_MAUND } from "@/lib/config";
import type { DbState } from "@/lib/seed";
import type { DailyStat } from "@/lib/types";
import { addDays, cn, fmtDay, monthLabel, pct, tk, tkShort } from "@/lib/util";

type Stats = DailyStat[];
const monthStart = DEMO_TODAY.slice(0, 8) + "01";
const cr = (v: number) => `${(v / 1e7).toFixed(1)} Cr`;

/* ------------------------------------------------------------------ */
/* Business health strip                                               */
/* ------------------------------------------------------------------ */
export function HealthStrip({ db, stats }: { db: DbState; stats: Stats }) {
  const h = useMemo(() => {
    const pl = adjustedPL(db, monthStart, DEMO_TODAY);
    const grossPct = (pl.gross / Math.max(1, pl.revenue)) * 100;
    const since = addDays(DEMO_TODAY, -30);
    let cost = 0,
      by = 0,
      rice = 0;
    for (const b of db.batches) {
      if (!b.out || !b.completedAt || b.completedAt < since) continue;
      const e = batchEconomics(db, b.id);
      if (!e) continue;
      cost += e.cost;
      by += e.revBy;
      rice += b.out.rice;
    }
    const costKg = (cost - by) / Math.max(1, rice);
    const milling = stats.slice(-30).filter((s) => s.paddyMilledKg > 0);
    const util = (milling.reduce((a, s) => a + s.paddyMilledKg, 0) / Math.max(1, milling.length) / 1000 / BRAND.capacityTonsPerDay) * 100;
    const sales30 = stats.slice(-30).reduce((a, s) => a + s.salesValue + s.byproductSales, 0);
    const receivable = db.customers.reduce((a, c) => a + c.receivable, 0);
    const dso = receivable / Math.max(1, sales30 / 30);
    const cc = drawingPower(db).utilisation;
    return { grossPct, costKg, util, dso, cc };
  }, [db, stats]);

  const tiles: { label: string; value: string; meter: number; tone: "ok" | "warn" | "danger" | "brand"; note: string }[] = [
    { label: "Gross margin, month to date", value: pct(h.grossPct), meter: (h.grossPct / 12) * 100, tone: h.grossPct >= 6 ? "ok" : h.grossPct >= 3 ? "warn" : "danger", note: "Target 6% or more" },
    { label: "Net cost per kg rice (30d)", value: `৳${h.costKg.toFixed(2)}`, meter: 60, tone: "brand", note: "After by-product credit" },
    { label: "Capacity utilisation", value: pct(h.util, 0), meter: h.util, tone: h.util >= 80 ? "ok" : h.util >= 60 ? "warn" : "danger", note: `Of ${BRAND.capacityTonsPerDay} t/day, milling days` },
    { label: "Collection days (DSO)", value: `${h.dso.toFixed(0)} days`, meter: Math.min(100, (h.dso / 30) * 100), tone: h.dso <= 10 ? "ok" : h.dso <= 20 ? "warn" : "danger", note: "Target 10 days or less" },
    { label: "CC limit in use", value: pct(h.cc, 0), meter: h.cc, tone: h.cc <= 80 ? "ok" : h.cc <= 92 ? "warn" : "danger", note: "Of drawing power" },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5 xl:gap-4">
      {tiles.map((t, i) => (
        <div
          key={t.label}
          className={cn(
            "group flex items-center gap-3.5 rounded-2xl border border-line/80 bg-card p-4 shadow-card transition duration-200 hover:-translate-y-0.5 hover:shadow-card-hover",
            i === tiles.length - 1 && "col-span-2 md:col-span-1",
          )}
        >
          <Ring value={t.meter} tone={t.tone} />
          <div className="min-w-0">
            <div className="truncate text-[12px] font-medium text-muted">{t.label}</div>
            <div className="num mt-0.5 text-[19px] font-semibold leading-tight tracking-tight text-ink">{t.value}</div>
            <div className="mt-0.5 truncate text-[11.5px] text-muted">{t.note}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

function Ring({ value, tone }: { value: number; tone: "ok" | "warn" | "danger" | "brand" }) {
  const v = Math.max(0, Math.min(100, value));
  const r = 19,
    c = 2 * Math.PI * r;
  const color = { ok: "var(--ok)", warn: "var(--warn)", danger: "var(--danger)", brand: "var(--brand)" }[tone];
  const track = { ok: "var(--ok-soft)", warn: "var(--warn-soft)", danger: "var(--danger-soft)", brand: "var(--brand-soft)" }[tone];
  return (
    <svg viewBox="0 0 48 48" className="h-12 w-12 shrink-0 -rotate-90" aria-hidden>
      <circle cx="24" cy="24" r={r} fill="none" stroke={track} strokeWidth="5" />
      <circle cx="24" cy="24" r={r} fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" strokeDasharray={`${(v / 100) * c} ${c}`} />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Sales vs purchase with monthly / daily toggle                       */
/* ------------------------------------------------------------------ */
export function SalesTrend({ stats }: { stats: Stats }) {
  const [range, setRange] = useState<"6m" | "30d">("6m");
  const data = useMemo(() => {
    if (range === "6m")
      return monthly(stats)
        .slice(-6)
        .map((m) => ({ x: monthLabel(m.date), Sales: Number(((m.salesValue + m.byproductSales) / 1e7).toFixed(2)), Purchase: Number((m.paddyCost / 1e7).toFixed(2)) }));
    return stats.slice(-30).map((s) => ({ x: fmtDay(s.date), Sales: Number(((s.salesValue + s.byproductSales) / 1e5).toFixed(1)), Purchase: Number((s.paddyCost / 1e5).toFixed(1)) }));
  }, [stats, range]);
  const unit = range === "6m" ? "Cr" : "L";
  return (
    <Card
      title="Sales vs paddy purchase"
      subtitle={range === "6m" ? "Monthly, ৳ crore · last 6 months" : "Daily, ৳ lakh · last 30 days"}
      className="xl:col-span-2"
      actions={
        <div className="flex items-center gap-4">
          <span className="hidden sm:block">
            <Legend items={[{ label: "Sales", color: SERIES[0] }, { label: "Paddy purchase", color: SERIES[1] }]} />
          </span>
          <Segmented value={range} onChange={setRange} options={[{ id: "6m", label: "6 months" }, { id: "30d", label: "30 days" }]} />
        </div>
      }
    >
      <div className="h-[280px]">
        <ResponsiveContainer>
          <BarChart data={data} barGap={2} margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="x" {...axisProps} dy={6} interval={range === "30d" ? 4 : 0} />
            <YAxis {...axisProps} width={46} tickFormatter={(v) => `${v} ${unit}`} />
            <Tooltip cursor={{ fill: "var(--card-3)", opacity: 0.6 }} content={<ChartTooltip format={(v) => `৳${v} ${unit === "Cr" ? "crore" : "lakh"}`} />} />
            <Bar dataKey="Sales" name="Sales" fill={SERIES[0]} {...barProps} maxBarSize={range === "30d" ? 10 : 24} />
            <Bar dataKey="Purchase" name="Paddy purchase" fill={SERIES[1]} {...barProps} maxBarSize={range === "30d" ? 10 : 24} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { id: T; label: string }[] }) {
  return (
    <div className="flex rounded-lg border border-line bg-card-2 p-0.5 text-[12px] font-medium">
      {options.map((o) => (
        <button key={o.id} onClick={() => onChange(o.id)} className={cn("rounded-md px-2.5 py-1 transition", value === o.id ? "bg-card text-ink shadow-xs" : "text-muted hover:text-ink")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Margin trend                                                        */
/* ------------------------------------------------------------------ */
export function MarginTrend({ db, stats }: { db: DbState; stats: Stats }) {
  const data = useMemo(() => {
    return monthly(stats)
      .slice(-6)
      .map((m) => {
        const from = m.date + "-01";
        const next = addDays(from, 32).slice(0, 8) + "01";
        const to = addDays(next, -1) > DEMO_TODAY ? DEMO_TODAY : addDays(next, -1);
        const pl = adjustedPL(db, from, to);
        return { x: monthLabel(m.date), Gross: Number(((pl.gross / pl.revenue) * 100).toFixed(1)), Net: Number(((pl.pat / pl.revenue) * 100).toFixed(1)) };
      });
  }, [db, stats]);
  const last = data.at(-1);
  return (
    <Card
      title="Margin trend"
      subtitle={`Gross and net margin, % of revenue · this month ${last?.Gross ?? 0}% / ${last?.Net ?? 0}%`}
      actions={<Legend items={[{ label: "Gross margin", color: SERIES[0], kind: "line" }, { label: "Net margin", color: SERIES[1], kind: "line" }]} />}
    >
      <div className="h-[240px]">
        <ResponsiveContainer>
          <LineChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="x" {...axisProps} dy={6} />
            <YAxis {...axisProps} width={46} tickFormatter={(v) => `${v}%`} />
            <ReferenceLine y={0} stroke="var(--axis)" strokeWidth={1} />
            <Tooltip cursor={{ stroke: "var(--axis)", strokeWidth: 1 }} content={<ChartTooltip format={(v) => `${v.toFixed(1)}%`} />} />
            <Line type="monotone" dataKey="Gross" name="Gross margin" stroke={SERIES[0]} {...lineProps} dot={{ r: 3.5, strokeWidth: 2, stroke: "var(--card)", fill: SERIES[0] }} />
            <Line type="monotone" dataKey="Net" name="Net margin" stroke={SERIES[1]} {...lineProps} dot={{ r: 3.5, strokeWidth: 2, stroke: "var(--card)", fill: SERIES[1] }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Cash flow bridge (waterfall) for the month                          */
/* ------------------------------------------------------------------ */
export function CashBridge({ db }: { db: DbState }) {
  const { rows, closing, opening } = useMemo(() => {
    const pays = db.payments.filter((p) => p.date >= monthStart);
    const collections = pays.filter((p) => p.direction === "in").reduce((a, p) => a + p.amount, 0);
    const supplier = pays.filter((p) => p.direction === "out" && p.partyKind === "supplier").reduce((a, p) => a + p.amount, 0);
    const otherOut = pays.filter((p) => p.direction === "out" && p.partyKind !== "supplier").reduce((a, p) => a + p.amount, 0);
    const expenses = db.expenses.filter((e) => e.date >= monthStart).reduce((a, e) => a + e.amount, 0);
    const closing = db.balances.cash + db.balances.bank + db.balances.bkash + db.balances.nagad;
    const opening = closing - collections + supplier + otherOut + expenses;
    const steps: { name: string; delta: number; kind: "total" | "pos" | "neg" }[] = [
      { name: "Opening", delta: opening, kind: "total" },
      { name: "Collections", delta: collections, kind: "pos" },
      { name: "Paddy paid", delta: -supplier, kind: "neg" },
      { name: "Expenses", delta: -expenses, kind: "neg" },
      ...(otherOut ? [{ name: "Other paid", delta: -otherOut, kind: "neg" as const }] : []),
    ];
    let run = 0;
    const rows = steps.map((s) => {
      if (s.kind === "total") {
        run = s.delta;
        return { name: s.name, base: 0, value: s.delta, kind: s.kind, delta: s.delta };
      }
      const start = run;
      run += s.delta;
      return { name: s.name, base: Math.min(start, run), value: Math.abs(s.delta), kind: s.kind, delta: s.delta };
    });
    rows.push({ name: "Closing", base: 0, value: closing, kind: "total", delta: closing });
    return { rows, closing, opening };
  }, [db]);
  const color = (k: string) => (k === "pos" ? "var(--pos)" : k === "neg" ? "var(--neg)" : "var(--total)");
  return (
    <Card
      title="Cash flow this month"
      subtitle={`Cash, bank and wallets · ${tkShort(opening)} → ${tkShort(closing)}`}
      actions={
        <Legend
          items={[
            { label: "Money in", color: "var(--pos)" },
            { label: "Money out", color: "var(--neg)" },
            { label: "Balance", color: "var(--total)" },
          ]}
        />
      }
    >
      <div className="h-[240px]">
        <ResponsiveContainer>
          <BarChart data={rows} margin={{ top: 8, right: 4, left: -4, bottom: 0 }}>
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="name" {...axisProps} dy={6} interval={0} />
            <YAxis {...axisProps} width={52} tickFormatter={(v) => cr(v)} />
            <Tooltip
              cursor={{ fill: "var(--card-3)", opacity: 0.6 }}
              content={({ active, payload }) => {
                const r = payload?.[1]?.payload as (typeof rows)[number] | undefined;
                if (!active || !r) return null;
                return (
                  <div className="rounded-lg border border-line bg-card px-3 py-2.5 text-[12.5px] shadow-lg">
                    <div className="font-semibold text-ink">{r.name}</div>
                    <div className="num mt-0.5 text-ink-2">{r.kind === "total" ? tk(r.delta) : `${r.delta > 0 ? "+" : "−"}${tk(Math.abs(r.delta))}`}</div>
                  </div>
                );
              }}
            />
            <Bar dataKey="base" stackId="w" fill="transparent" isAnimationActive={false} />
            <Bar dataKey="value" stackId="w" radius={[4, 4, 4, 4]} maxBarSize={40}>
              {rows.map((r) => (
                <Cell key={r.name} fill={color(r.kind)} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Capacity utilisation (14 days)                                      */
/* ------------------------------------------------------------------ */
export function CapacityChart({ stats }: { stats: Stats }) {
  const cap = BRAND.capacityTonsPerDay;
  const data = stats.slice(-15, -1).map((s) => ({ x: fmtDay(s.date), t: Number((s.paddyMilledKg / 1000).toFixed(1)) }));
  const milling = data.filter((d) => d.t > 0);
  const avg = milling.reduce((a, d) => a + d.t, 0) / Math.max(1, milling.length);
  return (
    <Card title="Mill capacity utilisation" subtitle={`Paddy milled per day, tonnes · average ${avg.toFixed(0)} t (${pct((avg / cap) * 100, 0)} of ${cap} t) · Fridays closed`} actions={<Legend items={[{ label: "Milled", color: SERIES[0] }, { label: `Rated ${cap} t/day`, color: "var(--axis)", kind: "line" }]} />}>
      <div className="h-[240px]">
        <ResponsiveContainer>
          <ComposedChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="x" {...axisProps} dy={6} interval={1} />
            <YAxis {...axisProps} width={52} domain={[0, Math.ceil((cap * 1.15) / 20) * 20]} tickFormatter={(v) => `${v} t`} />
            <ReferenceLine y={cap} stroke="var(--axis)" strokeWidth={1} strokeDasharray="0" />
            <Tooltip cursor={{ fill: "var(--card-3)", opacity: 0.6 }} content={<ChartTooltip format={(v) => `${v} t · ${pct((v / cap) * 100, 0)} of capacity`} />} />
            <Bar dataKey="t" name="Paddy milled" fill={SERIES[0]} {...barProps} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Paddy vs rice price index                                           */
/* ------------------------------------------------------------------ */
export function PriceIndex({ stats }: { stats: Stats }) {
  const data = useMemo(() => {
    const ms = monthly(stats).slice(-6);
    const paddy = ms.map((m) => m.paddyCost / Math.max(1, m.paddyInKg / KG_PER_MAUND));
    const rice = ms.map((m) => m.salesValue / Math.max(1, m.salesKg));
    return ms.map((m, i) => ({ x: monthLabel(m.date), Rice: Number(((rice[i] / rice[0]) * 100).toFixed(1)), Paddy: Number(((paddy[i] / paddy[0]) * 100).toFixed(1)), riceRate: rice[i], paddyRate: paddy[i] }));
  }, [stats]);
  const last = data.at(-1)!;
  const spread = last.Rice - last.Paddy;
  return (
    <Card
      title="Paddy vs rice price"
      subtitle={`Index, ${data[0].x} = 100 · rice ${last.Rice > 100 ? "+" : ""}${(last.Rice - 100).toFixed(1)}%, paddy ${last.Paddy > 100 ? "+" : ""}${(last.Paddy - 100).toFixed(1)}% · spread ${spread >= 0 ? "widening" : "narrowing"}`}
      actions={<Legend items={[{ label: "Rice selling price", color: SERIES[0], kind: "line" }, { label: "Paddy buying price", color: SERIES[1], kind: "line" }]} />}
    >
      <div className="h-[240px]">
        <ResponsiveContainer>
          <LineChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="x" {...axisProps} dy={6} />
            <YAxis {...axisProps} width={40} domain={["dataMin - 2", "dataMax + 2"]} tickFormatter={(v) => Math.round(v).toString()} />
            <ReferenceLine y={100} stroke="var(--axis)" strokeWidth={1} />
            <Tooltip
              cursor={{ stroke: "var(--axis)", strokeWidth: 1 }}
              content={({ active, payload, label }) => {
                const r = payload?.[0]?.payload as (typeof data)[number] | undefined;
                if (!active || !r) return null;
                return (
                  <div className="min-w-[180px] rounded-lg border border-line bg-card px-3 py-2.5 text-[12.5px] shadow-lg">
                    <div className="mb-1.5 font-semibold text-ink">{label}</div>
                    <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: SERIES[0] }} /><span className="flex-1 text-muted">Rice</span><span className="num font-semibold text-ink">৳{r.riceRate.toFixed(1)}/kg · {r.Rice}</span></div>
                    <div className="mt-1 flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: SERIES[1] }} /><span className="flex-1 text-muted">Paddy</span><span className="num font-semibold text-ink">৳{Math.round(r.paddyRate)}/md · {r.Paddy}</span></div>
                  </div>
                );
              }}
            />
            <Line type="monotone" dataKey="Rice" stroke={SERIES[0]} {...lineProps} dot={{ r: 3.5, strokeWidth: 2, stroke: "var(--card)", fill: SERIES[0] }} />
            <Line type="monotone" dataKey="Paddy" stroke={SERIES[1]} {...lineProps} dot={{ r: 3.5, strokeWidth: 2, stroke: "var(--card)", fill: SERIES[1] }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Ranked bar list (top customers, sales mix)                          */
/* ------------------------------------------------------------------ */
function RankList({ rows, format }: { rows: { label: string; sub?: string; value: number; muted?: boolean }[]; format: (v: number) => string }) {
  const max = Math.max(...rows.filter((r) => !r.muted).map((r) => r.value), 1);
  const total = rows.reduce((a, r) => a + r.value, 0) || 1;
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-[13px]">
            <span className="min-w-0 truncate text-ink-2">
              {r.label}
              {r.sub && <span className="ml-1.5 text-[11.5px] text-muted">{r.sub}</span>}
            </span>
            <span className="num shrink-0 font-semibold text-ink">
              {format(r.value)} <span className="ml-1 text-[11.5px] font-normal text-muted">{((r.value / total) * 100).toFixed(0)}%</span>
            </span>
          </div>
          <div className="h-2 rounded-full bg-card-3">
            <div className="h-full rounded-full" style={{ width: `${Math.min(100, (r.value / max) * 100)}%`, background: r.muted ? "var(--chart-5)" : SERIES[0] }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function TopCustomers({ db }: { db: DbState }) {
  const rows = useMemo(() => {
    const since = addDays(DEMO_TODAY, -30);
    const m = new Map<string, number>();
    for (const o of db.orders) {
      if (o.date < since || o.status === "cancelled" || o.status === "pending_approval") continue;
      const c = db.customers.find((x) => x.id === o.customerId);
      if (!c || c.type === "byproduct") continue;
      m.set(c.id, (m.get(c.id) ?? 0) + o.total);
    }
    return [...m.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([id, v]) => {
        const c = db.customers.find((x) => x.id === id)!;
        return { label: c.name, sub: c.type, value: v };
      });
  }, [db]);
  return (
    <Card title="Top customers" subtitle="Rice sales, last 30 days" actions={<Link prefetch={false} href="/customers/" className="text-[12.5px] font-medium text-brand hover:underline">All customers</Link>}>
      <RankList rows={rows} format={tkShort} />
    </Card>
  );
}

export function SalesMix({ db }: { db: DbState }) {
  const rows = useMemo(() => {
    const since = addDays(DEMO_TODAY, -30);
    const m = new Map<string, number>();
    for (const o of db.orders) {
      if (o.date < since || o.status === "cancelled" || o.status === "pending_approval") continue;
      for (const l of o.lines) {
        if (!l.item.startsWith("rice:")) continue;
        const vid = l.item.split(":")[1];
        m.set(vid, (m.get(vid) ?? 0) + l.kg);
      }
    }
    const sorted = [...m.entries()].sort((a, b) => b[1] - a[1]);
    const top = sorted.slice(0, 5).map(([vid, kg]) => ({ label: db.varieties.find((v) => v.id === vid)?.name ?? vid, value: kg }));
    const other = sorted.slice(5).reduce((a, [, kg]) => a + kg, 0);
    return other ? [...top, { label: `Other ${sorted.length - 5} varieties`, value: other, muted: true }] : top;
  }, [db]);
  return (
    <Card title="Sales mix by variety" subtitle="Rice dispatched, tonnes, last 30 days">
      <RankList rows={rows} format={(v) => `${(v / 1000).toFixed(0)} t`} />
    </Card>
  );
}

export function AgeingCard({ db }: { db: DbState }) {
  const b = useMemo(() => {
    const rows = ageing(db);
    const sum = (k: "d0_15" | "d16_30" | "d31_60" | "d61_90" | "d90p") => rows.reduce((a, r) => a + r[k], 0);
    return [
      { label: "0–15 days", value: sum("d0_15"), color: "var(--age-1)" },
      { label: "16–30 days", value: sum("d16_30"), color: "var(--age-2)" },
      { label: "31–60 days", value: sum("d31_60"), color: "var(--age-3)" },
      { label: "61–90 days", value: sum("d61_90"), color: "var(--age-4)" },
      { label: "Over 90 days", value: sum("d90p"), color: "var(--age-5)" },
    ];
  }, [db]);
  const total = b.reduce((a, x) => a + x.value, 0) || 1;
  const over30 = b.slice(2).reduce((a, x) => a + x.value, 0);
  return (
    <Card title="Receivable ageing" subtitle={`${tkShort(total)} owed · ${pct((over30 / total) * 100, 0)} older than 30 days`} actions={<Link prefetch={false} href="/collections/" className="text-[12.5px] font-medium text-brand hover:underline">Collect</Link>}>
      <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full">
        {b.map((x) => (
          <div key={x.label} title={`${x.label}: ${tkShort(x.value)}`} style={{ width: `${(x.value / total) * 100}%`, background: x.color }} />
        ))}
      </div>
      <ul className="mt-4 space-y-2.5">
        {b.map((x) => (
          <li key={x.label} className="flex items-center gap-2.5 text-[13px]">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: x.color }} />
            <span className="flex-1 text-ink-2">{x.label}</span>
            <span className="num font-semibold text-ink">{tkShort(x.value)}</span>
            <span className="num w-10 text-right text-muted">{((x.value / total) * 100).toFixed(0)}%</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Impact panel (hero)                                                 */
/* ------------------------------------------------------------------ */
const ON_DARK = ["#8fb0ff", "#5b8cff", "#c5d0e4"]; // light blues readable on navy

function GlassTile({ href, label, value, sub, children }: { href: string; label: string; value: string; sub: React.ReactNode; children: React.ReactNode }) {
  return (
    <Link
      prefetch={false}
      href={href}
      className="group relative flex flex-col overflow-hidden rounded-xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur-sm transition duration-200 hover:-translate-y-0.5 hover:border-white/20 hover:bg-white/[0.09] sm:p-5"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12.5px] font-medium text-[#b4c2dc]">{label}</span>
        <span className="text-[11.5px] font-medium text-[#8fb0ff] opacity-0 transition group-hover:opacity-100">Open →</span>
      </div>
      <div className="num mt-2 text-[28px] font-semibold leading-none tracking-tight text-white sm:text-[30px]">{value}</div>
      <div className="mt-1.5 text-[12px] leading-snug text-[#a3b1cc]">{sub}</div>
      <div className="mt-auto pt-4">{children}</div>
    </Link>
  );
}

function MiniSpark({ data }: { data: number[] }) {
  if (data.length < 2) return <div className="h-10" />;
  const w = 200,
    h = 40,
    p = 2;
  const max = Math.max(...data, 1);
  const x = (i: number) => p + (i / (data.length - 1)) * (w - 2 * p);
  const y = (v: number) => h - p - (v / max) * (h - 2 * p);
  const d = data.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-10 w-full" aria-hidden>
      <defs>
        <linearGradient id="impact-spark" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8fb0ff" stopOpacity="0.35" />
          <stop offset="1" stopColor="#8fb0ff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${d} L${x(data.length - 1)} ${h} L${x(0)} ${h} Z`} fill="url(#impact-spark)" />
      <path d={d} fill="none" stroke="#8fb0ff" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Gauge({ value }: { value: number }) {
  const v = Math.max(0, Math.min(100, value));
  const r = 34,
    cx = 42,
    cy = 40;
  const end = () => {
    const a = Math.PI * (1 - v / 100);
    return `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy - r * Math.sin(a)).toFixed(2)}`;
  };
  const color = v > 92 ? "#f5a742" : v > 80 ? "#ffd27a" : "#8fb0ff";
  return (
    <svg viewBox="0 0 84 46" className="h-[46px] w-[84px]" role="img" aria-label={`${v.toFixed(0)}% of drawing power used`}>
      <path d={`M${cx - r} ${cy} A${r} ${r} 0 0 1 ${cx + r} ${cy}`} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="8" strokeLinecap="round" />
      <path d={`M${cx - r} ${cy} A${r} ${r} 0 0 1 ${end()}`} fill="none" stroke={color} strokeWidth="8" strokeLinecap="round" />
    </svg>
  );
}

export function ImpactPanel({ db, stats, image, lang }: { db: DbState; stats: Stats; image: string; lang: "en" | "bn" }) {
  const B = (en: string, bn: string) => (lang === "bn" ? bn : en);
  const m = useMemo(() => {
    const leaks = leakageItems(db).filter((l) => l.date >= monthStart);
    const byKind = (["yield", "tare", "count"] as const).map((k) => leaks.filter((l) => l.kind === k).reduce((a, l) => a + l.amount, 0));
    const leakTotal = byKind.reduce((a, b) => a + b, 0);
    const monthDays = stats.filter((s) => s.date >= monthStart);
    const collected = monthDays.reduce((a, s) => a + s.collections, 0);
    const dayOfMonth = Number(DEMO_TODAY.slice(8, 10));
    const prevStart = addDays(monthStart, -1).slice(0, 8) + "01";
    const prevSame = stats.filter((s) => s.date >= prevStart && s.date < monthStart && Number(s.date.slice(8, 10)) <= dayOfMonth).reduce((a, s) => a + s.collections, 0);
    const weekEnd = addDays(DEMO_TODAY, 7);
    const cheques = db.cheques
      .filter((c) => c.kind === "received" && c.dueDate >= DEMO_TODAY && c.dueDate <= weekEnd && c.status !== "bounced")
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const dp = drawingPower(db);
    return { leaks, byKind, leakTotal, collected, prevSame, spark: monthDays.map((s) => s.collections), cheques, dp };
  }, [db, stats]);
  const delta = m.prevSame ? ((m.collected - m.prevSame) / m.prevSame) * 100 : 0;
  const kinds = [B("Yield", "উৎপাদন"), B("Weighbridge", "ওজন"), B("Godown", "গুদাম")];
  const day = Number(DEMO_TODAY.slice(8, 10));
  const monthName = new Date(DEMO_TODAY + "T00:00:00Z").toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  const prevMonthName = new Date(addDays(monthStart, -1) + "T00:00:00Z").toLocaleString("en-US", { month: "long", timeZone: "UTC" });

  return (
    <section className="relative overflow-hidden rounded-2xl border border-[#22345a] bg-[#0f1d33] text-white shadow-lg">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={image} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-30 mix-blend-luminosity" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#0f1d33]/95 via-[#13265a]/85 to-[#0f1d33]/90" />
      <div className="pointer-events-none absolute -left-20 -top-28 h-80 w-80 rounded-full bg-[#4f5ef0]/30 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-36 right-10 h-80 w-80 rounded-full bg-[#2f6bf5]/25 blur-3xl" />

      <div className="relative flex flex-col gap-3 px-5 pb-4 pt-5 sm:flex-row sm:items-end sm:justify-between sm:px-6">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="rounded-md bg-gradient-to-r from-[#4f5ef0] to-[#2f6bf5] px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.1em] text-white shadow-[0_0_0_1px_rgba(255,255,255,0.12)]">
              {B("Impact", "প্রভাব")}
            </span>
          </div>
          <h2 className="mt-2 text-[19px] font-semibold tracking-tight sm:text-[21px]">{B("What TB-ERP caught and controlled this month", "এই মাসে টিবি-ইআরপি যা ধরেছে ও নিয়ন্ত্রণ করেছে")}</h2>
        </div>
        <span className="w-fit rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-[12px] text-[#c5d0e4]">
          {monthName} · {B(`day ${day}`, `${day} তারিখ`)}
        </span>
      </div>

      <div className="relative grid gap-3 px-5 pb-5 sm:grid-cols-2 sm:px-6 sm:pb-6 xl:grid-cols-4">
        <GlassTile href="/leakage/" label={B("Leakage flagged", "অপচয় শনাক্ত")} value={tkShort(m.leakTotal)} sub={B(`${m.leaks.length} cases, each traced to a shift and batch`, `${m.leaks.length}টি ঘটনা, শিফট ও ব্যাচসহ শনাক্ত`)}>
          <div className="flex h-2 w-full gap-[2px] overflow-hidden rounded-full bg-white/10">
            {m.byKind.map((v, i) => (v > 0 ? <div key={i} style={{ width: `${(v / Math.max(1, m.leakTotal)) * 100}%`, background: ON_DARK[i] }} /> : null))}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[#b4c2dc]">
            {m.byKind.map((v, i) => (
              <span key={i} className="inline-flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: ON_DARK[i] }} />
                {kinds[i]} <span className="num text-white">{tkShort(v)}</span>
              </span>
            ))}
          </div>
        </GlassTile>

        <GlassTile
          href="/collections/"
          label={B("Dues recovered", "আদায়কৃত পাওনা")}
          value={tkShort(m.collected)}
          sub={
            <span className="inline-flex flex-wrap items-center gap-1.5">
              <span className={cn("rounded px-1.5 py-px text-[11px] font-semibold", delta >= 0 ? "bg-[#4ade80]/15 text-[#86efac]" : "bg-[#f87171]/15 text-[#fca5a5]")}>
                {delta >= 0 ? "▲" : "▼"} {Math.abs(delta).toFixed(1)}%
              </span>
              {B(`vs ${prevMonthName}, same days`, `${prevMonthName}-এর একই সময়ের তুলনায়`)}
            </span>
          }
        >
          <MiniSpark data={m.spark} />
        </GlassTile>

        <GlassTile
          href="/cheques/"
          label={B("Cheques due this week", "এই সপ্তাহে চেক")}
          value={tkShort(m.cheques.reduce((a, c) => a + c.amount, 0))}
          sub={B(`${m.cheques.length} post-dated cheque${m.cheques.length === 1 ? "" : "s"} to deposit`, `${m.cheques.length}টি অগ্রিম তারিখের চেক জমা দিতে হবে`)}
        >
          <div className="flex flex-wrap gap-1.5">
            {m.cheques.slice(0, 3).map((c) => (
              <span key={c.id} className="num rounded-md border border-white/[0.12] bg-white/[0.07] px-2 py-1 text-[11.5px] text-[#dbe4f3]">
                <span className="text-[#8fb0ff]">{fmtDay(c.dueDate)}</span> · {tkShort(c.amount)}
              </span>
            ))}
            {m.cheques.length === 0 && <span className="text-[11.5px] text-[#a3b1cc]">{B("Nothing due this week", "এই সপ্তাহে কোনো চেক নেই")}</span>}
          </div>
        </GlassTile>

        <GlassTile
          href="/bank/"
          label={B("Drawing power available", "উত্তোলনযোগ্য সীমা")}
          value={tkShort(Math.max(0, m.dp.available))}
          sub={B(`headroom on ${tkShort(Math.min(m.dp.dp, db.loan.ccLimit))} drawing power`, `${tkShort(Math.min(m.dp.dp, db.loan.ccLimit))} সীমার মধ্যে অবশিষ্ট`)}
        >
          <div className="flex items-end gap-3">
            <Gauge value={m.dp.utilisation} />
            <div className="pb-0.5 leading-tight">
              <div className="num text-[15px] font-semibold text-white">{pct(m.dp.utilisation, 0)}</div>
              <div className="text-[11px] text-[#a3b1cc]">{B("of CC limit in use", "সিসি সীমা ব্যবহৃত")}</div>
            </div>
          </div>
        </GlassTile>
      </div>
    </section>
  );
}
