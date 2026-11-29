// Parboiling & drying: plant units, process standards, deviation checks, mass balance and seed history.
import { DEMO_TODAY } from "./config";
import type { Batch, ParboilRecord, ParboilStage, ProcessReading, ProcessUnit, Role } from "./types";
import { addDays, rng } from "./util";

export const UNITS: ProcessUnit[] = [
  ...Array.from({ length: 6 }, (_, i) => ({ id: `T${i + 1}`, kind: "tank" as const, name: `Soaking tank ${i + 1}`, capacityKg: 10_000, machineId: "M03" })),
  { id: "B1", kind: "boiler", name: "Boiler 4 TPH (husk fired)", capacityKg: 4000, machineId: "M04" },
  { id: "D1", kind: "dryer", name: "LSU Dryer 1", capacityKg: 30_000, machineId: "M05" },
  { id: "D2", kind: "dryer", name: "LSU Dryer 2", capacityKg: 30_000, machineId: "M06" },
  { id: "CH", kind: "chatal", name: "Chatal (sun-drying yard)", capacityKg: 40_000 },
];

/** Process standards for hot-soak parboiling. */
export const STD = {
  soak: { tempMin: 65, tempMax: 75, hrsMin: 3, hrsMax: 4.5, gainMin: 26, gainMax: 34, waterPerKg: 1.3 },
  steam: { barMin: 0.5, barMax: 1.2, tempMin: 100, tempMax: 115, minMin: 8, minMax: 20, huskPerT: 36 },
  dry: { inletMax: 75, inletMin: 50, target: 13.5, finalMin: 12.5, finalMax: 14, hrsMax: 12, huskPerT: 24 },
};
export const STAGE_LABEL: Record<ParboilStage, string> = { soak: "Soaking", steam: "Steaming", dry: "Drying" };

export function minutes(a: string, b: string): number {
  return Math.round((Date.parse(b.replace(" ", "T") + ":00Z") - Date.parse(a.replace(" ", "T") + ":00Z")) / 60000);
}
export function stampNow(): string {
  const d = new Date();
  return `${DEMO_TODAY} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
export function fmtDur(m: number): string {
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} m`;
}

/** Deviations a single reading raises against the standard. */
export function readingDeviations(stage: ParboilStage, r: ProcessReading, ctx?: { targetMoisture?: number }): { level: "warn" | "danger"; text: string }[] {
  const out: { level: "warn" | "danger"; text: string }[] = [];
  if (stage === "soak" && r.tempC != null) {
    if (r.tempC < STD.soak.tempMin) out.push({ level: "warn", text: `Soak water ${r.tempC}°C, below ${STD.soak.tempMin}°C: grains may stay white-bellied` });
    if (r.tempC > STD.soak.tempMax) out.push({ level: "danger", text: `Soak water ${r.tempC}°C, above ${STD.soak.tempMax}°C: grains may split and leach starch` });
  }
  if (stage === "steam") {
    if (r.pressureBar != null && r.pressureBar > STD.steam.barMax) out.push({ level: "danger", text: `Steam ${r.pressureBar} bar, above ${STD.steam.barMax} bar: risk of dark, hard grain` });
    if (r.pressureBar != null && r.pressureBar < STD.steam.barMin) out.push({ level: "warn", text: `Steam ${r.pressureBar} bar, below ${STD.steam.barMin} bar: under-gelatinised` });
    if (r.tempC != null && (r.tempC < STD.steam.tempMin || r.tempC > STD.steam.tempMax)) out.push({ level: "warn", text: `Steaming temperature ${r.tempC}°C outside ${STD.steam.tempMin}–${STD.steam.tempMax}°C` });
  }
  if (stage === "dry") {
    if (r.tempC != null && r.tempC > STD.dry.inletMax) out.push({ level: "danger", text: `Dryer air ${r.tempC}°C, above ${STD.dry.inletMax}°C: cracking raises broken rice` });
    if (r.moisture != null && r.moisture < STD.dry.finalMin) out.push({ level: "danger", text: `Moisture ${r.moisture}%, over-dried below ${STD.dry.finalMin}%` });
    if (r.moisture != null && ctx?.targetMoisture && r.moisture < ctx.targetMoisture - 1) out.push({ level: "warn", text: `Moisture ${r.moisture}% well under the ${ctx.targetMoisture}% target` });
  }
  return out;
}

