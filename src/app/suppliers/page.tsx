"use client";

import { Plus, Search } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { Avatar, DISTRICTS, Stars, SUP_TYPE, SupplierFormModal, SupplierProfileModal, VerifyBadge, validNid, validPhone } from "@/components/party";
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Progress, Select, Stat, Table, Tabs, Toast } from "@/components/ui";
import { DEMO_TODAY, KG_PER_MAUND } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { marketRate, supplierScore } from "@/lib/procurement";
import { useDb, useUi } from "@/lib/store";
import type { Broker, PayMethod, Supplier, SupplierAgreement } from "@/lib/types";
import { addDays, fmtDate, num, pct, tk, tkShort } from "@/lib/util";

type TabId = "farmers" | "suppliers" | "brokers" | "agreements";

export default function SuppliersPage() {
  const t = useT();
  const db = useDb();
  const role = useUi((s) => s.role);
  const [tab, setTab] = useState<TabId>("farmers");
  const [q, setQ] = useState("");
  const [profile, setProfile] = useState<string | null>(null);
  const [register, setRegister] = useState<Supplier["type"] | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);
  const canEdit = role === "owner" || role === "manager" || role === "accountant";

  const scores = useMemo(() => new Map(db.suppliers.map((s) => [s.id, supplierScore(db, s.id)])), [db]);
  const match = (s: Supplier) => {
    const x = q.trim().toLowerCase();
    if (!x) return true;
    return [s.name, s.id, s.phone, s.district, s.profile?.nid, s.profile?.village, s.profile?.upazila].some((v) => v?.toLowerCase().includes(x));
  };
  const farmers = db.suppliers.filter((s) => s.type === "farmer");
  const traders = db.suppliers.filter((s) => s.type !== "farmer");
  const vName = (v: string) => db.varieties.find((x) => x.id === v)?.name ?? v;

  return (
    <div>
      <PageHeader
        title={t("Farmers & Suppliers")}
        actions={
          canEdit && (
            <>
              <Button variant="secondary" onClick={() => setRegister("bepari")}><Plus size={15} /> {t("Register supplier")}</Button>
              <Button onClick={() => setRegister("farmer")}><Plus size={15} /> {t("Register farmer")}</Button>
            </>
          )
        }
      />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Registered farmers" value={farmers.length} sub={`${farmers.filter((s) => s.profile?.verified).length} NID-verified`} />
        <Stat label="Beparis & farias" value={traders.length} sub={`${db.agreements.filter((a) => a.status === "active").length} active agreements`} />
        <Stat label="Owed to suppliers" value={tkShort(db.suppliers.reduce((a, s) => a + s.payable, 0))} />
        <Stat label="Dadon outstanding" value={tkShort(db.suppliers.reduce((a, s) => a + s.advance, 0))} sub={`${db.suppliers.filter((s) => s.profile?.creditLimit && s.advance > s.profile.creditLimit).length} over credit limit`} />
      </div>
      <div className="mb-1 flex flex-wrap items-start justify-between gap-3">
        <Tabs<TabId>
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "farmers", label: `${t("Farmers")} (${farmers.length})` },
            { id: "suppliers", label: `${t("Suppliers")} (${traders.length})` },
            { id: "brokers", label: `${t("Brokers")} (${db.brokers.length})` },
            { id: "agreements", label: `${t("Agreements")} (${db.agreements.length})` },
          ]}
        />
        {(tab === "farmers" || tab === "suppliers") && (
          <label className="relative block w-full sm:w-72">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, NID, mobile, village…" className="!pl-9" />
          </label>
        )}
      </div>

      {tab === "farmers" && (
        <Card pad={false}>
          <Table
            rows={farmers.filter(match)}
            rowKey={(s) => s.id}
            onRowClick={(s) => setProfile(s.id)}
            pageSize={25}
            cols={[
              { key: "n", header: "Farmer", cell: (s) => <div className="flex items-center gap-3"><Avatar name={s.name} photo={s.profile?.photo} size={34} /><div>{s.name}<div className="text-[11.5px] font-normal text-muted">{s.id} · {s.phone}</div></div></div> },
              { key: "nid", header: "NID", cell: (s) => <div className="flex items-center gap-2"><span className="font-mono text-xs">{s.profile?.nid ? `••••${s.profile.nid.slice(-4)}` : "-"}</span><VerifyBadge s={s} /></div> },
              { key: "loc", header: "Location", cell: (s) => <div className="text-xs">{s.profile?.village ?? "-"}, {s.profile?.upazila ?? ""}<div className="text-muted">{s.district}</div></div> },
              { key: "land", header: "Land (acres)", align: "right", cell: (s) => num((s.profile?.landOwnAcres ?? 0) + (s.profile?.landLeasedAcres ?? 0), 1) },
              { key: "crop", header: "Grows", cell: (s) => <span className="text-xs">{(s.profile?.crops ?? []).map(vName).join(", ") || "-"}</span> },
              { key: "md", header: "Sold to us (60d)", align: "right", cell: (s) => `${num(scores.get(s.id)!.maund)} md` },
              { key: "r", header: "Rating", cell: (s) => <Stars value={scores.get(s.id)!.rating} /> },
              { key: "a", header: "Advance", align: "right", cell: (s) => (s.advance ? <span className="text-gold">{tk(s.advance)}</span> : "-") },
              { key: "l", header: "Last sold", cell: (s) => (scores.get(s.id)!.lastDate ? fmtDate(scores.get(s.id)!.lastDate!) : "-") },
            ]}
          />
        </Card>
      )}

      {tab === "suppliers" && (
        <Card pad={false}>
          <Table
            rows={traders.filter(match).sort((a, b) => scores.get(b.id)!.maund - scores.get(a.id)!.maund)}
            rowKey={(s) => s.id}
            onRowClick={(s) => setProfile(s.id)}
            pageSize={25}
            cols={[
              { key: "n", header: "Supplier", cell: (s) => <div className="flex items-center gap-3"><Avatar name={s.name} photo={s.profile?.photo} size={34} /><div className="max-w-[240px] truncate">{s.name}<div className="text-[11.5px] font-normal text-muted">{s.id} · {s.district}</div></div></div> },
              { key: "t", header: "Type", cell: (s) => <Badge tone={s.type === "bepari" ? "brand" : "info"}>{SUP_TYPE[s.type]}</Badge> },
              { key: "v", header: "Status", cell: (s) => <VerifyBadge s={s} /> },
              { key: "tr", header: "Trucks", align: "right", cell: (s) => scores.get(s.id)!.trucks },
              { key: "md", header: "Maund (60d)", align: "right", cell: (s) => num(scores.get(s.id)!.maund) },
              { key: "mo", header: "Avg moist.", align: "right", cell: (s) => { const x = scores.get(s.id)!; return x.trucks ? <span className={x.avgMoisture > 15 ? "text-warn" : ""}>{pct(x.avgMoisture)}</span> : "-"; } },
              { key: "r", header: "Rating", cell: (s) => <Stars value={scores.get(s.id)!.rating} /> },
              { key: "p", header: "Payable", align: "right", cell: (s) => tk(s.payable) },
              {
                key: "cl",
                header: "Dadon / credit limit",
                cell: (s) => {
                  const lim = s.profile?.creditLimit ?? 0;
                  const u = lim ? (s.advance / lim) * 100 : 0;
                  return (
                    <div className="w-36">
                      <div className="num mb-1 text-xs">{tk(s.advance)} <span className="text-muted">/ {tkShort(lim)}</span></div>
                      <Progress value={u} tone={u > 100 ? "danger" : u > 80 ? "gold" : "brand"} />
                    </div>
                  );
                },
              },
            ]}
          />
        </Card>
      )}

      {tab === "brokers" && <Brokers canEdit={canEdit} onToast={setToast} />}
      {tab === "agreements" && <Agreements canEdit={canEdit} onToast={setToast} />}

      {profile && <SupplierProfileModal id={profile} onClose={() => setProfile(null)} onToast={setToast} />}
      {register && (
        <SupplierFormModal
          defaultType={register}
          onClose={() => setRegister(null)}
          onSaved={(s) => {
            setRegister(null);
            setToast(`${s.name} registered as ${s.id}. Verify NID before first purchase.`);
            setProfile(s.id);
          }}
        />
      )}
      <Toast msg={toast} onDone={clearToast} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
