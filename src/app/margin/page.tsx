"use client";

import { CheckCircle2, CircleAlert, XCircle } from "lucide-react";
import { useMemo, useState } from "react";
import { Badge, Card, Field, Input, KV, PageHeader, Select, Table } from "@/components/ui";
import { DEMO_TODAY } from "@/lib/config";
import { BYPRODUCT_RATES, millingMargin, priceFactor } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { useDb } from "@/lib/store";
import type { Process } from "@/lib/types";
import { cn, num, tk } from "@/lib/util";

export default function MarginPage() {
  const varieties = useDb((s) => s.varieties);
  const loan = useDb((s) => s.loan);
  const t = useT();
  const f = priceFactor(DEMO_TODAY);
  const [vid, setVid] = useState("miniket");
  const v = varieties.find((x) => x.id === vid)!;
  const [process, setProcess] = useState<Process>("parboiled");
  const [paddyRate, setPaddyRate] = useState(Math.round(v.paddyRate * f));
  const [yieldPct, setYield] = useState(v.yieldRice * 100);
  const [riceRate, setRiceRate] = useState(Number((v.riceRate * f).toFixed(1)));
  const [bran, setBran] = useState<number>(BYPRODUCT_RATES.bran);
  const [broken, setBroken] = useState<number>(BYPRODUCT_RATES.broken);
  const [husk, setHusk] = useState<number>(BYPRODUCT_RATES.husk);
  const [holdDays, setHold] = useState(20);
  const [qty, setQty] = useState(300);

  const pickVariety = (id: string) => {
    const nv = varieties.find((x) => x.id === id)!;
    setVid(id);
    setPaddyRate(Math.round(nv.paddyRate * f));
    setYield(Number((nv.yieldRice * 100).toFixed(1)));
    setRiceRate(Number((nv.riceRate * f).toFixed(1)));
  };

  const m = millingMargin({ paddyRate, yieldRice: yieldPct / 100, riceRate: process === "atap" ? riceRate * 0.97 : riceRate, brokenRate: broken, branRate: bran, huskRate: husk, process, ccRate: loan.rate, holdDays });
  const signal = m.marginPct >= 3 ? "buy" : m.marginPct >= 0.5 ? "hold" : "no";

  const sens = useMemo(() => {
    const pSteps = [-100, -50, 0, 50, 100];
    const rSteps = [-2, -1, 0, 1, 2];
    return rSteps.map((dr) => ({
      dr,
      cells: pSteps.map((dp) => ({ dp, m: millingMargin({ paddyRate: paddyRate + dp, yieldRice: yieldPct / 100, riceRate: riceRate + dr, brokenRate: broken, branRate: bran, huskRate: husk, process, ccRate: loan.rate, holdDays }).margin })),
    }));
  }, [paddyRate, yieldPct, riceRate, broken, bran, husk, process, loan.rate, holdDays]);

  const market = useMemo(
    () =>
      varieties
        .map((x) => {
          const mm = millingMargin({ paddyRate: x.paddyRate * f, yieldRice: x.yieldRice, riceRate: x.riceRate * f, process: "parboiled", ccRate: loan.rate, holdDays: 20 });
          return { ...mm, v: x, paddy: x.paddyRate * f, riceRate: x.riceRate * f };
        })
        .sort((a, b) => b.marginPct - a.marginPct),
    [varieties, f, loan.rate],
  );

  return (
    <div>
      <PageHeader title={t("Margin Calculator")} subtitle="Should I buy paddy at this price? Enter today's paddy and rice rates and get the expected profit per maund before you commit." />
      <div className="grid gap-4 xl:grid-cols-5">
        <Card title="Inputs" className="xl:col-span-2">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Variety" className="col-span-2">
              <Select value={vid} onChange={(e) => pickVariety(e.target.value)} options={varieties.map((x) => ({ value: x.id, label: `${x.name} · ${x.nameBn}` }))} />
            </Field>
            <Field label="Process">
              <Select value={process} onChange={(e) => setProcess(e.target.value as Process)} options={[{ value: "parboiled", label: "Parboiled (siddho)" }, { value: "atap", label: "Raw (atap)" }]} />
            </Field>
            <Field label="Quantity (maund)">
              <Input type="number" value={qty} onChange={(e) => setQty(Number(e.target.value))} />
            </Field>
            <Field label="Paddy price ৳/maund">
              <Input type="number" value={paddyRate} onChange={(e) => setPaddyRate(Number(e.target.value))} />
            </Field>
            <Field label="Rice price ৳/kg (wholesale)">
              <Input type="number" step="0.5" value={riceRate} onChange={(e) => setRiceRate(Number(e.target.value))} />
            </Field>
            <Field label="Expected head-rice yield %" hint="From your last 30 days for this variety">
              <Input type="number" step="0.1" value={yieldPct} onChange={(e) => setYield(Number(e.target.value))} />
            </Field>
            <Field label="Days held before milling" hint={`CC interest ${loan.rate}%`}>
              <Input type="number" value={holdDays} onChange={(e) => setHold(Number(e.target.value))} />
            </Field>
            <Field label="Bran ৳/kg">
              <Input type="number" value={bran} onChange={(e) => setBran(Number(e.target.value))} />
            </Field>
            <Field label="Broken ৳/kg">
              <Input type="number" value={broken} onChange={(e) => setBroken(Number(e.target.value))} />
            </Field>
            <Field label="Husk ৳/kg">
              <Input type="number" value={husk} onChange={(e) => setHusk(Number(e.target.value))} />
            </Field>
          </div>
        </Card>

        <div className="space-y-4 xl:col-span-3">
          <div
            className={cn(
              "flex items-center gap-4 rounded-xl border p-5",
              signal === "buy" ? "border-ok/30 bg-ok-soft" : signal === "hold" ? "border-warn/30 bg-warn-soft" : "border-danger/30 bg-danger-soft",
            )}
          >
            {signal === "buy" ? <CheckCircle2 size={40} className="text-ok" /> : signal === "hold" ? <CircleAlert size={40} className="text-warn" /> : <XCircle size={40} className="text-danger" />}
            <div className="flex-1">
              <div className={cn("text-2xl font-bold", signal === "buy" ? "text-ok" : signal === "hold" ? "text-warn" : "text-danger")}>
                {signal === "buy" ? "BUY: healthy margin" : signal === "hold" ? "HOLD: thin margin, negotiate" : "DON'T BUY at this price"}
              </div>
              <div className="text-sm text-ink">
                Profit <b>{tk(m.margin)}</b> per maund ({m.marginPct.toFixed(1)}%) · on {num(qty)} maund: <b>{tk(m.margin * qty)}</b>
              </div>
            </div>
            <div className="hidden text-right sm:block">
              <div className="text-xs text-muted">Break-even paddy price</div>
              <div className="num text-xl font-bold text-ink">৳{num(m.breakEvenPaddyRate)}</div>
              <div className="text-xs text-muted">per maund</div>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <Card title="Revenue per maund of paddy">
              <KV
                items={[
                  [`Rice ${m.rice.toFixed(1)} kg`, tk(m.revRice)],
                  [`Broken ${m.broken.toFixed(1)} kg`, tk(m.revBroken)],
                  [`Bran ${m.bran.toFixed(1)} kg`, tk(m.revBran)],
                  [`Husk sold ${m.huskSold.toFixed(1)} kg`, tk(m.revHusk)],
                  [<b key="r">Total revenue</b>, <b key="rv">{tk(m.revenue)}</b>],
                ]}
              />
            </Card>
            <Card title="Cost per maund of paddy">
              <KV
                items={[
                  ["Paddy", tk(paddyRate)],
                  ["Electricity", tk(m.power)],
                  ["Diesel (generator)", tk(m.diesel)],
                  ["Labour (piece rate)", tk(m.labour)],
                  ["Bags", tk(m.bags)],
                  [`CC interest (${holdDays} days)`, tk(m.interest)],
                  [<b key="c">Total cost</b>, <b key="cv">{tk(m.cost)}</b>],
                  ["Net cost per kg of rice", `৳${m.costPerKgRice.toFixed(2)}`],
                ]}
              />
            </Card>
          </div>

          <Card title="What if prices move? Profit per maund">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[460px] text-sm">
                <thead>
                  <tr className="text-xs text-muted">
                    <th className="px-2 py-1 text-left">Rows: rice ৳/kg · Columns: paddy ৳/md</th>
                    {sens[0].cells.map((c) => (
                      <th key={c.dp} className="num px-2 py-1 text-right">{num(paddyRate + c.dp)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sens.map((row) => (
                    <tr key={row.dr}>
                      <td className="num px-2 py-1 text-muted">{(riceRate + row.dr).toFixed(1)}</td>
                      {row.cells.map((c) => (
                        <td key={c.dp} className={cn("num px-2 py-1.5 text-right font-medium", c.m >= 40 ? "bg-ok-soft text-ok" : c.m >= 0 ? "bg-warn-soft text-warn" : "bg-danger-soft text-danger", row.dr === 0 && c.dp === 0 && "ring-2 ring-inset ring-brand")}>
                          {num(c.m)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </div>

      <Card title="Today's market: which variety pays best (parboiled, standard yield)" className="mt-4" pad={false}>
        <Table
          rows={market}
          rowKey={(r) => r.v.id}
          onRowClick={(r) => pickVariety(r.v.id)}
          cols={[
            { key: "n", header: "Variety", cell: (r) => <span className="font-medium">{r.v.name}</span> },
            { key: "p", header: "Paddy ৳/md", align: "right", cell: (r) => num(r.paddy) },
            { key: "r", header: "Rice ৳/kg", align: "right", cell: (r) => r.riceRate.toFixed(1) },
            { key: "y", header: "Yield", align: "right", cell: (r) => `${(r.v.yieldRice * 100).toFixed(1)}%` },
            { key: "c", header: "Cost/kg rice", align: "right", cell: (r) => `৳${r.costPerKgRice.toFixed(2)}` },
            { key: "m", header: "Profit/md", align: "right", cell: (r) => <b className={r.margin >= 0 ? "text-ok" : "text-danger"}>{tk(r.margin)}</b> },
            { key: "mp", header: "Margin", align: "right", cell: (r) => <Badge tone={r.marginPct >= 3 ? "ok" : r.marginPct >= 0.5 ? "warn" : "danger"}>{r.marginPct.toFixed(1)}%</Badge> },
          ]}
        />
      </Card>
    </div>
  );
}