/** Deviations found when a stage is closed (duration, gain, final moisture). */
export function stageEndDeviations(stage: ParboilStage, p: ParboilRecord): { level: "warn" | "danger"; text: string }[] {
  const out: { level: "warn" | "danger"; text: string }[] = [];
  if (stage === "soak" && p.soak?.end) {
    const h = minutes(p.soak.start, p.soak.end) / 60;
    if (h < STD.soak.hrsMin || h > STD.soak.hrsMax) out.push({ level: "warn", text: `Soaked ${h.toFixed(1)} h, standard ${STD.soak.hrsMin}–${STD.soak.hrsMax} h` });
    if (p.soak.wetKg) {
      const g = (p.soak.wetKg / p.soak.paddyKg - 1) * 100;
      if (g < STD.soak.gainMin) out.push({ level: "warn", text: `Water uptake ${g.toFixed(1)}%, below ${STD.soak.gainMin}%: under-soaked` });
      if (g > STD.soak.gainMax) out.push({ level: "warn", text: `Water uptake ${g.toFixed(1)}%, above ${STD.soak.gainMax}%` });
    }
  }
  if (stage === "steam" && p.steam?.end) {
    const m = minutes(p.steam.start, p.steam.end);
    if (m < STD.steam.minMin || m > STD.steam.minMax) out.push({ level: "warn", text: `Steamed ${m} min, standard ${STD.steam.minMin}–${STD.steam.minMax} min` });
  }
  if (stage === "dry" && p.dry?.end && p.dry.finalMoisture != null) {
    if (p.dry.finalMoisture > STD.dry.finalMax) out.push({ level: "danger", text: `Final moisture ${p.dry.finalMoisture}%, above ${STD.dry.finalMax}%: re-dry before milling` });
    if (p.dry.finalMoisture < STD.dry.finalMin) out.push({ level: "danger", text: `Final moisture ${p.dry.finalMoisture}%: over-dried, expect higher broken` });
    const h = minutes(p.dry.start, p.dry.end) / 60;
    if (h > STD.dry.hrsMax) out.push({ level: "warn", text: `Drying took ${h.toFixed(1)} h, over ${STD.dry.hrsMax} h` });
  }
  return out;
}

/** Where a parboiled batch is in the process. */
export function processState(b: Batch): { stage: ParboilStage | "milling" | "planned"; running: boolean; needsApproval: ParboilStage | null } {
  const p = b.parboil;
  const ok = (s: ParboilStage) => !!p?.approvals.some((a) => a.stage === s);
  if (!p?.soak) return { stage: "planned", running: false, needsApproval: null };
  if (!p.soak.end) return { stage: "soak", running: true, needsApproval: null };
  if (!ok("soak")) return { stage: "soak", running: false, needsApproval: "soak" };
  if (!p.steam) return { stage: "steam", running: false, needsApproval: null };
  if (!p.steam.end) return { stage: "steam", running: true, needsApproval: null };
  if (!ok("steam")) return { stage: "steam", running: false, needsApproval: "steam" };
  if (!p.dry) return { stage: "dry", running: false, needsApproval: null };
  if (!p.dry.end) return { stage: "dry", running: true, needsApproval: null };
  if (!ok("dry")) return { stage: "dry", running: false, needsApproval: "dry" };
  return { stage: "milling", running: false, needsApproval: null };
}

/** Which batch holds each unit right now. Tanks free once drained; dryers once unloaded. */
export function occupancy(batches: Batch[]): Map<string, { batch: Batch; stage: ParboilStage; since: string }> {
  const m = new Map<string, { batch: Batch; stage: ParboilStage; since: string }>();
  for (const b of batches) {
    const p = b.parboil;
    if (!p || b.status === "completed") continue;
    if (p.soak && !p.soak.end) for (const t of p.soak.tankIds) m.set(t, { batch: b, stage: "soak", since: p.soak.start });
    if (p.steam && !p.steam.end) m.set(p.steam.boilerId, { batch: b, stage: "steam", since: p.steam.start });
    if (p.dry && !p.dry.end) for (const d of p.dry.dryerIds) m.set(d, { batch: b, stage: "dry", since: p.dry.start });
  }
  return m;
}

