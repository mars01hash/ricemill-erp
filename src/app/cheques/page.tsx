"use client";

import { AlertOctagon, ArrowDownLeft, ArrowUpRight, Clock } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { Badge, Button, Card, PageHeader, Pagination, Stat, Tabs, Toast, usePagination } from "@/components/ui";
import { DEMO_TODAY } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { useDb } from "@/lib/store";
import type { Cheque } from "@/lib/types";
import { addDays, cn, daysBetween, fmtDate, fmtDay, tk, tkShort } from "@/lib/util";

type Kind = Cheque["kind"];
type Status = Cheque["status"];

const STATUS_TONE: Record<Status, "neutral" | "info" | "ok" | "danger"> = {
  pending: "neutral",
  deposited: "info",
  cleared: "ok",
  bounced: "danger",
};
const STATUS_LABEL: Record<Status, string> = { pending: "Pending", deposited: "Deposited", cleared: "Cleared", bounced: "Bounced" };
const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const weekEnd = addDays(DEMO_TODAY, 6);
const open = (c: Cheque) => c.status === "pending" || c.status === "deposited";
const sum = (xs: Cheque[]) => xs.reduce((a, c) => a + c.amount, 0);

export default function ChequesPage() {
  const t = useT();
  const cheques = useDb((s) => s.cheques);
  const setChequeStatus = useDb((s) => s.setChequeStatus);
  const [tab, setTab] = useState<Kind>("received");
  const [filter, setFilter] = useState<Status | "all">("all");
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);


  const stats = useMemo(() => {
    const dueWeek = cheques.filter((c) => open(c) && c.dueDate <= weekEnd);
    return {
      inWeek: dueWeek.filter((c) => c.kind === "received"),
      outWeek: dueWeek.filter((c) => c.kind === "issued"),
      bounced: cheques.filter((c) => c.status === "bounced"),
      pdc: cheques.filter((c) => c.kind === "received" && c.status === "pending" && c.dueDate > DEMO_TODAY),
    };
  }, [cheques]);

  const calendar = useMemo(() => {
    const days: { date: string; items: Cheque[] }[] = [];
    for (let i = 0; i < 14; i++) {
      const d = addDays(DEMO_TODAY, i);
      days.push({ date: d, items: cheques.filter((c) => c.dueDate === d && open(c)) });
    }
    return days;
  }, [cheques]);
  const overdueOpen = useMemo(() => cheques.filter((c) => open(c) && c.dueDate < DEMO_TODAY), [cheques]);

  const list = useMemo(
    () =>
      cheques
        .filter((c) => c.kind === tab && (filter === "all" || c.status === filter))
        .sort((a, b) => (a.status === "bounced" ? -1 : 0) - (b.status === "bounced" ? -1 : 0) || b.dueDate.localeCompare(a.dueDate)),
    [cheques, tab, filter],
  );
  const chequePager = usePagination(list);

  const act = (c: Cheque, s: Status) => {
    setChequeStatus(c.id, s);
    setToast(`Cheque ${c.chequeNo} (${c.partyName}) marked ${STATUS_LABEL[s].toLowerCase()}${s === "cleared" && c.kind === "received" ? `; ${tk(c.amount)} credited to bank` : ""}`);
  };

  return (
    <div>
      <PageHeader title={t("Cheque Register")} subtitle={t("Received and issued cheques, PDCs and clearing")} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t("Cheques due this week")} value={tkShort(sum(stats.inWeek))} sub={`${stats.inWeek.length} to receive · till ${fmtDay(weekEnd)}`} icon={<ArrowDownLeft size={16} />} tone="ok" />
        <Stat label={t("Issued, due this week")} value={tkShort(sum(stats.outWeek))} sub={`${stats.outWeek.length} cheques · keep bank funded`} icon={<ArrowUpRight size={16} />} tone="warn" />
        <Stat label={t("PDCs in hand")} value={tkShort(sum(stats.pdc))} sub={`${stats.pdc.length} post-dated cheques`} icon={<Clock size={16} />} tone="info" />
        <Stat label={t("Bounced")} value={tkShort(sum(stats.bounced))} sub={`${stats.bounced.length} cheques to follow up`} icon={<AlertOctagon size={16} />} tone="danger" />
      </div>

      {stats.bounced.length > 0 && (
        <div className="mb-5 rounded-xl border border-danger/40 bg-danger-soft p-4">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-danger">
            <AlertOctagon size={16} /> {t("Bounced cheques")}: {tk(sum(stats.bounced))}
          </div>
          <ul className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {stats.bounced.map((c) => (
              <li key={c.id} className="flex justify-between gap-2 rounded-lg bg-card px-3 py-2">
                <span className="min-w-0">
                  <span className="block truncate font-medium text-ink">{c.partyName}</span>
                  <span className="text-xs text-muted">{c.bank} · #{c.chequeNo} · {fmtDate(c.dueDate)}</span>
                </span>
                <span className="num font-semibold text-danger">{tk(c.amount)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title={<span className="flex items-center gap-2">{t("Next 14 days")}</span>} className="lg:order-2">
          {overdueOpen.length > 0 && (
            <div className="mb-3 rounded-lg bg-warn-soft px-3 py-2 text-xs text-warn">
              {overdueOpen.length} open cheque(s) past due date: {tk(sum(overdueOpen))}
            </div>
          )}
          <ol className="space-y-1">
            {calendar.map(({ date, items }) => {
              const dow = new Date(date + "T00:00:00Z").getUTCDay();
              const isToday = date === DEMO_TODAY;
              return (
                <li key={date} className={cn("flex gap-3 rounded-lg px-2 py-1.5", isToday && "bg-brand-soft", !items.length && "opacity-60")}>
                  <div className="w-12 shrink-0 text-center">
                    <div className={cn("text-[11px] uppercase", dow === 5 ? "text-danger" : "text-muted")}>{WEEKDAY[dow]}</div>
                    <div className="num text-sm font-semibold text-ink">{fmtDay(date)}</div>
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    {items.length === 0 && <div className="pt-1.5 text-xs text-muted">{dow === 5 ? "Friday: banks closed" : "No cheques"}</div>}
                    {items.map((c) => (
                      <div key={c.id} className="flex items-center justify-between gap-2 text-sm">
                        <span className="flex min-w-0 items-center gap-1.5">
                          {c.kind === "received" ? <ArrowDownLeft size={14} className="shrink-0 text-ok" /> : <ArrowUpRight size={14} className="shrink-0 text-warn" />}
                          <span className="truncate text-ink">{c.partyName}</span>
                        </span>
                        <span className={cn("num shrink-0 font-medium", c.kind === "received" ? "text-ok" : "text-warn")}>{tkShort(c.amount)}</span>
                      </div>
                    ))}
                  </div>
                </li>
              );
            })}
          </ol>
        </Card>

        <Card pad={false} className="lg:col-span-2 lg:order-1">
          <div className="px-4 pt-3">
            <Tabs<Kind>
              value={tab}
              onChange={setTab}
              tabs={[
                { id: "received", label: `${t("Received")} (${cheques.filter((c) => c.kind === "received").length})` },
                { id: "issued", label: `${t("Issued")} (${cheques.filter((c) => c.kind === "issued").length})` },
              ]}
            />
            <div className="mb-3 flex flex-wrap gap-1.5">
              {(["all", "pending", "deposited", "cleared", "bounced"] as const).map((s) => (
                <button key={s} onClick={() => setFilter(s)} className={cn("rounded-full border px-2.5 py-1 text-xs font-medium", filter === s ? "border-brand bg-brand-soft text-brand" : "border-line text-muted hover:text-ink")}>
                  {s === "all" ? "All" : STATUS_LABEL[s]}
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-max text-sm">
              <thead>
                <tr className="border-y border-line text-left text-xs uppercase tracking-wide text-muted">
                  <th className="px-3 py-2 font-medium">{t("Cheque")}</th>
                  <th className="px-3 py-2 font-medium">{tab === "received" ? t("From") : t("Pay to")}</th>
                  <th className="px-3 py-2 font-medium">{t("Issued")}</th>
                  <th className="px-3 py-2 font-medium">{t("Due")}</th>
                  <th className="px-3 py-2 text-right font-medium">{t("Amount")}</th>
                  <th className="px-3 py-2 font-medium">{t("Status")}</th>
                  <th className="px-3 py-2 font-medium" />
                </tr>
              </thead>
              <tbody>
                {list.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-3 py-8 text-center text-muted">No cheques</td>
                  </tr>
                )}
                {chequePager.rows.map((c) => {
                  const days = daysBetween(DEMO_TODAY, c.dueDate);
                  const bounced = c.status === "bounced";
                  return (
                    <tr key={c.id} className={cn("border-b border-line/70 last:border-0", bounced && "bg-danger-soft")}>
                      <td className="px-3 py-2.5">
                        <div className="num font-mono text-xs text-ink">#{c.chequeNo}</div>
                        <div className="text-xs text-muted">{c.bank}</div>
                      </td>
                      <td className={cn("px-3 py-2.5 font-medium", bounced ? "text-danger" : "text-ink")}>{c.partyName}</td>
                      <td className="num px-3 py-2.5 text-muted">{fmtDate(c.issueDate)}</td>
                      <td className="num px-3 py-2.5">
                        <div className="text-ink">{fmtDate(c.dueDate)}</div>
                        {(c.status === "pending" || c.status === "deposited") && (
                          <div className={cn("text-[11px]", days < 0 ? "text-warn" : days <= 6 ? "text-gold" : "text-muted")}>
                            {days === 0 ? "Due today" : days > 0 ? `in ${days} day${days > 1 ? "s" : ""}${days > 0 && c.kind === "received" && c.status === "pending" ? " · PDC" : ""}` : `${-days} days past due`}
                          </div>
                        )}
                      </td>
                      <td className={cn("num px-3 py-2.5 text-right font-semibold", bounced ? "text-danger" : "text-ink")}>{tk(c.amount)}</td>
                      <td className="px-3 py-2.5">
                        <Badge tone={STATUS_TONE[c.status]}>{STATUS_LABEL[c.status]}</Badge>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex justify-end gap-1.5">
                          {c.status === "pending" && c.kind === "received" && (
                            <Button size="sm" variant="secondary" onClick={() => act(c, "deposited")} disabled={c.dueDate > DEMO_TODAY} title={c.dueDate > DEMO_TODAY ? "Post-dated: deposit on or after due date" : "Deposit to bank"}>
                              Deposit
                            </Button>
                          )}
                          {(c.status === "deposited" || (c.status === "pending" && c.kind === "issued")) && (
                            <>
                              <Button size="sm" variant="secondary" onClick={() => act(c, "cleared")}>Cleared</Button>
                              <Button size="sm" variant="ghost" className="text-danger" onClick={() => act(c, "bounced")}>Bounced</Button>
                            </>
                          )}
                          {c.status === "bounced" && (
                            <Button size="sm" variant="ghost" onClick={() => act(c, "pending")}>Re-present</Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination pager={chequePager} noun="cheques" />
          <div className="flex justify-between border-t border-line px-4 py-2.5 text-sm">
            <span className="text-muted">{list.length} cheques</span>
            <span className="num font-semibold text-ink">{tk(sum(list))}</span>
          </div>
        </Card>
      </div>
      <Toast msg={toast} onDone={clearToast} />
    </div>
  );
}
