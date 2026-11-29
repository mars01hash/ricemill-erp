"use client";

import { BadgeCheck, Ban, Camera, Star } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Badge, Button, Field, Input, KV, Modal, Select, Table, Tabs } from "@/components/ui";
import { DEMO_TODAY } from "@/lib/config";
import { supplierLedger, supplierScore, purchaseType } from "@/lib/procurement";
import { useDb, useUi } from "@/lib/store";
import type { PayMethod, Supplier, SupplierProfile } from "@/lib/types";
import { cn, fmtDate, maund, num, pct, tk } from "@/lib/util";

export const SUP_TYPE: Record<Supplier["type"], string> = { farmer: "Farmer", bepari: "Bepari (trader)", faria: "Faria (aggregator)" };
export const DISTRICTS = ["Dinajpur", "Naogaon", "Kushtia", "Bogura", "Rangpur", "Joypurhat", "Sherpur", "Mymensingh", "Thakurgaon", "Chapai Nawabganj", "Netrokona", "Feni", "Chattogram"];

export function Avatar({ name, photo, size = 40 }: { name: string; photo?: string; size?: number }) {
  const initials = name
    .replace(/\(.*\)/, "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((x) => x[0])
    .join("")
    .toUpperCase();
  return photo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={photo} alt={name} width={size} height={size} className="shrink-0 rounded-full object-cover ring-1 ring-line" style={{ width: size, height: size }} />
  ) : (
    <div className="grid shrink-0 place-items-center rounded-full bg-gold-soft font-bold text-gold" style={{ width: size, height: size, fontSize: size * 0.36 }}>
      {initials}
    </div>
  );
}

