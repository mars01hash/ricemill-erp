"use client";

import { BookOpen, Lock, Plus, Printer, Trash2 } from "lucide-react";
import { Fragment, useCallback, useMemo, useState } from "react";
import { DocHeader, PrintSheet } from "@/components/shell";
import { Badge, Button, Card, Field, Input, KV, Modal, PageHeader, Select, Stat, Table, Tabs, Toast } from "@/components/ui";
import { DEMO_TODAY, FY_LABEL, FY_START } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { COA, GO_LIVE, acc, accountLines, balanceSheet, buildLedger, cashFlow, pnl, segmentPnl, trialBalance, type Ledger } from "@/lib/ledger";
import { useDb, useUi } from "@/lib/store";
import type { JLine, Journal, JournalType } from "@/lib/types";
import { addDays, cn, fmtDate, num, tk, tkShort } from "@/lib/util";

type TabId = "coa" | "gl" | "vouchers" | "books" | "tb" | "statements" | "segments" | "closing";
const VTYPE: Partial<Record<JournalType, string>> = { JV: "Journal voucher", DV: "Debit voucher (payment)", CV: "Credit voucher (receipt)", CONTRA: "Contra (fund transfer)", CN: "Credit note", DN: "Debit note", WO: "Bad debt write-off", ADJ: "Adjustment" };
const money = (v: number) => (v ? num(Math.abs(v)) : "");

export default function LedgerPage() {
  const t = useT();
  const db = useDb();
  const [tab, setTab] = useState<TabId>("statements");
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);
  const L = useMemo(() => buildLedger(db), [db]);
  const [open, setOpen] = useState<Journal | null>(null);
  const tb = trialBalance(L);
  const drT = tb.filter((x) => x.bal > 0).reduce((a, x) => a + x.bal, 0);
  const crT = -tb.filter((x) => x.bal < 0).reduce((a, x) => a + x.bal, 0);
  const p = pnl(L, GO_LIVE, DEMO_TODAY);
  return (
    <div>
      <PageHeader title={t("General Ledger")} subtitle={`Double-entry books from ${fmtDate(GO_LIVE)} (go-live, with opening balances). Every sale, purchase, payment, production batch and stock movement posts automatically.`} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Journal entries" value={num(L.journals.length)} sub={`${db.journals.filter((j) => j.status === "posted").length} manual vouchers`} icon={<BookOpen size={16} />} />
        <Stat label="Trial balance" value={Math.abs(drT - crT) < 2 ? "Balanced" : "Out by " + tk(drT - crT)} sub={`Dr = Cr = ${tkShort(drT)}`} />
        <Stat label="Profit since go-live" value={tkShort(p.pat)} sub={`Gross margin ${((p.gross / (p.revenue || 1)) * 100).toFixed(1)}%`} />
        <Stat label="Periods" value={db.setup.periods.filter((x) => x.status === "closed").length + " closed"} sub={`${FY_LABEL}`} />
      </div>
      <Tabs<TabId>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "statements", label: "Financial statements" },
          { id: "tb", label: "Trial balance" },
          { id: "coa", label: "Chart of accounts" },
          { id: "gl", label: "General ledger" },
          { id: "vouchers", label: `Vouchers${db.journals.some((j) => j.status === "draft") ? ` (${db.journals.filter((j) => j.status === "draft").length} draft)` : ""}` },
          { id: "books", label: "Cash & bank book" },
          { id: "segments", label: "Branch & cost centre" },
          { id: "closing", label: "Period & year closing" },
        ]}
      />
      {tab === "coa" && <Coa L={L} onPick={() => setTab("gl")} />}
      {tab === "gl" && <GL L={L} onOpen={setOpen} />}
      {tab === "vouchers" && <Vouchers onOpen={setOpen} onToast={setToast} />}
      {tab === "books" && <Books L={L} onOpen={setOpen} />}
      {tab === "tb" && <TB L={L} />}
      {tab === "statements" && <Statements L={L} />}
      {tab === "segments" && <Segments L={L} />}
      {tab === "closing" && <Closing L={L} onToast={setToast} />}
      {open && <VoucherModal j={open} onClose={() => setOpen(null)} />}
      <Toast msg={toast} onDone={clearToast} />
    </div>
  );
}

