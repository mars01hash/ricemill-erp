"use client";

import { Calculator } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTooltip, Legend as ChartLegend, SERIES, SegmentedBar, axisProps, barProps, gridProps, lineProps } from "@/components/charts";
import { Pills } from "@/components/commercial-ui";
import { Badge, Card, KV, Modal, PageHeader, Stat, Table, Tabs, Toast } from "@/components/ui";
import { bpSales, jointCost } from "@/lib/byproduct";
import { isChannel } from "@/lib/commerce";
import { CHANNEL, COST_STD, breakEven, costCards, landedCost, machineCosts, productCost, salesProfit, standardVsActual, variableCost, type CostCard } from "@/lib/costing";
import { DEMO_TODAY } from "@/lib/config";
import { itemLabel } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { GO_LIVE, buildLedger, pnl } from "@/lib/ledger";
import { useDb } from "@/lib/store";
import type { Variety } from "@/lib/types";
import { addDays, fmtDate, fmtDay, monthLabel, num, pct, tk, tkShort, tons } from "@/lib/util";

type TabId = "batch" | "components" | "group" | "standard" | "machines" | "landed" | "profit" | "trend" | "breakeven";

export default function CostingPage() {
  const t = useT();
  const db = useDb();
  const [tab, setTab] = useState<TabId>("batch");
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);
  const cards = useMemo(() => costCards(db), [db]);
  const L = useMemo(() => buildLedger(db), [db]);
  const be = useMemo(() => breakEven(db, cards), [db, cards]);
  const rice = cards.reduce((a, c) => a + c.rice, 0);
  const net = cards.reduce((a, c) => a + c.net, 0);
  const p = pnl(L, addDays(DEMO_TODAY, -29), DEMO_TODAY);
  return (
    <div>
      <PageHeader title={t("Costing & Profitability")} subtitle="Full cost per kg of rice, from paddy to packed bag, and where the profit is made" />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Average cost per kg rice" value={`৳${num(net / (rice || 1), 2)}`} sub={`৳${num((net / (rice || 1)) * 50)} per 50 kg bag · ৳${num((net / (rice || 1)) * 1000)} per t`} icon={<Calculator size={16} />} />
        <Stat label="Contribution per kg" value={`৳${num(be.cmPerKg, 2)}`} sub={`Price ৳${num(be.pricePerKg, 2)} − variable ৳${num(be.varPerKg, 2)}`} />
        <Stat label="Break-even volume" value={`${tons(be.beKg, 0)}/month`} sub={be.safetyPct >= 0 ? `${pct(be.safetyPct, 0)} above break-even` : `${pct(-be.safetyPct, 0)} short of break-even`} />
        <Stat label="Net profit (30 days, books)" value={tkShort(p.pat)} sub={`Gross ${tkShort(p.gross)} on ${tkShort(p.revenue)}`} />
      </div>
      <Tabs<TabId>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "batch", label: "Batch costing" },
          { id: "components", label: "Cost components" },
          { id: "group", label: "Variety, product & grade" },
          { id: "standard", label: "Actual vs standard" },
          { id: "machines", label: "Machine-wise cost" },
          { id: "landed", label: "Landed cost & valuation" },
          { id: "profit", label: "Profitability" },
          { id: "trend", label: "Daily & monthly profit" },
          { id: "breakeven", label: "Break-even & contribution" },
        ]}
      />
      {tab === "batch" && <Batches cards={cards} />}
      {tab === "components" && <Components cards={cards} />}
      {tab === "group" && <Groups cards={cards} />}
      {tab === "standard" && <Standard cards={cards} />}
      {tab === "machines" && <Machines />}
      {tab === "landed" && <Landed />}
      {tab === "profit" && <Profit cards={cards} />}
      {tab === "trend" && <Trend L={L} />}
      {tab === "breakeven" && <BreakEven cards={cards} be={be} />}
      <Toast msg={toast} onDone={clearToast} />
    </div>
  );
}

