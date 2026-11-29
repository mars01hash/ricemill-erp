"use client";

import { CalendarCheck, Factory, HardHat, Printer, Users, Wallet } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { DEMO_TODAY, KG_PER_MAUND } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { useDb } from "@/lib/store";
import type { Employee } from "@/lib/types";
import { cn, fmtDate, maund, monthLabel, num, tk, tkShort, tons } from "@/lib/util";
import { Badge, Button, Card, KV, Modal, PageHeader, Progress, Select, Stat, Table, Tabs, Toast, type Col } from "@/components/ui";
import { DocHeader, PrintSheet } from "@/components/shell";

const MONTH = DEMO_TODAY.slice(0, 7);
const WORK_DAYS = 26;
const DAYS_SO_FAR = Number(DEMO_TODAY.slice(8, 10));

type Kind = Employee["kind"];
const KIND_LABEL: Record<Kind, string> = { permanent: "Permanent", daily: "Daily (hazira)", piece: "Piece rate" };
const KIND_TONE: Record<Kind, "brand" | "gold" | "info"> = { permanent: "brand", daily: "gold", piece: "info" };

interface PayRow {
  e: Employee;
  basis: string;
  gross: number;
  advance: number;
  net: number;
}

export default function HrPage() {
  const t = useT();
  const db = useDb();
  const [tab, setTab] = useState<"employees" | "attendance" | "payroll">("employees");
  const [kind, setKind] = useState<"all" | Kind>("all");
  const [dept, setDept] = useState("all");
  const [hazira, setHazira] = useState(false);
  const [present, setPresent] = useState<Record<string, boolean>>({});
  const [slip, setSlip] = useState<PayRow | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);

  const employees = db.employees;
  const depts = useMemo(() => [...new Set(employees.map((e) => e.dept))].sort(), [employees]);

  const milled = useMemo(() => {
    const done = db.batches.filter((b) => b.status === "completed" && (b.completedAt ?? b.date).startsWith(MONTH));
    const all = db.batches.filter((b) => b.date.startsWith(MONTH));
    return {
      milledKg: done.reduce((a, b) => a + b.paddyKg, 0),
      handledKg: all.reduce((a, b) => a + b.paddyKg, 0),
    };
  }, [db.batches]);

  const payroll = useMemo(() => {
    const pieceCount = employees.filter((e) => e.kind === "piece").length || 1;
    const mdEach = milled.handledKg / pieceCount / KG_PER_MAUND;
    const rows: PayRow[] = employees.map((e) => {
      let gross = 0;
      let basis = "";
      if (e.kind === "permanent") {
        const f = Math.min(1, e.presentDays / WORK_DAYS);
        gross = Math.round(e.rate * f);
        basis = `${tk(e.rate)}/month × ${Math.min(e.presentDays, WORK_DAYS)}/${WORK_DAYS} days`;
      } else if (e.kind === "daily") {
        gross = Math.round(e.rate * e.presentDays);
        basis = `${tk(e.rate)}/day × ${e.presentDays} days`;
      } else {
        gross = Math.round(e.rate * mdEach);
        basis = `${tk(e.rate)}/md × ${num(mdEach)} md`;
      }
      const advance = Math.min(e.advance, gross);
      return { e, basis, gross, advance, net: gross - advance };
    });
    const sum = (k: Kind | "all", f: (r: PayRow) => number) => rows.filter((r) => k === "all" || r.e.kind === k).reduce((a, r) => a + f(r), 0);
    return { rows, mdEach, sum };
  }, [employees, milled.handledKg]);

  const counts = useMemo(() => {
    const c = { permanent: 0, daily: 0, piece: 0 } as Record<Kind, number>;
    for (const e of employees) c[e.kind]++;
    return c;
  }, [employees]);

  const wagesTotal = payroll.sum("all", (r) => r.gross);
  const labourPerTon = milled.milledKg ? wagesTotal / (milled.milledKg / 1000) : 0;

  const filtered = employees.filter((e) => (kind === "all" || e.kind === kind) && (dept === "all" || e.dept === dept));
  const dailyWorkers = employees.filter((e) => e.kind === "daily");

  const openHazira = () => {
    setPresent(Object.fromEntries(dailyWorkers.map((e) => [e.id, true])));
    setHazira(true);
  };
  const saveHazira = () => {
    const n = Object.values(present).filter(Boolean).length;
    db.log(`Hazira marked for ${fmtDate(DEMO_TODAY)}: ${n} of ${dailyWorkers.length} daily workers present`, `HAZ-${DEMO_TODAY}`);
    setHazira(false);
    setToast(`Hazira saved: ${n} present, ${dailyWorkers.length - n} absent`);
  };

  const empCols: Col<Employee>[] = [
    { key: "id", header: "ID", cell: (e) => <span className="text-muted">{e.id}</span> },
    {
      key: "name",
      header: t("Name"),
      cell: (e) => (
        <div>
          <div className="font-medium">{e.name}</div>
          <div className="text-xs text-muted">{e.phone}</div>
        </div>
      ),
    },
    { key: "role", header: t("Role"), cell: (e) => e.role },
    { key: "dept", header: t("Department"), cell: (e) => e.dept },
    { key: "kind", header: t("Type"), cell: (e) => <Badge tone={KIND_TONE[e.kind]}>{KIND_LABEL[e.kind]}</Badge> },
    {
      key: "rate",
      header: t("Rate"),
      align: "right",
      cell: (e) => (e.kind === "permanent" ? `${tk(e.rate)}/mo` : e.kind === "daily" ? `${tk(e.rate)}/day` : `৳${e.rate}/md`),
    },
    { key: "adv", header: t("Advance"), align: "right", cell: (e) => (e.advance ? <span className="text-gold">{tk(e.advance)}</span> : <span className="text-muted">-</span>) },
    { key: "pd", header: t("Present"), align: "right", cell: (e) => `${e.presentDays} d` },
  ];

  const payCols: Col<PayRow>[] = [
    {
      key: "name",
      header: t("Employee"),
      cell: (r) => (
        <div>
          <div className="font-medium">{r.e.name}</div>
          <div className="text-xs text-muted">
            {r.e.id} · {r.e.role}
          </div>
        </div>
      ),
    },
    { key: "kind", header: t("Type"), cell: (r) => <Badge tone={KIND_TONE[r.e.kind]}>{KIND_LABEL[r.e.kind]}</Badge> },
    { key: "basis", header: t("Basis"), cell: (r) => <span className="text-xs text-muted">{r.basis}</span> },
    { key: "gross", header: t("Gross"), align: "right", cell: (r) => tk(r.gross) },
    { key: "adv", header: t("Advance recovery"), align: "right", cell: (r) => (r.advance ? <span className="text-danger">-{tk(r.advance)}</span> : <span className="text-muted">-</span>) },
    { key: "net", header: t("Net pay"), align: "right", cell: (r) => <b>{tk(r.net)}</b> },
    {
      key: "slip",
      header: "",
      align: "right",
      cell: (r) => (
        <Button size="sm" variant="secondary" onClick={() => setSlip(r)}>
          <Printer size={13} /> {t("Payslip")}
        </Button>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title={t("HR & Payroll")}
        subtitle={`${employees.length} ${t("people on roll")} · ${t("Payroll period")} ${monthLabel(MONTH)} (${DAYS_SO_FAR} ${t("days to date")})`}
        actions={
          <Button onClick={openHazira}>
            <CalendarCheck size={16} /> {t("Mark today's hazira")}
          </Button>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label={t("Headcount")} value={employees.length} sub={`${counts.permanent} ${t("permanent")} · ${counts.daily} ${t("daily")} · ${counts.piece} ${t("piece")}`} icon={<Users size={16} />} />
        <Stat label={t("Permanent staff")} value={counts.permanent} sub={`${tkShort(payroll.sum("permanent", (r) => r.gross))} ${t("this month")}`} tone="brand" icon={<HardHat size={16} />} />
        <Stat label={t("Daily (hazira)")} value={counts.daily} sub={`${tkShort(payroll.sum("daily", (r) => r.gross))} ${t("this month")}`} tone="gold" icon={<CalendarCheck size={16} />} />
        <Stat label={t("Piece-rate gangs")} value={counts.piece} sub={`${tkShort(payroll.sum("piece", (r) => r.gross))} ${t("this month")}`} tone="info" icon={<Factory size={16} />} />
        <Stat
          label={t("Labour cost / tonne")}
          value={tk(labourPerTon)}
          sub={`${tkShort(wagesTotal)} ÷ ${tons(milled.milledKg)} ${t("milled")}`}
          tone="ok"
          icon={<Wallet size={16} />}
        />
      </div>

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "employees", label: t("Employees") },
          { id: "attendance", label: t("Attendance") },
          { id: "payroll", label: t("Payroll") },
        ]}
      />

      {tab === "employees" && (
        <Card
          pad={false}
          title={`${t("Employees")} (${filtered.length})`}
          actions={
            <div className="flex gap-2">
              <Select
                value={kind}
                onChange={(e) => setKind(e.target.value as "all" | Kind)}
                className="!w-auto !py-1.5 text-xs"
                options={[{ value: "all", label: t("All types") }, ...(Object.keys(KIND_LABEL) as Kind[]).map((k) => ({ value: k, label: KIND_LABEL[k] }))]}
              />
              <Select
                value={dept}
                onChange={(e) => setDept(e.target.value)}
                className="!w-auto !py-1.5 text-xs"
                options={[{ value: "all", label: t("All departments") }, ...depts.map((d) => ({ value: d, label: d }))]}
              />
            </div>
          }
        >
          <Table cols={empCols} rows={filtered} rowKey={(e) => e.id} />
        </Card>
      )}

      {tab === "attendance" && <Attendance employees={employees} />}

      {tab === "payroll" && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Card title={t("Gross wages")}>
              <div className="num text-2xl font-semibold text-ink">{tk(wagesTotal)}</div>
              <div className="mt-1 text-xs text-muted">
                {t("Piece workers")}: {num(payroll.mdEach)} md {t("each")} ({maund(milled.handledKg)} {t("handled this month")})
              </div>
            </Card>
            <Card title={t("Advance recovery")}>
              <div className="num text-2xl font-semibold text-danger">-{tk(payroll.sum("all", (r) => r.advance))}</div>
              <div className="mt-1 text-xs text-muted">
                {payroll.rows.filter((r) => r.advance > 0).length} {t("employees with advances")}
              </div>
            </Card>
            <Card title={t("Net payable")}>
              <div className="num text-2xl font-semibold text-brand">{tk(payroll.sum("all", (r) => r.net))}</div>
              <div className="mt-1 text-xs text-muted">{t("Bank for permanent, cash for hazira & piece rate")}</div>
            </Card>
          </div>
          <Card pad={false} title={`${t("Payroll")} · ${monthLabel(MONTH)}`}>
            <Table cols={payCols} rows={payroll.rows} rowKey={(r) => r.e.id} />
            <div className="grid grid-cols-2 gap-2 border-t border-line px-4 py-3 text-sm sm:grid-cols-4">
              {(["permanent", "daily", "piece"] as Kind[]).map((k) => (
                <div key={k}>
                  <div className="text-xs text-muted">{KIND_LABEL[k]}</div>
                  <div className="num font-semibold text-ink">{tk(payroll.sum(k, (r) => r.net))}</div>
                </div>
              ))}
              <div>
                <div className="text-xs text-muted">{t("Total net")}</div>
                <div className="num font-semibold text-brand">{tk(payroll.sum("all", (r) => r.net))}</div>
              </div>
            </div>
          </Card>
        </div>
      )}

      <Modal
        open={hazira}
        onClose={() => setHazira(false)}
        title={`${t("Mark today's hazira")} · ${fmtDate(DEMO_TODAY)}`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setHazira(false)}>
              {t("Cancel")}
            </Button>
            <Button onClick={saveHazira}>{t("Save")}</Button>
          </>
        }
      >
        <div className="mb-3 flex items-center justify-between text-sm">
          <span className="text-muted">
            {Object.values(present).filter(Boolean).length} / {dailyWorkers.length} {t("present")}
          </span>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={() => setPresent(Object.fromEntries(dailyWorkers.map((e) => [e.id, true])))}>
              {t("All present")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setPresent({})}>
              {t("Clear")}
            </Button>
          </div>
        </div>
        <ul className="divide-y divide-line rounded-lg border border-line">
          {dailyWorkers.map((e) => (
            <li key={e.id}>
              <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-card-2">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[var(--brand)]"
                  checked={!!present[e.id]}
                  onChange={(ev) => setPresent((p) => ({ ...p, [e.id]: ev.target.checked }))}
                />
                <span className="flex-1">
                  <span className="block text-sm font-medium text-ink">{e.name}</span>
                  <span className="block text-xs text-muted">
                    {e.id} · {e.role}
                  </span>
                </span>
                <span className="num text-xs text-muted">{tk(e.rate)}/day</span>
              </label>
            </li>
          ))}
        </ul>
      </Modal>

      <Modal open={!!slip} onClose={() => setSlip(null)} title={t("Payslip")} wide>
        {slip && <Payslip row={slip} />}
      </Modal>

      <Toast msg={toast} onDone={clearToast} />
    </div>
  );
}

