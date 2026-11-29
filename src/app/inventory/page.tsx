"use client";

import { AlertTriangle, Bug, Plus, Warehouse } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { SERIES, SegmentedBar } from "@/components/charts";
import { Pills } from "@/components/commercial-ui";
import { Badge, Button, Card, Field, Input, KV, Modal, PageBanner, PageHeader, Progress, Select, Stat, Table, Tabs, Toast } from "@/components/ui";
import { stockSummary } from "@/lib/calc";
import { DEMO_TODAY, KG_PER_MAUND } from "@/lib/config";
import { BYPRODUCT_RATES, itemLabel, itemRate, priceFactor } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { IMG, photoCredit } from "@/lib/images";
import { useDb, useUi } from "@/lib/store";
import type { PestCheck, Process, StockAdjustment } from "@/lib/types";
import { addDays, cn, fmtDate, kg, maund, num, pct, tk, tkShort, tons } from "@/lib/util";
import { COUNT_TOLERANCE_PCT, fifoDeviation, issueProposal, latestPest, lotRows, reconcile, riceByBatch, warehouseAlerts, type LotRow } from "@/lib/warehouse";

type TabId = "overview" | "lots" | "views" | "locations" | "reserve" | "pest" | "counts" | "recon" | "valuation" | "moves";

export default function InventoryPage() {
  const db = useDb();
  const t = useT();
  const [tab, setTab] = useState<TabId>("overview");
  const [trf, setTrf] = useState(false);
  const [lotFor, setLotFor] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);
  const sum = useMemo(() => stockSummary(db), [db]);
  const rows = useMemo(() => lotRows(db), [db]);
  const alerts = useMemo(() => warehouseAlerts(db, rows), [db, rows]);
  const reserved = rows.reduce((a, x) => a + x.reservedKg, 0);

  return (
    <div>
      <PageHeader title={t("Stock & Godowns")} actions={<Button variant="secondary" onClick={() => setTrf(true)}>Godown transfer</Button>} />
      <PageBanner src={IMG.godown} alt="Paddy drying with jute sacks stacked in the godown shed" credit={photoCredit(IMG.godown)} eyebrow={`${db.godowns.length} godowns · ${db.locations.length} silos, bays and stacks`} title={`${tons(sum.paddyKg, 0)} paddy · ${tons(sum.riceKg, 0)} rice in stock`} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Total stock value" value={tkShort(sum.total)} icon={<Warehouse size={16} />} />
        <Stat label="Paddy" value={tons(sum.paddyKg, 0)} sub={`${maund(sum.paddyKg)} · ${rows.length} lots`} />
        <Stat label="Paddy reserved" value={tons(reserved, 0)} sub={`${tons(sum.paddyKg - reserved, 0)} free to issue`} />
        <Stat label="Alerts" value={alerts.length} sub={`${alerts.filter((a) => a.level === "danger").length} need action now`} icon={<AlertTriangle size={16} />} />
      </div>
      <Tabs<TabId>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "overview", label: "Overview & alerts" },
          { id: "lots", label: "Paddy lots" },
          { id: "views", label: "By variety, supplier, batch" },
          { id: "locations", label: "Silos & bins" },
          { id: "reserve", label: "Reservation & issue" },
          { id: "pest", label: "Pest control" },
          { id: "counts", label: `Counts & adjustments${db.adjustments.filter((a) => a.status === "pending").length ? ` (${db.adjustments.filter((a) => a.status === "pending").length})` : ""}` },
          { id: "recon", label: "Daily reconciliation" },
          { id: "valuation", label: "Valuation" },
          { id: "moves", label: "Movements" },
        ]}
      />
      {tab === "overview" && <Overview rows={rows} alerts={alerts} />}
      {tab === "lots" && <Lots rows={rows} onOpen={setLotFor} />}
      {tab === "views" && <Views rows={rows} />}
      {tab === "locations" && <Locations rows={rows} onOpen={setLotFor} />}
      {tab === "reserve" && <Reserve rows={rows} onToast={setToast} />}
      {tab === "pest" && <Pest onToast={setToast} />}
      {tab === "counts" && <Counts rows={rows} onToast={setToast} />}
      {tab === "recon" && <Recon />}
      {tab === "valuation" && <Valuation rows={rows} />}
      {tab === "moves" && <Moves />}
      {lotFor && <LotModal id={lotFor} rows={rows} onClose={() => setLotFor(null)} onToast={setToast} />}
      {trf && <TransferModal onClose={() => setTrf(false)} onDone={() => { setTrf(false); setToast("Stock transferred. Movement logged in both godowns."); }} />}
      <Toast msg={toast} onDone={clearToast} />
    </div>
  );
}

const vName = (db: { varieties: { id: string; name: string }[] }, id: string) => db.varieties.find((v) => v.id === id)?.name ?? id;
function useSupName() {
  const suppliers = useDb((s) => s.suppliers);
  return (id?: string) => (id ? suppliers.find((s) => s.id === id)?.name ?? id : "-");
}
function locCode(db: { locations: { id: string; code: string }[] }, id?: string) {
  return id ? db.locations.find((l) => l.id === id)?.code ?? id : "-";
}