const vName = (db: { varieties: Variety[] }, item: string) => itemLabel(item, db.varieties);

function Batches({ cards }: { cards: CostCard[] }) {
  const db = useDb();
  const [open, setOpen] = useState<CostCard | null>(null);
  return (
    <>
      <Card pad={false} title="Batch-wise production cost" subtitle="Net cost = all costs − by-products at their selling price. Click a batch for its cost sheet.">
        <Table
          rows={[...cards].reverse()}
          rowKey={(c) => c.b.id}
          onRowClick={setOpen}
          pageSize={25}
          cols={[
            { key: "b", header: "Batch", cell: (c) => <div>{c.b.id}<div className="text-[11px] font-normal text-muted">{fmtDate(c.b.date)}</div></div> },
            { key: "p", header: "Product", cell: (c) => vName(db, c.item) },
            { key: "g", header: "Grade", cell: (c) => c.grade },
            { key: "pk", header: "Paddy", align: "right", cell: (c) => tons(c.b.paddyKg) },
            { key: "r", header: "Rice", align: "right", cell: (c) => tons(c.rice) },
            { key: "t", header: "Total cost", align: "right", cell: (c) => tk(c.total) },
            { key: "bc", header: "By-product credit", align: "right", cell: (c) => <span className="text-ok">−{tk(c.byCredit)}</span> },
            { key: "kg", header: "৳/kg", align: "right", cell: (c) => <b>{num(c.perKg, 2)}</b> },
            { key: "bag", header: "৳/50 kg", align: "right", cell: (c) => num(c.perBag) },
            { key: "mt", header: "৳/t", align: "right", cell: (c) => num(c.perMt) },
          ]}
        />
      </Card>
      {open && (
        <Modal open wide onClose={() => setOpen(null)} title={`Cost sheet · ${open.b.id} · ${vName(db, open.item)}`}>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <Table
                rows={open.lines}
                rowKey={(l) => l.key}
                cols={[
                  { key: "l", header: "Component", cell: (l) => l.label },
                  { key: "a", header: "Amount", align: "right", cell: (l) => tk(l.amount) },
                  { key: "k", header: "৳/kg rice", align: "right", cell: (l) => num(l.amount / open.rice, 2) },
                  { key: "s", header: "Share", align: "right", cell: (l) => pct((l.amount / open.total) * 100) },
                ]}
              />
            </div>
            <div className="space-y-3">
              <KV items={[["Paddy in", tons(open.b.paddyKg)], ["Head rice out", `${tons(open.rice)} · ${pct((open.rice / open.b.paddyKg) * 100)}`], ["Total cost", tk(open.total)], ["Less by-products (broken, bran, husk, dust)", `−${tk(open.byCredit)}`], ["Net cost of rice", <b key="n">{tk(open.net)}</b>], ["Per kg", `৳${num(open.perKg, 2)}`], ["Per 50 kg bag", `৳${num(open.perBag)}`], ["Per metric ton", `৳${num(open.perMt)}`]]} />
              <div className="text-xs text-muted">Husk burnt is valued at ৳{COST_STD.huskValuePerKg}/kg (what it would sell for). Warehouse holding at ৳{COST_STD.storagePerKgMonth}/kg a month. Maintenance and admin are spread by paddy milled that month.</div>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

function Components({ cards }: { cards: CostCard[] }) {
  const rice = cards.reduce((a, c) => a + c.rice, 0);
  const keys = cards[0]?.lines.map((l) => ({ key: l.key, label: l.label })) ?? [];
  const rows = keys.map((k) => ({ ...k, amount: cards.reduce((a, c) => a + (c.lines.find((l) => l.key === k.key)?.amount ?? 0), 0) }));
  const total = rows.reduce((a, r) => a + r.amount, 0);
  const by = cards.reduce((a, c) => a + c.byCredit, 0);
  const conv = rows.filter((r) => r.key !== "paddy");
  return (
    <div className="space-y-4">
      <Card title="Where the money goes (excluding paddy)">
        <SegmentedBar format={(v) => `৳${num(v / rice, 2)}/kg`} parts={conv.sort((a, b) => b.amount - a.amount).slice(0, 5).map((r, i) => ({ label: r.label, value: r.amount, color: SERIES[i] }))} />
      </Card>
      <Card pad={false} title={`Cost components · ${cards.length} batches, ${tons(rice, 0)} rice`}>
        <Table
          rows={[...rows, { key: "credit", label: "Less: by-product credit", amount: -by }, { key: "net", label: "Net cost of rice", amount: total - by }]}
          rowKey={(r) => r.key}
          cols={[
            { key: "l", header: "Component", cell: (r) => (r.key === "net" ? <b>{r.label}</b> : r.label) },
            { key: "a", header: "Amount", align: "right", cell: (r) => <span className={r.amount < 0 ? "text-ok" : ""}>{tk(r.amount)}</span> },
            { key: "k", header: "৳ per kg rice", align: "right", cell: (r) => num(r.amount / rice, 2) },
            { key: "b", header: "per 50 kg bag", align: "right", cell: (r) => num((r.amount / rice) * 50) },
            { key: "s", header: "Share of gross cost", align: "right", cell: (r) => (r.key === "credit" || r.key === "net" ? "" : pct((r.amount / total) * 100)) },
          ]}
        />
      </Card>
    </div>
  );
}

function Groups({ cards }: { cards: CostCard[] }) {
  const db = useDb();
  const [by, setBy] = useState<"variety" | "product" | "grade">("product");
  const key = (c: CostCard) => (by === "variety" ? c.b.varietyId : by === "product" ? c.item : c.grade);
  const label = (k: string) => (by === "variety" ? db.varieties.find((v) => v.id === k)?.name ?? k : by === "product" ? vName(db, k) : `Grade ${k}`);
  const m = new Map<string, CostCard[]>();
  for (const c of cards) m.set(key(c), [...(m.get(key(c)) ?? []), c]);
  const rows = [...m].map(([k, cs]) => {
    const rice = cs.reduce((a, c) => a + c.rice, 0);
    const net = cs.reduce((a, c) => a + c.net, 0);
    const paddy = cs.reduce((a, c) => a + c.b.paddyKg, 0);
    const conv = cs.reduce((a, c) => a + c.lines.filter((l) => l.key !== "paddy").reduce((x, l) => x + l.amount, 0), 0);
    return { k, n: cs.length, rice, paddy, perKg: net / rice, yieldPct: (rice / paddy) * 100, paddyPerKg: cs.reduce((a, c) => a + c.b.paddyCost, 0) / rice, convPerKg: conv / rice };
  });
  return (
    <div className="space-y-4">
      <Pills value={by} onChange={setBy} options={[{ id: "product", label: "Product-wise" }, { id: "variety", label: "Variety-wise" }, { id: "grade", label: "Grade-wise" }]} />
      <Card pad={false} title={`${by === "product" ? "Product" : by === "variety" ? "Variety" : "Grade"}-wise production cost`}>
        <Table
          rows={rows.sort((a, b) => b.rice - a.rice)}
          rowKey={(r) => r.k}
          cols={[
            { key: "l", header: by === "product" ? "Product" : by === "variety" ? "Variety" : "Grade", cell: (r) => label(r.k) },
            { key: "n", header: "Batches", align: "right", cell: (r) => r.n },
            { key: "r", header: "Rice made", align: "right", cell: (r) => tons(r.rice) },
            { key: "y", header: "Yield", align: "right", cell: (r) => pct(r.yieldPct) },
            { key: "p", header: "Paddy ৳/kg rice", align: "right", cell: (r) => num(r.paddyPerKg, 2) },
            { key: "c", header: "Conversion ৳/kg", align: "right", cell: (r) => num(r.convPerKg, 2) },
            { key: "k", header: "Net ৳/kg", align: "right", cell: (r) => <b>{num(r.perKg, 2)}</b> },
            { key: "b", header: "৳/50 kg", align: "right", cell: (r) => num(r.perKg * 50) },
            { key: "t", header: "৳/t", align: "right", cell: (r) => num(r.perKg * 1000) },
          ]}
        />
      </Card>
    </div>
  );
}

function Standard({ cards }: { cards: CostCard[] }) {
  const db = useDb();
  const rows = standardVsActual(db, cards);
  const v = (x: number) => <span className={x > 0.05 ? "text-danger" : x < -0.05 ? "text-ok" : "text-muted"}>{x > 0 ? "+" : ""}{num(x, 2)}</span>;
  return (
    <Card pad={false} title="Actual vs standard cost per kg of rice" subtitle="Standard = today's buying rate, the variety's standard yield, standard conversion cost and overhead at rated capacity. Positive variance = cost more than standard.">
      <Table
        rows={rows}
        rowKey={(r) => r.v.id}
        cols={[
          { key: "v", header: "Variety", cell: (r) => <div>{r.v.name}<div className="text-[11px] font-normal text-muted">{r.batches} batches</div></div> },
          { key: "s", header: "Standard ৳/kg", align: "right", cell: (r) => num(r.stdPerKg, 2) },
          { key: "a", header: "Actual ৳/kg", align: "right", cell: (r) => <b>{num(r.actPerKg, 2)}</b> },
          { key: "pr", header: "Paddy rate (std → actual)", align: "right", cell: (r) => `${num(r.stdRate)} → ${num(r.actualRate)}` },
          { key: "pv", header: "Price variance", align: "right", cell: (r) => v(r.priceVar) },
          { key: "y", header: "Yield (std → actual)", align: "right", cell: (r) => `${pct(r.stdYield * 100)} → ${pct(r.actualYield * 100)}` },
          { key: "yv", header: "Yield variance", align: "right", cell: (r) => v(r.yieldVar) },
          { key: "cv", header: "Conversion variance", align: "right", cell: (r) => v(r.convVar) },
        ]}
      />
    </Card>
  );
}

function Machines() {
  const db = useDb();
  const rows = machineCosts(db);
  return (
    <Card pad={false} title={`Machine-wise processing cost · ${monthLabel(DEMO_TODAY.slice(0, 7))}`} subtitle="Electricity spread by rated kW; maintenance from the machine's own repair log">
      <Table
        rows={[...rows].sort((a, b) => b.perT - a.perT)}
        rowKey={(r) => r.m.id}
        cols={[
          { key: "m", header: "Machine", cell: (r) => <div>{r.m.name}<div className="text-[11px] font-normal text-muted">{r.m.section} · {r.m.kw} kW</div></div> },
          { key: "e", header: "Electricity", align: "right", cell: (r) => tk(r.energy) },
          { key: "mt", header: "Maintenance", align: "right", cell: (r) => (r.maint ? tk(r.maint) : "-") },
          { key: "d", header: "Downtime", align: "right", cell: (r) => (r.downtime ? `${num(r.downtime, 1)} h` : "-") },
          { key: "t", header: "Paddy through", align: "right", cell: (r) => `${num(r.throughput)} t` },
          { key: "p", header: "৳ per tonne", align: "right", cell: (r) => <b>{num(r.perT)}</b> },
        ]}
      />
    </Card>
  );
}

function Landed() {
  const db = useDb();
  const rows = landedCost(db);
  const L = useMemo(() => buildLedger(db), [db]);
  const inv = ["1310", "1320", "1330"].map((c) => ({ c, v: Math.round(L.balance.get(c) ?? 0) }));
  return (
    <div className="space-y-4">
      <Card pad={false} title="Landed cost of paddy (last 30 days)" subtitle={`Price paid + broker commission + unloading (৳${COST_STD.unloadingPerMd}/md) per kg accepted. Paddy is bought delivered at the gate, so inbound freight is ৳${COST_STD.inboundFreightPerMd}.`}>
        <Table
          rows={rows}
          rowKey={(r) => r.v.id}
          cols={[
            { key: "v", header: "Variety", cell: (r) => r.v.name },
            { key: "t", header: "Trucks", align: "right", cell: (r) => r.trucks },
            { key: "k", header: "Accepted", align: "right", cell: (r) => tons(r.kg) },
            { key: "d", header: "Weight deducted", align: "right", cell: (r) => pct(r.deductPct, 2) },
            { key: "p", header: "Price ৳/kg", align: "right", cell: (r) => num(r.pricePerKg, 2) },
            { key: "c", header: "Commission", align: "right", cell: (r) => num(r.commPerKg, 3) },
            { key: "u", header: "Unloading", align: "right", cell: (r) => num(r.unloadPerKg, 3) },
            { key: "l", header: "Landed ৳/kg", align: "right", cell: (r) => <b>{num(r.landedPerKg, 2)}</b> },
            { key: "m", header: "Landed ৳/md", align: "right", cell: (r) => num(r.landedPerMd) },
          ]}
        />
      </Card>
      <Card title="Inventory valuation in the books">
        <KV items={[["Paddy (FIFO lot cost)", tk(inv[0].v)], ["Finished rice (material cost, lower of cost and market)", tk(inv[1].v)], ["By-products (net realisable value)", tk(inv[2].v)], ["Total", <b key="t">{tk(inv.reduce((a, x) => a + x.v, 0))}</b>]]} />
      </Card>
    </div>
  );
}

function Profit({ cards }: { cards: CostCard[] }) {
  const db = useDb();
  const [dim, setDim] = useState<"product" | "batch" | "customer" | "dealer" | "channel" | "byproduct" | "mill">("product");
  const from = addDays(DEMO_TODAY, -29);
  const cost = useMemo(() => productCost(cards), [cards]);
  const rows = useMemo(() => {
    if (dim === "product") return salesProfit(db, from, DEMO_TODAY, cost, (o) => ({ key: o.lines[0]?.item ?? "-", label: vName(db, o.lines[0]?.item ?? "-") }));
    if (dim === "customer") return salesProfit(db, from, DEMO_TODAY, cost, (o, c) => ({ key: o.customerId, label: c?.name ?? o.customerId }));
    if (dim === "dealer") return salesProfit(db, from, DEMO_TODAY, cost, (o, c) => (isChannel(c) ? { key: o.customerId, label: c!.name } : { key: "_other", label: "Not a dealer" })).filter((r) => r.key !== "_other");
    if (dim === "channel") return salesProfit(db, from, DEMO_TODAY, cost, (o, c) => ({ key: c?.type ?? "-", label: CHANNEL[c?.type ?? "retail"] }));
    return [];
  }, [db, dim, from, cost]);
  const jc = jointCost(db, from, DEMO_TODAY);
  const whole = useMemo(() => salesProfit(db, from, DEMO_TODAY, cost, () => ({ key: "all", label: "All sales" }))[0], [db, from, cost]);
  const bps = bpSales(db, from, DEMO_TODAY);
  return (
    <div className="space-y-4">
      <Pills value={dim} onChange={setDim} options={[{ id: "product", label: "Product" }, { id: "batch", label: "Batch" }, { id: "customer", label: "Customer" }, { id: "dealer", label: "Dealer" }, { id: "channel", label: "Sales channel" }, { id: "byproduct", label: "By-product" }, { id: "mill", label: "Mill" }]} />
      {(dim === "product" || dim === "customer" || dim === "dealer" || dim === "channel") && (
        <Card pad={false} title={`Profit by ${dim} · last 30 days`} subtitle="Gross = sales − full production cost; net = gross − freight, dealer commission & incentives and returns handling">
          <Table
            rows={rows}
            rowKey={(r) => r.key}
            pageSize={25}
            cols={[
              { key: "l", header: dim[0].toUpperCase() + dim.slice(1), cell: (r) => <span className="block max-w-[240px] truncate">{r.label}</span> },
              { key: "k", header: "Quantity", align: "right", cell: (r) => tons(r.kg) },
              { key: "r", header: "Revenue", align: "right", cell: (r) => tk(r.revenue) },
              { key: "c", header: "Cost", align: "right", cell: (r) => tk(r.cost) },
              { key: "g", header: "Gross profit", align: "right", cell: (r) => tk(r.gross) },
              { key: "gm", header: "Gross %", align: "right", cell: (r) => pct((r.gross / (r.revenue || 1)) * 100) },
              { key: "s", header: "Selling costs", align: "right", cell: (r) => tk(r.selling) },
              { key: "n", header: "Net profit", align: "right", cell: (r) => <b className={r.net >= 0 ? "text-ok" : "text-danger"}>{tk(r.net)}</b> },
              { key: "pk", header: "৳/kg", align: "right", cell: (r) => num(r.net / (r.kg || 1), 2) },
            ]}
          />
        </Card>
      )}
      {dim === "batch" && (
        <Card pad={false} title="Batch-wise profit" subtitle="Rice at today's list price less the batch's net cost">
          <Table
            rows={[...cards].reverse()}
            rowKey={(c) => c.b.id}
            pageSize={25}
            cols={[
              { key: "b", header: "Batch", cell: (c) => c.b.id },
              { key: "p", header: "Product", cell: (c) => vName(db, c.item) },
              { key: "v", header: "Rice value", align: "right", cell: (c) => tk(c.rice * priceOf(db, c.item)) },
              { key: "n", header: "Net cost", align: "right", cell: (c) => tk(c.net) },
              { key: "pr", header: "Profit", align: "right", cell: (c) => { const pr = c.rice * priceOf(db, c.item) - c.net; return <b className={pr >= 0 ? "text-ok" : "text-danger"}>{tk(pr)}</b>; } },
              { key: "pk", header: "৳/kg", align: "right", cell: (c) => num(priceOf(db, c.item) - c.perKg, 2) },
              { key: "f", header: "", cell: (c) => (c.b.flagged ? <Badge tone="danger">Low yield</Badge> : null) },
            ]}
          />
        </Card>
      )}
      {dim === "byproduct" && (
        <Card pad={false} title="By-product profitability (last 30 days)">
          <Table
            rows={jc.rows.filter((r) => r.item !== "rice")}
            rowKey={(r) => r.item}
            cols={[
              { key: "l", header: "Product", cell: (r) => r.label },
              { key: "s", header: "Sold", align: "right", cell: (r) => tons(bps.get(r.item)?.kg ?? 0) },
              { key: "r", header: "Revenue", align: "right", cell: (r) => tk(bps.get(r.item)?.value ?? 0) },
              { key: "c", header: "Allocated cost", align: "right", cell: (r) => tk((bps.get(r.item)?.kg ?? 0) * r.perKgSv) },
              { key: "m", header: "Margin", align: "right", cell: (r) => { const s = bps.get(r.item); const m = (s?.value ?? 0) - (s?.kg ?? 0) * r.perKgSv; return <b className={m >= 0 ? "text-ok" : "text-danger"}>{tk(m)}</b>; } },
            ]}
          />
        </Card>
      )}
      {dim === "mill" && (
        <Card pad={false} title="Mill-wise profitability">
          <Table
            rows={db.setup.mills}
            rowKey={(m) => m.id}
            cols={[
              { key: "n", header: "Mill", cell: (m) => <div>{m.name}<div className="text-[11px] font-normal text-muted">{m.district} · {m.capacityTpd} t/day</div></div> },
              { key: "s", header: "Status", cell: (m) => (m.id === "ML1" ? <Badge tone="ok">On TB-ERP</Badge> : m.active ? <Badge tone="warn">Not yet on the system</Badge> : <Badge tone="neutral">Inactive</Badge>) },
              { key: "r", header: "Revenue (30 d)", align: "right", cell: (m) => (m.id === "ML1" ? tk(whole?.revenue ?? 0) : "-") },
              { key: "p", header: "Net profit (30 d)", align: "right", cell: (m) => (m.id === "ML1" ? tk(whole?.net ?? 0) : "-") },
            ]}
          />
          <div className="border-t border-line px-5 py-2 text-xs text-muted">Other mills show figures once they record batches in TB-ERP; each mill is a separate branch in the ledger.</div>
        </Card>
      )}
    </div>
  );
}
function priceOf(db: ReturnType<typeof useDb.getState>, item: string) {
  const vc = db.orders.filter((o) => o.status !== "cancelled" && o.date >= addDays(DEMO_TODAY, -30)).flatMap((o) => o.lines).filter((l) => l.item === item);
  const kgv = vc.reduce((a, l) => a + l.kg, 0);
  return kgv ? vc.reduce((a, l) => a + l.kg * l.rate, 0) / kgv : 0;
}

function Trend({ L }: { L: ReturnType<typeof buildLedger> }) {
  const days = Array.from({ length: 30 }, (_, i) => addDays(DEMO_TODAY, i - 29));
  const daily = days.map((d) => {
    const p = pnl(L, d, d);
    return { d: fmtDay(d), gross: Math.round(p.gross / 1e4) / 100, net: Math.round(p.pat / 1e4) / 100 };
  });
  const months: string[] = [];
  for (let m = GO_LIVE.slice(0, 7); m <= DEMO_TODAY.slice(0, 7); m = addDays(`${m}-28`, 7).slice(0, 7)) months.push(m);
  const monthly = months.map((m) => {
    const p = pnl(L, `${m}-01`, `${m}-31`);
    return { m, p };
  });
  return (
    <div className="space-y-4">
      <Card title="Daily profitability (৳ million, from the books)" subtitle="Gross profit on goods delivered that day; net after that day's overheads (bills like electricity and salary land on the 5th)">
        <div className="h-64">
          <ResponsiveContainer>
            <ComposedChart data={daily} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="d" {...axisProps} interval={3} />
              <YAxis {...axisProps} width={44} />
              <Tooltip content={<ChartTooltip format={(v) => `৳${v}M`} />} cursor={{ fill: "var(--card-3)", opacity: 0.5 }} />
              <ReferenceLine y={0} stroke="var(--axis)" />
              <Bar dataKey="gross" name="Gross profit" fill={SERIES[0]} {...barProps} />
              <Line dataKey="net" name="Net profit" stroke={SERIES[3]} {...lineProps} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <ChartLegend items={[{ label: "Gross profit", color: SERIES[0] }, { label: "Net profit", color: SERIES[3], kind: "line" }]} />
      </Card>
      <Card pad={false} title="Monthly profitability">
        <Table
          rows={monthly}
          rowKey={(x) => x.m}
          cols={[
            { key: "m", header: "Month", cell: (x) => `${monthLabel(x.m)}${x.m === DEMO_TODAY.slice(0, 7) ? " (to date)" : ""}` },
            { key: "r", header: "Revenue", align: "right", cell: (x) => tk(x.p.revenue) },
            { key: "g", header: "Gross profit", align: "right", cell: (x) => tk(x.p.gross) },
            { key: "gm", header: "Gross %", align: "right", cell: (x) => pct((x.p.gross / (x.p.revenue || 1)) * 100) },
            { key: "o", header: "Overheads", align: "right", cell: (x) => tk(x.p.prodOh + x.p.selling + x.p.admin + x.p.finance) },
            { key: "n", header: "Net profit", align: "right", cell: (x) => <b className={x.p.pat >= 0 ? "text-ok" : "text-danger"}>{tk(x.p.pat)}</b> },
          ]}
        />
        <div className="border-t border-line px-5 py-2 text-xs text-muted">Months before go-live ({monthLabel(GO_LIVE.slice(0, 7))}) are in Accounts → Management P&amp;L.</div>
      </Card>
    </div>
  );
}

function BreakEven({ cards, be }: { cards: CostCard[]; be: ReturnType<typeof breakEven> }) {
  const db = useDb();
  const vc = variableCost(cards);
  const from = addDays(DEMO_TODAY, -29);
  const lines = db.orders.filter((o) => o.date >= from && o.challanNo && o.status !== "cancelled").flatMap((o) => o.lines).filter((l) => l.item.startsWith("rice:"));
  const items = [...new Set(lines.map((l) => l.item))].map((item) => {
    const ls = lines.filter((l) => l.item === item);
    const kgv = ls.reduce((a, l) => a + l.kg, 0);
    const price = ls.reduce((a, l) => a + l.kg * l.rate, 0) / kgv;
    const v = vc.get(item) ?? price;
    return { item, kg: kgv, price, v, cm: price - v, cmr: ((price - v) / price) * 100, total: (price - v) * kgv };
  }).sort((a, b) => b.total - a.total);
  const chart = [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5].map((f) => ({ t: Math.round((be.beKg * f) / 1000), revenue: Math.round((be.beKg * f * be.pricePerKg) / 1e5) / 10, cost: Math.round((be.fixed + be.beKg * f * be.varPerKg) / 1e5) / 10 }));
  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-5">
        <Card title="Break-even (last 30 days)" className="xl:col-span-2">
          <KV
            items={[
              ["Fixed costs per month", tk(be.fixed)],
              ["Average rice price", `৳${num(be.pricePerKg, 2)}/kg`],
              ["Variable cost", `৳${num(be.varPerKg, 2)}/kg`],
              ["Contribution", `৳${num(be.cmPerKg, 2)}/kg (${pct(be.cmRatio * 100)})`],
              ["Break-even volume", <b key="b">{tons(be.beKg, 0)} a month · {tons(be.bePerDay, 1)} a working day</b>],
              ["Actual volume", `${tons(be.kg, 0)} a month`],
              ["Margin of safety", <span key="s" className={be.safetyPct >= 0 ? "text-ok" : "text-danger"}>{pct(be.safetyPct, 0)}</span>],
            ]}
          />
          <div className="mt-2 text-xs text-muted">Fixed: salaries, office, licences, CC interest, depreciation and half of maintenance. Variable: paddy net of by-products, power, fuel, labour, packaging.</div>
        </Card>
        <Card title="Revenue vs total cost (৳ million)" className="xl:col-span-3">
          <div className="h-60">
            <ResponsiveContainer>
              <ComposedChart data={chart} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="t" {...axisProps} unit=" t" />
                <YAxis {...axisProps} width={44} />
                <Tooltip content={<ChartTooltip />} />
                <Line dataKey="revenue" name="Revenue" stroke={SERIES[0]} {...lineProps} />
                <Line dataKey="cost" name="Total cost" stroke={SERIES[4]} {...lineProps} />
                <ReferenceLine x={Math.round(be.beKg / 1000)} stroke="var(--axis)" strokeDasharray="4 4" label={{ value: "Break-even", fill: "var(--axis)", fontSize: 11 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <ChartLegend items={[{ label: "Revenue", color: SERIES[0], kind: "line" }, { label: "Total cost", color: SERIES[4], kind: "line" }]} />
        </Card>
      </div>
      <Card pad={false} title="Contribution margin by product (last 30 days)">
        <Table
          rows={items}
          rowKey={(x) => x.item}
          cols={[
            { key: "i", header: "Product", cell: (x) => vName(db, x.item) },
            { key: "k", header: "Sold", align: "right", cell: (x) => tons(x.kg) },
            { key: "p", header: "Price ৳/kg", align: "right", cell: (x) => num(x.price, 2) },
            { key: "v", header: "Variable ৳/kg", align: "right", cell: (x) => num(x.v, 2) },
            { key: "c", header: "Contribution ৳/kg", align: "right", cell: (x) => <b className={x.cm >= 0 ? "text-ok" : "text-danger"}>{num(x.cm, 2)}</b> },
            { key: "r", header: "CM ratio", align: "right", cell: (x) => pct(x.cmr) },
            { key: "t", header: "Total contribution", align: "right", cell: (x) => tk(x.total) },
          ]}
        />
      </Card>
    </div>
  );
}

