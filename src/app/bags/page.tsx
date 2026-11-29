"use client";

import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, Leaf, Package, PackageOpen, RotateCcw, ShieldCheck, Users, Wallet } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { Callout, Pills, n } from "@/components/commercial-ui";
import { Badge, Button, Card, Field, Input, KV, Modal, PageHeader, Progress, Select, Stat, Table, Toast, type Col } from "@/components/ui";
import { DEMO_TODAY } from "@/lib/config";
import { PROC } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { useDb } from "@/lib/store";
import type { BagStock } from "@/lib/types";
import { addDays, cn, kg, num, pct, tk, tkShort } from "@/lib/util";

type Mode = "receive" | "issue" | "return";

interface DealerRow {
  id: string;
  name: string;
  district: string;
  orders: number;
  b50: number;
  b25: number;
  small: number;
  estOut: number;
}

export default function BagsPage() {
  const t = useT();
  const db = useDb();
  const [mode, setMode] = useState<Mode | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);

  const totals = useMemo(() => {
    const storeVal = db.bags.reduce((a, b) => a + b.inStock * b.rate, 0);
    const dealerVal = db.bags.reduce((a, b) => a + b.withDealers * b.rate, 0);
    const withDealers = db.bags.reduce((a, b) => a + b.withDealers, 0);
    const low = db.bags.filter((b) => b.min > 0 && b.inStock < b.min);
    return { storeVal, dealerVal, withDealers, low };
  }, [db.bags]);

  // last 30 days rice dispatches: jute compliance and bag usage by dealer
  const recent = useMemo(() => {
    const from = addDays(DEMO_TODAY, -29);
    const custMap = new Map(db.customers.map((c) => [c.id, c]));
    let juteKg = 0;
    let otherKg = 0;
    let bagsUsed = 0;
    const byDealer = new Map<string, DealerRow>();
    for (const o of db.orders) {
      if (o.date < from || (o.status !== "delivered" && o.status !== "invoiced")) continue;
      const c = custMap.get(o.customerId);
      if (!c) continue;
      for (const l of o.lines) {
        if (!l.item.startsWith("rice:")) continue;
        const bags = Math.ceil(l.kg / l.bagSize);
        bagsUsed += bags;
        if (l.bagSize >= 25) juteKg += l.kg;
        else otherKg += l.kg;
        if (c.type !== "dealer" && c.type !== "aratdar") continue;
        const row = byDealer.get(c.id) ?? { id: c.id, name: c.name, district: c.district, orders: 0, b50: 0, b25: 0, small: 0, estOut: 0 };
        if (l.bagSize === 50) row.b50 += bags;
        else if (l.bagSize === 25) row.b25 += bags;
        else row.small += bags;
        byDealer.set(c.id, row);
      }
      const row = byDealer.get(o.customerId);
      if (row) row.orders++;
    }
    const rows = [...byDealer.values()];
    // apportion the recorded returnable jute bags with dealers by each dealer's share of recent jute bag shipments
    const j50 = db.bags.find((b) => b.item === "bag:jute50")?.withDealers ?? 0;
    const j25 = db.bags.find((b) => b.item === "bag:jute25")?.withDealers ?? 0;
    const s50 = rows.reduce((a, r) => a + r.b50, 0) || 1;
    const s25 = rows.reduce((a, r) => a + r.b25, 0) || 1;
    for (const r of rows) r.estOut = Math.round((r.b50 / s50) * j50 + (r.b25 / s25) * j25);
    rows.sort((a, b) => b.estOut - a.estOut);
    const riceKg = juteKg + otherKg;
    return { rows, juteKg, otherKg, compliance: riceKg ? (juteKg / riceKg) * 100 : 100, bagsUsed };
  }, [db.orders, db.customers, db.bags]);

  const jute50 = db.bags.find((b) => b.item === "bag:jute50");

  const cols: Col<BagStock>[] = [
    {
      key: "label",
      header: t("Bag"),
      cell: (b) => (
        <div className="flex items-center gap-2.5">
          <div className={cn("rounded-lg p-1.5", b.item.includes("jute") || b.item.includes("used") ? "bg-gold-soft text-gold" : "bg-info-soft text-info")}>
            <Package size={15} />
          </div>
          <div>
            <div className="font-medium">{b.label}</div>
            <div className="text-xs text-muted">{b.item.includes("jute") || b.item.includes("used") ? t("Jute (Act compliant)") : t("Branded retail pack")}</div>
          </div>
        </div>
      ),
    },
    {
      key: "stock",
      header: t("In stock"),
      align: "right",
      cell: (b) => (
        <div className="flex items-center justify-end gap-2">
          {b.min > 0 && b.inStock < b.min && <Badge tone="danger"><AlertTriangle size={11} /> {t("Low")}</Badge>}
          <span className="font-semibold">{num(b.inStock)}</span>
        </div>
      ),
    },
    {
      key: "level",
      header: t("vs min level"),
      cell: (b) =>
        b.min > 0 ? (
          <div className="w-28">
            <Progress value={(b.inStock / (b.min * 2)) * 100} tone={b.inStock < b.min ? "danger" : b.inStock < b.min * 1.3 ? "warn" : "ok"} />
            <div className="mt-0.5 text-[11px] text-muted">{t("min")} {num(b.min)}</div>
          </div>
        ) : (
          <span className="text-xs text-muted">{t("No minimum")}</span>
        ),
    },
    { key: "dealers", header: t("With dealers"), align: "right", cell: (b) => (b.withDealers ? <span>{num(b.withDealers)} <Badge tone="gold" className="ml-1">{t("returnable")}</Badge></span> : <span className="text-muted">-</span>) },
    { key: "rate", header: t("Rate"), align: "right", cell: (b) => tk(b.rate) },
    { key: "value", header: t("Store value"), align: "right", cell: (b) => <span className="font-medium">{tk(b.inStock * b.rate)}</span> },
  ];

  const dCols: Col<DealerRow>[] = [
    { key: "name", header: t("Dealer"), cell: (r) => <div><div className="font-medium">{r.name}</div><div className="text-xs text-muted">{r.district} · {r.orders} {t("orders")}</div></div> },
    { key: "b50", header: t("50 kg bags"), align: "right", cell: (r) => num(r.b50) },
    { key: "b25", header: t("25 kg bags"), align: "right", cell: (r) => num(r.b25) },
    { key: "small", header: t("Small packs"), align: "right", cell: (r) => (r.small ? num(r.small) : <span className="text-muted">-</span>) },
    { key: "est", header: t("Est. jute bags held"), align: "right", cell: (r) => <span className="font-semibold text-gold">{num(r.estOut)}</span> },
    { key: "val", header: t("Value"), align: "right", cell: (r) => tk(r.estOut * (jute50?.rate ?? 72)) },
  ];

  const perKgNew = jute50 ? jute50.rate / 50 : 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("Bags & Packaging")}
        subtitle={t("Jute bag stock, returnable bags with dealers and packaging cost")}
        actions={
          <>
            <Button variant="secondary" onClick={() => setMode("return")}>
              <RotateCcw size={16} /> {t("Dealer return")}
            </Button>
            <Button variant="secondary" onClick={() => setMode("issue")}>
              <ArrowUpFromLine size={16} /> {t("Issue bags")}
            </Button>
            <Button onClick={() => setMode("receive")}>
              <ArrowDownToLine size={16} /> {t("Receive bags")}
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t("Bag store value")} value={tkShort(totals.storeVal)} sub={`${num(db.bags.reduce((a, b) => a + b.inStock, 0))} ${t("bags in store")}`} icon={<Wallet size={16} />} />
        <Stat label={t("Bags with dealers")} value={num(totals.withDealers)} sub={`${tkShort(totals.dealerVal)} ${t("to recover")}`} icon={<Users size={16} />} tone="gold" />
        <Stat label={t("Bag cost per kg rice")} value={`৳${PROC.bagCostPerKgRice.toFixed(2)}`} sub={`${t("New 50 kg jute")} ৳${perKgNew.toFixed(2)}/kg · ${t("blended with reuse")}`} icon={<PackageOpen size={16} />} tone="info" />
        <Stat label={t("Below minimum")} value={totals.low.length} sub={totals.low.length ? totals.low.map((b) => b.label.split(" (")[0]).join(", ") : t("All above minimum")} icon={<AlertTriangle size={16} />} tone={totals.low.length ? "danger" : "ok"} />
      </div>

      <Card pad={false} title={t("Bag stock")}>
        <Table cols={cols} rows={db.bags} rowKey={(b) => b.item} />
      </Card>

      <div className="grid gap-4 lg:grid-cols-[1fr_1.6fr]">
        <div className="space-y-4">
          <Callout tone="gold" icon={<Leaf size={18} />} title={t("Mandatory Jute Packaging Act, 2010")}>
            {t("Rice and paddy must be packed and sold in jute bags. Mobile courts can fine mills and traders for using plastic sacks. DhanERP checks the bag type on every dispatch and keeps the record for inspection.")}
          </Callout>
          <Card title={<span className="flex items-center gap-2"><ShieldCheck size={16} className="text-brand" /> {t("Jute compliance, last 30 days")}</span>}>
            <div className="flex items-end justify-between">
              <div>
                <div className="num text-3xl font-semibold text-ink">{pct(recent.compliance)}</div>
                <div className="text-xs text-muted">{t("of rice dispatched in jute bags")}</div>
              </div>
              <Badge tone={recent.compliance >= 99 ? "ok" : recent.compliance >= 90 ? "warn" : "danger"}>{recent.compliance >= 99 ? t("Compliant") : t("Review small packs")}</Badge>
            </div>
            <div className="mt-3">
              <Progress value={recent.compliance} tone={recent.compliance >= 99 ? "ok" : "warn"} />
            </div>
            <div className="mt-3">
              <KV
                items={[
                  [t("Rice in jute 25/50 kg"), kg(recent.juteKg)],
                  [t("Rice in 5/10 kg retail packs"), kg(recent.otherKg)],
                  [t("Bags used (30 days)"), num(recent.bagsUsed)],
                ]}
              />
            </div>
            <p className="mt-3 text-xs text-muted">{t("Retail packs are flagged for review: confirm they use jute or an approved jute-blend pack before the next inspection.")}</p>
          </Card>
        </div>
        <Card pad={false} title={<span>{t("Bags out with dealers")} <span className="text-xs font-normal text-muted">· {t("estimated from last 30 days of deliveries")}</span></span>}>
          <Table cols={dCols} rows={recent.rows} rowKey={(r) => r.id} maxRows={12} empty={t("No dealer deliveries in the last 30 days")} />
          <div className="border-t border-line px-4 py-2 text-xs text-muted">
            {t("Bag count = kg ÷ bag size. Returnable jute bags with dealers are apportioned by each dealer's share of recent shipments.")}
          </div>
        </Card>
      </div>

      {mode && (
        <BagMoveModal
          initialMode={mode}
          onClose={() => setMode(null)}
          onSaved={(msg) => {
            setMode(null);
            setToast(msg);
          }}
        />
      )}
      <Toast msg={toast} onDone={clearToast} />
    </div>
  );
}

