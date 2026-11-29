// Grain inspection from a photo of a rice sample spread on a dark tray.
// Classical image analysis (no trained network): threshold → connected grains → size, shape and colour per grain.
// Reference dimensions are typical milled-grain values and must be calibrated against the mill's own samples.
import { rng } from "./util";

export interface VarietyRef { id: string; name: string; lengthMm: number; lb: number }
export const VARIETY_REF: VarietyRef[] = [
  { id: "miniket", name: "Miniket", lengthMm: 6.6, lb: 3.3 },
  { id: "nazirshail", name: "Nazirshail", lengthMm: 6.4, lb: 3.1 },
  { id: "brri28", name: "BRRI dhan28", lengthMm: 6.1, lb: 2.9 },
  { id: "brri75", name: "BRRI dhan75", lengthMm: 6.0, lb: 2.8 },
  { id: "brri29", name: "BRRI dhan29", lengthMm: 5.9, lb: 2.8 },
  { id: "brri49", name: "BRRI dhan49", lengthMm: 5.8, lb: 2.7 },
  { id: "paijam", name: "Paijam", lengthMm: 5.6, lb: 2.6 },
  { id: "swarna", name: "Swarna", lengthMm: 5.5, lb: 2.5 },
  { id: "br11", name: "BR11", lengthMm: 5.4, lb: 2.4 },
  { id: "kataribhog", name: "Kataribhog", lengthMm: 5.1, lb: 2.3 },
  { id: "chinigura", name: "Chinigura", lengthMm: 4.2, lb: 1.9 },
];

export type GrainClass = "whole" | "broken" | "chalky" | "discoloured" | "foreign" | "clump";
export const CLASS_COLOR: Record<GrainClass, string> = { whole: "#22c55e", broken: "#f59e0b", chalky: "#e5e7eb", discoloured: "#eab308", foreign: "#ef4444", clump: "#a855f7" };

export interface Grain { x0: number; y0: number; x1: number; y1: number; cx: number; cy: number; area: number; lengthMm: number; widthMm: number; r: number; g: number; b: number; lum: number; cls: GrainClass }
export interface Inspection {
  grains: Grain[];
  count: number;
  pct: Record<"broken" | "chalky" | "discoloured" | "foreign", number>;
  lengthMm: number;
  widthMm: number;
  lb: number;
  colour: { r: number; g: number; b: number; whiteness: number; yellowness: number; name: string };
  variety: { ref: VarietyRef; confidence: number }[];
  threshold: number;
  ms: number;
}

