// Business assistant: answers questions in Bangla or English from the mill's own books.
// It matches the question to an intent, reads the period ("today", "এই মাসে"…) and runs the same calculations the reports use.
// Each intent is a plain data function, so a server-side language model can later call them as tools.
import { downtimeRisk, riskScan, yieldModel } from "./ai";
import { stockSummary } from "./calc";
import { DEMO_TODAY, KG_PER_MAUND } from "./config";
import { costCards, productCost, salesProfit } from "./costing";
import { itemLabel } from "./domain";
import { arAgeing } from "./finance";
import type { DbState } from "./seed";
import { addDays, daysBetween } from "./util";

export type Lang = "bn" | "en";
export interface Answer {
  intent: string;
  lang: Lang;
  title: string;
  lines: string[];
  head?: string[];
  rows?: string[][];
  link?: { href: string; label: string };
}
interface Period { from: string; to: string; en: string; bn: string }

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
export const toBn = (s: string) => s.replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)]);
const fromBn = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
export const isBangla = (q: string) => /[ঀ-৿]/.test(q);

function period(q: string, dflt: "today" | "month" | "30d"): Period {
  const t = DEMO_TODAY;
  const m0 = `${t.slice(0, 7)}-01`;
  const n = q.match(/(\d+)\s*(day|days|দিন)/);
  if (n) return { from: addDays(t, -Number(n[1]) + 1), to: t, en: `last ${n[1]} days`, bn: `গত ${toBn(n[1])} দিনে` };
  if (/yesterday|গতকাল/.test(q)) return { from: addDays(t, -1), to: addDays(t, -1), en: "yesterday", bn: "গতকাল" };
  if (/today|আজ/.test(q)) return { from: t, to: t, en: "today", bn: "আজ" };
  if (/last month|previous month|গত মাস/.test(q)) {
    const d = new Date(m0 + "T00:00:00Z");
    d.setUTCMonth(d.getUTCMonth() - 1);
    const f = d.toISOString().slice(0, 10);
    return { from: f, to: addDays(m0, -1), en: "last month", bn: "গত মাসে" };
  }
  if (/this week|week|সপ্তাহ/.test(q)) return { from: addDays(t, -6), to: t, en: "this week", bn: "এই সপ্তাহে" };
  if (/this month|month|মাস/.test(q)) return { from: m0, to: t, en: "this month", bn: "এই মাসে" };
  if (/this year|year|বছর/.test(q)) return { from: "2026-07-01", to: t, en: "this financial year", bn: "এই অর্থবছরে" };
  if (dflt === "today") return { from: t, to: t, en: "today", bn: "আজ" };
  if (dflt === "month") return { from: m0, to: t, en: "this month", bn: "এই মাসে" };
  return { from: addDays(t, -29), to: t, en: "last 30 days", bn: "গত ৩০ দিনে" };
}

const fmt = (n: number, d = 0) => n.toLocaleString("en-IN", { maximumFractionDigits: d, minimumFractionDigits: d });
function money(n: number, lang: Lang) {
  const s = Math.abs(n) >= 1e7 ? `${fmt(n / 1e7, 2)} ${lang === "bn" ? "কোটি" : "crore"}` : Math.abs(n) >= 1e5 ? `${fmt(n / 1e5, 2)} ${lang === "bn" ? "লাখ" : "lakh"}` : fmt(n);
  return lang === "bn" ? `${toBn(s)} টাকা` : `৳${s}`;
}
function qty(kgv: number, lang: Lang) {
  const s = kgv >= 1000 ? `${fmt(kgv / 1000, 1)} ${lang === "bn" ? "টন" : "t"}` : `${fmt(kgv)} ${lang === "bn" ? "কেজি" : "kg"}`;
  return lang === "bn" ? toBn(s) : s;
}
const n_ = (x: number, lang: Lang, d = 0) => (lang === "bn" ? toBn(fmt(x, d)) : fmt(x, d));
const L = (lang: Lang, en: string, bn: string) => (lang === "bn" ? bn : en);

/* ------------------------------------------------------------------ */
/* Intents                                                             */
/* ------------------------------------------------------------------ */
type Handler = (db: DbState, q: string, lang: Lang) => Answer;
interface Intent { id: string; words: RegExp[]; need?: RegExp; run: Handler; examples: { en: string; bn: string } }