function BagMoveModal({ initialMode, onClose, onSaved }: { initialMode: Mode; onClose: () => void; onSaved: (msg: string) => void }) {
  const t = useT();
  const bags = useDb((s) => s.bags);
  const log = useDb((s) => s.log);
  const [mode, setMode] = useState<Mode>(initialMode);
  const returnable = bags.filter((b) => b.withDealers > 0);
  const options = mode === "return" ? returnable : bags;
  const [item, setItem] = useState(options[0]?.item ?? "");
  const [qty, setQty] = useState("1000");
  const [note, setNote] = useState("");
  const bag = bags.find((b) => b.item === item);
  const q = Math.round(n(qty));
  const err =
    !bag || q <= 0
      ? t("Enter a quantity")
      : mode === "issue" && q > bag.inStock
        ? t("More than in stock")
        : mode === "return" && q > bag.withDealers
          ? t("More than recorded with dealers")
          : null;

  const switchMode = (m: Mode) => {
    setMode(m);
    const opts = m === "return" ? returnable : bags;
    if (!opts.some((b) => b.item === item)) setItem(opts[0]?.item ?? "");
  };

  const save = () => {
    if (!bag || err) return;
    useDb.setState((s) => ({
      bags: s.bags.map((b) =>
        b.item === item
          ? {
              ...b,
              inStock: b.inStock + (mode === "issue" ? -q : q),
              withDealers: mode === "return" ? b.withDealers - q : b.withDealers,
            }
          : b,
      ),
    }));
    const verb = mode === "receive" ? "Bags received" : mode === "issue" ? "Bags issued to packing" : "Bags returned by dealer";
    log(`${verb}: ${q} × ${bag.label}${note ? ` (${note})` : ""}`, item);
    onSaved(`${t(verb)}: ${num(q)} × ${bag.label}`);
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={t(mode === "receive" ? "Receive bags" : mode === "issue" ? "Issue bags" : "Dealer return")}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t("Cancel")}</Button>
          <Button onClick={save} disabled={!!err}>{t("Save")}</Button>
        </>
      }
    >
      <div className="mb-4">
        <Pills
          value={mode}
          onChange={switchMode}
          options={[
            { id: "receive", label: t("Receive (purchase)") },
            { id: "issue", label: t("Issue to packing") },
            ...(returnable.length ? [{ id: "return" as Mode, label: t("Dealer return") }] : []),
          ]}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("Bag type")} className="sm:col-span-2">
          <Select value={item} onChange={(e) => setItem(e.target.value)} options={options.map((b) => ({ value: b.item, label: b.label }))} />
        </Field>
        <Field label={t("Quantity (bags)")} hint={err ? <span className="text-danger">{err}</span> : bag ? `${t("Value")} ${tk(q * bag.rate)}` : undefined}>
          <Input value={qty} onChange={(e) => setQty(e.target.value)} inputMode="numeric" />
        </Field>
        <Field label={mode === "receive" ? t("Supplier / GRN") : mode === "issue" ? t("Batch / packing line") : t("Dealer")}>
          <Input value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
      {bag && (
        <div className="mt-4 rounded-xl bg-card-2 p-3">
          <KV
            items={[
              [t("In stock now"), num(bag.inStock)],
              [t("After this entry"), <span key="a" className="text-brand">{num(bag.inStock + (mode === "issue" ? -q : q))}</span>],
              ...(mode === "return" ? ([[t("With dealers after"), num(bag.withDealers - q)]] as [string, string][]) : []),
              [t("Rice packed (capacity)"), kg(q * (bag.item.includes("50") ? 50 : bag.item.includes("25") ? 25 : bag.item.includes("10") ? 10 : 5))],
            ]}
          />
        </div>
      )}
    </Modal>
  );
}
