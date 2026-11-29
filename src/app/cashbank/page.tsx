"use client";

import { ArrowRightLeft, Download, Landmark, Plus, RefreshCw, Wallet } from "lucide-react";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTooltip, SERIES, axisProps, gridProps } from "@/components/charts";
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Stat, Table, Tabs, Toast } from "@/components/ui";
import { DEMO_TODAY } from "@/lib/config";
import { bankStatement, cashForecast } from "@/lib/finance";
import { useT } from "@/lib/i18n";
import { COA, accountLines, buildLedger } from "@/lib/ledger";
import { useDb, useUi } from "@/lib/store";
import { addDays, fmtDate, fmtDay, num, tk, tkShort } from "@/lib/util";

type TabId = "accounts" | "transfers" | "petty" | "recon" | "online" | "forecast";
const LIQ = COA.filter((a) => a.cash);
const GL_OF: Record<string, string> = { AC1: "1110", AC2: "1120", AC3: "1121", AC5: "1130", AC6: "1131", AC7: "1150" };

export default function CashBankPage() {
  const t = useT();
  const db = useDb();
  const [tab, setTab] = useState<TabId>("accounts");
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);
  const L = useMemo(() => buildLedger(db), [db]);
  const bal = (gl: string) => Math.round(L.balance.get(gl) ?? 0);
  const total = LIQ.reduce((a, x) => a + bal(x.code), 0);
  const fc = useMemo(() => cashForecast(db), [db]);
  return (
    <div>
      <PageHeader title={t("Cash & Bank")} actions={<><Link href="/cheques/" className="text-[13px] font-semibold text-brand hover:underline">Cheques →</Link><Link href="/bank/" className="ml-3 text-[13px] font-semibold text-brand hover:underline">CC loan →</Link></>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Cash & bank" value={tkShort(total)} sub={`${LIQ.length} accounts`} icon={<Wallet size={16} />} />
        <Stat label="CC loan headroom" value={tkShort(db.loan.ccLimit - db.loan.outstanding)} sub={`${tkShort(db.loan.outstanding)} drawn of ${tkShort(db.loan.ccLimit)}`} icon={<Landmark size={16} />} />
        <Stat label="Lowest point next 30 days" value={tkShort(fc.low)} sub={fc.low < 0 ? "Draw on CC before then" : "Covered from cash"} />
        <Stat label="Bank reconciled to" value={db.bankRecon.reconciledThrough ? fmtDate(db.bankRecon.reconciledThrough) : "Not yet"} sub={db.bankRecon.fetchedAt ? `Statement fetched ${db.bankRecon.fetchedAt}` : "Fetch the statement to start"} />
      </div>
      <Tabs<TabId>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "accounts", label: "Accounts" },
          { id: "transfers", label: "Deposits, withdrawals & transfers" },
          { id: "petty", label: "Petty cash" },
          { id: "recon", label: "Bank reconciliation" },
          { id: "online", label: "Online banking" },
          { id: "forecast", label: "Cash flow forecast" },
        ]}
      />
      {tab === "accounts" && <Accounts bal={bal} L={L} />}
      {tab === "transfers" && <Transfers bal={bal} onToast={setToast} />}
      {tab === "petty" && <Petty bal={bal} onToast={setToast} />}
      {tab === "recon" && <Recon onToast={setToast} />}
      {tab === "online" && <Online onToast={setToast} />}
      {tab === "forecast" && <Forecast fc={fc} />}
      <Toast msg={toast} onDone={clearToast} />
    </div>
  );
}

function Accounts({ bal, L }: { bal: (gl: string) => number; L: ReturnType<typeof buildLedger> }) {
  const db = useDb();
  const rows = db.setup.accounts.filter((a) => a.kind !== "cc").map((a) => ({ a, gl: GL_OF[a.id] })).filter((x) => x.gl);
  const petty = { a: { id: "AC7", name: "Petty cash (factory office)", kind: "cash", bank: "", branch: "Kalurghat", accountNo: "Imprest ৳25,000", glCode: "1150" }, gl: "1150" };
  return (
    <Card pad={false} title="Cash, bank & wallet accounts">
      <Table
        rows={[...rows, petty]}
        rowKey={(x) => x.gl}
        cols={[
          { key: "n", header: "Account", cell: (x) => <div>{x.a.name}<div className="text-[11px] font-normal text-muted">{x.a.bank} {x.a.branch}</div></div> },
          { key: "no", header: "Account no.", cell: (x) => <span className="font-mono text-xs">{x.a.accountNo || "-"}</span> },
          { key: "gl", header: "GL", cell: (x) => x.gl },
          { key: "k", header: "Type", cell: (x) => <span className="capitalize">{x.a.kind}</span> },
          { key: "b", header: "Book balance", align: "right", cell: (x) => <b>{tk(bal(x.gl))}</b> },
          { key: "m", header: "Moved (7 d)", align: "right", cell: (x) => num(accountLines(L, x.gl, addDays(DEMO_TODAY, -6), DEMO_TODAY).rows.length) + " entries" },
        ]}
      />
    </Card>
  );
}