export interface MassBalance {
  paddy: number;
  wet?: number;
  dried?: number;
  waterGainPct?: number;
  dryingLossKg?: number; // water removed in the dryer
  processLossKg?: number; // paddy in − dried paddy out (dry-matter & handling loss)
  processLossPct?: number;
  waterL?: number;
  huskKg: number;
  kwh: number;
}
export function massBalance(b: Batch): MassBalance {
  const p = b.parboil;
  const wet = p?.soak?.wetKg;
  const dried = p?.dry?.dryKg;
  return {
    paddy: b.paddyKg,
    wet,
    dried,
    waterGainPct: wet ? (wet / b.paddyKg - 1) * 100 : undefined,
    dryingLossKg: p?.dry?.wetKg && dried ? p.dry.wetKg - dried : undefined,
    processLossKg: dried ? b.paddyKg - dried : undefined,
    processLossPct: dried ? ((b.paddyKg - dried) / b.paddyKg) * 100 : undefined,
    waterL: p?.soak?.waterL,
    huskKg: (p?.steam?.fuelHuskKg ?? 0) + (p?.dry?.fuelHuskKg ?? 0),
    kwh: (p?.steam?.kwh ?? 0) + (p?.dry?.kwh ?? 0),
  };
}

/** Running hours on a dryer since a date (from drying records). */
export function dryerHours(batches: Batch[], dryerId: string, since: string): number {
  let m = 0;
  for (const b of batches) {
    const d = b.parboil?.dry;
    if (!d || !d.dryerIds.includes(dryerId) || d.start < since) continue;
    m += minutes(d.start, d.end ?? stampNow());
  }
  return m / 60;
}

