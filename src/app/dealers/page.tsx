"use client";

import { Check, MapPin, Plus, Store } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTooltip, Legend as ChartLegend, SERIES, axisProps, barProps, gridProps } from "@/components/charts";
import { validPhone } from "@/components/party";
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Progress, Select, Stat, Table, Tabs, Toast } from "@/components/ui";
import { orderKg } from "@/lib/calc";
import { CUSTOMER_TYPE, dealerMonth, dealerScore, dso, isChannel } from "@/lib/commerce";
import { DEMO_TODAY } from "@/lib/config";
import { itemLabel } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { useDb, useUi } from "@/lib/store";
import type { Customer, DealerAgreement, DistReport } from "@/lib/types";
import { addDays, daysBetween, fmtDate, num, pct, tk, tkShort, tons } from "@/lib/util";

type TabId = "overview" | "dealers" | "agreements" | "targets" | "orders" | "allocation" | "distributor" | "performance" | "territory";
const MONTH = DEMO_TODAY.slice(0, 7);
const PREV = (() => { const d = new Date(DEMO_TODAY + "T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); })();

export default function DealersPage() {
  const t = useT();
  const db = useDb();
  const [tab, setTab] = useState<TabId>("overview");
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);
  const dealers = db.customers.filter((c) => isChannel(c));
  const months = dealers.map((c) => dealerMonth(db, c.id, MONTH));
  const withTarget = months.filter((m) => m.target);
  return (
    <div>
      <PageHeader title={t("Dealers & Distribution")} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Dealers & distributors" value={dealers.length} sub={`${dealers.filter((c) => c.type === "distributor").length} distributors · ${db.zones.length} zones`} icon={<Store size={16} />} />
        <Stat label="Channel sales this month" value={tons(months.reduce((a, m) => a + m.riceKg, 0), 0)} sub={tkShort(months.reduce((a, m) => a + m.value, 0))} />
        <Stat label="Target achieved" value={pct(withTarget.reduce((a, m) => a + m.achieve, 0) / (withTarget.length || 1), 0)} sub={`Month to date (day ${Number(DEMO_TODAY.slice(8))})`} />
        <Stat label="Dealer outstanding" value={tkShort(dealers.reduce((a, c) => a + c.receivable, 0))} sub={`${dealers.filter((c) => c.receivable > c.creditLimit).length} over limit`} />
      </div>
      <Tabs<TabId>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "overview", label: "Zones & coverage" },
          { id: "dealers", label: "Dealers" },
          { id: "agreements", label: "Agreements" },
          { id: "targets", label: "Targets & incentives" },
          { id: "orders", label: "Dealer orders" },
          { id: "allocation", label: "Product allocation" },
          { id: "distributor", label: "Distributor stock & sales" },
          { id: "performance", label: "Performance" },
          { id: "territory", label: "Territory analysis" },
        ]}
      />
      {tab === "overview" && <Overview />}
      {tab === "dealers" && <Dealers onToast={setToast} />}
      {tab === "agreements" && <Agreements onToast={setToast} />}
      {tab === "targets" && <Targets onToast={setToast} />}
      {tab === "orders" && <DealerOrders />}
      {tab === "allocation" && <Allocation onToast={setToast} />}
      {tab === "distributor" && <Distributor onToast={setToast} />}
      {tab === "performance" && <Performance />}
      {tab === "territory" && <Territory />}
      <Toast msg={toast} onDone={clearToast} />
    </div>
  );
}

function useSales() {
  const db = useDb();
  return useMemo(() => {
    const cur = addDays(DEMO_TODAY, -29);
    const prev = addDays(DEMO_TODAY, -59);
    const by = new Map<string, { cur: number; prev: number; value: number }>();
    for (const o of db.orders) {
      if (o.status === "cancelled" || o.status === "pending_approval" || o.date < prev) continue;
      const kg = o.lines.filter((l) => l.item.startsWith("rice:")).reduce((a, l) => a + l.kg, 0);
      const x = by.get(o.customerId) ?? { cur: 0, prev: 0, value: 0 };
      if (o.date >= cur) {
        x.cur += kg;
        x.value += o.total;
      } else x.prev += kg;
      by.set(o.customerId, x);
    }
    return by;
  }, [db.orders]);
}

