import { KG_PER_MAUND } from "./config";

export function cn(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

// ---------- dates (ISO yyyy-mm-dd, UTC based) ----------
export function addDays(iso: string, n: number): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function daysBetween(a: string, b: string): number {
  return Math.round(
    (Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5,
  );
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function fmtDate(iso: string): string {
  if (!iso) return "";
  return `${Number(iso.slice(8, 10))} ${MONTHS.at(Number(iso.slice(5, 7)) - 1)} ${iso.slice(0, 4)}`;
}
export function fmtDay(iso: string): string {
  return `${Number(iso.slice(8, 10))} ${MONTHS.at(Number(iso.slice(5, 7)) - 1)}`;
}
export function monthLabel(ym: string): string {
  return `${MONTHS.at(Number(ym.slice(5, 7)) - 1)} ${ym.slice(2, 4)}`;
}

// ---------- numbers ----------
const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const inr2 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
export function num(n: number, digits = 0): string {
  return digits ? inr2.format(Number(n.toFixed(digits))) : inr.format(Math.round(n));
}
export function tk(n: number): string {
  const neg = n < 0;
  return (neg ? "-" : "") + "৳" + inr.format(Math.round(Math.abs(n)));
}
/** Short taka: ৳4.2 Cr / ৳18.5 L / ৳52,000 */
export function tkShort(n: number): string {
  const a = Math.abs(n);
  const s = n < 0 ? "-" : "";
  if (a >= 1e7) return `${s}৳${(a / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `${s}৳${(a / 1e5).toFixed(1)} L`;
  return s + "৳" + inr.format(Math.round(a));
}
export function kg(n: number): string {
  return `${inr.format(Math.round(n))} kg`;
}
export function tons(n: number, digits = 1): string {
  return `${(n / 1000).toFixed(digits)} t`;
}
export function maund(nKg: number, digits = 0): string {
  return `${num(nKg / KG_PER_MAUND, digits)} md`;
}
export function pct(n: number, digits = 1): string {
  return `${n.toFixed(digits)}%`;
}

// ---------- ids ----------
export function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36).slice(-5).toUpperCase()}${Math.floor(Math.random() * 46656)
    .toString(36)
    .toUpperCase()
    .padStart(3, "0")}`;
}

// ---------- deterministic PRNG ----------
export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    between: (lo: number, hi: number) => lo + (hi - lo) * next(),
    int: (lo: number, hi: number) => Math.floor(lo + (hi - lo + 1) * next()),
    pick: <T,>(arr: readonly T[]): T => arr[Math.floor(next() * arr.length)],
    chance: (p: number) => next() < p,
  };
}
