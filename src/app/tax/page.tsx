"use client";

import { Download, FileText } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { DocHeader, PrintSheet } from "@/components/shell";
import { Pills } from "@/components/commercial-ui";
import { Badge, Button, Card, Field, Input, KV, Modal, PageHeader, Select, Stat, Table, Tabs, Toast } from "@/components/ui";
import { BRAND, DEMO_TODAY } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { buildLedger, pnl, GO_LIVE } from "@/lib/ledger";
import { useDb, useUi } from "@/lib/store";
import type { TaxRecord } from "@/lib/types";
import { addDays, fmtDate, monthLabel, num, tk, tkShort } from "@/lib/util";

type TabId = "vat" | "withholding" | "returns" | "audit";
const months = () => {
  const out: string[] = [];
  for (let d = GO_LIVE.slice(0, 7); d <= DEMO_TODAY.slice(0, 7); d = addDays(`${d}-28`, 7).slice(0, 7)) out.push(d);
  return out.reverse();
};

export default function TaxPage() {
  const t = useT();
  const db = useDb();
  const [tab, setTab] = useState<TabId>("vat");
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);
  const due = db.taxRecords.filter((r) => (r.kind === "VDS" || r.kind === "TDS") && !r.depositedOn);
  const m = DEMO_TODAY.slice(0, 7);
  const inThis = (k: TaxRecord["kind"]) => db.taxRecords.filter((r) => r.kind === k && r.period === m);
  return (
    <div>
      <PageHeader title={t("Tax & VAT")} subtitle={`BIN ${BRAND.bin} · rates follow Master Data → Tax, VAT & deductions`} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Sales this month (Mushak 6.3)" value={tkShort(inThis("VAT-out").reduce((a, r) => a + r.base, 0))} sub={`${inThis("VAT-out").length} invoices · rice exempt`} icon={<FileText size={16} />} />
        <Stat label="Input VAT this month" value={tk(inThis("VAT-in").reduce((a, r) => a + r.amount, 0))} sub="On spares & services" />
        <Stat label="Withheld, not deposited" value={tk(due.reduce((a, r) => a + r.amount, 0))} sub={`${due.length} records · due by the 15th`} />
        <Stat label="AIT credit (buyers deducted)" value={tk(db.taxRecords.filter((r) => r.kind === "AIT").reduce((a, r) => a + r.amount, 0))} sub="Claim against income tax" />
      </div>
      <Tabs<TabId> value={tab} onChange={setTab} tabs={[{ id: "vat", label: "VAT registers" }, { id: "withholding", label: "Withholding & deposits" }, { id: "returns", label: "Return support" }, { id: "audit", label: "Tax audit trail" }]} />
      {tab === "vat" && <Vat />}
      {tab === "withholding" && <Withholding onToast={setToast} />}
      {tab === "returns" && <Returns />}
      {tab === "audit" && <Audit />}
      <Toast msg={toast} onDone={clearToast} />
    </div>
  );
}

