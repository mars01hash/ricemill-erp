"use client";

import { Check, Minus } from "lucide-react";
import { Fragment, useCallback, useMemo, useState } from "react";
import { dailyStats, stockByItem } from "@/lib/calc";
import { BRAND, DEMO_TODAY, KG_PER_MAUND } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { NAV, ROLES } from "@/lib/nav";
import { useAuth } from "@/lib/auth";
import { useDb } from "@/lib/store";
import type { AuditLog, Role, SmsLog, Variety } from "@/lib/types";
import { cn, num, pct, tk, tkShort, tons } from "@/lib/util";
import { Badge, Button, Card, Input, KV, PageHeader, Progress, Select, Table, Tabs, Toast, type Col } from "@/components/ui";

type Tab = "users" | "rules" | "audit" | "sms" | "master" | "settings";
const OWNER_PHONE = "01711-000000";
const ROLE_LABEL = Object.fromEntries(ROLES.map((r) => [r.id, r.label])) as Record<Role, string>;

export default function AdminPage() {
  const t = useT();
  const [tab, setTab] = useState<Tab>("users");
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);

  return (
    <div>
      <PageHeader title={t("Admin & Control")} subtitle={`${BRAND.company} · ${t("users, approval rules, audit and master data")}`} />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "users", label: t("Users & Roles") },
          { id: "rules", label: t("Approval Rules") },
          { id: "audit", label: t("Audit Trail") },
          { id: "sms", label: t("SMS Log") },
          { id: "master", label: t("Master Data") },
          { id: "settings", label: t("Company Settings") },
        ]}
      />
      {tab === "users" && <UsersRoles />}
      {tab === "rules" && <ApprovalRules onToast={setToast} />}
      {tab === "audit" && <AuditTrail />}
      {tab === "sms" && <SmsTab />}
      {tab === "master" && <MasterData />}
      {tab === "settings" && <Settings onToast={setToast} />}
      <Toast msg={toast} onDone={clearToast} />
    </div>
  );
}