export function Stars({ value }: { value: number }) {
  if (!value) return <span className="text-xs text-muted">New</span>;
  return (
    <span className="inline-flex items-center gap-0.5" title={`${value} / 5`} aria-label={`Rating ${value} of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} size={13} className={i <= Math.round(value) ? "fill-gold text-gold" : "text-line-strong"} />
      ))}
      <span className="num ml-1 text-xs text-muted">{value.toFixed(1)}</span>
    </span>
  );
}

export function VerifyBadge({ s }: { s: Supplier }) {
  if (s.profile?.blocked) return <Badge tone="danger">Blocked</Badge>;
  if (s.profile?.verified) return <Badge tone="ok">Verified</Badge>;
  return <Badge tone="warn">Unverified</Badge>;
}

/** Valid Bangladesh NID: 10 (smart card), 13 or 17 digits. */
export function validNid(v: string) {
  return /^(\d{10}|\d{13}|\d{17})$/.test(v);
}
export function validPhone(v: string) {
  return /^01[3-9]\d{8}$/.test(v.replace(/[\s-]/g, ""));
}

/** Resize an uploaded photo to a small square JPEG so it fits in browser storage. */
function resizePhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const size = 160;
      const c = document.createElement("canvas");
      c.width = size;
      c.height = size;
      const ctx = c.getContext("2d")!;
      const m = Math.min(img.width, img.height);
      ctx.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, size, size);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.8));
    };
    img.onerror = () => reject(new Error("Not an image"));
    img.src = url;
  });
}

/* ------------------------------------------------------------------ */
/* Register / edit                                                     */
/* ------------------------------------------------------------------ */
export function SupplierFormModal({ initial, defaultType = "farmer", onClose, onSaved }: { initial?: Supplier; defaultType?: Supplier["type"]; onClose: () => void; onSaved: (s: Supplier) => void }) {
  const db = useDb();
  const fileRef = useRef<HTMLInputElement>(null);
  const [f, setF] = useState(() => ({
    name: initial?.name ?? "",
    type: initial?.type ?? defaultType,
    district: initial?.district ?? "Dinajpur",
    phone: initial?.phone ?? "",
    ...(initial?.profile ?? {}),
    crops: initial?.profile?.crops ?? [],
  }));
  const [err, setErr] = useState<string[]>([]);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const isFarmer = f.type === "farmer";

  const save = () => {
    const e: string[] = [];
    if (!f.name.trim()) e.push("Name is required.");
    if (!validPhone(f.phone)) e.push("Mobile must be 11 digits starting with 01 (e.g. 01711234567).");
    if (f.nid && !validNid(f.nid)) e.push("NID must be 10, 13 or 17 digits.");
    if (isFarmer && !f.nid) e.push("NID is required for farmers (needed for payment and govt. records).");
    const dupe = db.suppliers.find((s) => s.id !== initial?.id && ((f.nid && s.profile?.nid === f.nid) || s.phone.replace(/\D/g, "") === f.phone.replace(/\D/g, "")));
    if (dupe) e.push(`Already registered as ${dupe.name} (${dupe.id}) with the same ${dupe.profile?.nid === f.nid ? "NID" : "mobile"}.`);
    setErr(e);
    if (e.length) return;
    const { name, type, district, phone, ...profile } = f;
    const p: SupplierProfile = { ...profile, registeredOn: initial?.profile?.registeredOn ?? DEMO_TODAY, verified: initial?.profile?.verified ?? false };
    if (initial) {
      db.updateRecord("suppliers", initial.id, { name, type, district, phone, profile: p });
      onSaved({ ...initial, name, type, district, phone, profile: p });
    } else {
      const id = `S${String(db.suppliers.length + 1).padStart(3, "0")}`;
      const rec: Supplier = { id: db.suppliers.some((s) => s.id === id) ? `S${Date.now().toString().slice(-5)}` : id, name, type, district, phone, advance: 0, payable: 0, profile: p };
      db.addRecord("suppliers", rec);
      onSaved(rec);
    }
  };

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={initial ? `Edit ${initial.name}` : `Register ${isFarmer ? "farmer" : "supplier"}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={save}>{initial ? "Save changes" : "Register"}</Button>
        </>
      }
    >
      <div className="mb-4 flex items-center gap-4">
        <Avatar name={f.name || "?"} photo={f.photo} size={64} />
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => fileRef.current?.click()}>
            <Camera size={14} /> {f.photo ? "Change photo" : "Add photo"}
          </Button>
          {f.photo && <Button size="sm" variant="ghost" onClick={() => set("photo", undefined)}>Remove</Button>}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture="user"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file) set("photo", await resizePhoto(file).catch(() => undefined));
              e.target.value = "";
            }}
          />
        </div>
      </div>
      <Section title="Identity & contact">
        <Field label="Full name"><Input value={f.name} onChange={(e) => set("name", e.target.value)} /></Field>
        <Field label="Type"><Select value={f.type} onChange={(e) => set("type", e.target.value as Supplier["type"])} options={Object.entries(SUP_TYPE).map(([value, label]) => ({ value, label }))} /></Field>
        <Field label="Father's name"><Input value={f.fatherName ?? ""} onChange={(e) => set("fatherName", e.target.value)} /></Field>
        <Field label="NID number" hint="10, 13 or 17 digits"><Input inputMode="numeric" value={f.nid ?? ""} onChange={(e) => set("nid", e.target.value.replace(/\D/g, ""))} /></Field>
        <Field label="Mobile"><Input inputMode="tel" value={f.phone} onChange={(e) => set("phone", e.target.value)} placeholder="01XXXXXXXXX" /></Field>
        <Field label="bKash / Nagad no."><Input value={f.mfsNo ?? ""} onChange={(e) => set("mfsNo", e.target.value)} /></Field>
        {!isFarmer && <Field label="Trade licence"><Input value={f.tradeLicence ?? ""} onChange={(e) => set("tradeLicence", e.target.value)} /></Field>}
        <Field label="Bank account"><Input value={f.bankAccount ?? ""} onChange={(e) => set("bankAccount", e.target.value)} placeholder="Bank · branch · a/c no." /></Field>
      </Section>
      <Section title="Address & agricultural location">
        <Field label="District"><Select value={f.district} onChange={(e) => set("district", e.target.value)} options={DISTRICTS.map((d) => ({ value: d, label: d }))} /></Field>
        <Field label="Upazila"><Input value={f.upazila ?? ""} onChange={(e) => set("upazila", e.target.value)} /></Field>
        <Field label="Union"><Input value={f.union ?? ""} onChange={(e) => set("union", e.target.value)} /></Field>
        <Field label="Village"><Input value={f.village ?? ""} onChange={(e) => set("village", e.target.value)} /></Field>
        {isFarmer && <Field label="Mouza / JL no."><Input value={f.mouza ?? ""} onChange={(e) => set("mouza", e.target.value)} /></Field>}
      </Section>
      {f.type !== "bepari" && (
        <Section title="Land & cultivation">
          <Field label="Own land (acres)"><Input type="number" step="0.1" value={f.landOwnAcres ?? ""} onChange={(e) => set("landOwnAcres", Number(e.target.value) || undefined)} /></Field>
          <Field label="Leased land (acres)"><Input type="number" step="0.1" value={f.landLeasedAcres ?? ""} onChange={(e) => set("landLeasedAcres", Number(e.target.value) || undefined)} /></Field>
          <Field label="Irrigation">
            <Select value={f.irrigation ?? ""} onChange={(e) => set("irrigation", (e.target.value || undefined) as SupplierProfile["irrigation"])} options={[{ value: "", label: "Not recorded" }, ...["deep tubewell", "shallow tubewell", "canal", "rain-fed"].map((x) => ({ value: x, label: x }))]} />
          </Field>
          <div className="sm:col-span-2 lg:col-span-3">
            <div className="mb-1.5 text-[12.5px] font-semibold text-ink-2">Varieties grown</div>
            <div className="flex flex-wrap gap-1.5">
              {db.varieties.map((v) => {
                const on = f.crops.includes(v.id);
                return (
                  <button key={v.id} type="button" onClick={() => set("crops", on ? f.crops.filter((x) => x !== v.id) : [...f.crops, v.id])} className={cn("rounded-full border px-3 py-1 text-xs", on ? "border-brand bg-brand-soft text-brand" : "border-line text-muted hover:text-ink")}>
                    {v.name}
                  </button>
                );
              })}
            </div>
          </div>
        </Section>
      )}
      <Section title="Credit">
        <Field label="Dadon / credit limit (৳)"><Input type="number" value={f.creditLimit ?? 0} onChange={(e) => set("creditLimit", Number(e.target.value))} /></Field>
      </Section>
      {err.length > 0 && (
        <ul className="mt-3 space-y-1 rounded-xl bg-danger-soft p-3 text-sm text-danger">
          {err.map((x) => <li key={x}>{x}</li>)}
        </ul>
      )}
    </Modal>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="mb-4">
      <legend className="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">{title}</legend>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
    </fieldset>
  );
}

