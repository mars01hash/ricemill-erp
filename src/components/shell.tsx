"use client";

import {
  BadgeCheck,
  Bell,
  BookOpen,
  Building2,
  Calculator,
  Check,
  ChevronsLeft,
  ChevronsRight,
  ChevronDown,
  CornerDownLeft,
  Factory,
  FileBarChart,
  FileCheck2,
  FlaskConical,
  HandCoins,
  Handshake,
  IdCard,
  Landmark,
  LayoutDashboard,
  Menu,
  MessageSquareText,
  Moon,
  Package,
  ReceiptText,
  RotateCcw,
  Scale,
  Search,
  Settings,
  ShieldAlert,
  ShoppingCart,
  Sun,
  Truck,
  Users,
  Warehouse,
  Wheat,
  Wrench,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { BRAND, DEMO_TODAY } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { Logo, LogoMark } from "@/components/logo";
import { NAV, ROLES, type NavItem } from "@/lib/nav";
import { useAuth } from "@/lib/auth";
import { setActingRole, useDb, useUi } from "@/lib/store";
import type { Role } from "@/lib/types";
import { cn, fmtDate } from "@/lib/util";
import { Button, Field, Input, Modal } from "@/components/ui";

const noopSubscribe = () => () => {};

const ICONS: Record<string, React.ComponentType<{ size?: number; className?: string; strokeWidth?: number }>> = {
  LayoutDashboard, BadgeCheck, ShieldAlert, Scale, Wheat, Calculator, Factory, FlaskConical, Warehouse, Package,
  ShoppingCart, Users, Landmark, Handshake, Truck, BookOpen, HandCoins, Building2, ReceiptText, FileBarChart,
  IdCard, Wrench, FileCheck2, Settings,
};

function isActive(href: string, path: string) {
  return href === "/" ? path === "/" : path.startsWith(href.replace(/\/$/, ""));
}

function useCurrentNav() {
  const path = usePathname();
  for (const g of NAV) for (const i of g.items) if (isActive(i.href, path)) return { group: g.label, item: i };
  return { group: "Overview", item: NAV[0].items[0] };
}

function initials(name: string) {
  return name
    .replace(/^(Alhaj|Engr\.|Md\.)\s+/, "")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((x) => x[0])
    .join("");
}

/* ------------------------------------------------------------------ */
/* Sidebar                                                             */
/* ------------------------------------------------------------------ */
function SidebarNav({ onNavigate, collapsed = false }: { onNavigate?: () => void; collapsed?: boolean }) {
  const role = useUi((s) => s.role);
  const path = usePathname();
  const t = useT();
  const pending = useDb((s) => s.approvals.filter((a) => a.status === "pending").length);
  return (
    <nav className={cn("side-scroll relative flex-1 overflow-y-auto py-4", collapsed ? "space-y-3 px-3" : "space-y-5 px-3")}>
      {NAV.map((g, gi) => {
        const items = g.items.filter((i) => i.roles.includes(role));
        if (!items.length) return null;
        return (
          <div key={g.label}>
            {collapsed ? (
              gi > 0 && <div className="mx-auto mb-3 h-px w-8 bg-white/10" />
            ) : (
              <div className="mb-2 flex items-center gap-2 px-3 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-side-muted/70">
                {t(g.label)}
                <span className="h-px flex-1 bg-white/[0.06]" />
              </div>
            )}
            <ul className="space-y-1">
              {items.map((i) => {
                const Icon = ICONS[i.icon] ?? LayoutDashboard;
                const active = isActive(i.href, path);
                const badge = i.href === "/approvals/" && pending > 0 ? pending : 0;
                return (
                  <li key={i.href}>
                    <Link
                      href={i.href}
                      prefetch={false}
                      onClick={onNavigate}
                      title={collapsed ? t(i.label) : undefined}
                      className={cn(
                        "group relative flex items-center rounded-xl text-[13.5px] transition-all duration-200",
                        collapsed ? "mx-auto h-10 w-10 justify-center" : "gap-3 px-3 py-2",
                        active
                          ? "bg-gradient-to-r from-[#4f5ef0] to-[#2f6bf5] font-medium text-white shadow-[0_8px_20px_-8px_rgba(79,94,240,0.75)]"
                          : "text-side-ink hover:bg-white/[0.06] hover:text-white",
                      )}
                    >
                      <Icon size={18} strokeWidth={1.9} className={cn("shrink-0 transition-colors", active ? "text-white" : "text-side-muted group-hover:text-white")} />
                      {!collapsed && <span className="flex-1 truncate">{t(i.label)}</span>}
                      {badge > 0 &&
                        (collapsed ? (
                          <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-[#e5484d] px-1 text-[9.5px] font-bold text-white ring-2 ring-side">{badge}</span>
                        ) : (
                          <span className={cn("grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[10.5px] font-semibold", active ? "bg-white text-[#2f6bf5]" : "bg-[#e5484d] text-white")}>{badge}</span>
                        ))}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

function SidebarWorkspace() {
  return (
    <div className="mx-3 mt-3 flex items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2.5">
      <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-[#e3b75e] to-[#b7791f] text-[11px] font-bold text-[#2b1d05]">{BRAND.company.split(" ").slice(0, 2).map((w) => w[0]).join("")}</div>
      <div className="min-w-0 leading-tight">
        <div className="truncate text-[12.5px] font-semibold text-white">{BRAND.company.replace(" Ltd.", "")}</div>
        <div className="truncate text-[11px] text-side-muted">Chattogram · {BRAND.capacityTonsPerDay} t/day</div>
      </div>
    </div>
  );
}

function SidebarFooter({ collapsed = false }: { collapsed?: boolean }) {
  const role = useUi((s) => s.role);
  const user = useAuth((s) => s.currentUser());
  const viewing = ROLES.find((r) => r.id === role)!;
  const own = ROLES.find((r) => r.id === user?.role);
  const avatar = (
    <div className="relative shrink-0">
      <div className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-[#6d8bff] to-[#4f5ef0] text-[12px] font-semibold text-white ring-2 ring-white/10">{initials(user?.name ?? viewing.person)}</div>
      <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-[#4ade80] ring-2 ring-side" />
    </div>
  );
  if (collapsed)
    return (
      <div className="flex justify-center border-t border-white/[0.06] p-3" title={`${user?.name ?? viewing.person} · ${own?.label ?? ""}`}>
        {avatar}
      </div>
    );
  return (
    <div className="border-t border-white/[0.06] p-3">
      <div className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.04] p-2.5">
        {avatar}
        <div className="min-w-0 leading-tight">
          <div className="truncate text-[13px] font-medium text-white">{user?.name ?? viewing.person}</div>
          <div className="truncate text-[11.5px] text-side-muted">{own?.label}</div>
        </div>
      </div>
      {user && user.role !== role && (
        <div className="mt-2 rounded-xl border border-[#6d8bff]/30 bg-[#6d8bff]/10 px-3 py-2 text-[11.5px] text-side-ink">
          Viewing as <span className="font-semibold text-white">{viewing.label}</span>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Command palette (Ctrl/⌘ + K)                                        */
/* ------------------------------------------------------------------ */
function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const role = useUi((s) => s.role);
  const t = useT();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [idx, setIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const items = useMemo(() => {
    const all: (NavItem & { group: string })[] = [];
    for (const g of NAV) for (const i of g.items) if (i.roles.includes(role)) all.push({ ...i, group: g.label });
    const s = q.trim().toLowerCase();
    return s ? all.filter((i) => `${i.label} ${t(i.label)} ${i.group}`.toLowerCase().includes(s)) : all;
  }, [q, role, t]);
  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 10);
  }, [open]);
  if (!open) return null;
  const go = (i?: NavItem) => {
    if (!i) return;
    router.push(i.href);
    setQ("");
    setIdx(0);
    onClose();
  };
  return (
    <div className="fixed inset-0 z-[80] flex items-start justify-center bg-[#0a1220]/55 p-4 pt-[12vh] backdrop-blur-[2px]" onClick={onClose}>
      <div className="animate-in w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-card shadow-lg" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search size={18} className="text-muted" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") setIdx((x) => Math.min(items.length - 1, x + 1));
              else if (e.key === "ArrowUp") setIdx((x) => Math.max(0, x - 1));
              else if (e.key === "Enter") go(items[idx]);
              else if (e.key === "Escape") onClose();
            }}
            placeholder="Jump to a module… (gate, sales, cheques, bank…)"
            className="h-12 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-muted"
          />
          <kbd className="rounded border border-line-strong px-1.5 text-[10.5px] text-muted">ESC</kbd>
        </div>
        <ul className="max-h-[50vh] overflow-y-auto p-2">
          {items.length === 0 && <li className="px-3 py-8 text-center text-sm text-muted">No module matches “{q}”</li>}
          {items.map((i, n) => {
            const Icon = ICONS[i.icon] ?? LayoutDashboard;
            return (
              <li key={i.href}>
                <button
                  onMouseEnter={() => setIdx(n)}
                  onClick={() => go(i)}
                  className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[13.5px]", n === idx ? "bg-brand-soft text-ink" : "text-ink-2")}
                >
                  <span className={cn("grid h-8 w-8 place-items-center rounded-lg", n === idx ? "bg-card text-brand" : "bg-card-3 text-muted")}>
                    <Icon size={16} />
                  </span>
                  <span className="flex-1">
                    <span className="font-medium text-ink">{t(i.label)}</span>
                    <span className="ml-2 text-xs text-muted">{t(i.group)}</span>
                  </span>
                  {n === idx && <CornerDownLeft size={14} className="text-muted" />}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Top bar                                                             */
/* ------------------------------------------------------------------ */
function useOutside<T extends HTMLElement>(open: boolean, close: () => void) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && close();
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open, close]);
  return ref;
}

function ChangePasswordModal({ onClose }: { onClose: () => void }) {
  const changePassword = useAuth((st) => st.changePassword);
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (next !== confirm) return setErr("New passwords do not match.");
    setBusy(true);
    const r = await changePassword(cur, next);
    setBusy(false);
    if (!r.ok) return setErr(r.error ?? "Could not change password.");
    setDone(true);
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Change password"
      description="At least 8 characters, with letters and numbers."
      footer={
        done ? (
          <Button onClick={onClose}>Done</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={save} disabled={busy || !cur || !next || !confirm}>
              {busy ? "Saving…" : "Update password"}
            </Button>
          </>
        )
      }
    >
      {done ? (
        <div className="rounded-lg bg-ok-soft px-3 py-2.5 text-[13px] text-ok">Password updated. Use the new password next time you sign in.</div>
      ) : (
        <div className="space-y-3.5">
          <Field label="Current password">
            <Input type="password" value={cur} onChange={(e) => { setCur(e.target.value); setErr(""); }} autoComplete="current-password" />
          </Field>
          <Field label="New password">
            <Input type="password" value={next} onChange={(e) => { setNext(e.target.value); setErr(""); }} autoComplete="new-password" />
          </Field>
          <Field label="Confirm new password">
            <Input type="password" value={confirm} onChange={(e) => { setConfirm(e.target.value); setErr(""); }} autoComplete="new-password" />
          </Field>
          {err && <div className="rounded-lg bg-danger-soft px-3 py-2 text-[13px] text-danger">{err}</div>}
        </div>
      )}
    </Modal>
  );
}

function RoleMenu() {
  const { role, setRole } = useUi();
  const user = useAuth((st) => st.currentUser());
  const logout = useAuth((st) => st.logout);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const ref = useOutside<HTMLDivElement>(open, () => setOpen(false));
  const viewing = ROLES.find((r) => r.id === role)!;
  const own = ROLES.find((r) => r.id === user?.role);
  const isOwner = user?.role === "owner";
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} className="flex h-10 items-center gap-2.5 rounded-xl border border-line bg-card pl-1 pr-2.5 shadow-xs transition hover:bg-card-2" aria-label="Account menu">
        <span className="relative">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-[#6d8bff] to-[#4f5ef0] text-[11.5px] font-semibold text-white">{initials(user?.name ?? viewing.person)}</span>
          <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-[#22c55e] ring-2 ring-card" />
        </span>
        <span className="hidden max-w-[160px] whitespace-nowrap text-left leading-tight lg:block">
          <span className="block truncate text-[12.5px] font-semibold text-ink">{user?.name.replace(/^(Alhaj|Engr\.|Md\.)\s+/, "") ?? viewing.person}</span>
          <span className="block truncate text-[11px] text-muted">{user && user.role !== role ? `Viewing as ${viewing.label}` : own?.label}</span>
        </span>
        <ChevronDown size={14} className="text-muted" />
      </button>
      {open && (
        <div className="animate-in absolute right-0 top-12 z-40 w-72 overflow-hidden rounded-2xl border border-line bg-card shadow-lg">
          <div className="border-b border-line px-4 py-3">
            <div className="truncate text-[13.5px] font-semibold text-ink">{user?.name}</div>
            <div className="truncate text-[12px] text-muted">
              {user?.username} · {own?.label}
            </div>
            {user?.lastLogin && <div className="mt-1 text-[11.5px] text-muted">Signed in at {user.lastLogin.slice(11)}</div>}
          </div>
          {isOwner && (
            <>
              <div className="px-4 pb-1 pt-3">
                <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">View as</div>
                <div className="mt-0.5 text-xs text-muted">Preview what each role can see and do.</div>
              </div>
              <ul className="max-h-72 overflow-y-auto p-1.5">
                {ROLES.map((r) => (
                  <li key={r.id}>
                    <button
                      onClick={() => {
                        setActingRole(r.id as Role);
                        setRole(r.id as Role);
                        setOpen(false);
                      }}
                      className={cn("flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition", r.id === role ? "bg-brand-soft" : "hover:bg-card-2")}
                    >
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-card-3 text-[11px] font-semibold text-ink-2">{initials(r.person)}</span>
                      <span className="min-w-0 flex-1 leading-tight">
                        <span className="block truncate text-[13px] font-medium text-ink">{r.label}</span>
                        <span className="block truncate text-[11.5px] text-muted">{r.person}</span>
                      </span>
                      {r.id === role && <Check size={15} className="text-brand" />}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="border-t border-line p-1.5">
            <button
              onClick={() => {
                setOpen(false);
                setPwOpen(true);
              }}
              className="flex w-full items-center rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-ink-2 transition hover:bg-card-2"
            >
              Change password
            </button>
            <button
              onClick={() => {
                setOpen(false);
                logout("manual");
                router.replace("/login");
              }}
              className="flex w-full items-center rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-danger transition hover:bg-danger-soft"
            >
              Sign out
            </button>
          </div>
        </div>
      )}
      {pwOpen && <ChangePasswordModal onClose={() => setPwOpen(false)} />}
    </div>
  );
}

function SmsMenu() {
  const sms = useDb((s) => s.sms);
  const today = sms.filter((m) => m.at.startsWith(DEMO_TODAY)).length;
  const t = useT();
  const [open, setOpen] = useState(false);
  const ref = useOutside<HTMLDivElement>(open, () => setOpen(false));
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} className="relative grid h-8 w-8 place-items-center rounded-lg text-ink-2 transition hover:bg-card-3 hover:text-ink" aria-label="Messages sent" title="SMS sent">
        <Bell size={17} />
        {today > 0 && (
          <span className="absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-gradient-to-br from-[#ff6b6b] to-[#e5484d] px-1 text-[10px] font-bold text-white ring-2 ring-card">{today > 9 ? "9+" : today}</span>
        )}
      </button>
      {open && (
        <div className="animate-in absolute right-0 top-12 z-40 w-[22rem] overflow-hidden rounded-2xl border border-line bg-card shadow-lg">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <div className="text-[13px] font-semibold text-ink">{t("SMS Log")}</div>
            <span className="text-xs text-muted">{sms.length} sent</span>
          </div>
          <ul className="max-h-96 divide-y divide-line overflow-y-auto">
            {sms.slice(0, 15).map((m) => (
              <li key={m.id} className="flex gap-3 px-4 py-3">
                <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-soft text-brand">
                  <MessageSquareText size={14} />
                </span>
                <div className="min-w-0 text-[12.5px]">
                  <div className="flex justify-between gap-2">
                    <b className="truncate font-medium text-ink">{m.to}</b>
                    <span className="shrink-0 text-muted">{m.at.slice(11) || m.at.slice(5)}</span>
                  </div>
                  <div className="mt-0.5 line-clamp-2 text-muted">{m.text}</div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Topbar({ onSearch }: { onSearch: () => void }) {
  const { lang, setLang, theme, setTheme, setSidebar } = useUi();
  const reset = useDb((s) => s.reset);
  const t = useT();
  const cur = useCurrentNav();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const dateLabel = new Date(DEMO_TODAY + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const iconBtn = "grid h-8 w-8 place-items-center rounded-lg text-ink-2 transition hover:bg-card-3 hover:text-ink";
  return (
    <header
      className={cn(
        "no-print sticky top-0 z-30 border-b transition-[background-color,box-shadow,border-color] duration-200",
        scrolled ? "border-line/80 bg-card/75 shadow-[0_10px_30px_-20px_rgba(15,29,51,0.35)] backdrop-blur-xl" : "border-transparent bg-bg/70 backdrop-blur-md",
      )}
    >
      <div className="mx-auto flex h-16 max-w-[1440px] items-center gap-3 px-4 sm:px-6">
        <button className="grid h-10 w-10 place-items-center rounded-xl border border-line bg-card text-ink-2 shadow-xs hover:bg-card-2 lg:hidden" onClick={() => setSidebar(true)} aria-label="Open menu">
          <Menu size={19} />
        </button>

        <div className="hidden min-w-0 leading-tight sm:block">
          <div className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted">{t(cur.group)}</div>
          <div className="truncate text-[15px] font-semibold tracking-tight text-ink">{t(cur.item.label)}</div>
        </div>

        <div className="flex-1" />

        <button
          onClick={onSearch}
          className="group hidden h-10 w-64 items-center gap-2.5 rounded-xl border border-line bg-card px-3.5 text-[13px] text-muted shadow-xs transition hover:border-brand/40 hover:shadow-[0_0_0_4px_var(--brand-ring)] md:flex xl:w-80"
        >
          <Search size={16} className="transition group-hover:text-brand" />
          <span className="flex-1 truncate whitespace-nowrap text-left">Search modules…</span>
          <kbd className="rounded-md border border-line bg-card-2 px-1.5 py-0.5 font-sans text-[10.5px] font-medium text-muted">Ctrl K</kbd>
        </button>
        <button onClick={onSearch} className="grid h-10 w-10 place-items-center rounded-xl border border-line bg-card text-ink-2 shadow-xs md:hidden" aria-label="Search">
          <Search size={18} />
        </button>

        <div className="num hidden h-10 items-center rounded-xl border border-line bg-card px-3.5 text-[12.5px] font-medium text-ink-2 shadow-xs 2xl:flex">{dateLabel}</div>

        <div className="flex h-10 items-center gap-0.5 rounded-xl border border-line bg-card p-1 shadow-xs">
          <button onClick={() => setLang(lang === "en" ? "bn" : "en")} className="h-8 rounded-lg px-2.5 text-[12.5px] font-semibold text-ink-2 transition hover:bg-card-3 hover:text-ink" title="Language / ভাষা">
            {lang === "en" ? "বাংলা" : "EN"}
          </button>
          <span className="mx-0.5 h-5 w-px bg-line" />
          <button onClick={() => setTheme(theme === "light" ? "dark" : "light")} className={iconBtn} aria-label="Toggle theme" title={theme === "light" ? "Dark mode" : "Light mode"}>
            {theme === "light" ? <Moon size={17} /> : <Sun size={17} />}
          </button>
          <SmsMenu />
          <button
            onClick={() => {
              if (confirm("Reset all demo data to the starting point?")) reset();
            }}
            className={cn(iconBtn, "hidden md:grid")}
            title={t("Reset demo data")}
            aria-label={t("Reset demo data")}
          >
            <RotateCcw size={16} />
          </button>
        </div>

        <RoleMenu />
      </div>
    </header>
  );
}

/* ------------------------------------------------------------------ */
/* SMS toast preview                                                   */
/* ------------------------------------------------------------------ */
function SmsPreview() {
  const sms = useDb((s) => s.sms);
  const first = sms[0]?.id;
  const prev = useRef(first);
  const [show, setShow] = useState<null | (typeof sms)[number]>(null);
  useEffect(() => {
    if (first && prev.current && first !== prev.current) {
      setShow(sms[0]);
      const t = setTimeout(() => setShow(null), 6000);
      prev.current = first;
      return () => clearTimeout(t);
    }
    prev.current = first;
  }, [first, sms]);
  if (!show) return null;
  return (
    <div className="animate-in no-print fixed bottom-5 right-5 z-[70] w-[21rem] overflow-hidden rounded-2xl border border-line bg-card shadow-lg">
      <div className="flex items-center gap-2 border-b border-line bg-card-2 px-4 py-2.5 text-[12px] text-muted">
        <MessageSquareText size={14} className="text-brand" />
        SMS delivered to <b className="truncate font-medium text-ink">{show.to}</b>
        <button className="ml-auto rounded p-0.5 hover:bg-card-3" onClick={() => setShow(null)} aria-label="Dismiss">
          <X size={14} />
        </button>
      </div>
      <div className="p-4">
        <div className="rounded-2xl rounded-tl-sm bg-brand-soft px-3.5 py-2.5 text-[13px] leading-snug text-ink">{show.text}</div>
        <div className="mt-1.5 text-right text-[11px] text-muted">{show.phone} · just now</div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* App shell                                                           */
/* ------------------------------------------------------------------ */
export function AppShell({ children }: { children: ReactNode }) {
  // true only on the client: the store lives in localStorage, so render after hydration
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const theme = useUi((s) => s.theme);
  const lang = useUi((s) => s.lang);
  const open = useUi((s) => s.sidebarOpen);
  const setSidebar = useUi((s) => s.setSidebar);
  const collapsed = useUi((s) => s.collapsed);
  const setCollapsed = useUi((s) => s.setCollapsed);
  const session = useAuth((s) => s.session);
  const isValid = useAuth((s) => s.isValid);
  const logout = useAuth((s) => s.logout);
  const authed = !!session && isValid();
  const path = usePathname();
  const router = useRouter();
  const onLogin = path.startsWith("/login");
  const isPublic = onLogin || path.startsWith("/credits");
  const [palette, setPalette] = useState(false);
  useEffect(() => {
    if (!mounted) return;
    if (!authed && !isPublic) {
      if (session) logout("expired");
      router.replace("/login");
    }
    if (authed && onLogin) router.replace("/");
  }, [mounted, authed, onLogin, isPublic, router, session, logout]);
  // session expiry while the app is open
  useEffect(() => {
    if (!session) return;
    const id = setInterval(() => {
      if (!useAuth.getState().isValid()) {
        useAuth.getState().logout("expired");
        router.replace("/login");
      }
    }, 30_000);
    return () => clearInterval(id);
  }, [session, router]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.lang = lang === "bn" ? "bn" : "en";
  }, [theme, lang]);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  if (mounted && isPublic) return <>{children}</>;
  if (!mounted || !authed)
    return (
      <div className="grid min-h-screen place-items-center bg-bg">
        <div className="flex flex-col items-center gap-3 text-muted">
          <LogoMark size={52} className="animate-pulse" />
          <span className="text-sm">Loading {BRAND.product}…</span>
        </div>
      </div>
    );

  const sidebar = (onNav?: () => void, rail = false) => (
    <div className="relative flex h-full flex-col overflow-hidden bg-gradient-to-b from-[#0f1d33] via-[#0d1a2f] to-[#091325]">
      <div aria-hidden className="pointer-events-none absolute -left-24 -top-24 h-64 w-64 rounded-full bg-[#4f5ef0]/20 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-24 -right-28 h-64 w-64 rounded-full bg-[#2f6bf5]/10 blur-3xl" />
      <div className={cn("relative flex h-[60px] shrink-0 items-center border-b border-white/[0.06]", rail ? "justify-center px-2" : "justify-between px-5")}>
        {rail ? <LogoMark size={32} onDark /> : <Logo onDark sub="by TechBeez" />}
        {onNav && (
          <button onClick={onNav} className="rounded-md p-1 text-side-muted hover:text-white lg:hidden" aria-label="Close menu">
            <X size={18} />
          </button>
        )}
      </div>
      {!rail && <SidebarWorkspace />}
      <SidebarNav onNavigate={onNav} collapsed={rail} />
      <SidebarFooter collapsed={rail} />
    </div>
  );

  return (
    <div className="min-h-screen bg-bg">
      <aside className={cn("no-print fixed inset-y-0 left-0 z-40 hidden transition-[width] duration-200 lg:block", collapsed ? "w-[76px]" : "w-[256px]")}>
        {sidebar(undefined, collapsed)}
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="absolute -right-3 top-[72px] z-10 grid h-6 w-6 place-items-center rounded-full border border-line-strong bg-card text-ink-2 shadow-sm transition hover:bg-card-2 hover:text-ink"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <ChevronsRight size={13} /> : <ChevronsLeft size={13} />}
        </button>
      </aside>
      {open && (
        <div className="no-print fixed inset-0 z-50 lg:hidden" onClick={() => setSidebar(false)}>
          <div className="absolute inset-0 bg-black/50" />
          <aside className="animate-in absolute inset-y-0 left-0 w-[272px] shadow-lg" onClick={(e) => e.stopPropagation()}>
            {sidebar(() => setSidebar(false))}
          </aside>
        </div>
      )}
      <div className={cn("flex min-h-screen flex-col transition-[padding] duration-200", collapsed ? "lg:pl-[76px]" : "lg:pl-[256px]")}>
        <Topbar onSearch={() => setPalette(true)} />
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:py-8">{children}</main>
        <AppFooter />
      </div>
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
      <SmsPreview />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Footer                                                              */
/* ------------------------------------------------------------------ */
function AppFooter() {
  return (
    <footer className="no-print border-t border-line bg-card">
      <div className="mx-auto flex max-w-[1440px] items-center gap-2.5 px-4 py-4 text-[13px] text-muted sm:px-6">
        <LogoMark size={22} />
        <span>
          © {DEMO_TODAY.slice(0, 4)} <span className="font-semibold text-ink">TechBeez Technology, USA</span>. All rights reserved.
        </span>
        <Link prefetch={false} href="/credits/" className="ml-auto text-[12px] text-muted hover:text-ink hover:underline">
          Image credits
        </Link>
      </div>
    </footer>
  );
}

/* ------------------------------------------------------------------ */
/* Printable documents                                                 */
/* ------------------------------------------------------------------ */
export function PrintSheet({ children, hideButton }: { children: ReactNode; hideButton?: boolean }) {
  return (
    <div>
      <div className="print-area overflow-x-auto rounded-xl border border-line bg-white p-7 text-[13px] text-black shadow-xs">
        {children}
        <div className="mt-6 flex items-center justify-between border-t border-gray-200 pt-2 text-[10px] text-gray-500">
          <span>Computer-generated document</span>
          <span>Generated by TB-ERP · TechBeez</span>
        </div>
      </div>
      <div className={hideButton ? "hidden" : "no-print mt-4 flex justify-end"}>
        <button onClick={() => window.print()} className="inline-flex h-9 items-center rounded-lg bg-brand px-4 text-[13.5px] font-medium text-brand-ink shadow-xs hover:bg-brand-2">
          Print
        </button>
      </div>
    </div>
  );
}

export function DocHeader({ title, no, date }: { title: string; no: string; date: string }) {
  return (
    <div className="mb-5 flex items-start justify-between border-b-2 border-[#2563eb] pb-4">
      <div className="flex items-start gap-3">
        <div className="grid h-10 w-10 place-items-center rounded-lg bg-[#0f1d33] text-white">
          <Wheat size={20} />
        </div>
        <div>
          <div className="text-[17px] font-bold leading-tight">{BRAND.company}</div>
          <div className="text-[11.5px] text-gray-600">{BRAND.address}</div>
          <div className="text-[11.5px] text-gray-600">
            Phone {BRAND.phone} · BIN {BRAND.bin}
          </div>
        </div>
      </div>
      <div className="text-right">
        <div className="text-[15px] font-bold uppercase tracking-wide text-[#2563eb]">{title}</div>
        <div className="text-[11.5px] text-gray-600">No: {no}</div>
        <div className="text-[11.5px] text-gray-600">Date: {fmtDate(date)}</div>
      </div>
    </div>
  );
}