function UsersRoles() {
  const t = useT();
  const items = NAV.flatMap((g) => g.items);
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {ROLES.map((r) => {
          const n = items.filter((i) => i.roles.includes(r.id)).length;
          return (
            <div key={r.id} className="flex items-center gap-3 rounded-xl border border-line bg-card p-4 shadow-xs">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gold-soft text-sm font-bold text-gold">
                {r.person
                  .split(" ")
                  .slice(-2)
                  .map((x) => x[0])
                  .join("")}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold text-ink">{r.person}</div>
                <div className="text-xs text-muted">{r.label}</div>
              </div>
              <Badge tone={r.id === "owner" ? "brand" : "neutral"}>
                {n}/{items.length}
              </Badge>
            </div>
          );
        })}
      </div>
      <UserAccounts />
      <Card pad={false} title={t("Permissions matrix")} actions={<span className="text-xs text-muted">{t("Module access by role")}</span>}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-max text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                <th className="sticky left-0 bg-card px-3 py-2 text-left font-medium">{t("Module")}</th>
                {ROLES.map((r) => (
                  <th key={r.id} className="px-3 py-2 text-center font-medium">
                    {r.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {NAV.map((g) => (
                <Fragment key={g.label}>
                  <tr className="bg-card-2">
                    <td colSpan={ROLES.length + 1} className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
                      {t(g.label)}
                    </td>
                  </tr>
                  {g.items.map((i) => (
                    <tr key={i.href} className="border-b border-line/70">
                      <td className="sticky left-0 bg-card px-3 py-2 text-ink">{t(i.label)}</td>
                      {ROLES.map((r) => (
                        <td key={r.id} className="px-3 py-2 text-center">
                          {i.roles.includes(r.id) ? (
                            <Check size={16} className="inline text-ok" aria-label="Allowed" />
                          ) : (
                            <Minus size={14} className="inline text-line" aria-label="No access" />
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

interface Rule {
  id: string;
  trigger: string;
  unit: string;
  value: number;
  approver: string;
  channel: string;
  on: boolean;
}

function ApprovalRules({ onToast }: { onToast: (m: string) => void }) {
  const t = useT();
  const log = useDb((s) => s.log);
  const [rules, setRules] = useState<Rule[]>([
    { id: "credit", trigger: "Sales order exceeds customer credit limit by more than", unit: "৳", value: 0, approver: "Owner", channel: "SMS + in-app", on: true },
    { id: "discount", trigger: "Discount below list rate greater than", unit: "৳/kg", value: 1, approver: "Owner", channel: "SMS + in-app", on: true },
    { id: "purchase", trigger: "Purchase / spare requisition above", unit: "৳", value: 100_000, approver: "Owner", channel: "In-app", on: true },
    { id: "dadon", trigger: "Dadon (advance) to a supplier above", unit: "৳", value: 200_000, approver: "Owner", channel: "SMS + in-app", on: true },
    { id: "payment", trigger: "Single cash payment above", unit: "৳", value: 50_000, approver: "Mill Manager", channel: "In-app", on: false },
  ]);
  const upd = (id: string, p: Partial<Rule>) => setRules((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)));
  return (
    <Card
      pad={false}
      title={t("Approval rules")}
      actions={
        <Button
          size="sm"
          onClick={() => {
            log(`Approval rules saved (${rules.filter((r) => r.on).length} active)`, "RULES");
            onToast("Approval rules saved");
          }}
        >
          {t("Save")}
        </Button>
      }
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-max text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
              <th className="px-3 py-2 font-medium">{t("When")}</th>
              <th className="px-3 py-2 font-medium">{t("Threshold")}</th>
              <th className="px-3 py-2 font-medium">{t("Route to")}</th>
              <th className="px-3 py-2 font-medium">{t("Notify")}</th>
              <th className="px-3 py-2 text-center font-medium">{t("Active")}</th>
            </tr>
          </thead>
          <tbody>
            {rules.map((r) => (
              <tr key={r.id} className={cn("border-b border-line/70 last:border-0", !r.on && "opacity-60")}>
                <td className="px-3 py-2.5 text-ink">{r.trigger}</td>
                <td className="px-3 py-2.5">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-muted">{r.unit}</span>
                    <Input type="number" min={0} value={r.value} onChange={(e) => upd(r.id, { value: Number(e.target.value) })} className="!w-32 !py-1.5" />
                  </div>
                </td>
                <td className="px-3 py-2.5">
                  <Select
                    value={r.approver}
                    onChange={(e) => upd(r.id, { approver: e.target.value })}
                    className="!w-auto !py-1.5"
                    options={["Owner", "Mill Manager", "Accountant"].map((x) => ({ value: x, label: x }))}
                  />
                </td>
                <td className="px-3 py-2.5 text-muted">{r.channel}</td>
                <td className="px-3 py-2.5 text-center">
                  <Switch on={r.on} onChange={(v) => upd(r.id, { on: v })} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="border-t border-line px-4 py-2 text-xs text-muted">
        Blocked transactions wait in Approvals until decided. The owner gets an SMS with a one-tap link.
      </div>
    </Card>
  );
}

function AuditTrail() {
  const t = useT();
  const audit = useDb((s) => s.audit);
  const [role, setRole] = useState<"all" | Role>("all");
  const rows = role === "all" ? audit : audit.filter((a) => a.role === role);
  const cols: Col<AuditLog>[] = [
    { key: "at", header: t("Time"), cell: (a) => <span className="whitespace-nowrap">{a.at}</span> },
    { key: "role", header: t("Role"), cell: (a) => <Badge tone={a.role === "owner" ? "brand" : "neutral"}>{ROLE_LABEL[a.role] ?? a.role}</Badge> },
    { key: "action", header: t("Action"), cell: (a) => a.action },
    { key: "ref", header: t("Ref"), cell: (a) => <span className="font-mono text-xs text-muted">{a.ref || "-"}</span> },
  ];
  return (
    <Card
      pad={false}
      title={`${t("Audit Trail")} (${rows.length})`}
      actions={
        <Select
          value={role}
          onChange={(e) => setRole(e.target.value as "all" | Role)}
          className="!w-auto !py-1.5 text-xs"
          options={[{ value: "all", label: t("All roles") }, ...ROLES.map((r) => ({ value: r.id, label: r.label }))]}
        />
      }
    >
      <Table cols={cols} rows={rows} rowKey={(a) => a.id} maxRows={100} empty="No activity" />
    </Card>
  );
}

function SmsTab() {
  const t = useT();
  const sms = useDb((s) => s.sms);
  const cols: Col<SmsLog>[] = [
    { key: "at", header: t("Time"), cell: (m) => <span className="whitespace-nowrap">{m.at}</span> },
    {
      key: "to",
      header: t("To"),
      cell: (m) => (
        <div>
          <div className="font-medium">{m.to}</div>
          <div className="text-xs text-muted">{m.phone}</div>
        </div>
      ),
    },
    { key: "text", header: t("Message"), cell: (m) => <div className="max-w-xl whitespace-normal text-ink/90">{m.text}</div> },
    { key: "len", header: t("Parts"), align: "right", cell: (m) => Math.max(1, Math.ceil(m.text.length / 160)) },
  ];
  return (
    <Card pad={false} title={`${t("SMS Log")} (${sms.length})`} actions={<Badge tone="ok">Gateway: connected</Badge>}>
      <Table cols={cols} rows={sms} rowKey={(m) => m.id} maxRows={100} empty="No messages yet" />
    </Card>
  );
}

function MasterData() {
  const t = useT();
  const varieties = useDb((s) => s.varieties);
  const godowns = useDb((s) => s.godowns);
  const stock = useDb((s) => s.stock);

  const usage = useMemo(() => {
    const out: Record<string, { kg: number; items: number }> = {};
    for (const g of godowns) {
      const own: Record<string, number> = {};
      for (const [k, v] of Object.entries(stock)) if (k.startsWith(`${g.id}|`)) own[k] = v;
      const byItem = stockByItem(own);
      const pos = Object.entries(byItem).filter(([, v]) => v > 0);
      out[g.id] = { kg: pos.reduce((a, [, v]) => a + v, 0), items: pos.length };
    }
    return out;
  }, [godowns, stock]);

  const vCols: Col<Variety>[] = [
    {
      key: "name",
      header: t("Variety"),
      cell: (v) => (
        <div className="flex items-center gap-2">
          <span className="font-medium">{v.name}</span>
          <span className="text-xs text-muted">{v.nameBn}</span>
          {v.aromatic && <Badge tone="gold">Aromatic</Badge>}
        </div>
      ),
    },
    { key: "pr", header: t("Paddy rate / md"), align: "right", cell: (v) => tk(v.paddyRate) },
    { key: "pk", header: t("Paddy / kg"), align: "right", cell: (v) => `৳${num(v.paddyRate / KG_PER_MAUND, 2)}` },
    { key: "rr", header: t("Rice rate / kg"), align: "right", cell: (v) => `৳${num(v.riceRate, 2)}` },
    { key: "y", header: t("Std. yield"), align: "right", cell: (v) => pct(v.yieldRice * 100) },
  ];

  return (
    <div className="grid gap-4 xl:grid-cols-5">
      <Card pad={false} title={`${t("Varieties")} (${varieties.length})`} className="xl:col-span-3">
        <Table cols={vCols} rows={varieties} rowKey={(v) => v.id} />
      </Card>
      <Card title={`${t("Godowns")} (${godowns.length})`} className="xl:col-span-2">
        <ul className="space-y-4">
          {godowns.map((g) => {
            const u = usage[g.id];
            const p = g.capacityKg ? (u.kg / g.capacityKg) * 100 : 0;
            return (
              <li key={g.id}>
                <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
                  <span className="min-w-0 truncate">
                    <span className="font-medium text-ink">{g.name}</span> <span className="text-xs capitalize text-muted">· {g.id} · {g.kind}</span>
                  </span>
                  <span className="num shrink-0 text-xs text-muted">{g.capacityKg ? `${tons(u.kg)} / ${tons(g.capacityKg, 0)}` : "Counted in pcs"}</span>
                </div>
                {g.capacityKg ? (
                  <>
                    <Progress value={p} tone={p > 90 ? "danger" : p > 75 ? "gold" : "brand"} />
                    <div className="mt-0.5 text-xs text-muted">
                      {pct(p)} {t("utilised")} · {u.items} {t("items")}
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-muted">{t("Bags tracked in Bags & Packaging")}</div>
                )}
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}

function Settings({ onToast }: { onToast: (m: string) => void }) {
  const t = useT();
  const sendSms = useDb((s) => s.sendSms);
  const log = useDb((s) => s.log);
  const [daily, setDaily] = useState(true);
  const [preview, setPreview] = useState<string | null>(null);

  const compose = () => {
    const db = useDb.getState();
    const s = dailyStats(db).at(-1)!;
    const pending = db.approvals.filter((a) => a.status === "pending").length;
    const b = db.balances;
    return `${BRAND.product} ${s.date}: Paddy in ${tons(s.paddyInKg)} (${tkShort(s.paddyCost)}), milled ${tons(s.paddyMilledKg)}, rice ${tons(s.riceOutKg)}${s.yieldPct ? ` @ ${pct(s.yieldPct)}` : ""}. Sales ${tkShort(s.salesValue + s.byproductSales)}, collected ${tkShort(s.collections)}. Cash ${tk(b.cash)}, bank ${tkShort(b.bank)}, bKash/Nagad ${tkShort(b.bkash + b.nagad)}. Pending approvals: ${pending}.`;
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title={t("Company")} actions={<Badge tone="neutral">Read-only</Badge>}>
        <KV
          items={[
            [t("Company"), <span key="c" className="font-sans">{BRAND.company}</span>],
            [t("Bangla name"), BRAND.companyBn],
            [t("Address"), <span key="a" className="font-sans text-xs">{BRAND.address}</span>],
            [t("Phone"), BRAND.phone],
            ["BIN", BRAND.bin],
            [t("Rated capacity"), `${BRAND.capacityTonsPerDay} t/day`],
            [t("Software"), `${BRAND.product} · ${BRAND.tagline}`],
            [t("Business date"), DEMO_TODAY],
          ]}
        />
      </Card>
      <Card title={t("Notifications")}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-sm font-medium text-ink">
              {t("Daily summary SMS at 9:00 pm")}
            </div>
            <div className="mt-1 text-xs text-muted">
              {t("Sent to owner")} ({OWNER_PHONE}): {t("paddy in, milled, yield, sales, collections, cash and pending approvals")}
            </div>
          </div>
          <Switch
            on={daily}
            onChange={(v) => {
              setDaily(v);
              log(`Daily summary SMS ${v ? "enabled" : "disabled"}`, "SETTINGS");
            }}
          />
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setPreview(compose())}>
            {t("Preview")}
          </Button>
          <Button
            disabled={!daily}
            onClick={() => {
              const text = compose();
              setPreview(text);
              sendSms("Owner", OWNER_PHONE, text);
              onToast("Daily summary sent to owner");
            }}
          >
            {t("Send now")}
          </Button>
        </div>
        {preview && (
          <div className="mt-4 max-w-sm rounded-2xl bg-brand-soft p-3 text-[13px] leading-snug text-ink">
            {preview}
            <div className="mt-1 text-right text-[11px] text-muted">{preview.length} chars · {Math.ceil(preview.length / 160)} SMS</div>
          </div>
        )}
      </Card>
    </div>
  );
}

function Switch({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className={cn("relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition", on ? "bg-brand" : "bg-line")}
    >
      <span className={cn("inline-block h-5 w-5 rounded-full bg-card shadow transition", on ? "translate-x-5" : "translate-x-0.5")} />
    </button>
  );
}

function UserAccounts() {
  const users = useAuth((st) => st.users);
  const me = useAuth((st) => st.currentUser());
  const { setActive, unlock, resetPassword } = useAuth();
  const [msg, setMsg] = useState<string | null>(null);
  const clear = useCallback(() => setMsg(null), []);
  const isOwner = me?.role === "owner";
  const status = (u: (typeof users)[number]) =>
    !u.active ? <Badge tone="neutral">Deactivated</Badge> : u.lockedUntil && u.lockedUntil > Date.now() ? <Badge tone="danger">Locked</Badge> : <Badge tone="ok">Active</Badge>;
  return (
    <Card pad={false} title="User accounts" subtitle={isOwner ? "Sign-in accounts, one per person. Only the owner can manage accounts." : "Only the owner can manage accounts."}>
      <Table
        rows={users}
        rowKey={(u) => u.id}
        cols={[
          { key: "n", header: "Name", cell: (u) => <div><div>{u.name}</div><div className="font-mono text-[11.5px] font-normal text-muted">{u.username}</div></div> },
          { key: "r", header: "Role", cell: (u) => ROLE_LABEL[u.role] },
          { key: "l", header: "Last sign-in", cell: (u) => (u.lastLogin ? u.lastLogin : <span className="text-muted">Never</span>) },
          { key: "f", header: "Failed attempts", align: "right", cell: (u) => (u.failed ? <span className="text-danger">{u.failed}</span> : "0") },
          { key: "s", header: "Status", cell: (u) => <div className="flex items-center gap-1.5">{status(u)}{u.mustChange && <Badge tone="warn">Temp password</Badge>}</div> },
          {
            key: "a",
            header: "",
            cell: (u) =>
              isOwner && u.id !== me?.id ? (
                <div className="flex justify-end gap-1.5">
                  {u.lockedUntil && u.lockedUntil > Date.now() && (
                    <Button size="sm" variant="secondary" onClick={() => { unlock(u.id); setMsg(`${u.name} unlocked.`); }}>
                      Unlock
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={async () => {
                      await resetPassword(u.id, "TechBeez@2026");
                      setMsg(`Password for ${u.username} reset to the default demo password (see README).`);
                    }}
                  >
                    Reset password
                  </Button>
                  <Button size="sm" variant={u.active ? "ghost" : "secondary"} onClick={() => { setActive(u.id, !u.active); setMsg(`${u.name} ${u.active ? "deactivated" : "activated"}.`); }}>
                    {u.active ? "Deactivate" : "Activate"}
                  </Button>
                </div>
              ) : u.id === me?.id ? (
                <span className="block text-right text-xs text-muted">You</span>
              ) : null,
          },
        ]}
      />
      <Toast msg={msg} onDone={clear} />
    </Card>
  );
}