function Vat() {
  const db = useDb();
  const [reg, setReg] = useState<"sales" | "purchase">("sales");
  const [m, setM] = useState(DEMO_TODAY.slice(0, 7));
  const rows = db.taxRecords.filter((r) => r.kind === (reg === "sales" ? "VAT-out" : "VAT-in") && r.period === m);
  const csv = () => {
    const lines = [["Date", "Party", "Ref", "Value", "Rate", "VAT"], ...rows.map((r) => [r.date, r.party.replace(/,/g, " "), r.ref, String(r.base), String(r.rate), String(r.amount)])];
    const url = URL.createObjectURL(new Blob([lines.map((x) => x.join(",")).join("\n")], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${reg === "sales" ? "mushak-6.3-register" : "purchase-vat-register"}-${m}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <Card
      pad={false}
      title={reg === "sales" ? "Sales register (Mushak 6.3 invoices)" : "Purchase register (input VAT)"}
      subtitle={reg === "sales" ? "Rice, paddy and broken rice are exempt; any taxable line would show VAT here" : "VAT paid on spares, repairs and transport services; claimable where the supplier gave a Mushak 6.3"}
      actions={
        <>
          <Pills value={reg} onChange={setReg} options={[{ id: "sales", label: "Sales" }, { id: "purchase", label: "Purchases" }]} />
          <Select value={m} onChange={(e) => setM(e.target.value)} className="!h-8 !w-auto !py-0 text-xs" options={months().map((x) => ({ value: x, label: monthLabel(x) }))} />
          <Button size="sm" variant="ghost" onClick={csv}><Download size={13} /> CSV</Button>
        </>
      }
    >
      <Table
        rows={rows}
        rowKey={(r) => r.id}
        pageSize={25}
        empty="No entries"
        cols={[
          { key: "d", header: "Date", cell: (r) => fmtDate(r.date) },
          { key: "r", header: reg === "sales" ? "Invoice" : "Bill", cell: (r) => <span className="font-mono text-xs">{r.ref}</span> },
          { key: "p", header: reg === "sales" ? "Buyer" : "Supplier", cell: (r) => <span className="block max-w-[260px] truncate">{r.party}</span> },
          { key: "b", header: "Value", align: "right", cell: (r) => num(r.base) },
          { key: "rt", header: "Rate", align: "right", cell: (r) => (r.rate ? `${r.rate}%` : <Badge tone="neutral">Exempt</Badge>) },
          { key: "v", header: "VAT", align: "right", cell: (r) => num(r.amount) },
        ]}
      />
      <div className="border-t border-line px-5 py-2 text-xs text-muted">Total value {tk(rows.reduce((a, r) => a + r.base, 0))} · VAT {tk(rows.reduce((a, r) => a + r.amount, 0))}</div>
    </Card>
  );
}

function Withholding({ onToast }: { onToast: (m: string) => void }) {
  const db = useDb();
  const role = useUi((s) => s.role);
  const [kind, setKind] = useState<"VDS" | "TDS" | "AIT">("VDS");
  const [sel, setSel] = useState<string[]>([]);
  const [chal, setChal] = useState<string | null>(null);
  const rows = db.taxRecords.filter((r) => r.kind === kind);
  const can = ["owner", "accountant"].includes(role) && kind !== "AIT";
  return (
    <>
      <Card
        pad={false}
        title={kind === "VDS" ? "VAT deducted at source (from supplier bills)" : kind === "TDS" ? "Tax deducted at source (salaries)" : "Advance income tax deducted by our buyers"}
        subtitle={kind === "AIT" ? "Government buyers deduct AIT from each bill and deposit it; we claim it in our income tax return" : "Deducted when we pay, deposited to the treasury by challan by the 15th of the next month"}
        actions={
          <>
            <Pills value={kind} onChange={(k) => { setKind(k); setSel([]); }} options={[{ id: "VDS", label: "VDS" }, { id: "TDS", label: "TDS" }, { id: "AIT", label: "AIT" }]} />
            {can && sel.length > 0 && <Button size="sm" onClick={() => setChal(`TR-${DEMO_TODAY.replace(/-/g, "").slice(2)}-${Math.floor(Math.random() * 9000 + 1000)}`)}>Deposit {sel.length} · {tk(rows.filter((r) => sel.includes(r.id)).reduce((a, r) => a + r.amount, 0))}</Button>}
          </>
        }
      >
        <Table
          rows={rows}
          rowKey={(r) => r.id}
          pageSize={25}
          empty="No records"
          cols={[
            { key: "x", header: "", cell: (r) => (can && !r.depositedOn ? <input type="checkbox" aria-label={`Select ${r.id}`} checked={sel.includes(r.id)} onChange={(e) => setSel(e.target.checked ? [...sel, r.id] : sel.filter((y) => y !== r.id))} /> : null) },
            { key: "d", header: "Date", cell: (r) => fmtDate(r.date) },
            { key: "p", header: "Party", cell: (r) => <span className="block max-w-[220px] truncate">{r.party}</span> },
            { key: "r", header: "Ref", cell: (r) => <span className="font-mono text-xs">{r.ref}</span> },
            { key: "b", header: "Base", align: "right", cell: (r) => num(r.base) },
            { key: "rt", header: "Rate", align: "right", cell: (r) => `${r.rate}%` },
            { key: "a", header: "Tax", align: "right", cell: (r) => <b>{num(r.amount)}</b> },
            { key: "s", header: "Deposit", cell: (r) => (r.depositedOn ? <span className="text-xs">{r.challanNo} · {fmtDate(r.depositedOn)}</span> : <Badge tone={r.period < DEMO_TODAY.slice(0, 7) ? "danger" : "warn"}>Due {fmtDate(addDays(`${r.period}-28`, 7).slice(0, 8) + "15")}</Badge>) },
          ]}
        />
      </Card>
      {chal != null && (
        <Modal open onClose={() => setChal(null)} title="Treasury challan" footer={<><Button variant="secondary" onClick={() => setChal(null)}>Cancel</Button><Button onClick={() => { db.depositTax(sel, chal); onToast(`Deposited by challan ${chal}. Posted to the bank book.`); setSel([]); setChal(null); }}>Record deposit</Button></>}>
          <Field label="Challan no." hint="From the bank's treasury challan (A-challan) receipt"><Input value={chal} onChange={(e) => setChal(e.target.value)} /></Field>
        </Modal>
      )}
    </>
  );
}

function Returns() {
  const db = useDb();
  const L = useMemo(() => buildLedger(db), [db]);
  const [m, setM] = useState(months()[1] ?? months()[0]);
  const [print, setPrint] = useState(false);
  const rec = db.taxRecords.filter((r) => r.period === m);
  const sum = (k: TaxRecord["kind"], f: "base" | "amount") => rec.filter((r) => r.kind === k).reduce((a, r) => a + r[f], 0);
  const exempt = rec.filter((r) => r.kind === "VAT-out" && !r.rate).reduce((a, r) => a + r.base, 0);
  const taxable = rec.filter((r) => r.kind === "VAT-out" && r.rate).reduce((a, r) => a + r.base, 0);
  const out = sum("VAT-out", "amount");
  const inp = sum("VAT-in", "amount");
  const net = out - inp;
  const p = pnl(L, `${m}-01`, `${m}-31`);
  const fy = pnl(L, GO_LIVE, DEMO_TODAY);
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Select value={m} onChange={(e) => setM(e.target.value)} className="!h-9 !w-auto" options={months().map((x) => ({ value: x, label: monthLabel(x) }))} />
        <Button variant="secondary" onClick={() => setPrint(true)}><FileText size={14} /> Print working paper</Button>
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Card title={`VAT return support (Mushak 9.1) · ${monthLabel(m)}`}>
          <KV items={[["Exempt supplies (rice, paddy)", tk(exempt)], ["Taxable supplies", tk(taxable)], ["Output VAT", tk(out)], ["Input VAT (claimable)", tk(inp)], ["VDS deducted from suppliers (paid separately)", tk(sum("VDS", "amount"))], ["Net VAT payable / (carry forward)", <b key="n">{net >= 0 ? tk(net) : `(${tk(-net)})`}</b>]]} />
          <div className="mt-2 text-xs text-muted">Input VAT on purchases is only claimable against taxable supplies; with fully exempt sales it is a cost.</div>
        </Card>
        <Card title={`Withholding return support · ${monthLabel(m)}`}>
          <KV items={[["VDS withheld", tk(sum("VDS", "amount"))], ["TDS on salaries", tk(sum("TDS", "amount"))], ["Deposited by challan", tk(rec.filter((r) => (r.kind === "VDS" || r.kind === "TDS") && r.depositedOn).reduce((a, r) => a + r.amount, 0))], ["Still to deposit", tk(rec.filter((r) => (r.kind === "VDS" || r.kind === "TDS") && !r.depositedOn).reduce((a, r) => a + r.amount, 0))]]} />
        </Card>
        <Card title="Income tax supporting figures">
          <KV items={[[`Profit before tax · ${monthLabel(m)}`, tk(p.pbt)], ["Profit before tax since go-live", tk(fy.pbt)], ["Provision booked", tk(-(L.balance.get("2240") ?? 0))], ["AIT credit (deducted by buyers)", tk(db.taxRecords.filter((r) => r.kind === "AIT").reduce((a, r) => a + r.amount, 0))], ["Corporate tax rate", "27.5% (non-listed company)"]]} />
        </Card>
      </div>
      {print && (
        <Modal open wide onClose={() => setPrint(false)} title={`Tax working paper · ${monthLabel(m)}`}>
          <PrintSheet>
            <DocHeader title={`VAT & withholding working paper · ${monthLabel(m)}`} no={`WP-${m}`} date={DEMO_TODAY} />
            <table className="w-full border-collapse text-[13px]">
              <tbody>
                {[["Exempt supplies", exempt], ["Taxable supplies", taxable], ["Output VAT", out], ["Input VAT", inp], ["Net VAT", net], ["VDS withheld", sum("VDS", "amount")], ["TDS withheld", sum("TDS", "amount")], ["AIT deducted by buyers", sum("AIT", "amount")]].map(([k, v]) => (
                  <tr key={k as string} className="border-b border-gray-300"><td className="py-1.5">{k}</td><td className="py-1.5 text-right font-semibold">{tk(v as number)}</td></tr>
                ))}
              </tbody>
            </table>
            <div className="mt-10 grid grid-cols-2 gap-10 text-center text-xs"><div className="border-t border-black pt-1">Prepared by (accounts)</div><div className="border-t border-black pt-1">Reviewed by (VAT consultant)</div></div>
          </PrintSheet>
        </Modal>
      )}
    </div>
  );
}

function Audit() {
  const db = useDb();
  const words = /tax|vat|vds|tds|ait|challan|mushak|invoice/i;
  const log = db.audit.filter((a) => words.test(a.action) || words.test(a.ref)).slice(0, 200);
  const rules = db.setup.taxes;
  return (
    <div className="space-y-4">
      <Card pad={false} title="Tax rules in force (Master Data)">
        <Table rows={rules} rowKey={(r) => r.id} cols={[{ key: "n", header: "Rule", cell: (r) => r.name }, { key: "k", header: "Type", cell: (r) => r.kind }, { key: "r", header: "Rate", align: "right", cell: (r) => `${r.rate}%` }, { key: "a", header: "Applies to", cell: (r) => <span className="text-xs">{r.appliesTo}</span> }, { key: "s", header: "Status", cell: (r) => <Badge tone={r.active ? "ok" : "neutral"}>{r.active ? "Active" : "Off"}</Badge> }]} />
      </Card>
      <Card pad={false} title="Tax & VAT audit trail" subtitle="Every invoice, deposit and tax-rule change, with who did it">
        <Table rows={log} rowKey={(a) => a.id} pageSize={25} empty="No tax activity yet" cols={[{ key: "t", header: "Time", cell: (a) => <span className="whitespace-nowrap">{a.at}</span> }, { key: "r", header: "Role", cell: (a) => a.role }, { key: "a", header: "Action", cell: (a) => a.action }, { key: "f", header: "Ref", cell: (a) => <span className="font-mono text-xs">{a.ref}</span> }]} />
      </Card>
    </div>
  );
}
