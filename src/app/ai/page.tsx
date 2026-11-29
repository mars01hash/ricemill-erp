"use client";

import { Camera, ImageUp, Mic, Send, ShieldAlert, Sparkles } from "lucide-react";
import Link from "next/link";
import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Area, Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTooltip, Legend as ChartLegend, SERIES, axisProps, barProps, gridProps, lineProps } from "@/components/charts";
import { Callout, Pills } from "@/components/commercial-ui";
import { Badge, Button, Card, Field, Input, PageHeader, Progress, Select, Stat, Table, Tabs, Toast } from "@/components/ui";
import {
  RISK_LABEL,
  bottlenecks,
  customerBehaviour,
  dealerPrediction,
  downtimeRisk,
  dynamicPricing,
  efficiency,
  inventoryOptimisation,
  moistureAdvice,
  priceForecast,
  profitForecast,
  purchaseRecommendations,
  qualityAnomalies,
  riskScan,
  salesForecast,
  seasonalProcurement,
  supplierPriceComparison,
  supplierQualityPrediction,
  yieldModel,
  type RiskFlag,
} from "@/lib/ai";
import { INTENTS, ask, type Answer } from "@/lib/assistant";
import { MassBalance } from "@/components/leakage";
import { DEMO_TODAY } from "@/lib/config";
import { itemLabel } from "@/lib/domain";
import { cashForecast } from "@/lib/finance";
import { useT } from "@/lib/i18n";
import { gradeRice } from "@/lib/qc";
import { useDb } from "@/lib/store";
import { cn, fmtDate, fmtDay, monthLabel, num, pct, tk, tkShort, tons } from "@/lib/util";
import { CLASS_COLOR, VARIETY_REF, analyse, drawSample, overlay, type GrainClass, type Inspection } from "@/lib/vision";

type TabId = "assistant" | "procurement" | "production" | "quality" | "business" | "risk";
const TAB_IDS: TabId[] = ["assistant", "procurement", "production", "quality", "business", "risk"];
function subscribeHash(cb: () => void) {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
}

export default function AiPage() {
  const t = useT();
  const db = useDb();
  const hash = useSyncExternalStore(subscribeHash, () => window.location.hash.slice(1), () => "");
  const [picked, setPicked] = useState<TabId | null>(null);
  const tab: TabId = picked ?? (TAB_IDS.includes(hash as TabId) ? (hash as TabId) : "assistant");
  const setTab = (id: TabId) => {
    setPicked(id);
    history.replaceState(null, "", `#${id}`);
  };
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);
  const risks = useMemo(() => riskScan(db), [db]);
  const ym = useMemo(() => yieldModel(db), [db]);
  const sf = useMemo(() => salesForecast(db), [db]);
  const main = useMemo(() => priceForecast(db, "miniket"), [db]);
  return (
    <div>
      <PageHeader title={t("AI Intelligence")} subtitle="Forecasts, predictions and alerts learned from the mill's own records, plus an assistant that answers in Bangla or English" />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Miniket paddy, 14 days out" value={main ? `৳${num(main.in14)}/md` : "-"} sub={main ? `${main.changePct >= 0 ? "+" : ""}${pct(main.changePct)} from ৳${num(main.today)} today · ${main.signal}` : ""} />
        <Stat label="Rice sales, next 30 days" value={tons(sf.total, 0)} sub={`Trend ${sf.weeklyTrendPct >= 0 ? "+" : ""}${pct(sf.weeklyTrendPct)} a week`} />
        <Stat label="Yield model accuracy" value={`R² ${num(ym.r2, 2)}`} sub={`±${num(ym.se, 1)} points, trained on ${ym.n} batches`} />
        <Stat label="Risk alerts" value={num(risks.length)} sub={`${risks.filter((r) => r.severity === "high").length} high priority`} />
      </div>
      <Tabs<TabId>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "assistant", label: "Assistant" },
          { id: "procurement", label: "Procurement" },
          { id: "production", label: "Production" },
          { id: "quality", label: "Quality & vision" },
          { id: "business", label: "Business" },
          { id: "risk", label: `Risk & fraud (${risks.length})` },
        ]}
      />
      {tab === "assistant" && <Assistant />}
      {tab === "procurement" && <Procurement />}
      {tab === "production" && <Production ym={ym} />}
      {tab === "quality" && <Quality />}
      {tab === "business" && <Business onApplied={setToast} />}
      {tab === "risk" && <Risk flags={risks} />}
      <Toast msg={toast} onDone={clearToast} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Assistant                                                           */