/* ------------------------------------------------------------------ */
function Overview() {
  const db = useDb();
  const sales = useSales();
  const rows = db.zones.map((z) => {
    const cs = db.customers.filter((c) => c.zoneId === z.id);
    const ds = cs.filter((c) => isChannel(c));
    const active = ds.filter((c) => (sales.get(c.id)?.cur ?? 0) > 0);
    const covered = z.districts.filter((d) => ds.some((c) => c.district === d && (sales.get(c.id)?.cur ?? 0) > 0));
    const cur = cs.reduce((a, c) => a + (sales.get(c.id)?.cur ?? 0), 0);
    const prev = cs.reduce((a, c) => a + (sales.get(c.id)?.prev ?? 0), 0);
    return { z, customers: cs.length, dealers: ds.length, active: active.length, covered, cur, prev };
  });
  return (
    <div className="space-y-4">
      <Card pad={false} title="Distribution zones & market coverage" subtitle="A district is covered when a dealer there bought in the last 30 days">
        <Table
          rows={rows}
          rowKey={(r) => r.z.id}
          cols={[
            { key: "z", header: "Zone", cell: (r) => <div>{r.z.name}<div className="text-[11px] font-normal text-muted">{r.z.manager} · price +৳{r.z.priceAdjPerKg}/kg</div></div> },
            { key: "d", header: "Districts", cell: (r) => <div className="flex flex-wrap gap-1">{r.z.districts.map((d) => <Badge key={d} tone={r.covered.includes(d) ? "ok" : "neutral"}>{d}</Badge>)}</div> },
            { key: "c", header: "Coverage", cell: (r) => <div className="w-28"><div className="num mb-1 text-xs">{r.covered.length}/{r.z.districts.length}</div><Progress value={(r.covered.length / r.z.districts.length) * 100} tone={r.covered.length === r.z.districts.length ? "ok" : "gold"} /></div> },
            { key: "dl", header: "Dealers (active)", align: "right", cell: (r) => `${r.dealers} (${r.active})` },
            { key: "cu", header: "Customers", align: "right", cell: (r) => r.customers },
            { key: "s", header: "Rice sold (30 d)", align: "right", cell: (r) => tons(r.cur) },
            { key: "g", header: "vs previous 30 d", align: "right", cell: (r) => (r.prev ? <span className={r.cur >= r.prev ? "text-ok" : "text-danger"}>{r.cur >= r.prev ? "+" : ""}{pct(((r.cur - r.prev) / r.prev) * 100, 0)}</span> : r.cur ? <Badge tone="info">new</Badge> : "-") },
          ]}
        />
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
function Dealers({ onToast }: { onToast: (m: string) => void }) {
  const db = useDb();
  const [d, setD] = useState<{ name: string; type: "dealer" | "distributor"; district: string; phone: string; tradeLicence: string; creditLimit: number; target: number } | null>(null);
  const dealers = db.customers.filter((c) => isChannel(c));
  const districts = db.zones.flatMap((z) => z.districts);
  const register = () => {
    if (!d) return;
    if (!d.name.trim() || !validPhone(d.phone)) return onToast("Enter the name and an 11-digit mobile.");
    const zone = db.zones.find((z) => z.districts.includes(d.district));
    const exclusive = db.agreements2.find((a) => a.exclusive && a.territory === d.district && a.status === "active");
    if (exclusive) return onToast(`${d.district} is an exclusive territory of ${db.customers.find((c) => c.id === exclusive.customerId)?.name}.`);
    const id = `C${String(db.customers.length + 1).padStart(3, "0")}`;
    db.addRecord("customers", { id, name: d.name.trim(), type: d.type, district: d.district, phone: d.phone, creditLimit: d.creditLimit, receivable: 0, zoneId: zone?.id, salesRep: db.salesReps.find((r) => r.zoneId === zone?.id)?.name, tradeLicence: d.tradeLicence || undefined, paymentDays: 21, registeredOn: DEMO_TODAY });
    db.addRecord("agreements2", { id: `DA-${String(db.agreements2.length + 1).padStart(3, "0")}`, customerId: id, from: DEMO_TODAY, to: addDays(DEMO_TODAY, 365), territory: d.district, exclusive: d.type === "distributor", monthlyTargetKg: d.target, commissionPct: d.type === "distributor" ? 0.75 : 0.5, slabs: [{ pct: 90, bonusPerKg: 0.15 }, { pct: 100, bonusPerKg: 0.3 }, { pct: 115, bonusPerKg: 0.5 }], deposit: d.type === "distributor" ? 500_000 : 200_000, status: "active" });
    onToast(`${d.name} registered with territory ${d.district} and a standard agreement.`);
    setD(null);
  };
  return (
    <>
      <Card pad={false} title="Dealers & distributors" actions={<Button size="sm" onClick={() => setD({ name: "", type: "dealer", district: "Chattogram", phone: "", tradeLicence: "", creditLimit: 1_500_000, target: 30_000 })}><Plus size={14} /> Register dealer</Button>}>
        <Table
          rows={dealers}
          rowKey={(c) => c.id}
          cols={[
            { key: "n", header: "Dealer", cell: (c) => <div>{c.name}<div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-normal text-muted">{c.id} <Badge tone={CUSTOMER_TYPE[c.type].tone}>{CUSTOMER_TYPE[c.type].label}</Badge></div></div> },
            { key: "t", header: "Territory", cell: (c) => { const a = db.agreements2.find((x) => x.customerId === c.id && x.status === "active"); return <div className="text-xs"><MapPin size={11} className="mr-1 inline" />{a?.territory ?? c.district}{a?.exclusive ? <Badge tone="gold" className="ml-1">exclusive</Badge> : null}<div className="text-muted">{db.zones.find((z) => z.id === c.zoneId)?.name}</div></div>; } },
            { key: "tg", header: "This month vs target", cell: (c) => { const m = dealerMonth(db, c.id, MONTH); return m.target ? <div className="w-36"><div className="num mb-1 text-xs">{tons(m.riceKg)} / {tons(m.target, 0)}</div><Progress value={m.achieve} tone={m.achieve >= 100 ? "ok" : m.achieve >= 80 ? "gold" : "danger"} /></div> : "-"; } },
            { key: "l", header: "Credit limit", align: "right", cell: (c) => tkShort(c.creditLimit) },
            { key: "o", header: "Outstanding", align: "right", cell: (c) => <span className={c.receivable > c.creditLimit ? "text-danger" : ""}>{tk(c.receivable)}</span> },
            { key: "d", header: "Days out.", align: "right", cell: (c) => num(dso(db, c)) },
          ]}
        />
      </Card>
      {d && (
        <Modal open onClose={() => setD(null)} title="Register dealer / distributor" footer={<><Button variant="secondary" onClick={() => setD(null)}>Cancel</Button><Button onClick={register}>Register</Button></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Business name" className="sm:col-span-2"><Input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} /></Field>
            <Field label="Type"><Select value={d.type} onChange={(e) => setD({ ...d, type: e.target.value as "dealer" | "distributor" })} options={[{ value: "dealer", label: "Dealer" }, { value: "distributor", label: "Distributor (exclusive territory)" }]} /></Field>
            <Field label="Territory (district)"><Select value={d.district} onChange={(e) => setD({ ...d, district: e.target.value })} options={districts.map((x) => ({ value: x, label: x }))} /></Field>
            <Field label="Mobile"><Input value={d.phone} onChange={(e) => setD({ ...d, phone: e.target.value })} /></Field>
            <Field label="Trade licence"><Input value={d.tradeLicence} onChange={(e) => setD({ ...d, tradeLicence: e.target.value })} /></Field>
            <Field label="Credit limit (৳)"><Input type="number" value={d.creditLimit} onChange={(e) => setD({ ...d, creditLimit: Number(e.target.value) })} /></Field>
            <Field label="Monthly target (kg)"><Input type="number" value={d.target} onChange={(e) => setD({ ...d, target: Number(e.target.value) })} /></Field>
          </div>
        </Modal>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
function Agreements({ onToast }: { onToast: (m: string) => void }) {
  const db = useDb();
  const role = useUi((s) => s.role);
  const [edit, setEdit] = useState<DealerAgreement | null>(null);
  const can = role === "owner" || role === "manager";
  return (
    <>
      <Card pad={false} title="Dealer agreements">
        <Table
          rows={db.agreements2}
          rowKey={(a) => a.id}
          onRowClick={can ? (a) => setEdit({ ...a, slabs: a.slabs.map((s) => ({ ...s })) }) : undefined}
          cols={[
            { key: "id", header: "No.", cell: (a) => a.id },
            { key: "c", header: "Dealer", cell: (a) => <span className="block max-w-[220px] truncate">{db.customers.find((c) => c.id === a.customerId)?.name}</span> },
            { key: "t", header: "Territory", cell: (a) => <span>{a.territory}{a.exclusive ? <Badge tone="gold" className="ml-1">exclusive</Badge> : null}</span> },
            { key: "p", header: "Period", cell: (a) => <span className="text-xs">{fmtDate(a.from)} – {fmtDate(a.to)}</span> },
            { key: "tg", header: "Monthly target", align: "right", cell: (a) => tons(a.monthlyTargetKg, 0) },
            { key: "cm", header: "Commission", align: "right", cell: (a) => `${a.commissionPct}%` },
            { key: "sl", header: "Incentive slabs", cell: (a) => <span className="text-xs">{a.slabs.map((s) => `≥${s.pct}%: ৳${s.bonusPerKg}/kg`).join(" · ")}</span> },
            { key: "dp", header: "Security deposit", align: "right", cell: (a) => tk(a.deposit) },
            { key: "lim", header: "Credit limit", align: "right", cell: (a) => tkShort(db.customers.find((c) => c.id === a.customerId)?.creditLimit ?? 0) },
          ]}
        />
      </Card>
      {edit && (
        <Modal
          open
          wide
          onClose={() => setEdit(null)}
          title={`Agreement ${edit.id}`}
          footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button><Button onClick={() => { db.updateRecord("agreements2", edit.id, { ...edit }); onToast("Agreement updated."); setEdit(null); }}>Save</Button></>}
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Territory"><Input value={edit.territory} onChange={(e) => setEdit({ ...edit, territory: e.target.value })} /></Field>
            <Field label="Monthly target (kg)"><Input type="number" value={edit.monthlyTargetKg} onChange={(e) => setEdit({ ...edit, monthlyTargetKg: Number(e.target.value) })} /></Field>
            <Field label="Commission % on collections"><Input type="number" step="0.05" value={edit.commissionPct} onChange={(e) => setEdit({ ...edit, commissionPct: Number(e.target.value) })} /></Field>
            <Field label="Security deposit ৳"><Input type="number" value={edit.deposit} onChange={(e) => setEdit({ ...edit, deposit: Number(e.target.value) })} /></Field>
            <Field label="Valid to"><Input type="date" value={edit.to} onChange={(e) => setEdit({ ...edit, to: e.target.value })} /></Field>
            <label className="flex items-center gap-2 pt-6 text-sm"><input type="checkbox" checked={edit.exclusive} onChange={(e) => setEdit({ ...edit, exclusive: e.target.checked })} /> Exclusive territory</label>
            {edit.slabs.map((s, i) => (
              <div key={i} className="grid grid-cols-2 gap-2 rounded-lg border border-line p-2 sm:col-span-1">
                <Field label={`Slab ${i + 1}: at %`}><Input type="number" value={s.pct} onChange={(e) => setEdit({ ...edit, slabs: edit.slabs.map((x, j) => (j === i ? { ...x, pct: Number(e.target.value) } : x)) })} /></Field>
                <Field label="Bonus ৳/kg"><Input type="number" step="0.05" value={s.bonusPerKg} onChange={(e) => setEdit({ ...edit, slabs: edit.slabs.map((x, j) => (j === i ? { ...x, bonusPerKg: Number(e.target.value) } : x)) })} /></Field>
              </div>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
function Targets({ onToast }: { onToast: (m: string) => void }) {
  const db = useDb();
  const role = useUi((s) => s.role);
  const [month, setMonth] = useState(MONTH);
  const rows = db.agreements2.map((a) => ({ a, c: db.customers.find((c) => c.id === a.customerId)!, m: dealerMonth(db, a.customerId, month) }));
  const settled = (cid: string) => db.settlements.find((s) => s.customerId === cid && s.period === month);
  const canSettle = (role === "owner" || role === "accountant") && month < MONTH;
  return (
    <div className="space-y-4">
      <Card
        pad={false}
        title="Sales targets, incentives & commission"
        subtitle={month === MONTH ? "Month to date; settle after the month closes" : "Closed month: settle to credit the dealer's account"}
        actions={<Select value={month} onChange={(e) => setMonth(e.target.value)} className="!h-8 !w-auto !py-0 text-xs" options={[MONTH, PREV].map((m) => ({ value: m, label: m }))} />}
      >
        <Table
          rows={rows}
          rowKey={(r) => r.a.id}
          cols={[
            { key: "c", header: "Dealer", cell: (r) => <span className="block max-w-[220px] truncate">{r.c?.name}</span> },
            { key: "t", header: "Target", align: "right", cell: (r) => tons(r.m.target, 0) },
            { key: "s", header: "Sold", align: "right", cell: (r) => tons(r.m.riceKg) },
            { key: "a", header: "Achieved", cell: (r) => <div className="w-28"><div className="num mb-1 text-xs">{pct(r.m.achieve, 0)}</div><Progress value={r.m.achieve} tone={r.m.achieve >= 100 ? "ok" : r.m.achieve >= 90 ? "gold" : "danger"} /></div> },
            { key: "sl", header: "Slab reached", cell: (r) => (r.m.slab ? `≥${r.m.slab.pct}% · ৳${r.m.slab.bonusPerKg}/kg` : <span className="text-muted">None</span>) },
            { key: "i", header: "Incentive", align: "right", cell: (r) => tk(r.m.incentive) },
            { key: "cl", header: "Collected", align: "right", cell: (r) => tk(r.m.collected) },
            { key: "cm", header: "Commission", align: "right", cell: (r) => tk(r.m.commission) },
            { key: "tt", header: "Total due", align: "right", cell: (r) => <b>{tk(r.m.incentive + r.m.commission)}</b> },
            { key: "x", header: "", cell: (r) => (settled(r.a.customerId) ? <Badge tone="ok">Settled {settled(r.a.customerId)!.id}</Badge> : canSettle && r.m.incentive + r.m.commission > 0 ? <Button size="sm" onClick={() => { db.settleDealer(r.a.customerId, month, { commission: r.m.commission, incentive: r.m.incentive }); onToast(`${r.c.name}: ${tk(r.m.incentive + r.m.commission)} credited.`); }}>Settle</Button> : null) },
          ]}
        />
      </Card>
      <Card pad={false} title="Dealer settlements">
        <Table rows={db.settlements} rowKey={(s) => s.id} empty="None yet" cols={[{ key: "id", header: "No.", cell: (s) => s.id }, { key: "d", header: "Date", cell: (s) => fmtDate(s.date) }, { key: "c", header: "Dealer", cell: (s) => db.customers.find((c) => c.id === s.customerId)?.name }, { key: "p", header: "Period", cell: (s) => s.period }, { key: "cm", header: "Commission", align: "right", cell: (s) => tk(s.commission) }, { key: "i", header: "Incentive", align: "right", cell: (s) => tk(s.incentive) }, { key: "t", header: "Credited", align: "right", cell: (s) => <b>{tk(s.total)}</b> }]} />
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
function DealerOrders() {
  const db = useDb();
  const rows = db.orders.filter((o) => isChannel(db.customers.find((c) => c.id === o.customerId)) && o.date >= addDays(DEMO_TODAY, -30)).reverse();
  const visitOf = (id: string) => db.gateVisits.find((v) => v.refKind === "order" && v.refId === id);
  const step = (on: boolean, label: string, at?: string) => <span className={`flex items-center gap-1 text-[11px] ${on ? "text-ok" : "text-muted"}`}>{on ? <Check size={12} /> : <span className="h-3 w-3 rounded-full border border-line-strong" />}{label}{at ? ` ${at}` : ""}</span>;
  return (
    <Card pad={false} title="Dealer purchase orders & tracking">
      <Table
        rows={rows}
        rowKey={(o) => o.id}
        pageSize={25}
        cols={[
          { key: "o", header: "Order / dealer PO", cell: (o) => <div>{o.id}<div className="text-[11px] font-normal text-muted">{o.dealerPoNo ?? "Phone order"} · {fmtDate(o.date)}</div></div> },
          { key: "c", header: "Dealer", cell: (o) => <span className="block max-w-[180px] truncate">{db.customers.find((c) => c.id === o.customerId)?.name}</span> },
          { key: "k", header: "Qty", align: "right", cell: (o) => tons(orderKg(o)) },
          { key: "v", header: "Value", align: "right", cell: (o) => tk(o.total) },
          {
            key: "tr",
            header: "Tracking",
            cell: (o) => {
              const v = visitOf(o.id);
              return (
                <div className="flex flex-wrap gap-x-3 gap-y-1">
                  {step(true, "Placed")}
                  {step(o.status !== "pending_approval" && o.status !== "cancelled", "Approved")}
                  {step(!!o.challanNo, "Loaded", v?.check?.at?.slice(11))}
                  {step(v?.status === "exited" || (!!o.challanNo && !v), "Left mill", v?.outAt?.slice(11))}
                  {step(o.status === "invoiced", "Invoiced")}
                  {step(o.paid >= o.total && o.total > 0, "Paid")}
                </div>
              );
            },
          },
          { key: "lt", header: "Age", align: "right", cell: (o) => `${daysBetween(o.date, DEMO_TODAY)} d` },
        ]}
      />
    </Card>
  );
}

/* ------------------------------------------------------------------ */
function Allocation({ onToast }: { onToast: (m: string) => void }) {
  const db = useDb();
  const [d, setD] = useState<{ customerId: string; item: string; kg: number } | null>(null);
  const rows = db.allocations.filter((a) => a.month === MONTH);
  const used = (cid: string, item: string) => db.orders.filter((o) => o.customerId === cid && o.date.startsWith(MONTH) && o.status !== "cancelled").flatMap((o) => o.lines).filter((l) => l.item === item).reduce((a, l) => a + l.kg, 0);
  return (
    <>
      <Card pad={false} title={`Dealer-wise product allocation · ${MONTH}`} subtitle="Scarce aromatic rice is shared out by allocation; orders beyond it are flagged at order entry" actions={<Button size="sm" onClick={() => setD({ customerId: db.customers.find((c) => isChannel(c))!.id, item: "rice:kataribhog:atap", kg: 2000 })}><Plus size={14} /> Allocate</Button>}>
        <Table
          rows={rows}
          rowKey={(a) => a.id}
          cols={[
            { key: "c", header: "Dealer", cell: (a) => db.customers.find((c) => c.id === a.customerId)?.name },
            { key: "i", header: "Product", cell: (a) => itemLabel(a.item, db.varieties) },
            { key: "k", header: "Allocated", align: "right", cell: (a) => `${num(a.kg)} kg` },
            { key: "u", header: "Taken", cell: (a) => { const u = used(a.customerId, a.item); return <div className="w-36"><div className="num mb-1 text-xs">{num(u)} kg</div><Progress value={(u / a.kg) * 100} tone={u > a.kg ? "danger" : "brand"} /></div>; } },
          ]}
        />
      </Card>
      {d && (
        <Modal open onClose={() => setD(null)} title="Allocate product" footer={<><Button variant="secondary" onClick={() => setD(null)}>Cancel</Button><Button onClick={() => { db.addRecord("allocations", { id: `AL-${db.allocations.length + 1}`, month: MONTH, ...d }); onToast("Allocation saved."); setD(null); }}>Save</Button></>}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Dealer"><Select value={d.customerId} onChange={(e) => setD({ ...d, customerId: e.target.value })} options={db.customers.filter((c) => isChannel(c)).map((c) => ({ value: c.id, label: c.name }))} /></Field>
            <Field label="Product"><Select value={d.item} onChange={(e) => setD({ ...d, item: e.target.value })} options={db.setup.riceProducts.filter((p) => p.active).map((p) => ({ value: `rice:${p.varietyId}:${p.process}`, label: itemLabel(`rice:${p.varietyId}:${p.process}`, db.varieties) }))} /></Field>
            <Field label="Quantity kg"><Input type="number" value={d.kg} onChange={(e) => setD({ ...d, kg: Number(e.target.value) })} /></Field>
          </div>
        </Modal>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
function Distributor({ onToast }: { onToast: (m: string) => void }) {
  const db = useDb();
  const dists = db.customers.filter((c) => c.type === "distributor");
  const [sel, setSel] = useState(dists[0]?.id ?? "");
  const [d, setD] = useState<DistReport | null>(null);
  const reps = db.distReports.filter((r) => r.customerId === sel).sort((a, b) => b.weekStart.localeCompare(a.weekStart));
  const items = [...new Set(reps.map((r) => r.item))];
  const latest = items.map((i) => reps.find((r) => r.item === i)!);
  const chart = [...new Set(reps.map((r) => r.weekStart))].sort().map((w) => ({ w: w.slice(5), received: Math.round(reps.filter((r) => r.weekStart === w).reduce((a, r) => a + r.receivedKg, 0) / 1000), sold: Math.round(reps.filter((r) => r.weekStart === w).reduce((a, r) => a + r.soldKg, 0) / 1000) }));
  return (
    <div className="space-y-4">
      <Card
        title="Distributor stock & secondary sales"
        actions={
          <>
            <Select value={sel} onChange={(e) => setSel(e.target.value)} className="!h-8 !w-auto !py-0 text-xs" options={dists.map((c) => ({ value: c.id, label: c.name }))} />
            <Button size="sm" onClick={() => { const l = latest[0]; setD({ id: `DR-${db.distReports.length + 1}`, weekStart: addDays(DEMO_TODAY, -6), customerId: sel, item: l?.item ?? "rice:miniket:parboiled", openingKg: l?.closingKg ?? 0, receivedKg: 0, soldKg: 0, closingKg: l?.closingKg ?? 0, retailers: l?.retailers ?? 40 }); }}><Plus size={14} /> Weekly report</Button>
          </>
        }
      >
        {chart.length ? (
          <>
            <div className="h-56">
              <ResponsiveContainer>
                <BarChart data={chart} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="w" {...axisProps} />
                  <YAxis {...axisProps} width={40} />
                  <Tooltip content={<ChartTooltip format={(v) => `${v} t`} />} cursor={{ fill: "var(--card-3)", opacity: 0.5 }} />
                  <Bar dataKey="received" name="Received from mill" fill={SERIES[0]} {...barProps} />
                  <Bar dataKey="sold" name="Sold to retailers" fill={SERIES[1]} {...barProps} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <ChartLegend items={[{ label: "Received from mill", color: SERIES[0] }, { label: "Sold to retailers", color: SERIES[1] }]} />
          </>
        ) : (
          <div className="text-sm text-muted">No reports yet from this distributor.</div>
        )}
      </Card>
      <Card pad={false} title="Distributor inventory (latest week)">
        <Table
          rows={latest}
          rowKey={(r) => r.item}
          empty="No reports"
          cols={[
            { key: "i", header: "Product", cell: (r) => itemLabel(r.item, db.varieties) },
            { key: "w", header: "Week of", cell: (r) => fmtDate(r.weekStart) },
            { key: "o", header: "Opening", align: "right", cell: (r) => tons(r.openingKg) },
            { key: "rc", header: "Received", align: "right", cell: (r) => tons(r.receivedKg) },
            { key: "s", header: "Sold", align: "right", cell: (r) => tons(r.soldKg) },
            { key: "c", header: "Closing stock", align: "right", cell: (r) => tons(r.closingKg) },
            { key: "st", header: "Sell-through", align: "right", cell: (r) => pct((r.soldKg / Math.max(1, r.openingKg + r.receivedKg)) * 100, 0) },
            { key: "wk", header: "Weeks of cover", align: "right", cell: (r) => (r.soldKg ? <span className={r.closingKg / r.soldKg > 3 ? "text-warn" : ""}>{num(r.closingKg / r.soldKg, 1)}</span> : "-") },
            { key: "rt", header: "Retailers served", align: "right", cell: (r) => r.retailers },
          ]}
        />
      </Card>
      {d && (
        <Modal open onClose={() => setD(null)} title="Distributor weekly report" footer={<><Button variant="secondary" onClick={() => setD(null)}>Cancel</Button><Button onClick={() => { db.addRecord("distReports", { ...d, closingKg: d.openingKg + d.receivedKg - d.soldKg }); onToast("Report saved."); setD(null); }}>Save</Button></>}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Week starting"><Input type="date" value={d.weekStart} onChange={(e) => setD({ ...d, weekStart: e.target.value })} /></Field>
            <Field label="Product" className="sm:col-span-2"><Select value={d.item} onChange={(e) => setD({ ...d, item: e.target.value })} options={db.setup.riceProducts.filter((p) => p.active).map((p) => ({ value: `rice:${p.varietyId}:${p.process}`, label: itemLabel(`rice:${p.varietyId}:${p.process}`, db.varieties) }))} /></Field>
            <Field label="Opening kg"><Input type="number" value={d.openingKg} onChange={(e) => setD({ ...d, openingKg: Number(e.target.value) })} /></Field>
            <Field label="Received kg"><Input type="number" value={d.receivedKg} onChange={(e) => setD({ ...d, receivedKg: Number(e.target.value) })} /></Field>
            <Field label="Sold kg"><Input type="number" value={d.soldKg} onChange={(e) => setD({ ...d, soldKg: Number(e.target.value) })} /></Field>
            <Field label="Retailers served"><Input type="number" value={d.retailers} onChange={(e) => setD({ ...d, retailers: Number(e.target.value) })} /></Field>
            <div className="text-sm sm:col-span-2">Closing stock: <b>{num(d.openingKg + d.receivedKg - d.soldKg)} kg</b></div>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
function Performance() {
  const db = useDb();
  const rows = db.customers
    .filter((c) => isChannel(c))
    .map((c) => {
      const m = dealerMonth(db, c.id, PREV);
      const d = dso(db, c);
      const rets = db.salesReturns.filter((r) => r.customerId === c.id);
      return { c, m, d, rets, score: dealerScore(m, d) };
    })
    .sort((a, b) => b.score - a.score);
  return (
    <div className="space-y-4">
      <Card pad={false} title={`Dealer performance · ${PREV}`} subtitle="Score: 50% target achievement, 35% payment speed, 15% returns">
        <Table
          rows={rows}
          rowKey={(r) => r.c.id}
          cols={[
            { key: "r", header: "#", cell: (r) => rows.indexOf(r) + 1 },
            { key: "c", header: "Dealer", cell: (r) => <span className="block max-w-[220px] truncate">{r.c.name}</span> },
            { key: "s", header: "Score", align: "right", cell: (r) => <b className={r.score >= 80 ? "text-ok" : r.score >= 60 ? "text-warn" : "text-danger"}>{r.score}</b> },
            { key: "a", header: "Target achieved", align: "right", cell: (r) => pct(r.m.achieve, 0) },
            { key: "d", header: "Days outstanding", align: "right", cell: (r) => <span className={r.d > (r.c.paymentDays ?? 21) ? "text-danger" : ""}>{num(r.d)}</span> },
            { key: "o", header: "Orders", align: "right", cell: (r) => r.m.orders },
            { key: "rt", header: "Returns", align: "right", cell: (r) => (r.rets.length ? `${r.rets.length} · ${num(r.rets.reduce((a, x) => a + x.kg, 0))} kg` : "-") },
          ]}
        />
      </Card>
      <Card pad={false} title="Dealer returns">
        <Table rows={db.salesReturns.filter((r) => isChannel(db.customers.find((c) => c.id === r.customerId)))} rowKey={(r) => r.id} empty="No dealer returns" cols={[{ key: "d", header: "Date", cell: (r) => fmtDate(r.date) }, { key: "c", header: "Dealer", cell: (r) => db.customers.find((c) => c.id === r.customerId)?.name }, { key: "i", header: "Item", cell: (r) => itemLabel(r.item, db.varieties) }, { key: "k", header: "Qty", align: "right", cell: (r) => `${num(r.kg)} kg` }, { key: "r", header: "Reason", cell: (r) => <span className="text-xs">{r.reason}</span> }, { key: "a", header: "Credit", align: "right", cell: (r) => tk(r.amount) }]} />
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
function Territory() {
  const db = useDb();
  const sales = useSales();
  const districts = [...new Set(db.customers.map((c) => c.district))];
  const rows = districts
    .map((d) => {
      const cs = db.customers.filter((c) => c.district === d);
      const by = (f: (c: Customer) => boolean) => cs.filter(f).reduce((a, c) => a + (sales.get(c.id)?.cur ?? 0), 0);
      const cur = cs.reduce((a, c) => a + (sales.get(c.id)?.cur ?? 0), 0);
      const prev = cs.reduce((a, c) => a + (sales.get(c.id)?.prev ?? 0), 0);
      return { d, zone: db.zones.find((z) => z.districts.includes(d))?.name ?? "-", customers: cs.length, dealers: cs.filter((c) => isChannel(c)).length, cur, prev, channel: by((c) => isChannel(c)), value: cs.reduce((a, c) => a + (sales.get(c.id)?.value ?? 0), 0) };
    })
    .sort((a, b) => b.cur - a.cur);
  return (
    <div className="space-y-4">
      <Card title="Rice sold by district (30 days, tonnes)">
        <div className="h-64">
          <ResponsiveContainer>
            <BarChart data={rows.map((r) => ({ d: r.d, channel: Math.round(r.channel / 1000), other: Math.round((r.cur - r.channel) / 1000) }))} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="d" {...axisProps} interval={0} angle={-20} textAnchor="end" height={50} />
              <YAxis {...axisProps} width={40} />
              <Tooltip content={<ChartTooltip format={(v) => `${v} t`} />} cursor={{ fill: "var(--card-3)", opacity: 0.5 }} />
              <Bar dataKey="channel" stackId="a" name="Through dealers" fill={SERIES[0]} maxBarSize={28} />
              <Bar dataKey="other" stackId="a" name="Direct" fill={SERIES[2]} maxBarSize={28} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <ChartLegend items={[{ label: "Through dealers", color: SERIES[0] }, { label: "Direct", color: SERIES[2] }]} />
      </Card>
      <Card pad={false} title="Territory-wise sales analysis">
        <Table
          rows={rows}
          rowKey={(r) => r.d}
          cols={[
            { key: "d", header: "District", cell: (r) => r.d },
            { key: "z", header: "Zone", cell: (r) => <span className="text-xs">{r.zone}</span> },
            { key: "c", header: "Customers", align: "right", cell: (r) => r.customers },
            { key: "dl", header: "Dealers", align: "right", cell: (r) => (r.dealers ? r.dealers : <Badge tone="warn">None</Badge>) },
            { key: "s", header: "Rice (30 d)", align: "right", cell: (r) => tons(r.cur) },
            { key: "v", header: "Value", align: "right", cell: (r) => tkShort(r.value) },
            { key: "ch", header: "Via dealers", align: "right", cell: (r) => (r.cur ? pct((r.channel / r.cur) * 100, 0) : "-") },
            { key: "g", header: "vs previous 30 d", align: "right", cell: (r) => (r.prev ? <span className={r.cur >= r.prev ? "text-ok" : "text-danger"}>{r.cur >= r.prev ? "+" : ""}{pct(((r.cur - r.prev) / r.prev) * 100, 0)}</span> : r.cur ? <Badge tone="info">new</Badge> : "-") },
          ]}
        />
      </Card>
    </div>
  );
}