/* ---------------- sample generator (for demo without a camera) ---------------- */
export interface SampleSpec { varietyId: string; n: number; brokenPct: number; chalkyPct: number; discolPct: number; foreign: number; seed: number }
export function drawSample(canvas: HTMLCanvasElement, spec: SampleSpec, pxPerMm = 9) {
  const W = 720;
  const H = 480;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const r = rng(spec.seed);
  ctx.fillStyle = "#14181f";
  ctx.fillRect(0, 0, W, H);
  // faint tray texture
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = `rgba(255,255,255,${r.between(0.01, 0.03)})`;
    ctx.fillRect(r.int(0, W), r.int(0, H), 2, 2);
  }
  const ref = VARIETY_REF.find((v) => v.id === spec.varietyId) ?? VARIETY_REF[2];
  const placed: { x: number; y: number; rad: number }[] = [];
  const place = (rad: number) => {
    for (let t = 0; t < 200; t++) {
      const x = r.between(rad + 6, W - rad - 6);
      const y = r.between(rad + 6, H - rad - 6);
      if (placed.every((p) => Math.hypot(p.x - x, p.y - y) > p.rad + rad + 4)) {
        placed.push({ x, y, rad });
        return { x, y };
      }
    }
    return null;
  };
  for (let i = 0; i < spec.n; i++) {
    const broken = r.chance(spec.brokenPct / 100);
    const L = ref.lengthMm * (broken ? r.between(0.35, 0.68) : r.between(0.93, 1.07)) * pxPerMm;
    const Wd = (ref.lengthMm / ref.lb) * r.between(0.93, 1.07) * pxPerMm;
    const p = place(L / 2);
    if (!p) continue;
    const chalky = r.chance(spec.chalkyPct / 100);
    const discol = !chalky && r.chance(spec.discolPct / 100);
    const base = chalky ? [246, 246, 240] : discol ? [214, 170, 82] : [218, 205, 172];
    const j = r.between(-8, 8);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(r.between(0, Math.PI));
    const grad = ctx.createLinearGradient(0, -Wd / 2, 0, Wd / 2);
    grad.addColorStop(0, `rgb(${base[0] + j - 14},${base[1] + j - 14},${base[2] + j - 14})`);
    grad.addColorStop(0.5, `rgb(${Math.min(255, base[0] + j)},${Math.min(255, base[1] + j)},${Math.min(255, base[2] + j)})`);
    grad.addColorStop(1, `rgb(${base[0] + j - 18},${base[1] + j - 18},${base[2] + j - 18})`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    if (broken) {
      // a broken grain has one blunt end
      ctx.moveTo(-L / 2, -Wd / 2);
      ctx.lineTo(L / 2 - Wd / 2, -Wd / 2);
      ctx.ellipse(L / 2 - Wd / 2, 0, Wd / 2, Wd / 2, 0, -Math.PI / 2, Math.PI / 2);
      ctx.lineTo(-L / 2, Wd / 2);
      ctx.closePath();
    } else ctx.ellipse(0, 0, L / 2, Wd / 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  for (let i = 0; i < spec.foreign; i++) {
    const rad = r.between(6, 13);
    const p = place(rad);
    if (!p) continue;
    const husk = r.chance(0.5);
    ctx.fillStyle = husk ? `rgb(${r.int(150, 170)},${r.int(105, 120)},${r.int(55, 70)})` : `rgb(${r.int(95, 115)},${r.int(90, 105)},${r.int(85, 98)})`;
    ctx.beginPath();
    const k = r.int(5, 8);
    for (let a = 0; a < k; a++) {
      const ang = (a / k) * Math.PI * 2;
      const rr = rad * r.between(0.7, 1.1);
      ctx.lineTo(p.x + Math.cos(ang) * rr * (husk ? 1.6 : 1), p.y + Math.sin(ang) * rr * (husk ? 0.6 : 1));
    }
    ctx.closePath();
    ctx.fill();
  }
}

/* ---------------- analysis ---------------- */
function otsu(hist: Uint32Array, total: number) {
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let th = 80;
  for (let i = 0; i < 256; i++) {
    wB += hist[i];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const v = wB * wF * (mB - mF) ** 2;
    if (v > best) {
      best = v;
      th = i;
    }
  }
  return th;
}
const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

export function analyse(img: ImageData, pxPerMm: number): Inspection {
  const t0 = performance.now();
  const { width: W, height: H, data } = img;
  const lum = new Uint8Array(W * H);
  const hist = new Uint32Array(256);
  for (let i = 0; i < W * H; i++) {
    const v = Math.round(0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]);
    lum[i] = v;
    hist[v]++;
  }
  // background = the most common level; stones and husk are darker than rice, so keep the cut close to the tray
  let mode = 0;
  for (let i = 1; i < 256; i++) if (hist[i] > hist[mode]) mode = i;
  const th = Math.max(mode + 30, Math.min(otsu(hist, W * H), mode + 45));
  const label = new Int32Array(W * H);
  const stack = new Int32Array(W * H);
  type Acc = { n: number; sx: number; sy: number; sxx: number; syy: number; sxy: number; r: number; g: number; b: number; l: number; x0: number; y0: number; x1: number; y1: number };
  const comps: Acc[] = [];
  for (let s = 0; s < W * H; s++) {
    if (lum[s] <= th || label[s]) continue;
    const id = comps.length + 1;
    const a: Acc = { n: 0, sx: 0, sy: 0, sxx: 0, syy: 0, sxy: 0, r: 0, g: 0, b: 0, l: 0, x0: W, y0: H, x1: 0, y1: 0 };
    let sp = 0;
    stack[sp++] = s;
    label[s] = id;
    while (sp) {
      const p = stack[--sp];
      const x = p % W;
      const y = (p - x) / W;
      a.n++;
      a.sx += x;
      a.sy += y;
      a.sxx += x * x;
      a.syy += y * y;
      a.sxy += x * y;
      a.r += data[p * 4];
      a.g += data[p * 4 + 1];
      a.b += data[p * 4 + 2];
      a.l += lum[p];
      if (x < a.x0) a.x0 = x;
      if (x > a.x1) a.x1 = x;
      if (y < a.y0) a.y0 = y;
      if (y > a.y1) a.y1 = y;
      const nb = [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, y > 0 ? p - W : -1, y < H - 1 ? p + W : -1];
      for (const q of nb) if (q >= 0 && !label[q] && lum[q] > th) {
        label[q] = id;
        stack[sp++] = q;
      }
    }
    comps.push(a);
  }
  const minArea = Math.max(25, (pxPerMm * 0.9) ** 2);
  const raw: Grain[] = comps
    .filter((a) => a.n >= minArea)
    .map((a) => {
      const cx = a.sx / a.n;
      const cy = a.sy / a.n;
      const vxx = a.sxx / a.n - cx * cx;
      const vyy = a.syy / a.n - cy * cy;
      const vxy = a.sxy / a.n - cx * cy;
      const tr = vxx + vyy;
      const det = Math.sqrt(Math.max(0, ((vxx - vyy) / 2) ** 2 + vxy * vxy));
      const l1 = tr / 2 + det;
      const l2 = Math.max(0.01, tr / 2 - det);
      // for a filled ellipse, variance along an axis = (semi-axis)^2 / 4
      return { x0: a.x0, y0: a.y0, x1: a.x1, y1: a.y1, cx, cy, area: a.n, lengthMm: (4 * Math.sqrt(l1)) / pxPerMm, widthMm: (4 * Math.sqrt(l2)) / pxPerMm, r: a.r / a.n, g: a.g / a.n, b: a.b / a.n, lum: a.l / a.n, cls: "whole" as GrainClass };
    });
  // colour first: foreign matter is grey/brown and dull; then size relative to the sample's own whole grains
  for (const g of raw) {
    const sat = Math.max(g.r, g.g, g.b) - Math.min(g.r, g.g, g.b);
    if (g.lum < 135 || (g.lum < 150 && sat > 70 && g.r - g.b > 80)) g.cls = "foreign";
  }
  const rice = raw.filter((g) => g.cls !== "foreign");
  const medArea = median(rice.map((g) => g.area));
  for (const g of rice) if (g.area > medArea * 1.8) g.cls = "clump";
  const single = rice.filter((g) => g.cls !== "clump");
  const medLen = median(single.map((g) => g.lengthMm).filter((l) => l > 0)) || 1;
  const wholeLen = median(single.filter((g) => g.lengthMm >= medLen * 0.85).map((g) => g.lengthMm)) || medLen;
  const medLum = median(single.map((g) => g.lum));
  for (const g of single) {
    const yellow = (g.r + g.g) / 2 - g.b;
    if (g.lengthMm < wholeLen * 0.75) g.cls = "broken";
    else if (yellow > 75) g.cls = "discoloured";
    else if (g.lum > medLum + 16 && yellow < 30) g.cls = "chalky";
  }
  const count = single.length + rice.filter((g) => g.cls === "clump").reduce((a, g) => a + Math.round(g.area / medArea), 0);
  const nOf = (c: GrainClass) => raw.filter((g) => g.cls === c).length;
  const whole = single.filter((g) => g.cls !== "broken");
  const lengthMm = mean(whole.map((g) => g.lengthMm));
  const widthMm = mean(whole.map((g) => g.widthMm));
  const lb = widthMm ? lengthMm / widthMm : 0;
  const cr = mean(single.map((g) => g.r));
  const cg = mean(single.map((g) => g.g));
  const cb = mean(single.map((g) => g.b));
  const whiteness = Math.min(100, (0.299 * cr + 0.587 * cg + 0.114 * cb) / 2.55);
  const yellowness = (((cr + cg) / 2 - cb) / 255) * 100;
  const name = yellowness > 22 ? "Golden / parboiled" : yellowness > 12 ? "Creamy" : whiteness > 85 ? "Bright white" : "White";
  // nearest reference by length and slenderness, scaled so 0.3 mm ≈ 0.15 L/B
  const dist = VARIETY_REF.map((ref) => ({ ref, d: Math.hypot((lengthMm - ref.lengthMm) / 0.3, (lb - ref.lb) / 0.15) }));
  const w = dist.map((x) => Math.exp(-(x.d ** 2) / 2));
  const wt = w.reduce((a, b) => a + b, 0) || 1;
  const variety = dist.map((x, i) => ({ ref: x.ref, confidence: w[i] / wt })).sort((a, b) => b.confidence - a.confidence).slice(0, 3);
  const base = Math.max(1, count);
  return {
    grains: raw,
    count,
    pct: { broken: (nOf("broken") / base) * 100, chalky: (nOf("chalky") / base) * 100, discoloured: (nOf("discoloured") / base) * 100, foreign: (raw.filter((g) => g.cls === "foreign").reduce((a, g) => a + g.area, 0) / (raw.reduce((a, g) => a + g.area, 0) || 1)) * 100 },
    lengthMm,
    widthMm,
    lb,
    colour: { r: cr, g: cg, b: cb, whiteness, yellowness, name },
    variety,
    threshold: th,
    ms: performance.now() - t0,
  };
}
function mean(xs: number[]) {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

/** Outline each detected grain on the canvas in its class colour. */
export function overlay(canvas: HTMLCanvasElement, r: Inspection) {
  const ctx = canvas.getContext("2d")!;
  ctx.lineWidth = 2;
  for (const g of r.grains) {
    ctx.strokeStyle = CLASS_COLOR[g.cls];
    ctx.strokeRect(g.x0 - 2, g.y0 - 2, g.x1 - g.x0 + 4, g.y1 - g.y0 + 4);
  }
}