const paddyBought: Handler = (db, q, lang) => {
  const p = period(q, "today");
  const rs = db.receipts.filter((r) => r.date >= p.from && r.date <= p.to && r.status !== "weighed" && r.status !== "qc_done");
  const amt = rs.reduce((a, r) => a + r.amount, 0);
  const kgv = rs.reduce((a, r) => a + r.acceptedKg, 0);
  const pend = db.receipts.filter((r) => r.date >= p.from && r.date <= p.to && (r.status === "weighed" || r.status === "qc_done")).length;
  const by = new Map<string, { kg: number; amt: number; n: number }>();
  for (const r of rs) {
    const x = by.get(r.varietyId) ?? { kg: 0, amt: 0, n: 0 };
    x.kg += r.acceptedKg;
    x.amt += r.amount;
    x.n++;
    by.set(r.varietyId, x);
  }
  const vn = (id: string) => { const v = db.varieties.find((x) => x.id === id); return lang === "bn" ? v?.nameBn ?? id : v?.name ?? id; };
  if (!rs.length) return { intent: "paddy_bought", lang, title: L(lang, `Paddy bought ${p.en}`, `${p.bn} ধান ক্রয়`), lines: [L(lang, `No paddy purchase has been accepted ${p.en} yet.${pend ? ` ${pend} trucks are still at weighing or QC.` : ""}`, `${p.bn} এখনও কোনো ধান ক্রয় গৃহীত হয়নি।${pend ? ` ${toBn(String(pend))}টি ট্রাক ওজন বা কিউসিতে আছে।` : ""}`)], link: { href: "/procurement/", label: L(lang, "Open procurement", "ক্রয় খুলুন") } };
  return {
    intent: "paddy_bought",
    lang,
    title: L(lang, `Paddy bought ${p.en}`, `${p.bn} ধান ক্রয়`),
    lines: [
      L(lang, `${money(amt, lang)} of paddy bought ${p.en}: ${qty(kgv, lang)} (${fmt(kgv / KG_PER_MAUND)} maund) from ${rs.length} trucks, average ৳${fmt(amt / (kgv / KG_PER_MAUND))} per maund.`, `${p.bn} মোট ${money(amt, lang)}র ধান কেনা হয়েছে: ${qty(kgv, lang)} (${n_(kgv / KG_PER_MAUND, lang)} মণ), ${n_(rs.length, lang)}টি ট্রাক থেকে; গড় দর মণপ্রতি ${money(amt / (kgv / KG_PER_MAUND), lang)}।`),
      ...(pend ? [L(lang, `${pend} more trucks are at weighing or QC and not counted yet.`, `আরও ${toBn(String(pend))}টি ট্রাক ওজন বা কিউসিতে আছে, হিসাবে ধরা হয়নি।`)] : []),
    ],
    head: L(lang, "Variety|Trucks|Quantity|Amount|Rate/md", "জাত|ট্রাক|পরিমাণ|টাকা|দর/মণ").split("|"),
    rows: [...by].sort((a, b) => b[1].amt - a[1].amt).map(([v, x]) => [vn(v), n_(x.n, lang), qty(x.kg, lang), money(x.amt, lang), n_(x.amt / (x.kg / KG_PER_MAUND), lang)]),
    link: { href: "/procurement/", label: L(lang, "Open procurement", "ক্রয় খুলুন") },
  };
};

const varietyProfit: Handler = (db, q, lang) => {
  const p = period(q, "month");
  const cost = productCost(costCards(db));
  const rows = salesProfit(db, p.from, p.to, cost, (o) => {
    const v = (o.lines.find((l) => l.item.startsWith("rice:"))?.item ?? "").split(":")[1] ?? "-";
    return { key: v, label: v };
  }).filter((r) => r.key && r.key !== "-" && db.varieties.some((v) => v.id === r.key)).sort((a, b) => b.net - a.net);
  const vn = (id: string) => { const v = db.varieties.find((x) => x.id === id); return lang === "bn" ? v?.nameBn ?? id : v?.name ?? id; };
  if (!rows.length) return { intent: "variety_profit", lang, title: L(lang, "Profit by variety", "জাতভিত্তিক লাভ"), lines: [L(lang, `No delivered sales ${p.en}.`, `${p.bn} কোনো ডেলিভারি হওয়া বিক্রি নেই।`)] };
  const top = rows[0];
  const perKg = top.net / (top.kg || 1);
  return {
    intent: "variety_profit",
    lang,
    title: L(lang, `Profit by variety, ${p.en}`, `${p.bn} জাতভিত্তিক লাভ`),
    lines: [
      L(lang, `${vn(top.key)} made the most profit ${p.en}: ${money(top.net, lang)} on ${qty(top.kg, lang)} sold (৳${fmt(perKg, 2)}/kg after rice cost, freight and dealer incentives).`, `${p.bn} সবচেয়ে বেশি লাভ হয়েছে ${vn(top.key)} থেকে: ${qty(top.kg, lang)} বিক্রিতে ${money(top.net, lang)} (কেজিপ্রতি ${n_(perKg, lang, 2)} টাকা, চালের খরচ, ভাড়া ও ডিলার প্রণোদনা বাদে)।`),
      ...(rows.length > 1 && rows.at(-1)!.net < 0 ? [L(lang, `${vn(rows.at(-1)!.key)} lost ${money(-rows.at(-1)!.net, lang)}.`, `${vn(rows.at(-1)!.key)} থেকে ${money(-rows.at(-1)!.net, lang)} লোকসান হয়েছে।`)] : []),
      L(lang, "Profit here is before mill overheads (salaries, interest, depreciation).", "এই লাভ মিলের সাধারণ খরচ (বেতন, সুদ, অবচয়) বাদ দেওয়ার আগের।"),
    ],
    head: L(lang, "Variety|Sold|Revenue|Profit|Margin", "জাত|বিক্রি|আয়|লাভ|মার্জিন").split("|"),
    rows: rows.map((r) => [vn(r.key), qty(r.kg, lang), money(r.revenue, lang), money(r.net, lang), `${n_((r.net / (r.revenue || 1)) * 100, lang, 1)}%`]),
    link: { href: "/costing/", label: L(lang, "Open costing", "খরচ বিশ্লেষণ খুলুন") },
  };
};

