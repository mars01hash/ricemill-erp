"use client";

import { ArrowRight, Lock, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { useCallback, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { Badge, Button, Card, Field, Input, KV, Modal, PageHeader, Select, Table, Toast, type Col } from "@/components/ui";
import { DEMO_TODAY, FY_LABEL, KG_PER_MAUND } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { NAV, ROLES } from "@/lib/nav";
import { previewNumber, type CompanyProfile, type Row, type SetupList, type SetupState } from "@/lib/setup";
import { useDb, useUi } from "@/lib/store";
import type { Godown, Role, Variety } from "@/lib/types";
import { cn, fmtDate, num, pct, tk, tons } from "@/lib/util";

/* ------------------------------------------------------------------ */
/* Sections                                                            */
/* ------------------------------------------------------------------ */
type SectionId =
  | "company" | "companies" | "mills" | "branches" | "warehouses" | "departments" | "lines"
  | "categories" | "varieties" | "paddy" | "grades" | "packaging" | "uom"
  | "fiscal" | "tax" | "payments" | "accounts" | "pricing"
  | "approvals" | "workflows" | "numbering" | "access";

const GROUPS: { label: string; editors: Role[]; items: { id: SectionId; label: string }[] }[] = [
  {
    label: "Organisation",
    editors: ["owner"],
    items: [
      { id: "company", label: "Company profile" },
      { id: "companies", label: "Companies & subsidiaries" },
      { id: "mills", label: "Rice mills & factories" },
      { id: "branches", label: "Branches & depots" },
      { id: "warehouses", label: "Warehouses (godowns)" },
      { id: "departments", label: "Business units & departments" },
    ],
  },
  {
    label: "Plant & products",
    editors: ["owner", "manager"],
    items: [
      { id: "lines", label: "Production lines & machines" },
      { id: "categories", label: "Product categories" },
      { id: "varieties", label: "Rice varieties & products" },
      { id: "paddy", label: "Paddy varieties" },
      { id: "grades", label: "Rice grades & quality" },
      { id: "packaging", label: "Packaging & bag sizes" },
      { id: "uom", label: "Units & conversions" },
    ],
  },
  {
    label: "Finance",
    editors: ["owner", "accountant"],
    items: [
      { id: "fiscal", label: "Fiscal year & periods" },
      { id: "tax", label: "Tax, VAT & deductions" },
      { id: "payments", label: "Payment methods" },
      { id: "accounts", label: "Bank & cash accounts" },
      { id: "pricing", label: "Price lists & policies" },
    ],
  },
  {
    label: "Control",
    editors: ["owner"],
    items: [
      { id: "approvals", label: "Approval hierarchy" },
      { id: "workflows", label: "Workflow configuration" },
      { id: "numbering", label: "Document numbering & templates" },
      { id: "access", label: "Users, roles & audit log" },
    ],
  },
];
const ALL_SECTIONS = GROUPS.flatMap((g) => g.items.map((i) => ({ ...i, group: g })));
const ROLE_LABEL = Object.fromEntries(ROLES.map((r) => [r.id, r.label])) as Record<Role, string>;
const ROLE_OPTS = ROLES.map((r) => ({ value: r.id, label: r.label }));

function subscribeHash(cb: () => void) {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
}

export default function SetupPage() {
  const t = useT();
  const role = useUi((s) => s.role);
  const hash = useSyncExternalStore(subscribeHash, () => window.location.hash.slice(1), () => "");
  const [picked, setPicked] = useState<SectionId | null>(null);
  const sec: SectionId = picked ?? (ALL_SECTIONS.some((s) => s.id === hash) ? (hash as SectionId) : "company");
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);

  const go = (id: SectionId) => {
    setPicked(id);
    history.replaceState(null, "", `#${id}`);
  };

  const cur = ALL_SECTIONS.find((s) => s.id === sec)!;
  const canEdit = cur.group.editors.includes(role);
  const ctx: Ctx = { canEdit, toast: setToast };

  return (
    <div>
      <PageHeader
        title={t("Master Data & Setup")}
        actions={!canEdit && <Badge tone="neutral">{t("View only for your role")}</Badge>}
      />
      <div className="grid gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
        <div className="lg:hidden">
          <Select
            value={sec}
            onChange={(e) => go(e.target.value as SectionId)}
            options={ALL_SECTIONS.map((s) => ({ value: s.id, label: `${s.group.label} · ${s.label}` }))}
          />
        </div>
        <nav className="hidden self-start rounded-2xl border border-line/80 bg-card p-2 shadow-card lg:sticky lg:top-20 lg:block">
          {GROUPS.map((g) => (
            <div key={g.label} className="mb-1.5 last:mb-0">
              <div className="px-2.5 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted">{t(g.label)}</div>
              {g.items.map((i) => (
                <button
                  key={i.id}
                  onClick={() => go(i.id)}
                  className={cn(
                    "block w-full rounded-lg px-2.5 py-1.5 text-left text-[13px] transition",
                    sec === i.id ? "bg-brand-soft font-semibold text-brand" : "text-ink-2 hover:bg-card-3 hover:text-ink",
                  )}
                >
                  {t(i.label)}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="min-w-0 space-y-4">
          {sec === "company" && <CompanySection {...ctx} />}
          {sec === "companies" && <Companies {...ctx} />}
          {sec === "mills" && <Mills {...ctx} />}
          {sec === "branches" && <Branches {...ctx} />}
          {sec === "warehouses" && <Warehouses {...ctx} />}
          {sec === "departments" && <Departments {...ctx} />}
          {sec === "lines" && <Lines {...ctx} />}
          {sec === "categories" && <Categories {...ctx} />}
          {sec === "varieties" && <Varieties {...ctx} />}
          {sec === "paddy" && <PaddyVarieties {...ctx} />}
          {sec === "grades" && <Grades {...ctx} />}
          {sec === "packaging" && <PackagingSec {...ctx} />}
          {sec === "uom" && <Uom {...ctx} />}
          {sec === "fiscal" && <Fiscal {...ctx} />}
          {sec === "tax" && <Taxes {...ctx} />}
          {sec === "payments" && <PayMethods {...ctx} />}
          {sec === "accounts" && <Accounts {...ctx} />}
          {sec === "pricing" && <Pricing {...ctx} />}
          {sec === "approvals" && <Approvals {...ctx} />}
          {sec === "workflows" && <Workflows {...ctx} />}
          {sec === "numbering" && <Numbering {...ctx} />}
          {sec === "access" && <Access />}
        </div>
      </div>
      <Toast msg={toast} onDone={clearToast} />
    </div>
  );
}

interface Ctx {
  canEdit: boolean;
  toast: (m: string) => void;
}

/* ------------------------------------------------------------------ */
/* Generic master table with add / edit / deactivate                   */
/* ------------------------------------------------------------------ */
type FType = "text" | "number" | "select" | "bool" | "date";
interface FDef<T> {
  key: keyof T & string;
  /** Column id when the same key is shown twice. */
  col?: string;
  label: string;
  type?: FType;
  options?: { value: string; label: string }[];
  render?: (r: T) => ReactNode;
  align?: "right" | "center";
  table?: boolean;
  form?: boolean;
  hint?: string;
}

function MasterTable<T extends Row>({
  title,
  subtitle,
  rows,
  fields,
  onSave,
  canEdit,
  idPrefix,
  blank,
  noActive,
  noAdd,
  actions,
  noun = "record",
}: {
  title: string;
  subtitle?: ReactNode;
  rows: T[];
  fields: FDef<T>[];
  onSave: (rows: T[], note: string) => void;
  canEdit: boolean;
  idPrefix: string;
  blank: Omit<T, "id">;
  noActive?: boolean;
  noAdd?: boolean;
  actions?: ReactNode;
  noun?: string;
}) {
  const t = useT();
  const [draft, setDraft] = useState<{ isNew: boolean; row: Record<string, unknown> } | null>(null);
  const [err, setErr] = useState("");
  const first = fields[0];
  const nameOf = (r: Record<string, unknown>) => String(r[first.key] ?? "");

  const save = () => {
    if (!draft) return;
    if (!nameOf(draft.row).trim()) return setErr(`${first.label} is required`);
    const row = draft.row as unknown as T;
    if (draft.isNew) onSave([...rows, row], `${noun} added: ${nameOf(draft.row)}`);
    else onSave(rows.map((r) => (r.id === row.id ? row : r)), `${noun} updated: ${nameOf(draft.row)}`);
    setDraft(null);
  };

  const cols: Col<T>[] = [
    ...fields
      .filter((f) => f.table !== false)
      .map((f) => ({
        key: f.col ?? f.key,
        header: t(f.label),
        align: f.align ?? (f.type === "number" ? ("right" as const) : undefined),
        cell: (r: T) => {
          if (f.render) return f.render(r);
          const v = r[f.key] as unknown;
          if (f.type === "bool") return v ? <Badge tone="ok">Yes</Badge> : <span className="text-muted">No</span>;
          if (f.type === "select") return f.options?.find((o) => o.value === v)?.label ?? String(v ?? "");
          if (f.type === "number") return num(Number(v), Number.isInteger(Number(v)) ? 0 : 2);
          if (f.type === "date") return v ? fmtDate(String(v)) : "-";
          return String(v ?? "") || <span className="text-muted">-</span>;
        },
      })),
    ...(noActive
      ? []
      : [
          {
            key: "_active",
            header: t("Status"),
            cell: (r: T) =>
              r.locked ? (
                <Badge tone="info">{t("System")}</Badge>
              ) : canEdit ? (
                <Switch on={r.active} onChange={(v) => onSave(rows.map((x) => (x.id === r.id ? { ...x, active: v } : x)), `${noun} ${v ? "activated" : "deactivated"}: ${nameOf(r as unknown as Record<string, unknown>)}`)} />
              ) : (
                <Badge tone={r.active ? "ok" : "neutral"}>{r.active ? "Active" : "Inactive"}</Badge>
              ),
          },
        ]),
    {
      key: "_edit",
      header: "",
      align: "right",
      cell: (r: T) =>
        r.locked ? (
          <Lock size={14} className="ml-auto text-muted" aria-label="System record" />
        ) : canEdit ? (
          <button className="rounded-lg p-1.5 text-muted hover:bg-card-3 hover:text-ink" aria-label={`Edit ${noun}`} onClick={() => { setErr(""); setDraft({ isNew: false, row: { ...r } as unknown as Record<string, unknown> }); }}>
            <Pencil size={15} />
          </button>
        ) : null,
    },
  ];

  return (
    <Card
      pad={false}
      title={`${t(title)} (${rows.length})`}
      subtitle={subtitle}
      actions={
        <>
          {actions}
          {canEdit && !noAdd && (
            <Button size="sm" onClick={() => { setErr(""); setDraft({ isNew: true, row: { ...blank, id: `${idPrefix}${Date.now().toString(36).toUpperCase()}` } }); }}>
              <Plus size={14} /> {t("Add")}
            </Button>
          )}
        </>
      }
    >
      <Table cols={cols} rows={rows} rowKey={(r) => r.id} pageSize={25} />
      <Modal
        open={!!draft}
        onClose={() => setDraft(null)}
        title={draft?.isNew ? `${t("Add")} ${noun}` : `${t("Edit")} ${noun}`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDraft(null)}>{t("Cancel")}</Button>
            <Button onClick={save}>{t("Save")}</Button>
          </>
        }
      >
        {draft && (
          <div className="grid gap-3 sm:grid-cols-2">
            {fields
              .filter((f) => f.form !== false)
              .map((f) => (
                <FormField key={f.key} f={f} value={draft.row[f.key]} onChange={(v) => setDraft({ ...draft, row: { ...draft.row, [f.key]: v } })} />
              ))}
            {err && <div className="text-sm text-danger sm:col-span-2">{err}</div>}
          </div>
        )}
      </Modal>
    </Card>
  );
}

function FormField<T>({ f, value, onChange }: { f: FDef<T>; value: unknown; onChange: (v: unknown) => void }) {
  const t = useT();
  if (f.type === "bool")
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl border border-line px-3.5 py-2.5">
        <span className="text-[12.5px] font-semibold text-ink-2">{t(f.label)}</span>
        <Switch on={!!value} onChange={onChange} />
      </div>
    );
  return (
    <Field label={t(f.label)} hint={f.hint}>
      {f.type === "select" ? (
        <Select value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} options={f.options ?? []} />
      ) : (
        <Input
          type={f.type === "number" ? "number" : f.type === "date" ? "date" : "text"}
          step="any"
          value={value === undefined || value === null ? "" : String(value)}
          onChange={(e) => onChange(f.type === "number" ? Number(e.target.value) : e.target.value)}
        />
      )}
    </Field>
  );
}

function Switch({ on, onChange, disabled }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={cn("relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition disabled:opacity-50", on ? "bg-brand" : "bg-line")}
    >
      <span className={cn("inline-block h-5 w-5 rounded-full bg-card shadow transition", on ? "translate-x-5" : "translate-x-0.5")} />
    </button>
  );
}

/** Hook: read a setup list and a saver that persists it and writes the audit log. */
function useList<K extends SetupList>(key: K, toast: (m: string) => void) {
  const rows = useDb((s) => s.setup[key]) as SetupState[K];
  const setSetup = useDb((s) => s.setSetup);
  const save = useCallback(
    (next: SetupState[K], note: string) => {
      setSetup(key, next, note);
      toast(note.charAt(0).toUpperCase() + note.slice(1));
    },
    [key, setSetup, toast],
  );
  return [rows, save] as const;
}

const opts = (o: Record<string, string>) => Object.entries(o).map(([value, label]) => ({ value, label }));

/* ------------------------------------------------------------------ */
/* Organisation                                                        */
/* ------------------------------------------------------------------ */
const PROFILE_FIELDS: [keyof CompanyProfile, string][] = [
  ["legalName", "Legal name"],
  ["nameBn", "Bangla name"],
  ["shortName", "Short name"],
  ["entityType", "Entity type"],
  ["rjscNo", "RJSC incorporation no."],
  ["incorporated", "Incorporation date"],
  ["tradeLicence", "Trade licence no."],
  ["bin", "VAT BIN"],
  ["tin", "e-TIN"],
  ["ercNo", "Export registration (ERC)"],
  ["address", "Registered address"],
  ["phone", "Phone"],
  ["email", "Email"],
  ["website", "Website"],
  ["currency", "Base currency"],
  ["timezone", "Time zone"],
];

function CompanySection({ canEdit, toast }: Ctx) {
  const t = useT();
  const company = useDb((s) => s.setup.company);
  const setSetup = useDb((s) => s.setSetup);
  const [draft, setDraft] = useState<CompanyProfile | null>(null);
  return (
    <Card
      title={t("Company profile & registration")}
      actions={canEdit && <Button size="sm" variant="secondary" onClick={() => setDraft({ ...company })}><Pencil size={14} /> {t("Edit")}</Button>}
    >
      <div className="grid gap-x-8 md:grid-cols-2">
        <KV items={PROFILE_FIELDS.slice(0, 8).map(([k, l]) => [t(l), <span key={k} className="font-sans">{k === "incorporated" ? fmtDate(company[k]) : company[k]}</span>])} />
        <KV items={PROFILE_FIELDS.slice(8).map(([k, l]) => [t(l), <span key={k} className="font-sans">{company[k]}</span>])} />
      </div>
      <Modal
        open={!!draft}
        onClose={() => setDraft(null)}
        wide
        title={t("Edit company profile")}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDraft(null)}>{t("Cancel")}</Button>
            <Button
              onClick={() => {
                if (!draft) return;
                setSetup("company", draft, "Company profile updated");
                toast("Company profile saved");
                setDraft(null);
              }}
            >
              {t("Save")}
            </Button>
          </>
        }
      >
        {draft && (
          <div className="grid gap-3 sm:grid-cols-2">
            {PROFILE_FIELDS.map(([k, l]) => (
              <Field key={k} label={t(l)}>
                <Input type={k === "incorporated" ? "date" : "text"} value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />
              </Field>
            ))}
          </div>
        )}
      </Modal>
    </Card>
  );
}

function Companies({ canEdit, toast }: Ctx) {
  const [rows, save] = useList("companies", toast);
  return (
    <MasterTable
      title="Companies & subsidiaries"
      noun="company"
      idPrefix="CO"
      rows={rows}
      onSave={save}
      canEdit={canEdit}
      blank={{ code: "", name: "", kind: "subsidiary", bin: "", tin: "", ownershipPct: 100, active: true }}
      fields={[
        { key: "name", label: "Company" },
        { key: "code", label: "Code" },
        { key: "kind", label: "Relation", type: "select", options: opts({ parent: "Parent", subsidiary: "Subsidiary", sister: "Sister concern" }) },
        { key: "bin", label: "BIN" },
        { key: "tin", label: "e-TIN" },
        { key: "ownershipPct", label: "Group holding %", type: "number", render: (r) => (r.kind === "sister" ? <span className="text-muted">Common owners</span> : pct(r.ownershipPct, 0)) },
      ]}
    />
  );
}

function Mills({ canEdit, toast }: Ctx) {
  const [rows, save] = useList("mills", toast);
  const companies = useDb((s) => s.setup.companies);
  const total = rows.filter((m) => m.active).reduce((a, m) => a + m.capacityTpd, 0);
  return (
    <MasterTable
      title="Rice mills & factories"
      subtitle={`Active capacity ${num(total)} t paddy / day`}
      noun="mill"
      idPrefix="ML"
      rows={rows}
      onSave={save}
      canEdit={canEdit}
      blank={{ code: "", name: "", companyId: companies[0]?.id ?? "", district: "", type: "auto", capacityTpd: 0, active: true }}
      fields={[
        { key: "name", label: "Mill / factory" },
        { key: "code", label: "Code" },
        { key: "companyId", label: "Company", type: "select", options: companies.map((c) => ({ value: c.id, label: c.name })) },
        { key: "district", label: "District" },
        { key: "type", label: "Type", type: "select", options: opts({ auto: "Automatic", "semi-auto": "Semi-automatic", husking: "Husking mill" }) },
        { key: "capacityTpd", label: "Capacity (t/day)", type: "number" },
      ]}
    />
  );
}

const BRANCH_KIND = { head_office: "Head office", factory: "Factory", sales_depot: "Sales depot", purchase_centre: "Purchase centre", warehouse: "Warehouse" };
function Branches({ canEdit, toast }: Ctx) {
  const [rows, save] = useList("branches", toast);
  const mills = useDb((s) => s.setup.mills);
  return (
    <MasterTable
      title="Branches & depots"
      noun="branch"
      idPrefix="BR"
      rows={rows}
      onSave={save}
      canEdit={canEdit}
      blank={{ code: "", name: "", millId: mills[0]?.id ?? "", kind: "sales_depot", location: "", inCharge: "", active: true }}
      fields={[
        { key: "name", label: "Branch" },
        { key: "code", label: "Code" },
        { key: "kind", label: "Type", type: "select", options: opts(BRANCH_KIND) },
        { key: "millId", label: "Reports to mill", type: "select", options: mills.map((m) => ({ value: m.id, label: m.name })) },
        { key: "location", label: "Location" },
        { key: "inCharge", label: "In charge" },
      ]}
    />
  );
}

type GodownRow = Godown & Row;
function Warehouses({ canEdit, toast }: Ctx) {
  const godowns = useDb((s) => s.godowns);
  const stock = useDb((s) => s.stock);
  const log = useDb((s) => s.log);
  const used = useMemo(() => {
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(stock)) {
      const [g, item] = k.split("|");
      if (!item.startsWith("bag:") && v > 0) out[g] = (out[g] ?? 0) + v;
    }
    return out;
  }, [stock]);
  return (
    <MasterTable<GodownRow>
      title="Warehouses (godowns)"
      noun="godown"
      idPrefix="G"
      noActive
      rows={godowns.map((g) => ({ ...g, active: true }))}
      onSave={(rows, note) => {
        useDb.setState({ godowns: rows.map((g) => ({ id: g.id, name: g.name, kind: g.kind, capacityKg: g.capacityKg })) });
        log(note, "SETUP");
        toast(note.charAt(0).toUpperCase() + note.slice(1));
      }}
      canEdit={canEdit}
      blank={{ name: "", kind: "rice", capacityKg: 0, active: true }}
      fields={[
        { key: "name", label: "Godown" },
        { key: "id", label: "Code", form: false },
        { key: "kind", label: "Stores", type: "select", options: opts({ paddy: "Paddy", rice: "Finished rice", byproduct: "By-products", bags: "Bags & packaging" }) },
        { key: "capacityKg", label: "Capacity (kg)", type: "number", render: (g) => (g.capacityKg ? tons(g.capacityKg, 0) : <span className="text-muted">Counted in pcs</span>) },
        {
          key: "capacityKg",
          col: "used",
          label: "Utilised",
          form: false,
          align: "right",
          render: (g) => (g.capacityKg ? pct(((used[g.id] ?? 0) / g.capacityKg) * 100) : "-"),
        },
      ]}
    />
  );
}

