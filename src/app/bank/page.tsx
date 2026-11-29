"use client";

import { Building2, Gauge, Percent, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { SignatureLines } from "@/components/finance-common";
import { DocHeader, PrintSheet } from "@/components/shell";
import { Badge, Button, Card, KV, Modal, PageHeader, Progress, Stat, Table } from "@/components/ui";
import { drawingPower, stockSummary } from "@/lib/calc";
import { BRAND, DEMO_TODAY, KG_PER_MAUND } from "@/lib/config";
import { BYPRODUCT_RATES, itemLabel, itemRate, priceFactor } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { type DbState, interestAccrued } from "@/lib/seed";
import { useDb } from "@/lib/store";
import { addDays, fmtDate, maund, monthLabel, num, pct, tk, tkShort } from "@/lib/util";

interface StmtLine {
  item: string;
  label: string;
  kind: "paddy" | "rice" | "byproduct";
  kg: number;
  rate: number;
  value: number;
}

function statementLines(db: DbState): StmtLine[] {
  const by = stockSummary(db).by;
  const f = priceFactor(DEMO_TODAY);
  // paddy valued at weighted lot cost (as in the books), rice at current selling rate
  const lotCost = new Map<string, { kg: number; val: number }>();
  for (const l of db.lots) {
    if (l.kgLeft <= 0) continue;
    const cur = lotCost.get(l.varietyId) ?? { kg: 0, val: 0 };
    cur.kg += l.kgLeft;
    cur.val += l.kgLeft * l.costPerKg;
    lotCost.set(l.varietyId, cur);
  }
  const out: StmtLine[] = [];
  for (const [item, kgv] of Object.entries(by)) {
    if (kgv <= 0) continue;
    let kind: StmtLine["kind"];
    let rate: number;
    if (item.startsWith("paddy:")) {
      kind = "paddy";
      const lc = lotCost.get(item.split(":")[1]);
      rate = lc && lc.kg > 0 ? lc.val / lc.kg : itemRate(item, db.varieties, f);
    } else if (item.startsWith("rice:")) {
      kind = "rice";
      rate = itemRate(item, db.varieties, f);
    } else if (item in BYPRODUCT_RATES) {
      kind = "byproduct";
      rate = BYPRODUCT_RATES[item as keyof typeof BYPRODUCT_RATES];
    } else continue;
    out.push({ item, label: itemLabel(item, db.varieties), kind, kg: kgv, rate, value: kgv * rate });
  }
  const order = { paddy: 0, rice: 1, byproduct: 2 };
  return out.sort((a, b) => order[a.kind] - order[b.kind] || b.value - a.value);
}

export default function BankPage() {
  const t = useT();
  const db = useDb();
  const [open, setOpen] = useState(false);
  const dp = useMemo(() => drawingPower(db), [db]);
  const loan = db.loan;
  const sanctioned = Math.min(dp.dp, loan.ccLimit);

  const interest = useMemo(() => {
    const loan = db.loan;
    const thisMonth = DEMO_TODAY.slice(0, 7);
    const months: string[] = [];
    let d = thisMonth + "-01";
    for (let i = 0; i < 6; i++) {
      months.unshift(d.slice(0, 7));
      d = addDays(d, -1).slice(0, 7) + "-01";
    }
    const log = loan.balanceLog ?? [];
    const firstLogged = log[0]?.date ?? DEMO_TODAY;
    const balOn = (d: string) => {
      let bal = log[0]?.balance ?? loan.outstanding;
      for (const e of log) {
        if (e.date > d) break;
        bal = e.balance;
      }
      return bal;
    };
    return months.map((m) => {
      const from = m + "-01";
      const monthEnd = addDays(addDays(from, 32).slice(0, 8) + "01", -1);
      const to = m === thisMonth ? DEMO_TODAY : monthEnd;
      let days = 0;
      let sum = 0;
      for (let d = from; d <= to; d = addDays(d, 1)) {
        days++;
        sum += balOn(d);
      }
      const avgBal = sum / Math.max(1, days);
      const accrued = interestAccrued(loan, from, to);
      // the bank debits each month's interest on the 5th of the following month
      const nextMonth = addDays(monthEnd, 1).slice(0, 7);
      const debited = db.expenses.filter((e) => e.head === "interest" && e.date.slice(0, 7) === nextMonth).reduce((a, e) => a + e.amount, 0);
      const status = m === thisMonth ? "Accruing" : debited ? "Debited" : to < firstLogged ? "Estimated" : "Due 5th";
      return { month: m, days, avgBal, accrued, debited, status };
    });
  }, [db]);

  const util = dp.utilisation;
  const tone = util > 95 ? "danger" : util > 80 ? "warn" : "brand";

  return (
    <div>
      <PageHeader
        title={t("Bank & CC Loan")}
        subtitle={`${loan.bank} · ${loan.account}`}
        actions={
          <Button onClick={() => setOpen(true)}>
            {t("Monthly stock statement")}
          </Button>
        }
      />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t("CC limit")} value={tkShort(loan.ccLimit)} sub={`Hypothecation of paddy & rice`} icon={<Building2 size={16} />} />
        <Stat label={t("Outstanding")} value={tkShort(loan.outstanding)} sub={tk(loan.outstanding)} icon={<Gauge size={16} />} tone="warn" />
        <Stat label={t("Drawing power available")} value={tkShort(dp.available)} sub={`DP ${tkShort(dp.dp)} less outstanding`} icon={<ShieldCheck size={16} />} tone={dp.available > 0 ? "ok" : "danger"} />
        <Stat label={t("Interest accrued MTD")} value={tkShort(loan.monthInterest)} sub={`@ ${loan.rate}% p.a. on daily balance`} icon={<Percent size={16} />} tone="gold" />
      </div>

      <div className="mb-5 grid gap-4 lg:grid-cols-3">
        <Card title={t("Loan account")}>
          <KV
            items={[
              ["Bank", <span key="b" className="text-right text-xs">{loan.bank}</span>],
              ["Account", <span key="a" className="font-mono text-xs">{loan.account}</span>],
              ["Facility", "Cash Credit (Hypo)"],
              ["Sanctioned limit", tk(loan.ccLimit)],
              ["Interest rate", `${loan.rate}% p.a.`],
              ["Bank margin", `${loan.marginPct}%`],
              ["Outstanding", tk(loan.outstanding)],
              ["Interest accrued MTD", tk(loan.monthInterest)],
              ["Limit headroom", tk(loan.ccLimit - loan.outstanding)],
            ]}
          />
        </Card>
        <Card title={t("Drawing power")} className="lg:col-span-2">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2.5 text-sm">
              <Row label="Paddy stock (at cost)" value={tk(dp.stock.paddyVal)} sub={`${maund(dp.stock.paddyKg)} · ${num(dp.stock.paddyKg / 1000)} t`} />
              <Row label="Finished rice (at market)" value={tk(dp.stock.riceVal)} sub={`${maund(dp.stock.riceKg)} · ${num(dp.stock.riceKg / 1000)} t`} />
              <Row label="Eligible stock" value={tk(dp.eligible)} strong />
              <Row label={`Less bank margin ${loan.marginPct}%`} value={`(${tk(dp.eligible - dp.dp)})`} />
              <Row label="Drawing power" value={tk(dp.dp)} strong />
              <Row label="Lower of DP and limit" value={tk(sanctioned)} />
              <Row label="Less outstanding" value={`(${tk(loan.outstanding)})`} />
              <Row label="Available to draw" value={<span className={dp.available >= 0 ? "text-ok" : "text-danger"}>{tk(dp.available)}</span>} strong />
            </div>
            <div className="flex flex-col justify-between gap-4">
              <div className="rounded-xl bg-card-2 p-4">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted">{t("Utilisation of drawing power")}</span>
                  <span className={`num font-semibold ${util > 95 ? "text-danger" : "text-ink"}`}>{pct(util)}</span>
                </div>
                <div className="mt-2">
                  <Progress value={util} tone={tone} />
                </div>
                <div className="mt-2 flex justify-between text-[11px] text-muted">
                  <span>{tkShort(loan.outstanding)} used</span>
                  <span>{tkShort(sanctioned)} DP</span>
                </div>
              </div>
              <div className="rounded-xl border border-line p-4 text-sm">
                <div className="mb-2 flex items-center gap-2 font-medium text-ink">
                  {t("Not hypothecated")}
                </div>
                <div className="flex justify-between text-muted">
                  <span>By-products ({num(dp.stock.byKg / 1000)} t)</span>
                  <span className="num">{tk(dp.stock.byVal)}</span>
                </div>
              </div>
              <Button variant="secondary" onClick={() => setOpen(true)}>
                Prepare statement for {monthLabel(DEMO_TODAY.slice(0, 7))}
              </Button>
            </div>
          </div>
        </Card>
      </div>

      <Card title={t("Interest accrual: last 6 months")} pad={false}>
        <Table
          rows={interest}
          rowKey={(r) => r.month}
          cols={[
            { key: "m", header: t("Month"), cell: (r) => <span className="font-medium">{monthLabel(r.month)}</span> },
            { key: "d", header: t("Days"), align: "right", cell: (r) => r.days },
            { key: "b", header: t("Avg balance"), align: "right", cell: (r) => tk(r.avgBal) },
            { key: "r", header: t("Rate"), align: "right", cell: () => `${loan.rate}%` },
            { key: "a", header: t("Interest accrued"), align: "right", cell: (r) => <span className="font-medium">{tk(r.accrued)}</span> },
            { key: "x", header: t("Debited by bank"), align: "right", cell: (r) => (r.debited ? tk(r.debited) : <span className="text-muted">-</span>) },
            { key: "s", header: t("Status"), cell: (r) => <Badge tone={r.status === "Accruing" ? "gold" : r.status === "Debited" ? "ok" : r.status === "Due 5th" ? "warn" : "neutral"}>{r.status}</Badge> },
          ]}
        />
        <div className="flex justify-between border-t border-line px-4 py-2.5 text-sm">
          <span className="font-semibold text-ink">{t("6-month interest cost")}</span>
          <span className="num font-semibold text-ink">{tk(interest.reduce((a, r) => a + r.accrued, 0))}</span>
        </div>
      </Card>

      <Modal open={open} onClose={() => setOpen(false)} title={t("Monthly stock statement for bank")} wide>
        <StockStatement db={db} />
      </Modal>
    </div>
  );
}

