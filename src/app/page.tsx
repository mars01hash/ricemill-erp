"use client";

import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Banknote,
  BadgeCheck,
  Boxes,
  Factory,
  HandCoins,
  Info,
  Landmark,
  ReceiptText,
  Scale,
  ShieldAlert,
  ShoppingCart,
  Sparkles,
  Wheat,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTooltip, Legend, SERIES, SegmentedBar, axisProps, barProps, gridProps, lineProps } from "@/components/charts";
import { Badge, Card, Delta, PageHeader, Stat, Table } from "@/components/ui";
import { batchEconomics, dailyStats, drawingPower, leakageItems, monthly, stockSummary } from "@/lib/calc";
import { DEMO_TODAY } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { ROLES } from "@/lib/nav";
import { useDb, useUi } from "@/lib/store";
import { addDays, cn, daysBetween, fmtDate, fmtDay, maund, monthLabel, pct, tk, tkShort, tons } from "@/lib/util";

export default function Dashboard() {
  const role = useUi((s) => s.role);
  if (role === "gate" || role === "qc" || role === "sales" || role === "godown") return <RoleHome />;
  return <OwnerDashboard />;
}

type AlertTone = "danger" | "warn" | "info";

function OwnerDashboard() {
  const db = useDb();
  const t = useT();
  const role = useUi((s) => s.role);
  const lang = useUi((s) => s.lang);
  const B = (en: string, bn: string) => (lang === "bn" ? bn : en);
  const person = ROLES.find((r) => r.id === role)!;
  const [alertTab, setAlertTab] = useState<AlertTone | "all">("all");

  const d = useMemo(() => {
    const stats = dailyStats(db);
    const today = stats.at(-1)!;
    const yest = stats.at(-2)!;
    const months = monthly(stats).slice(-6);
    const last30 = stats.slice(-30).filter((s) => s.paddyMilledKg > 0);
    const last14 = stats.slice(-14);
    const stock = stockSummary(db);
    const dp = drawingPower(db);
    const monthStart = DEMO_TODAY.slice(0, 8) + "01";
    const leaks = leakageItems(db);
    const leakMonth = leaks.filter((l) => l.date >= monthStart);
    const collectedMonth = db.payments.filter((p) => p.direction === "in" && p.date >= monthStart).reduce((a, p) => a + p.amount, 0);
    const weekEnd = addDays(DEMO_TODAY, 7);
    const chqWeek = db.cheques.filter((c) => c.kind === "received" && c.dueDate >= DEMO_TODAY && c.dueDate <= weekEnd && c.status !== "bounced");
    const receivable = db.customers.reduce((a, c) => a + c.receivable, 0);
    const overLimit = db.customers.filter((c) => c.receivable > c.creditLimit).length;
    const payable = db.suppliers.reduce((a, s) => a + s.payable, 0);
    const dadon = db.suppliers.reduce((a, s) => a + s.advance, 0);
    const cash = db.balances.cash + db.balances.bank + db.balances.bkash + db.balances.nagad;
    const recentBatches = db.batches
      .filter((b) => b.status === "completed")
      .slice(-7)
      .reverse()
      .map((b) => ({ b, e: batchEconomics(db, b.id)! }));
    const byVar = new Map<string, { profit: number; kg: number }>();
    for (const b of db.batches.filter((x) => x.completedAt && x.completedAt >= addDays(DEMO_TODAY, -30))) {
      const e = batchEconomics(db, b.id);
      if (!e || !b.out) continue;
      const cur = byVar.get(b.varietyId) ?? { profit: 0, kg: 0 };
      cur.profit += e.profit;
      cur.kg += b.out.rice;
      byVar.set(b.varietyId, cur);
    }
    const varietyMargin = [...byVar.entries()]
      .map(([vid, v]) => ({ name: db.varieties.find((x) => x.id === vid)?.name ?? vid, perKg: v.profit / v.kg, profit: v.profit }))
      .sort((a, b) => b.perKg - a.perKg);

    const alerts: { tone: AlertTone; title: string; detail: string; href: string }[] = [];
    for (const a of db.approvals.filter((x) => x.status === "pending")) alerts.push({ tone: "danger", title: "Approval waiting", detail: `${a.title} · ${tk(a.amount)}`, href: "/approvals/" });
    for (const l of leaks.filter((x) => x.date >= addDays(DEMO_TODAY, -7))) alerts.push({ tone: "danger", title: l.title, detail: `Estimated loss ${tkShort(l.amount)}`, href: "/leakage/" });
    for (const c of db.cheques.filter((x) => x.status === "bounced" && x.dueDate >= addDays(DEMO_TODAY, -14))) alerts.push({ tone: "danger", title: "Cheque bounced", detail: `${c.partyName} · ${tk(c.amount)}`, href: "/cheques/" });
    for (const l of db.licences) {
      const dleft = daysBetween(DEMO_TODAY, l.expiry);
      if (dleft < 0) alerts.push({ tone: "danger", title: `${l.name} expired`, detail: `${-dleft} days ago · renew now`, href: "/compliance/" });
      else if (dleft <= 30) alerts.push({ tone: "warn", title: `${l.name} due`, detail: `Expires in ${dleft} days`, href: "/compliance/" });
    }
    for (const m of db.machines.filter((x) => x.status === "breakdown")) alerts.push({ tone: "warn", title: "Machine down", detail: m.name, href: "/maintenance/" });
    for (const c of db.customers.filter((x) => x.receivable > x.creditLimit)) alerts.push({ tone: "warn", title: "Over credit limit", detail: `${c.name} by ${tkShort(c.receivable - c.creditLimit)}`, href: "/collections/" });
    for (const s of db.spares.filter((x) => x.qty < x.min)) alerts.push({ tone: "info", title: "Spare below minimum", detail: `${s.name} (${s.qty}/${s.min})`, href: "/maintenance/" });

    const pctChange = (a: number, b: number) => (b ? ((a - b) / b) * 100 : NaN);
    return {
      stats, today, yest, months, last30, last14, stock, dp, leakMonth, collectedMonth, chqWeek, receivable, overLimit, payable, dadon, cash, recentBatches, varietyMargin, alerts, pctChange,
    };
  }, [db]);

  const milled30 = d.last30.reduce((a, s) => a + s.paddyMilledKg, 0);
  const avgYield = (d.last30.reduce((a, s) => a + s.riceOutKg, 0) / Math.max(1, milled30)) * 100;
  const prevYield = (() => {
    const prev = d.stats.slice(-60, -30).filter((s) => s.paddyMilledKg > 0);
    return (prev.reduce((a, s) => a + s.riceOutKg, 0) / Math.max(1, prev.reduce((a, s) => a + s.paddyMilledKg, 0))) * 100;
  })();
  const salesToday = d.today.salesValue + d.today.byproductSales;
  const salesYest = d.yest.salesValue + d.yest.byproductSales;
  const alertCounts = { danger: d.alerts.filter((a) => a.tone === "danger").length, warn: d.alerts.filter((a) => a.tone === "warn").length, info: d.alerts.filter((a) => a.tone === "info").length };
  const shownAlerts = alertTab === "all" ? d.alerts : d.alerts.filter((a) => a.tone === alertTab);
  const hour = 14;
  const greet = hour < 12 ? B("Good morning", "সুপ্রভাত") : hour < 17 ? B("Good afternoon", "শুভ অপরাহ্ন") : B("Good evening", "শুভ সন্ধ্যা");
  const firstName = person.person.split(" ").slice(-2).join(" ");

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${greet}, ${firstName}`}
        subtitle={B(`Here is ${fmtDate(DEMO_TODAY)} at the mill: paddy, production, money and what needs your attention.`, `${fmtDate(DEMO_TODAY)}: ধান, উৎপাদন, টাকা এবং যেসব বিষয়ে আপনার নজর দরকার।`)}
        actions={
          <>
            <Link prefetch={false} href="/gate/" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line-strong bg-card px-3.5 text-[13.5px] font-medium text-ink shadow-xs transition hover:bg-card-2">
              <Scale size={16} /> {t("New gate entry")}
            </Link>
            <Link prefetch={false} href="/margin/" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand px-3.5 text-[13.5px] font-medium text-brand-ink shadow-xs transition hover:bg-brand-2">
              <Sparkles size={16} /> {B("Should I buy paddy today?", "আজ কি ধান কিনব?")}
            </Link>
          </>
        }
      />

      {/* Impact hero */}
      <section className="relative overflow-hidden rounded-2xl border border-[#22345a] bg-[#0f1d33] text-white shadow-sm">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-[#4f5ef0]/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 left-1/3 h-72 w-72 rounded-full bg-[#2f6bf5]/15 blur-3xl" />
        <div className="relative flex flex-col gap-1 px-6 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <span className="rounded-md bg-gradient-to-r from-[#4f5ef0] to-[#2f6bf5] px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.08em] text-white">{t("Impact")}</span>
            <span className="text-[14px] font-semibold">{t("Impact this month")}</span>
          </div>
          <span className="text-[12.5px] text-[#a3b1cc]">{B("What TB-ERP caught and controlled · November 2026", "টিবি-ইআরপি যা ধরেছে ও নিয়ন্ত্রণ করেছে · নভেম্বর ২০২৬")}</span>
        </div>
        <div className="relative grid grid-cols-2 gap-px bg-white/[0.06] lg:grid-cols-4 [&>*]:bg-[#0f1d33]">
          <ImpactTile icon={<ShieldAlert size={17} />} label={t("Leakage flagged")} value={tkShort(d.leakMonth.reduce((a, l) => a + l.amount, 0))} sub={B(`${d.leakMonth.length} cases: yield, tare, godown`, `${d.leakMonth.length}টি ঘটনা: উৎপাদন, ওজন, গুদাম`)} href="/leakage/" />
          <ImpactTile icon={<HandCoins size={17} />} label={t("Dues recovered")} value={tkShort(d.collectedMonth)} sub={B("Collections with SMS reminders", "এসএমএস তাগাদাসহ আদায়")} href="/collections/" />
          <ImpactTile icon={<ReceiptText size={17} />} label={t("Cheques due this week")} value={tkShort(d.chqWeek.reduce((a, c) => a + c.amount, 0))} sub={B(`${d.chqWeek.length} post-dated cheques to deposit`, `${d.chqWeek.length}টি অগ্রিম তারিখের চেক`)} href="/cheques/" />
          <ImpactTile icon={<Landmark size={17} />} label={t("Drawing power available")} value={tkShort(Math.max(0, d.dp.available))} sub={B(`CC used ${pct(d.dp.utilisation, 0)} of drawing power`, `সিসি ব্যবহৃত ${pct(d.dp.utilisation, 0)}`)} href="/bank/" />
        </div>
      </section>

      {/* KPI row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label={t("Paddy received") + B(" today", " আজ")}
          value={tons(d.today.paddyInKg)}
          icon={<Wheat size={16} />}
          delta={<span className="text-xs text-muted">{B("So far today", "আজ এ পর্যন্ত")} · {maund(d.today.paddyInKg)}</span>}
          spark={d.last14.map((s) => s.paddyInKg)}
          sub={`${db.receipts.filter((r) => r.date === DEMO_TODAY).length} ${B("trucks", "ট্রাক")} · ${B("yesterday", "গতকাল")} ${tons(d.yest.paddyInKg)}`}
        />
        <Stat
          label={t("Paddy milled") + B(" yesterday", " গতকাল")}
          value={tons(d.yest.paddyMilledKg)}
          icon={<Factory size={16} />}
          spark={d.last14.map((s) => s.paddyMilledKg)}
          delta={<span className="text-xs text-muted">{B(`${Math.round((d.yest.paddyMilledKg / 1000 / 110) * 100)}% of capacity`, `ক্ষমতার ${Math.round((d.yest.paddyMilledKg / 1000 / 110) * 100)}%`)}</span>}
          sub={B(`${db.batches.filter((b) => b.status !== "completed").length} batches on the floor today`, `আজ ${db.batches.filter((b) => b.status !== "completed").length}টি ব্যাচ চলছে`)}
        />
        <Stat
          label={t("Yield") + B(" (30 days)", " (৩০ দিন)")}
          value={pct(avgYield)}
          icon={<Boxes size={16} />}
          delta={<Delta value={avgYield - prevYield} suffix=" pts" label={B("vs prior 30d", "আগের ৩০ দিন")} />}
          spark={d.last30.slice(-14).map((s) => s.yieldPct)}
          sub={B("Head rice on paddy weight", "ধানের ওজনে চালের হার")}
        />
        <Stat
          label={t("Sales value") + B(" today", " আজ")}
          value={tkShort(salesToday)}
          icon={<ShoppingCart size={16} />}
          delta={<span className="text-xs text-muted">{B("So far today", "আজ এ পর্যন্ত")}</span>}
          spark={d.last14.map((s) => s.salesValue + s.byproductSales)}
          sub={`${B("Yesterday", "গতকাল")} ${tkShort(salesYest)} · ${B("rice and by-products", "চাল ও উপজাত")}`}
        />
      </div>

      {/* Sales trend + financial position */}
      <div className="grid gap-6 xl:grid-cols-3">
        <Card title={B("Sales vs paddy purchase", "বিক্রয় বনাম ধান ক্রয়")} subtitle={B("Monthly, ৳ crore · last 6 months", "মাসিক, ৳ কোটি · শেষ ৬ মাস")} className="xl:col-span-2" actions={<Legend items={[{ label: B("Sales", "বিক্রয়"), color: SERIES[0] }, { label: B("Paddy purchase", "ধান ক্রয়"), color: SERIES[1] }]} />}>
          <div className="h-[280px]">
            <ResponsiveContainer>
              <BarChart data={d.months.map((m) => ({ m: monthLabel(m.date), Sales: Number(((m.salesValue + m.byproductSales) / 1e7).toFixed(2)), Purchase: Number((m.paddyCost / 1e7).toFixed(2)) }))} barGap={2} margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="m" {...axisProps} dy={6} />
                <YAxis {...axisProps} width={44} tickFormatter={(v) => `${v} Cr`} />
                <Tooltip cursor={{ fill: "var(--card-3)", opacity: 0.6 }} content={<ChartTooltip format={(v) => `৳${v.toFixed(2)} Cr`} />} />
                <Bar dataKey="Sales" name={B("Sales", "বিক্রয়")} fill={SERIES[0]} {...barProps} />
                <Bar dataKey="Purchase" name={B("Paddy purchase", "ধান ক্রয়")} fill={SERIES[1]} {...barProps} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title={B("Financial position", "আর্থিক অবস্থা")} subtitle={B("Live, as of today", "আজকের হিসাবে")} pad={false}>
          <ul className="divide-y divide-line">
            <FinRow label={t("Cash & bank")} value={tkShort(d.cash)} hint={B("Cash, bank, bKash, Nagad", "নগদ, ব্যাংক, বিকাশ, নগদ")} href="/accounts/" />
            <FinRow label={t("Stock value")} value={tkShort(d.stock.total)} hint={`${B("Paddy", "ধান")} ${tons(d.stock.paddyKg, 0)} · ${B("Rice", "চাল")} ${tons(d.stock.riceKg, 0)}`} href="/inventory/" />
            <FinRow label={t("Receivables")} value={tkShort(d.receivable)} hint={B(`${d.overLimit} customers over limit`, `${d.overLimit} জন সীমা ছাড়িয়েছে`)} hintTone={d.overLimit ? "warn" : undefined} href="/collections/" />
            <FinRow label={t("Payables")} value={tkShort(d.payable)} hint={B("Owed to paddy suppliers", "সরবরাহকারীর পাওনা")} href="/procurement/" />
            <FinRow label={t("Dadon outstanding")} value={tkShort(d.dadon)} hint={B("Auto-recovered from deliveries", "সরবরাহ থেকে স্বয়ংক্রিয় কর্তন")} href="/procurement/" />
          </ul>
          <div className="border-t border-line px-5 py-4">
            <div className="mb-3 text-[12.5px] font-medium text-muted">{B("Stock value mix", "মজুদ মূল্যের অনুপাত")}</div>
            <SegmentedBar
              format={tkShort}
              parts={[
                { label: B("Paddy", "ধান"), value: d.stock.paddyVal, color: SERIES[0] },
                { label: B("Finished rice", "চাল"), value: d.stock.riceVal, color: SERIES[1] },
                { label: B("By-products", "উপজাত"), value: d.stock.byVal, color: SERIES[2] },
              ]}
            />
          </div>
        </Card>
      </div>

      {/* Yield trend + alerts */}
      <div className="grid gap-6 xl:grid-cols-3">
        <Card title={B("Daily head-rice yield", "দৈনিক চালের হার")} subtitle={B("Last 30 milling days", "শেষ ৩০ দিন")} className="xl:col-span-2" actions={<Legend items={[{ label: B("Yield", "উৎপাদন হার"), color: SERIES[0], kind: "line" }, { label: B("Alert threshold 63%", "সতর্কসীমা ৬৩%"), color: "var(--critical)", kind: "line" }]} />}>
          <div className="h-[260px]">
            <ResponsiveContainer>
              <LineChart data={d.last30.map((s) => ({ d: fmtDay(s.date), y: Number(s.yieldPct.toFixed(2)) }))} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="d" {...axisProps} interval={4} dy={6} />
                <YAxis domain={[58, 68]} ticks={[58, 60, 62, 64, 66, 68]} {...axisProps} width={44} tickFormatter={(v) => `${v}%`} />
                <Tooltip cursor={{ stroke: "var(--axis)", strokeWidth: 1 }} content={<ChartTooltip format={(v) => `${v.toFixed(1)}%`} />} />
                <ReferenceLine y={63} stroke="var(--critical)" strokeWidth={1} />
                <Line type="monotone" dataKey="y" name={B("Yield", "উৎপাদন হার")} stroke={SERIES[0]} {...lineProps} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card
          title={t("Alerts")}
          subtitle={B("Needs your attention", "আপনার নজর দরকার")}
          pad={false}
          actions={<Badge tone="danger">{d.alerts.length}</Badge>}
        >
          <div className="flex gap-1 border-b border-line px-4 py-2">
            {(
              [
                ["all", B("All", "সব"), d.alerts.length],
                ["danger", B("Critical", "জরুরি"), alertCounts.danger],
                ["warn", B("Warning", "সতর্কতা"), alertCounts.warn],
                ["info", B("Info", "তথ্য"), alertCounts.info],
              ] as [AlertTone | "all", string, number][]
            ).map(([id, label, n]) => (
              <button key={id} onClick={() => setAlertTab(id)} className={cn("rounded-md px-2 py-1 text-[12px] font-medium transition", alertTab === id ? "bg-card-3 text-ink" : "text-muted hover:text-ink")}>
                {label} <span className="num text-muted">{n}</span>
              </button>
            ))}
          </div>
          <ul className="max-h-[262px] divide-y divide-line overflow-y-auto">
            {shownAlerts.map((a, i) => (
              <li key={i}>
                <Link prefetch={false} href={a.href} className="group flex items-start gap-3 px-4 py-3 transition hover:bg-card-2">
                  <span className={cn("mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg", a.tone === "danger" ? "bg-danger-soft text-danger" : a.tone === "warn" ? "bg-warn-soft text-warn" : "bg-info-soft text-info")}>
                    {a.tone === "danger" ? <AlertOctagon size={15} /> : a.tone === "warn" ? <AlertTriangle size={15} /> : <Info size={15} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium text-ink">{a.title}</span>
                    <span className="block truncate text-[12px] text-muted">{a.detail}</span>
                  </span>
                  <ArrowRight size={14} className="mt-1.5 shrink-0 text-muted opacity-0 transition group-hover:opacity-100" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {/* Batches + variety profit */}
      <div className="grid gap-6 xl:grid-cols-3">
        <Card
          title={B("Latest production batches", "সর্বশেষ উৎপাদন ব্যাচ")}
          subtitle={B("Profit per batch after paddy, power, labour and bags", "ধান, বিদ্যুৎ, শ্রম ও বস্তার পর ব্যাচপ্রতি লাভ")}
          className="xl:col-span-2"
          pad={false}
          actions={
            <Link prefetch={false} href="/production/" className="inline-flex items-center gap-1 text-[12.5px] font-medium text-brand hover:underline">
              {B("All batches", "সব ব্যাচ")} <ArrowRight size={13} />
            </Link>
          }
        >
          <Table
            rowKey={(r) => r.b.id}
            rows={d.recentBatches}
            cols={[
              { key: "id", header: "Batch", cell: (r) => <div><div>{r.b.id}</div><div className="text-[11.5px] font-normal text-muted">{fmtDay(r.b.date)}</div></div> },
              { key: "v", header: "Variety", cell: (r) => <div><div className="text-ink">{db.varieties.find((v) => v.id === r.b.varietyId)?.name}</div><div className="text-[11.5px] capitalize text-muted">{r.b.process}</div></div> },
              { key: "pk", header: "Paddy", align: "right", cell: (r) => maund(r.b.paddyKg) },
              { key: "y", header: "Yield", align: "right", cell: (r) => <span className={r.b.flagged ? "font-semibold text-danger" : "text-ink"}>{pct(r.e.yieldPct)}</span> },
              { key: "c", header: "Cost/kg", align: "right", cell: (r) => `৳${r.e.costPerKgRice.toFixed(2)}` },
              { key: "p", header: "Profit", align: "right", cell: (r) => <span className={cn("font-semibold", r.e.profit >= 0 ? "text-ink" : "text-danger")}>{tk(r.e.profit)}</span> },
              { key: "f", header: "", cell: (r) => (r.b.flagged ? <Badge tone="danger">Low yield</Badge> : <Badge tone="ok">On standard</Badge>) },
            ]}
          />
        </Card>

        <Card title={B("Profit per kg by variety", "জাতভিত্তিক কেজিপ্রতি লাভ")} subtitle={B("Last 30 days, all batches", "শেষ ৩০ দিন")}>
          <ul className="space-y-3.5">
            {d.varietyMargin.slice(0, 8).map((v) => {
              const max = Math.max(...d.varietyMargin.map((x) => Math.abs(x.perKg)));
              return (
                <li key={v.name}>
                  <div className="mb-1.5 flex items-baseline justify-between text-[13px]">
                    <span className="text-ink-2">{v.name}</span>
                    <span className="num font-semibold text-ink">
                      ৳{v.perKg.toFixed(2)}
                      <span className="ml-1.5 text-[11.5px] font-normal text-muted">{tkShort(v.profit)}</span>
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-card-3">
                    <div className="h-full rounded-full" style={{ width: `${Math.min(100, (Math.abs(v.perKg) / max) * 100)}%`, background: v.perKg >= 0 ? SERIES[0] : "var(--critical)" }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>
    </div>
  );
}

function ImpactTile({ icon, label, value, sub, href }: { icon: React.ReactNode; label: string; value: string; sub: string; href: string }) {
  return (
    <Link prefetch={false} href={href} className="group block px-6 py-5 transition hover:bg-[#16264a]">
      <div className="flex items-center gap-2 text-[12.5px] font-medium text-[#a3b1cc]">
        <span className="text-[#8fb0ff]">{icon}</span>
        {label}
      </div>
      <div className="num mt-2 text-[28px] font-semibold leading-none tracking-tight text-white">{value}</div>
      <div className="mt-2 flex items-center gap-1 text-[12px] text-[#a3b1cc]">
        <span className="leading-snug">{sub}</span>
        <ArrowRight size={12} className="shrink-0 opacity-0 transition group-hover:opacity-100" />
      </div>
    </Link>
  );
}

function FinRow({ label, value, hint, href, hintTone }: { label: string; value: string; hint: string; href: string; hintTone?: "warn" }) {
  return (
    <li>
      <Link prefetch={false} href={href} className="group flex items-center justify-between gap-3 px-5 py-3 transition hover:bg-card-2">
        <div className="min-w-0">
          <div className="text-[13px] text-ink-2">{label}</div>
          <div className={cn("truncate text-[11.5px]", hintTone === "warn" ? "text-warn" : "text-muted")}>{hint}</div>
        </div>
        <div className="num flex items-center gap-2 text-[15px] font-semibold text-ink">
          {value}
          <ArrowRight size={13} className="text-muted opacity-0 transition group-hover:opacity-100" />
        </div>
      </Link>
    </li>
  );
}

/** Simplified home for operational roles. */
function RoleHome() {
  const db = useDb();
  const role = useUi((s) => s.role);
  const person = ROLES.find((r) => r.id === role)!;
  const todayReceipts = db.receipts.filter((r) => r.date === DEMO_TODAY);
  const config = {
    gate: {
      title: "Gate & Weighbridge desk",
      links: [{ href: "/gate/", label: "New gate entry", desc: "Weigh a truck and send it to QC", icon: Scale }],
      stats: [
        ["Trucks today", String(todayReceipts.length)],
        ["Paddy weighed", tons(todayReceipts.reduce((a, r) => a + r.netKg, 0))],
        ["Awaiting QC", String(db.receipts.filter((r) => r.status === "weighed").length)],
      ],
    },
    qc: {
      title: "Quality Control desk",
      links: [
        { href: "/gate/", label: "Trucks awaiting QC", desc: "Record moisture and dust", icon: Scale },
        { href: "/qc/", label: "Lab tests", desc: "Paddy and rice quality register", icon: BadgeCheck },
      ],
      stats: [
        ["Awaiting QC", String(db.receipts.filter((r) => r.status === "weighed").length)],
        ["Tests (14 days)", String(db.qc.length)],
        ["On hold", String(db.qc.filter((q) => q.result === "hold").length)],
      ],
    },
    sales: {
      title: "Sales desk",
      links: [
        { href: "/sales/", label: "New sales order", desc: "Credit is checked automatically", icon: ShoppingCart },
        { href: "/collections/", label: "Collections", desc: "Dues, ageing and reminders", icon: Banknote },
      ],
      stats: [
        ["Open orders", String(db.orders.filter((o) => o.status === "confirmed" || o.status === "delivered").length)],
        ["Awaiting approval", String(db.orders.filter((o) => o.status === "pending_approval").length)],
        ["Over-limit customers", String(db.customers.filter((c) => c.receivable > c.creditLimit).length)],
      ],
    },
    godown: {
      title: "Godown desk",
      links: [
        { href: "/inventory/", label: "Stock & godowns", desc: "Lots, transfers and counts", icon: Boxes },
        { href: "/sales/", label: "Orders to deliver", desc: "Issue challans and load trucks", icon: ShoppingCart },
      ],
      stats: [
        ["To deliver", String(db.orders.filter((o) => o.status === "confirmed").length)],
        ["Paddy in stock", tons(stockSummary(db).paddyKg, 0)],
        ["Rice in stock", tons(stockSummary(db).riceKg, 0)],
      ],
    },
  }[role as "gate" | "qc" | "sales" | "godown"];
  return (
    <div className="space-y-6">
      <PageHeader title={config.title} subtitle={`${person.person} · ${person.label}. You see only the menus your role needs.`} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {config.stats.map(([l, v]) => (
          <Stat key={l} label={l} value={v} />
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {config.links.map((l) => (
          <Link prefetch={false} key={l.href + l.label} href={l.href} className="group flex items-center gap-4 rounded-xl border border-line bg-card p-5 shadow-xs transition hover:border-brand/40 hover:shadow-sm">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-soft text-brand">
              <l.icon size={20} />
            </span>
            <span className="flex-1">
              <span className="block text-[14.5px] font-semibold text-ink">{l.label}</span>
              <span className="block text-[12.5px] text-muted">{l.desc}</span>
            </span>
            <ArrowRight size={16} className="text-muted transition group-hover:translate-x-0.5 group-hover:text-brand" />
          </Link>
        ))}
      </div>
    </div>
  );
}