/* ------------------------------------------------------------------ */
function Overview({ rows, alerts }: { rows: LotRow[]; alerts: ReturnType<typeof warehouseAlerts> }) {
  const db = useDb();
  const by: Record<string, number> = {};
  for (const [k, v] of Object.entries(db.stock)) by[k.split("|")[1]] = (by[k.split("|")[1]] ?? 0) + v;
  const since = addDays(DEMO_TODAY, -30);
  const varRows = db.varieties
    .map((v) => {
      const lots = rows.filter((x) => x.l.varietyId === v.id);
      const kgv = by[`paddy:${v.id}`] ?? 0;
      const res = lots.reduce((a, x) => a + x.reservedKg, 0);
      const use = db.batches.filter((b) => b.varietyId === v.id && b.date >= since).reduce((a, b) => a + b.paddyKg, 0) / 30;
      const lv = db.stockLevels.find((x) => x.item === `paddy:${v.id}`);
      return { v, kgv, res, lots: lots.length, cover: use ? kgv / use : null, lv, oldest: lots.reduce((a, x) => Math.max(a, x.age), 0) };
    })
    .filter((x) => x.kgv > 1 || x.lv);
  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-5">
        <Card title={`Alerts (${alerts.length})`} className="xl:col-span-2">
          {alerts.length ? (
            <ul className="max-h-[420px] space-y-1.5 overflow-y-auto pr-1">
              {alerts.map((a, i) => (
                <li key={i} className={cn("flex items-start gap-2 rounded-lg px-2.5 py-1.5 text-[13px]", a.level === "danger" ? "bg-danger-soft text-danger" : "bg-warn-soft text-warn")}>
                  <AlertTriangle size={14} className="mt-0.5 shrink-0" /> <span><span className="font-semibold capitalize">{a.area}:</span> {a.text}</span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="text-sm text-muted">No alerts.</div>
          )}
        </Card>
        <Card title="Warehouse capacity utilisation" className="xl:col-span-3">
          <ul className="space-y-3.5">
            {db.godowns.filter((g) => g.capacityKg).map((g) => {
              const used = Object.entries(db.stock).filter(([k, v]) => k.startsWith(`${g.id}|`) && !k.includes("|bag:") && v > 0).reduce((a, [, v]) => a + v, 0);
              const p = (used / g.capacityKg) * 100;
              return (
                <li key={g.id}>
                  <div className="mb-1 flex justify-between text-sm"><span className="text-ink">{g.id} · {g.name}</span><span className="num text-muted">{tons(used, 0)} / {tons(g.capacityKg, 0)} · {pct(p, 0)}</span></div>
                  <Progress value={p} tone={p > 90 ? "danger" : p > 75 ? "gold" : "brand"} />
                </li>
              );
            })}
          </ul>
        </Card>
      </div>
      <Card pad={false} title="Variety-wise paddy stock">
        <Table
          rows={varRows}
          rowKey={(r) => r.v.id}
          cols={[
            { key: "v", header: "Variety", cell: (r) => r.v.name },
            { key: "k", header: "In stock", align: "right", cell: (r) => tons(r.kgv) },
            { key: "md", header: "Maund", align: "right", cell: (r) => num(r.kgv / KG_PER_MAUND) },
            { key: "r", header: "Reserved", align: "right", cell: (r) => (r.res ? tons(r.res) : "-") },
            { key: "a", header: "Free", align: "right", cell: (r) => tons(r.kgv - r.res) },
            { key: "l", header: "Lots", align: "right", cell: (r) => r.lots },
            { key: "o", header: "Oldest", align: "right", cell: (r) => (r.oldest ? <span className={r.oldest > 45 ? "text-danger" : ""}>{r.oldest} d</span> : "-") },
            { key: "c", header: "Days of milling", align: "right", cell: (r) => (r.cover != null ? num(r.cover, 1) : "-") },
            { key: "mm", header: "Min / max", align: "right", cell: (r) => (r.lv ? `${tons(r.lv.minKg, 0)} / ${tons(r.lv.maxKg, 0)}` : "-") },
            { key: "s", header: "Level", cell: (r) => (!r.lv ? "-" : r.kgv < r.lv.minKg ? <Badge tone="danger">Short</Badge> : r.kgv > r.lv.maxKg ? <Badge tone="warn">Excess</Badge> : <Badge tone="ok">OK</Badge>) },
          ]}
        />
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
function Lots({ rows, onOpen }: { rows: LotRow[]; onOpen: (id: string) => void }) {
  const db = useDb();
  const sName = useSupName();
  const [v, setV] = useState("all");
  const [g, setG] = useState("all");
  const shown = rows.filter((x) => (v === "all" || x.l.varietyId === v) && (g === "all" || x.l.godownId === g)).sort((a, b) => a.l.date.localeCompare(b.l.date));
  return (
    <Card
      pad={false}
      title={`Lot-wise paddy inventory (${shown.length})`}
      subtitle="Oldest first. Click a lot to move, count, reserve or write off."
      actions={
        <>
          <Select value={v} onChange={(e) => setV(e.target.value)} className="!h-8 !w-auto !py-0 text-xs" options={[{ value: "all", label: "All varieties" }, ...db.varieties.map((x) => ({ value: x.id, label: x.name }))]} />
          <Select value={g} onChange={(e) => setG(e.target.value)} className="!h-8 !w-auto !py-0 text-xs" options={[{ value: "all", label: "All godowns" }, ...db.godowns.filter((x) => x.kind === "paddy").map((x) => ({ value: x.id, label: x.name }))]} />
        </>
      }
    >
      <Table
        rows={shown}
        rowKey={(x) => x.l.id}
        onRowClick={(x) => onOpen(x.l.id)}
        pageSize={25}
        cols={[
          { key: "id", header: "Lot", cell: (x) => <div>{x.l.id}<div className="text-[11px] font-normal text-muted">{fmtDate(x.l.date)}</div></div> },
          { key: "v", header: "Variety", cell: (x) => vName(db, x.l.varietyId) },
          { key: "s", header: "Supplier", cell: (x) => <span className="block max-w-[160px] truncate text-xs">{sName(x.supplierId)}</span> },
          { key: "loc", header: "Location", cell: (x) => `${x.l.godownId} · ${locCode(db, x.l.locationId)}` },
          { key: "a", header: "Age", align: "right", cell: (x) => <span className={x.age > 45 ? "font-semibold text-danger" : x.age > 25 ? "text-warn" : ""}>{x.age} d</span> },
          { key: "k", header: "Left", align: "right", cell: (x) => kg(x.l.kgLeft) },
          { key: "r", header: "Reserved", align: "right", cell: (x) => (x.reservedKg ? kg(x.reservedKg) : "-") },
          { key: "m", header: "Moisture in → now", align: "right", cell: (x) => <span className={x.now > 15 ? "text-danger" : ""}>{x.l.moistureIn ?? "-"}% → {x.now}%</span> },
          { key: "ml", header: "Drying loss", align: "right", cell: (x) => (x.moistureLossKg > 1 ? kg(x.moistureLossKg) : "-") },
          { key: "hl", header: "Handling loss", align: "right", cell: (x) => kg(x.handlingLossKg) },
          { key: "f", header: "Use by (FEFO)", cell: (x) => <span className={x.expiry < addDays(DEMO_TODAY, 15) ? "text-danger" : ""}>{fmtDate(x.expiry)}</span> },
          { key: "val", header: "Value", align: "right", cell: (x) => tk(x.value) },
        ]}
      />
    </Card>
  );
}

/* ------------------------------------------------------------------ */
function Views({ rows }: { rows: LotRow[] }) {
  const db = useDb();
  const sName = useSupName();
  const [mode, setMode] = useState<"supplier" | "batch" | "godown">("supplier");
  const bySup = useMemo(() => {
    const m = new Map<string, LotRow[]>();
    for (const x of rows) m.set(x.supplierId ?? "-", [...(m.get(x.supplierId ?? "-") ?? []), x]);
    return [...m.entries()].map(([sid, ls]) => ({ sid, ls, kg: ls.reduce((a, x) => a + x.l.kgLeft, 0), value: ls.reduce((a, x) => a + x.value, 0), oldest: Math.max(...ls.map((x) => x.age)) })).sort((a, b) => b.kg - a.kg);
  }, [rows]);
  const batches = useMemo(() => riceByBatch(db).filter((x) => x.left > 0.5), [db]);
  const recent = db.batches.filter((b) => b.date >= addDays(DEMO_TODAY, -14)).slice().reverse();
  return (
    <div className="space-y-4">
      <Pills value={mode} onChange={setMode} options={[{ id: "supplier", label: "Supplier-wise paddy" }, { id: "batch", label: "Batch-wise" }, { id: "godown", label: "Warehouse-wise" }]} />
      {mode === "supplier" && (
        <Card pad={false} title="Paddy in stock by supplier">
          <Table
            rows={bySup}
            rowKey={(r) => r.sid}
            cols={[
              { key: "s", header: "Supplier", cell: (r) => <span className="block max-w-[260px] truncate">{sName(r.sid)}</span> },
              { key: "l", header: "Lots", align: "right", cell: (r) => r.ls.length },
              { key: "v", header: "Varieties", cell: (r) => [...new Set(r.ls.map((x) => vName(db, x.l.varietyId)))].join(", ") },
              { key: "k", header: "In stock", align: "right", cell: (r) => tons(r.kg) },
              { key: "o", header: "Oldest", align: "right", cell: (r) => `${r.oldest} d` },
              { key: "val", header: "Value at cost", align: "right", cell: (r) => tk(r.value) },
            ]}
          />
        </Card>
      )}
      {mode === "batch" && (
        <>
          <Card pad={false} title="Finished rice in stock by production batch" subtitle="Sales are taken FIFO, so remaining stock is from the latest batches">
            <Table
              rows={batches}
              rowKey={(x) => x.batch.id}
              cols={[
                { key: "b", header: "Batch", cell: (x) => <div>{x.batch.id}<div className="text-[11px] font-normal text-muted">{fmtDate(x.batch.completedAt ?? x.batch.date)}</div></div> },
                { key: "i", header: "Product", cell: (x) => itemLabel(x.item, db.varieties) },
                { key: "p", header: "Produced", align: "right", cell: (x) => kg(x.produced) },
                { key: "l", header: "Still in stock", align: "right", cell: (x) => kg(x.left) },
                { key: "q", header: "QC grade", cell: (x) => db.qc.find((q) => q.refKind === "batch" && q.refId === x.batch.id)?.grade ?? "-" },
              ]}
            />
          </Card>
          <Card pad={false} title="Paddy issued to batches (last 14 days)">
            <Table
              rows={recent}
              rowKey={(b) => b.id}
              cols={[
                { key: "b", header: "Batch", cell: (b) => b.id },
                { key: "d", header: "Date", cell: (b) => fmtDate(b.date) },
                { key: "v", header: "Variety", cell: (b) => `${vName(db, b.varietyId)} ${b.process === "parboiled" ? "siddho" : "atap"}` },
                { key: "k", header: "Paddy", align: "right", cell: (b) => kg(b.paddyKg) },
                { key: "l", header: "Lots issued", cell: (b) => <span className="text-xs">{b.lots.map((x) => x.lotId).join(", ")}</span> },
                { key: "f", header: "FIFO", cell: (b) => (fifoDeviation(db, b) ? <Badge tone="warn">Older lot skipped</Badge> : <Badge tone="ok">FIFO</Badge>) },
              ]}
            />
          </Card>
        </>
      )}
      {mode === "godown" && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {db.godowns.map((g) => {
            const items = Object.entries(db.stock).filter(([k, v]) => k.startsWith(g.id + "|") && Math.abs(v) > 0.5).map(([k, v]) => ({ item: k.split("|")[1], kg: v }));
            return (
              <Card key={g.id} title={`${g.id} · ${g.name}`} actions={<Badge tone={g.kind === "paddy" ? "gold" : g.kind === "rice" ? "brand" : "neutral"}>{g.kind}</Badge>}>
                <ul className="max-h-48 space-y-1 overflow-y-auto text-sm">
                  {g.capacityKg
                    ? items.sort((a, b) => b.kg - a.kg).map((i) => (
                        <li key={i.item} className="flex justify-between"><span className="text-ink">{itemLabel(i.item, db.varieties)}</span><span className="num text-muted">{num(i.kg)} kg</span></li>
                      ))
                    : db.bags.map((b) => (
                        <li key={b.item} className="flex justify-between"><span>{b.label}</span><span className="num text-muted">{num(b.inStock)} pcs</span></li>
                      ))}
                </ul>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
function Locations({ rows, onOpen }: { rows: LotRow[]; onOpen: (id: string) => void }) {
  const db = useDb();
  const pest = latestPest(db.pestChecks);
  const [sel, setSel] = useState<string | null>(null);
  const by: Record<string, number> = {};
  for (const [k, v] of Object.entries(db.stock)) by[k] = v;
  const fillOf = (id: string, godownId: string, forItem: string, code: string) => {
    if (forItem === "paddy") return rows.filter((x) => x.l.locationId === id).reduce((a, x) => a + x.l.kgLeft, 0);
    if (godownId === "G5") return Math.max(0, by[`G5|${code === "BR" ? "broken" : code === "BN" ? "bran" : code === "HK" ? "husk" : "damaged"}`] ?? 0);
    const stacks = db.locations.filter((l) => l.godownId === godownId);
    const total = Object.entries(db.stock).filter(([k, v]) => k.startsWith(`${godownId}|rice:`) && v > 0).reduce((a, [, v]) => a + v, 0);
    return total / stacks.length;
  };
  const lots = sel ? rows.filter((x) => x.l.locationId === sel) : [];
  return (
    <div className="space-y-4">
      {db.godowns.filter((g) => db.locations.some((l) => l.godownId === g.id)).map((g) => (
        <Card key={g.id} title={`${g.id} · ${g.name}`} subtitle={g.kind === "rice" ? "Bagged stacks; quantity shown is the godown total spread over its stacks" : undefined}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
            {db.locations.filter((l) => l.godownId === g.id).map((l) => {
              const f = fillOf(l.id, l.godownId, l.forItem, l.code);
              const p = (f / l.capacityKg) * 100;
              const ls = rows.filter((x) => x.l.locationId === l.id);
              const vs = [...new Set(ls.map((x) => vName(db, x.l.varietyId)))];
              const pc = pest.get(l.id);
              const hot = ls.some((x) => x.now > 15);
              return (
                <button key={l.id} onClick={() => l.forItem === "paddy" && setSel(l.id)} className={cn("relative overflow-hidden rounded-xl border p-2.5 text-left transition", sel === l.id ? "border-brand ring-2 ring-brand/30" : "border-line hover:border-brand/40")}>
                  <div className="absolute inset-x-0 bottom-0 bg-brand-soft" style={{ height: `${Math.min(100, p)}%` }} aria-hidden />
                  <div className="relative">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-ink">{l.code}</span>
                      <span className="text-[10px] uppercase text-muted">{l.kind}</span>
                    </div>
                    <div className="num mt-1 text-xs text-ink">{tons(f, 0)} / {tons(l.capacityKg, 0)}</div>
                    <div className={cn("num text-[11px]", p > 100 ? "font-semibold text-danger" : "text-muted")}>{pct(p, 0)}</div>
                    {vs.length > 0 && <div className="mt-1 truncate text-[11px] text-ink-2">{vs.join(", ")}</div>}
                    <div className="mt-1 flex gap-1">
                      {pc && pc.severity >= 1 && <Badge tone={pc.severity >= 2 ? "danger" : "warn"}>{pc.finding}</Badge>}
                      {hot && <Badge tone="danger">damp</Badge>}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </Card>
      ))}
      {sel && (
        <Card pad={false} title={`Lots in ${locCode(db, sel)}`}>
          <Table
            rows={lots}
            rowKey={(x) => x.l.id}
            onRowClick={(x) => onOpen(x.l.id)}
            empty="Empty"
            cols={[
              { key: "id", header: "Lot", cell: (x) => x.l.id },
              { key: "v", header: "Variety", cell: (x) => vName(db, x.l.varietyId) },
              { key: "d", header: "Received", cell: (x) => fmtDate(x.l.date) },
              { key: "k", header: "Left", align: "right", cell: (x) => kg(x.l.kgLeft) },
              { key: "m", header: "Moisture now", align: "right", cell: (x) => `${x.now}%` },
            ]}
          />
        </Card>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
function Reserve({ rows, onToast }: { rows: LotRow[]; onToast: (m: string) => void }) {
  const db = useDb();
  const role = useUi((s) => s.role);
  const [v, setV] = useState("miniket");
  const [kgv, setKg] = useState(20_000);
  const [policy, setPolicy] = useState<"fifo" | "fefo">("fifo");
  const [process, setProcess] = useState<Process>("parboiled");
  const [shift, setShift] = useState<"A" | "B">("A");
  const proposal = issueProposal(rows, v, kgv, policy);
  const free = rows.filter((x) => x.l.varietyId === v).reduce((a, x) => a + x.availableKg, 0);
  const active = db.reservations.filter((x) => x.status === "active");
  const canIssue = ["owner", "manager", "godown"].includes(role);
  const plans = [...new Set(active.filter((x) => x.purpose === "production").map((x) => x.ref))];
  return (
    <div className="space-y-4">
      <Card title="Allocate paddy to production">
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Field label="Variety"><Select value={v} onChange={(e) => setV(e.target.value)} options={db.varieties.map((x) => ({ value: x.id, label: x.name }))} /></Field>
          <Field label="Quantity (kg)" hint={`${tons(free)} free`}><Input type="number" value={kgv} onChange={(e) => setKg(Number(e.target.value))} /></Field>
          <Field label="Issue rule"><Select value={policy} onChange={(e) => setPolicy(e.target.value as "fifo" | "fefo")} options={[{ value: "fifo", label: "FIFO (oldest first)" }, { value: "fefo", label: "FEFO (spoils soonest first)" }]} /></Field>
          <Field label="Process"><Select value={process} onChange={(e) => setProcess(e.target.value as Process)} options={[{ value: "parboiled", label: "Siddho" }, { value: "atap", label: "Atap" }]} /></Field>
          <Field label="Shift"><Select value={shift} onChange={(e) => setShift(e.target.value as "A" | "B")} options={[{ value: "A", label: "A" }, { value: "B", label: "B" }]} /></Field>
          <div className="flex items-end gap-2">
            <Button variant="secondary" disabled={!proposal.length} onClick={() => { db.reserveLots(proposal, "production", `Plan ${addDays(DEMO_TODAY, 1)} · Shift ${shift} · ${vName(db, v)} ${process === "parboiled" ? "siddho" : "atap"}`); onToast(`${tons(kgv)} reserved for tomorrow's plan.`); }}>Reserve</Button>
            <Button
              disabled={!proposal.length || !canIssue}
              onClick={() => {
                const id = db.createBatch({ varietyId: v, process, paddyKg: kgv, shift, lots: proposal });
                onToast(id ? `Batch ${id} created from ${proposal.length} lots (${policy.toUpperCase()}).` : "Could not issue: stock changed.");
              }}
            >
              Issue now
            </Button>
          </div>
        </div>
        {!proposal.length ? (
          <div className="mt-3 rounded-lg bg-danger-soft p-2.5 text-sm text-danger">Not enough free {vName(db, v)} paddy: {tons(free)} available.</div>
        ) : (
          <div className="mt-4">
            <Table
              rows={proposal.map((p) => ({ ...p, r: rows.find((x) => x.l.id === p.lotId)! }))}
              rowKey={(p) => p.lotId}
              cols={[
                { key: "l", header: "Lot", cell: (p) => p.lotId },
                { key: "loc", header: "Location", cell: (p) => `${p.r.l.godownId} · ${locCode(db, p.r.l.locationId)}` },
                { key: "d", header: "Received", cell: (p) => fmtDate(p.r.l.date) },
                { key: "m", header: "Moisture", align: "right", cell: (p) => `${p.r.now}%` },
                { key: "e", header: "Use by", cell: (p) => fmtDate(p.r.expiry) },
                { key: "k", header: "Issue", align: "right", cell: (p) => <b>{kg(p.kg)}</b> },
              ]}
            />
          </div>
        )}
      </Card>
      {plans.length > 0 && (
        <Card title="Reserved production plans">
          <ul className="space-y-2">
            {plans.map((ref) => {
              const rs = active.filter((x) => x.ref === ref);
              const vid = rs[0].item.split(":")[1];
              const total = rs.reduce((a, x) => a + x.kg, 0);
              return (
                <li key={ref} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line p-2.5 text-sm">
                  <span><b>{ref}</b> · {rs.length} lots · {tons(total)}</span>
                  {canIssue && (
                    <Button size="sm" onClick={() => { const id = db.createBatch({ varietyId: vid, process: ref.includes("atap") ? "atap" : "parboiled", paddyKg: total, shift: ref.includes("Shift B") ? "B" : "A", lots: rs.map((x) => ({ lotId: x.lotId!, kg: x.kg })), reservationRef: ref }); onToast(id ? `Batch ${id} issued from reserved lots.` : "Could not issue: reserved lots changed."); }}>
                      Issue to production
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      <Card pad={false} title={`Active reservations (${active.length})`}>
        <Table
          rows={active}
          rowKey={(x) => x.id}
          cols={[
            { key: "id", header: "No.", cell: (x) => x.id },
            { key: "d", header: "Date", cell: (x) => fmtDate(x.date) },
            { key: "p", header: "For", cell: (x) => <Badge tone={x.purpose === "production" ? "brand" : "gold"}>{x.purpose}</Badge> },
            { key: "r", header: "Reference", cell: (x) => <span className="block max-w-[260px] truncate">{x.ref}</span> },
            { key: "i", header: "Item / lot", cell: (x) => `${itemLabel(x.item, db.varieties)}${x.lotId ? ` · ${x.lotId}` : ""}` },
            { key: "k", header: "Qty", align: "right", cell: (x) => kg(x.kg) },
            { key: "x", header: "", cell: (x) => <Button size="sm" variant="ghost" onClick={() => { db.releaseReservation(x.id); onToast(`${x.id} released.`); }}>Release</Button> },
          ]}
        />
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
function Pest({ onToast }: { onToast: (m: string) => void }) {
  const db = useDb();
  const [draft, setDraft] = useState<Omit<PestCheck, "id"> | null>(null);
  const latest = [...latestPest(db.pestChecks).values()];
  const places = db.locations.filter((l) => l.forItem === "paddy");
  const SEV = ["Clean", "Light", "Moderate", "Heavy"];
  return (
    <div className="space-y-4">
      <Card
        pad={false}
        title="Current status by location"
        actions={<Button size="sm" onClick={() => setDraft({ date: DEMO_TODAY, godownId: places[0].godownId, locationId: places[0].id, inspector: "Monir Hossain", finding: "none", severity: 0, moisture: 13.2, tempC: 29, action: "none", nextDue: addDays(DEMO_TODAY, 7) })}><Bug size={14} /> Record inspection</Button>}
      >
        <Table
          rows={places.map((l) => ({ l, p: latest.find((x) => x.locationId === l.id) }))}
          rowKey={(x) => x.l.id}
          cols={[
            { key: "l", header: "Location", cell: (x) => `${x.l.godownId} · ${x.l.code} (${x.l.kind})` },
            { key: "d", header: "Last inspected", cell: (x) => (x.p ? fmtDate(x.p.date) : <span className="text-danger">Never</span>) },
            { key: "f", header: "Finding", cell: (x) => (x.p ? <span className="capitalize">{x.p.finding}</span> : "-") },
            { key: "s", header: "Severity", cell: (x) => (x.p ? <Badge tone={x.p.severity >= 2 ? "danger" : x.p.severity === 1 ? "warn" : "ok"}>{SEV[x.p.severity]}</Badge> : "-") },
            { key: "m", header: "Moisture / temp", align: "right", cell: (x) => (x.p ? <span className={x.p.moisture > 14.5 ? "text-danger" : ""}>{x.p.moisture}% · {x.p.tempC}°C</span> : "-") },
            { key: "a", header: "Action", cell: (x) => (x.p ? <span className="text-xs capitalize">{x.p.action}{x.p.chemical ? ` · ${x.p.chemical}` : ""}</span> : "-") },
            { key: "n", header: "Next due", cell: (x) => (x.p ? <span className={x.p.nextDue < DEMO_TODAY ? "font-semibold text-danger" : ""}>{fmtDate(x.p.nextDue)}</span> : "-") },
          ]}
        />
      </Card>
      <Card pad={false} title="Inspection & fumigation log">
        <Table
          rows={[...db.pestChecks].reverse().filter((p) => p.severity > 0 || p.date >= addDays(DEMO_TODAY, -7))}
          rowKey={(p) => p.id}
          cols={[
            { key: "d", header: "Date", cell: (p) => fmtDate(p.date) },
            { key: "l", header: "Location", cell: (p) => `${p.godownId} · ${locCode(db, p.locationId)}` },
            { key: "f", header: "Finding", cell: (p) => <span className="capitalize">{p.finding}</span> },
            { key: "s", header: "Severity", align: "right", cell: (p) => p.severity },
            { key: "a", header: "Action", cell: (p) => <span className="capitalize">{p.action}</span> },
            { key: "c", header: "Chemical / note", cell: (p) => <span className="block max-w-[300px] truncate text-xs">{p.chemical ?? p.note ?? ""}</span> },
            { key: "i", header: "Inspector", cell: (p) => <span className="text-xs">{p.inspector}</span> },
          ]}
        />
      </Card>
      {draft && (
        <Modal
          open
          wide
          onClose={() => setDraft(null)}
          title="Pest & storage inspection"
          footer={
            <>
              <Button variant="secondary" onClick={() => setDraft(null)}>Cancel</Button>
              <Button onClick={() => { db.addPestCheck(draft); onToast(draft.severity >= 2 ? "Inspection saved. Owner alerted by SMS." : "Inspection saved."); setDraft(null); }}>Save</Button>
            </>
          }
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Location"><Select value={draft.locationId} onChange={(e) => { const l = places.find((x) => x.id === e.target.value)!; setDraft({ ...draft, locationId: l.id, godownId: l.godownId }); }} options={places.map((l) => ({ value: l.id, label: `${l.godownId} · ${l.code}` }))} /></Field>
            <Field label="Finding"><Select value={draft.finding} onChange={(e) => setDraft({ ...draft, finding: e.target.value as PestCheck["finding"] })} options={["none", "weevil", "moth", "rodent", "mould", "birds"].map((x) => ({ value: x, label: x }))} /></Field>
            <Field label="Severity"><Select value={String(draft.severity)} onChange={(e) => setDraft({ ...draft, severity: Number(e.target.value) as PestCheck["severity"] })} options={SEV.map((s, i) => ({ value: String(i), label: `${i} · ${s}` }))} /></Field>
            <Field label="Grain moisture %" hint="Updates the moisture of every lot here"><Input type="number" step="0.1" value={draft.moisture} onChange={(e) => setDraft({ ...draft, moisture: Number(e.target.value) })} /></Field>
            <Field label="Grain temperature °C"><Input type="number" value={draft.tempC} onChange={(e) => setDraft({ ...draft, tempC: Number(e.target.value) })} /></Field>
            <Field label="Action taken"><Select value={draft.action} onChange={(e) => setDraft({ ...draft, action: e.target.value as PestCheck["action"] })} options={["none", "fumigation", "rodent bait", "aeration", "isolate & dry", "cleaning"].map((x) => ({ value: x, label: x }))} /></Field>
            {draft.action === "fumigation" && <Field label="Chemical & exposure" className="sm:col-span-2"><Input value={draft.chemical ?? ""} onChange={(e) => setDraft({ ...draft, chemical: e.target.value })} placeholder="e.g. Aluminium phosphide 3 g, 72 h sealed" /></Field>}
            <Field label="Next inspection"><Input type="date" value={draft.nextDue} onChange={(e) => setDraft({ ...draft, nextDue: e.target.value })} /></Field>
            <Field label="Note" className="sm:col-span-3"><Input value={draft.note ?? ""} onChange={(e) => setDraft({ ...draft, note: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
function Counts({ rows, onToast }: { rows: LotRow[]; onToast: (m: string) => void }) {
  const db = useDb();
  const [count, setCount] = useState<{ godownId: string; item: string; lotId: string; physical: number; by: string } | null>(null);
  const [adj, setAdj] = useState<{ godownId: string; item: string; lotId: string; kg: number; reason: StockAdjustment["reason"]; note: string } | null>(null);
  const items = (g: string) => Object.entries(db.stock).filter(([k, v]) => k.startsWith(`${g}|`) && v > 0.5 && !k.includes("|bag:")).map(([k, v]) => ({ item: k.split("|")[1], kg: v }));
  const sys = count ? (count.lotId ? db.lots.find((l) => l.id === count.lotId)?.kgLeft ?? 0 : db.stock[`${count.godownId}|${count.item}`] ?? 0) : 0;
  const ADJ_TONE = { pending: "warn", approved: "ok", rejected: "danger" } as const;
  return (
    <div className="space-y-4">
      <Card
        pad={false}
        title="Physical stock verification"
        subtitle={`Variance above ${COUNT_TOLERANCE_PCT}% raises an adjustment for approval`}
        actions={<Button size="sm" onClick={() => { const g = "G1"; const it = items(g)[0]?.item ?? ""; setCount({ godownId: g, item: it, lotId: "", physical: Math.round(db.stock[`${g}|${it}`] ?? 0), by: "Monir Hossain" }); }}><Plus size={14} /> New count</Button>}
      >
        <Table
          rows={db.stockCounts}
          rowKey={(c) => c.id}
          cols={[
            { key: "d", header: "Date", cell: (c) => fmtDate(c.date) },
            { key: "g", header: "Godown", cell: (c) => c.godownId },
            { key: "i", header: "Item", cell: (c) => `${itemLabel(c.item, db.varieties)}${c.lotId ? ` · ${c.lotId}` : ""}` },
            { key: "s", header: "System", align: "right", cell: (c) => kg(c.systemKg) },
            { key: "p", header: "Physical", align: "right", cell: (c) => kg(c.physicalKg) },
            { key: "v", header: "Variance", align: "right", cell: (c) => { const v = c.physicalKg - c.systemKg; const p = c.systemKg ? (v / c.systemKg) * 100 : 0; return <span className={Math.abs(p) > COUNT_TOLERANCE_PCT ? "text-danger" : "text-muted"}>{v > 0 ? "+" : ""}{num(v)} kg ({pct(p, 2)})</span>; } },
            { key: "b", header: "Counted by", cell: (c) => <span className="text-xs">{c.countedBy}</span> },
            { key: "a", header: "Adjustment", cell: (c) => { const a = db.adjustments.find((x) => x.id === c.adjustmentId); return a ? <Badge tone={ADJ_TONE[a.status]}>{a.id} {a.status}</Badge> : "-"; } },
          ]}
        />
      </Card>
      <Card
        pad={false}
        title="Stock adjustments & damaged stock"
        subtitle="Every adjustment needs owner approval before stock changes"
        actions={<Button size="sm" variant="secondary" onClick={() => setAdj({ godownId: "G1", item: "", lotId: rows[0]?.l.id ?? "", kg: -200, reason: "damaged to feed", note: "" })}><Plus size={14} /> New adjustment</Button>}
      >
        <Table
          rows={db.adjustments}
          rowKey={(a) => a.id}
          cols={[
            { key: "id", header: "No.", cell: (a) => <div>{a.id}<div className="text-[11px] font-normal text-muted">{fmtDate(a.date)}</div></div> },
            { key: "i", header: "Item", cell: (a) => `${a.godownId} · ${itemLabel(a.item, db.varieties)}${a.lotId ? ` · ${a.lotId}` : ""}` },
            { key: "r", header: "Reason", cell: (a) => <span className="capitalize">{a.reason}</span> },
            { key: "k", header: "Qty", align: "right", cell: (a) => <span className={a.kg < 0 ? "text-danger" : "text-ok"}>{a.kg > 0 ? "+" : ""}{num(a.kg)} kg</span> },
            { key: "v", header: "Value", align: "right", cell: (a) => tk(a.value) },
            { key: "n", header: "Note", cell: (a) => <span className="block max-w-[260px] truncate text-xs">{a.note}</span> },
            { key: "s", header: "Status", cell: (a) => <Badge tone={ADJ_TONE[a.status]}>{a.status}</Badge> },
          ]}
        />
      </Card>
      {count && (
        <Modal
          open
          onClose={() => setCount(null)}
          title="Physical count"
          footer={
            <>
              <Button variant="secondary" onClick={() => setCount(null)}>Cancel</Button>
              <Button onClick={() => { const r = db.recordCount({ godownId: count.godownId, item: count.lotId ? `paddy:${db.lots.find((l) => l.id === count.lotId)!.varietyId}` : count.item, physicalKg: count.physical, lotId: count.lotId || undefined, countedBy: count.by }); onToast(r.adjustmentId ? `Variance ${pct(r.variancePct, 2)}: adjustment ${r.adjustmentId} raised.` : `Count matches within ${COUNT_TOLERANCE_PCT}%.`); setCount(null); }}>Save count</Button>
            </>
          }
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Godown"><Select value={count.godownId} onChange={(e) => setCount({ ...count, godownId: e.target.value, item: items(e.target.value)[0]?.item ?? "", lotId: "" })} options={db.godowns.filter((g) => g.capacityKg).map((g) => ({ value: g.id, label: g.name }))} /></Field>
            <Field label="Item"><Select value={count.item} onChange={(e) => setCount({ ...count, item: e.target.value, lotId: "" })} options={items(count.godownId).map((x) => ({ value: x.item, label: itemLabel(x.item, db.varieties) }))} /></Field>
            {count.item.startsWith("paddy:") && (
              <Field label="Lot (optional)" className="sm:col-span-2"><Select value={count.lotId} onChange={(e) => setCount({ ...count, lotId: e.target.value })} options={[{ value: "", label: "Whole item in this godown" }, ...rows.filter((x) => x.l.godownId === count.godownId && `paddy:${x.l.varietyId}` === count.item).map((x) => ({ value: x.l.id, label: `${x.l.id} · ${kg(x.l.kgLeft)}` }))]} /></Field>
            )}
            <Field label="Physical quantity (kg)" hint={`System: ${num(sys)} kg`}><Input type="number" value={count.physical} onChange={(e) => setCount({ ...count, physical: Number(e.target.value) })} /></Field>
            <Field label="Counted by"><Input value={count.by} onChange={(e) => setCount({ ...count, by: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
      {adj && (
        <Modal
          open
          onClose={() => setAdj(null)}
          title="Stock adjustment"
          footer={
            <>
              <Button variant="secondary" onClick={() => setAdj(null)}>Cancel</Button>
              <Button
                onClick={() => {
                  const lot = db.lots.find((l) => l.id === adj.lotId);
                  if (!adj.note.trim() || !adj.kg) return onToast("Enter a quantity and a note.");
                  if (lot && -adj.kg > lot.kgLeft) return onToast("More than is left in the lot.");
                  const r = db.requestAdjustment({ godownId: lot?.godownId ?? adj.godownId, item: lot ? `paddy:${lot.varietyId}` : adj.item, lotId: lot?.id, kg: adj.kg, reason: adj.reason, note: adj.note });
                  onToast(r.applied ? `${r.id} posted.` : `${r.id} sent to the owner for approval.`);
                  setAdj(null);
                }}
              >
                Submit
              </Button>
            </>
          }
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Paddy lot" className="sm:col-span-2"><Select value={adj.lotId} onChange={(e) => setAdj({ ...adj, lotId: e.target.value })} options={rows.map((x) => ({ value: x.l.id, label: `${x.l.id} · ${vName(db, x.l.varietyId)} · ${x.l.godownId}-${locCode(db, x.l.locationId)} · ${kg(x.l.kgLeft)}` }))} /></Field>
            <Field label="Reason"><Select value={adj.reason} onChange={(e) => setAdj({ ...adj, reason: e.target.value as StockAdjustment["reason"] })} options={["damaged to feed", "pest damage", "moisture loss", "storage loss", "spillage", "count variance", "other"].map((x) => ({ value: x, label: x }))} /></Field>
            <Field label="Quantity (kg, − for loss)"><Input type="number" value={adj.kg} onChange={(e) => setAdj({ ...adj, kg: Number(e.target.value) })} /></Field>
            <Field label="Note" className="sm:col-span-2"><Input value={adj.note} onChange={(e) => setAdj({ ...adj, note: e.target.value })} placeholder="What happened and who checked it" /></Field>
            {adj.reason === "damaged to feed" && <div className="text-xs text-muted sm:col-span-2">The quantity moves to the damaged-paddy bin in G5 and can be sold as feed at ৳{BYPRODUCT_RATES.damaged}/kg.</div>}
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
function Recon() {
  const db = useDb();
  const [g, setG] = useState("G1");
  const [d, setD] = useState(addDays(DEMO_TODAY, -1));
  const rows = useMemo(() => reconcile(db, g, d), [db, g, d]);
  return (
    <Card
      pad={false}
      title="Daily stock reconciliation"
      subtitle="Opening + received − issued ± adjustments = closing, rebuilt from the movement ledger"
      actions={
        <>
          <Select value={g} onChange={(e) => setG(e.target.value)} className="!h-8 !w-auto !py-0 text-xs" options={db.godowns.filter((x) => x.capacityKg).map((x) => ({ value: x.id, label: x.name }))} />
          <Input type="date" value={d} max={DEMO_TODAY} min={addDays(DEMO_TODAY, -59)} onChange={(e) => setD(e.target.value)} className="!h-8 !w-auto !py-0 text-xs" />
        </>
      }
    >
      <Table
        rows={rows}
        rowKey={(r) => r.item}
        empty="No stock in this godown"
        cols={[
          { key: "i", header: "Item", cell: (r) => itemLabel(r.item, db.varieties) },
          { key: "o", header: "Opening", align: "right", cell: (r) => num(r.opening) },
          { key: "in", header: "Received", align: "right", cell: (r) => (r.inward ? <span className="text-ok">+{num(r.inward)}</span> : "-") },
          { key: "out", header: "Issued", align: "right", cell: (r) => (r.outward ? <span className="text-danger">−{num(r.outward)}</span> : "-") },
          { key: "a", header: "Adjusted", align: "right", cell: (r) => (r.adjust ? num(r.adjust) : "-") },
          { key: "c", header: "Closing", align: "right", cell: (r) => <b>{num(r.closing)}</b> },
          { key: "p", header: "Counted", align: "right", cell: (r) => (r.counted != null ? num(r.counted) : "-") },
          { key: "v", header: "Status", cell: (r) => (r.counted == null ? <span className="text-xs text-muted">Not counted</span> : Math.abs(r.counted - r.closing) / (r.closing || 1) * 100 > COUNT_TOLERANCE_PCT ? <Badge tone="danger">Short {num(r.closing - r.counted)} kg</Badge> : <Badge tone="ok">Matches</Badge>) },
        ]}
      />
    </Card>
  );
}

/* ------------------------------------------------------------------ */
function Valuation({ rows }: { rows: LotRow[] }) {
  const db = useDb();
  const sum = stockSummary(db);
  const f = priceFactor(DEMO_TODAY);
  const paddy = db.varieties
    .map((v) => {
      const ls = rows.filter((x) => x.l.varietyId === v.id);
      const kgv = ls.reduce((a, x) => a + x.l.kgLeft, 0);
      const cost = ls.reduce((a, x) => a + x.value, 0);
      const market = kgv * itemRate(`paddy:${v.id}`, db.varieties, f);
      return { id: `paddy:${v.id}`, label: `${v.name} paddy`, method: "FIFO lot cost", kgv, cost, market };
    })
    .filter((x) => x.kgv > 1);
  const other = Object.entries(sum.by)
    .filter(([item, v]) => v > 1 && !item.startsWith("paddy:") && !item.startsWith("bag:"))
    .map(([item, kgv]) => {
      const rate = item in BYPRODUCT_RATES ? BYPRODUCT_RATES[item as keyof typeof BYPRODUCT_RATES] : itemRate(item, db.varieties, f);
      return { id: item, label: itemLabel(item, db.varieties), method: item.startsWith("rice:") ? "Weighted avg (at market)" : "Net realisable value", kgv, cost: kgv * rate, market: kgv * rate };
    });
  const all = [...paddy, ...other];
  const writeDown = paddy.reduce((a, x) => a + Math.max(0, x.cost - x.market), 0);
  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Stock value mix">
          <SegmentedBar format={tkShort} parts={[{ label: "Paddy (at cost)", value: sum.paddyVal, color: SERIES[0] }, { label: "Finished rice", value: sum.riceVal, color: SERIES[1] }, { label: "By-products", value: sum.byVal, color: SERIES[2] }]} />
        </Card>
        <Card title="Lower of cost and market" className="xl:col-span-2">
          <KV
            items={[
              ["Paddy at cost (FIFO lots)", tk(sum.paddyVal)],
              ["Paddy at today's buying rate", tk(paddy.reduce((a, x) => a + x.market, 0))],
              ["Write-down needed", <span key="w" className={writeDown ? "text-danger" : ""}>{writeDown ? tk(writeDown) : "None"}</span>],
              ["Total stock value", <b key="t">{tk(sum.total)}</b>],
            ]}
          />
        </Card>
      </div>
      <Card pad={false} title="Stock valuation by item">
        <Table
          rows={all}
          rowKey={(r) => r.id}
          pageSize={25}
          cols={[
            { key: "i", header: "Item", cell: (r) => r.label },
            { key: "m", header: "Method", cell: (r) => <span className="text-xs">{r.method}</span> },
            { key: "k", header: "Qty", align: "right", cell: (r) => kg(r.kgv) },
            { key: "c", header: "Book value", align: "right", cell: (r) => tk(r.cost) },
            { key: "r", header: "Rate / kg", align: "right", cell: (r) => `৳${num(r.cost / r.kgv, 2)}` },
            { key: "mk", header: "Market value", align: "right", cell: (r) => tk(r.market) },
            { key: "d", header: "Cost vs market", align: "right", cell: (r) => (r.cost > r.market ? <span className="text-danger">−{tk(r.cost - r.market)}</span> : <span className="text-ok">+{tk(r.market - r.cost)}</span>) },
          ]}
        />
      </Card>
    </div>
  );
}

function Moves() {
  const db = useDb();
  return (
    <Card title="Stock movement ledger" pad={false}>
      <Table
        rows={db.moves.slice().reverse()}
        rowKey={(m) => m.id}
        pageSize={25}
        cols={[
          { key: "d", header: "Date", cell: (m) => fmtDate(m.date) },
          { key: "g", header: "Godown", cell: (m) => m.godownId },
          { key: "i", header: "Item", cell: (m) => itemLabel(m.item, db.varieties) },
          { key: "k", header: "Qty", align: "right", cell: (m) => <span className={m.kg >= 0 ? "text-ok" : "text-danger"}>{m.kg >= 0 ? "+" : ""}{num(m.kg)} kg</span> },
          { key: "r", header: "Ref", cell: (m) => m.ref },
          { key: "n", header: "Note", cell: (m) => <span className="text-muted">{m.note}</span> },
        ]}
      />
    </Card>
  );
}

/* ------------------------------------------------------------------ */
function LotModal({ id, rows, onClose, onToast }: { id: string; rows: LotRow[]; onClose: () => void; onToast: (m: string) => void }) {
  const db = useDb();
  const sName = useSupName();
  const x = rows.find((r) => r.l.id === id);
  const [loc, setLoc] = useState(x?.l.locationId ?? "");
  if (!x) return null;
  const rec = db.receipts.find((r) => r.id === x.l.receiptId);
  const test = db.qc.find((q) => q.refKind === "receipt" && q.refId === x.l.receiptId);
  const used = db.batches.filter((b) => b.lots.some((y) => y.lotId === id));
  const res = db.reservations.filter((r) => r.lotId === id && r.status === "active");
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={`Lot ${id} · ${vName(db, x.l.varietyId)}`}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Select value={loc} onChange={(e) => setLoc(e.target.value)} className="!h-9 !w-auto" options={db.locations.filter((l) => l.forItem === "paddy").map((l) => ({ value: l.id, label: `${l.godownId} · ${l.code}` }))} />
            <Button variant="secondary" disabled={loc === x.l.locationId} onClick={() => { db.moveLot(id, loc); onToast(`Lot moved to ${locCode(db, loc)}.`); onClose(); }}>Move</Button>
          </div>
          <Button variant="ghost" onClick={onClose}>Close</Button>
        </div>
      }
    >
      <div className="grid gap-x-8 md:grid-cols-2">
        <KV
          items={[
            ["Supplier", sName(x.supplierId)],
            ["Receipt / GRN", `${x.l.receiptId}${rec?.grnNo ? ` · ${rec.grnNo}` : ""}`],
            ["Received", `${fmtDate(x.l.date)} (${x.age} days ago)`],
            ["Location", `${x.l.godownId} · ${locCode(db, x.l.locationId)}`],
            ["Received / left", `${kg(x.l.kgIn)} / ${kg(x.l.kgLeft)}`],
            ["Reserved", res.length ? `${kg(x.reservedKg)} for ${res.map((r) => r.ref).join("; ")}` : "-"],
            ["Cost", `৳${num(x.l.costPerKg * KG_PER_MAUND)}/md · ${tk(x.value)}`],
          ]}
        />
        <KV
          items={[
            ["Moisture at purchase", `${x.l.moistureIn ?? "-"}% (weight basis ${x.basis}%)`],
            ["Moisture now", <span key="m" className={x.now > 15 ? "text-danger" : ""}>{x.now}%</span>],
            ["Weight lost to drying", kg(x.moistureLossKg)],
            ["Handling & dust loss", kg(x.handlingLossKg)],
            ["Damaged written off", kg(x.l.damagedKg ?? 0)],
            ["Use by (FEFO)", fmtDate(x.expiry)],
            ["QC grade", test ? `${test.grade ?? "-"} · purity ${test.purity ?? "-"}%` : "-"],
          ]}
        />
      </div>
      {used.length > 0 && <div className="mt-4 text-sm text-muted">Issued to batches: {used.map((b) => `${b.id} (${kg(b.lots.find((y) => y.lotId === id)!.kg)})`).join(", ")}</div>}
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
function TransferModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const db = useDb();
  const [from, setFrom] = useState("G3");
  const [to, setTo] = useState("G4");
  const opts = Object.entries(db.stock).filter(([k, v]) => k.startsWith(from + "|") && v > 100).map(([k, v]) => ({ item: k.split("|")[1], kg: v }));
  const [item, setItem] = useState(opts[0]?.item ?? "");
  const [qty, setQty] = useState(10000);
  const max = opts.find((o) => o.item === item)?.kg ?? 0;
  return (
    <Modal
      open
      onClose={onClose}
      title="Godown transfer"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button disabled={!item || qty <= 0 || qty > max || from === to} onClick={() => { db.transferStock(from, to, item, qty); onDone(); }}>Transfer</Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="From"><Select value={from} onChange={(e) => { setFrom(e.target.value); setItem(""); }} options={db.godowns.filter((g) => g.kind !== "bags").map((g) => ({ value: g.id, label: `${g.id} · ${g.name}` }))} /></Field>
        <Field label="To"><Select value={to} onChange={(e) => setTo(e.target.value)} options={db.godowns.filter((g) => g.kind !== "bags").map((g) => ({ value: g.id, label: `${g.id} · ${g.name}` }))} /></Field>
        <Field label="Item" className="col-span-2"><Select value={item} onChange={(e) => setItem(e.target.value)} options={[{ value: "", label: "Select…" }, ...opts.map((o) => ({ value: o.item, label: `${itemLabel(o.item, db.varieties)} · ${num(o.kg)} kg` }))]} /></Field>
        <Field label="Quantity (kg)" className="col-span-2" hint={item ? `Max ${num(max)} kg` : undefined}><Input type="number" value={qty} onChange={(e) => setQty(Number(e.target.value))} /></Field>
      </div>
    </Modal>
  );
}
