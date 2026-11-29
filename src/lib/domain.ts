import { KG_PER_MAUND } from "./config";
import type { Process, Variety } from "./types";

// Standard moisture basis for paddy purchase.
export const STD_MOISTURE = 14;
export const STD_DUST = 1;

/** Deduction table: weight loss to bring paddy to standard moisture, plus dust above tolerance. */
export function paddyDeduction(netKg: number, moisture: number, dust: number) {
  const moistKg =
    moisture > STD_MOISTURE ? (netKg * (moisture - STD_MOISTURE)) / (100 - STD_MOISTURE) : 0;
  const dustKg = dust > STD_DUST ? (netKg * (dust - STD_DUST)) / 100 : 0;
  const total = Math.round(moistKg + dustKg);
  return { moistKg: Math.round(moistKg), dustKg: Math.round(dustKg), total };
}

export function paddyAmount(acceptedKg: number, ratePerMaund: number) {
  return Math.round((acceptedKg / KG_PER_MAUND) * ratePerMaund);
}

// By-product prices (BDT/kg)
export const BYPRODUCT_RATES = { broken: 38, bran: 28, husk: 6, damaged: 14, dust: 16, ash: 1.5 } as const;

// Standard output shares of paddy weight (apart from head rice which is per variety)
export const STD_SHARES = { broken: 0.05, bran: 0.08, husk: 0.21 };

// Processing cost assumptions per kg paddy
export const PROC = {
  kwhPerKg: 0.045, // 45 kWh per tonne
  tariff: 11.5, // BDT per kWh (industrial)
  huskFuelShare: 0.06, // husk burnt in boiler, per kg paddy (parboiled only)
  dieselPerKg: 0.0006, // litres per kg paddy (generator backup)
  dieselRate: 114,
  labourPerMaund: 18, // piece rate per maund paddy
  bagCostPerKgRice: 0.9,
};

export function riceKey(varietyId: string, process: Process) {
  return `rice:${varietyId}:${process}`;
}
export function paddyKey(varietyId: string) {
  return `paddy:${varietyId}`;
}

export const BAG_LABELS: Record<string, string> = {
  "bag:jute50": "Jute bag 50 kg",
  "bag:jute25": "Jute bag 25 kg",
  "bag:pp10": "Branded bag 10 kg",
  "bag:pp5": "Branded bag 5 kg",
  "bag:lam2": "Laminated pouch 2 kg",
  "bag:lam1": "Laminated pouch 1 kg",
};

export function itemLabel(item: string, varieties: Variety[]): string {
  if (item === "broken") return "Broken rice (khud)";
  if (item === "bran") return "Rice bran (kura)";
  if (item === "husk") return "Husk (tush)";
  if (item === "damaged") return "Damaged paddy (feed grade)";
  if (item === "dust") return "Rice dust (polish fines)";
  if (item === "ash") return "Boiler ash (husk ash)";
  if (BAG_LABELS[item]) return BAG_LABELS[item];
  const [kind, vid, proc] = item.split(":");
  const v = varieties.find((x) => x.id === vid);
  const vn = v?.name ?? vid;
  if (kind === "paddy") return `${vn} paddy`;
  if (kind === "rice") return `${vn} rice (${proc === "parboiled" ? "parboiled" : "atap"})`;
  return item;
}

/** Selling rate for an item at a given price factor. */
export function itemRate(item: string, varieties: Variety[], factor = 1): number {
  if (item === "broken") return BYPRODUCT_RATES.broken;
  if (item === "bran") return BYPRODUCT_RATES.bran;
  if (item === "husk") return BYPRODUCT_RATES.husk;
  if (item === "damaged") return BYPRODUCT_RATES.damaged;
  if (item === "dust") return BYPRODUCT_RATES.dust;
  if (item === "ash") return BYPRODUCT_RATES.ash;
  const [kind, vid, proc] = item.split(":");
  const v = varieties.find((x) => x.id === vid);
  if (!v) return 0;
  if (kind === "rice") return Math.round(v.riceRate * factor * (proc === "atap" ? 0.97 : 1));
  if (kind === "paddy") return (v.paddyRate * factor) / KG_PER_MAUND;
  return 0;
}

/** Monthly paddy price index (seasonality: Aman harvest in Nov brings prices down). */
export function priceFactor(iso: string): number {
  const m = Number(iso.slice(5, 7));
  const f: Record<number, number> = { 6: 1.0, 7: 1.02, 8: 1.04, 9: 1.07, 10: 1.08, 11: 1.05, 12: 1.02 };
  return f[m] ?? 1;
}

/**
 * Milling margin per maund of paddy.
 * Returns revenue from rice + by-products, costs, and margin.
 */
export function millingMargin(input: {
  paddyRate: number; // per maund
  yieldRice: number; // fraction
  riceRate: number; // per kg
  brokenRate?: number;
  branRate?: number;
  huskRate?: number;
  process: Process;
  ccRate?: number; // annual interest
  holdDays?: number;
}) {
  const kgPaddy = KG_PER_MAUND;
  const rice = kgPaddy * input.yieldRice;
  const broken = kgPaddy * STD_SHARES.broken;
  const bran = kgPaddy * STD_SHARES.bran;
  const huskGross = kgPaddy * STD_SHARES.husk;
  const huskFuel = input.process === "parboiled" ? kgPaddy * PROC.huskFuelShare : 0;
  const huskSold = Math.max(0, huskGross - huskFuel);
  const revRice = rice * input.riceRate;
  const revBroken = broken * (input.brokenRate ?? BYPRODUCT_RATES.broken);
  const revBran = bran * (input.branRate ?? BYPRODUCT_RATES.bran);
  const revHusk = huskSold * (input.huskRate ?? BYPRODUCT_RATES.husk);
  const revenue = revRice + revBroken + revBran + revHusk;
  const power = kgPaddy * PROC.kwhPerKg * PROC.tariff;
  const diesel = kgPaddy * PROC.dieselPerKg * PROC.dieselRate;
  const labour = PROC.labourPerMaund;
  const bags = rice * PROC.bagCostPerKgRice;
  const interest =
    ((input.ccRate ?? 11) / 100) * input.paddyRate * ((input.holdDays ?? 20) / 365);
  const processing = power + diesel + labour + bags + interest;
  const cost = input.paddyRate + processing;
  const margin = revenue - cost;
  return {
    rice,
    broken,
    bran,
    huskSold,
    revRice,
    revBroken,
    revBran,
    revHusk,
    revenue,
    power,
    diesel,
    labour,
    bags,
    interest,
    processing,
    cost,
    margin,
    marginPct: (margin / cost) * 100,
    costPerKgRice: (cost - revBroken - revBran - revHusk) / rice,
    breakEvenPaddyRate: input.paddyRate + margin,
  };
}