function Row({ label, value, sub, strong }: { label: string; value: React.ReactNode; sub?: string; strong?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 ${strong ? "border-t border-line pt-2 font-semibold text-ink" : "text-muted"}`}>
      <span>
        {label}
        {sub && <span className="block text-[11px] font-normal text-muted">{sub}</span>}
      </span>
      <span className="num text-ink">{value}</span>
    </div>
  );
}

function StockStatement({ db }: { db: DbState }) {
  const lines = useMemo(() => statementLines(db), [db]);
  const hyp = lines.filter((l) => l.kind !== "byproduct");
  const excl = lines.filter((l) => l.kind === "byproduct");
  const loan = db.loan;
  const total = hyp.reduce((a, l) => a + l.value, 0);
  const totalKg = hyp.reduce((a, l) => a + l.kg, 0);
  const margin = (total * loan.marginPct) / 100;
  const dpv = total - margin;
  const allowed = Math.min(dpv, loan.ccLimit);
  const no = `STK/${DEMO_TODAY.slice(0, 4)}/${DEMO_TODAY.slice(5, 7)}`;
  const section = (title: string, rows: StmtLine[]) => (
    <>
      <tr>
        <td colSpan={6} className="pt-3 pb-1 font-semibold">{title}</td>
      </tr>
      {rows.map((l, i) => (
        <tr key={l.item} className="border-b border-black/10">
          <td className="py-1 pr-2">{i + 1}</td>
          <td className="py-1 pr-2">{l.label}</td>
          <td className="py-1 pr-2 text-right tabular-nums">{num(l.kg)}</td>
          <td className="py-1 pr-2 text-right tabular-nums">{num(l.kg / KG_PER_MAUND, 1)}</td>
          <td className="py-1 pr-2 text-right tabular-nums">{num(l.rate, 2)}</td>
          <td className="py-1 text-right tabular-nums">{num(l.value)}</td>
        </tr>
      ))}
    </>
  );
  return (
    <PrintSheet>
      <DocHeader title="Stock Statement" no={no} date={DEMO_TODAY} />
      <div className="mb-3 grid grid-cols-2 gap-4 text-[12px]">
        <div>
          <div>To</div>
          <div>The Manager</div>
          <div className="font-semibold">{loan.bank}</div>
        </div>
        <div className="text-right">
          <div>Borrower: <b>{BRAND.company}</b></div>
          <div>Facility: Cash Credit (Hypothecation)</div>
          <div>A/c No: <b>{loan.account}</b></div>
          <div>Sanctioned limit: <b>{tk(loan.ccLimit)}</b></div>
        </div>
      </div>
      <p className="mb-2 text-[12px]">
        Sub: Statement of hypothecated stock as on <b>{fmtDate(DEMO_TODAY)}</b>. We certify that the following goods are held in our godowns at the mill premises, are fully paid for, free of any other charge, and adequately insured.
      </p>
      <table className="w-full border-collapse text-[12px]">
        <thead>
          <tr className="border-y border-black text-left">
            <th className="py-1.5 pr-2">SL</th>
            <th className="py-1.5 pr-2">Item</th>
            <th className="py-1.5 pr-2 text-right">Qty (kg)</th>
            <th className="py-1.5 pr-2 text-right">Qty (maund)</th>
            <th className="py-1.5 pr-2 text-right">Rate (৳/kg)</th>
            <th className="py-1.5 text-right">Value (৳)</th>
          </tr>
        </thead>
        <tbody>
          {section("A. Paddy (valued at cost)", hyp.filter((l) => l.kind === "paddy"))}
          {section("B. Finished rice (valued at market rate)", hyp.filter((l) => l.kind === "rice"))}
          <tr className="border-t-2 border-black font-semibold">
            <td />
            <td className="py-1.5">Total hypothecated stock (A + B)</td>
            <td className="py-1.5 pr-2 text-right tabular-nums">{num(totalKg)}</td>
            <td className="py-1.5 pr-2 text-right tabular-nums">{num(totalKg / KG_PER_MAUND, 1)}</td>
            <td />
            <td className="py-1.5 text-right tabular-nums">{num(total)}</td>
          </tr>
          <tr>
            <td />
            <td className="py-1" colSpan={4}>Less: bank margin @ {loan.marginPct}%</td>
            <td className="py-1 text-right tabular-nums">({num(margin)})</td>
          </tr>
          <tr className="font-semibold">
            <td />
            <td className="py-1" colSpan={4}>Drawing power</td>
            <td className="py-1 text-right tabular-nums">{num(dpv)}</td>
          </tr>
          <tr>
            <td />
            <td className="py-1" colSpan={4}>Drawing power allowed (lower of DP and limit)</td>
            <td className="py-1 text-right tabular-nums">{num(allowed)}</td>
          </tr>
          <tr>
            <td />
            <td className="py-1" colSpan={4}>Outstanding balance as on date</td>
            <td className="py-1 text-right tabular-nums">{num(loan.outstanding)}</td>
          </tr>
          <tr className="border-y border-black font-semibold">
            <td />
            <td className="py-1.5" colSpan={4}>{allowed - loan.outstanding >= 0 ? "Surplus drawing power" : "Shortfall (to be regularised)"}</td>
            <td className="py-1.5 text-right tabular-nums">{num(Math.abs(allowed - loan.outstanding))}</td>
          </tr>
        </tbody>
      </table>
      {excl.length > 0 && (
        <p className="mt-3 text-[11px]">
          Not hypothecated (by-products, shown for information): {excl.map((l) => `${l.label} ${num(l.kg)} kg`).join("; ")}. Bags and stores excluded.
        </p>
      )}
      <p className="mt-2 text-[11px]">Insurance: fire & burglary cover in favour of the bank is in force. Stock is open for inspection by the bank at any time.</p>
      <SignatureLines names={["Prepared by (Accountant)", "Checked by (General Manager)", "Managing Director (seal)"]} />
      <div className="mt-8 border-t border-dashed border-black/50 pt-2 text-[11px]">
        For bank use: Inspected on ____________ by ____________ · Remarks ________________________________
      </div>
    </PrintSheet>
  );
}
