"use client";

import { Package, Plus, Tag } from "lucide-react";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { Pills } from "@/components/commercial-ui";
import { Barcode } from "@/components/codes";
import { QrCode } from "@/components/gate-ui";
import { PrintSheet } from "@/components/shell";
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Stat, Table, Tabs, Toast } from "@/components/ui";
import { PACK_PREMIUM } from "@/lib/commerce";
import { DEMO_TODAY } from "@/lib/config";
import { itemLabel, itemRate, priceFactor } from "@/lib/domain";
import { BAG_ITEM, BRANDS, PACK_SIZES, TOL_G, brandFor, fgRecon, gtinFor, lotKg } from "@/lib/fg";
import { useT } from "@/lib/i18n";
import { useDb, useUi } from "@/lib/store";
import type { FgLot, OrderLine, Variety } from "@/lib/types";
import { addDays, daysBetween, fmtDate, kg, num, pct, tk, tons } from "@/lib/util";

type TabId = "stock" | "runs" | "release" | "labels" | "repack" | "materials" | "recon";
const STATUS_TONE = { quarantine: "warn", released: "ok", rejected: "danger" } as const;

export default function PackingPage() {
  const t = useT();
  const db = useDb();
  const [tab, setTab] = useState<TabId>("stock");
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);
  const live = db.fgLots.filter((l) => l.bagsLeft > 0 && l.status !== "rejected");
  const q = db.fgLots.filter((l) => l.status === "quarantine" && l.bagsLeft > 0);
  const recon = fgRecon(db);
  const today = db.packRuns.filter((r) => r.date === DEMO_TODAY);
  return (
    <div>
      <PageHeader title={t("Finished Goods & Packing")} actions={<Link href="/bags/" className="text-[13px] font-semibold text-brand hover:underline">Bag stock →</Link>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Packed rice in stock" value={tons(live.reduce((a, l) => a + lotKg(l), 0), 0)} sub={`${num(live.reduce((a, l) => a + l.bagsLeft, 0))} packs · ${live.length} batch lots`} icon={<Package size={16} />} />
        <Stat label="Awaiting release" value={q.length} sub={`${tons(q.reduce((a, l) => a + lotKg(l), 0))} in quarantine`} />
        <Stat label="Loose (unpacked)" value={tons(recon.reduce((a, r) => a + Math.max(0, r.loose), 0))} sub="Ledger minus packed lots" />
        <Stat label="Packed today" value={num(today.reduce((a, r) => a + r.packedBags, 0))} sub={`${today.length} runs · ${today.reduce((a, r) => a + r.weigh.under, 0)} light check-weighs`} />
      </div>
      <Tabs<TabId>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "stock", label: "Finished goods" },
          { id: "runs", label: "Packing runs" },
          { id: "release", label: `Inspection & release${q.length ? ` (${q.length})` : ""}` },
          { id: "labels", label: "Labels & codes" },
          { id: "repack", label: "Repacking" },
          { id: "materials", label: "Packaging materials" },
          { id: "recon", label: "Reconciliation" },
        ]}
      />
      {tab === "stock" && <Stock />}
      {tab === "runs" && <Runs onToast={setToast} />}
      {tab === "release" && <Release onToast={setToast} />}
      {tab === "labels" && <Labels />}
      {tab === "repack" && <RepackTab onToast={setToast} />}
      {tab === "materials" && <Materials />}
      {tab === "recon" && <Recon />}
      <Toast msg={toast} onDone={clearToast} />
    </div>
  );
}

const vName = (db: { varieties: Variety[] }, item: string) => itemLabel(item, db.varieties);

