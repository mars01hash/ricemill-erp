"use client";

import { BadgeCheck, FileText, Leaf, Percent, RefreshCw, Send, ShieldCheck, TriangleAlert } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { BRAND, DEMO_TODAY } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { useDb } from "@/lib/store";
import type { Licence } from "@/lib/types";
import { daysBetween, fmtDate, monthLabel, num, pct, tk, tkShort } from "@/lib/util";
import { Badge, Button, Card, KV, PageHeader, Progress, Stat, Table, Toast, type Col } from "@/components/ui";

const MONTH = DEMO_TODAY.slice(0, 7);
const OWNER_PHONE = "01711-000000";
const TDS_THRESHOLD = 500_000;
const TDS_RATE = 0.015;

function plusYear(iso: string) {
  const base = iso < DEMO_TODAY ? DEMO_TODAY : iso;
  return `${Number(base.slice(0, 4)) + 1}${base.slice(4)}`;
}

function expiryBadge(days: number, permanent: boolean) {
  if (permanent) return <Badge tone="neutral">No expiry</Badge>;
  if (days < 0) return <Badge tone="danger">Expired {-days}d ago</Badge>;
  if (days <= 30) return <Badge tone="warn">{days}d left</Badge>;
  return <Badge tone="ok">{days}d left</Badge>;
}

