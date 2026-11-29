"use client";

import { ArrowDownLeft, ArrowUpRight, Gauge, Plus, Route, Search, Truck as TruckIcon, Wallet, Weight } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Pills, n } from "@/components/commercial-ui";
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Progress, Select, Stat, Table, Toast, type Col } from "@/components/ui";
import { DEMO_TODAY } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { useDb } from "@/lib/store";
import type { Trip, Truck } from "@/lib/types";
import { addDays, cn, fmtDate, fmtDay, kg, tk, tkShort, tons } from "@/lib/util";

const STATUS_LABEL: Record<Truck["status"], string> = { available: "Available", on_trip: "On trip", service: "In service" };
const STATUS_TONE: Record<Truck["status"], "ok" | "info" | "warn"> = { available: "ok", on_trip: "info", service: "warn" };

export default function TransportPage() {
  const t = useT();
  const trucks = useDb((s) => s.trucks);
  const trips = useDb((s) => s.trips);
  const updateRecord = useDb((s) => s.updateRecord);
  const [dir, setDir] = useState<"all" | Trip["direction"]>("all");
  const [truckFilter, setTruckFilter] = useState("all");
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);

  const weekStart = addDays(DEMO_TODAY, -6);
  const stats = useMemo(() => {
    const wk = trips.filter((x) => x.date >= weekStart && x.date <= DEMO_TODAY);
    const kgv = wk.reduce((a, x) => a + x.kg, 0);
    const freight = wk.reduce((a, x) => a + x.freight, 0);
    const prevStart = addDays(weekStart, -7);
    const prev = trips.filter((x) => x.date >= prevStart && x.date < weekStart);
    const prevKg = prev.reduce((a, x) => a + x.kg, 0);
    const ownedFreight = wk.filter((x) => trucks.find((tr) => tr.id === x.truckId)?.owned).reduce((a, x) => a + x.freight, 0);
    return { trips: wk.length, kg: kgv, freight, perKg: kgv ? freight / kgv : 0, prevTrips: prev.length, prevKg, ownedFreight };
  }, [trips, trucks, weekStart]);

  const perTruck = useMemo(() => {
    const from = addDays(DEMO_TODAY, -13);
    const m = new Map<string, { trips: number; kg: number; freight: number; last?: Trip }>();
    for (const x of trips) {
      if (x.date < from) continue;
      const cur = m.get(x.truckId) ?? { trips: 0, kg: 0, freight: 0 };
      cur.trips++;
      cur.kg += x.kg;
      cur.freight += x.freight;
      if (!cur.last || x.date > cur.last.date) cur.last = x;
      m.set(x.truckId, cur);
    }
    return m;
  }, [trips]);

  const daily = useMemo(() => {
    const out: { day: string; tonnes: number; freight: number }[] = [];
    for (let i = 13; i >= 0; i--) {
      const d = addDays(DEMO_TODAY, -i);
      const ds = trips.filter((x) => x.date === d);
      out.push({ day: fmtDay(d), tonnes: Number((ds.reduce((a, x) => a + x.kg, 0) / 1000).toFixed(1)), freight: ds.reduce((a, x) => a + x.freight, 0) });
    }
    return out;
  }, [trips]);

  const shown = useMemo(() => {
    const qq = q.trim().toLowerCase();
    return [...trips]
      .filter((x) => dir === "all" || x.direction === dir)
      .filter((x) => truckFilter === "all" || x.truckId === truckFilter)
      .filter((x) => !qq || x.to.toLowerCase().includes(qq) || x.from.toLowerCase().includes(qq) || x.ref.toLowerCase().includes(qq))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [trips, dir, truckFilter, q]);

  const truckReg = (id: string) => trucks.find((x) => x.id === id)?.regNo ?? id;

  const cols: Col<Trip>[] = [
    { key: "date", header: t("Date"), cell: (x) => fmtDate(x.date) },
    {
      key: "truck",
      header: t("Truck"),
      cell: (x) => (
        <div>
          <div className="font-medium">{truckReg(x.truckId)}</div>
          <div className="text-xs text-muted">{x.id}</div>
        </div>
      ),
    },
    {
      key: "dir",
      header: t("Direction"),
      cell: (x) =>
        x.direction === "outbound" ? (
          <Badge tone="brand"><ArrowUpRight size={12} /> {t("Outbound")}</Badge>
        ) : (
          <Badge tone="gold"><ArrowDownLeft size={12} /> {t("Inbound")}</Badge>
        ),
    },
    {
      key: "route",
      header: t("Route"),
      cell: (x) => (
        <div className="max-w-[300px]">
          <div className="truncate">{x.from} → {x.to}</div>
        </div>
      ),
    },
    { key: "kg", header: t("Load"), align: "right", cell: (x) => <div><div>{kg(x.kg)}</div><div className="text-xs text-muted">{Math.round(x.kg / 50)} {t("bags")}</div></div> },
    { key: "freight", header: t("Freight"), align: "right", cell: (x) => <span className="font-medium">{tk(x.freight)}</span> },
    { key: "perkg", header: t("৳/kg"), align: "right", cell: (x) => <span className="text-muted">{x.kg ? (x.freight / x.kg).toFixed(2) : "-"}</span> },
    { key: "ref", header: t("Ref"), cell: (x) => <span className="text-xs text-muted">{x.ref}</span> },
  ];

  const kgDelta = stats.prevKg ? ((stats.kg - stats.prevKg) / stats.prevKg) * 100 : 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("Transport")}
        subtitle={t("Own and rental trucks, delivery trips and freight cost")}
        actions={
          <Button onClick={() => setAdding(true)}>
            <Plus size={16} /> {t("New trip")}
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t("Trips this week")} value={stats.trips} sub={`${stats.prevTrips} ${t("previous week")}`} icon={<Route size={16} />} />
        <Stat label={t("Tonnes moved")} value={tons(stats.kg)} sub={<span className={kgDelta >= 0 ? "text-ok" : "text-danger"}>{kgDelta >= 0 ? "+" : ""}{kgDelta.toFixed(0)}% {t("vs last week")}</span>} icon={<Weight size={16} />} tone="info" />
        <Stat label={t("Freight cost")} value={tkShort(stats.freight)} sub={`${t("Own fleet")} ${tkShort(stats.ownedFreight)}`} icon={<Wallet size={16} />} tone="gold" />
        <Stat label={t("Freight per kg")} value={`৳${stats.perKg.toFixed(2)}`} sub={`${tk(stats.perKg * 40)} ${t("per maund")}`} icon={<Gauge size={16} />} tone="ok" />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {trucks.map((tr) => {
          const s = perTruck.get(tr.id);
          const util = s ? (s.kg / (tr.capacityKg * 14)) * 100 : 0;
          return (
            <div key={tr.id} className="rounded-xl border border-line bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <div className={cn("rounded-lg p-2", tr.status === "available" ? "bg-ok-soft text-ok" : tr.status === "on_trip" ? "bg-info-soft text-info" : "bg-warn-soft text-warn")}>
                  <TruckIcon size={18} />
                </div>
                <Badge tone={STATUS_TONE[tr.status]}>{t(STATUS_LABEL[tr.status])}</Badge>
              </div>
              <div className="mt-3 font-semibold text-ink">{tr.regNo}</div>
              <div className="text-xs text-muted">
                {tr.owned ? t("Own truck") : t("Rental")} · {tons(tr.capacityKg, 0)} · {tr.driver}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div>
                  <div className="text-muted">{t("Trips (14d)")}</div>
                  <div className="num font-semibold text-ink">{s?.trips ?? 0}</div>
                </div>
                <div>
                  <div className="text-muted">{t("Moved")}</div>
                  <div className="num font-semibold text-ink">{tons(s?.kg ?? 0)}</div>
                </div>
              </div>
              <div className="mt-2">
                <Progress value={util} tone={util > 60 ? "ok" : "brand"} />
                <div className="mt-1 text-[11px] text-muted">{util.toFixed(0)}% {t("capacity use (1 trip/day)")}</div>
              </div>
              {s?.last && <div className="mt-2 truncate text-[11px] text-muted">{t("Last")}: {fmtDay(s.last.date)} → {s.last.to}</div>}
              <div className="mt-3 flex gap-1">
                {(Object.keys(STATUS_LABEL) as Truck["status"][]).map((st) => (
                  <button
                    key={st}
                    onClick={() => updateRecord("trucks", tr.id, { status: st })}
                    className={cn("flex-1 rounded-md border px-1 py-1 text-[10px] font-medium", tr.status === st ? "border-brand bg-brand-soft text-brand" : "border-line text-muted hover:text-ink")}
                  >
                    {t(STATUS_LABEL[st])}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <Card title={t("Tonnes moved per day (last 14 days)")}>
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={daily} margin={{ left: -10, right: 8, top: 4 }}>
              <CartesianGrid stroke="var(--grid)" vertical={false} />
              <XAxis dataKey="day" tick={{ fontSize: 11, fill: "var(--axis)" }} tickLine={false} axisLine={false} />
              <YAxis tick={{ fontSize: 11, fill: "var(--axis)" }} tickLine={false} axisLine={false} unit=" t" />
              <Tooltip
                contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 10, fontSize: 12.5, boxShadow: "var(--shadow-lg)", padding: "8px 12px" }} labelStyle={{ color: "var(--text)", fontWeight: 600, marginBottom: 4 }} itemStyle={{ color: "var(--text-2)" }} cursor={{ fill: "var(--card-3)", opacity: 0.6 }}
                formatter={(v, name) => (name === "tonnes" ? [`${v} t`, t("Tonnes")] : [tk(Number(v)), t("Freight")])}
              />
              <Bar maxBarSize={24} dataKey="tonnes" fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card pad={false} title={t("Trips")}>
        <div className="flex flex-col gap-3 border-b border-line p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <Pills
              value={dir}
              onChange={setDir}
              options={[
                { id: "all", label: t("All") },
                { id: "outbound", label: t("Outbound") },
                { id: "inbound", label: t("Inbound") },
              ]}
            />
            <Select value={truckFilter} onChange={(e) => setTruckFilter(e.target.value)} className="w-auto py-1 text-xs" options={[{ value: "all", label: t("All trucks") }, ...trucks.map((x) => ({ value: x.id, label: x.regNo }))]} />
          </div>
          <div className="relative w-full lg:w-64">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search route or ref")} className="pl-9" />
          </div>
        </div>
        <Table cols={cols} rows={shown} rowKey={(x) => x.id} maxRows={50} empty={t("No trips")} />
      </Card>

      {adding && (
        <NewTripModal
          onClose={() => setAdding(false)}
          onSaved={(msg) => {
            setAdding(false);
            setToast(msg);
          }}
        />
      )}
      <Toast msg={toast} onDone={clearToast} />
    </div>
  );
}

function NewTripModal({ onClose, onSaved }: { onClose: () => void; onSaved: (msg: string) => void }) {
  const t = useT();
  const trucks = useDb((s) => s.trucks);
  const customers = useDb((s) => s.customers);
  const addRecord = useDb((s) => s.addRecord);
  const updateRecord = useDb((s) => s.updateRecord);
  const firstFree = trucks.find((x) => x.status === "available") ?? trucks[0];
  const [f, setF] = useState({
    truckId: firstFree?.id ?? "",
    direction: "outbound" as Trip["direction"],
    from: "Mill",
    to: "",
    kg: String(firstFree?.capacityKg ?? 10000),
    rate: "0.80",
    ref: "",
    markOnTrip: true,
  });
  const truck = trucks.find((x) => x.id === f.truckId);
  const kgv = n(f.kg);
  const freight = Math.round(kgv * n(f.rate));
  const over = truck ? kgv > truck.capacityKg : false;
  const valid = !!truck && kgv > 0 && f.to.trim().length > 1 && f.from.trim().length > 1;
  const places = useMemo(() => customers.filter((c) => c.type !== "byproduct").map((c) => `${c.name}, ${c.district}`), [customers]);

  const save = () => {
    const id = `TR-${Date.now().toString().slice(-6)}`;
    addRecord("trips", { id, date: DEMO_TODAY, truckId: f.truckId, direction: f.direction, from: f.from.trim(), to: f.to.trim(), kg: kgv, freight, ref: f.ref.trim() || "-" });
    if (f.markOnTrip && truck && truck.status === "available") updateRecord("trucks", truck.id, { status: "on_trip" });
    onSaved(`${t("Trip")} ${id} ${t("logged")}: ${kg(kgv)}, ${t("freight")} ${tk(freight)}`);
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={t("New trip")}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t("Cancel")}</Button>
          <Button onClick={save} disabled={!valid}>
            <Plus size={16} /> {t("Save trip")}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("Truck")} className="sm:col-span-2">
          <Select
            value={f.truckId}
            onChange={(e) => setF((p) => ({ ...p, truckId: e.target.value }))}
            options={trucks.map((x) => ({ value: x.id, label: `${x.regNo} · ${tons(x.capacityKg, 0)} · ${t(STATUS_LABEL[x.status])}` }))}
          />
        </Field>
        <Field label={t("Direction")}>
          <Select
            value={f.direction}
            onChange={(e) => {
              const d = e.target.value as Trip["direction"];
              setF((p) => ({ ...p, direction: d, from: d === "outbound" ? "Mill" : "", to: d === "inbound" ? "Mill" : "" }));
            }}
            options={[
              { value: "outbound", label: t("Outbound (delivery)") },
              { value: "inbound", label: t("Inbound (paddy / bags)") },
            ]}
          />
        </Field>
        <Field label={t("Reference")}>
          <Input value={f.ref} onChange={(e) => setF((p) => ({ ...p, ref: e.target.value }))} placeholder="SO-... / WB-..." />
        </Field>
        <Field label={t("From")}>
          <Input value={f.from} onChange={(e) => setF((p) => ({ ...p, from: e.target.value }))} list="trip-places" />
        </Field>
        <Field label={t("To")}>
          <Input value={f.to} onChange={(e) => setF((p) => ({ ...p, to: e.target.value }))} list="trip-places" placeholder={t("Customer, district")} />
        </Field>
        <datalist id="trip-places">
          {places.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
        <Field label={t("Load (kg)")} hint={over ? <span className="text-danger">{t("Over truck capacity")}</span> : `${Math.round(kgv / 50)} ${t("bags of 50 kg")}`}>
          <Input value={f.kg} onChange={(e) => setF((p) => ({ ...p, kg: e.target.value }))} inputMode="numeric" />
        </Field>
        <Field label={t("Freight rate (৳/kg)")}>
          <Input value={f.rate} onChange={(e) => setF((p) => ({ ...p, rate: e.target.value }))} inputMode="decimal" />
        </Field>
      </div>
      <label className="mt-3 flex items-center gap-2 text-sm text-ink">
        <input type="checkbox" checked={f.markOnTrip} onChange={(e) => setF((p) => ({ ...p, markOnTrip: e.target.checked }))} className="accent-[var(--brand)]" />
        {t("Mark truck as on trip")}
      </label>
      <div className="mt-4 flex items-center justify-between rounded-xl border border-brand/30 bg-brand-soft p-3">
        <span className="text-sm text-ink">{t("Freight")}</span>
        <span className="num text-lg font-semibold text-brand">{tk(freight)}</span>
      </div>
    </Modal>
  );
}
