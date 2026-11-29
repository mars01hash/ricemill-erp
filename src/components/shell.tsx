"use client";

import {
  BadgeCheck,
  Bell,
  BookOpen,
  Building2,
  Calculator,
  Factory,
  FileBarChart,
  FileCheck2,
  FlaskConical,
  HandCoins,
  Handshake,
  IdCard,
  Landmark,
  Languages,
  LayoutDashboard,
  Menu,
  MessageSquareText,
  Moon,
  Package,
  ReceiptText,
  RotateCcw,
  Scale,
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
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

const noopSubscribe = () => () => {};
import { BRAND, DEMO_TODAY } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { NAV, ROLES } from "@/lib/nav";
import { setActingRole, useDb, useUi } from "@/lib/store";
import type { Role } from "@/lib/types";
import { cn, fmtDate } from "@/lib/util";

const ICONS: Record<string, React.ComponentType<{ size?: number; className?: string }>> = {
  LayoutDashboard, BadgeCheck, ShieldAlert, Scale, Wheat, Calculator, Factory, FlaskConical, Warehouse, Package,
  ShoppingCart, Users, Landmark, Handshake, Truck, BookOpen, HandCoins, Building2, ReceiptText, FileBarChart,
  IdCard, Wrench, FileCheck2, Settings,
};

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="grid h-9 w-9 place-items-center rounded-lg bg-brand text-white dark:text-black">
        <Wheat size={20} />
      </div>
      <div className="leading-tight">
        <div className="text-[15px] font-bold text-ink">{BRAND.product}</div>
        <div className="text-[11px] text-muted">{BRAND.tagline}</div>
      </div>
    </div>
  );
}