export default function CompliancePage() {
  const t = useT();
  const db = useDb();
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);

  const lic = useMemo(
    () =>
      db.licences
        .map((l) => ({ ...l, days: daysBetween(DEMO_TODAY, l.expiry), permanent: l.expiry >= "2090-01-01" }))
        .sort((a, b) => a.days - b.days),
    [db.licences],
  );
  const expired = lic.filter((l) => !l.permanent && l.days < 0);
  const dueSoon = lic.filter((l) => !l.permanent && l.days >= 0 && l.days <= 30);
  const valid = lic.length - expired.length - dueSoon.length;

  const tax = useMemo(() => {
    const inv = db.orders.filter((o) => o.invoiceNo && o.date.startsWith(MONTH));
    const invValue = inv.reduce((a, o) => a + o.total, 0);
    const vat = inv.reduce((a, o) => a + o.vat, 0);
    const riceValue = inv.reduce((a, o) => a + o.lines.filter((l) => l.item.startsWith("rice:")).reduce((x, l) => x + l.kg * l.rate, 0), 0);

    const bySup = new Map<string, number>();
    for (const p of db.payments) {
      if (p.direction !== "out" || p.partyKind !== "supplier" || !p.date.startsWith(MONTH)) continue;
      bySup.set(p.partyId, (bySup.get(p.partyId) ?? 0) + p.amount);
    }
    const supName = new Map(db.suppliers.map((s) => [s.id, s]));
    const tdsRows = [...bySup.entries()]
      .map(([id, paid]) => ({ id, name: supName.get(id)?.name ?? id, type: supName.get(id)?.type ?? "", paid, tds: paid > TDS_THRESHOLD ? Math.round(paid * TDS_RATE) : 0 }))
      .sort((a, b) => b.paid - a.paid);
    const totalPaid = tdsRows.reduce((a, r) => a + r.paid, 0);
    const tdsTotal = tdsRows.reduce((a, r) => a + r.tds, 0);

    // Jute packaging: rice dispatched this month in jute sacks (25/50 kg) vs small branded packs
    let riceKg = 0,
      juteKg = 0;
    for (const o of db.orders) {
      if (!o.date.startsWith(MONTH) || o.status === "cancelled" || o.status === "pending_approval") continue;
      for (const l of o.lines) {
        if (!l.item.startsWith("rice:")) continue;
        riceKg += l.kg;
        if (l.bagSize >= 25) juteKg += l.kg;
      }
    }
    return { inv, invValue, vat, riceValue, tdsRows, totalPaid, tdsTotal, riceKg, juteKg };
  }, [db.orders, db.payments, db.suppliers]);

  const jutePct = tax.riceKg ? (tax.juteKg / tax.riceKg) * 100 : 100;
  const juteBags = db.bags.filter((b) => b.item.startsWith("bag:jute")).reduce((a, b) => a + b.inStock, 0);
  const juteOk = jutePct >= 95;

  const renew = (l: Licence) => {
    const nx = plusYear(l.expiry);
    db.updateRecord("licences", l.id, { expiry: nx });
    setToast(`${l.name} renewed to ${fmtDate(nx)}`);
  };

  const remind = () => {
    const items = [...expired, ...dueSoon];
    const text = items.length
      ? `Licence alert: ${items.map((l) => (l.days < 0 ? `${l.name} EXPIRED ${-l.days}d ago` : `${l.name} expires in ${l.days}d (${fmtDate(l.expiry)})`)).join("; ")}. -${BRAND.product}`
      : `All ${lic.length} licences valid. Next renewal: ${lic.find((l) => !l.permanent)?.name ?? "-"}. -${BRAND.product}`;
    db.sendSms("Owner", OWNER_PHONE, text);
    db.log("Licence reminder SMS sent to owner", "COMPLIANCE");
    setToast(`Reminder sent to owner (${OWNER_PHONE})`);
  };

  const cols: Col<(typeof lic)[number]>[] = [
    {
      key: "name",
      header: t("Licence / certificate"),
      cell: (l) => (
        <div>
          <div className="font-medium">{l.name}</div>
          <div className="text-xs text-muted">{l.authority}</div>
        </div>
      ),
    },
    { key: "no", header: t("Number"), cell: (l) => <span className="font-mono text-xs">{l.number}</span> },
    { key: "exp", header: t("Expiry"), cell: (l) => (l.permanent ? <span className="text-muted">-</span> : fmtDate(l.expiry)) },
    { key: "st", header: t("Status"), cell: (l) => expiryBadge(l.days, l.permanent) },
    {
      key: "act",
      header: "",
      align: "right",
      cell: (l) =>
        l.permanent ? null : (
          <Button size="sm" variant={l.days <= 30 ? "primary" : "secondary"} onClick={() => renew(l)}>
            <RefreshCw size={13} /> {t("Renew")}
          </Button>
        ),
    },
  ];

  const tdsCols: Col<(typeof tax.tdsRows)[number]>[] = [
    {
      key: "s",
      header: t("Supplier"),
      cell: (r) => (
        <div>
          <div className="font-medium">{r.name}</div>
          <div className="text-xs capitalize text-muted">{r.type}</div>
        </div>
      ),
    },
    { key: "p", header: t("Paid this month"), align: "right", cell: (r) => tk(r.paid) },
    { key: "tds", header: "TDS 1.5%", align: "right", cell: (r) => (r.tds ? <b>{tk(r.tds)}</b> : <span className="text-muted">Below threshold</span>) },
  ];

  return (
    <div>
      <PageHeader
        title={t("Compliance")}
        subtitle={`${t("Licences, VAT (Mushak) and withholding tax")} · BIN ${BRAND.bin}`}
        actions={
          <Button variant="gold" onClick={remind}>
            <Send size={15} /> {t("Send reminder SMS to owner")}
          </Button>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t("Licences valid")} value={`${valid}/${lic.length}`} tone="ok" icon={<ShieldCheck size={16} />} sub={t("Tracked registrations & certificates")} />
        <Stat label={t("Due within 30 days")} value={dueSoon.length} tone="warn" icon={<TriangleAlert size={16} />} sub={dueSoon.map((l) => l.name).join(", ") || t("None")} />
        <Stat label={t("Expired")} value={expired.length} tone="danger" icon={<TriangleAlert size={16} />} sub={expired.map((l) => l.name).join(", ") || t("None")} />
        <Stat label={t("Mushak 6.3 this month")} value={num(tax.inv.length)} tone="info" icon={<FileText size={16} />} sub={`${tkShort(tax.invValue)} ${t("invoiced")}`} />
      </div>

      {(expired.length > 0 || dueSoon.length > 0) && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-transparent bg-danger-soft px-4 py-3 text-sm text-danger">
          <TriangleAlert size={16} className="mt-0.5 shrink-0" />
          <span>
            {expired.length > 0 && <b>{expired.map((l) => l.name).join(", ")} expired. </b>}
            {dueSoon.length > 0 && <>{dueSoon.map((l) => `${l.name} (${l.days}d)`).join(", ")} due for renewal soon.</>}
          </span>
        </div>
      )}

      <Card pad={false} title={t("Licences & certificates")}>
        <Table cols={cols} rows={lic} rowKey={(l) => l.id} />
      </Card>

      <div className="mt-5 grid gap-4 lg:grid-cols-3">
        <Card title={<span className="flex items-center gap-2"><Percent size={15} className="text-brand" /> {t("VAT · Mushak")} {monthLabel(MONTH)}</span>}>
          <KV
            items={[
              [t("Mushak 6.3 invoices issued"), num(tax.inv.length)],
              [t("Invoice value"), tk(tax.invValue)],
              [t("of which rice"), tk(tax.riceValue)],
              [t("VAT rate on rice"), "0%"],
              [t("VAT payable"), tk(tax.vat)],
            ]}
          />
          <div className="mt-3 rounded-lg bg-ok-soft px-3 py-2 text-xs text-ok">
            Rice is a basic food item and exempt from VAT. Mushak 9.1 monthly return is still filed, showing exempt supplies.
          </div>
        </Card>

        <Card title={<span className="flex items-center gap-2"><FileText size={15} className="text-gold" /> {t("TDS / AIT on supplier payments")}</span>} pad={false} className="lg:col-span-2">
          <div className="grid grid-cols-3 gap-2 border-b border-line px-4 py-3 text-sm">
            <div>
              <div className="text-xs text-muted">{t("Supplier payments")}</div>
              <div className="num font-semibold text-ink">{tkShort(tax.totalPaid)}</div>
            </div>
            <div>
              <div className="text-xs text-muted">{t("Suppliers over ৳5 lakh")}</div>
              <div className="num font-semibold text-ink">{tax.tdsRows.filter((r) => r.tds).length}</div>
            </div>
            <div>
              <div className="text-xs text-muted">{t("TDS to deposit")}</div>
              <div className="num font-semibold text-gold">{tk(tax.tdsTotal)}</div>
            </div>
          </div>
          <Table cols={tdsCols} rows={tax.tdsRows} rowKey={(r) => r.id} maxRows={8} />
          <div className="border-t border-line px-4 py-2 text-xs text-muted">
            Illustrative: 1.5% deducted at source where a supplier is paid more than ৳5,00,000 in the month. Deposit via A-Challan by the 15th.
          </div>
        </Card>
      </div>

      <Card className="mt-5" title={<span className="flex items-center gap-2"><Leaf size={15} className="text-brand" /> {t("Mandatory Jute Packaging Act, 2010")}</span>}>
        <div className="grid gap-4 md:grid-cols-3 md:items-center">
          <div className="flex items-center gap-3">
            <span className={juteOk ? "rounded-full bg-ok-soft p-2.5 text-ok" : "rounded-full bg-warn-soft p-2.5 text-warn"}>
              <BadgeCheck size={22} />
            </span>
            <div>
              <Badge tone={juteOk ? "ok" : "warn"}>{juteOk ? "Compliant" : "Review needed"}</Badge>
              <div className="mt-1 text-xs text-muted">Rice must be dispatched in jute sacks</div>
            </div>
          </div>
          <div>
            <div className="mb-1 flex justify-between text-sm">
              <span className="text-muted">{t("Rice dispatched in jute sacks")}</span>
              <span className="num font-semibold text-ink">{pct(jutePct)}</span>
            </div>
            <Progress value={jutePct} tone={juteOk ? "ok" : "warn"} />
            <div className="mt-1 text-xs text-muted">
              {num(tax.juteKg / 1000, 1)} t of {num(tax.riceKg / 1000, 1)} t this month in 25/50 kg jute
            </div>
          </div>
          <KV
            items={[
              [t("Jute bags in stock"), num(juteBags)],
              [t("Small packs (5/10 kg)"), `${num((tax.riceKg - tax.juteKg) / 1000, 1)} t`],
            ]}
          />
        </div>
      </Card>

      <Toast msg={toast} onDone={clearToast} />
    </div>
  );
}