const productionLoss: Handler = (db, q, lang) => {
  let p = period(q, "today");
  let bs = db.batches.filter((b) => b.out && (b.completedAt ?? b.date) >= p.from && (b.completedAt ?? b.date) <= p.to);
  let note = "";
  if (!bs.length && p.from === p.to) {
    const last = db.batches.filter((b) => b.out && (b.completedAt ?? b.date) < p.from).map((b) => b.completedAt ?? b.date).sort().at(-1);
    if (last) {
      note = L(lang, `No batch finished ${p.en}; showing ${last}, the last milling day.`, `${p.bn} কোনো ব্যাচ শেষ হয়নি; সর্বশেষ মিলিং দিন ${toBn(last)} দেখানো হলো।`);
      p = { from: last, to: last, en: last, bn: toBn(last) };
      bs = db.batches.filter((b) => b.out && (b.completedAt ?? b.date) === last);
    }
  }
  const ym = yieldModel(db);
  const rows = bs.map((b) => {
    const v = db.varieties.find((x) => x.id === b.varietyId)!;
    const exp = ym.predictBatch(b).yieldPct;
    const act = (b.out!.rice / b.paddyKg) * 100;
    const lostKg = Math.max(0, ((exp - act) / 100) * b.paddyKg);
    return { b, v, exp, act, lostKg, value: lostKg * v.riceRate, brokenKg: b.out!.broken };
  });
  const down = db.maintenance.filter((l) => l.date >= p.from && l.date <= p.to);
  const downH = down.reduce((a, l) => a + l.downtimeHrs, 0);
  const lostVal = rows.reduce((a, r) => a + r.value, 0);
  const lostKg = rows.reduce((a, r) => a + r.lostKg, 0);
  const downVal = downH * 4.5 * 1000 * 0.65 * 8; // rated 4.5 t/h paddy → rice at ~৳8/kg contribution
  return {
    intent: "production_loss",
    lang,
    title: L(lang, `Production losses ${p.en}`, `${p.bn} উৎপাদন ক্ষতি`),
    lines: [
      ...(note ? [note] : []),
      L(lang, `${rows.length} batches finished. Rice short of the expected yield: ${qty(lostKg, lang)}, worth ${money(lostVal, lang)}.`, `${n_(rows.length, lang)}টি ব্যাচ শেষ হয়েছে। প্রত্যাশিত ফলনের চেয়ে ${qty(lostKg, lang)} চাল কম এসেছে, মূল্য ${money(lostVal, lang)}।`),
      L(lang, `Machine downtime: ${fmt(downH, 1)} hours${downH ? ` (about ${money(downVal, lang)} of lost contribution)` : ""}.`, `মেশিন বন্ধ ছিল ${n_(downH, lang, 1)} ঘণ্টা${downH ? ` (আনুমানিক ${money(downVal, lang)} অবদান হারিয়েছে)` : ""}।`),
      L(lang, `Expected yield allows for each batch's paddy moisture, broken and storage age.`, "প্রত্যাশিত ফলনে প্রতিটি ব্যাচের ধানের আর্দ্রতা, ভাঙা দানা ও গুদামে রাখার সময় হিসাব করা হয়েছে।"),
    ],
    head: L(lang, "Batch|Variety|Yield|Expected|Rice short|Value", "ব্যাচ|জাত|ফলন|প্রত্যাশিত|চাল কম|মূল্য").split("|"),
    rows: rows.sort((a, b) => b.value - a.value).map((r) => [r.b.id, lang === "bn" ? r.v.nameBn : r.v.name, `${n_(r.act, lang, 1)}%`, `${n_(r.exp, lang, 1)}%`, qty(r.lostKg, lang), money(r.value, lang)]),
    link: { href: "/production/", label: L(lang, "Open production", "উৎপাদন খুলুন") },
  };
};

