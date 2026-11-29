"use client";

/**
 * Shared chart conventions (dataviz method):
 * - categorical series use --series-1..5 in fixed order (validated light + dark)
 * - hairline solid grid, recessive axes, text in ink tokens (never series colour)
 * - bars <= 24px, 4px rounded data-end; lines 2px; markers r>=4 with surface ring
 * - legend for >= 2 series; tooltip on every chart
 */
import type { ReactNode } from "react";

export const SERIES = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--series-4)", "var(--series-5)"] as const;

export const axisProps = {
  tick: { fill: "var(--axis)", fontSize: 11.5 },
  axisLine: false,
  tickLine: false,
} as const;

export const gridProps = {
  stroke: "var(--grid)",
  vertical: false,
} as const;

export const barProps = {
  maxBarSize: 24,
  radius: [4, 4, 0, 0] as [number, number, number, number],
};

export const lineProps = {
  strokeWidth: 2,
  dot: false,
  activeDot: { r: 5, strokeWidth: 2, stroke: "var(--card)" },
  strokeLinejoin: "round" as const,
  strokeLinecap: "round" as const,
};

interface TipPayload {
  name?: string | number;
  value?: number | string;
  color?: string;
  dataKey?: string | number;
}

/** Tooltip content: card surface, swatch carries identity, text stays in ink tokens. */
export function ChartTooltip({ active, payload, label, format }: { active?: boolean; payload?: TipPayload[]; label?: ReactNode; format?: (v: number, name: string) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="min-w-[160px] rounded-lg border border-line bg-card px-3 py-2.5 text-[12.5px] shadow-lg">
      {label != null && <div className="mb-1.5 font-semibold text-ink">{label}</div>}
      <ul className="space-y-1">
        {payload.map((p) => (
          <li key={String(p.dataKey ?? p.name)} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} />
            <span className="flex-1 text-muted">{p.name}</span>
            <span className="num font-semibold text-ink">{format ? format(Number(p.value), String(p.name)) : p.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** HTML legend placed above the plot (identity never relies on colour alone). */
export function Legend({ items }: { items: { label: string; color: string; kind?: "bar" | "line" }[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-ink-2">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          {i.kind === "line" ? <span className="h-0.5 w-3.5 rounded-full" style={{ background: i.color }} /> : <span className="h-2.5 w-2.5 rounded-sm" style={{ background: i.color }} />}
          {i.label}
        </span>
      ))}
    </div>
  );
}

/** Horizontal segmented bar: one whole split into labelled parts (replaces pies). */
export function SegmentedBar({ parts, format }: { parts: { label: string; value: number; color: string }[]; format: (v: number) => string }) {
  const total = parts.reduce((a, p) => a + p.value, 0) || 1;
  return (
    <div>
      <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full">
        {parts.map((p) => (
          <div key={p.label} title={`${p.label}: ${format(p.value)}`} style={{ width: `${(p.value / total) * 100}%`, background: p.color }} />
        ))}
      </div>
      <ul className="mt-4 space-y-2.5">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-2.5 text-[13px]">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} />
            <span className="flex-1 text-ink-2">{p.label}</span>
            <span className="num font-semibold text-ink">{format(p.value)}</span>
            <span className="num w-12 text-right text-muted">{((p.value / total) * 100).toFixed(0)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