function Attendance({ employees }: { employees: Employee[] }) {
  const t = useT();
  const [kind, setKind] = useState<"all" | Kind>("all");
  const rows = employees.filter((e) => kind === "all" || e.kind === kind).sort((a, b) => b.presentDays - a.presentDays);
  const avg = rows.length ? rows.reduce((a, e) => a + e.presentDays, 0) / rows.length : 0;
  const low = rows.filter((e) => e.presentDays / DAYS_SO_FAR < 0.75).length;
  return (
    <Card
      title={`${t("Attendance")} · ${monthLabel(MONTH)}`}
      actions={
        <Select
          value={kind}
          onChange={(e) => setKind(e.target.value as "all" | Kind)}
          className="!w-auto !py-1.5 text-xs"
          options={[{ value: "all", label: t("All types") }, ...(Object.keys(KIND_LABEL) as Kind[]).map((k) => ({ value: k, label: KIND_LABEL[k] }))]}
        />
      }
    >
      <div className="mb-4 max-w-sm">
        <KV
          items={[
            [t("Average present days"), `${avg.toFixed(1)} / ${DAYS_SO_FAR}`],
            [t("Attendance rate"), `${((avg / DAYS_SO_FAR) * 100).toFixed(1)}%`],
            [t("Below 75%"), low],
          ]}
        />
      </div>
      <ul className="grid gap-x-8 gap-y-2.5 md:grid-cols-2">
        {rows.map((e) => {
          const p = (e.presentDays / DAYS_SO_FAR) * 100;
          return (
            <li key={e.id} className="text-sm">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="truncate">
                  <span className="font-medium text-ink">{e.name}</span> <span className="text-xs text-muted">· {e.role}</span>
                </span>
                <span className={cn("num shrink-0 text-xs", p < 75 ? "text-danger" : "text-muted")}>
                  {e.presentDays}/{DAYS_SO_FAR} d
                </span>
              </div>
              <Progress value={p} tone={p < 75 ? "danger" : p < 88 ? "gold" : "ok"} />
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function Payslip({ row }: { row: PayRow }) {
  const { e } = row;
  return (
    <PrintSheet>
      <DocHeader title="Payslip" no={`PS-${MONTH.replace("-", "")}-${e.id}`} date={DEMO_TODAY} />
      <div className="mb-4 grid grid-cols-2 gap-x-6 gap-y-1 text-[13px]">
        <div>
          <b>Employee:</b> {e.name} ({e.id})
        </div>
        <div>
          <b>Pay period:</b> {monthLabel(MONTH)}
        </div>
        <div>
          <b>Designation:</b> {e.role}
        </div>
        <div>
          <b>Department:</b> {e.dept}
        </div>
        <div>
          <b>Employment:</b> {KIND_LABEL[e.kind]}
        </div>
        <div>
          <b>Days present:</b> {e.presentDays}
        </div>
      </div>
      <table className="w-full border-collapse text-[13px]">
        <thead>
          <tr className="border-y border-black">
            <th className="py-1.5 text-left">Description</th>
            <th className="py-1.5 text-right">Earnings (৳)</th>
            <th className="py-1.5 text-right">Deductions (৳)</th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-b border-gray-300">
            <td className="py-1.5">
              {e.kind === "permanent" ? "Basic salary (pro-rata)" : e.kind === "daily" ? "Hazira wages" : "Piece-rate earnings"}
              <div className="text-[11px] text-gray-600">{row.basis}</div>
            </td>
            <td className="py-1.5 text-right">{num(row.gross)}</td>
            <td className="py-1.5 text-right">-</td>
          </tr>
          <tr className="border-b border-gray-300">
            <td className="py-1.5">Advance recovery</td>
            <td className="py-1.5 text-right">-</td>
            <td className="py-1.5 text-right">{row.advance ? num(row.advance) : "-"}</td>
          </tr>
          <tr className="border-b-2 border-black font-bold">
            <td className="py-2">Net pay</td>
            <td className="py-2 text-right" colSpan={2}>
              {tk(row.net)}
            </td>
          </tr>
        </tbody>
      </table>
      <div className="mt-3 text-[12px]">Payment mode: {e.kind === "permanent" ? "Bank transfer" : "Cash"}</div>
      <div className="mt-12 flex justify-between text-[12px]">
        <div className="border-t border-black px-6 pt-1">Employee signature</div>
        <div className="border-t border-black px-6 pt-1">Accountant</div>
        <div className="border-t border-black px-6 pt-1">Authorised by</div>
      </div>
    </PrintSheet>
  );
}