/* ------------------------------------------------------------------ */
/* Seed                                                                */
/* ------------------------------------------------------------------ */
export function buildParboil(batches: Batch[]): void {
  const r = rng(5512);
  const from = addDays(DEMO_TODAY, -21);
  const ops = ["Md. Rafiq", "Shahin Alam", "Abul Kashem", "Jewel Mia"];
  const at = (d: string, mins: number) => {
    const day = addDays(d, Math.floor(mins / 1440));
    const m = ((mins % 1440) + 1440) % 1440;
    return `${day} ${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  };
  // today's two batches run through the parboiling plant in the demo
  for (const b of batches.filter((x) => x.date === DEMO_TODAY && x.status !== "completed")) b.process = "parboiled";
  let k = 0;
  for (const b of batches.filter((x) => x.process === "parboiled" && x.date >= from)) {
    if (b.status === "planned") continue;
    k++;
    const live = b.status === "in_progress";
    const op = ops[k % ops.length];
    const day = addDays(b.date, -1);
    const tanks = Math.ceil(b.paddyKg / 10_000);
    const tankIds = Array.from({ length: tanks }, (_, i) => `T${i + 1}`);
    const fillStart = 17 * 60 + r.int(0, 40);
    const soakStart = fillStart + 35;
    const lowTemp = k % 9 === 4;
    const soakHrs = r.between(3.2, 4.1);
    const soakEnd = soakStart + Math.round(soakHrs * 60);
    const gain = r.between(0.27, 0.32) - (lowTemp ? 0.035 : 0);
    const wetKg = Math.round(b.paddyKg * (1 + gain));
    const huskTotal = b.huskFuelKg ?? Math.round(b.paddyKg * 0.06);
    const steamStart = soakEnd + r.int(15, 30);
    const steamMin = r.int(10, 16);
    const highBar = k % 11 === 6;
    const dryStart = steamStart + steamMin + r.int(20, 40);
    const dryHrs = r.between(8, 10.5);
    const redry = k % 8 === 3;
    const hotAir = k % 13 === 9;
    const final = Number((redry ? r.between(13.2, 13.8) : r.between(13.1, 13.9)).toFixed(1));
    const dryEnd = dryStart + Math.round(dryHrs * 60) + (redry ? 150 : 0);
    const dryKg = Math.round(b.paddyKg * (1 - r.between(0.008, 0.018)));
    const soakReadings: ProcessReading[] = Array.from({ length: 4 }, (_, i) => ({ at: at(day, soakStart + i * 60), tempC: lowTemp && i > 0 ? r.int(60, 63) : r.int(66, 73), by: "manager" as Role }));
    const steamReadings: ProcessReading[] = [0, 0.5, 1].map((f, i) => ({ at: at(day, steamStart + Math.round(steamMin * f)), pressureBar: Number((highBar && i === 1 ? 1.6 : r.between(0.7, 1.05)).toFixed(2)), tempC: r.int(104, 112), by: "manager" as Role }));
    const steps = 6;
    const dryReadings: ProcessReading[] = Array.from({ length: steps + 1 }, (_, i) => ({
      at: at(day, dryStart + Math.round(((dryHrs * 60) / steps) * i)),
      tempC: hotAir && i === 3 ? 82 : r.int(58, 70),
      moisture: Number((32 - (32 - (redry ? 14.9 : final)) * (i / steps) ** 0.8).toFixed(1)),
      by: "qc" as Role,
    }));
    if (redry) dryReadings.push({ at: at(day, dryEnd), tempC: 60, moisture: final, note: "Second pass after tempering", by: "qc" });
    const p: ParboilRecord = {
      soak: { tankIds, paddyKg: b.paddyKg, waterL: Math.round(b.paddyKg * r.between(1.25, 1.4)), fillStart: at(day, fillStart), fillEnd: at(day, fillStart + 30), start: at(day, soakStart), end: at(day, soakEnd), targetHrs: 3.5, wetKg, readings: soakReadings, operator: op },
      steam: { boilerId: "B1", start: at(day, steamStart), end: at(day, steamStart + steamMin), targetMin: 12, fuelHuskKg: Math.round(huskTotal * 0.6), kwh: Math.round((b.paddyKg / 1000) * 2.2), readings: steamReadings, operator: op },
      dry: {
        dryerIds: wetKg > 60_000 ? ["D1", "D2", "CH"] : ["D1", "D2"],
        start: at(day, dryStart),
        end: at(day, dryEnd),
        initialMoisture: 32,
        targetMoisture: STD.dry.target,
        inletTempC: 65,
        finalMoisture: final,
        wetKg: Math.round(wetKg * 0.985),
        dryKg,
        fuelHuskKg: huskTotal - Math.round(huskTotal * 0.6),
        kwh: Math.round((b.paddyKg / 1000) * 8.5),
        passes: redry ? 2 : 1,
        readings: dryReadings,
        operator: op,
      },
      approvals: [],
      deviations: [],
    };
    if (live) {
      // today's batch: soaked and steamed overnight, in the dryer since early morning
      const dayStart = 6 * 60 + 20;
      p.dry!.start = at(DEMO_TODAY, dayStart);
      p.dry!.end = undefined;
      p.dry!.finalMoisture = undefined;
      p.dry!.dryKg = undefined;
      p.dry!.fuelHuskKg = undefined;
      p.dry!.kwh = undefined;
      p.dry!.passes = 1;
      p.dry!.readings = [0, 1, 2, 3].map((i) => ({ at: at(DEMO_TODAY, dayStart + i * 90), tempC: r.int(60, 68), moisture: Number((32 - i * 3.4).toFixed(1)), by: "qc" as Role }));
    }
    for (const s of ["soak", "steam", "dry"] as const) {
      const rs = (p[s]?.readings ?? []) as ProcessReading[];
      for (const rd of rs) for (const d of readingDeviations(s, rd, { targetMoisture: p.dry?.targetMoisture })) p.deviations.push({ at: rd.at, stage: s, ...d });
      if (redry && s === "dry") p.deviations.push({ at: p.dry!.readings[steps].at, stage: "dry", level: "danger", text: "Moisture 14.9% after first pass: re-dried after 2 h tempering" });
      else for (const d of stageEndDeviations(s, p)) p.deviations.push({ at: (p[s] as { end?: string })?.end ?? "", stage: s, ...d });
      if (p[s]?.end) p.approvals.push({ stage: s, by: s === "dry" ? "qc" : "manager", at: (p[s] as { end: string }).end, note: s === "dry" ? `Moisture ${p.dry?.finalMoisture}% verified` : undefined });
    }
    b.parboil = p;
  }
  // every completed batch is signed off except yesterday's, which waits for the manager
  for (const b of batches) if (b.status === "completed" && b.date < addDays(DEMO_TODAY, -1)) b.approvedBy = { role: "manager", at: `${b.date} 21:30` };
}
