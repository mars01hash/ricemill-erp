// Quality control & laboratory: grading, scoring, calibration and seed history.
import { DEMO_TODAY } from "./config";
import type { SetupState } from "./setup";
import type { Batch, LabEquipment, LabSample, PaddyReceipt, QcTest, Variety } from "./types";
import { addDays, daysBetween, rng } from "./util";

/** Paddy purchase grades (limits are maximums except purity, a minimum). */
export const PADDY_GRADES = [
  { code: "P1", name: "Grade 1 (premium)", moisture: 15, foreign: 1.2, immature: 3, damaged: 2, discolored: 2, broken: 4, purity: 96 },
  { code: "P2", name: "Grade 2 (standard)", moisture: 17, foreign: 2, immature: 5, damaged: 4, discolored: 4, broken: 7, purity: 93 },
  { code: "P3", name: "Grade 3 (low)", moisture: 19, foreign: 3, immature: 8, damaged: 6, discolored: 6, broken: 10, purity: 88 },
] as const;

export const GRADE_LABEL: Record<string, string> = { P1: "Grade 1", P2: "Grade 2", P3: "Grade 3", REJ: "Reject" };

export function gradePaddy(t: Pick<QcTest, "moisture" | "foreign" | "broken" | "immature" | "damaged" | "discolored" | "purity">): string {
  for (const g of PADDY_GRADES) {
    if (
      t.moisture <= g.moisture &&
      t.foreign <= g.foreign &&
      t.broken <= g.broken &&
      (t.immature ?? 0) <= g.immature &&
      (t.damaged ?? 0) <= g.damaged &&
      (t.discolored ?? 0) <= g.discolored &&
      (t.purity ?? 100) >= g.purity
    )
      return g.code;
  }
  return "REJ";
}

/** Milled rice grade from the grade master in Setup (first grade whose limits are all met). */
export function gradeRice(t: Pick<QcTest, "moisture" | "broken" | "chalky" | "grainLengthMm">, grades: SetupState["grades"]): string {
  const g = grades.filter((x) => x.active && x.code !== "GOV").find((x) => t.broken <= x.maxBroken && t.chalky <= x.maxChalky && t.grainLengthMm >= x.minLengthMm && t.moisture <= x.maxMoisture);
  return g?.code ?? "R";
}

export function gradeOf(t: QcTest, grades: SetupState["grades"]): string {
  return t.refKind === "batch" ? gradeRice(t, grades) : gradePaddy(t);
}
export function gradeName(code: string, grades: SetupState["grades"]): string {
  return GRADE_LABEL[code] ?? grades.find((g) => g.code === code)?.name ?? code;
}

export type Result = QcTest["result"];
/** Suggested pass / hold / fail from the standards. */
export function suggestResult(t: Pick<QcTest, "refKind" | "moisture" | "broken" | "foreign" | "damaged" | "purity">): Result {
  if (t.refKind === "receipt") {
    if (t.moisture > 20 || t.foreign > 3 || (t.damaged ?? 0) > 8 || (t.purity ?? 100) < 85) return "fail";
    if (t.moisture > 17.5 || t.foreign > 2 || (t.damaged ?? 0) > 5 || (t.purity ?? 100) < 92) return "hold";
    return "pass";
  }
  if (t.moisture > 14 || t.broken > 10) return "fail";
  if (t.moisture > 13 || t.broken > 7) return "hold";
  return "pass";
}

/** Supplier quality score out of 100 from their paddy lab results. */
export function qualityScore(tests: QcTest[]): number | null {
  if (!tests.length) return null;
  const a = (f: (t: QcTest) => number) => tests.reduce((s, t) => s + f(t), 0) / tests.length;
  const fails = tests.filter((t) => t.result === "fail").length;
  const score =
    100 -
    4 * Math.max(0, a((t) => t.moisture) - 14) -
    6 * Math.max(0, a((t) => t.foreign) - 1) -
    3 * Math.max(0, a((t) => t.immature ?? 0) - 3) -
    4 * Math.max(0, a((t) => t.damaged ?? 0) - 2) -
    2 * Math.max(0, a((t) => t.discolored ?? 0) - 2) -
    1 * Math.max(0, 97 - a((t) => t.purity ?? 100)) -
    10 * fails;
  return Math.max(0, Math.min(100, Math.round(score)));
}

