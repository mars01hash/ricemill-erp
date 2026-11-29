"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/util";

type CalloutTone = "brand" | "gold" | "info" | "warn" | "danger";
const calloutCls: Record<CalloutTone, string> = {
  brand: "border-brand/30 bg-brand-soft",
  gold: "border-gold/30 bg-gold-soft",
  info: "border-info/30 bg-info-soft",
  warn: "border-warn/30 bg-warn-soft",
  danger: "border-danger/30 bg-danger-soft",
};
const iconCls: Record<CalloutTone, string> = {
  brand: "text-brand",
  gold: "text-gold",
  info: "text-info",
  warn: "text-warn",
  danger: "text-danger",
};

/** Highlighted info panel used across commercial screens. */
export function Callout({ tone = "brand", icon, title, children, className }: { tone?: CalloutTone; icon?: ReactNode; title: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex gap-3 rounded-xl border p-4", calloutCls[tone], className)}>
      {icon && <div className={cn("mt-0.5 shrink-0", iconCls[tone])}>{icon}</div>}
      <div className="min-w-0 text-sm">
        <div className="font-semibold text-ink">{title}</div>
        <div className="mt-1 text-ink/80">{children}</div>
      </div>
    </div>
  );
}

/** Filter pill group. */
export function Pills<T extends string>({ options, value, onChange }: { options: { id: T; label: ReactNode; count?: number }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={o.id}
          onClick={() => onChange(o.id)}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition",
            value === o.id ? "border-brand bg-brand-soft text-brand" : "border-line bg-card text-muted hover:text-ink",
          )}
        >
          {o.label}
          {o.count !== undefined && <span className="num rounded-full bg-card-2 px-1.5 text-[10px] text-muted">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Parse a numeric input value safely. */
export function n(v: string): number {
  const x = Number(v.replace(/,/g, ""));
  return Number.isFinite(x) ? x : 0;
}