const overdue: Handler = (db, _q, lang) => {
  const rows = arAgeing(db).filter((r) => r.overdue > 0.5).sort((a, b) => b.overdue - a.overdue);
  const tot = rows.reduce((a, r) => a + r.overdue, 0);
  const oldest = (r: (typeof rows)[number]) => Math.max(0, ...r.items.filter((x) => x.due < DEMO_TODAY).map((x) => daysBetween(x.due, DEMO_TODAY)));
  return {
    intent: "overdue",
    lang,
    title: L(lang, "Customers with overdue payments", "বকেয়া পরিশোধ বাকি গ্রাহক"),
    lines: [L(lang, `${rows.length} customers are past their credit terms, ${money(tot, lang)} in total. Largest: ${rows[0]?.c.name ?? "-"} (${money(rows[0]?.overdue ?? 0, lang)}).`, `${n_(rows.length, lang)} জন গ্রাহকের পরিশোধের মেয়াদ পার হয়েছে, মোট ${money(tot, lang)}। সবচেয়ে বেশি: ${rows[0]?.c.name ?? "-"} (${money(rows[0]?.overdue ?? 0, lang)})।`)],
    head: L(lang, "Customer|Overdue|Total due|Days past due|Phone", "গ্রাহক|মেয়াদোত্তীর্ণ|মোট পাওনা|দিন পার|ফোন").split("|"),
    rows: rows.slice(0, 15).map((r) => [r.c.name, money(r.overdue, lang), money(r.total, lang), n_(oldest(r), lang), r.c.phone]),
    link: { href: "/arap/", label: L(lang, "Open receivables", "পাওনা খুলুন") },
  };
};

const stock: Handler = (db, q, lang) => {
  const s = stockSummary(db);
  const paddy = /paddy|ধান/.test(q) && !/rice|চাল/.test(q);
  const items = Object.entries(s.by).filter(([k, v]) => k.startsWith(paddy ? "paddy:" : "rice:") && v > 0.5).sort((a, b) => b[1] - a[1]);
  const label = (k: string) => {
    const [, vid, proc] = k.split(":");
    const v = db.varieties.find((x) => x.id === vid);
    if (lang === "bn") return `${v?.nameBn ?? vid}${proc ? (proc === "parboiled" ? " (সিদ্ধ)" : " (আতপ)") : ""}`;
    return itemLabel(k, db.varieties);
  };
  return {
    intent: "stock",
    lang,
    title: paddy ? L(lang, "Paddy stock", "ধানের মজুদ") : L(lang, "Rice stock", "চালের মজুদ"),
    lines: paddy
      ? [L(lang, `${qty(s.paddyKg, lang)} of paddy in the godowns (${fmt(s.paddyKg / KG_PER_MAUND)} maund), valued at ${money(s.paddyVal, lang)}.`, `গুদামে ${qty(s.paddyKg, lang)} ধান আছে (${n_(s.paddyKg / KG_PER_MAUND, lang)} মণ), মূল্য ${money(s.paddyVal, lang)}।`)]
      : [
          L(lang, `${qty(s.riceKg, lang)} of rice in stock (${fmt(s.riceKg / 50)} bags of 50 kg), worth ${money(s.riceVal, lang)} at today's prices.`, `মজুদে ${qty(s.riceKg, lang)} চাল আছে (৫০ কেজির ${n_(s.riceKg / 50, lang)} বস্তা), আজকের দরে মূল্য ${money(s.riceVal, lang)}।`),
        ],
    head: L(lang, "Product|Quantity|50 kg bags", "পণ্য|পরিমাণ|৫০ কেজি বস্তা").split("|"),
    rows: items.map(([k, v]) => [label(k), qty(v, lang), n_(v / 50, lang)]),
    link: { href: "/inventory/", label: L(lang, "Open inventory", "মজুদ খুলুন") },
  };
};