/* ------------------------------------------------------------------ */
function Stock() {
  const db = useDb();
  const [by, setBy] = useState<"product" | "variety" | "grade" | "batch" | "warehouse">("product");
  const lots = db.fgLots.filter((l) => l.bagsLeft > 0 && l.status !== "rejected");
  const group = (key: (l: FgLot) => string, label: (k: string) => string) => {
    const m = new Map<string, FgLot[]>();
    for (const l of lots) m.set(key(l), [...(m.get(key(l)) ?? []), l]);
    return [...m.entries()].map(([k, ls]) => ({ k, label: label(k), lots: ls, kg: ls.reduce((a, l) => a + lotKg(l), 0), bags: ls.reduce((a, l) => a + l.bagsLeft, 0), q: ls.filter((l) => l.status === "quarantine").reduce((a, l) => a + lotKg(l), 0), oldest: ls.reduce((a, l) => (l.mfgDate < a ? l.mfgDate : a), DEMO_TODAY), nearest: ls.reduce((a, l) => (l.bestBefore < a ? l.bestBefore : a), "9999") })).sort((a, b) => b.kg - a.kg);
  };
  const rows =
    by === "product" ? group((l) => `${l.item}|${l.packSize}`, (k) => `${vName(db, k.split("|")[0])} · ${k.split("|")[1]} kg`)
    : by === "variety" ? group((l) => l.item.split(":")[1], (k) => db.varieties.find((v) => v.id === k)?.name ?? k)
    : by === "grade" ? group((l) => l.grade, (k) => `Grade ${k}`)
    : by === "warehouse" ? group((l) => l.godownId, (k) => db.godowns.find((g) => g.id === k)?.name ?? k)
    : group((l) => l.batchId ?? "Opening / repack", (k) => k);
  return (
    <div className="space-y-4">
      <Pills value={by} onChange={setBy} options={[{ id: "product", label: "Product & pack" }, { id: "variety", label: "Variety" }, { id: "grade", label: "Grade" }, { id: "batch", label: "Production batch" }, { id: "warehouse", label: "Warehouse" }]} />
      <Card pad={false} title="Finished rice in stock">
        <Table
          rows={rows}
          rowKey={(r) => r.k}
          pageSize={25}
          cols={[
            { key: "l", header: by === "product" ? "Product" : by[0].toUpperCase() + by.slice(1), cell: (r) => r.label },
            { key: "lots", header: "Lots", align: "right", cell: (r) => r.lots.length },
            { key: "b", header: "Packs", align: "right", cell: (r) => num(r.bags) },
            { key: "k", header: "Quantity", align: "right", cell: (r) => tons(r.kg) },
            { key: "q", header: "In quarantine", align: "right", cell: (r) => (r.q ? <span className="text-warn">{tons(r.q)}</span> : "-") },
            { key: "o", header: "Oldest made", cell: (r) => fmtDate(r.oldest) },
            { key: "bb", header: "Nearest best-before", cell: (r) => <span className={daysBetween(DEMO_TODAY, r.nearest) < 60 ? "text-danger" : ""}>{fmtDate(r.nearest)}</span> },
          ]}
        />
      </Card>
      <Card pad={false} title="Batch lots">
        <Table
          rows={[...lots].sort((a, b) => b.mfgDate.localeCompare(a.mfgDate))}
          rowKey={(l) => l.id}
          pageSize={25}
          cols={[
            { key: "id", header: "Batch no.", cell: (l) => <span className="font-mono text-xs">{l.id}</span> },
            { key: "i", header: "Product", cell: (l) => `${vName(db, l.item)} · ${l.packSize} kg` },
            { key: "br", header: "Brand", cell: (l) => <span className="text-xs">{l.brand}</span> },
            { key: "g", header: "Grade", cell: (l) => l.grade },
            { key: "w", header: "Godown", cell: (l) => l.godownId },
            { key: "m", header: "Made", cell: (l) => fmtDate(l.mfgDate) },
            { key: "bb", header: "Best before", cell: (l) => fmtDate(l.bestBefore) },
            { key: "b", header: "Packs left", align: "right", cell: (l) => `${num(l.bagsLeft)} / ${num(l.bagsIn)}` },
            { key: "s", header: "Status", cell: (l) => <Badge tone={STATUS_TONE[l.status]}>{l.status}</Badge> },
            { key: "src", header: "Source", cell: (l) => <span className="text-xs capitalize">{l.source}</span> },
          ]}
        />
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
function Runs({ onToast }: { onToast: (m: string) => void }) {
  const db = useDb();
  const [d, setD] = useState<{ batchId: string; item: string; packSize: OrderLine["bagSize"]; bags: number; shift: "A" | "B"; operator: string; brand: string } | null>(null);
  const loose = useMemo(() => fgRecon(db).filter((r) => r.godownId === "G3" && r.loose > 50), [db]);
  const recentBatches = db.batches.filter((b) => b.status === "completed" && b.out && b.date >= addDays(DEMO_TODAY, -10)).reverse();
  const looseOf = (item: string) => loose.find((r) => r.item === item)?.loose ?? 0;
  return (
    <>
      <Card
        pad={false}
        title="Packing runs (automatic bagging & check-weigher)"
        subtitle="Each run reads pack counts and 30 check-weighs from the bagging machine"
        actions={<Button size="sm" onClick={() => { const b = recentBatches[0]; const item = b ? `rice:${b.varietyId}:${b.process}` : loose[0]?.item ?? "rice:miniket:parboiled"; setD({ batchId: b?.id ?? "", item, packSize: 50, bags: Math.max(1, Math.min(200, Math.floor(looseOf(item) / 50))), shift: "A", operator: "Kabir (packing)", brand: brandFor(item, 50) }); }}><Plus size={14} /> New packing run</Button>}
      >
        <Table
          rows={db.packRuns.slice(0, 120)}
          rowKey={(r) => r.id}
          pageSize={25}
          cols={[
            { key: "id", header: "Run", cell: (r) => <div>{r.id}<div className="text-[11px] font-normal text-muted">{fmtDate(r.date)} · Shift {r.shift}</div></div> },
            { key: "p", header: "Product", cell: (r) => <div className="text-xs">{vName(db, r.item)} · {r.packSize} kg<div className="text-muted">{r.batchId ?? "-"} → <span className="font-mono">{r.lotId}</span></div></div> },
            { key: "m", header: "Machine", cell: (r) => <span className="text-xs">{r.machine}</span> },
            { key: "b", header: "Packed", align: "right", cell: (r) => `${num(r.packedBags)} / ${num(r.targetBags)}` },
            { key: "rj", header: "Rejects", align: "right", cell: (r) => r.rejectBags },
            { key: "w", header: "Mean (target)", align: "right", cell: (r) => <span>{num(r.weigh.meanG)} g <span className="text-[11px] text-muted">({num(r.packSize * 1000)})</span></span> },
            { key: "sd", header: "Spread", align: "right", cell: (r) => `±${num(r.weigh.sdG)} g` },
            { key: "u", header: "Light / heavy", align: "right", cell: (r) => <span className={r.weigh.under ? "font-semibold text-danger" : ""}>{r.weigh.under} / {r.weigh.over}</span> },
            { key: "q", header: "Pack QC", cell: (r) => (r.sealOk && r.printOk ? <Badge tone="ok">Seal & print OK</Badge> : <Badge tone="danger">{!r.sealOk ? "Seal fault" : "Print fault"}</Badge>) },
          ]}
        />
      </Card>
      {d && (
        <Modal
          open
          onClose={() => setD(null)}
          title="New packing run"
          footer={<><Button variant="secondary" onClick={() => setD(null)}>Cancel</Button><Button onClick={() => { const r = db.packRun(d); onToast(r.msg); if (r.ok) setD(null); }}>Start & read machine</Button></>}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="From production batch" className="sm:col-span-2">
              <Select value={d.batchId} onChange={(e) => { const b = db.batches.find((x) => x.id === e.target.value); const item = b ? `rice:${b.varietyId}:${b.process}` : d.item; setD({ ...d, batchId: e.target.value, item, brand: brandFor(item, d.packSize) }); }} options={[{ value: "", label: "Loose stock (no batch)" }, ...recentBatches.map((b) => ({ value: b.id, label: `${b.id} · ${vName(db, `rice:${b.varietyId}:${b.process}`)} · ${tons(b.out!.rice)}` }))]} />
            </Field>
            {!d.batchId && <Field label="Product" className="sm:col-span-2"><Select value={d.item} onChange={(e) => setD({ ...d, item: e.target.value })} options={loose.map((r) => ({ value: r.item, label: `${vName(db, r.item)} · ${tons(r.loose)} loose` }))} /></Field>}
            <Field label="Pack size"><Select value={String(d.packSize)} onChange={(e) => { const s = Number(e.target.value) as OrderLine["bagSize"]; setD({ ...d, packSize: s, brand: brandFor(d.item, s) }); }} options={PACK_SIZES.map((s) => ({ value: String(s), label: `${s} kg` }))} /></Field>
            <Field label="Number of packs" hint={`Loose ${d.item.split(":")[1]} in G3: ${num(looseOf(d.item))} kg`}><Input type="number" value={d.bags} onChange={(e) => setD({ ...d, bags: Number(e.target.value) })} /></Field>
            <Field label="Brand"><Select value={d.brand} onChange={(e) => setD({ ...d, brand: e.target.value })} options={BRANDS.map((b) => ({ value: b, label: b }))} /></Field>
            <Field label="Shift"><Select value={d.shift} onChange={(e) => setD({ ...d, shift: e.target.value as "A" | "B" })} options={[{ value: "A", label: "A" }, { value: "B", label: "B" }]} /></Field>
            <Field label="Operator" className="sm:col-span-2"><Input value={d.operator} onChange={(e) => setD({ ...d, operator: e.target.value })} /></Field>
            <div className="text-xs text-muted sm:col-span-2">Uses {num(d.bags)} × {db.bags.find((b) => b.item === BAG_ITEM[d.packSize])?.label ?? BAG_ITEM[d.packSize]} (in store: {num(db.bags.find((b) => b.item === BAG_ITEM[d.packSize])?.inStock ?? 0)}). Underweight below {num(d.packSize * 1000 - TOL_G[d.packSize])} g.</div>
          </div>
        </Modal>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
function Release({ onToast }: { onToast: (m: string) => void }) {
  const db = useDb();
  const role = useUi((s) => s.role);
  const [insp, setInsp] = useState<{ lot: FgLot; moisture: number; broken: number; sealOk: boolean; labelOk: boolean; note: string } | null>(null);
  const q = db.fgLots.filter((l) => l.status === "quarantine" && l.bagsLeft > 0);
  const canRelease = ["owner", "manager", "qc"].includes(role);
  const run = (l: FgLot) => db.packRuns.find((r) => r.id === l.packRunId);
  return (
    <>
      <Card pad={false} title="Finished goods awaiting inspection & release" subtitle="Nothing is sold until it is inspected and released">
        <Table
          rows={q}
          rowKey={(l) => l.id}
          empty="Nothing in quarantine"
          cols={[
            { key: "id", header: "Batch no.", cell: (l) => <span className="font-mono text-xs">{l.id}</span> },
            { key: "i", header: "Product", cell: (l) => `${vName(db, l.item)} · ${num(l.bagsLeft)} × ${l.packSize} kg` },
            { key: "src", header: "Source", cell: (l) => <span className="capitalize">{l.source}</span> },
            { key: "w", header: "Check-weigh", cell: (l) => { const r = run(l); return r ? <span className={r.weigh.under ? "text-danger" : ""}>{r.weigh.under} light of {r.weigh.n}</span> : "-"; } },
            { key: "in", header: "Inspection", cell: (l) => (l.inspection ? <Badge tone={l.inspection.sealOk && l.inspection.labelOk ? "ok" : "danger"}>{l.inspection.sealOk && l.inspection.labelOk ? "Passed" : "Failed"}</Badge> : <Badge tone="warn">Not inspected</Badge>) },
            {
              key: "x",
              header: "",
              cell: (l) => (
                <div className="flex justify-end gap-1.5">
                  <Button size="sm" variant="secondary" onClick={() => { const t = l.batchId ? db.qc.find((x) => x.refKind === "batch" && x.refId === l.batchId) : undefined; setInsp({ lot: l, moisture: t?.moisture ?? 13, broken: t?.broken ?? 4, sealOk: true, labelOk: true, note: "" }); }}>Inspect</Button>
                  {canRelease && l.inspection && (
                    <>
                      <Button size="sm" disabled={!(l.inspection.sealOk && l.inspection.labelOk) || (run(l)?.weigh.under ?? 0) > 3} onClick={() => { db.releaseLot(l.id, true); onToast(`${l.id} released for sale.`); }}>Release</Button>
                      <Button size="sm" variant="ghost" onClick={() => { db.releaseLot(l.id, false); onToast(`${l.id} rejected: repack it.`); }}>Reject</Button>
                    </>
                  )}
                </div>
              ),
            },
          ]}
        />
      </Card>
      {insp && (
        <Modal open onClose={() => setInsp(null)} title={`Inspect ${insp.lot.id}`} footer={<><Button variant="secondary" onClick={() => setInsp(null)}>Cancel</Button><Button onClick={() => { db.inspectLot(insp.lot.id, { moisture: insp.moisture, broken: insp.broken, sealOk: insp.sealOk, labelOk: insp.labelOk, note: insp.note || undefined }); onToast("Inspection recorded."); setInsp(null); }}>Save</Button></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Moisture % (sample)"><Input type="number" step="0.1" value={insp.moisture} onChange={(e) => setInsp({ ...insp, moisture: Number(e.target.value) })} /></Field>
            <Field label="Broken % (sample)"><Input type="number" step="0.1" value={insp.broken} onChange={(e) => setInsp({ ...insp, broken: Number(e.target.value) })} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={insp.sealOk} onChange={(e) => setInsp({ ...insp, sealOk: e.target.checked })} /> Seals / stitching intact</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={insp.labelOk} onChange={(e) => setInsp({ ...insp, labelOk: e.target.checked })} /> Label, batch no. and dates legible</label>
            <Field label="Note" className="sm:col-span-2"><Input value={insp.note} onChange={(e) => setInsp({ ...insp, note: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
function Labels() {
  const db = useDb();
  const lots = db.fgLots.filter((l) => l.bagsLeft > 0 && l.status !== "rejected");
  const [sel, setSel] = useState(lots.find((l) => l.packSize <= 5)?.id ?? lots[0]?.id ?? "");
  const lot = db.fgLots.find((l) => l.id === sel);
  const tpl = lot ? db.labels.find((t) => t.brand === lot.brand && t.packSizes.includes(lot.packSize)) ?? db.labels[0] : undefined;
  const gtin = lot ? gtinFor(db.varieties, lot.item, lot.packSize) : "";
  const mrp = lot ? Math.round((itemRate(lot.item, db.varieties, priceFactor(DEMO_TODAY)) + (PACK_PREMIUM[lot.packSize] ?? 0) + 4) * lot.packSize) : 0;
  return (
    <div className="grid gap-4 xl:grid-cols-5">
      <Card pad={false} title="Brands & label templates" className="xl:col-span-2">
        <Table
          rows={db.labels}
          rowKey={(t) => t.id}
          cols={[
            { key: "b", header: "Brand", cell: (t) => <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: t.color }} />{t.brand}</span> },
            { key: "n", header: "Template", cell: (t) => <span className="text-xs">{t.name}</span> },
            { key: "p", header: "Packs", cell: (t) => t.packSizes.map((s) => `${s} kg`).join(", ") },
            { key: "l", header: "Language", cell: (t) => (t.lang === "both" ? "Bangla + English" : t.lang === "bn" ? "Bangla" : "English") },
            { key: "m", header: "MRP", cell: (t) => (t.showMrp ? "Printed" : "-") },
          ]}
        />
      </Card>
      <Card title="Label preview" className="xl:col-span-3" actions={<Select value={sel} onChange={(e) => setSel(e.target.value)} className="!h-8 !w-auto !py-0 text-xs" options={lots.slice(0, 80).map((l) => ({ value: l.id, label: `${l.id} · ${l.packSize} kg` }))} />}>
        {lot && tpl && (
          <PrintSheet>
            <div className="mx-auto max-w-md rounded-lg border-2 p-4" style={{ borderColor: tpl.color }}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-lg font-bold" style={{ color: tpl.color }}>{lot.brand}</div>
                  <div className="text-sm font-semibold">{vName(db, lot.item)}</div>
                  {tpl.lang !== "en" && <div className="text-sm">{db.varieties.find((v) => v.id === lot.item.split(":")[1])?.nameBn} {lot.item.endsWith("parboiled") ? "সিদ্ধ চাল" : "আতপ চাল"}</div>}
                </div>
                <div className="text-right"><div className="text-2xl font-bold">{lot.packSize} kg</div><div className="text-[10px]">Net weight / নিট ওজন</div></div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-x-4 text-[11px]">
                <div>Batch: <b className="font-mono">{lot.id}</b></div>
                <div>Grade: <b>{lot.grade}</b></div>
                <div>Mfg: <b>{fmtDate(lot.mfgDate)}</b></div>
                <div>Best before: <b>{fmtDate(lot.bestBefore)}</b></div>
                {tpl.showMrp && <div className="col-span-2">MRP: <b>{tk(mrp)}</b> (incl. all charges)</div>}
              </div>
              <div className="mt-3 flex items-end justify-between">
                <Barcode code={gtin} />
                <QrCode text={`TBERP-FG|${lot.id}|${lot.item}|${lot.packSize}|${lot.mfgDate}|${lot.bestBefore}`} size={72} />
              </div>
              <div className="mt-2 text-[9px] text-gray-500">Karnaphuli Auto Rice Mills Ltd., Kalurghat, Chattogram · Store in a cool, dry place</div>
            </div>
          </PrintSheet>
        )}
        <div className="mt-2 flex items-center gap-1.5 text-xs text-muted"><Tag size={12} /> Barcode is an internal EAN-13 (prefix 2, in-store use). Register a GS1 company prefix before supermarket listing.</div>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
function RepackTab({ onToast }: { onToast: (m: string) => void }) {
  const db = useDb();
  const src = db.fgLots.filter((l) => l.bagsLeft > 0 && (l.status === "released" || l.status === "rejected"));
  const [d, setD] = useState<{ fromLotId: string; fromBags: number; toPackSize: OrderLine["bagSize"]; reason: string } | null>(null);
  const from = d && db.fgLots.find((l) => l.id === d.fromLotId);
  return (
    <>
      <Card pad={false} title="Repacking" actions={<Button size="sm" onClick={() => setD({ fromLotId: src.find((l) => l.packSize === 50)?.id ?? src[0]?.id ?? "", fromBags: 10, toPackSize: 5, reason: "" })}><Plus size={14} /> Repack</Button>}>
        <Table
          rows={db.repacks}
          rowKey={(r) => r.id}
          empty="No repacking"
          cols={[
            { key: "id", header: "No.", cell: (r) => <div>{r.id}<div className="text-[11px] font-normal text-muted">{fmtDate(r.date)}</div></div> },
            { key: "f", header: "From", cell: (r) => <span className="font-mono text-xs">{r.fromLotId} ({r.fromBags} packs)</span> },
            { key: "t", header: "To", cell: (r) => <span className="font-mono text-xs">{r.newLotId} ({r.toBags} × {r.toPackSize} kg)</span> },
            { key: "l", header: "Loss", align: "right", cell: (r) => kg(r.lossKg) },
            { key: "w", header: "Reason", cell: (r) => <span className="text-xs">{r.reason}</span> },
          ]}
        />
      </Card>
      {d && from && (
        <Modal open onClose={() => setD(null)} title="Repack finished goods" footer={<><Button variant="secondary" onClick={() => setD(null)}>Cancel</Button><Button onClick={() => { if (!d.reason.trim()) return onToast("Give a reason."); const id = db.repackLot(d); onToast(id ? `${id}: new lot is in quarantine for inspection.` : "Not enough packs in that lot."); if (id) setD(null); }}>Repack</Button></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="From lot" className="sm:col-span-2"><Select value={d.fromLotId} onChange={(e) => setD({ ...d, fromLotId: e.target.value })} options={src.map((l) => ({ value: l.id, label: `${l.id} · ${l.bagsLeft} × ${l.packSize} kg${l.status === "rejected" ? " (rejected)" : ""}` }))} /></Field>
            <Field label="Packs to open" hint={`${num(d.fromBags * from.packSize)} kg`}><Input type="number" value={d.fromBags} onChange={(e) => setD({ ...d, fromBags: Number(e.target.value) })} /></Field>
            <Field label="Into pack size" hint={`≈ ${num(Math.floor((d.fromBags * from.packSize * 0.995) / d.toPackSize))} packs, 0.5% loss`}><Select value={String(d.toPackSize)} onChange={(e) => setD({ ...d, toPackSize: Number(e.target.value) as OrderLine["bagSize"] })} options={PACK_SIZES.map((s) => ({ value: String(s), label: `${s} kg` }))} /></Field>
            <Field label="Reason" className="sm:col-span-2"><Input value={d.reason} onChange={(e) => setD({ ...d, reason: e.target.value })} placeholder="Retail demand, torn bags, returned stock…" /></Field>
          </div>
        </Modal>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
function Materials() {
  const db = useDb();
  const since = addDays(DEMO_TODAY, -7);
  const used: Record<string, number> = {};
  for (const r of db.packRuns.filter((x) => x.date >= since)) used[r.bagItem] = (used[r.bagItem] ?? 0) + r.packedBags + r.rejectBags;
  return (
    <div className="space-y-4">
      <Card pad={false} title="Pack sizes (from Master Data)" actions={<Link href="/setup/#packaging" className="text-xs font-semibold text-brand hover:underline">Edit in setup →</Link>}>
        <Table
          rows={db.setup.packaging.filter((p) => p.sizeKg > 0)}
          rowKey={(p) => p.id}
          cols={[
            { key: "n", header: "Packaging", cell: (p) => p.name },
            { key: "s", header: "Net", align: "right", cell: (p) => `${p.sizeKg} kg` },
            { key: "m", header: "Material", cell: (p) => <span className="capitalize">{p.material}</span> },
            { key: "t", header: "Tare", align: "right", cell: (p) => `${p.tareG} g` },
            { key: "tol", header: "Allowed shortfall", align: "right", cell: (p) => (TOL_G[p.sizeKg] ? `${TOL_G[p.sizeKg]} g` : "-") },
            { key: "c", header: "Cost / pack", align: "right", cell: (p) => tk(p.unitCost) },
            { key: "a", header: "Status", cell: (p) => <Badge tone={p.active ? "ok" : "neutral"}>{p.active ? "Active" : "Off"}</Badge> },
          ]}
        />
      </Card>
      <Card pad={false} title="Bags, sacks & pouches">
        <Table
          rows={db.bags}
          rowKey={(b) => b.item}
          cols={[
            { key: "n", header: "Item", cell: (b) => b.label },
            { key: "s", header: "In store", align: "right", cell: (b) => <span className={b.min && b.inStock < b.min ? "font-semibold text-danger" : ""}>{num(b.inStock)}</span> },
            { key: "m", header: "Minimum", align: "right", cell: (b) => num(b.min) },
            { key: "u", header: "Used (7 d)", align: "right", cell: (b) => num(used[b.item] ?? 0) },
            { key: "c", header: "Days of cover", align: "right", cell: (b) => (used[b.item] ? num(b.inStock / (used[b.item] / 7)) : "-") },
            { key: "d", header: "With dealers", align: "right", cell: (b) => (b.withDealers ? num(b.withDealers) : "-") },
            { key: "v", header: "Value", align: "right", cell: (b) => tk(b.inStock * b.rate) },
          ]}
        />
      </Card>
    </div>
  );
}

function Recon() {
  const db = useDb();
  const rows = fgRecon(db);
  const since = addDays(DEMO_TODAY, -7);
  const runs = db.packRuns.filter((r) => r.date >= since);
  return (
    <div className="space-y-4">
      <Card pad={false} title="Finished goods reconciliation" subtitle="Stock ledger against packed batch lots. Small loose balances are partial bags; large ones need a count.">
        <Table
          rows={rows}
          rowKey={(r) => `${r.godownId}-${r.item}`}
          pageSize={25}
          cols={[
            { key: "i", header: "Product", cell: (r) => vName(db, r.item) },
            { key: "g", header: "Godown", cell: (r) => r.godownId },
            { key: "l", header: "Ledger", align: "right", cell: (r) => kg(r.ledger) },
            { key: "p", header: "Packed (released)", align: "right", cell: (r) => kg(r.packed) },
            { key: "q", header: "Quarantine", align: "right", cell: (r) => (r.quarantine ? kg(r.quarantine) : "-") },
            { key: "lo", header: "Loose / difference", align: "right", cell: (r) => <span className={Math.abs(r.loose) > 500 ? "font-semibold text-danger" : "text-muted"}>{num(r.loose)} kg</span> },
            { key: "s", header: "", cell: (r) => (Math.abs(r.loose) > 500 ? <Badge tone="danger">Count</Badge> : <Badge tone="ok">OK</Badge>) },
          ]}
        />
      </Card>
      <Card pad={false} title="Packing material reconciliation (7 days)">
        <Table
          rows={PACK_SIZES.map((s) => {
            const rs = runs.filter((r) => r.packSize === s);
            return { s, runs: rs.length, packed: rs.reduce((a, r) => a + r.packedBags, 0), rejects: rs.reduce((a, r) => a + r.rejectBags, 0) };
          }).filter((x) => x.runs)}
          rowKey={(x) => String(x.s)}
          empty="No packing in the last 7 days"
          cols={[
            { key: "s", header: "Pack", cell: (x) => `${x.s} kg (${db.bags.find((b) => b.item === BAG_ITEM[x.s])?.label ?? BAG_ITEM[x.s]})` },
            { key: "r", header: "Runs", align: "right", cell: (x) => x.runs },
            { key: "p", header: "Good packs", align: "right", cell: (x) => num(x.packed) },
            { key: "rj", header: "Rejected packs", align: "right", cell: (x) => num(x.rejects) },
            { key: "w", header: "Bag wastage", align: "right", cell: (x) => <span className={x.rejects / (x.packed || 1) > 0.01 ? "text-danger" : ""}>{pct((x.rejects / (x.packed || 1)) * 100, 2)}</span> },
            { key: "b", header: "Bags issued", align: "right", cell: (x) => num(x.packed + x.rejects) },
          ]}
        />
      </Card>
      <div className="text-xs text-muted">Underweight means below the declared weight minus the allowed shortfall set in Master Data.</div>
    </div>
  );
}
