"use client";

import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  BadgeCheck,
  Boxes,
  Factory,
  HandCoins,
  Landmark,
  ReceiptText,
  Scale,
  ShieldAlert,
  ShoppingCart,
  Wheat,
} from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge, Card, PageHeader, Stat, Table } from "@/components/ui";
import { batchEconomics, dailyStats, drawingPower, leakageItems, monthly, stockSummary } from "@/lib/calc";
import { DEMO_TODAY } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { ROLES } from "@/lib/nav";
import { useDb, useUi } from "@/lib/store";
import { addDays, daysBetween, fmtDay, maund, monthLabel, pct, tk, tkShort, tons } from "@/lib/util";

const axis = { stroke: "var(--muted)", fontSize: 11 };

export default function Dashboard() {
  const role = useUi((s) => s.role);
  if (role === "gate" || role === "qc" || role === "sales" || role === "godown") return <RoleHome />;
  return <OwnerDashboard />;
}

function OwnerDashboard() {
  const db = useDb();
  const t = useT();
  const role = useUi((s) => s.role);
  const lang = useUi((s) => s.lang);
  const B = (en: string, bn: string) => (lang === "bn" ? bn : en);
  const person = ROLES.find((r) => r.id === role)!;

  const d = useMemo(() => {
    const stats = dailyStats(db);
    const today = stats.at(-1)!;
    const yest = stats.at(-2)!;
    const months = monthly(stats).slice(-6);
    const last30 = stats.slice(-30).filter((s) => s.paddyMilledKg > 0);
    const stock = stockSummary(db);
    const dp = drawingPower(db);
    const monthStart = DEMO_TODAY.slice(0, 8) + "01";
    const leaks = leakageItems(db);
    const leakMonth = leaks.filter((l) => l.date >= monthStart).reduce((a, l) => a + l.amount, 0);
    const collectedMonth = db.payments.filter((p) => p.direction === "in" && p.date >= monthStart).reduce((a, p) => a + p.amount, 0);
    const weekEnd = addDays(DEMO_TODAY, 7);
    const chqWeek = db.cheques.filter((c) => c.kind === "received" && c.dueDate >= DEMO_TODAY && c.dueDate <= weekEnd && c.status !== "bounced");
    const receivable = db.customers.reduce((a, c) => a + c.receivable, 0);
    const payable = db.suppliers.reduce((a, s) => a + s.payable, 0);
    const dadon = db.suppliers.reduce((a, s) => a + s.advance, 0);
    const cash = db.balances.cash + db.balances.bank + db.balances.bkash + db.balances.nagad;
    const recentBatches = db.batches
      .filter((b) => b.status === "completed")
      .slice(-8)
      .reverse()
      .map((b) => ({ b, e: batchEconomics(db, b.id)! }));
    // margin by variety over last 30 days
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

    const alerts: { tone: "danger" | "warn" | "info"; text: string; href: string }[] = [];
    for (const a of db.approvals.filter((x) => x.status === "pending")) alerts.push({ tone: "danger", text: `Approval pending: ${a.title} (${tk(a.amount)})`, href: "/approvals/" });
    for (const l of leaks.filter((x) => x.date >= addDays(DEMO_TODAY, -7))) alerts.push({ tone: "danger", text: `${l.title}: ${tkShort(l.amount)}`, href: "/leakage/" });
    for (const c of db.customers.filter((x) => x.receivable > x.creditLimit)) alerts.push({ tone: "warn", text: `${c.name} over credit limit by ${tkShort(c.receivable - c.creditLimit)}`, href: "/collections/" });
    for (const l of db.licences) {
      const dleft = daysBetween(DEMO_TODAY, l.expiry);
      if (dleft < 0) alerts.push({ tone: "danger", text: `${l.name} expired ${-dleft} days ago`, href: "/compliance/" });
      else if (dleft <= 30) alerts.push({ tone: "warn", text: `${l.name} expires in ${dleft} days`, href: "/compliance/" });
    }
    for (const c of db.cheques.filter((x) => x.status === "bounced" && x.dueDate >= addDays(DEMO_TODAY, -14))) alerts.push({ tone: "danger", text: `Cheque bounced: ${c.partyName} ${tk(c.amount)}`, href: "/cheques/" });
    for (const m of db.machines.filter((x) => x.status === "breakdown")) alerts.push({ tone: "warn", text: `Machine down: ${m.name}`, href: "/maintenance/" });
    for (const s of db.spares.filter((x) => x.qty < x.min)) alerts.push({ tone: "info", text: `Spare below minimum: ${s.name} (${s.qty}/${s.min})`, href: "/maintenance/" });

    return { stats, today, yest, months, last30, stock, dp, leakMonth, collectedMonth, chqWeek, receivable, payable, dadon, cash, recentBatches, varietyMargin, alerts };
  }, [db]);

  const avgYield = d.last30.reduce((a, s) => a + s.riceOutKg, 0) / Math.max(1, d.last30.reduce((a, s) => a + s.paddyMilledKg, 0)) * 100;

  return (
    <div>
      <PageHeader
        title={t("Owner Dashboard")}
        subtitle={B(`Assalamu alaikum, ${person.person.split(" ").slice(-2).join(" ")}. Here is the mill at a glance.`, `আসসালামু আলাইকুম, ${person.person.split(" ").slice(-2).join(" ")}। এক নজরে আপনার মিল।`)}
        actions={
          <>
            <Link prefetch={false} href="/gate/" className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-card px-3 py-2 text-sm font-medium text-ink hover:bg-card-2">
              <Scale size={15} /> {t("New gate entry")}
            </Link>
            <Link prefetch={false} href="/margin/" className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-sm font-medium text-white dark:text-black">
              {B("Should I buy paddy today?", "আজ কি ধান কিনব?")}
            </Link>
          </>
        }
      />

      {/* Impact panel */}
      <section className="mb-5 rounded-xl border border-gold/30 bg-gradient-to-br from-gold-soft to-card p-4">
        <div className="mb-3 flex items-center gap-2">
          <span className="rounded-md bg-gold px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-white dark:text-black">{t("Impact")}</span>
          <span className="text-sm font-semibold text-ink">{t("Impact this month")}: {B("what DhanERP caught and controlled", "ধানইআরপি যা ধরেছে ও নিয়ন্ত্রণ করেছে")}</span>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <ImpactTile icon={<ShieldAlert size={18} />} label={t("Leakage flagged")} value={tkShort(d.leakMonth)} sub={B("Low yield, tare mismatch, godown shortage", "কম উৎপাদন, ট্রাকের ওজন গরমিল, গুদামে ঘাটতি")} href="/leakage/" />
          <ImpactTile icon={<HandCoins size={18} />} label={t("Dues recovered")} value={tkShort(d.collectedMonth)} sub={B("Collections with SMS reminders", "এসএমএস তাগাদাসহ আদায়")} href="/collections/" />
          <ImpactTile icon={<ReceiptText size={18} />} label={t("Cheques due this week")} value={tkShort(d.chqWeek.reduce((a, c) => a + c.amount, 0))} sub={B(`${d.chqWeek.length} post-dated cheques to deposit`, `${d.chqWeek.length}টি অগ্রিম তারিখের চেক জমা দিতে হবে`)} href="/cheques/" />
          <ImpactTile icon={<Landmark size={18} />} label={t("Drawing power available")} value={tkShort(Math.max(0, d.dp.available))} sub={B(`CC used ${pct(d.dp.utilisation, 0)} of drawing power`, `সিসি ব্যবহৃত ${pct(d.dp.utilisation, 0)}`)} href="/bank/" />
        </div>
      </section>

      {/* Today */}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t("Paddy received")} value={tons(d.today.paddyInKg)} sub={`${maund(d.today.paddyInKg)} · ${B("yesterday", "গতকাল")} ${tons(d.yest.paddyInKg)}`} icon={<Wheat size={16} />} />
        <Stat label={t("Paddy milled")} value={tons(d.yest.paddyMilledKg)} sub={B(`Yesterday · ${db.batches.filter((b) => b.status !== "completed").length} batches running/planned today`, `গতকাল · আজ ${db.batches.filter((b) => b.status !== "completed").length}টি ব্যাচ চলছে/পরিকল্পিত`)} icon={<Factory size={16} />} />
        <Stat label={t("Yield") + B(" (30 days)", " (৩০ দিন)")} value={pct(avgYield)} sub={B("Head rice on paddy weight", "ধানের ওজনে চালের হার")} icon={<Boxes size={16} />} tone="gold" />
        <Stat label={t("Sales value")} value={tkShort(d.today.salesValue + d.today.byproductSales)} sub={`${B("Today · yesterday", "আজ · গতকাল")} ${tkShort(d.yest.salesValue + d.yest.byproductSales)}`} icon={<ShoppingCart size={16} />} />
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <MiniStat label={t("Cash & bank")} value={tkShort(d.cash)} href="/accounts/" />
        <MiniStat label={t("Stock value")} value={tkShort(d.stock.total)} sub={`Paddy ${tons(d.stock.paddyKg, 0)} · Rice ${tons(d.stock.riceKg, 0)}`} href="/inventory/" />
        <MiniStat label={t("Receivables")} value={tkShort(d.receivable)} href="/collections/" />
        <MiniStat label={t("Payables")} value={tkShort(d.payable)} href="/procurement/" />
        <MiniStat label={t("Dadon outstanding")} value={tkShort(d.dadon)} href="/procurement/" />
      </div>

      <div className="mb-5 grid gap-4 xl:grid-cols-3">
        <Card title={B("Sales vs paddy purchase (6 months)", "বিক্রয় বনাম ধান ক্রয় (৬ মাস)")} className="xl:col-span-2">
          <div className="h-64">
            <ResponsiveContainer>
              <BarChart data={d.months.map((m) => ({ m: monthLabel(m.date), Sales: Math.round((m.salesValue + m.byproductSales) / 1e5), Purchase: Math.round(m.paddyCost / 1e5) }))}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="m" tick={axis} axisLine={false} tickLine={false} />
                <YAxis tick={axis} axisLine={false} tickLine={false} unit=" L" width={50} />
                <Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }} formatter={(v) => `৳${v} lakh`} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Sales" fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Purchase" fill="var(--chart-2)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title={<span className="flex items-center gap-1.5"><AlertTriangle size={15} className="text-warn" /> {t("Alerts")}</span>} actions={<Badge tone="danger">{d.alerts.length}</Badge>}>
          <ul className="max-h-64 space-y-1.5 overflow-y-auto">
            {d.alerts.map((a, i) => (
              <li key={i}>
                <Link prefetch={false} href={a.href} className="flex items-start gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-card-2">
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${a.tone === "danger" ? "bg-danger" : a.tone === "warn" ? "bg-warn" : "bg-info"}`} />
                  <span className="text-ink">{a.text}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="mb-5 grid gap-4 xl:grid-cols-3">
        <Card title={B("Daily yield, last 30 milling days", "দৈনিক উৎপাদন হার, শেষ ৩০ দিন")} className="xl:col-span-2">
          <div className="h-56">
            <ResponsiveContainer>
              <LineChart data={d.last30.map((s) => ({ d: fmtDay(s.date), y: Number(s.yieldPct.toFixed(2)) }))}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="d" tick={axis} axisLine={false} tickLine={false} interval={3} />
                <YAxis domain={[58, 68]} ticks={[58, 60, 62, 64, 66, 68]} tick={axis} axisLine={false} tickLine={false} unit="%" width={44} />
                <Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }} formatter={(v) => `${v}%`} />
                <ReferenceLine y={63} stroke="var(--danger)" strokeDasharray="4 4" label={{ value: "Alert below 63%", fill: "var(--danger)", fontSize: 11, position: "insideBottomRight" }} />
                <Line type="monotone" dataKey="y" stroke="var(--chart-1)" strokeWidth={2} dot={{ r: 2 }} name="Yield" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title={B("Profit per kg by variety (30 days)", "জাতভিত্তিক কেজিপ্রতি লাভ (৩০ দিন)")}>
          <ul className="space-y-2.5">
            {d.varietyMargin.slice(0, 7).map((v) => (
              <li key={v.name}>
                <div className="flex justify-between text-sm">
                  <span className="text-ink">{v.name}</span>
                  <span className={`num font-semibold ${v.perKg >= 0 ? "text-ok" : "text-danger"}`}>৳{v.perKg.toFixed(2)}/kg</span>
                </div>
                <div className="mt-1 h-1.5 rounded-full bg-card-2">
                  <div className={`h-full rounded-full ${v.perKg >= 0 ? "bg-brand" : "bg-danger"}`} style={{ width: `${Math.min(100, Math.abs(v.perKg) / Math.max(...d.varietyMargin.map((x) => Math.abs(x.perKg))) * 100)}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card title={B("Latest production batches: profit per batch", "সর্বশেষ ব্যাচ: ব্যাচপ্রতি লাভ")} actions={<Link prefetch={false} href="/production/" className="flex items-center gap-1 text-xs font-medium text-brand">All batches <ArrowRight size={13} /></Link>} pad={false}>
        <Table
          rowKey={(r) => r.b.id}
          rows={d.recentBatches}
          cols={[
            { key: "id", header: "Batch", cell: (r) => <span className="font-medium">{r.b.id}</span> },
            { key: "date", header: "Date", cell: (r) => fmtDay(r.b.date) },
            { key: "v", header: "Variety", cell: (r) => `${db.varieties.find((v) => v.id === r.b.varietyId)?.name} · ${r.b.process}` },
            { key: "pk", header: "Paddy", align: "right", cell: (r) => maund(r.b.paddyKg) },
            { key: "y", header: "Yield", align: "right", cell: (r) => <span className={r.b.flagged ? "font-semibold text-danger" : ""}>{pct(r.e.yieldPct)}</span> },
            { key: "c", header: "Cost/kg rice", align: "right", cell: (r) => `৳${r.e.costPerKgRice.toFixed(2)}` },
            { key: "p", header: "Profit", align: "right", cell: (r) => <span className={r.e.profit >= 0 ? "font-semibold text-ok" : "font-semibold text-danger"}>{tk(r.e.profit)}</span> },
            { key: "f", header: "", cell: (r) => (r.b.flagged ? <Badge tone="danger">Low yield</Badge> : <Badge tone="ok">OK</Badge>) },
          ]}
        />
      </Card>
    </div>
  );
}

function ImpactTile({ icon, label, value, sub, href }: { icon: React.ReactNode; label: string; value: string; sub: string; href: string }) {
  return (
    <Link prefetch={false} href={href} className="group rounded-lg border border-line bg-card p-3 transition hover:border-gold">
      <div className="flex items-center gap-2 text-xs font-medium text-muted">
        <span className="text-gold">{icon}</span>
        {label}
      </div>
      <div className="num mt-1.5 text-xl font-bold text-ink sm:text-2xl">{value}</div>
      <div className="mt-0.5 text-xs text-muted">{sub}</div>
    </Link>
  );
}

function MiniStat({ label, value, sub, href }: { label: string; value: string; sub?: string; href: string }) {
  return (
    <Link prefetch={false} href={href} className="rounded-xl border border-line bg-card px-4 py-3 hover:border-brand/40">
      <div className="text-xs text-muted">{label}</div>
      <div className="num mt-0.5 text-lg font-semibold text-ink">{value}</div>
      {sub && <div className="text-[11px] text-muted">{sub}</div>}
    </Link>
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
      links: [{ href: "/gate/", label: "New gate entry", icon: Scale }],
      stats: [
        ["Trucks today", String(todayReceipts.length)],
        ["Paddy weighed", tons(todayReceipts.reduce((a, r) => a + r.netKg, 0))],
        ["Awaiting QC", String(db.receipts.filter((r) => r.status === "weighed").length)],
      ],
    },
    qc: {
      title: "Quality Control desk",
      links: [{ href: "/gate/", label: "Trucks awaiting QC", icon: Scale }, { href: "/qc/", label: "Lab tests", icon: BadgeCheck }],
      stats: [
        ["Awaiting QC", String(db.receipts.filter((r) => r.status === "weighed").length)],
        ["Tests (14 days)", String(db.qc.length)],
        ["On hold", String(db.qc.filter((q) => q.result === "hold").length)],
      ],
    },
    sales: {
      title: "Sales desk",
      links: [{ href: "/sales/", label: "New sales order", icon: ShoppingCart }, { href: "/collections/", label: "Collections", icon: Banknote }],
      stats: [
        ["Open orders", String(db.orders.filter((o) => o.status === "confirmed" || o.status === "delivered").length)],
        ["Awaiting approval", String(db.orders.filter((o) => o.status === "pending_approval").length)],
        ["Over-limit customers", String(db.customers.filter((c) => c.receivable > c.creditLimit).length)],
      ],
    },
    godown: {
      title: "Godown desk",
      links: [{ href: "/inventory/", label: "Stock & godowns", icon: Boxes }, { href: "/sales/", label: "Orders to deliver", icon: ShoppingCart }],
      stats: [
        ["To deliver", String(db.orders.filter((o) => o.status === "confirmed").length)],
        ["Paddy in stock", tons(stockSummary(db).paddyKg, 0)],
        ["Rice in stock", tons(stockSummary(db).riceKg, 0)],
      ],
    },
  }[role as "gate" | "qc" | "sales" | "godown"];
  return (
    <div>
      <PageHeader title={config.title} subtitle={`${person.person} · ${person.label}. You see only the menus your role needs.`} />
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {config.stats.map(([l, v]) => (
          <Stat key={l} label={l} value={v} />
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {config.links.map((l) => (
          <Link key={l.href} href={l.href} className="flex items-center gap-3 rounded-xl border border-line bg-card p-5 text-ink hover:border-brand">
            <l.icon className="text-brand" size={22} />
            <span className="font-semibold">{l.label}</span>
            <ArrowRight size={16} className="ml-auto text-muted" />
          </Link>
        ))}
      </div>
    </div>
  );
}