const downtime: Handler = (db, q, lang) => {
  const p = period(q, "30d");
  const by = new Map<string, { h: number; n: number; cost: number }>();
  for (const l of db.maintenance) if (l.date >= p.from && l.date <= p.to) {
    const x = by.get(l.machineId) ?? { h: 0, n: 0, cost: 0 };
    x.h += l.downtimeHrs;
    x.n += l.kind === "breakdown" ? 1 : 0;
    x.cost += l.cost;
    by.set(l.machineId, x);
  }
  const risk = new Map(downtimeRisk(db).map((r) => [r.m.id, r.p]));
  const rows = [...by].sort((a, b) => b[1].h - a[1].h);
  const mn = (id: string) => db.machines.find((m) => m.id === id)?.name ?? id;
  const top = rows[0];
  return {
    intent: "downtime",
    lang,
    title: L(lang, `Machine downtime, ${p.en}`, `${p.bn} মেশিন বন্ধের সময়`),
    lines: top
      ? [L(lang, `${mn(top[0])} was down the longest ${p.en}: ${fmt(top[1].h, 1)} hours over ${top[1].n} breakdown${top[1].n === 1 ? "" : "s"}. Total downtime ${fmt(rows.reduce((a, r) => a + r[1].h, 0), 1)} hours.`, `${p.bn} সবচেয়ে বেশি বন্ধ ছিল ${mn(top[0])}: ${n_(top[1].h, lang, 1)} ঘণ্টা, ${n_(top[1].n, lang)} বার বিকল। মোট বন্ধ ${n_(rows.reduce((a, r) => a + r[1].h, 0), lang, 1)} ঘণ্টা।`)]
      : [L(lang, `No downtime recorded ${p.en}.`, `${p.bn} কোনো মেশিন বন্ধ থাকার রেকর্ড নেই।`)],
    head: L(lang, "Machine|Hours down|Breakdowns|Repair cost|Breakdown risk (7 days)", "মেশিন|বন্ধ (ঘণ্টা)|বিকল|মেরামত খরচ|ঝুঁকি (৭ দিন)").split("|"),
    rows: rows.map(([id, x]) => [mn(id), n_(x.h, lang, 1), n_(x.n, lang), money(x.cost, lang), `${n_((risk.get(id) ?? 0) * 100, lang)}%`]),
    link: { href: "/ai/#production", label: L(lang, "Downtime prediction", "বন্ধের পূর্বাভাস") },
  };
};

const cash: Handler = (db, _q, lang) => {
  const b = db.balances;
  const snd = db.bankExtra?.AC3 ?? 0;
  const petty = db.bankExtra?.AC7 ?? 0;
  const total = b.cash + b.bank + b.bkash + b.nagad + snd + petty;
  const rows: [string, string, number][] = [["Cash in hand", "হাতে নগদ", b.cash], ["Bank (current)", "ব্যাংক (চলতি)", b.bank], ["Sonali SND", "সোনালী এসএনডি", snd], ["bKash", "বিকাশ", b.bkash], ["Nagad", "নগদ (মোবাইল)", b.nagad], ["Petty cash", "খুচরা নগদ", petty]];
  const ccFree = db.loan.ccLimit - db.loan.outstanding;
  return {
    intent: "cash",
    lang,
    title: L(lang, "Cash & bank position", "নগদ ও ব্যাংক অবস্থা"),
    lines: [
      L(lang, `${money(total, lang)} available across cash, bank and mobile wallets.`, `নগদ, ব্যাংক ও মোবাইল ওয়ালেটে মোট ${money(total, lang)} আছে।`),
      L(lang, `CC loan: ${money(db.loan.outstanding, lang)} used of ${money(db.loan.ccLimit, lang)}; ${money(ccFree, lang)} still available.`, `সিসি ঋণ: ${money(db.loan.ccLimit, lang)} সীমার মধ্যে ${money(db.loan.outstanding, lang)} ব্যবহৃত; আরও ${money(ccFree, lang)} তোলা যাবে।`),
    ],
    head: L(lang, "Account|Balance", "হিসাব|ব্যালান্স").split("|"),
    rows: rows.map(([en, bn, v]) => [lang === "bn" ? bn : en, money(v, lang)]),
    link: { href: "/cashbank/", label: L(lang, "Open cash & bank", "নগদ ও ব্যাংক খুলুন") },
  };
};