/* ------------------------------------------------------------------ */
/* Profile                                                             */
/* ------------------------------------------------------------------ */
type PTab = "profile" | "land" | "purchases" | "payments" | "ledger" | "performance";

export function SupplierProfileModal({ id, onClose, onToast }: { id: string; onClose: () => void; onToast: (m: string) => void }) {
  const db = useDb();
  const role = useUi((s) => s.role);
  const s = db.suppliers.find((x) => x.id === id);
  const [tab, setTab] = useState<PTab>("profile");
  const [edit, setEdit] = useState(false);
  const [method, setMethod] = useState<PayMethod>("bank");
  const score = useMemo(() => supplierScore(db, id), [db, id]);
  const ledger = useMemo(() => (s ? supplierLedger(db, s) : null), [db, s]);
  if (!s || !ledger) return null;
  const p = s.profile ?? {};
  const vName = (v: string) => db.varieties.find((x) => x.id === v)?.name ?? v;
  const rs = db.receipts.filter((r) => r.supplierId === id).slice().reverse();
  const pays = db.payments.filter((x) => x.partyKind === "supplier" && x.partyId === id).slice().reverse();
  const due = db.receipts.filter((r) => r.supplierId === id && r.status === "accepted");
  const dueAmt = due.reduce((a, r) => a + r.amount - r.advanceDeducted, 0);
  const canPay = role === "owner" || role === "accountant" || role === "manager";
  const canAdmin = role === "owner" || role === "manager";
  const agr = db.agreements.filter((a) => a.supplierId === id);

  return (
    <>
      <Modal
        open
        wide
        onClose={onClose}
        title={
          <span className="flex items-center gap-3">
            <Avatar name={s.name} photo={p.photo} size={44} />
            <span className="min-w-0">
              <span className="block truncate">{s.name}</span>
              <span className="flex flex-wrap items-center gap-2 text-xs font-normal text-muted">
                {s.id} · {SUP_TYPE[s.type]} · {s.district} <VerifyBadge s={s} /> <Stars value={score.rating} />
              </span>
            </span>
          </span>
        }
        footer={
          <>
            {canAdmin && (
              <>
                {!p.verified && !p.blocked && (
                  <Button variant="secondary" onClick={() => { db.updateRecord("suppliers", s.id, { profile: { ...p, verified: true } }); onToast(`${s.name} verified (NID & mobile checked).`); }}>
                    <BadgeCheck size={15} /> Mark verified
                  </Button>
                )}
                <Button variant="ghost" onClick={() => { db.updateRecord("suppliers", s.id, { profile: { ...p, blocked: !p.blocked } }); onToast(p.blocked ? `${s.name} unblocked.` : `${s.name} blocked: gate entry not allowed.`); }}>
                  <Ban size={15} /> {p.blocked ? "Unblock" : "Block"}
                </Button>
              </>
            )}
            <Button variant="secondary" onClick={() => setEdit(true)}>Edit profile</Button>
          </>
        }
      >
        <Tabs<PTab>
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "profile", label: "Profile" },
            ...(s.type !== "bepari" ? [{ id: "land" as const, label: "Land & production" }] : []),
            { id: "purchases", label: `Purchases (${rs.length})` },
            { id: "payments", label: "Payments" },
            { id: "ledger", label: "Ledger" },
            { id: "performance", label: "Performance" },
          ]}
        />
        {tab === "profile" && (
          <div className="grid gap-x-8 md:grid-cols-2">
            <KV
              items={[
                ["NID", p.nid ? <span key="n" className="font-mono">{p.nid}</span> : <span key="n" className="text-warn">Not recorded</span>],
                ["Father's name", p.fatherName ?? "-"],
                ["Mobile", s.phone],
                ["bKash / Nagad", p.mfsNo ?? "-"],
                ["Bank account", <span key="b" className="text-xs">{p.bankAccount ?? "-"}</span>],
                ["Trade licence", p.tradeLicence ?? "-"],
                ["Registered", p.registeredOn ? fmtDate(p.registeredOn) : "-"],
              ]}
            />
            <KV
              items={[
                ["Village", p.village ?? "-"],
                ["Union", p.union ?? "-"],
                ["Upazila", p.upazila ?? "-"],
                ["District", s.district],
                ["Mouza", <span key="m" className="text-xs">{p.mouza ?? "-"}</span>],
                ["Dadon outstanding", <span key="d" className={s.advance ? "text-gold" : ""}>{tk(s.advance)}</span>],
                ["Credit limit", p.creditLimit ? `${tk(p.creditLimit)} (${pct((s.advance / p.creditLimit) * 100, 0)} used)` : "-"],
              ]}
            />
            {agr.length > 0 && (
              <div className="mt-4 md:col-span-2">
                <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Agreements</div>
                {agr.map((a) => (
                  <div key={a.id} className="flex flex-wrap items-center gap-2 border-t border-line py-2 text-sm">
                    <span className="font-mono text-xs">{a.id}</span>
                    <Badge tone={a.status === "active" ? "ok" : "neutral"}>{a.status}</Badge>
                    {a.varietyIds.map(vName).join(", ")} · {num(a.commitMaund)} md · {a.pricing === "fixed" ? `fixed ৳${a.rate}/md` : `market ${a.rate >= 0 ? "+" : ""}${a.rate}`} · {fmtDate(a.from)} to {fmtDate(a.to)}
                  </div>
                ))}
              </div>
            )}
            {p.notes && <div className="mt-4 rounded-xl bg-danger-soft p-3 text-sm text-danger md:col-span-2">{p.notes}</div>}
          </div>
        )}
        {tab === "land" && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Mini label="Own land" value={`${p.landOwnAcres ?? 0} acres`} />
              <Mini label="Leased" value={`${p.landLeasedAcres ?? 0} acres`} />
              <Mini label="Irrigation" value={p.irrigation ?? "-"} />
              <Mini label="Grows" value={(p.crops ?? []).map(vName).join(", ") || "-"} />
            </div>
            <Table
              rows={p.history ?? []}
              rowKey={(h) => h.season}
              empty="No production history recorded"
              cols={[
                { key: "s", header: "Season", cell: (h) => h.season },
                { key: "v", header: "Variety", cell: (h) => vName(h.varietyId) },
                { key: "a", header: "Acres", align: "right", cell: (h) => num(h.acres, 1) },
                { key: "y", header: "Produced (md)", align: "right", cell: (h) => num(h.yieldMaund) },
                { key: "ya", header: "md / acre", align: "right", cell: (h) => num(h.yieldMaund / (h.acres || 1), 1) },
                { key: "u", header: "Sold to us (md)", align: "right", cell: (h) => num(h.soldToUsMaund) },
                { key: "sh", header: "Our share", align: "right", cell: (h) => pct((h.soldToUsMaund / (h.yieldMaund || 1)) * 100, 0) },
              ]}
            />
          </div>
        )}
        {tab === "purchases" && (
          <Table
            rows={rs}
            rowKey={(r) => r.id}
            empty="No purchases yet"
            cols={[
              { key: "d", header: "Date", cell: (r) => fmtDate(r.date) },
              { key: "id", header: "Slip / GRN", cell: (r) => <div>{r.id}<div className="font-mono text-[11px] font-normal text-muted">{r.grnNo ?? ""}</div></div> },
              { key: "t", header: "Type", cell: (r) => purchaseType(r, s) },
              { key: "v", header: "Variety", cell: (r) => vName(r.varietyId) },
              { key: "m", header: "Accepted", align: "right", cell: (r) => maund(r.acceptedKg, 1) },
              { key: "mo", header: "Moist.", align: "right", cell: (r) => (r.moisture ? `${r.moisture}%` : "-") },
              { key: "r", header: "৳/md", align: "right", cell: (r) => (r.ratePerMaund ? num(r.ratePerMaund) : "-") },
              { key: "a", header: "Amount", align: "right", cell: (r) => (r.amount ? tk(r.amount) : "-") },
              { key: "s", header: "Status", cell: (r) => <Badge tone={r.status === "paid" ? "ok" : r.status === "accepted" ? "gold" : "warn"}>{r.status === "qc_done" ? "QC done" : r.status}</Badge> },
            ]}
          />
        )}
        {tab === "payments" && (
          <Table
            rows={pays}
            rowKey={(x) => x.id}
            empty="No payments yet"
            cols={[
              { key: "d", header: "Date", cell: (x) => fmtDate(x.date) },
              { key: "id", header: "Voucher", cell: (x) => x.id },
              { key: "k", header: "For", cell: (x) => (x.ref === "DADON" ? <Badge tone="gold">Dadon</Badge> : x.ref) },
              { key: "m", header: "Method", cell: (x) => <span className="capitalize">{x.method}</span> },
              { key: "a", header: "Amount", align: "right", cell: (x) => tk(x.amount) },
            ]}
          />
        )}
        {tab === "ledger" && (
          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-card-2 px-4 py-3 text-sm">
              <div>
                Balance:{" "}
                <b className={ledger.closing >= 0 ? "text-ink" : "text-gold"}>
                  {ledger.closing >= 0 ? `Mill owes ${tk(ledger.closing)}` : `Supplier owes ${tk(-ledger.closing)} (dadon)`}
                </b>
                <span className="ml-2 text-xs text-muted">Payable {tk(s.payable)} · dadon {tk(s.advance)}</span>
              </div>
              {canPay && due.length > 0 && (
                <div className="flex items-center gap-2">
                  <Select value={method} onChange={(e) => setMethod(e.target.value as PayMethod)} className="!h-8 !w-auto !py-0 text-xs" options={[{ value: "bank", label: "Bank" }, { value: "bkash", label: "bKash" }, { value: "cash", label: "Cash" }, { value: "cheque", label: "Cheque" }]} />
                  <Button size="sm" variant="gold" onClick={() => { const n = db.settleSupplier(s.id, method); onToast(`${n} bill${n > 1 ? "s" : ""} settled: ${tk(dueAmt)} paid by ${method}.`); }}>
                    Settle {due.length} bill{due.length > 1 ? "s" : ""} · {tk(dueAmt)}
                  </Button>
                </div>
              )}
            </div>
            <Table
              rows={[{ date: "", ref: "", text: "Opening balance (60-day window)", debit: 0, credit: 0, balance: ledger.opening }, ...ledger.lines].reverse()}
              rowKey={(l) => `${l.ref}-${l.date}-${l.text}`}
              pageSize={25}
              cols={[
                { key: "d", header: "Date", cell: (l) => (l.date ? fmtDate(l.date) : "") },
                { key: "r", header: "Ref", cell: (l) => <span className="font-mono text-xs">{l.ref}</span> },
                { key: "t", header: "Particulars", cell: (l) => <span className="block max-w-[320px] whitespace-normal">{l.text}</span> },
                { key: "dr", header: "Debit", align: "right", cell: (l) => (l.debit ? tk(l.debit) : "") },
                { key: "cr", header: "Credit", align: "right", cell: (l) => (l.credit ? tk(l.credit) : "") },
                { key: "b", header: "Balance", align: "right", cell: (l) => <b className={l.balance < 0 ? "text-gold" : ""}>{l.balance < 0 ? `${tk(-l.balance)} Dr` : `${tk(l.balance)} Cr`}</b> },
              ]}
            />
          </div>
        )}
        {tab === "performance" && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Mini label="Rating" value={<Stars value={score.rating} />} />
            <Mini label="Trucks (60 days)" value={num(score.trucks)} />
            <Mini label="Paddy supplied" value={`${num(score.maund)} md`} />
            <Mini label="Purchase value" value={tk(score.amount)} />
            <Mini label="Avg moisture" value={score.trucks ? pct(score.avgMoisture) : "-"} warn={score.avgMoisture > 15} />
            <Mini label="Avg weight deduction" value={score.trucks ? pct(score.avgDeductPct) : "-"} />
            <Mini label="Avg broken grain" value={score.avgBroken ? pct(score.avgBroken) : "-"} warn={score.avgBroken > 5} />
            <Mini label="Avg rate paid" value={score.avgRate ? `৳${num(score.avgRate)}/md` : "-"} />
            <Mini label="Rate vs market" value={score.vsMarketPct === null ? "-" : `${score.vsMarketPct >= 0 ? "+" : ""}${pct(score.vsMarketPct)}`} warn={(score.vsMarketPct ?? 0) > 2} />
            <Mini label="Returns" value={num(score.returns)} warn={score.returns > 0} />
            <Mini label="Rejected trucks" value={num(score.rejections)} warn={score.rejections > 0} />
            <Mini label="Last delivery" value={score.lastDate ? fmtDate(score.lastDate) : "-"} />
          </div>
        )}
      </Modal>
      {edit && <SupplierFormModal initial={s} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); onToast("Profile updated."); }} />}
    </>
  );
}

export function Mini({ label, value, warn }: { label: string; value: React.ReactNode; warn?: boolean }) {
  return (
    <div className="rounded-xl border border-line px-3 py-2.5">
      <div className="text-[11px] text-muted">{label}</div>
      <div className={cn("num mt-0.5 text-sm font-semibold capitalize", warn ? "text-warn" : "text-ink")}>{value}</div>
    </div>
  );
}

