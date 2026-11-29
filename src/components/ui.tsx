"use client";

import { ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, Inbox, X } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";
import { cn } from "@/lib/util";

/* ------------------------------------------------------------------ */
/* Page header                                                         */
/* ------------------------------------------------------------------ */
export function PageHeader({ title, subtitle, actions, crumbs }: { title: string; subtitle?: ReactNode; actions?: ReactNode; crumbs?: string[] }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {crumbs && crumbs.length > 0 && (
          <nav className="mb-1.5 flex items-center gap-1 text-xs font-medium text-muted">
            {crumbs.map((c, i) => (
              <span key={c} className="flex items-center gap-1">
                {i > 0 && <ChevronRight size={12} className="opacity-60" />}
                {c}
              </span>
            ))}
          </nav>
        )}
        <h1 className="text-[22px] font-semibold leading-tight tracking-tight text-ink sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-1.5 max-w-3xl text-[13.5px] leading-relaxed text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Card                                                                */
/* ------------------------------------------------------------------ */
export function Card({ title, subtitle, actions, children, className, pad = true }: { title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  const hasHeader = !!(title || actions);
  return (
    <section className={cn("min-w-0 overflow-hidden rounded-2xl border border-line/80 bg-card shadow-card transition-shadow duration-200 hover:shadow-card-hover", className)}>
      {hasHeader && (
        <header className={cn("flex items-start justify-between gap-3 px-5 pt-4", pad ? "pb-1" : "border-b border-line pb-3.5")}>
          <div className="min-w-0">
            {title && (
              <h2 className="flex items-center gap-2 text-[14.5px] font-semibold tracking-tight text-ink">
                <span aria-hidden className="h-3.5 w-1 shrink-0 rounded-full bg-gradient-to-b from-indigo to-brand" />
                <span className="truncate">{title}</span>
              </h2>
            )}
            {subtitle && <p className="mt-1 pl-3 text-xs leading-snug text-muted">{subtitle}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2 pt-0.5">{actions}</div>}
        </header>
      )}
      <div className={pad ? (hasHeader ? "px-5 pb-5 pt-3" : "p-5") : ""}>{children}</div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Badge (status pill with dot)                                        */
/* ------------------------------------------------------------------ */
type Tone = "neutral" | "brand" | "gold" | "ok" | "warn" | "danger" | "info";
const toneCls: Record<Tone, string> = {
  neutral: "bg-card-3 text-ink-2 ring-line-strong/60",
  brand: "bg-brand-soft text-brand ring-brand/15",
  gold: "bg-gold-soft text-gold ring-gold/20",
  ok: "bg-ok-soft text-ok ring-ok/15",
  warn: "bg-warn-soft text-warn ring-warn/20",
  danger: "bg-danger-soft text-danger ring-danger/15",
  info: "bg-info-soft text-info ring-info/15",
};
const dotCls: Record<Tone, string> = {
  neutral: "bg-muted",
  brand: "bg-brand",
  gold: "bg-gold",
  ok: "bg-ok",
  warn: "bg-warn",
  danger: "bg-danger",
  info: "bg-info",
};
export function Badge({ tone = "neutral", children, className, dot = true }: { tone?: Tone; children: ReactNode; className?: string; dot?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11.5px] font-medium ring-1 ring-inset", toneCls[tone], className)}>
      {dot && <span className={cn("h-1.5 w-1.5 rounded-full", dotCls[tone])} />}
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Sparkline (12-ish points, de-emphasis line, last point accented)    */
/* ------------------------------------------------------------------ */
export function Sparkline({ data, className, full = false }: { data: number[]; className?: string; full?: boolean }) {
  const gid = useId().replace(/:/g, "");
  if (data.length < 2) return null;
  const w = full ? 240 : 96,
    h = full ? 44 : 28,
    p = 3;
  const min = Math.min(...data),
    max = Math.max(...data);
  const span = max - min || 1;
  const x = (i: number) => p + (i / (data.length - 1)) * (w - 2 * p);
  const y = (v: number) => h - p - ((v - min) / span) * (h - 2 * p - (full ? 6 : 0));
  const d = data.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio={full ? "none" : undefined} className={cn(full ? "block h-11 w-full" : "h-7 w-24", className)} aria-hidden>
      <defs>
        <linearGradient id={`spark-${gid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--series-1)" stopOpacity={full ? 0.22 : 0.14} />
          <stop offset="1" stopColor="var(--series-1)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${d} L${x(data.length - 1)} ${h} L${x(0)} ${h} Z`} fill={`url(#spark-${gid})`} />
      <path d={d} fill="none" stroke="var(--series-1)" strokeOpacity={full ? 0.85 : 0.7} strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Stat tile                                                           */
/* ------------------------------------------------------------------ */
export function Delta({ value, goodWhenUp = true, suffix = "%", label }: { value: number; goodWhenUp?: boolean; suffix?: string; label?: string }) {
  if (!Number.isFinite(value)) return null;
  const up = value >= 0;
  const good = up === goodWhenUp;
  return (
    <span className={cn("inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11.5px] font-semibold", good ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger")}>
      {up ? <ArrowUpRight size={12} strokeWidth={2.5} /> : <ArrowDownRight size={12} strokeWidth={2.5} />}
      {Math.abs(value).toFixed(1)}
      {suffix}
      {label && <span className="ml-1 font-medium text-muted">{label}</span>}
    </span>
  );
}

export function Stat({ label, value, sub, delta, spark }: { label: string; value: ReactNode; sub?: ReactNode; tone?: Tone; icon?: ReactNode; delta?: ReactNode; spark?: number[] }) {
  return (
    <div className="group relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-line/80 bg-card shadow-card transition duration-200 hover:-translate-y-0.5 hover:shadow-card-hover">
      <div aria-hidden className="pointer-events-none absolute -right-12 -top-12 h-32 w-32 rounded-full bg-brand/[0.07] blur-2xl transition duration-300 group-hover:bg-brand/[0.12]" />
      <div className="relative flex flex-1 flex-col p-4 sm:p-5">
        <span className="text-[12.5px] font-medium text-muted">{label}</span>
        <div className="num mt-2 text-[28px] font-semibold leading-none tracking-tight text-ink">{value}</div>
        {delta && <div className="mt-2.5">{delta}</div>}
        {sub && <div className="mt-2 text-xs leading-snug text-muted">{sub}</div>}
      </div>
      {spark && <Sparkline data={spark} full className="relative mt-auto" />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Buttons                                                             */
/* ------------------------------------------------------------------ */
type BtnVariant = "primary" | "secondary" | "ghost" | "danger" | "gold";
const btnCls: Record<BtnVariant, string> = {
  primary:
    "bg-gradient-to-b from-[#3b74f0] to-brand text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_1px_2px_rgba(15,29,51,0.12),0_6px_16px_-6px_rgba(37,99,235,0.55)] hover:from-[#4a80f5] hover:to-brand-2 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_4px_rgba(15,29,51,0.12),0_10px_22px_-8px_rgba(37,99,235,0.65)] dark:from-[#6d9bff] dark:to-brand dark:text-[#071226]",
  gold:
    "bg-gradient-to-b from-[#6774f5] to-indigo text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_1px_2px_rgba(15,29,51,0.12),0_6px_16px_-6px_rgba(79,94,240,0.55)] hover:brightness-110 dark:text-[#071226]",
  secondary: "border border-line-strong bg-card text-ink shadow-[0_1px_2px_rgba(15,29,51,0.06)] hover:border-brand/35 hover:bg-card-2 hover:text-ink",
  ghost: "text-ink-2 hover:bg-card-3 hover:text-ink",
  danger:
    "bg-gradient-to-b from-[#e0504c] to-danger text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_6px_16px_-6px_rgba(196,50,47,0.5)] hover:brightness-110 dark:text-black",
};
export function Button({ variant = "primary", size = "md", className, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: "sm" | "md" }) {
  return (
    <button
      {...p}
      className={cn(
        "inline-flex select-none items-center justify-center gap-1.5 whitespace-nowrap font-semibold tracking-[-0.005em] transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--brand-ring)] disabled:pointer-events-none disabled:opacity-50",
        size === "sm" ? "h-8 rounded-lg px-3 text-[12.5px]" : "h-10 rounded-xl px-4 text-[13.5px]",
        btnCls[variant],
        className,
      )}
    />
  );
}

/* ------------------------------------------------------------------ */
/* Form controls                                                       */
/* ------------------------------------------------------------------ */
export function Field({ label, children, hint, className }: { label: string; children: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <label className={cn("group/field block", className)}>
      <span className="mb-1.5 block text-[12.5px] font-semibold text-ink-2 transition-colors group-focus-within/field:text-brand">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-[11.5px] leading-snug text-muted">{hint}</span>}
    </label>
  );
}

const inputCls =
  "h-10 w-full rounded-xl border border-line-strong bg-card px-3.5 text-[13.5px] text-ink shadow-[inset_0_1px_2px_rgba(15,29,51,0.04)] outline-none transition duration-150 focus-visible:outline-none placeholder:text-muted/80 hover:border-[color-mix(in_oklab,var(--brand)_35%,var(--border-strong))] focus:border-brand focus:bg-card focus:shadow-[0_0_0_4px_var(--brand-ring)] disabled:cursor-not-allowed disabled:bg-card-2 disabled:text-muted";
export function Input(p: React.ComponentProps<"input">) {
  return <input {...p} className={cn(inputCls, "num", p.className)} />;
}
export function Select({ options, ...p }: React.SelectHTMLAttributes<HTMLSelectElement> & { options: { value: string; label: string }[] }) {
  return (
    <select {...p} className={cn(inputCls, "tb-select cursor-pointer appearance-none pr-10", p.className)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

/* ------------------------------------------------------------------ */
/* Pagination                                                          */
/* ------------------------------------------------------------------ */
export const PAGE_SIZES = [10, 25, 50, 100];
export type Pager = { page: number; pageCount: number; size: number; total: number; start: number; setPage: (n: number) => void; setSize: (n: number) => void };

/** Client-side paging over an in-memory list. */
export function usePagination<T>(rows: T[], initialSize = 10) {
  const [size, setSizeState] = useState(initialSize);
  const [page, setPage] = useState(1);
  // A filter or tab that changes the row count starts again from page 1.
  const [prevTotal, setPrevTotal] = useState(rows.length);
  if (prevTotal !== rows.length) {
    setPrevTotal(rows.length);
    setPage(1);
  }
  const pageCount = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(page, pageCount);
  const start = (current - 1) * size;
  return {
    page: current,
    pageCount,
    size,
    total: rows.length,
    start,
    rows: rows.slice(start, start + size),
    setPage: (n: number) => setPage(Math.min(Math.max(1, n), pageCount)),
    setSize: (n: number) => {
      setSizeState(n);
      setPage(1);
    },
  };
}

function pageList(page: number, count: number): (number | "gap")[] {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i + 1);
  const set = new Set([1, count, page - 1, page, page + 1]);
  if (page <= 3) [2, 3, 4].forEach((n) => set.add(n));
  if (page >= count - 2) [count - 3, count - 2, count - 1].forEach((n) => set.add(n));
  const nums = [...set].filter((n) => n >= 1 && n <= count).sort((a, b) => a - b);
  const out: (number | "gap")[] = [];
  nums.forEach((n, i) => {
    if (i > 0 && n - nums[i - 1] > 1) out.push("gap");
    out.push(n);
  });
  return out;
}

export function Pagination({ pager, noun = "records" }: { pager: Pager; noun?: string }) {
  const { page, pageCount, size, total, start, setPage, setSize } = pager;
  if (total <= PAGE_SIZES[0]) return null;
  const navBtn =
    "grid h-8 min-w-8 place-items-center rounded-lg px-2 text-[12.5px] font-semibold text-ink-2 transition hover:bg-card-3 hover:text-ink disabled:pointer-events-none disabled:opacity-35";
  return (
    <div className="no-print flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 border-t border-line bg-card-2/50 px-5 py-3 text-[12.5px] text-muted">
      <div className="flex items-center gap-3">
        <span className="num">
          <span className="font-semibold text-ink">
            {start + 1}–{Math.min(start + size, total)}
          </span>{" "}
          of <span className="font-semibold text-ink">{total.toLocaleString("en-IN")}</span> {noun}
        </span>
        <label className="hidden items-center gap-2 sm:flex">
          <span className="h-4 w-px bg-line" />
          Rows
          <select
            value={size}
            onChange={(e) => setSize(Number(e.target.value))}
            className="tb-select h-8 cursor-pointer appearance-none rounded-lg border border-line-strong bg-card pl-2.5 pr-8 text-[12.5px] font-semibold text-ink shadow-xs outline-none transition hover:border-brand/40 focus:border-brand focus:shadow-[0_0_0_3px_var(--brand-ring)]"
            style={{ backgroundPosition: "right 0.5rem center", backgroundSize: "14px" }}
          >
            {PAGE_SIZES.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>
      <nav aria-label="Pagination" className="flex items-center gap-0.5 rounded-xl border border-line bg-card p-1 shadow-xs">
        <button className={navBtn} onClick={() => setPage(page - 1)} disabled={page === 1} aria-label="Previous page">
          <ChevronLeft size={16} />
        </button>
        {pageList(page, pageCount).map((n, i) =>
          n === "gap" ? (
            <span key={`g${i}`} className="grid h-8 w-6 place-items-center text-muted">
              …
            </span>
          ) : (
            <button
              key={n}
              onClick={() => setPage(n)}
              aria-current={n === page ? "page" : undefined}
              className={cn(
                navBtn,
                "num",
                n === page &&
                  "bg-gradient-to-b from-[#3b74f0] to-brand text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_4px_10px_-4px_rgba(37,99,235,0.6)] hover:bg-none hover:text-white dark:text-[#071226]",
              )}
            >
              {n}
            </button>
          ),
        )}
        <button className={navBtn} onClick={() => setPage(page + 1)} disabled={page === pageCount} aria-label="Next page">
          <ChevronRight size={16} />
        </button>
      </nav>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Table                                                               */
/* ------------------------------------------------------------------ */
export interface Col<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  align?: "left" | "right" | "center";
  className?: string;
}
export function Table<T>({ cols, rows, rowKey, onRowClick, empty = "No records", pageSize = 10 }: { cols: Col<T>[]; rows: T[]; rowKey: (r: T) => string; onRowClick?: (r: T) => void; empty?: string; pageSize?: number }) {
  const pager = usePagination(rows, pageSize);
  const shown = pager.rows;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-max border-separate border-spacing-0 text-[13px]">
        <thead>
          <tr>
            {cols.map((c, i) => (
              <th
                key={c.key}
                className={cn(
                  "sticky top-0 z-[1] whitespace-nowrap border-b border-line bg-card/95 px-3 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-muted backdrop-blur",
                  c.align === "right" && "text-right",
                  c.align === "center" && "text-center",
                  i === 0 && "pl-5",
                  i === cols.length - 1 && "pr-5",
                )}
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.length === 0 && (
            <tr>
              <td colSpan={cols.length} className="px-4 py-14 text-center text-muted">
                <div className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-2xl bg-card-3">
                  <Inbox className="opacity-60" size={20} />
                </div>
                <div className="text-[13px] font-medium text-ink-2">{empty}</div>
              </td>
            </tr>
          )}
          {shown.map((r) => (
            <tr key={rowKey(r)} onClick={onRowClick ? () => onRowClick(r) : undefined} className={cn("group", onRowClick && "cursor-pointer")}>
              {cols.map((c, i) => (
                <td
                  key={c.key}
                  className={cn(
                    "num relative border-b border-line/60 px-3 py-3.5 text-ink-2 transition-colors duration-150 group-last:border-0 group-hover:bg-brand-soft/40",
                    c.align === "right" && "text-right",
                    c.align === "center" && "text-center",
                    i === 0 && "pl-5 font-medium text-ink",
                    i === cols.length - 1 && "pr-5",
                    c.className,
                  )}
                >
                  {i === 0 && <span aria-hidden className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-gradient-to-b from-indigo to-brand opacity-0 transition-opacity duration-150 group-hover:opacity-100" />}
                  {c.cell(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <Pagination pager={pager} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Modal                                                               */
/* ------------------------------------------------------------------ */
export function Modal({ open, onClose, title, description, children, footer, wide }: { open: boolean; onClose: () => void; title: ReactNode; description?: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#0a1220]/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-6" onClick={onClose}>
      <div
        className={cn("animate-in flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl border border-line bg-card shadow-lg sm:rounded-2xl", wide ? "sm:max-w-4xl" : "sm:max-w-lg")}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <header className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
          <div className="min-w-0">
            <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
            {description && <p className="mt-0.5 text-[13px] text-muted">{description}</p>}
          </div>
          <button onClick={onClose} className="-mr-1.5 rounded-lg p-1.5 text-muted transition hover:bg-card-3 hover:text-ink" aria-label="Close">
            <X size={18} />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && <footer className="flex justify-end gap-2 border-t border-line bg-card-2 px-6 py-3.5">{footer}</footer>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Tabs (segmented underline)                                          */
/* ------------------------------------------------------------------ */
export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: ReactNode }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="mb-5 overflow-x-auto">
      <div role="tablist" className="inline-flex min-w-max gap-1 rounded-xl border border-line bg-card-2 p-1 shadow-[inset_0_1px_2px_rgba(15,29,51,0.04)]">
        {tabs.map((t) => {
          const on = value === t.id;
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={on}
              onClick={() => onChange(t.id)}
              className={cn(
                "whitespace-nowrap rounded-lg px-3.5 py-1.5 text-[13px] font-semibold transition-all duration-150",
                on ? "bg-card text-ink shadow-[0_1px_2px_rgba(15,29,51,0.08),0_4px_10px_-4px_rgba(15,29,51,0.12)] ring-1 ring-line" : "text-muted hover:bg-card/60 hover:text-ink",
              )}
            >
              {t.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Meter                                                               */
/* ------------------------------------------------------------------ */
export function Progress({ value, tone = "brand" }: { value: number; tone?: "brand" | "gold" | "danger" | "warn" | "ok" }) {
  const fill = { brand: "bg-brand", gold: "bg-gold", danger: "bg-danger", warn: "bg-warn", ok: "bg-ok" }[tone];
  const track = { brand: "bg-brand-soft", gold: "bg-gold-soft", danger: "bg-danger-soft", warn: "bg-warn-soft", ok: "bg-ok-soft" }[tone];
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full", track)}>
      <div className={cn("h-full rounded-full transition-[width]", fill)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-line-strong p-8 text-center text-sm text-muted">
      <Inbox className="mx-auto mb-2 opacity-50" size={22} />
      {children}
    </div>
  );
}

export function KV({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <dl className="divide-y divide-line/70 text-[13px]">
      {items.map(([k, v], i) => (
        <div key={i} className="flex items-center justify-between gap-4 py-2 first:pt-0 last:pb-0">
          <dt className="text-muted">{k}</dt>
          <dd className="num text-right font-medium text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Toast({ msg, onDone }: { msg: string | null; onDone: () => void }) {
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(onDone, 3400);
    return () => clearTimeout(t);
  }, [msg, onDone]);
  if (!msg) return null;
  return (
    <div className="animate-in fixed bottom-5 left-1/2 z-[60] flex max-w-[92vw] -translate-x-1/2 items-center gap-2.5 rounded-xl border border-white/10 bg-[#0f1d33] px-4 py-3 text-[13px] text-white shadow-lg dark:bg-[#e7ecf5] dark:text-[#0f1d33]">
      <span className="h-2 w-2 shrink-0 rounded-full bg-[#6d8bff]" />
      {msg}
    </div>
  );
}

/** Small section label used above groups of cards. */
export function SectionLabel({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 mt-1 flex items-center justify-between">
      <h2 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-muted">{children}</h2>
      {action}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Photo banner (page context strip)                                   */
/* ------------------------------------------------------------------ */
export function PageBanner({ src, alt, eyebrow, title, children, credit }: { src: string; alt: string; eyebrow?: ReactNode; title: ReactNode; children?: ReactNode; credit?: string }) {
  return (
    <section className="relative mb-6 overflow-hidden rounded-xl border border-line bg-[#0f1d33] shadow-xs">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
      <div className="absolute inset-0 bg-gradient-to-r from-[#0f1d33]/95 via-[#0f1d33]/75 to-[#0f1d33]/10" />
      <div className="relative flex min-h-[148px] flex-col justify-center px-6 py-5 sm:min-h-[164px] sm:px-8">
        {eyebrow && <div className="text-[11.5px] font-semibold uppercase tracking-[0.12em] text-[#8fb0ff]">{eyebrow}</div>}
        <div className="mt-1.5 max-w-xl text-[19px] font-semibold leading-snug tracking-tight text-white sm:text-[21px]">{title}</div>
        {children && <div className="mt-2 max-w-xl text-[13px] leading-relaxed text-[#c5d0e4]">{children}</div>}
      </div>
      {credit && <div className="absolute bottom-1.5 right-2.5 text-[10px] text-white/55">{credit}</div>}
    </section>
  );
}