function Coa({ L, onPick }: { L: Ledger; onPick: (code: string) => void }) {
  const groups = [...new Set(COA.map((a) => a.group))];
  return (
    <Card pad={false} title={`Chart of accounts (${COA.length})`}>
      <table className="w-full text-sm">
        <thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><th className="px-5 py-2">Code</th><th>Account</th><th>Type</th><th className="px-5 text-right">Balance</th></tr></thead>
        <tbody className="num">
          {groups.map((g) => (
            <Fragment key={g}>
              <tr className="bg-card-2"><td colSpan={4} className="px-5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">{g}</td></tr>
              {COA.filter((a) => a.group === g).map((a) => {
                const b = Math.round(L.balance.get(a.code) ?? 0);
                return (
                  <tr key={a.code} className="cursor-pointer border-b border-line/60 hover:bg-brand-soft/40" onClick={() => onPick(a.code)}>
                    <td className="px-5 py-2 font-mono text-xs">{a.code}</td>
                    <td className="text-ink">{a.name}</td>
                    <td className="text-xs capitalize text-muted">{a.type}</td>
                    <td className="px-5 text-right">{b ? `${num(Math.abs(b))} ${b > 0 ? "Dr" : "Cr"}` : "-"}</td>
                  </tr>
                );
              })}
            </Fragment>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function GL({ L, onOpen }: { L: Ledger; onOpen: (j: Journal) => void }) {
  const [code, setCode] = useState("1120");
  const [from, setFrom] = useState(addDays(DEMO_TODAY, -30));
  const [to, setTo] = useState(DEMO_TODAY);
  const { opening, rows, closing } = accountLines(L, code, from, to);
  return (
    <Card
      pad={false}
      title={`${code} · ${acc(code)?.name}`}
      subtitle={`Opening ${tk(Math.abs(opening))} ${opening >= 0 ? "Dr" : "Cr"} · closing ${tk(Math.abs(closing))} ${closing >= 0 ? "Dr" : "Cr"}`}
      actions={
        <>
          <Select value={code} onChange={(e) => setCode(e.target.value)} className="!h-8 !w-auto !py-0 text-xs" options={COA.map((a) => ({ value: a.code, label: `${a.code} ${a.name}` }))} />
          <Input type="date" value={from} min={addDays(GO_LIVE, -1)} onChange={(e) => setFrom(e.target.value)} className="!h-8 !w-auto !py-0 text-xs" />
          <Input type="date" value={to} max={DEMO_TODAY} onChange={(e) => setTo(e.target.value)} className="!h-8 !w-auto !py-0 text-xs" />
        </>
      }
    >
      <Table
        rows={[...rows].reverse()}
        rowKey={(r) => `${r.j.id}-${r.l.account}-${r.l.dr}-${r.l.cr}`}
        onRowClick={(r) => onOpen(r.j)}
        pageSize={25}
        cols={[
          { key: "d", header: "Date", cell: (r) => fmtDate(r.j.date) },
          { key: "v", header: "Voucher", cell: (r) => <div><span className="font-mono text-xs">{r.j.id}</span><div className="text-[11px] font-normal text-muted">{r.j.type}{r.j.system ? " · auto" : ""}</div></div> },
          { key: "n", header: "Narration", cell: (r) => <span className="block max-w-[360px] truncate text-xs">{r.j.narration}</span> },
          { key: "dr", header: "Debit", align: "right", cell: (r) => money(r.l.dr) },
          { key: "cr", header: "Credit", align: "right", cell: (r) => money(r.l.cr) },
          { key: "b", header: "Balance", align: "right", cell: (r) => <b>{num(Math.abs(r.bal))} {r.bal >= 0 ? "Dr" : "Cr"}</b> },
        ]}
      />
    </Card>
  );
}

/* ------------------------------------------------------------------ */
function Vouchers({ onOpen, onToast }: { onOpen: (j: Journal) => void; onToast: (m: string) => void }) {
  const db = useDb();
  const role = useUi((s) => s.role);
  const [draft, setDraft] = useState<{ type: JournalType; date: string; ref: string; narration: string; lines: JLine[] } | null>(null);
  const manual = [...db.journals].reverse();
  const ccs = db.setup.departments.map((d) => ({ value: d.costCentre, label: `${d.costCentre} ${d.name}` }));
  const branches = db.setup.branches.map((b) => ({ value: b.id, label: b.name }));
  const tot = draft ? { dr: draft.lines.reduce((a, l) => a + (l.dr || 0), 0), cr: draft.lines.reduce((a, l) => a + (l.cr || 0), 0) } : { dr: 0, cr: 0 };
  const start = (type: JournalType) => {
    const base: JLine[] = type === "DV" ? [{ account: "6600", dr: 0, cr: 0, cc: "CC-400", branch: "BR1" }, { account: "1110", dr: 0, cr: 0 }] : type === "CV" ? [{ account: "1110", dr: 0, cr: 0 }, { account: "4400", dr: 0, cr: 0, branch: "BR1" }] : type === "CONTRA" ? [{ account: "1110", dr: 0, cr: 0 }, { account: "1120", dr: 0, cr: 0 }] : [{ account: "6600", dr: 0, cr: 0 }, { account: "2130", dr: 0, cr: 0 }];
    setDraft({ type, date: DEMO_TODAY, ref: "", narration: "", lines: base });
  };
  const upd = (i: number, p: Partial<JLine>) => draft && setDraft({ ...draft, lines: draft.lines.map((l, j) => (j === i ? { ...l, ...p } : l)) });
  return (
    <>
      <Card
        pad={false}
        title="Manual vouchers"
        subtitle="Vouchers over ৳5 lakh by anyone but the owner, and every write-off, wait for owner approval before they post"
        actions={
          ["owner", "accountant"].includes(role) && (
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" onClick={() => start("JV")}><Plus size={14} /> Journal</Button>
              <Button size="sm" variant="secondary" onClick={() => start("DV")}>Debit voucher</Button>
              <Button size="sm" variant="secondary" onClick={() => start("CV")}>Credit voucher</Button>
              <Button size="sm" variant="secondary" onClick={() => start("CONTRA")}>Contra</Button>
            </div>
          )
        }
      >
        <Table
          rows={manual}
          rowKey={(j) => j.id}
          onRowClick={onOpen}
          empty="No manual vouchers yet. Everything else posts automatically."
          cols={[
            { key: "id", header: "Voucher", cell: (j) => <span className="font-mono text-xs">{j.id}</span> },
            { key: "d", header: "Date", cell: (j) => fmtDate(j.date) },
            { key: "t", header: "Type", cell: (j) => VTYPE[j.type] ?? j.type },
            { key: "n", header: "Narration", cell: (j) => <span className="block max-w-[320px] truncate text-xs">{j.narration}</span> },
            { key: "a", header: "Amount", align: "right", cell: (j) => tk(j.lines.reduce((a, l) => a + l.dr, 0)) },
            { key: "by", header: "By", cell: (j) => j.by },
            { key: "s", header: "Status", cell: (j) => <Badge tone={j.status === "posted" ? "ok" : j.status === "draft" ? "warn" : "danger"}>{j.status}</Badge> },
          ]}
        />
      </Card>
      {draft && (
        <Modal
          open
          wide
          onClose={() => setDraft(null)}
          title={VTYPE[draft.type]}
          footer={
            <>
              <span className={cn("mr-auto text-sm", Math.abs(tot.dr - tot.cr) > 0.5 ? "text-danger" : "text-ok")}>Dr {num(tot.dr)} · Cr {num(tot.cr)}{Math.abs(tot.dr - tot.cr) > 0.5 ? ` · difference ${num(tot.dr - tot.cr)}` : " · balanced"}</span>
              <Button variant="secondary" onClick={() => setDraft(null)}>Cancel</Button>
              <Button onClick={() => { if (!draft.narration.trim()) return onToast("Write a narration."); const r = db.postJournal({ date: draft.date, type: draft.type, ref: draft.ref || draft.type, narration: draft.narration, lines: draft.lines.filter((l) => l.dr || l.cr).map((l) => ({ ...l, dr: Number(l.dr) || 0, cr: Number(l.cr) || 0 })) }, { approvalOver: 500_000 }); onToast(r.msg); if (r.ok) setDraft(null); }}>Post</Button>
            </>
          }
        >
          <div className="mb-3 grid gap-3 sm:grid-cols-3">
            <Field label="Date"><Input type="date" value={draft.date} min={GO_LIVE} max={DEMO_TODAY} onChange={(e) => setDraft({ ...draft, date: e.target.value })} /></Field>
            <Field label="Reference"><Input value={draft.ref} onChange={(e) => setDraft({ ...draft, ref: e.target.value })} placeholder="Bill no., cheque no." /></Field>
            <Field label="Narration"><Input value={draft.narration} onChange={(e) => setDraft({ ...draft, narration: e.target.value })} /></Field>
          </div>
          <div className="space-y-2">
            {draft.lines.map((l, i) => (
              <div key={i} className="grid grid-cols-12 items-end gap-2 rounded-lg border border-line p-2">
                <Field label="Account" className="col-span-12 sm:col-span-4"><Select value={l.account} onChange={(e) => upd(i, { account: e.target.value })} options={COA.map((a) => ({ value: a.code, label: `${a.code} ${a.name}` }))} /></Field>
                {(l.account === "1210" || l.account === "2120" || l.account === "1220") ? (
                  <Field label="Party" className="col-span-12 sm:col-span-3"><Select value={l.party?.id ?? ""} onChange={(e) => upd(i, { party: { kind: l.account === "1210" ? "customer" : "supplier", id: e.target.value } })} options={[{ value: "", label: "Select" }, ...(l.account === "1210" ? db.customers : db.suppliers).map((p) => ({ value: p.id, label: p.name }))]} /></Field>
                ) : (
                  <Field label="Cost centre / branch" className="col-span-12 sm:col-span-3">
                    <div className="flex gap-1"><Select value={l.cc ?? ""} onChange={(e) => upd(i, { cc: e.target.value || undefined })} options={[{ value: "", label: "-" }, ...ccs]} /><Select value={l.branch ?? ""} onChange={(e) => upd(i, { branch: e.target.value || undefined })} options={[{ value: "", label: "-" }, ...branches]} /></div>
                  </Field>
                )}
                <Field label="Debit" className="col-span-5 sm:col-span-2"><Input type="number" value={l.dr || ""} onChange={(e) => upd(i, { dr: Number(e.target.value), cr: 0 })} /></Field>
                <Field label="Credit" className="col-span-5 sm:col-span-2"><Input type="number" value={l.cr || ""} onChange={(e) => upd(i, { cr: Number(e.target.value), dr: 0 })} /></Field>
                <button className="col-span-2 mb-2 justify-self-center text-muted hover:text-danger sm:col-span-1" onClick={() => setDraft({ ...draft, lines: draft.lines.filter((_, j) => j !== i) })} aria-label="Remove line"><Trash2 size={16} /></button>
              </div>
            ))}
            <Button size="sm" variant="secondary" onClick={() => setDraft({ ...draft, lines: [...draft.lines, { account: "6600", dr: 0, cr: 0 }] })}><Plus size={14} /> Add line</Button>
          </div>
        </Modal>
      )}
    </>
  );
}

function VoucherModal({ j, onClose }: { j: Journal; onClose: () => void }) {
  const db = useDb();
  const party = (l: JLine) => (l.party ? (l.party.kind === "customer" ? db.customers : db.suppliers).find((p) => p.id === l.party!.id)?.name : "");
  return (
    <Modal open wide onClose={onClose} title={`${j.id} · ${VTYPE[j.type] ?? j.type}`}>
      <PrintSheet>
        <DocHeader title={VTYPE[j.type] ?? `Journal (${j.type})`} no={j.id} date={j.date} />
        <div className="mb-2 text-[13px]">{j.narration}{j.ref ? ` · Ref ${j.ref}` : ""}</div>
        <table className="w-full border-collapse text-[13px]">
          <thead><tr className="border-b-2 border-black text-left"><th className="py-1">Account</th><th>Party / cost centre</th><th className="text-right">Debit</th><th className="text-right">Credit</th></tr></thead>
          <tbody>
            {j.lines.map((l, i) => (
              <tr key={i} className="border-b border-gray-300">
                <td className="py-1.5">{l.account} {acc(l.account)?.name}</td>
                <td className="text-xs">{party(l) || [l.cc, l.branch].filter(Boolean).join(" · ")}</td>
                <td className="text-right">{money(l.dr)}</td>
                <td className="text-right">{money(l.cr)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><td colSpan={2} className="py-1.5 font-semibold">Total</td><td className="text-right font-bold">{num(j.lines.reduce((a, l) => a + l.dr, 0))}</td><td className="text-right font-bold">{num(j.lines.reduce((a, l) => a + l.cr, 0))}</td></tr></tfoot>
        </table>
        <div className="mt-10 grid grid-cols-3 gap-6 text-center text-xs">
          <div className="border-t border-black pt-1">Prepared by {j.by ?? (j.system ? "system" : "")}</div>
          <div className="border-t border-black pt-1">Checked by</div>
          <div className="border-t border-black pt-1">Approved by</div>
        </div>
      </PrintSheet>
      <div className="no-print mt-2 flex items-center gap-1.5 text-xs text-muted"><Printer size={12} /> {j.system ? "Posted automatically from the source transaction." : `Status: ${j.status}`}</div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
function Books({ L, onOpen }: { L: Ledger; onOpen: (j: Journal) => void }) {
  const cash = COA.filter((a) => a.cash);
  const [code, setCode] = useState("1110");
  const [day, setDay] = useState(DEMO_TODAY);
  const days = 7;
  const from = addDays(day, -days + 1);
  const { opening, rows, closing } = accountLines(L, code, from, day);
  return (
    <Card
      pad={false}
      title={code === "1110" || code === "1150" ? "Cash book" : "Bank book"}
      subtitle={`${acc(code)?.name} · ${fmtDate(from)} to ${fmtDate(day)} · opening ${tk(opening)} · closing ${tk(closing)}`}
      actions={
        <>
          <Select value={code} onChange={(e) => setCode(e.target.value)} className="!h-8 !w-auto !py-0 text-xs" options={cash.map((a) => ({ value: a.code, label: a.name }))} />
          <Input type="date" value={day} max={DEMO_TODAY} min={GO_LIVE} onChange={(e) => setDay(e.target.value)} className="!h-8 !w-auto !py-0 text-xs" />
        </>
      }
    >
      <Table
        rows={rows}
        rowKey={(r) => `${r.j.id}-${r.l.dr}-${r.l.cr}`}
        onRowClick={(r) => onOpen(r.j)}
        pageSize={50}
        empty="No entries"
        cols={[
          { key: "d", header: "Date", cell: (r) => fmtDate(r.j.date) },
          { key: "v", header: "Voucher", cell: (r) => <span className="font-mono text-xs">{r.j.id}</span> },
          { key: "p", header: "Particulars", cell: (r) => <span className="block max-w-[340px] truncate text-xs">{r.j.narration}</span> },
          { key: "in", header: "Receipts", align: "right", cell: (r) => (r.l.dr ? <span className="text-ok">{num(r.l.dr)}</span> : "") },
          { key: "out", header: "Payments", align: "right", cell: (r) => (r.l.cr ? <span className="text-danger">{num(r.l.cr)}</span> : "") },
          { key: "b", header: "Balance", align: "right", cell: (r) => <b>{num(r.bal)}</b> },
        ]}
      />
    </Card>
  );
}

function TB({ L }: { L: Ledger }) {
  const [to, setTo] = useState(DEMO_TODAY);
  const rows = trialBalance(L, to);
  const dr = rows.filter((x) => x.bal > 0).reduce((a, x) => a + x.bal, 0);
  const cr = -rows.filter((x) => x.bal < 0).reduce((a, x) => a + x.bal, 0);
  return (
    <Card pad={false} title={`Trial balance as at ${fmtDate(to)}`} actions={<Input type="date" value={to} max={DEMO_TODAY} min={addDays(GO_LIVE, -1)} onChange={(e) => setTo(e.target.value)} className="!h-8 !w-auto !py-0 text-xs" />}>
      <table className="w-full text-sm">
        <thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><th className="px-5 py-2">Code</th><th>Account</th><th className="text-right">Debit</th><th className="px-5 text-right">Credit</th></tr></thead>
        <tbody className="num">
          {rows.map((x) => (
            <tr key={x.a.code} className="border-b border-line/60"><td className="px-5 py-1.5 font-mono text-xs">{x.a.code}</td><td className="text-ink">{x.a.name}</td><td className="text-right">{x.bal > 0 ? num(x.bal) : ""}</td><td className="px-5 text-right">{x.bal < 0 ? num(-x.bal) : ""}</td></tr>
          ))}
        </tbody>
        <tfoot><tr className="border-t-2 border-ink font-semibold"><td colSpan={2} className="px-5 py-2">Total {Math.abs(dr - cr) < 2 ? <Badge tone="ok">Balanced</Badge> : <Badge tone="danger">Out of balance</Badge>}</td><td className="text-right">{num(dr)}</td><td className="px-5 text-right">{num(cr)}</td></tr></tfoot>
      </table>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
function Statements({ L }: { L: Ledger }) {
  const [period, setPeriod] = useState<"mtd" | "last" | "golive">("golive");
  const m0 = DEMO_TODAY.slice(0, 8) + "01";
  const lastFrom = addDays(m0, -1).slice(0, 8) + "01";
  const [from, to] = period === "mtd" ? [m0, DEMO_TODAY] : period === "last" ? [lastFrom, addDays(m0, -1)] : [GO_LIVE, DEMO_TODAY];
  const p = pnl(L, from, to);
  const bs = balanceSheet(L);
  const cf = cashFlow(L, from, to);
  const row = (label: string, v: number, strong?: boolean, indent?: boolean) => (
    <div className={cn("flex justify-between border-b border-line/60 py-1.5 text-sm", strong && "font-semibold text-ink", indent && "pl-4 text-ink-2")}><span>{label}</span><span className={cn("num", v < 0 && "text-danger")}>{v < 0 ? `(${num(-v)})` : num(v)}</span></div>
  );
  const lines = (codes: string[]) => codes.map((c) => ({ c, v: p.m.get(c) ?? 0 })).filter((x) => x.v);
  return (
    <div className="space-y-4">
      <div className="flex gap-1.5">{(["golive", "mtd", "last"] as const).map((k) => <Button key={k} size="sm" variant={period === k ? "primary" : "secondary"} onClick={() => setPeriod(k)}>{k === "golive" ? "Since go-live" : k === "mtd" ? "This month" : "Last month"}</Button>)}</div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title={`Profit & loss · ${fmtDate(from)} – ${fmtDate(to)}`}>
          {row("Revenue", p.revenue, true)}
          {lines(["4100", "4150", "4200", "4300"]).map((x) => row(acc(x.c)!.name, x.v, false, true))}
          {row("Cost of goods sold (material)", -p.cogs, false, true)}
          {row("Gross profit", p.gross, true)}
          {row("Production overheads", -p.prodOh, false, true)}
          {row("Selling & distribution", -p.selling, false, true)}
          {row("Administrative (incl. depreciation)", -p.admin, false, true)}
          {row("Other income", p.other, false, true)}
          {row("Operating profit", p.ebit, true)}
          {row("Finance cost", -p.finance, false, true)}
          {row("Profit before tax", p.pbt, true)}
          {row("Income tax", -p.tax, false, true)}
          {row("Profit after tax", p.pat, true)}
          <div className="mt-2 text-[11px] text-muted">Inventory is carried at material cost (paddy less by-product credit); conversion costs are charged as period overheads.</div>
        </Card>
        <Card title={`Balance sheet as at ${fmtDate(DEMO_TODAY)}`}>
          {bs.assets.map((g) => g.rows.length > 0 && (<div key={g.g}>{row(g.g, g.rows.reduce((a, r) => a + r.v, 0), true)}{g.rows.map((r) => row(r.a.name, r.v, false, true))}</div>))}
          {row("Total assets", bs.totalA, true)}
          <div className="h-3" />
          {bs.liabs.map((g) => g.rows.length > 0 && (<div key={g.g}>{row(g.g, g.rows.reduce((a, r) => a + r.v, 0), true)}{g.rows.map((r) => row(r.a.name, r.v, false, true))}</div>))}
          {row("Equity", bs.equity, true)}
          {row("Share capital", bs.capital, false, true)}
          {row("Retained earnings b/f", bs.re, false, true)}
          {row("Profit since go-live", bs.profit, false, true)}
          {row("Total liabilities & equity", bs.totalL + bs.equity, true)}
          <div className="mt-2">{Math.abs(bs.totalA - bs.totalL - bs.equity) < 2 ? <Badge tone="ok">Balances</Badge> : <Badge tone="danger">Out by {tk(bs.totalA - bs.totalL - bs.equity)}</Badge>}</div>
        </Card>
      </div>
      <Card title={`Cash flow statement (direct method) · ${fmtDate(from)} – ${fmtDate(to)}`}>
        {row("Opening cash & bank", cf.open, true)}
        {(["Operating", "Investing", "Financing"] as const).map((sec) => {
          const ls = cf.lines.filter((l) => l.section === sec);
          if (!ls.length) return null;
          return <div key={sec}>{row(`${sec} activities`, ls.reduce((a, l) => a + l.v, 0), true)}{ls.map((l) => row(l.k, l.v, false, true))}</div>;
        })}
        {row("Net change in cash", cf.net, true)}
        {row("Closing cash & bank", cf.close, true)}
      </Card>
    </div>
  );
}

function Segments({ L }: { L: Ledger }) {
  const db = useDb();
  const from = GO_LIVE;
  const br = segmentPnl(L, from, DEMO_TODAY, "branch");
  const cc = segmentPnl(L, from, DEMO_TODAY, "cc");
  const bName = (k: string) => db.setup.branches.find((b) => b.id === k)?.name ?? k;
  const dept = (k: string) => db.setup.departments.find((d) => d.costCentre === k);
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card pad={false} title="Branch-wise profit & loss (since go-live)" subtitle="Head office books dealer sales and finance; the factory books production; the depot books retail & institutional sales">
        <Table rows={[...br].map(([k, v]) => ({ k, ...v }))} rowKey={(r) => r.k} cols={[{ key: "b", header: "Branch", cell: (r) => bName(r.k) }, { key: "i", header: "Income", align: "right", cell: (r) => tk(r.income) }, { key: "e", header: "Expense", align: "right", cell: (r) => tk(r.expense) }, { key: "n", header: "Result", align: "right", cell: (r) => <b className={r.income - r.expense >= 0 ? "text-ok" : "text-danger"}>{tk(r.income - r.expense)}</b> }]} />
      </Card>
      <Card pad={false} title="Cost-centre & department accounting" subtitle="Direct expenses posted to each department's cost centre">
        <Table
          rows={[...cc].filter(([, v]) => v.expense || v.income).map(([k, v]) => ({ k, ...v }))}
          rowKey={(r) => r.k}
          cols={[
            { key: "c", header: "Cost centre", cell: (r) => <div><span className="font-mono text-xs">{r.k}</span><div className="text-[11px] font-normal text-muted">{dept(r.k)?.name ?? "-"}</div></div> },
            { key: "u", header: "Business unit", cell: (r) => <span className="text-xs">{db.setup.units.find((u) => u.id === dept(r.k)?.unitId)?.name ?? "-"}</span> },
            { key: "e", header: "Expenses", align: "right", cell: (r) => tk(r.expense) },
            { key: "i", header: "Income", align: "right", cell: (r) => (r.income ? tk(r.income) : "-") },
          ]}
        />
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
function Closing({ L, onToast }: { L: Ledger; onToast: (m: string) => void }) {
  const db = useDb();
  const role = useUi((s) => s.role);
  const months = db.setup.periods.filter((p) => p.month >= GO_LIVE.slice(0, 7) && p.month <= DEMO_TODAY.slice(0, 7));
  const check = (m: string) => {
    const counted = db.stockCounts.some((c) => c.date.startsWith(m));
    const recon = (db.bankRecon.reconciledThrough ?? "") >= addDays(`${m}-28`, 7).slice(0, 8) + "01" || db.closings.some((c) => c.period === m);
    const drafts = db.journals.filter((j) => j.status === "draft" && j.date.startsWith(m)).length;
    const pendingAdj = db.adjustments.filter((a) => a.status === "pending" && a.date.startsWith(m)).length;
    return [
      { label: "Depreciation posted", ok: L.journals.some((j) => j.type === "DEP" && j.ref === m) },
      { label: "Bank reconciled", ok: recon },
      { label: "Physical stock count done", ok: counted },
      { label: "No draft vouchers", ok: drafts === 0 },
      { label: "Stock adjustments decided", ok: pendingAdj === 0 },
    ];
  };
  const fyP = pnl(L, FY_START, DEMO_TODAY);
  return (
    <div className="space-y-4">
      <Card pad={false} title="Monthly period closing" subtitle="A closed period takes no more postings. Close after the checklist is complete.">
        <Table
          rows={months}
          rowKey={(p) => p.month}
          cols={[
            { key: "m", header: "Period", cell: (p) => p.month },
            { key: "s", header: "Status", cell: (p) => <Badge tone={p.status === "closed" ? "neutral" : p.status === "soft_closed" ? "warn" : "ok"}>{p.status === "soft_closed" ? "Soft-closed" : p.status}</Badge> },
            { key: "c", header: "Checklist", cell: (p) => <div className="flex flex-wrap gap-1">{check(p.month).map((c) => <Badge key={c.label} tone={c.ok ? "ok" : "warn"}>{c.label}</Badge>)}</div> },
            { key: "p", header: "Profit after tax", align: "right", cell: (p) => tk(pnl(L, `${p.month}-01`, `${p.month}-31`).pat) },
            { key: "x", header: "", cell: (p) => (p.status !== "closed" && p.month < DEMO_TODAY.slice(0, 7) && (role === "owner" || role === "accountant") ? <Button size="sm" onClick={() => { const r = db.closePeriod(p.month); onToast(r.msg); }}><Lock size={13} /> Close</Button> : db.closings.find((c) => c.period === p.month) ? <span className="text-xs text-muted">Closed by {db.closings.find((c) => c.period === p.month)!.by}</span> : null) },
          ]}
        />
      </Card>
      <Card title={`Financial year closing · ${FY_LABEL}`}>
        <KV
          items={[
            ["Year runs", `${fmtDate(FY_START)} – 30 Jun ${Number(FY_START.slice(0, 4)) + 1}`],
            ["Profit after tax in the books so far", tk(fyP.pat)],
            ["Year-end closing entry", "Transfers every income and expense balance to retained earnings and opens next year's books with balance-sheet balances only"],
            ["Available from", "1 Jul 2027, after June is closed and the auditor's adjustments are posted"],
            ["FY 2025-26", "Closed; audited balances were brought in as opening balances at go-live"],
          ]}
        />
      </Card>
    </div>
  );
}