function Departments({ canEdit, toast }: Ctx) {
  const [units, saveUnits] = useList("units", toast);
  const [rows, save] = useList("departments", toast);
  const companies = useDb((s) => s.setup.companies);
  const employees = useDb((s) => s.employees);
  const headcount = useMemo(() => {
    const m: Record<string, number> = {};
    for (const e of employees) m[e.dept] = (m[e.dept] ?? 0) + 1;
    return m;
  }, [employees]);
  return (
    <>
      <MasterTable
        title="Business units"
        noun="business unit"
        idPrefix="BU"
        rows={units}
        onSave={saveUnits}
        canEdit={canEdit}
        blank={{ code: "", name: "", companyId: companies[0]?.id ?? "", active: true }}
        fields={[
          { key: "name", label: "Business unit" },
          { key: "code", label: "Code" },
          { key: "companyId", label: "Company", type: "select", options: companies.map((c) => ({ value: c.id, label: c.name })) },
        ]}
      />
      <MasterTable
        title="Departments & cost centres"
        noun="department"
        idPrefix="DP"
        rows={rows}
        onSave={save}
        canEdit={canEdit}
        blank={{ code: "", name: "", unitId: units[0]?.id ?? "", head: "", costCentre: "", active: true }}
        fields={[
          { key: "name", label: "Department" },
          { key: "code", label: "Code" },
          { key: "unitId", label: "Business unit", type: "select", options: units.map((u) => ({ value: u.id, label: u.name })) },
          { key: "head", label: "Head" },
          { key: "costCentre", label: "Cost centre" },
          { key: "id", label: "Staff (HR)", form: false, align: "right", render: (d) => headcount[d.name.split(" ")[0]] ?? headcount[d.name] ?? "-" },
        ]}
      />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Plant & products                                                    */
/* ------------------------------------------------------------------ */
function Lines({ canEdit, toast }: Ctx) {
  const t = useT();
  const [rows, save] = useList("lines", toast);
  const mills = useDb((s) => s.setup.mills);
  const machines = useDb((s) => s.machines);
  const [sel, setSel] = useState(rows[0]?.id ?? "");
  const line = rows.find((l) => l.id === sel);
  const owner = (mid: string) => rows.find((l) => l.machineIds.includes(mid));
  const toggle = (mid: string) => {
    if (!line) return;
    const has = line.machineIds.includes(mid);
    save(
      rows.map((l) => ({
        ...l,
        machineIds: l.id === line.id ? (has ? l.machineIds.filter((x) => x !== mid) : [...l.machineIds, mid]) : l.machineIds.filter((x) => x !== mid),
      })),
      `machine ${has ? "removed from" : "assigned to"} ${line.name}`,
    );
  };
  return (
    <>
      <MasterTable
        title="Production lines"
        noun="production line"
        idPrefix="LN"
        rows={rows}
        onSave={save}
        canEdit={canEdit}
        blank={{ code: "", name: "", millId: mills[0]?.id ?? "", process: "parboiled", capacityTph: 0, shifts: 2, machineIds: [], active: true }}
        fields={[
          { key: "name", label: "Line" },
          { key: "code", label: "Code" },
          { key: "millId", label: "Mill", type: "select", options: mills.map((m) => ({ value: m.id, label: m.name })) },
          { key: "process", label: "Process", type: "select", options: opts({ parboiled: "Siddho (parboiled)", atap: "Atap", both: "Both / utility" }) },
          { key: "capacityTph", label: "Capacity (t/hr)", type: "number" },
          { key: "shifts", label: "Shifts / day", type: "number" },
          { key: "machineIds", label: "Machines", form: false, align: "right", render: (l) => l.machineIds.length },
        ]}
      />
      <Card
        pad={false}
        title={t("Machine configuration")}
        actions={<Select value={sel} onChange={(e) => setSel(e.target.value)} className="!h-8 !w-auto !py-0 text-xs" options={rows.map((l) => ({ value: l.id, label: l.name }))} />}
      >
        <Table
          rows={machines}
          rowKey={(m) => m.id}
          pageSize={25}
          cols={[
            { key: "n", header: "Machine", cell: (m) => <div>{m.name}<div className="font-mono text-[11px] font-normal text-muted">{m.id}</div></div> },
            { key: "s", header: "Section", cell: (m) => m.section },
            { key: "mk", header: "Make", cell: (m) => m.make },
            { key: "kw", header: "Rated kW", align: "right", cell: (m) => (m.kw ? num(m.kw, 1) : "-") },
            { key: "l", header: "Line", cell: (m) => owner(m.id)?.code ?? <span className="text-muted">Unassigned</span> },
            {
              key: "a",
              header: line ? `In ${line.code}` : "",
              align: "center",
              cell: (m) => <Switch on={!!line?.machineIds.includes(m.id)} onChange={() => toggle(m.id)} disabled={!canEdit} />,
            },
          ]}
        />
      </Card>
    </>
  );
}

function Categories({ canEdit, toast }: Ctx) {
  const [rows, save] = useList("categories", toast);
  return (
    <MasterTable
      title="Product categories"
      noun="category"
      idPrefix="CT"
      rows={rows}
      onSave={save}
      canEdit={canEdit}
      blank={{ code: "", name: "", kind: "finished", glAccount: "", valuation: "weighted", active: true }}
      fields={[
        { key: "name", label: "Category" },
        { key: "code", label: "Code" },
        { key: "kind", label: "Type", type: "select", options: opts({ raw: "Raw material", finished: "Finished goods", byproduct: "By-product", packaging: "Packaging", consumable: "Consumable" }) },
        { key: "glAccount", label: "Inventory GL" },
        { key: "valuation", label: "Valuation", type: "select", options: opts({ fifo: "FIFO (lot-wise)", weighted: "Weighted average" }) },
      ]}
    />
  );
}

type VarietyRow = Variety & Row & { yieldPct: number; group: string };
function Varieties({ canEdit, toast }: Ctx) {
  const t = useT();
  const varieties = useDb((s) => s.varieties);
  const log = useDb((s) => s.log);
  const [products, saveProducts] = useList("riceProducts", toast);
  const rows: VarietyRow[] = varieties.map((v) => ({ ...v, active: true, yieldPct: Math.round(v.yieldRice * 1000) / 10, group: v.aromatic ? "aromatic" : v.riceRate >= 55 ? "fine" : v.riceRate >= 50 ? "medium" : "coarse" }));
  const toggle = (vid: string, p: "parboiled" | "atap") => {
    const id = `${vid}:${p}`;
    const exists = products.find((x) => x.id === id);
    const v = varieties.find((x) => x.id === vid)!;
    const next = exists
      ? products.map((x) => (x.id === id ? { ...x, active: !x.active } : x))
      : [...products, { id, sku: `${p === "parboiled" ? "SD" : "AT"}-${vid.toUpperCase().slice(0, 6)}`, varietyId: vid, process: p, categoryId: v.aromatic ? "CT4" : p === "parboiled" ? "CT2" : "CT3", active: true }];
    saveProducts(next, `${v.name} ${p === "parboiled" ? "siddho" : "atap"} ${exists?.active ? "disabled" : "enabled"}`);
  };
  return (
    <>
      <MasterTable<VarietyRow>
        title="Rice varieties"
        subtitle="Rates and standard yield are used live by the weighbridge, margin calculator, production and stock valuation."
        noun="variety"
        idPrefix="v"
        noActive
        rows={rows}
        onSave={(next, note) => {
          useDb.setState({
            varieties: next.map((v) => ({
              id: v.id.toLowerCase(),
              name: v.name,
              nameBn: v.nameBn,
              paddyRate: v.paddyRate,
              riceRate: v.riceRate,
              yieldRice: v.yieldPct / 100,
              aromatic: !!v.aromatic,
            })),
          });
          log(note, "SETUP");
          toast(note.charAt(0).toUpperCase() + note.slice(1));
        }}
        canEdit={canEdit}
        blank={{ name: "", nameBn: "", paddyRate: 1300, riceRate: 50, yieldRice: 0.65, yieldPct: 65, aromatic: false, group: "medium", active: true }}
        fields={[
          { key: "name", label: "Variety", render: (v) => <span className="flex items-center gap-2">{v.name}{v.aromatic && <Badge tone="gold">Aromatic</Badge>}</span> },
          { key: "nameBn", label: "Bangla name" },
          { key: "group", label: "Class", form: false, render: (v) => <span className="capitalize">{v.group}</span> },
          { key: "paddyRate", label: "Paddy rate / maund", type: "number", render: (v) => tk(v.paddyRate) },
          { key: "riceRate", label: "Rice rate / kg", type: "number", render: (v) => `৳${num(v.riceRate, 2)}` },
          { key: "yieldPct", label: "Std. head-rice yield %", type: "number", render: (v) => pct(v.yieldPct) },
          { key: "aromatic", label: "Aromatic", type: "bool", table: false },
        ]}
      />
      <Card pad={false} title={t("Rice products (Atap / Siddho)")} subtitle="Which processed products each variety is sold as">
        <Table
          rows={varieties}
          rowKey={(v) => v.id}
          pageSize={25}
          cols={(["parboiled", "atap"] as const).reduce<Col<Variety>[]>(
            (acc, p) => [
              ...acc,
              { key: `${p}-sku`, header: `${p === "parboiled" ? "Siddho" : "Atap"} SKU`, cell: (v) => <span className="font-mono text-xs">{products.find((x) => x.id === `${v.id}:${p}`)?.sku ?? "-"}</span> },
              { key: p, header: p === "parboiled" ? "Siddho (parboiled)" : "Atap (raw)", align: "center", cell: (v) => <Switch on={!!products.find((x) => x.id === `${v.id}:${p}`)?.active} onChange={() => toggle(v.id, p)} disabled={!canEdit} /> },
            ],
            [{ key: "v", header: "Variety", cell: (v) => <span>{v.name} <span className="text-xs font-normal text-muted">{v.nameBn}</span></span> }],
          )}
        />
      </Card>
    </>
  );
}

function PaddyVarieties({ canEdit, toast }: Ctx) {
  const [rows, save] = useList("paddyVarieties", toast);
  const varieties = useDb((s) => s.varieties);
  return (
    <MasterTable
      title="Paddy varieties"
      subtitle="Purchase specification per paddy type, and the rice variety it mills into"
      noun="paddy variety"
      idPrefix="PV"
      rows={rows}
      onSave={save}
      canEdit={canEdit}
      blank={{ code: "", name: "", nameBn: "", season: "Aman", riceVarietyId: varieties[0]?.id ?? "", stdMoisture: 14, maxMoisture: 18, maxDust: 2, active: true }}
      fields={[
        { key: "name", label: "Paddy variety", render: (r) => <span>{r.name} <span className="text-xs font-normal text-muted">{r.nameBn}</span></span> },
        { key: "nameBn", label: "Bangla name", table: false },
        { key: "code", label: "Code" },
        { key: "season", label: "Season", type: "select", options: opts({ Aman: "Aman", Boro: "Boro", Aus: "Aus", All: "All seasons" }) },
        { key: "riceVarietyId", label: "Mills into", type: "select", options: varieties.map((v) => ({ value: v.id, label: v.name })) },
        { key: "stdMoisture", label: "Std. moisture %", type: "number" },
        { key: "maxMoisture", label: "Reject above moisture %", type: "number" },
        { key: "maxDust", label: "Max dust %", type: "number" },
      ]}
    />
  );
}

function Grades({ canEdit, toast }: Ctx) {
  const [rows, save] = useList("grades", toast);
  return (
    <MasterTable
      title="Rice grades & quality classes"
      subtitle="QC results are classified against these limits"
      noun="grade"
      idPrefix="GR"
      rows={rows}
      onSave={save}
      canEdit={canEdit}
      blank={{ code: "", name: "", maxBroken: 5, maxChalky: 4, minLengthMm: 5, maxMoisture: 14, priceAdj: 0, active: true }}
      fields={[
        { key: "name", label: "Grade" },
        { key: "code", label: "Code" },
        { key: "maxBroken", label: "Max broken %", type: "number" },
        { key: "maxChalky", label: "Max chalky %", type: "number" },
        { key: "minLengthMm", label: "Min grain length (mm)", type: "number", render: (g) => (g.minLengthMm ? num(g.minLengthMm, 1) : "-") },
        { key: "maxMoisture", label: "Max moisture %", type: "number" },
        { key: "priceAdj", label: "Price adj. ৳/kg", type: "number", render: (g) => (g.priceAdj > 0 ? `+${g.priceAdj}` : g.priceAdj) },
      ]}
    />
  );
}

function PackagingSec({ canEdit, toast }: Ctx) {
  const [rows, save] = useList("packaging", toast);
  return (
    <MasterTable
      title="Packaging & bag sizes"
      noun="packaging"
      idPrefix="PK"
      rows={rows}
      onSave={save}
      canEdit={canEdit}
      blank={{ code: "", name: "", material: "pp", sizeKg: 10, tareG: 90, unitCost: 20, printed: true, stockItem: "", active: true }}
      fields={[
        { key: "name", label: "Packaging" },
        { key: "code", label: "Code" },
        { key: "material", label: "Material", type: "select", options: opts({ jute: "Jute", pp: "PP woven", laminated: "Laminated", loose: "Bulk / loose" }) },
        { key: "sizeKg", label: "Net weight (kg)", type: "number", render: (p) => (p.sizeKg ? `${p.sizeKg} kg` : "-") },
        { key: "tareG", label: "Bag tare (g)", type: "number" },
        { key: "unitCost", label: "Cost / bag ৳", type: "number" },
        { key: "printed", label: "Brand printed", type: "bool" },
      ]}
    />
  );
}

function Uom({ canEdit, toast }: Ctx) {
  const t = useT();
  const [uoms, saveUoms] = useList("uoms", toast);
  const [conv, saveConv] = useList("conversions", toast);
  const units = useMemo(
    () => [
      { id: "KG", label: "KG", f: 1 },
      ...conv.filter((c) => c.active && c.to === "KG").map((c) => ({ id: c.id, label: `${c.from}${c.scope.startsWith("Global") ? "" : ` (${c.scope})`}`, f: c.factor })),
    ],
    [conv],
  );
  const [q, setQ] = useState("100");
  const [from, setFrom] = useState("C2");
  const [to, setTo] = useState("KG");
  const fu = units.find((u) => u.id === from) ?? units[0];
  const tu = units.find((u) => u.id === to) ?? units[0];
  const result = (Number(q) * fu.f) / tu.f;
  const codes = uoms.map((u) => ({ value: u.code, label: `${u.code} · ${u.name}` }));
  return (
    <>
      <Card title={t("Unit converter")}>
        <div className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto_1fr]">
          <Field label={t("Quantity")}><Input type="number" value={q} onChange={(e) => setQ(e.target.value)} /></Field>
          <Field label={t("From")}><Select value={from} onChange={(e) => setFrom(e.target.value)} options={units.map((u) => ({ value: u.id, label: u.label }))} /></Field>
          <ArrowRight size={18} className="mb-3 hidden text-muted sm:block" />
          <Field label={t("To")}><Select value={to} onChange={(e) => setTo(e.target.value)} options={units.map((u) => ({ value: u.id, label: u.label }))} /></Field>
        </div>
        <div className="num mt-4 rounded-xl bg-brand-soft px-4 py-3 text-[15px] font-semibold text-ink">
          {num(Number(q), 2)} {fu.label} = {num(result, result < 10 ? 3 : 2)} {tu.label}
        </div>
      </Card>
      <MasterTable
        title="Units of measurement"
        noun="unit"
        idPrefix="U"
        rows={uoms}
        onSave={saveUoms}
        canEdit={canEdit}
        blank={{ code: "", name: "", nameBn: "", kind: "weight", base: false, active: true }}
        fields={[
          { key: "code", label: "Code" },
          { key: "name", label: "Unit" },
          { key: "nameBn", label: "Bangla" },
          { key: "kind", label: "Measures", type: "select", options: opts({ weight: "Weight", count: "Count", volume: "Volume", energy: "Energy", time: "Time" }) },
          { key: "base", label: "Base unit", type: "bool" },
        ]}
      />
      <MasterTable
        title="Conversion rules"
        subtitle={`System rules are fixed: 1 maund = ${KG_PER_MAUND} kg and 1 metric ton = 1,000 kg are used in every calculation.`}
        noun="conversion"
        idPrefix="C"
        rows={conv}
        onSave={saveConv}
        canEdit={canEdit}
        blank={{ from: "BAG", to: "KG", factor: 50, scope: "", active: true }}
        fields={[
          { key: "from", label: "1 unit of", type: "select", options: codes },
          { key: "factor", label: "Equals", type: "number", render: (c) => num(c.factor, Number.isInteger(c.factor) ? 0 : 3) },
          { key: "to", label: "Unit", type: "select", options: codes },
          { key: "scope", label: "Applies to", hint: "e.g. Global, or a bag type" },
        ]}
      />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Finance                                                             */
/* ------------------------------------------------------------------ */
const PERIOD_STATUS = { open: "Open", soft_closed: "Soft-closed (accountant only)", closed: "Closed" } as const;
function Fiscal({ canEdit, toast }: Ctx) {
  const t = useT();
  const [years, saveYears] = useList("fiscalYears", toast);
  const [periods, savePeriods] = useList("periods", toast);
  return (
    <>
      <MasterTable
        title="Fiscal years"
        subtitle="Bangladesh fiscal year: 1 July to 30 June"
        noun="fiscal year"
        idPrefix="FY"
        noActive
        rows={years}
        onSave={saveYears}
        canEdit={canEdit}
        blank={{ label: "", start: "", end: "", status: "future", active: true }}
        fields={[
          { key: "label", label: "Fiscal year" },
          { key: "start", label: "Starts", type: "date" },
          { key: "end", label: "Ends", type: "date" },
          {
            key: "status",
            label: "Status",
            type: "select",
            options: opts({ open: "Open", closed: "Closed", future: "Not started" }),
            render: (y) => <Badge tone={y.status === "open" ? "ok" : y.status === "closed" ? "neutral" : "info"}>{y.status === "future" ? "Not started" : y.status === "open" ? "Open" : "Closed"}</Badge>,
          },
        ]}
      />
      <Card title={`${t("Accounting periods")} · ${FY_LABEL}`} subtitle="Postings are blocked in closed periods">
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {periods.map((p) => {
            const current = p.month === DEMO_TODAY.slice(0, 7);
            return (
              <div key={p.id} className={cn("flex items-center justify-between gap-2 rounded-xl border px-3 py-2", current ? "border-brand/40 bg-brand-soft/50" : "border-line")}>
                <div className="text-sm">
                  <div className="font-medium text-ink">{new Date(p.month + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}</div>
                  {current && <div className="text-[11px] text-brand">Current period</div>}
                </div>
                {canEdit ? (
                  <Select
                    value={p.status}
                    onChange={(e) => savePeriods(periods.map((x) => (x.id === p.id ? { ...x, status: e.target.value as typeof p.status } : x)), `period ${p.month} set to ${e.target.value.replace("_", "-")}`)}
                    className="!h-8 !w-auto !py-0 text-xs"
                    options={opts(PERIOD_STATUS)}
                  />
                ) : (
                  <Badge tone={p.status === "open" ? "ok" : p.status === "closed" ? "neutral" : "warn"}>{PERIOD_STATUS[p.status]}</Badge>
                )}
              </div>
            );
          })}
        </div>
      </Card>
    </>
  );
}

function Taxes({ canEdit, toast }: Ctx) {
  const [rows, save] = useList("taxes", toast);
  return (
    <MasterTable
      title="Tax, VAT & deductions"
      noun="tax rule"
      idPrefix="TX"
      rows={rows}
      onSave={save}
      canEdit={canEdit}
      blank={{ code: "", name: "", kind: "VAT", rate: 0, appliesTo: "", ledger: "", active: true }}
      fields={[
        { key: "name", label: "Rule" },
        { key: "code", label: "Code" },
        { key: "kind", label: "Type", type: "select", options: opts({ VAT: "VAT", VDS: "VDS", AIT: "AIT", TDS: "TDS", Deduction: "Weight deduction" }) },
        { key: "rate", label: "Rate %", type: "number", render: (x) => (x.kind === "Deduction" ? `${x.rate}% basis` : pct(x.rate, x.rate % 1 ? 1 : 0)) },
        { key: "appliesTo", label: "Applies to" },
        { key: "ledger", label: "Ledger" },
      ]}
    />
  );
}

function PayMethods({ canEdit, toast }: Ctx) {
  const [rows, save] = useList("payMethods", toast);
  const accounts = useDb((s) => s.setup.accounts);
  return (
    <MasterTable
      title="Payment methods"
      noun="payment method"
      idPrefix="PM"
      noAdd
      rows={rows}
      onSave={save}
      canEdit={canEdit}
      blank={{ method: "cash", name: "", accountId: "", feePct: 0, needsRef: false, maxAmount: 0, active: true }}
      fields={[
        { key: "name", label: "Method" },
        { key: "accountId", label: "Posts to account", type: "select", options: accounts.map((a) => ({ value: a.id, label: a.name })) },
        { key: "feePct", label: "Charge %", type: "number" },
        { key: "needsRef", label: "Reference required", type: "bool" },
        { key: "maxAmount", label: "Max per transaction ৳", type: "number", render: (m) => (m.maxAmount ? tk(m.maxAmount) : <span className="text-muted">No limit</span>) },
      ]}
    />
  );
}

function Accounts({ canEdit, toast }: Ctx) {
  const [rows, save] = useList("accounts", toast);
  const balances = useDb((s) => s.balances);
  const loan = useDb((s) => s.loan);
  const bal = (a: (typeof rows)[number]) => (a.kind === "cc" ? -loan.outstanding : a.balanceKey ? balances[a.balanceKey] : null);
  return (
    <MasterTable
      title="Bank & cash accounts"
      noun="account"
      idPrefix="AC"
      rows={rows}
      onSave={save}
      canEdit={canEdit}
      blank={{ code: "", name: "", kind: "bank", bank: "", branch: "", accountNo: "", glCode: "", balanceKey: "", active: true }}
      fields={[
        { key: "name", label: "Account" },
        { key: "kind", label: "Type", type: "select", options: opts({ cash: "Cash", bank: "Bank", cc: "CC / loan", mfs: "Mobile wallet" }) },
        { key: "bank", label: "Bank / provider" },
        { key: "branch", label: "Branch" },
        { key: "accountNo", label: "Account no.", render: (a) => <span className="font-mono text-xs">{a.accountNo || "-"}</span> },
        { key: "glCode", label: "GL code" },
        {
          key: "balanceKey",
          label: "Balance",
          form: false,
          align: "right",
          render: (a) => {
            const b = bal(a);
            return b === null ? <span className="text-muted">-</span> : <span className={b < 0 ? "text-danger" : ""}>{tk(b)}</span>;
          },
        },
      ]}
    />
  );
}

function Pricing({ canEdit, toast }: Ctx) {
  const t = useT();
  const [rows, save] = useList("priceLists", toast);
  const varieties = useDb((s) => s.varieties);
  const products = useDb((s) => s.setup.riceProducts);
  const [sel, setSel] = useState(rows[0]?.id ?? "");
  const list = rows.find((r) => r.id === sel) ?? rows[0];
  const items = products.filter((p) => p.active).map((p) => {
    const v = varieties.find((x) => x.id === p.varietyId);
    const base = v ? v.riceRate * (p.process === "parboiled" ? 1 : 1.04) : 0;
    return { ...p, name: v?.name ?? p.varietyId, base, price: base + (list?.adjPerKg ?? 0) };
  });
  return (
    <>
      <MasterTable
        title="Price lists & policies"
        noun="price list"
        idPrefix="PL"
        rows={rows}
        onSave={save}
        canEdit={canEdit}
        blank={{ code: "", name: "", customerType: "dealer", adjPerKg: 0, validFrom: DEMO_TODAY, validTo: "", creditDays: 0, maxDiscount: 0, active: true }}
        fields={[
          { key: "name", label: "Price list" },
          { key: "code", label: "Code" },
          { key: "customerType", label: "Customer type", type: "select", options: opts({ dealer: "Dealer", aratdar: "Aratdar", retail: "Retail", government: "Government", byproduct: "By-product buyer" }) },
          { key: "adjPerKg", label: "Adj. on base ৳/kg", type: "number", render: (p) => (p.adjPerKg > 0 ? `+${p.adjPerKg}` : p.adjPerKg) },
          { key: "validFrom", label: "Valid from", type: "date" },
          { key: "validTo", label: "Valid to", type: "date" },
          { key: "creditDays", label: "Credit days", type: "number" },
          { key: "maxDiscount", label: "Max discount ৳/kg", type: "number" },
        ]}
      />
      <Card
        pad={false}
        title={t("Price preview")}
        subtitle="Base rate from the variety master; atap carries a 4% premium"
        actions={<Select value={list?.id ?? ""} onChange={(e) => setSel(e.target.value)} className="!h-8 !w-auto !py-0 text-xs" options={rows.map((l) => ({ value: l.id, label: l.name }))} />}
      >
        <Table
          rows={items}
          rowKey={(i) => i.id}
          pageSize={25}
          cols={[
            { key: "n", header: "Product", cell: (i) => `${i.name} ${i.process === "parboiled" ? "siddho" : "atap"}` },
            { key: "s", header: "SKU", cell: (i) => <span className="font-mono text-xs">{i.sku}</span> },
            { key: "b", header: "Base ৳/kg", align: "right", cell: (i) => num(i.base, 2) },
            { key: "p", header: "List ৳/kg", align: "right", cell: (i) => <b>{num(i.price, 2)}</b> },
            { key: "bag", header: "Per 50 kg bag", align: "right", cell: (i) => tk(i.price * 50) },
            { key: "f", header: "Floor (max disc.)", align: "right", cell: (i) => num(i.price - (list?.maxDiscount ?? 0), 2) },
          ]}
        />
      </Card>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Control                                                             */
/* ------------------------------------------------------------------ */
function Approvals({ canEdit, toast }: Ctx) {
  const t = useT();
  const [rows, save] = useList("approvalLevels", toast);
  const chains = useMemo(() => {
    const m = new Map<string, typeof rows>();
    for (const r of rows.filter((x) => x.active).sort((a, b) => a.level - b.level)) m.set(r.docType, [...(m.get(r.docType) ?? []), r]);
    return [...m.entries()];
  }, [rows]);
  return (
    <>
      <Card title={t("Approval chains")} subtitle="Each level approves up to its limit; anything above moves to the next level">
        <div className="space-y-3">
          {chains.map(([doc, levels]) => (
            <div key={doc} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="w-44 shrink-0 font-medium text-ink">{doc}</span>
              {levels.map((l, i) => (
                <span key={l.id} className="flex items-center gap-2">
                  {i > 0 && <ArrowRight size={14} className="text-muted" />}
                  <span className="rounded-lg border border-line bg-card-2 px-2.5 py-1 text-xs">
                    <b className="text-ink">{ROLE_LABEL[l.approver]}</b> <span className="text-muted">{l.upTo ? `up to ${tk(l.upTo)}` : i === 0 ? "any amount" : "above"}</span>
                  </span>
                </span>
              ))}
            </div>
          ))}
        </div>
      </Card>
      <MasterTable
        title="Approval levels"
        subtitle={<>Trigger rules (when approval is needed) are in <Link className="text-brand underline" href="/admin/#rules">Admin → Approval Rules</Link>.</>}
        noun="approval level"
        idPrefix="AL"
        rows={rows}
        onSave={save}
        canEdit={canEdit}
        blank={{ docType: "", level: 1, upTo: 0, approver: "manager", active: true }}
        fields={[
          { key: "docType", label: "Document" },
          { key: "level", label: "Level", type: "number" },
          { key: "approver", label: "Approver", type: "select", options: ROLE_OPTS },
          { key: "upTo", label: "Approves up to ৳", type: "number", hint: "0 = no upper limit", render: (l) => (l.upTo ? tk(l.upTo) : <span className="text-muted">No limit</span>) },
        ]}
      />
    </>
  );
}

function Workflows({ canEdit, toast }: Ctx) {
  const [rows, save] = useList("workflows", toast);
  const setStep = (wid: string, i: number, patch: Partial<(typeof rows)[number]["steps"][number]>, note: string) =>
    save(rows.map((w) => (w.id === wid ? { ...w, steps: w.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)) } : w)), note);
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      {rows.map((w) => (
        <Card
          key={w.id}
          title={w.name}
          subtitle={w.module}
          actions={<Switch on={w.active} disabled={!canEdit} onChange={(v) => save(rows.map((x) => (x.id === w.id ? { ...x, active: v } : x)), `workflow ${v ? "enabled" : "disabled"}: ${w.name}`)} />}
          className={cn(!w.active && "opacity-60")}
        >
          <ol className="space-y-2">
            {w.steps.map((s, i) => (
              <li key={i} className="flex items-center gap-3 rounded-xl border border-line px-3 py-2">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-bold text-brand">{i + 1}</span>
                <div className="min-w-0 flex-1 text-sm text-ink">{s.name}</div>
                {canEdit ? (
                  <Select
                    value={s.role}
                    onChange={(e) => setStep(w.id, i, { role: e.target.value as Role }, `${w.name}: "${s.name}" assigned to ${ROLE_LABEL[e.target.value as Role]}`)}
                    className="!h-8 !w-auto !py-0 text-xs"
                    options={ROLE_OPTS}
                  />
                ) : (
                  <span className="text-xs text-muted">{ROLE_LABEL[s.role]}</span>
                )}
                <label className="flex items-center gap-1.5 text-[11px] text-muted" title="Required step">
                  <input type="checkbox" checked={s.required} disabled={!canEdit} onChange={(e) => setStep(w.id, i, { required: e.target.checked }, `${w.name}: "${s.name}" ${e.target.checked ? "required" : "optional"}`)} />
                  Req.
                </label>
              </li>
            ))}
          </ol>
        </Card>
      ))}
    </div>
  );
}

function Numbering({ canEdit, toast }: Ctx) {
  const [rows, save] = useList("numbering", toast);
  return (
    <MasterTable
      title="Document numbering & templates"
      subtitle="Tokens: {P} prefix, {FY} fiscal year, {YYMM} year-month, {SEQ} running number"
      noun="number series"
      idPrefix="NS"
      rows={rows}
      onSave={save}
      canEdit={canEdit}
      blank={{ docType: "", prefix: "", pattern: "{P}-{SEQ}", padding: 4, next: 1, resetYearly: false, template: "A4 portrait", copies: 1, active: true }}
      fields={[
        { key: "docType", label: "Document" },
        { key: "prefix", label: "Prefix" },
        { key: "pattern", label: "Pattern", render: (s) => <span className="font-mono text-xs">{s.pattern}</span> },
        { key: "padding", label: "Digits", type: "number", table: false },
        { key: "next", label: "Next no.", type: "number" },
        { key: "id", label: "Next number preview", form: false, render: (s) => <span className="font-mono text-xs font-semibold text-ink">{previewNumber(s, DEMO_TODAY, FY_LABEL)}</span> },
        { key: "resetYearly", label: "Reset each FY", type: "bool" },
        { key: "template", label: "Print template", type: "select", options: ["A4 portrait", "A4 Mushak 6.3", "A5 portrait", "A5 landscape", "Thermal 80mm"].map((x) => ({ value: x, label: x })) },
        { key: "copies", label: "Copies", type: "number" },
      ]}
    />
  );
}

function Access() {
  const t = useT();
  const audit = useDb((s) => s.audit);
  const modules = NAV.flatMap((g) => g.items).length;
  const setupChanges = audit.filter((a) => a.ref === "SETUP").length;
  const tiles: { href: string; title: string; value: ReactNode; sub: string }[] = [
    { href: "/admin/#users", title: "Users & roles", value: `${ROLES.length} roles`, sub: "Accounts, password resets, lock-outs" },
    { href: "/admin/#users", title: "Permissions", value: `${modules} modules`, sub: "Module access matrix by role" },
    { href: "/admin/#rules", title: "Approval rules", value: "Triggers", sub: "When a transaction needs approval" },
    { href: "/admin/#audit", title: "Audit log", value: `${num(audit.length)} entries`, sub: `${setupChanges} setup changes recorded` },
  ];
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        {tiles.map((x) => (
          <Link key={x.title} href={x.href} className="group rounded-2xl border border-line/80 bg-card p-5 shadow-card transition hover:border-brand/40">
            <div className="flex items-center justify-between text-[13px] font-semibold text-ink">
              {t(x.title)}
              <ArrowRight size={15} className="text-muted transition group-hover:translate-x-0.5 group-hover:text-brand" />
            </div>
            <div className="num mt-2 text-xl font-semibold text-ink">{x.value}</div>
            <div className="mt-1 text-xs text-muted">{x.sub}</div>
          </Link>
        ))}
      </div>
      <Card pad={false} title={t("Recent setup changes")}>
        <Table
          rows={audit.filter((a) => a.ref === "SETUP").slice(0, 25)}
          rowKey={(a) => a.id}
          empty="No setup changes yet"
          cols={[
            { key: "at", header: "Time", cell: (a) => <span className="whitespace-nowrap">{a.at}</span> },
            { key: "r", header: "By", cell: (a) => ROLE_LABEL[a.role] },
            { key: "a", header: "Change", cell: (a) => a.action },
          ]}
        />
      </Card>
    </>
  );
}
