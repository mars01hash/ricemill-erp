"use client";

import { Warehouse } from "lucide-react";
import { useMemo, useState } from "react";
import { SERIES, SegmentedBar } from "@/components/charts";
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Progress, Select, Stat, Table, Tabs, Toast, PageBanner } from "@/components/ui";
import { stockSummary } from "@/lib/calc";
import { DEMO_TODAY } from "@/lib/config";
import { BYPRODUCT_RATES, itemLabel, itemRate, priceFactor } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { IMG, photoCredit } from "@/lib/images";
import { useDb } from "@/lib/store";
import { daysBetween, fmtDate, kg, maund, num, tk, tkShort, tons } from "@/lib/util";

type TabId = "godowns" | "items" | "ageing" | "moves";
const SHRINK_PER_DAY = 0.00012; // 0.36% per month weight loss in storage

export default function InventoryPage() {
  const db = useDb();
  const t = useT();
  const [tab, setTab] = useState<TabId>("godowns");
  const [trf, setTrf] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const sum = useMemo(() => stockSummary(db), [db]);
  const f = priceFactor(DEMO_TODAY);

  const godowns = useMemo(
    () =>
      db.godowns.map((g) => {
        const items = Object.entries(db.stock)
          .filter(([k, v]) => k.startsWith(g.id + "|") && Math.abs(v) > 0.5)
          .map(([k, v]) => ({ item: k.split("|")[1], kg: v }));
        const total = items.reduce((a, i) => a + i.kg, 0);
        return { g, items, total };
      }),
    [db.godowns, db.stock],
  );

  const items = useMemo(
    () =>
      Object.entries(sum.by)
        .filter(([, v]) => v > 0.5)
        .map(([item, kgv]) => {
          const rate = item.startsWith("paddy:") ? itemRate(item, db.varieties, f) : item in BYPRODUCT_RATES ? BYPRODUCT_RATES[item as keyof typeof BYPRODUCT_RATES] : itemRate(item, db.varieties, f);
          return { item, kg: kgv, rate, value: kgv * rate, kind: item.split(":")[0] };
        })
        .sort((a, b) => b.value - a.value),
    [sum.by, db.varieties, f],
  );

  const lots = useMemo(
    () =>
      db.lots
        .filter((l) => l.kgLeft > 0)
        .map((l) => {
          const age = daysBetween(l.date, DEMO_TODAY);
          const shrink = l.kgLeft * SHRINK_PER_DAY * age;
          const interest = l.kgLeft * l.costPerKg * (db.loan.rate / 100) * (age / 365);
          return { l, age, shrink, shrinkVal: shrink * l.costPerKg, interest };
        })
        .sort((a, b) => b.age - a.age),
    [db.lots, db.loan.rate],
  );
  const holdingCost = lots.reduce((a, x) => a + x.shrinkVal + x.interest, 0);

  return (
    <div>
      <PageHeader
        title={t("Stock & Godowns")}
        subtitle="Live stock by godown, lot and item, with valuation, ageing and storage-loss estimate."
        actions={
          <Button variant="secondary" onClick={() => setTrf(true)}>
            Godown transfer
          </Button>
        }
      />
      <PageBanner
        src={IMG.godown}
        alt="Paddy drying with jute sacks stacked in the godown shed"
        credit={photoCredit(IMG.godown)}
        eyebrow={`${db.godowns.length} godowns · Kalurghat, Chattogram`}
        title="Every sack accounted for, from the chatal yard to the depot"
      >
        {tons(sum.paddyKg, 0)} of paddy and {tons(sum.riceKg, 0)} of rice in stock, worth {tkShort(sum.total)} at today&apos;s rates.
      </PageBanner>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Total stock value" value={tkShort(sum.total)} icon={<Warehouse size={16} />} />
        <Stat label="Paddy" value={tons(sum.paddyKg, 0)} sub={`${maund(sum.paddyKg)} · ${tkShort(sum.paddyVal)}`} />
        <Stat label="Finished rice" value={tons(sum.riceKg, 0)} sub={tkShort(sum.riceVal)} />
        <Stat label="Holding cost of paddy" value={tkShort(holdingCost)} sub="Storage shrinkage + CC interest to date" tone="warn" />
      </div>
      <Tabs<TabId>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "godowns", label: "By godown" },
          { id: "items", label: "By item" },
          { id: "ageing", label: "Paddy lots & ageing" },
          { id: "moves", label: "Stock movements" },
        ]}
      />
      {tab === "godowns" && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {godowns.map(({ g, items, total }) => (
            <Card key={g.id} title={`${g.id} · ${g.name}`} actions={<Badge tone={g.kind === "paddy" ? "gold" : g.kind === "rice" ? "brand" : "neutral"}>{g.kind}</Badge>}>
              {g.capacityKg > 0 ? (
                <>
                  <div className="mb-1 flex justify-between text-xs text-muted">
                    <span>{tons(total, 0)} of {tons(g.capacityKg, 0)}</span>
                    <span>{Math.round((total / g.capacityKg) * 100)}% full</span>
                  </div>
                  <Progress value={(total / g.capacityKg) * 100} tone={total / g.capacityKg > 0.85 ? "danger" : "brand"} />
                  <ul className="mt-3 max-h-44 space-y-1 overflow-y-auto text-sm">
                    {items.sort((a, b) => b.kg - a.kg).map((i) => (
                      <li key={i.item} className="flex justify-between">
                        <span className="text-ink">{itemLabel(i.item, db.varieties)}</span>
                        <span className="num text-muted">{num(i.kg)} kg</span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <ul className="space-y-1 text-sm">
                  {db.bags.map((b) => (
                    <li key={b.item} className="flex justify-between">
                      <span>{b.label}</span>
                      <span className="num text-muted">{num(b.inStock)} pcs</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ))}
        </div>
      )}
      {tab === "items" && (
        <div className="grid gap-4 xl:grid-cols-3">
          <Card title="Stock value mix" subtitle="Share of total stock value">
            <SegmentedBar
              format={tkShort}
              parts={[
                { label: "Paddy (at cost)", value: sum.paddyVal, color: SERIES[0] },
                { label: "Finished rice (at market)", value: sum.riceVal, color: SERIES[1] },
                { label: "By-products", value: sum.byVal, color: SERIES[2] },
              ]}
            />
          </Card>
          <Card className="xl:col-span-2" pad={false}>
            <Table
              rows={items}
              rowKey={(r) => r.item}
              cols={[
                {
                  key: "i",
                  header: "Item",
                  cell: (r) => (
                    <div className="flex items-center gap-3">
                      {r.kind === "rice" || r.kind === "paddy" ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={r.kind === "rice" ? IMG.thumbRice : IMG.thumbPaddy} alt="" className="h-8 w-8 shrink-0 rounded-md object-cover ring-1 ring-line" />
                      ) : (
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-card-3 text-[10.5px] font-semibold uppercase text-muted">{r.item.slice(0, 2)}</span>
                      )}
                      <span className="font-medium">{itemLabel(r.item, db.varieties)}</span>
                    </div>
                  ),
                },
                { key: "k", header: "Kind", cell: (r) => <Badge tone={r.kind === "paddy" ? "gold" : r.kind === "rice" ? "brand" : "neutral"}>{r.kind === "paddy" ? "paddy" : r.kind === "rice" ? "rice" : "by-product"}</Badge> },
                { key: "q", header: "Qty", align: "right", cell: (r) => kg(r.kg) },
                { key: "m", header: "Maund", align: "right", cell: (r) => num(r.kg / 40) },
                { key: "bags", header: "50 kg bags", align: "right", cell: (r) => (r.kind === "rice" ? num(r.kg / 50) : "–") },
                { key: "r", header: "Rate/kg", align: "right", cell: (r) => `৳${r.rate.toFixed(2)}` },
                { key: "v", header: "Value", align: "right", cell: (r) => tk(r.value) },
              ]}
            />
          </Card>
        </div>
      )}
      {tab === "ageing" && (
        <Card title="Paddy lots: ageing & storage loss estimate" pad={false}>
          <Table
            rows={lots}
            rowKey={(r) => r.l.id}
            maxRows={60}
            cols={[
              { key: "id", header: "Lot", cell: (r) => <span className="font-medium">{r.l.id}</span> },
              { key: "v", header: "Variety", cell: (r) => db.varieties.find((v) => v.id === r.l.varietyId)?.name },
              { key: "g", header: "Godown", cell: (r) => r.l.godownId },
              { key: "d", header: "Received", cell: (r) => fmtDate(r.l.date) },
              { key: "a", header: "Age", align: "right", cell: (r) => <span className={r.age > 45 ? "font-semibold text-danger" : r.age > 25 ? "text-warn" : ""}>{r.age} d</span> },
              { key: "k", header: "Left", align: "right", cell: (r) => kg(r.l.kgLeft) },
              { key: "c", header: "Cost ৳/md", align: "right", cell: (r) => num(r.l.costPerKg * 40) },
              { key: "s", header: "Est. shrinkage", align: "right", cell: (r) => kg(r.shrink) },
              { key: "i", header: "Interest to date", align: "right", cell: (r) => tk(r.interest) },
              { key: "x", header: "", cell: (r) => (r.age > 45 ? <Badge tone="danger">Mill first</Badge> : r.age > 25 ? <Badge tone="warn">Watch</Badge> : <Badge tone="ok">Fresh</Badge>) },
            ]}
          />
          <p className="border-t border-line px-4 py-3 text-xs text-muted">Storage loss assumes 0.36% weight per month plus CC interest at {db.loan.rate}%. When holding cost per maund passes the expected price rise, holding stock stops paying.</p>
        </Card>
      )}
      {tab === "moves" && (
        <Card title="Stock movement ledger" pad={false}>
          <Table
            rows={db.moves.slice().reverse()}
            rowKey={(m) => m.id}
            maxRows={80}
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
      )}
      {trf && <TransferModal onClose={() => setTrf(false)} onDone={() => { setTrf(false); setToast("Stock transferred. Movement logged in both godowns."); }} />}
      <Toast msg={toast} onDone={() => setToast(null)} />
    </div>
  );
}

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
        <Field label="From">
          <Select value={from} onChange={(e) => { setFrom(e.target.value); setItem(""); }} options={db.godowns.filter((g) => g.kind !== "bags").map((g) => ({ value: g.id, label: `${g.id} · ${g.name}` }))} />
        </Field>
        <Field label="To">
          <Select value={to} onChange={(e) => setTo(e.target.value)} options={db.godowns.filter((g) => g.kind !== "bags").map((g) => ({ value: g.id, label: `${g.id} · ${g.name}` }))} />
        </Field>
        <Field label="Item" className="col-span-2">
          <Select value={item} onChange={(e) => setItem(e.target.value)} options={[{ value: "", label: "Select…" }, ...opts.map((o) => ({ value: o.item, label: `${itemLabel(o.item, db.varieties)} · ${num(o.kg)} kg` }))]} />
        </Field>
        <Field label="Quantity (kg)" className="col-span-2" hint={item ? `Max ${num(max)} kg` : undefined}>
          <Input type="number" value={qty} onChange={(e) => setQty(Number(e.target.value))} />
        </Field>
      </div>
    </Modal>
  );
}