const sales: Handler = (db, q, lang) => {
  const p = period(q, "today");
  const os = db.orders.filter((o) => o.date >= p.from && o.date <= p.to && o.status !== "cancelled");
  const amt = os.reduce((a, o) => a + o.total, 0);
  const kgv = os.reduce((a, o) => a + o.lines.reduce((s, l) => s + l.kg, 0), 0);
  const coll = db.payments.filter((x) => x.direction === "in" && x.partyKind === "customer" && x.date >= p.from && x.date <= p.to).reduce((a, x) => a + x.amount, 0);
  const by = new Map<string, number>();
  for (const o of os) by.set(o.customerId, (by.get(o.customerId) ?? 0) + o.total);
  return {
    intent: "sales",
    lang,
    title: L(lang, `Sales ${p.en}`, `${p.bn} বিক্রি`),
    lines: [L(lang, `${os.length} orders worth ${money(amt, lang)} (${qty(kgv, lang)}) ${p.en}. Collections: ${money(coll, lang)}.`, `${p.bn} ${n_(os.length, lang)}টি অর্ডার, মোট ${money(amt, lang)} (${qty(kgv, lang)})। আদায়: ${money(coll, lang)}।`)],
    head: L(lang, "Customer|Amount", "গ্রাহক|টাকা").split("|"),
    rows: [...by].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([c, v]) => [db.customers.find((x) => x.id === c)?.name ?? c, money(v, lang)]),
    link: { href: "/sales/", label: L(lang, "Open sales", "বিক্রি খুলুন") },
  };
};

const approvals: Handler = (db, _q, lang) => {
  const ps = db.approvals.filter((a) => a.status === "pending");
  return {
    intent: "approvals",
    lang,
    title: L(lang, "Pending approvals", "অনুমোদনের অপেক্ষায়"),
    lines: [L(lang, `${ps.length} requests are waiting, ${money(ps.reduce((a, x) => a + x.amount, 0), lang)} in total.`, `${n_(ps.length, lang)}টি অনুরোধ অপেক্ষায়, মোট ${money(ps.reduce((a, x) => a + x.amount, 0), lang)}।`)],
    head: L(lang, "Date|Request|Amount|From", "তারিখ|অনুরোধ|টাকা|কার কাছ থেকে").split("|"),
    rows: ps.map((a) => [lang === "bn" ? toBn(a.date) : a.date, a.title, money(a.amount, lang), a.requestedBy]),
    link: { href: "/approvals/", label: L(lang, "Open approvals", "অনুমোদন খুলুন") },
  };
};

const dadon: Handler = (db, _q, lang) => {
  const ss = db.suppliers.filter((s) => s.advance > 0).sort((a, b) => b.advance - a.advance);
  const tot = ss.reduce((a, s) => a + s.advance, 0);
  return {
    intent: "dadon",
    lang,
    title: L(lang, "Dadon (advances to farmers)", "দাদন (কৃষককে অগ্রিম)"),
    lines: [L(lang, `${money(tot, lang)} of dadon is outstanding with ${ss.length} suppliers.`, `${n_(ss.length, lang)} জন সরবরাহকারীর কাছে ${money(tot, lang)} দাদন বাকি আছে।`)],
    head: L(lang, "Supplier|Advance|Last delivery", "সরবরাহকারী|অগ্রিম|শেষ সরবরাহ").split("|"),
    rows: ss.slice(0, 15).map((s) => {
      const last = db.receipts.filter((r) => r.supplierId === s.id).at(-1)?.date ?? "-";
      return [s.name, money(s.advance, lang), lang === "bn" ? toBn(last) : last];
    }),
    link: { href: "/suppliers/", label: L(lang, "Open suppliers", "সরবরাহকারী খুলুন") },
  };
};

const yieldQ: Handler = (db, q, lang) => {
  const p = period(q, "30d");
  const bs = db.batches.filter((b) => b.out && b.date >= p.from && b.date <= p.to);
  const by = new Map<string, { paddy: number; rice: number; broken: number }>();
  for (const b of bs) {
    const x = by.get(b.varietyId) ?? { paddy: 0, rice: 0, broken: 0 };
    x.paddy += b.paddyKg;
    x.rice += b.out!.rice;
    x.broken += b.out!.broken;
    by.set(b.varietyId, x);
  }
  const paddy = bs.reduce((a, b) => a + b.paddyKg, 0);
  const rice = bs.reduce((a, b) => a + b.out!.rice, 0);
  return {
    intent: "yield",
    lang,
    title: L(lang, `Paddy-to-rice conversion, ${p.en}`, `${p.bn} ধান থেকে চাল রূপান্তর`),
    lines: [L(lang, `${qty(paddy, lang)} paddy milled into ${qty(rice, lang)} head rice: ${fmt((rice / (paddy || 1)) * 100, 1)}% yield.`, `${qty(paddy, lang)} ধান থেকে ${qty(rice, lang)} চাল: ফলন ${n_((rice / (paddy || 1)) * 100, lang, 1)}%।`)],
    head: L(lang, "Variety|Paddy|Rice|Yield|Standard|Broken", "জাত|ধান|চাল|ফলন|মানদণ্ড|খুদ").split("|"),
    rows: [...by].map(([vid, x]) => {
      const v = db.varieties.find((y) => y.id === vid)!;
      return [lang === "bn" ? v.nameBn : v.name, qty(x.paddy, lang), qty(x.rice, lang), `${n_((x.rice / x.paddy) * 100, lang, 1)}%`, `${n_(v.yieldRice * 100, lang, 1)}%`, `${n_((x.broken / x.paddy) * 100, lang, 1)}%`];
    }),
    link: { href: "/production/", label: L(lang, "Open production", "উৎপাদন খুলুন") },
  };
};