function Transfers({ bal, onToast }: { bal: (gl: string) => number; onToast: (m: string) => void }) {
  const db = useDb();
  const role = useUi((s) => s.role);
  const [d, setD] = useState<{ kind: "deposit" | "withdraw" | "transfer"; from: string; to: string; amount: number; note: string } | null>(null);
  const list = db.journals.filter((j) => j.type === "CONTRA").slice().reverse();
  const open = (kind: "deposit" | "withdraw" | "transfer") => setD({ kind, from: kind === "deposit" ? "1110" : "1120", to: kind === "withdraw" ? "1110" : kind === "deposit" ? "1120" : "1121", amount: 500_000, note: kind === "deposit" ? "Cash deposited to bank" : kind === "withdraw" ? "Cash withdrawn for wages" : "Fund transfer" });
  return (
    <>
      <Card
        pad={false}
        title="Bank deposits, withdrawals & fund transfers"
        actions={["owner", "accountant"].includes(role) && (
          <div className="flex gap-1.5">
            <Button size="sm" onClick={() => open("deposit")}>Deposit cash</Button>
            <Button size="sm" variant="secondary" onClick={() => open("withdraw")}>Withdraw cash</Button>
            <Button size="sm" variant="secondary" onClick={() => open("transfer")}><ArrowRightLeft size={14} /> Transfer</Button>
          </div>
        )}
      >
        <Table
          rows={list}
          rowKey={(j) => j.id}
          empty="No manual transfers yet (automatic cash sweeps appear in the cash book)"
          cols={[
            { key: "d", header: "Date", cell: (j) => fmtDate(j.date) },
            { key: "v", header: "Voucher", cell: (j) => <span className="font-mono text-xs">{j.id}</span> },
            { key: "f", header: "From", cell: (j) => COA.find((a) => a.code === j.lines.find((l) => l.cr)?.account)?.name },
            { key: "t", header: "To", cell: (j) => COA.find((a) => a.code === j.lines.find((l) => l.dr)?.account)?.name },
            { key: "n", header: "Note", cell: (j) => <span className="text-xs">{j.narration}</span> },
            { key: "a", header: "Amount", align: "right", cell: (j) => tk(j.lines.reduce((a, l) => a + l.dr, 0)) },
          ]}
        />
      </Card>
      {d && (
        <Modal open onClose={() => setD(null)} title={d.kind === "deposit" ? "Bank deposit" : d.kind === "withdraw" ? "Cash withdrawal" : "Fund transfer"} footer={<><Button variant="secondary" onClick={() => setD(null)}>Cancel</Button><Button onClick={() => { const r = db.transferFunds(d.from, d.to, d.amount, d.note); onToast(r.msg); if (r.ok) setD(null); }}>Post</Button></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="From" hint={`Balance ${tk(bal(d.from))}`}><Select value={d.from} onChange={(e) => setD({ ...d, from: e.target.value })} options={LIQ.map((a) => ({ value: a.code, label: a.name }))} /></Field>
            <Field label="To"><Select value={d.to} onChange={(e) => setD({ ...d, to: e.target.value })} options={LIQ.map((a) => ({ value: a.code, label: a.name }))} /></Field>
            <Field label="Amount (৳)"><Input type="number" value={d.amount} onChange={(e) => setD({ ...d, amount: Number(e.target.value) })} /></Field>
            <Field label="Note / slip no."><Input value={d.note} onChange={(e) => setD({ ...d, note: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </>
  );
}

function Petty({ bal, onToast }: { bal: (gl: string) => number; onToast: (m: string) => void }) {
  const db = useDb();
  const L = useMemo(() => buildLedger(db), [db]);
  const [d, setD] = useState<{ account: string; amount: number; note: string } | null>(null);
  const IMPREST = 25_000;
  const lines = accountLines(L, "1150", addDays(DEMO_TODAY, -30), DEMO_TODAY).rows.slice().reverse();
  const heads = [{ value: "6600", label: "Office & admin (tea, stationery)" }, { value: "6400", label: "Transport (rickshaw-van, local)" }, { value: "6300", label: "Small repairs" }, { value: "6110", label: "Casual labour" }];
  return (
    <>
      <div className="mb-4 grid grid-cols-3 gap-3">
        <Stat label="Petty cash in hand" value={tk(bal("1150"))} sub={`Imprest ${tk(IMPREST)}`} />
        <Stat label="Spent since last top-up" value={tk(Math.max(0, IMPREST - bal("1150")))} />
        <Stat label="Top-up due" value={bal("1150") < IMPREST * 0.3 ? "Yes" : "No"} sub="Replenish when below 30%" />
      </div>
      <Card
        pad={false}
        title="Petty cash vouchers"
        actions={
          <div className="flex gap-1.5">
            <Button size="sm" onClick={() => setD({ account: "6600", amount: 450, note: "" })}><Plus size={14} /> Petty expense</Button>
            <Button size="sm" variant="secondary" disabled={bal("1150") >= IMPREST} onClick={() => { const r = db.transferFunds("1110", "1150", IMPREST - bal("1150"), "Petty cash replenished to imprest"); onToast(r.msg); }}>Replenish to imprest</Button>
          </div>
        }
      >
        <Table rows={lines} rowKey={(r) => `${r.j.id}-${r.l.dr}`} empty="No petty cash vouchers" cols={[{ key: "d", header: "Date", cell: (r) => fmtDate(r.j.date) }, { key: "v", header: "Voucher", cell: (r) => <span className="font-mono text-xs">{r.j.id}</span> }, { key: "n", header: "Particulars", cell: (r) => <span className="text-xs">{r.j.narration}</span> }, { key: "in", header: "In", align: "right", cell: (r) => (r.l.dr ? num(r.l.dr) : "") }, { key: "out", header: "Out", align: "right", cell: (r) => (r.l.cr ? num(r.l.cr) : "") }, { key: "b", header: "Balance", align: "right", cell: (r) => num(r.bal) }]} />
      </Card>
      {d && (
        <Modal open onClose={() => setD(null)} title="Petty cash voucher" footer={<><Button variant="secondary" onClick={() => setD(null)}>Cancel</Button><Button onClick={() => { if (!d.note.trim() || d.amount <= 0) return onToast("Enter amount and what it was for."); if (d.amount > 5000) return onToast("Petty cash is for amounts up to ৳5,000; use a debit voucher."); if (d.amount > bal("1150")) return onToast("Not enough petty cash."); const r = db.postJournal({ date: DEMO_TODAY, type: "DV", ref: "Petty", narration: `Petty cash: ${d.note}`, lines: [{ account: d.account, dr: d.amount, cr: 0, cc: "CC-400", branch: "BR2" }, { account: "1150", dr: 0, cr: d.amount }] }); onToast(r.msg); if (r.ok) setD(null); }}>Post</Button></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Expense head"><Select value={d.account} onChange={(e) => setD({ ...d, account: e.target.value })} options={heads} /></Field>
            <Field label="Amount (৳)" hint="Up to ৳5,000"><Input type="number" value={d.amount} onChange={(e) => setD({ ...d, amount: Number(e.target.value) })} /></Field>
            <Field label="Paid for" className="sm:col-span-2"><Input value={d.note} onChange={(e) => setD({ ...d, note: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </>
  );
}

function Recon({ onToast }: { onToast: (m: string) => void }) {
  const db = useDb();
  const role = useUi((s) => s.role);
  const L = useMemo(() => buildLedger(db), [db]);
  const stmt = useMemo(() => bankStatement(L), [L]);
  const from = addDays(DEMO_TODAY, -30);
  const book = accountLines(L, "1120", from, DEMO_TODAY).rows.filter((r) => r.j.type !== "OB");
  const matched = new Set(db.bankRecon.matched);
  const onStmt = new Set(stmt.map((s) => s.bookRef).filter(Boolean));
  const outstanding = book.filter((r) => !onStmt.has(r.j.id));
  const bankOnly = stmt.filter((s) => s.bankOnly && !L.journals.some((j) => j.ref === s.id));
  const bookBal = Math.round(L.balance.get("1120") ?? 0);
  const unpresented = outstanding.filter((r) => r.l.cr).reduce((a, r) => a + r.l.cr, 0);
  const inTransit = outstanding.filter((r) => r.l.dr).reduce((a, r) => a + r.l.dr, 0);
  const bankCharges = bankOnly.reduce((a, s) => a + s.amount, 0);
  const stmtBal = bookBal + unpresented - inTransit + bankCharges;
  const can = ["owner", "accountant"].includes(role);
  return (
    <div className="space-y-4">
      <Card
        title="Reconciliation statement · Islami Bank current a/c"
        actions={can && (
          <div className="flex gap-1.5">
            <Button size="sm" variant="secondary" onClick={() => { db.reconMatch(stmt.filter((s) => s.bookRef).map((s) => s.id)); onToast(`${stmt.filter((s) => s.bookRef).length} statement lines matched to the books.`); }}>Auto-match</Button>
            {bankOnly.length > 0 && <Button size="sm" variant="secondary" onClick={() => { for (const s of bankOnly) db.postJournal({ date: s.date, type: "DV", ref: s.id, narration: s.desc, lines: [{ account: "7200", dr: -s.amount, cr: 0, cc: "CC-300", branch: "BR1" }, { account: "1120", dr: 0, cr: -s.amount }] }); onToast(`${bankOnly.length} bank charges posted.`); }}>Post bank charges</Button>}
            <Button size="sm" disabled={bankOnly.length > 0} onClick={() => { db.reconMatch([], DEMO_TODAY); onToast("Bank reconciled up to today."); }}>Mark reconciled</Button>
          </div>
        )}
      >
        <div className="grid gap-x-8 md:grid-cols-2">
          <div className="space-y-1.5 text-sm">
            <div className="flex justify-between"><span>Balance as per bank book</span><b className="num">{tk(bookBal)}</b></div>
            <div className="flex justify-between text-ink-2"><span>Add: cheques issued, not yet presented</span><span className="num">{tk(unpresented)}</span></div>
            <div className="flex justify-between text-ink-2"><span>Less: deposits not yet credited by bank</span><span className="num">({tk(inTransit)})</span></div>
            <div className="flex justify-between text-ink-2"><span>Less: bank charges not in our books</span><span className="num">({tk(-bankCharges)})</span></div>
            <div className="flex justify-between border-t border-line pt-1.5 font-semibold"><span>Balance as per bank statement</span><span className="num">{tk(stmtBal)}</span></div>
          </div>
          <div className="text-xs text-muted">{matched.size} of {stmt.length} statement lines matched. Once charges are posted and timing items listed, the two balances agree.</div>
        </div>
      </Card>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card pad={false} title={`In our books, not yet on the statement (${outstanding.length})`}>
          <Table rows={outstanding} rowKey={(r) => r.j.id} empty="None" cols={[{ key: "d", header: "Date", cell: (r) => fmtDate(r.j.date) }, { key: "n", header: "Particulars", cell: (r) => <span className="block max-w-[260px] truncate text-xs">{r.j.narration}</span> }, { key: "a", header: "Amount", align: "right", cell: (r) => <span className={r.l.dr ? "text-ok" : "text-danger"}>{num(r.l.dr || -r.l.cr)}</span> }]} />
        </Card>
        <Card pad={false} title={`On the statement, not in our books (${bankOnly.length})`}>
          <Table rows={bankOnly} rowKey={(s) => s.id} empty="None" cols={[{ key: "d", header: "Date", cell: (s) => fmtDate(s.date) }, { key: "n", header: "Description", cell: (s) => s.desc }, { key: "a", header: "Amount", align: "right", cell: (s) => <span className="text-danger">{num(s.amount)}</span> }]} />
        </Card>
      </div>
    </div>
  );
}

function Online({ onToast }: { onToast: (m: string) => void }) {
  const db = useDb();
  const L = useMemo(() => buildLedger(db), [db]);
  const stmt = useMemo(() => bankStatement(L), [L]);
  const csv = () => {
    const rows = [["Date", "Description", "Debit", "Credit"], ...stmt.map((s) => [s.date, s.desc.replace(/,/g, " "), s.amount < 0 ? String(-s.amount) : "", s.amount > 0 ? String(s.amount) : ""])];
    const url = URL.createObjectURL(new Blob([rows.map((r) => r.join(",")).join("\n")], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `statement-ibbl-${DEMO_TODAY}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="space-y-4">
      <Card title="Bank connections">
        <Table
          rows={[
            { b: "Islami Bank Bangladesh PLC", how: "Corporate iBanking statement (API where the bank provides it; CSV / MT940 file otherwise)", status: db.bankRecon.fetchedAt ? `Fetched ${db.bankRecon.fetchedAt}` : "Not fetched yet", live: true },
            { b: "Sonali Bank PLC (SND)", how: "Monthly statement upload (CSV)", status: "Manual", live: false },
            { b: "bKash / Nagad merchant", how: "Merchant portal transaction export", status: "Manual", live: false },
          ]}
          rowKey={(r) => r.b}
          cols={[
            { key: "b", header: "Bank", cell: (r) => r.b },
            { key: "h", header: "How statements come in", cell: (r) => <span className="text-xs">{r.how}</span> },
            { key: "s", header: "Status", cell: (r) => <Badge tone={r.live && db.bankRecon.fetchedAt ? "ok" : "neutral"}>{r.status}</Badge> },
            { key: "x", header: "", cell: (r) => r.live && <Button size="sm" variant="secondary" onClick={() => { db.fetchStatement(); onToast(`${stmt.length} statement lines received.`); }}><RefreshCw size={13} /> Fetch</Button> },
          ]}
        />
        <div className="mt-3 text-xs text-muted">In this demo the statement is generated from the bank book with realistic timing differences and bank-only charges. A live link needs the bank&apos;s corporate API credentials.</div>
      </Card>
      <Card pad={false} title={`Statement lines (${stmt.length})`} actions={<Button size="sm" variant="ghost" onClick={csv}><Download size={13} /> CSV</Button>}>
        <Table rows={[...stmt].reverse()} rowKey={(s) => s.id} pageSize={25} cols={[{ key: "d", header: "Value date", cell: (s) => fmtDate(s.date) }, { key: "n", header: "Description", cell: (s) => <span className="block max-w-[360px] truncate text-xs">{s.desc}</span> }, { key: "a", header: "Amount", align: "right", cell: (s) => <span className={s.amount >= 0 ? "text-ok" : "text-danger"}>{num(s.amount)}</span> }, { key: "m", header: "", cell: (s) => (db.bankRecon.matched.includes(s.id) ? <Badge tone="ok">Matched</Badge> : s.bankOnly ? <Badge tone="warn">Bank only</Badge> : null) }]} />
      </Card>
    </div>
  );
}

function Forecast({ fc }: { fc: ReturnType<typeof cashForecast> }) {
  const data = fc.rows.map((r) => ({ d: fmtDay(r.date), close: Math.round(r.close / 1e5) / 10 }));
  return (
    <div className="space-y-4">
      <Card title="Cash flow forecast · next 30 days (৳ million)" subtitle="Customer dues on their due dates (85% collected), post-dated cheques, cash sales at the recent rate; supplier bills on due dates, paddy buying, wages, and salary, power and interest on the 5th">
        <div className="h-64">
          <ResponsiveContainer>
            <AreaChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="d" {...axisProps} interval={3} />
              <YAxis {...axisProps} width={44} />
              <Tooltip content={<ChartTooltip format={(v) => `৳${v}M`} />} />
              <ReferenceLine y={0} stroke={SERIES[4]} strokeDasharray="4 4" />
              <Area dataKey="close" name="Closing cash" stroke={SERIES[0]} fill={SERIES[0]} fillOpacity={0.15} strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-2 text-xs text-muted">Starting {tk(fc.start)} · CC headroom {tk(fc.ccRoom)} covers any dip.</div>
      </Card>
      <Card pad={false} title="Daily forecast">
        <Table rows={fc.rows} rowKey={(r) => r.date} pageSize={31} cols={[{ key: "d", header: "Date", cell: (r) => fmtDate(r.date) }, { key: "i", header: "Inflow", align: "right", cell: (r) => <span className="text-ok">{num(r.inflow)}</span> }, { key: "o", header: "Outflow", align: "right", cell: (r) => <span className="text-danger">{num(r.outflow)}</span> }, { key: "c", header: "Closing", align: "right", cell: (r) => <b className={r.close < 0 ? "text-danger" : ""}>{num(r.close)}</b> }, { key: "n", header: "Note", cell: (r) => <span className="text-xs">{r.notes.join("; ")}</span> }]} />
      </Card>
    </div>
  );
}