export function calStatus(e: LabEquipment, today = DEMO_TODAY): { last?: string; due?: string; days: number; state: "ok" | "due soon" | "overdue" | "away" } {
  const last = e.calibrations.at(-1)?.date;
  if (e.status === "out for calibration") return { last, days: 0, state: "away" };
  if (!last) return { days: -1, state: "overdue" };
  const due = addDays(last, e.intervalDays);
  const days = daysBetween(today, due);
  return { last, due, days, state: days < 0 ? "overdue" : days <= 7 ? "due soon" : "ok" };
}

/* ------------------------------------------------------------------ */
/* Seed                                                                */
/* ------------------------------------------------------------------ */
export function buildLab(i: { qc: QcTest[]; receipts: PaddyReceipt[]; batches: Batch[]; varieties: Variety[]; grades: SetupState["grades"] }): { samples: LabSample[]; labEquipment: LabEquipment[] } {
  const r = rng(9157);
  const labEquipment: LabEquipment[] = [
    { id: "EQ-01", name: "Grain moisture meter #1", kind: "moisture meter", make: "Kett PM-450", serial: "PM450-22817", intervalDays: 90, status: "in use", calibrations: [] },
    { id: "EQ-02", name: "Grain moisture meter #2 (gate)", kind: "moisture meter", make: "Kett PM-450", serial: "PM450-23102", intervalDays: 90, status: "in use", calibrations: [] },
    { id: "EQ-03", name: "Analytical balance 0.01 g", kind: "balance", make: "Sartorius BSA224S", serial: "SB-0041873", intervalDays: 180, status: "in use", calibrations: [] },
    { id: "EQ-04", name: "Grain length gauge (digital caliper)", kind: "grain gauge", make: "Mitutoyo 500-196", serial: "MT-77120", intervalDays: 365, status: "in use", calibrations: [] },
    { id: "EQ-05", name: "Whiteness meter", kind: "whiteness meter", make: "Kett C-600", serial: "C600-3391", intervalDays: 180, status: "out for calibration", calibrations: [] },
    { id: "EQ-06", name: "Laboratory husker / polisher", kind: "husker (lab)", make: "Satake THU-35", serial: "THU-8812", intervalDays: 180, status: "in use", calibrations: [] },
    { id: "EQ-07", name: "Hot-air oven (reference moisture)", kind: "oven", make: "Memmert UN55", serial: "MM-55-1907", intervalDays: 365, status: "in use", calibrations: [] },
  ];
  const lastCal: Record<string, number> = { "EQ-01": -41, "EQ-02": -94, "EQ-03": -120, "EQ-04": -200, "EQ-05": -178, "EQ-06": -60, "EQ-07": -300 };
  for (const e of labEquipment) {
    const last = addDays(DEMO_TODAY, lastCal[e.id]);
    for (let k = 2; k >= 0; k--) {
      const d = addDays(last, -k * e.intervalDays);
      e.calibrations.push({
        date: d,
        by: k === 0 && e.kind === "moisture meter" ? "Nasrin Akter" : "BSTI Metrology Lab, Chattogram",
        agency: k === 0 && e.kind === "moisture meter" ? "In-house vs oven method" : "BSTI (external)",
        result: k === 1 && e.id === "EQ-01" ? "adjusted" : "pass",
        certNo: k === 0 && e.kind === "moisture meter" ? undefined : `BSTI/CAL/${d.slice(0, 4)}/${r.int(1000, 9999)}`,
        note: k === 1 && e.id === "EQ-01" ? "Read 0.4% high against oven; offset corrected" : undefined,
      });
    }
  }

  const samples: LabSample[] = [];
  const recById = new Map(i.receipts.map((x) => [x.id, x]));
  let n = 0;
  const mixes: [string, string][] = [["miniket", "brri28"], ["nazirshail", "brri29"], ["kataribhog", "brri49"]];
  let mixDone = 0;
  for (const t of i.qc) {
    const sid = `LS-${String(++n).padStart(5, "0")}`;
    t.sampleId = sid;
    if (t.refKind === "receipt") {
      const rec = recById.get(t.refId);
      // keep the lab sheet consistent with what the gate recorded for pricing
      if (rec?.broken != null) t.broken = rec.broken;
      t.immature = rec?.immature ?? Number(r.between(0.5, 4).toFixed(1));
      t.damaged = Number(r.between(0.3, 2.8).toFixed(1));
      t.discolored = Number(r.between(0.4, 2.6).toFixed(1));
      t.breadthMm = Number(r.between(1.9, 2.6).toFixed(2));
      t.varietyFound = rec?.varietyId;
      t.purity = Number(r.between(95, 99.6).toFixed(1));
      const mix = mixes[mixDone];
      if (mix && rec?.varietyId === mix[0] && rec.date >= addDays(DEMO_TODAY, -30) && r.chance(0.3)) {
        t.varietyFound = `${mix[0]}+${mix[1]}`;
        t.purity = Number(r.between(78, 86).toFixed(1));
        t.result = "hold";
        mixDone++;
      }
      t.equipmentIds = ["EQ-02", "EQ-03", "EQ-04"];
      samples.push({ id: sid, date: t.date, time: rec?.time ?? "10:00", refKind: "receipt", refId: t.refId, source: "Truck: top, middle and bottom probes (3 points)", qtyG: 1000, sealNo: `S${r.int(100000, 999999)}`, collectedBy: "Md. Selim (gate)", status: daysBetween(t.date, DEMO_TODAY) <= 30 ? "retained" : "disposed", testId: t.id, retainUntil: addDays(t.date, 30) });
    } else {
      t.breadthMm = Number(r.between(1.8, 2.3).toFixed(2));
      t.equipmentIds = ["EQ-01", "EQ-03", "EQ-04", "EQ-05", "EQ-06"];
      samples.push({ id: sid, date: t.date, time: "16:30", refKind: "batch", refId: t.refId, source: "Packing line: every 30 minutes (composite)", qtyG: 2000, sealNo: `S${r.int(100000, 999999)}`, collectedBy: "Nasrin Akter (QC)", status: daysBetween(t.date, DEMO_TODAY) <= 60 ? "retained" : "disposed", testId: t.id, retainUntil: addDays(t.date, 60) });
    }
    t.grade = gradeOf(t, i.grades);
    const recent = daysBetween(t.date, DEMO_TODAY) <= 1;
    if (t.result !== "pass") t.approval = recent ? { status: "pending" } : { status: "approved", by: "manager", at: t.date, note: t.result === "hold" ? "Dry / re-test before use" : "Rejected lot" };
    else t.approval = { status: "approved", by: "qc", at: t.date };
    if (t.refKind === "batch" && t.result === "pass" && r.chance(0.6)) t.certNo = `QCC-${t.date.slice(2, 4)}${t.date.slice(5, 7)}-${t.id.replace(/\D/g, "")}`;
  }
  // the two latest hold/fail results still wait for the manager's sign-off
  for (const t of i.qc.filter((q) => q.result !== "pass").sort((a, b) => b.date.localeCompare(a.date)).slice(0, 2)) t.approval = { status: "pending" };
  // a fresh sample waiting at the lab
  const latest = i.receipts.filter((x) => x.status === "weighed" || x.status === "qc_done").at(-1) ?? i.receipts.at(-1);
  if (latest) samples.push({ id: `LS-${String(++n).padStart(5, "0")}`, date: DEMO_TODAY, time: "11:40", refKind: "receipt", refId: latest.id, source: "Truck: top, middle and bottom probes (3 points)", qtyG: 1000, sealNo: `S${r.int(100000, 999999)}`, collectedBy: "Md. Selim (gate)", status: "registered", retainUntil: addDays(DEMO_TODAY, 30) });
  return { samples: samples.reverse(), labEquipment };
}