const payables: Handler = (db, _q, lang) => {
  const ss = db.suppliers.filter((s) => s.payable > 0.5).sort((a, b) => b.payable - a.payable);
  return {
    intent: "payables",
    lang,
    title: L(lang, "What we owe suppliers", "সরবরাহকারীদের কাছে দেনা"),
    lines: [L(lang, `${money(ss.reduce((a, s) => a + s.payable, 0), lang)} is unpaid to ${ss.length} suppliers.`, `${n_(ss.length, lang)} জন সরবরাহকারীর কাছে ${money(ss.reduce((a, s) => a + s.payable, 0), lang)} পরিশোধ বাকি।`)],
    head: L(lang, "Supplier|Payable", "সরবরাহকারী|দেনা").split("|"),
    rows: ss.slice(0, 15).map((s) => [s.name, money(s.payable, lang)]),
    link: { href: "/arap/", label: L(lang, "Open payables", "দেনা খুলুন") },
  };
};

const risk: Handler = (db, _q, lang) => {
  const fs = riskScan(db);
  const high = fs.filter((f) => f.severity === "high");
  return {
    intent: "risk",
    lang,
    title: L(lang, "Risk & fraud alerts", "ঝুঁকি ও জালিয়াতি সতর্কতা"),
    lines: [L(lang, `${fs.length} alerts, ${high.length} high priority.`, `${n_(fs.length, lang)}টি সতর্কতা, এর মধ্যে ${n_(high.length, lang)}টি জরুরি।`)],
    head: L(lang, "Date|Alert|Reference", "তারিখ|সতর্কতা|রেফারেন্স").split("|"),
    rows: high.slice(0, 10).map((f) => [lang === "bn" ? toBn(f.date) : f.date, f.title, f.ref]),
    link: { href: "/ai/#risk", label: L(lang, "Open risk & fraud", "ঝুঁকি খুলুন") },
  };
};