function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const role = useUi((s) => s.role);
  const path = usePathname();
  const t = useT();
  const pending = useDb((s) => s.approvals.filter((a) => a.status === "pending").length);
  return (
    <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {NAV.map((g) => {
        const items = g.items.filter((i) => i.roles.includes(role));
        if (!items.length) return null;
        return (
          <div key={g.label}>
            <div className="mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-muted/80">{t(g.label)}</div>
            <ul className="space-y-0.5">
              {items.map((i) => {
                const Icon = ICONS[i.icon] ?? LayoutDashboard;
                const active = i.href === "/" ? path === "/" : path.startsWith(i.href.replace(/\/$/, ""));
                return (
                  <li key={i.href}>
                    <Link
                      href={i.href}
                      prefetch={false}
                      onClick={onNavigate}
                      className={cn(
                        "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition",
                        active ? "bg-brand-soft font-semibold text-brand" : "text-ink/80 hover:bg-card-2 hover:text-ink",
                      )}
                    >
                      <Icon size={17} className={active ? "text-brand" : "text-muted"} />
                      <span className="flex-1">{t(i.label)}</span>
                      {i.href === "/approvals/" && pending > 0 && (
                        <span className="rounded-full bg-danger px-1.5 text-[11px] font-semibold text-white">{pending}</span>
                      )}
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
    <div className="no-print fixed bottom-4 right-4 z-[70] w-80 rounded-2xl border border-line bg-card p-3 shadow-2xl">
      <div className="mb-1 flex items-center gap-2 text-xs text-muted">
        <MessageSquareText size={14} className="text-brand" /> SMS sent to <b className="text-ink">{show.to}</b>
        <button className="ml-auto" onClick={() => setShow(null)} aria-label="Close">
          <X size={14} />
        </button>
      </div>
      <div className="rounded-xl bg-brand-soft p-2.5 text-[13px] leading-snug text-ink">{show.text}</div>
      <div className="mt-1 text-right text-[11px] text-muted">{show.phone}</div>
    </div>
  );
}

function Topbar() {
  const { role, setRole, lang, setLang, theme, setTheme, setSidebar } = useUi();
  const reset = useDb((s) => s.reset);
  const sms = useDb((s) => s.sms);
  const t = useT();
  const [smsOpen, setSmsOpen] = useState(false);
  const person = ROLES.find((r) => r.id === role)!;
  return (
    <header className="no-print sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-card/90 px-3 backdrop-blur sm:px-5">
      <button className="rounded-md p-1.5 text-muted hover:bg-card-2 lg:hidden" onClick={() => setSidebar(true)} aria-label="Menu">
        <Menu size={20} />
      </button>
      <div className="hidden min-w-0 flex-1 sm:block">
        <div className="truncate text-sm font-semibold text-ink">{lang === "bn" ? BRAND.companyBn : BRAND.company}</div>
        <div className="text-xs text-muted">
          {t("Today")}: {fmtDate(DEMO_TODAY)} · Capacity {BRAND.capacityTonsPerDay} t/day
        </div>
      </div>
      <div className="flex-1 sm:hidden" />
      <label className="flex items-center gap-1.5 text-xs text-muted">
        <span className="hidden md:inline">{t("Viewing as")}</span>
        <select
          value={role}
          onChange={(e) => {
            setActingRole(e.target.value as Role);
            setRole(e.target.value as Role);
          }}
          className="max-w-[150px] rounded-lg border border-line bg-card px-2 py-1.5 text-sm font-medium text-ink"
          title={person.person}
        >
          {ROLES.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label}
            </option>
          ))}
        </select>
      </label>
      <button onClick={() => setLang(lang === "en" ? "bn" : "en")} className="flex items-center gap-1 rounded-lg border border-line px-2 py-1.5 text-xs font-medium text-ink hover:bg-card-2" title="Language">
        <Languages size={15} /> {lang === "en" ? "বাংলা" : "EN"}
      </button>
      <button onClick={() => setTheme(theme === "light" ? "dark" : "light")} className="rounded-lg border border-line p-1.5 text-ink hover:bg-card-2" aria-label="Theme">
        {theme === "light" ? <Moon size={16} /> : <Sun size={16} />}
      </button>
      <div className="relative">
        <button onClick={() => setSmsOpen((o) => !o)} className="relative rounded-lg border border-line p-1.5 text-ink hover:bg-card-2" aria-label="SMS log">
          <Bell size={16} />
          <span className="absolute -right-1 -top-1 rounded-full bg-gold px-1 text-[10px] font-bold text-white">{Math.min(sms.length, 99)}</span>
        </button>
        {smsOpen && (
          <div className="absolute right-0 top-10 z-40 w-80 rounded-xl border border-line bg-card p-2 shadow-xl">
            <div className="px-2 py-1 text-xs font-semibold text-muted">{t("SMS Log")}</div>
            <ul className="max-h-80 space-y-1.5 overflow-y-auto">
              {sms.slice(0, 15).map((m) => (
                <li key={m.id} className="rounded-lg bg-card-2 p-2 text-xs">
                  <div className="flex justify-between text-muted">
                    <b className="truncate text-ink">{m.to}</b>
                    <span>{m.at.slice(5)}</span>
                  </div>
                  <div className="mt-0.5 text-ink/90">{m.text}</div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <button
        onClick={() => {
          if (confirm("Reset all demo data to the starting point?")) reset();
        }}
        className="hidden items-center gap-1 rounded-lg border border-line px-2 py-1.5 text-xs text-muted hover:bg-card-2 hover:text-ink md:flex"
        title={t("Reset demo data")}
      >
        <RotateCcw size={14} /> {t("Reset demo data")}
      </button>
    </header>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  // true only on the client: the store lives in localStorage, so render after hydration
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const theme = useUi((s) => s.theme);
  const lang = useUi((s) => s.lang);
  const open = useUi((s) => s.sidebarOpen);
  const setSidebar = useUi((s) => s.setSidebar);
  const role = useUi((s) => s.role);
  const person = ROLES.find((r) => r.id === role)!;
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.lang = lang === "bn" ? "bn" : "en";
  }, [theme, lang]);

  if (!mounted)
    return (
      <div className="grid min-h-screen place-items-center bg-bg">
        <div className="flex flex-col items-center gap-3 text-muted">
          <Wheat className="animate-pulse text-brand" size={36} />
          <span className="text-sm">Loading {BRAND.product}…</span>
        </div>
      </div>
    );

  const sidebar = (onNav?: () => void) => (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center justify-between border-b border-line px-4">
        <Logo />
        {onNav && (
          <button onClick={onNav} className="rounded-md p-1 text-muted lg:hidden" aria-label="Close menu">
            <X size={18} />
          </button>
        )}
      </div>
      <SidebarNav onNavigate={onNav} />
      <div className="border-t border-line p-3">
        <div className="flex items-center gap-2.5 rounded-lg bg-card-2 p-2">
          <div className="grid h-8 w-8 place-items-center rounded-full bg-gold-soft text-xs font-bold text-gold">
            {person.person.split(" ").slice(-2).map((x) => x[0]).join("")}
          </div>
          <div className="min-w-0 leading-tight">
            <div className="truncate text-sm font-medium text-ink">{person.person}</div>
            <div className="text-xs text-muted">{person.label}</div>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-bg">
      <aside className="no-print fixed inset-y-0 left-0 z-40 hidden w-64 border-r border-line bg-card lg:block">{sidebar()}</aside>
      {open && (
        <div className="no-print fixed inset-0 z-50 lg:hidden" onClick={() => setSidebar(false)}>
          <div className="absolute inset-0 bg-black/40" />
          <aside className="absolute inset-y-0 left-0 w-72 bg-card shadow-xl" onClick={(e) => e.stopPropagation()}>
            {sidebar(() => setSidebar(false))}
          </aside>
        </div>
      )}
      <div className="lg:pl-64">
        <Topbar />
        <main className="mx-auto max-w-[1400px] px-4 py-5 sm:px-6">{children}</main>
      </div>
      <SmsPreview />
    </div>
  );
}

/** Print wrapper: renders children in a printable sheet with a Print button. */
export function PrintSheet({ children, hideButton }: { children: ReactNode; hideButton?: boolean }) {
  return (
    <div>
      <div className="print-area overflow-x-auto rounded-lg border border-line bg-white p-6 text-[13px] text-black">{children}</div>
      <div className={hideButton ? "hidden" : "no-print mt-3 flex justify-end"}>
        <button onClick={() => window.print()} className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white">
          Print
        </button>
      </div>
    </div>
  );
}

export function DocHeader({ title, no, date }: { title: string; no: string; date: string }) {
  return (
    <div className="mb-4 flex items-start justify-between border-b-2 border-black pb-3">
      <div>
        <div className="text-lg font-bold">{BRAND.company}</div>
        <div className="text-xs">{BRAND.address}</div>
        <div className="text-xs">
          Phone {BRAND.phone} · BIN {BRAND.bin}
        </div>
      </div>
      <div className="text-right">
        <div className="text-base font-bold uppercase">{title}</div>
        <div className="text-xs">No: {no}</div>
        <div className="text-xs">Date: {fmtDate(date)}</div>
      </div>
    </div>
  );
}