function Brokers({ canEdit, onToast }: { canEdit: boolean; onToast: (m: string) => void }) {
  const db = useDb();
  const [pay, setPay] = useState<{ b: Broker; due: number } | null>(null);
  const [edit, setEdit] = useState<Partial<Broker> | null>(null);
  const [method, setMethod] = useState<PayMethod>("bkash");
  const monthStart = DEMO_TODAY.slice(0, 8) + "01";
  const rows = db.brokers.map((b) => {
    const rs = db.receipts.filter((r) => r.brokerId === b.id && (r.status === "accepted" || r.status === "paid"));
    const md = rs.reduce((a, r) => a + r.acceptedKg, 0) / KG_PER_MAUND;
    const mdMonth = rs.filter((r) => r.date >= monthStart).reduce((a, r) => a + r.acceptedKg, 0) / KG_PER_MAUND;
    const earned = Math.round(md * b.ratePerMaund);
    const paid = b.commissionPaid ?? 0;
    return { b, trucks: rs.length, md, month: Math.round(mdMonth * b.ratePerMaund), earned, paid, due: Math.max(0, earned - paid) };
  });
  const saveBroker = () => {
    if (!edit?.name?.trim() || !edit.phone || !validPhone(edit.phone)) return onToast("Enter a name and a valid 11-digit mobile.");
    if (edit.nid && !validNid(edit.nid)) return onToast("NID must be 10, 13 or 17 digits.");
    if (edit.id) db.updateRecord("brokers", edit.id, edit);
    else db.addRecord("brokers", { id: `B${String(db.brokers.length + 1).padStart(2, "0")}`, name: edit.name, phone: edit.phone, ratePerMaund: edit.ratePerMaund ?? 5, area: edit.area, nid: edit.nid, active: true, commissionPaid: 0 });
    onToast(edit.id ? "Broker updated." : "Broker registered.");
    setEdit(null);
  };
  return (
    <>
      <Card
        pad={false}
        title="Brokers & commission agents (dalal)"
        subtitle="Commission = accepted maund × rate per maund"
        actions={canEdit && <Button size="sm" onClick={() => setEdit({ ratePerMaund: 5, area: "Naogaon" })}><Plus size={14} /> Add broker</Button>}
      >
        <Table
          rows={rows}
          rowKey={(r) => r.b.id}
          cols={[
            { key: "n", header: "Broker", cell: (r) => <div>{r.b.name}<div className="text-[11.5px] font-normal text-muted">{r.b.id} · {r.b.phone}</div></div> },
            { key: "a", header: "Area", cell: (r) => r.b.area ?? "-" },
            { key: "r", header: "Rate", align: "right", cell: (r) => `৳${r.b.ratePerMaund}/md` },
            { key: "t", header: "Trucks", align: "right", cell: (r) => r.trucks },
            { key: "m", header: "Maund (60d)", align: "right", cell: (r) => num(r.md) },
            { key: "mo", header: "This month", align: "right", cell: (r) => tk(r.month) },
            { key: "e", header: "Earned", align: "right", cell: (r) => tk(r.earned) },
            { key: "p", header: "Paid", align: "right", cell: (r) => tk(r.paid) },
            { key: "d", header: "Due", align: "right", cell: (r) => <b className={r.due ? "text-gold" : "text-muted"}>{tk(r.due)}</b> },
            {
              key: "x",
              header: "",
              cell: (r) =>
                canEdit && (
                  <div className="flex justify-end gap-1.5">
                    <Button size="sm" variant="ghost" onClick={() => setEdit({ ...r.b })}>Edit</Button>
                    {r.due > 0 && <Button size="sm" variant="secondary" onClick={() => setPay({ b: r.b, due: r.due })}>Pay</Button>}
                  </div>
                ),
            },
          ]}
        />
      </Card>
      {pay && (
        <Modal
          open
          onClose={() => setPay(null)}
          title={`Pay commission · ${pay.b.name}`}
          footer={
            <>
              <Button variant="secondary" onClick={() => setPay(null)}>Cancel</Button>
              <Button variant="gold" onClick={() => { db.payBrokerCommission(pay.b.id, pay.due, method); onToast(`Commission ${tk(pay.due)} paid to ${pay.b.name}.`); setPay(null); }}>Pay {tk(pay.due)}</Button>
            </>
          }
        >
          <Field label="Method">
            <Select value={method} onChange={(e) => setMethod(e.target.value as PayMethod)} options={[{ value: "bkash", label: "bKash" }, { value: "nagad", label: "Nagad" }, { value: "cash", label: "Cash" }, { value: "bank", label: "Bank" }]} />
          </Field>
        </Modal>
      )}
      {edit && (
        <Modal
          open
          onClose={() => setEdit(null)}
          title={edit.id ? `Edit ${edit.name}` : "Register broker"}
          footer={
            <>
              <Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button>
              <Button onClick={saveBroker}>Save</Button>
            </>
          }
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name"><Input value={edit.name ?? ""} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="Mobile"><Input value={edit.phone ?? ""} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></Field>
            <Field label="NID"><Input value={edit.nid ?? ""} onChange={(e) => setEdit({ ...edit, nid: e.target.value.replace(/\D/g, "") })} /></Field>
            <Field label="Area"><Select value={edit.area ?? ""} onChange={(e) => setEdit({ ...edit, area: e.target.value })} options={DISTRICTS.map((d) => ({ value: d, label: d }))} /></Field>
            <Field label="Commission ৳ / maund"><Input type="number" step="0.5" value={edit.ratePerMaund ?? 5} onChange={(e) => setEdit({ ...edit, ratePerMaund: Number(e.target.value) })} /></Field>
          </div>
        </Modal>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
function Agreements({ canEdit, onToast }: { canEdit: boolean; onToast: (m: string) => void }) {
  const db = useDb();
  const [draft, setDraft] = useState<SupplierAgreement | null>(null);
  const sName = (id: string) => db.suppliers.find((s) => s.id === id)?.name ?? id;
  const vName = (v: string) => db.varieties.find((x) => x.id === v)?.name ?? v;
  const delivered = (a: SupplierAgreement) =>
    db.receipts
      .filter((r) => r.supplierId === a.supplierId && a.varietyIds.includes(r.varietyId) && r.date >= a.from && r.date <= a.to && r.status !== "weighed")
      .reduce((x, r) => x + r.acceptedKg, 0) / KG_PER_MAUND;
  const rateNow = (a: SupplierAgreement) => (a.pricing === "fixed" ? a.rate : (marketRate(db.marketPrices, a.varietyIds[0]) ?? 0) + a.rate);
  const traders = db.suppliers.filter((s) => s.type !== "farmer");
  return (
    <>
      <Card
        pad={false}
        title="Supplier agreements & supplier-wise pricing"
        actions={
          canEdit && (
            <Button size="sm" onClick={() => setDraft({ id: `AG-${String(db.agreements.length + 1).padStart(3, "0")}`, supplierId: traders[0].id, from: DEMO_TODAY, to: addDays(DEMO_TODAY, 90), varietyIds: ["miniket"], commitMaund: 1000, pricing: "market", rate: 0, paymentDays: 3, status: "active" })}>
              <Plus size={14} /> New agreement
            </Button>
          )
        }
      >
        <Table
          rows={db.agreements}
          rowKey={(a) => a.id}
          onRowClick={canEdit ? (a) => setDraft({ ...a }) : undefined}
          cols={[
            { key: "id", header: "No.", cell: (a) => a.id },
            { key: "s", header: "Supplier", cell: (a) => <span className="block max-w-[220px] truncate">{sName(a.supplierId)}</span> },
            { key: "v", header: "Varieties", cell: (a) => a.varietyIds.map(vName).join(", ") },
            { key: "p", header: "Pricing", cell: (a) => (a.pricing === "fixed" ? `Fixed ৳${num(a.rate)}/md` : `Market ${a.rate >= 0 ? "+" : "−"}৳${Math.abs(a.rate)}`) },
            { key: "rn", header: "Rate today", align: "right", cell: (a) => `৳${num(rateNow(a))}` },
            { key: "per", header: "Period", cell: (a) => <span className="text-xs">{fmtDate(a.from)} – {fmtDate(a.to)}</span> },
            {
              key: "c",
              header: "Delivered / committed",
              cell: (a) => {
                const d = delivered(a);
                return (
                  <div className="w-40">
                    <div className="num mb-1 text-xs">{num(d)} / {num(a.commitMaund)} md</div>
                    <Progress value={(d / a.commitMaund) * 100} tone={d >= a.commitMaund ? "ok" : "brand"} />
                  </div>
                );
              },
            },
            { key: "pd", header: "Pay in", align: "right", cell: (a) => (a.paymentDays ? `${a.paymentDays} days` : "Spot") },
            { key: "st", header: "Status", cell: (a) => <Badge tone={a.status === "active" ? "ok" : a.status === "draft" ? "warn" : "neutral"}>{a.status}</Badge> },
          ]}
        />
      </Card>
      {draft && (
        <Modal
          open
          wide
          onClose={() => setDraft(null)}
          title={db.agreements.some((a) => a.id === draft.id) ? `Agreement ${draft.id}` : "New supplier agreement"}
          footer={
            <>
              <Button variant="secondary" onClick={() => setDraft(null)}>Cancel</Button>
              <Button
                onClick={() => {
                  if (!draft.varietyIds.length || draft.commitMaund <= 0 || draft.to < draft.from) return onToast("Pick at least one variety, a quantity and a valid period.");
                  if (db.agreements.some((a) => a.id === draft.id)) db.updateRecord("agreements", draft.id, { ...draft });
                  else db.addRecord("agreements", draft);
                  onToast(`Agreement ${draft.id} saved.`);
                  setDraft(null);
                }}
              >
                Save
              </Button>
            </>
          }
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Supplier" className="sm:col-span-2"><Select value={draft.supplierId} onChange={(e) => setDraft({ ...draft, supplierId: e.target.value })} options={traders.map((s) => ({ value: s.id, label: `${s.name} (${s.district})` }))} /></Field>
            <Field label="Status"><Select value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as SupplierAgreement["status"] })} options={["draft", "active", "expired"].map((x) => ({ value: x, label: x }))} /></Field>
            <Field label="From"><Input type="date" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} /></Field>
            <Field label="To"><Input type="date" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} /></Field>
            <Field label="Committed quantity (maund)"><Input type="number" value={draft.commitMaund} onChange={(e) => setDraft({ ...draft, commitMaund: Number(e.target.value) })} /></Field>
            <Field label="Pricing"><Select value={draft.pricing} onChange={(e) => setDraft({ ...draft, pricing: e.target.value as SupplierAgreement["pricing"] })} options={[{ value: "market", label: "Market rate ± premium" }, { value: "fixed", label: "Fixed rate" }]} /></Field>
            <Field label={draft.pricing === "fixed" ? "Rate ৳ / maund" : "Premium ৳ / maund (− for discount)"}><Input type="number" value={draft.rate} onChange={(e) => setDraft({ ...draft, rate: Number(e.target.value) })} /></Field>
            <Field label="Payment terms (days after GRN)"><Input type="number" value={draft.paymentDays} onChange={(e) => setDraft({ ...draft, paymentDays: Number(e.target.value) })} /></Field>
            <div className="sm:col-span-3">
              <div className="mb-1.5 text-[12.5px] font-semibold text-ink-2">Varieties covered</div>
              <div className="flex flex-wrap gap-1.5">
                {db.varieties.map((v) => {
                  const on = draft.varietyIds.includes(v.id);
                  return (
                    <button key={v.id} type="button" onClick={() => setDraft({ ...draft, varietyIds: on ? draft.varietyIds.filter((x) => x !== v.id) : [...draft.varietyIds, v.id] })} className={on ? "rounded-full border border-brand bg-brand-soft px-3 py-1 text-xs text-brand" : "rounded-full border border-line px-3 py-1 text-xs text-muted hover:text-ink"}>
                      {v.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