/* ------------------------------------------------------------------ */
function Assistant() {
  const db = useDb();
  const [q, setQ] = useState("");
  const [log, setLog] = useState<{ q: string; a: Answer }[]>([]);
  const [listening, setListening] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const submit = (text: string) => {
    const s = text.trim();
    if (!s) return;
    setLog((l) => [...l, { q: s, a: ask(db, s) }]);
    setQ("");
    setTimeout(() => end.current?.scrollIntoView({ behavior: "smooth", block: "end" }), 50);
  };
  const voice = (lang: "bn-BD" | "en-US") => {
    type Rec = { lang: string; interimResults: boolean; start: () => void; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; onerror: () => void };
    const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    const R = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!R) return;
    const r = new R();
    r.lang = lang;
    r.interimResults = false;
    r.onresult = (e) => submit(e.results[0][0].transcript);
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    setListening(true);
    r.start();
  };
  const examples = INTENTS.filter((i) => ["paddy_bought", "variety_profit", "production_loss", "overdue", "stock", "downtime"].includes(i.id));
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
      <Card title="Ask the mill" subtitle="Type or speak a question in Bangla or English. Answers come from today's books.">
        <div className="max-h-[560px] min-h-[260px] space-y-4 overflow-y-auto pr-1">
          {!log.length && <div className="py-10 text-center text-sm text-muted"><Sparkles className="mx-auto mb-2 text-brand" size={22} />Ask about purchases, profit, losses, dues, stock, machines, cash or risk.</div>}
          {log.map((x, i) => (
            <div key={i} className="space-y-2">
              <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-brand px-3.5 py-2 text-sm text-white">{x.q}</div>
              <AnswerCard a={x.a} />
            </div>
          ))}
          <div ref={end} />
        </div>
        <form
          className="mt-3 flex gap-2 border-t border-line pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit(q);
          }}
        >
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="আজকে মোট কত টাকার ধান কেনা হয়েছে? / How much rice stock is available?" className="flex-1" />
          <Button type="button" variant="secondary" onClick={() => voice("bn-BD")} title="Speak in Bangla" disabled={listening}>
            <Mic size={15} /> বাংলা
          </Button>
          <Button type="button" variant="secondary" onClick={() => voice("en-US")} title="Speak in English" disabled={listening}>
            <Mic size={15} /> EN
          </Button>
          <Button type="submit">
            <Send size={15} /> Ask
          </Button>
        </form>
      </Card>
      <div className="space-y-4">
        <Card title="Try asking">
          <div className="space-y-1.5">
            {examples.flatMap((i) => [i.examples.bn, i.examples.en]).map((s) => (
              <button key={s} onClick={() => submit(s)} className="block w-full rounded-lg border border-line px-3 py-2 text-left text-[13px] text-ink-2 hover:border-brand hover:text-brand">
                {s}
              </button>
            ))}
          </div>
        </Card>
        <Card title="Also understands">
          <div className="flex flex-wrap gap-1.5">
            {INTENTS.filter((i) => !examples.includes(i)).map((i) => (
              <button key={i.id} onClick={() => submit(i.examples.en)} className="rounded-full bg-card-3 px-2.5 py-1 text-xs text-ink-2 hover:text-brand">
                {i.examples.en}
              </button>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

function AnswerCard({ a }: { a: Answer }) {
  return (
    <div className="max-w-[95%] rounded-2xl rounded-bl-sm border border-line bg-card-2 p-3.5">
      <div className="mb-1 flex items-center gap-2 text-[13px] font-semibold text-ink"><Sparkles size={14} className="text-brand" />{a.title}</div>
      <div className="space-y-1 text-sm leading-relaxed text-ink-2">{a.lines.map((l, i) => <p key={i}>{l}</p>)}</div>
      {a.rows && a.head && a.rows.length > 0 && (
        <div className="mt-2.5 overflow-x-auto">
          <table className="w-full text-[12.5px]">
            <thead>
              <tr className="text-left text-muted">{a.head.map((h, i) => <th key={h} className={cn("border-b border-line py-1.5 pr-3 font-medium", i > 0 && "text-right")}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {a.rows.slice(0, 12).map((r, i) => (
                <tr key={i}>{r.map((c, j) => <td key={j} className={cn("border-b border-line/60 py-1.5 pr-3", j > 0 && "num text-right")}>{c}</td>)}</tr>
              ))}
            </tbody>
          </table>
          {a.rows.length > 12 && <div className="mt-1 text-[11px] text-muted">+{a.rows.length - 12} more</div>}
        </div>
      )}
      {a.link && <Link href={a.link.href} className="mt-2 inline-block text-[12.5px] font-medium text-brand hover:underline">{a.link.label} →</Link>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Procurement                                                         */
/* ------------------------------------------------------------------ */
function Procurement() {
  const db = useDb();
  const [vid, setVid] = useState("miniket");
  const pf = useMemo(() => priceForecast(db, vid), [db, vid]);
  const recos = useMemo(() => purchaseRecommendations(db), [db]);
  const seas = useMemo(() => seasonalProcurement(db), [db]);
  const cmp = useMemo(() => supplierPriceComparison(db), [db]);
  const qual = useMemo(() => supplierQualityPrediction(db), [db]);
  const chart = pf ? [...pf.history.slice(-30).map((h) => ({ d: fmtDay(h.date), actual: h.rate })), ...pf.forecast.map((f) => ({ d: fmtDay(f.date), forecast: f.rate, band: [f.lo, f.hi] as [number, number] }))] : [];
  return (
    <div className="space-y-4">
      <Card
        title="Paddy market price forecast"
        subtitle="Last 30 days of market rates and the next 14, with a 90% range"
        actions={<Select value={vid} onChange={(e) => setVid(e.target.value)} options={db.varieties.map((v) => ({ value: v.id, label: v.name }))} />}
      >
        {pf ? (
          <>
            <div className="mb-2 flex flex-wrap items-center gap-3 text-sm">
              <span>Today <b className="num">৳{num(pf.today)}</b>/md</span>
              <span>In 14 days <b className="num">৳{num(pf.in14)}</b>/md ({pf.changePct >= 0 ? "+" : ""}{pct(pf.changePct)})</span>
              <Badge tone={pf.signal === "buy now" ? "warn" : pf.signal === "wait" ? "ok" : "neutral"}>{pf.signal === "buy now" ? "Prices rising: buy ahead" : pf.signal === "wait" ? "Prices easing: buy to need" : "Stable: buy to plan"}</Badge>
            </div>
            <div className="h-64">
              <ResponsiveContainer>
                <ComposedChart data={chart} margin={{ top: 8, right: 8, left: -4, bottom: 0 }}>
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="d" {...axisProps} interval={4} />
                  <YAxis {...axisProps} width={48} domain={["auto", "auto"]} />
                  <Tooltip content={<ChartTooltip format={(v) => `৳${num(v)}`} />} />
                  <Area dataKey="band" name="90% range" fill={SERIES[1]} fillOpacity={0.15} stroke="none" />
                  <Line dataKey="actual" name="Market rate" stroke={SERIES[0]} {...lineProps} />
                  <Line dataKey="forecast" name="Forecast" stroke={SERIES[1]} strokeDasharray="5 4" {...lineProps} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
            <ChartLegend items={[{ label: "Market rate", color: SERIES[0], kind: "line" }, { label: "Forecast", color: SERIES[1], kind: "line" }]} />
          </>
        ) : (
          <div className="py-8 text-center text-sm text-muted">Not enough market prices recorded for this variety.</div>
        )}
      </Card>

      <Card title="Purchase recommendations" subtitle="Per variety: stock cover, the price outlook and how far ahead to buy">
        <Table
          rows={recos}
          rowKey={(r) => r.v.id}
          cols={[
            { key: "v", header: "Variety", cell: (r) => r.v.name },
            { key: "u", header: "Milling / day", align: "right", cell: (r) => tons(r.usePerDay, 1) },
            { key: "h", header: "In stock", align: "right", cell: (r) => tons(r.have, 0) },
            { key: "c", header: "Cover", align: "right", cell: (r) => <span className={r.cover < 4 ? "text-danger" : ""}>{num(r.cover, 1)} d</span> },
            { key: "o", header: "Price, 14 d", align: "right", cell: (r) => <span className={r.outlook > 0 ? "text-warn" : "text-ok"}>{r.outlook >= 0 ? "+" : ""}{pct(r.outlook)}</span> },
            { key: "b", header: "Buy", align: "right", cell: (r) => (r.buyKg > 0 ? `${tons(r.buyKg, 0)} · ${num(r.buyKg / 40)} md` : "-") },
            { key: "m", header: "Pay up to", align: "right", cell: (r) => (r.maxRate ? `৳${num(r.maxRate)}/md` : "-") },
            { key: "a", header: "Advice", cell: (r) => <div>{r.action}{r.best.length > 0 && <div className="text-[11px] font-normal text-muted">Best value: {r.best.join(", ")}</div>}</div> },
          ]}
        />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Seasonal procurement forecast" subtitle="Paddy needed in the next three months">
          <Table
            rows={seas}
            rowKey={(r) => r.month}
            cols={[
              { key: "m", header: "Month", cell: (r) => monthLabel(r.month) },
              { key: "n", header: "Need", align: "right", cell: (r) => tons(r.needKg, 0) },
              { key: "s", header: "From stock", align: "right", cell: (r) => tons(r.fromStockKg, 0) },
              { key: "b", header: "To buy", align: "right", cell: (r) => tons(r.buyKg, 0) },
              { key: "x", header: "Season", cell: (r) => <span className="text-xs">{r.note}</span> },
            ]}
          />
        </Card>
        <Card title="Supplier price comparison" subtitle="Rate paid vs the market on the same day, last 30 days">
          <Table
            rows={cmp}
            rowKey={(r) => r.s.id}
            pageSize={8}
            cols={[
              { key: "s", header: "Supplier", cell: (r) => r.s.name },
              { key: "t", header: "Trucks", align: "right", cell: (r) => r.trucks },
              { key: "q", header: "Maund", align: "right", cell: (r) => num(r.md) },
              { key: "v", header: "vs market", align: "right", cell: (r) => <span className={r.vsMarket > 2 ? "text-danger" : r.vsMarket < 0 ? "text-ok" : ""}>{r.vsMarket >= 0 ? "+" : ""}{pct(r.vsMarket)}</span> },
              { key: "o", header: "Paid over", align: "right", cell: (r) => (r.overpaid > 0 ? tk(r.overpaid) : "-") },
            ]}
          />
        </Card>
      </div>

      <Card title="Supplier quality prediction" subtitle="Expected quality of each supplier's next truck">
        <Table
          rows={qual}
          rowKey={(r) => r.s.id}
          cols={[
            { key: "s", header: "Supplier", cell: (r) => <div>{r.s.name}<div className="text-[11px] font-normal text-muted">{r.n} lab tests</div></div> },
            { key: "m", header: "Moisture", align: "right", cell: (r) => <span className={r.moist > 15 ? "text-danger" : ""}>{pct(r.moist)}</span> },
            { key: "t", header: "Trend / truck", align: "right", cell: (r) => <span className={r.trend > 0.1 ? "text-warn" : "text-muted"}>{r.trend >= 0 ? "+" : ""}{num(r.trend, 2)}</span> },
            { key: "b", header: "Broken", align: "right", cell: (r) => pct(r.broken) },
            { key: "p", header: "Purity", align: "right", cell: (r) => pct(r.purity) },
            { key: "d", header: "Expected deduction", align: "right", cell: (r) => pct(r.deductPct) },
            { key: "r", header: "Risk", cell: (r) => <Badge tone={r.risk >= 2 ? "danger" : r.risk === 1 ? "warn" : "ok"}>{r.risk >= 2 ? "High" : r.risk === 1 ? "Watch" : "Low"}</Badge> },
          ]}
        />
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Production                                                          */
/* ------------------------------------------------------------------ */
function Production({ ym }: { ym: ReturnType<typeof yieldModel> }) {
  const db = useDb();
  const upcoming = db.batches.filter((b) => b.status !== "completed").map((b) => ({ b, p: ym.predictBatch(b), v: db.varieties.find((x) => x.id === b.varietyId)! }));
  const short = [...ym.residuals].sort((a, b) => a.gap - b.gap).slice(0, 8);
  const moist = useMemo(() => moistureAdvice(db), [db]);
  const bn = useMemo(() => bottlenecks(db), [db]);
  const dt = useMemo(() => downtimeRisk(db), [db]);
  const eff = useMemo(() => efficiency(db), [db]);
  const avg = (k: "availability" | "performance" | "quality" | "oee") => eff.reduce((a, x) => a + x[k], 0) / (eff.length || 1);
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Rice yield prediction" subtitle={`Regression on ${ym.n} completed batches · R² ${num(ym.r2, 2)} · typical error ±${num(ym.se, 1)} points`}>
          <div className="mb-2 text-xs font-medium text-muted">What moves yield (points of yield per unit)</div>
          <div className="space-y-1.5">
            {ym.effects.map((e) => (
              <div key={e.k} className="flex items-center justify-between text-sm">
                <span>{e.label}</span>
                <span className={cn("num", e.coef > 0 ? "text-ok" : "text-danger")}>{e.coef > 0 ? "+" : ""}{num(e.coef, 3)}</span>
              </div>
            ))}
          </div>
          <div className="mt-4 mb-1 text-xs font-medium text-muted">Batches not yet milled</div>
          <Table
            rows={upcoming}
            rowKey={(r) => r.b.id}
            pageSize={5}
            empty="No planned batches"
            cols={[
              { key: "b", header: "Batch", cell: (r) => <div>{r.b.id}<div className="text-[11px] font-normal text-muted">{r.v.name} · {tons(r.b.paddyKg, 1)}</div></div> },
              { key: "y", header: "Expected yield", align: "right", cell: (r) => `${pct(r.p.yieldPct)} · ${tons((r.p.yieldPct / 100) * r.b.paddyKg, 1)}` },
              { key: "k", header: "Expected broken", align: "right", cell: (r) => pct(r.p.brokenPct) },
            ]}
          />
        </Card>
        <Card title="Paddy-to-rice conversion: biggest shortfalls" subtitle="Actual yield against what the model expected for that paddy">
          <Table
            rows={short}
            rowKey={(r) => r.b.id}
            pageSize={8}
            cols={[
              { key: "b", header: "Batch", cell: (r) => <div>{r.b.id}<div className="text-[11px] font-normal text-muted">{fmtDate(r.b.date)} · shift {r.b.shift}</div></div> },
              { key: "a", header: "Actual", align: "right", cell: (r) => pct(r.actual) },
              { key: "e", header: "Expected", align: "right", cell: (r) => pct(r.predicted) },
              { key: "g", header: "Gap", align: "right", cell: (r) => <span className={r.gap < -1 ? "text-danger" : ""}>{num(r.gap, 1)}</span> },
              { key: "k", header: "Rice lost", align: "right", cell: (r) => tons(Math.max(0, -r.gap / 100) * r.b.paddyKg, 2) },
            ]}
          />
        </Card>
      </div>

      <Card title="Moisture-based recommendations" subtitle="Lots in the godowns whose moisture needs action before milling">
        <Table
          rows={moist}
          rowKey={(r) => r.l.id}
          pageSize={8}
          empty="All lots are within 12.5–14.2% moisture"
          cols={[
            { key: "l", header: "Lot", cell: (r) => <div>{r.l.id}<div className="text-[11px] font-normal text-muted">{r.v} · {r.l.godownId}</div></div> },
            { key: "k", header: "Left", align: "right", cell: (r) => tons(r.l.kgLeft, 1) },
            { key: "m", header: "Moisture", align: "right", cell: (r) => <span className={r.level === "danger" ? "text-danger" : "text-warn"}>{pct(r.m)}</span> },
            { key: "a", header: "Do this", cell: (r) => <span className="text-[13px]">{r.text}</span> },
          ]}
        />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Production bottleneck" subtitle="Share of available hours each stage was busy, last 14 days">
          <div className="space-y-3">
            {bn.stages.map((s, i) => (
              <div key={s.stage}>
                <div className="mb-1 flex justify-between text-sm">
                  <span>{s.stage} {i === 0 && <Badge tone="warn">Bottleneck</Badge>}</span>
                  <span className="num">{pct(s.util * 100, 0)} · {num(s.busyHrs)} h</span>
                </div>
                <Progress value={s.util * 100} tone={s.util > 0.85 ? "danger" : s.util > 0.65 ? "warn" : "ok"} />
              </div>
            ))}
          </div>
          <div className="mt-3 text-sm">Paddy waits on average <b className="num">{num(bn.avgWaitBeforeDry, 1)} h</b> between steaming and the dryer.</div>
        </Card>
        <Card title="Machine downtime prediction" subtitle="Chance of a breakdown in the next 7 days">
          <Table
            rows={dt}
            rowKey={(r) => r.m.id}
            pageSize={8}
            cols={[
              { key: "m", header: "Machine", cell: (r) => <div>{r.m.name}<div className="text-[11px] font-normal text-muted">{r.breakdowns} breakdowns in 60 d · {r.sinceSvc} d since service{r.overdue ? " · service overdue" : ""}</div></div> },
              { key: "p", header: "Risk", align: "right", cell: (r) => <div className="w-24"><div className="num mb-0.5 text-right">{pct(r.p * 100, 0)}</div><Progress value={r.p * 100} tone={r.p > 0.3 ? "danger" : r.p > 0.15 ? "warn" : "ok"} /></div> },
              { key: "h", header: "Expected loss", align: "right", cell: (r) => `${num(r.expectedLossH, 1)} h` },
            ]}
          />
        </Card>
      </div>

      <Card title="Production efficiency" subtitle={`Availability × performance × quality, milling days in the last 14 · average ${pct(avg("oee") * 100, 0)}`}>
        <div className="mb-3 grid grid-cols-3 gap-3 text-sm">
          <div>Availability <b className="num">{pct(avg("availability") * 100, 0)}</b></div>
          <div>Performance <b className="num">{pct(avg("performance") * 100, 0)}</b></div>
          <div>Quality (yield vs standard) <b className="num">{pct(avg("quality") * 100, 0)}</b></div>
        </div>
        <div className="h-56">
          <ResponsiveContainer>
            <ComposedChart data={eff.map((e) => ({ d: fmtDay(e.d), oee: Math.round(e.oee * 100), availability: Math.round(e.availability * 100), performance: Math.round(e.performance * 100) }))} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="d" {...axisProps} />
              <YAxis {...axisProps} width={40} domain={[0, 100]} />
              <Tooltip content={<ChartTooltip format={(v) => `${v}%`} />} cursor={{ fill: "var(--card-3)", opacity: 0.5 }} />
              <Bar dataKey="oee" name="Efficiency" fill={SERIES[0]} {...barProps} />
              <Line dataKey="availability" name="Availability" stroke={SERIES[2]} {...lineProps} />
              <Line dataKey="performance" name="Performance" stroke={SERIES[3]} {...lineProps} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <ChartLegend items={[{ label: "Efficiency", color: SERIES[0] }, { label: "Availability", color: SERIES[2], kind: "line" }, { label: "Performance", color: SERIES[3], kind: "line" }]} />
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Quality & vision                                                    */
/* ------------------------------------------------------------------ */
const CLASS_LABEL: Record<GrainClass, string> = { whole: "Whole grain", broken: "Broken", chalky: "Chalky", discoloured: "Discoloured", foreign: "Foreign matter", clump: "Touching grains" };

function Quality() {
  const db = useDb();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [vid, setVid] = useState("brri28");
  const [broken, setBroken] = useState("8");
  const [chalky, setChalky] = useState("4");
  const [discol, setDiscol] = useState("3");
  const [foreign, setForeign] = useState("2");
  const [scale, setScale] = useState("9");
  const [moisture, setMoisture] = useState("13.5");
  const [res, setRes] = useState<Inspection | null>(null);
  const [src, setSrc] = useState<"sample" | "photo" | null>(null);
  const anomalies = useMemo(() => qualityAnomalies(db), [db]);
  const run = () => {
    const c = canvas.current;
    if (!c) return;
    const r = analyse(c.getContext("2d")!.getImageData(0, 0, c.width, c.height), Number(scale) || 9);
    overlay(c, r);
    setRes(r);
  };
  const generate = () => {
    const c = canvas.current;
    if (!c) return;
    drawSample(c, { varietyId: vid, n: 110, brokenPct: Number(broken) || 0, chalkyPct: Number(chalky) || 0, discolPct: Number(discol) || 0, foreign: Number(foreign) || 0, seed: Math.floor(Math.random() * 1e9) }, Number(scale) || 9);
    setSrc("sample");
    setRes(null);
  };
  const upload = (f: File) => {
    const img = new Image();
    img.onload = () => {
      const c = canvas.current;
      if (!c) return;
      const k = Math.min(1, 900 / Math.max(img.width, img.height));
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      setSrc("photo");
      setRes(null);
    };
    img.src = URL.createObjectURL(f);
  };
  const grade = res ? gradeRice({ moisture: Number(moisture) || 13.5, broken: res.pct.broken, chalky: res.pct.chalky, grainLengthMm: res.lengthMm }, db.setup.grades) : null;
  const gradeName = grade ? db.setup.grades.find((g) => g.code === grade)?.name ?? "Reject / rework" : "";
  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <Card title="Grain inspection from a photo" subtitle="Spread ~100 grains on a dark tray, not touching, and photograph from straight above">
          <div className="mb-3 flex flex-wrap items-end gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:border-brand">
              <ImageUp size={15} /> Upload photo
              <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
            </label>
            <Button variant="secondary" onClick={generate}>
              <Camera size={15} /> Simulated sample
            </Button>
            <Field label="Pixels per mm" className="w-28">
              <Input value={scale} onChange={(e) => setScale(e.target.value)} inputMode="decimal" />
            </Field>
            <Button onClick={run} disabled={!src}>
              <Sparkles size={15} /> Analyse
            </Button>
          </div>
          <div className="overflow-hidden rounded-xl border border-line bg-[#14181f]">
            <canvas ref={canvas} width={720} height={480} className="block h-auto w-full" />
          </div>
          {!src && <div className="mt-2 text-xs text-muted">Upload a photo, or create a simulated sample with the settings on the right to see the analysis work.</div>}
          <div className="mt-2 flex flex-wrap gap-3 text-[11.5px]">
            {(Object.keys(CLASS_LABEL) as GrainClass[]).map((k) => (
              <span key={k} className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: CLASS_COLOR[k] }} />{CLASS_LABEL[k]}</span>
            ))}
          </div>
        </Card>
        <div className="space-y-4">
          <Card title="Simulated sample settings">
            <div className="grid grid-cols-2 gap-2">
              <Field label="Variety" className="col-span-2">
                <Select value={vid} onChange={(e) => setVid(e.target.value)} options={VARIETY_REF.map((v) => ({ value: v.id, label: `${v.name} (${v.lengthMm} mm, L/B ${v.lb})` }))} />
              </Field>
              <Field label="Broken %"><Input value={broken} onChange={(e) => setBroken(e.target.value)} inputMode="decimal" /></Field>
              <Field label="Chalky %"><Input value={chalky} onChange={(e) => setChalky(e.target.value)} inputMode="decimal" /></Field>
              <Field label="Discoloured %"><Input value={discol} onChange={(e) => setDiscol(e.target.value)} inputMode="decimal" /></Field>
              <Field label="Foreign pieces"><Input value={foreign} onChange={(e) => setForeign(e.target.value)} inputMode="numeric" /></Field>
            </div>
          </Card>
          <Card title="Result">
            {res ? (
              <div className="space-y-3 text-sm">
                <div className="flex items-center justify-between">
                  <span>Grade</span>
                  <Badge tone={grade === "R" ? "danger" : "ok"}>{gradeName}</Badge>
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
                  <span className="text-muted">Grains counted</span><span className="num text-right">{res.count}</span>
                  <span className="text-muted">Broken</span><span className="num text-right">{pct(res.pct.broken)}</span>
                  <span className="text-muted">Chalky</span><span className="num text-right">{pct(res.pct.chalky)}</span>
                  <span className="text-muted">Discoloured</span><span className="num text-right">{pct(res.pct.discoloured)}</span>
                  <span className="text-muted">Foreign (by area)</span><span className="num text-right">{pct(res.pct.foreign)}</span>
                  <span className="text-muted">Length × width</span><span className="num text-right">{num(res.lengthMm, 2)} × {num(res.widthMm, 2)} mm</span>
                  <span className="text-muted">L/B ratio</span><span className="num text-right">{num(res.lb, 2)}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-6 w-6 rounded-md border border-line" style={{ background: `rgb(${res.colour.r | 0},${res.colour.g | 0},${res.colour.b | 0})` }} />
                  <span>{res.colour.name}</span>
                  <span className="ml-auto text-xs text-muted">whiteness {num(res.colour.whiteness, 0)} · yellowness {num(res.colour.yellowness, 0)}</span>
                </div>
                <div>
                  <div className="mb-1 text-xs font-medium text-muted">Variety</div>
                  {res.variety.map((v) => (
                    <div key={v.ref.id} className="mb-1">
                      <div className="flex justify-between text-[13px]"><span>{v.ref.name}</span><span className="num">{pct(v.confidence * 100, 0)}</span></div>
                      <Progress value={v.confidence * 100} />
                    </div>
                  ))}
                </div>
                <Field label="Moisture from meter (%) for grading">
                  <Input value={moisture} onChange={(e) => setMoisture(e.target.value)} inputMode="decimal" />
                </Field>
                <div className="text-[11px] text-muted">Analysed in {num(res.ms, 0)} ms on this device · threshold {res.threshold}</div>
              </div>
            ) : (
              <div className="py-6 text-center text-sm text-muted">Run an analysis to see results.</div>
            )}
          </Card>
        </div>
      </div>

      <Card title="Batch quality anomaly detection" subtitle="Lab results far outside the recent run (more than 2.2 standard deviations)">
        <div className="mb-3 flex flex-wrap gap-4 text-xs text-muted">
          {anomalies.stats.map((s) => <span key={s.k}>{s.label}: normal {num(s.m, 1)} ± {num(s.s, 1)}</span>)}
        </div>
        <Table
          rows={anomalies.items}
          rowKey={(r) => r.q.id + r.hits[0].label}
          empty="No unusual lab results"
          cols={[
            { key: "d", header: "Date", cell: (r) => fmtDate(r.q.date) },
            { key: "r", header: "Sample", cell: (r) => <div>{r.q.refId}<div className="text-[11px] font-normal text-muted">{r.q.refKind === "batch" ? "Finished rice" : "Paddy receipt"}</div></div> },
            { key: "h", header: "Unusual", cell: (r) => <div className="flex flex-wrap gap-1">{r.hits.map((h) => <Badge key={h.label} tone={Math.abs(h.z) > 3 ? "danger" : "warn"}>{h.label} {num(h.value, 1)} (z {h.z > 0 ? "+" : ""}{num(h.z, 1)})</Badge>)}</div> },
            { key: "res", header: "Lab result", cell: (r) => r.q.result },
          ]}
        />
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Business                                                            */
/* ------------------------------------------------------------------ */
function Business({ onApplied }: { onApplied: (m: string) => void }) {
  const db = useDb();
  const applyStockLevels = useDb((s) => s.applyStockLevels);
  const sf = useMemo(() => salesForecast(db), [db]);
  const pricing = useMemo(() => dynamicPricing(db), [db]);
  const cust = useMemo(() => customerBehaviour(db), [db]);
  const dealers = useMemo(() => dealerPrediction(db), [db]);
  const prof = useMemo(() => profitForecast(db), [db]);
  const cash = useMemo(() => cashForecast(db), [db]);
  const inv = useMemo(() => inventoryOptimisation(db), [db]);
  const [seg, setSeg] = useState("all");
  const segs = ["Champion", "Loyal", "New / occasional", "Needs attention", "Slipping away", "Dormant"];
  const chart = [...sf.history.map((h) => ({ d: fmtDay(h.date), actual: Math.round(h.kg / 1000) })), ...sf.forecast.map((f) => ({ d: fmtDay(f.date), forecast: Math.round(f.kg / 1000), band: [Math.round(f.lo / 1000), Math.round(f.hi / 1000)] as [number, number] }))];
  const label = (item: string) => itemLabel(item, db.varieties);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Profit forecast, next 30 days" value={tkShort(prof.profit)} sub={`Contribution ${tkShort(prof.contribution)} − fixed ${tkShort(prof.fixed)}`} />
        <Stat label="Lowest cash in 30 days" value={tkShort(cash.low)} sub={`Today ${tkShort(cash.start)} · CC room ${tkShort(cash.ccRoom)}`} />
        <Stat label="Products to reorder" value={inv.filter((x) => x.status === "Reorder").length} sub={`${inv.filter((x) => x.status === "Excess").length} with excess stock`} />
        <Stat label="Customers slipping away" value={cust.filter((c) => c.segment === "Slipping away").length} sub="Overdue for their usual order" />
      </div>
      <Card title="Sales forecast" subtitle="Rice sold per day (t): last 6 weeks and the next 30 days">
        <div className="h-64">
          <ResponsiveContainer>
            <ComposedChart data={chart} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="d" {...axisProps} interval={5} />
              <YAxis {...axisProps} width={40} />
              <Tooltip content={<ChartTooltip format={(v) => `${v} t`} />} />
              <Area dataKey="band" name="80% range" fill={SERIES[1]} fillOpacity={0.15} stroke="none" />
              <Bar dataKey="actual" name="Actual" fill={SERIES[0]} {...barProps} />
              <Line dataKey="forecast" name="Forecast" stroke={SERIES[1]} {...lineProps} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <ChartLegend items={[{ label: "Actual", color: SERIES[0] }, { label: "Forecast", color: SERIES[1], kind: "line" }]} />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Demand forecast & dynamic pricing" subtitle="Per product: 30-day demand, stock cover and a suggested price">
          <Table
            rows={pricing}
            rowKey={(r) => r.item}
            pageSize={8}
            cols={[
              { key: "i", header: "Product", cell: (r) => <div>{label(r.item)}<div className="text-[11px] font-normal text-muted">{r.why}</div></div> },
              { key: "d", header: "Demand 30 d", align: "right", cell: (r) => tons(r.demand, 0) },
              { key: "c", header: "Cover", align: "right", cell: (r) => <span className={r.cover < 10 ? "text-danger" : r.cover > 60 ? "text-warn" : ""}>{num(r.cover)} d</span> },
              { key: "p", header: "Price/kg", align: "right", cell: (r) => <div>৳{num(r.list, 2)} → <b>৳{num(r.suggested, 2)}</b><div className={cn("text-[11px]", r.delta > 0 ? "text-ok" : r.delta < 0 ? "text-danger" : "text-muted")}>{r.delta >= 0 ? "+" : ""}{pct(r.delta)}</div></div> },
            ]}
          />
        </Card>
        <Card title="Dealer performance prediction" subtitle="Projected month-end target achievement at the current run-rate">
          <Table
            rows={dealers}
            rowKey={(r) => r.c.id}
            pageSize={8}
            cols={[
              { key: "c", header: "Dealer", cell: (r) => r.c.name },
              { key: "s", header: "Sold so far", align: "right", cell: (r) => tons(r.sold, 1) },
              { key: "p", header: "Projected", align: "right", cell: (r) => (r.target ? `${tons(r.projectedKg, 0)} / ${tons(r.target, 0)}` : tons(r.projectedKg, 0)) },
              { key: "a", header: "Achievement", align: "right", cell: (r) => <span className={r.ach >= 100 ? "text-ok" : r.ach < 80 ? "text-danger" : ""}>{r.target ? pct(r.ach, 0) : "-"}</span> },
              { key: "n", header: "To next slab", align: "right", cell: (r) => (r.nextSlab ? `${tons(r.gapKg, 1)} for ${r.nextSlab.pct}%` : r.slab ? "Top slab" : "-") },
            ]}
          />
        </Card>
      </div>

      <Card title="Customer purchasing behaviour" subtitle="Segments from order frequency, value and how late the next order is (last 90 days)" actions={<Pills value={seg} onChange={setSeg} options={[{ id: "all", label: "All" }, ...segs.map((s) => ({ id: s, label: s, count: cust.filter((c) => c.segment === s).length }))].filter((o) => o.id === "all" || (o as { count?: number }).count)} />}>
        <Table
          rows={cust.filter((c) => seg === "all" || c.segment === seg)}
          rowKey={(r) => r.c.id}
          cols={[
            { key: "c", header: "Customer", cell: (r) => r.c.name },
            { key: "s", header: "Segment", cell: (r) => <Badge tone={r.segment === "Champion" ? "ok" : r.segment === "Slipping away" || r.segment === "Dormant" ? "danger" : r.segment === "Needs attention" ? "warn" : "brand"}>{r.segment}</Badge> },
            { key: "n", header: "Orders", align: "right", cell: (r) => r.n },
            { key: "v", header: "Value", align: "right", cell: (r) => tkShort(r.value) },
            { key: "i", header: "Orders every", align: "right", cell: (r) => (r.n > 1 ? `${num(r.interval)} d` : "-") },
            { key: "l", header: "Last order", align: "right", cell: (r) => (r.n ? `${r.recency} d ago` : "-") },
            { key: "x", header: "Next order expected", align: "right", cell: (r) => (r.next ? <span className={r.next < DEMO_TODAY ? "text-danger" : ""}>{fmtDate(r.next)}</span> : "-") },
          ]}
        />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Cash flow forecast" subtitle="Closing cash and bank each day for 30 days">
          <div className="h-56">
            <ResponsiveContainer>
              <ComposedChart data={cash.rows.map((r) => ({ d: fmtDay(r.date), close: Math.round(r.close / 1e5) / 10 }))} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="d" {...axisProps} interval={4} />
                <YAxis {...axisProps} width={44} />
                <Tooltip content={<ChartTooltip format={(v) => `৳${v}M`} />} />
                <Area dataKey="close" name="Closing cash" stroke={SERIES[0]} fill={SERIES[0]} fillOpacity={0.12} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card
          title="Inventory optimisation"
          subtitle="Safety stock and reorder point for 95% availability"
          actions={
            <Button
              size="sm"
              onClick={() => {
                applyStockLevels(inv.map((x) => ({ item: x.item, minKg: x.rop, maxKg: x.max })));
                onApplied(`Reorder levels updated for ${inv.length} products`);
              }}
            >
              Apply as min/max
            </Button>
          }
        >
          <Table
            rows={inv}
            rowKey={(r) => r.item}
            pageSize={8}
            cols={[
              { key: "i", header: "Product", cell: (r) => label(r.item) },
              { key: "m", header: "Sells / day", align: "right", cell: (r) => tons(r.mu, 1) },
              { key: "s", header: "Safety", align: "right", cell: (r) => tons(r.safety, 1) },
              { key: "r", header: "Reorder at", align: "right", cell: (r) => <div>{tons(r.rop, 1)}{r.current && <div className="text-[11px] text-muted">now {tons(r.current.minKg, 1)}</div>}</div> },
              { key: "h", header: "In stock", align: "right", cell: (r) => tons(r.have, 1) },
              { key: "st", header: "", cell: (r) => <Badge tone={r.status === "Reorder" ? "danger" : r.status === "Excess" ? "warn" : "ok"}>{r.status}</Badge> },
            ]}
          />
        </Card>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Risk & fraud                                                        */
/* ------------------------------------------------------------------ */
function Risk({ flags }: { flags: RiskFlag[] }) {
  const [view, setView] = useState<"alerts" | "losses" | "balance">("alerts");
  const [kind, setKind] = useState<"all" | RiskFlag["kind"]>("all");
  const kinds = Object.keys(RISK_LABEL) as RiskFlag["kind"][];
  const rows = flags.filter((f) => kind === "all" || f.kind === kind);
  const atRisk = flags.reduce((a, f) => a + (f.amount ?? 0), 0);
  const monthStart = DEMO_TODAY.slice(0, 8) + "01";
  const month = flags.filter((f) => f.date >= monthStart);
  const sum = (fs: RiskFlag[]) => fs.reduce((a, f) => a + (f.amount ?? 0), 0);
  const byKind = (k: RiskFlag["kind"]) => flags.filter((f) => f.kind === k);
  const shiftData = ["A", "B"].map((sh) => ({ shift: `Shift ${sh}`, loss: Math.round(sum(flags.filter((f) => f.shift === sh)) / 1000) }));
  const kindData = kinds.map((k) => ({ kind: RISK_LABEL[k], loss: Math.round(sum(byKind(k)) / 1000), n: byKind(k).length })).filter((x) => x.n).sort((a, b) => b.loss - a.loss);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Flagged this month" value={tkShort(sum(month))} sub={`${month.length} cases`} />
        <Stat label="Production yield" value={tkShort(sum(byKind("yield")))} sub={`${byKind("yield").length} batches below expected`} />
        <Stat label="Weighbridge" value={tkShort(sum(byKind("weight")))} sub={`${byKind("weight").length} tare and manual-weight cases`} />
        <Stat label="Godown counts & adjustments" value={tkShort(sum(byKind("adjustment")))} sub={`${byKind("adjustment").length} cases`} />
      </div>
      <Pills<"alerts" | "losses" | "balance">
        value={view}
        onChange={setView}
        options={[
          { id: "alerts", label: "Alerts", count: flags.length },
          { id: "losses", label: "Losses by type & shift" },
          { id: "balance", label: "30-day mass balance" },
        ]}
      />
      {view === "balance" && <MassBalance />}
      {view === "losses" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Estimated loss by type (৳ thousand)">
            <div className="h-64">
              <ResponsiveContainer>
                <ComposedChart data={kindData} layout="vertical" margin={{ top: 4, right: 12, left: 8, bottom: 0 }}>
                  <CartesianGrid {...gridProps} horizontal={false} vertical />
                  <XAxis type="number" {...axisProps} />
                  <YAxis type="category" dataKey="kind" {...axisProps} width={150} />
                  <Tooltip content={<ChartTooltip format={(v) => `৳${num(v)}k`} />} cursor={{ fill: "var(--card-3)", opacity: 0.5 }} />
                  <Bar dataKey="loss" name="Estimated loss" fill={SERIES[0]} {...barProps} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <Card title="Estimated loss by shift (৳ thousand)">
            <div className="h-64">
              <ResponsiveContainer>
                <ComposedChart data={shiftData} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="shift" {...axisProps} />
                  <YAxis {...axisProps} width={44} />
                  <Tooltip content={<ChartTooltip format={(v) => `৳${num(v)}k`} />} cursor={{ fill: "var(--card-3)", opacity: 0.5 }} />
                  <Bar dataKey="loss" name="Estimated loss" fill={SERIES[1]} {...barProps} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>
      )}
      {view === "alerts" && (
        <>
      <Callout tone="warn" icon={<ShieldAlert size={16} />} title={`${flags.filter((f) => f.severity === "high").length} high-priority alerts · ${tkShort(atRisk)} involved`}>
        Alerts are leads, not findings. Check each one against the gate camera, the GRN and the people involved before acting.
      </Callout>
      <Card actions={<Pills<"all" | RiskFlag["kind"]> value={kind} onChange={setKind} options={[{ id: "all" as const, label: "All", count: flags.length }, ...kinds.map((k) => ({ id: k, label: RISK_LABEL[k], count: flags.filter((f) => f.kind === k).length }))].filter((o) => o.count)} />} title="Alerts">
        <Table
          rows={rows}
          rowKey={(r) => r.kind + r.ref + r.date + r.title}
          pageSize={15}
          cols={[
            { key: "s", header: "", cell: (r) => <Badge tone={r.severity === "high" ? "danger" : "warn"}>{r.severity === "high" ? "High" : "Medium"}</Badge> },
            { key: "d", header: "Date", cell: (r) => fmtDate(r.date) },
            { key: "k", header: "Type", cell: (r) => <span className="text-xs text-muted">{RISK_LABEL[r.kind]}</span> },
            { key: "t", header: "Alert", cell: (r) => <div>{r.title}<div className="text-[11.5px] font-normal text-muted">{r.detail}</div></div> },
            { key: "r", header: "Ref", cell: (r) => <span className="text-xs">{r.ref}</span> },
            { key: "a", header: "Amount", align: "right", cell: (r) => (r.amount ? tk(r.amount) : "-") },
          ]}
        />
      </Card>
      <Card title="What is checked">
        <div className="grid gap-x-6 gap-y-2 text-[13px] text-ink-2 md:grid-cols-2">
          <p><b>Abnormal weight:</b> tare more than 3 standard deviations below the vehicle&apos;s own history or over 200 kg below its registered weight; manual weighbridge entries.</p>
          <p><b>Duplicate purchase:</b> same supplier, same truck, same day, net weight within 2%.</p>
          <p><b>Stock count &amp; adjustment:</b> physical counts short of the system; adjustments 2.5× the usual size; godowns with repeated count shortages.</p>
          <p><b>Supplier transaction:</b> payments to blocked or unverified suppliers; dadon out with no paddy in; employees sharing a supplier&apos;s phone.</p>
          <p><b>Production yield:</b> batches 2.5 errors below the yield model or flagged short of standard; supervisors who run below expected on average.</p>
          <p><b>Cash transaction:</b> same-day cash split under the ৳50,000 approval line; single cash payments over ৳9 lakh.</p>
          <p><b>Procurement price:</b> trucks bought over 5% above market; brokers whose trucks average more than 1.5% above.</p>
          <p><b>Unauthorised action:</b> money records changed by roles that should not touch them; posted vouchers edited instead of reversed; re-taken tare weights.</p>
        </div>
      </Card>
        </>
      )}
    </div>
  );
}