export const INTENTS: Intent[] = [
  { id: "dadon", words: [/dadon|advance|দাদন|অগ্রিম/], need: /dadon|advance|দাদন|অগ্রিম/, run: dadon, examples: { en: "How much dadon is outstanding?", bn: "কত দাদন বাকি আছে?" } },
  { id: "risk", words: [/fraud|risk|suspicious|alert|জালিয়াতি|ঝুঁকি|সন্দেহ|সতর্ক/], need: /fraud|risk|suspicious|alert|জালিয়াতি|ঝুঁকি|সন্দেহ|সতর্ক/, run: risk, examples: { en: "Any fraud or risk alerts?", bn: "কোনো জালিয়াতি বা ঝুঁকির সতর্কতা আছে?" } },
  { id: "approvals", words: [/approv|pending|অনুমোদন|অপেক্ষা/], need: /approv|অনুমোদন/, run: approvals, examples: { en: "What is waiting for my approval?", bn: "কী কী অনুমোদনের অপেক্ষায় আছে?" } },
  { id: "payables", words: [/payable|we owe|supplier due|দেনা|পরিশোধ/, /supplier|farmer|সরবরাহকারী|কৃষক|পাইকার/], need: /payable|we owe|supplier due|দেনা|পরিশোধ/, run: payables, examples: { en: "How much do we owe suppliers?", bn: "সরবরাহকারীদের কাছে কত দেনা?" } },
  { id: "yield", words: [/yield|conversion|outturn|recovery|ফলন|রূপান্তর|আউটটার্ন/], need: /yield|conversion|outturn|recovery|ফলন|রূপান্তর|আউটটার্ন/, run: yieldQ, examples: { en: "What is our paddy-to-rice yield this month?", bn: "এই মাসে ধান থেকে চালের ফলন কত?" } },
  { id: "paddy_bought", words: [/paddy|ধান/, /bought|buy|purchas|procure|কেনা|কিনে|ক্রয়|কিনেছি/], need: /bought|buy|purchas|procure|কেনা|কিন|ক্রয়/, run: paddyBought, examples: { en: "How much paddy did we buy today?", bn: "আজকে মোট কত টাকার ধান কেনা হয়েছে?" } },
  { id: "variety_profit", words: [/variety|varieties|জাত/, /profit|margin|লাভ|মুনাফা/], need: /profit|margin|লাভ|মুনাফা/, run: varietyProfit, examples: { en: "Which variety generated the highest profit this month?", bn: "এই মাসে কোন জাতে সবচেয়ে বেশি লাভ হয়েছে?" } },
  { id: "production_loss", words: [/loss|losses|short|wastage|লোকসান|ক্ষতি|ঘাটতি|অপচয়/, /production|mill|batch|উৎপাদন|মিল|ব্যাচ/], need: /loss|short|wastage|লোকসান|ক্ষতি|ঘাটতি|অপচয়/, run: productionLoss, examples: { en: "Show me today's production losses.", bn: "আজকের উৎপাদন ক্ষতি দেখাও।" } },
  { id: "overdue", words: [/overdue|outstanding|receivable|unpaid|owe us|বকেয়া|বাকি|পাওনা|আদায়/, /customer|client|গ্রাহক|ক্রেতা|কাস্টমার/], need: /overdue|outstanding|receivable|unpaid|owe us|বকেয়া|বাকি|পাওনা/, run: overdue, examples: { en: "Which customers have overdue payments?", bn: "কোন গ্রাহকদের বকেয়া আছে?" } },
  { id: "stock", words: [/stock|inventory|available|godown|মজুদ|স্টক|গুদাম/, /rice|চাল|paddy|ধান/], need: /stock|inventory|available|godown|মজুদ|স্টক|গুদাম|কত.*আছে/, run: stock, examples: { en: "How much rice stock is available?", bn: "কত চাল মজুদ আছে?" } },
  { id: "downtime", words: [/machine|downtime|breakdown|মেশিন|যন্ত্র|বিকল|বন্ধ/, /downtime|breakdown|hours|বন্ধ|বিকল/], need: /machine|downtime|breakdown|মেশিন|যন্ত্র|বিকল/, run: downtime, examples: { en: "Which machines have the highest downtime?", bn: "কোন মেশিন সবচেয়ে বেশি বন্ধ ছিল?" } },
  { id: "cash", words: [/cash|bank|balance|liquidity|নগদ|ব্যাংক|ক্যাশ|টাকা আছে/], need: /cash|bank|balance|liquidity|নগদ|ব্যাংক|ক্যাশ|টাকা আছে/, run: cash, examples: { en: "How much cash and bank balance do we have?", bn: "নগদ ও ব্যাংকে কত টাকা আছে?" } },
  { id: "sales", words: [/sales|sold|sell|revenue|বিক্রি|বিক্রয়|বেচা/], need: /sales|sold|sell|revenue|বিক্রি|বিক্রয়|বেচা/, run: sales, examples: { en: "What were today's sales?", bn: "আজ কত টাকার বিক্রি হয়েছে?" } },
];

export function ask(db: DbState, question: string): Answer {
  const lang: Lang = isBangla(question) ? "bn" : "en";
  const q = fromBn(question.toLowerCase());
  const scored = INTENTS.map((it) => ({ it, s: it.words.filter((w) => w.test(q)).length + (it.need && it.need.test(q) ? 0.5 : -5) })).sort((a, b) => b.s - a.s);
  const best = scored[0];
  if (!best || best.s < 1)
    return {
      intent: "help",
      lang,
      title: L(lang, "I didn't catch that", "প্রশ্নটি বুঝতে পারিনি"),
      lines: [L(lang, "I can answer questions about purchases, profit, production losses, overdue customers, stock, machines, cash, sales, approvals, dadon, yield, payables and risk alerts. Try one of these:", "আমি ক্রয়, লাভ, উৎপাদন ক্ষতি, বকেয়া, মজুদ, মেশিন, নগদ, বিক্রি, অনুমোদন, দাদন, ফলন, দেনা ও ঝুঁকি নিয়ে উত্তর দিতে পারি। যেমন:"), ...INTENTS.filter((i) => ["paddy_bought", "variety_profit", "production_loss", "overdue", "stock", "downtime"].includes(i.id)).map((i) => `• ${lang === "bn" ? i.examples.bn : i.examples.en}`)],
    };
  return best.it.run(db, q, lang);
}
