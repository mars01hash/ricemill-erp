"use client";

import { BadgeCheck, Check, Smartphone, X } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, PageHeader, Table, Toast } from "@/components/ui";
import { exposure } from "@/lib/calc";
import { useT } from "@/lib/i18n";
import { ROLES } from "@/lib/nav";
import { useDb, useUi } from "@/lib/store";
import { fmtDate, tk } from "@/lib/util";

const KIND: Record<string, string> = { credit_limit: "Credit limit", discount: "Discount", purchase: "Purchase", payment: "Payment / dadon" };

export default function ApprovalsPage() {
  const db = useDb();
  const t = useT();
  const role = useUi((s) => s.role);
  const [toast, setToast] = useState<string | null>(null);
  const pending = db.approvals.filter((a) => a.status === "pending");
  const done = db.approvals.filter((a) => a.status !== "pending");
  const canDecide = role === "owner";

  return (
    <div>
      <PageHeader title={t("Approvals")} subtitle="Orders over credit limit, discounts, large purchases and dadon come here. The owner approves from anywhere, even a phone." />
      <div className="grid gap-5 lg:grid-cols-5">
        <div className="space-y-3 lg:col-span-3">
          <h2 className="text-sm font-semibold text-ink">{t("Pending approvals")} ({pending.length})</h2>
          {pending.length === 0 && <Card><div className="flex items-center gap-2 text-sm text-muted"><BadgeCheck className="text-ok" size={18} /> Nothing waiting. All clear.</div></Card>}
          {pending.map((a) => {
            const order = db.orders.find((o) => o.id === a.refId);
            const c = order ? db.customers.find((x) => x.id === order.customerId) : undefined;
            return (
              <div key={a.id} className="rounded-xl border border-danger/30 bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <Badge tone="danger">{KIND[a.kind]}</Badge>
                    <div className="mt-1.5 font-semibold text-ink">{a.title}</div>
                    <div className="text-sm text-muted">{a.detail}</div>
                    <div className="mt-1 text-xs text-muted">
                      {a.id} · {a.refId} · requested by {ROLES.find((r) => r.id === a.requestedBy)?.label} · {fmtDate(a.date)}
                    </div>
                  </div>
                  <div className="num text-right text-xl font-bold text-ink">{tk(a.amount)}</div>
                </div>
                {c && (
                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-card-2 p-2.5 text-xs">
                    <div><div className="text-muted">Credit limit</div><b className="num">{tk(c.creditLimit)}</b></div>
                    <div><div className="text-muted">Current dues</div><b className="num">{tk(c.receivable)}</b></div>
                    <div><div className="text-muted">After this order</div><b className="num text-danger">{tk(exposure(db, c) + a.amount)}</b></div>
                  </div>
                )}
                <div className="mt-3 flex gap-2">
                  <Button disabled={!canDecide} onClick={() => { db.decideApproval(a.id, true); setToast(`${a.title}: approved. Requester notified.`); }}>
                    <Check size={15} /> {t("Approve")}
                  </Button>
                  <Button variant="secondary" disabled={!canDecide} onClick={() => { db.decideApproval(a.id, false); setToast(`${a.title}: rejected.`); }}>
                    <X size={15} /> {t("Reject")}
                  </Button>
                  {!canDecide && <span className="self-center text-xs text-muted">Only the Owner can decide. Switch role to Owner.</span>}
                </div>
              </div>
            );
          })}
        </div>
        <div className="lg:col-span-2">
          <h2 className="mb-3 text-sm font-semibold text-ink">On the owner&apos;s phone</h2>
          <div className="mx-auto w-[270px] rounded-[2.2rem] border-[10px] border-[#1d2420] bg-[#1d2420] shadow-xl">
            <div className="overflow-hidden rounded-[1.6rem] bg-bg">
              <div className="flex items-center justify-between bg-brand px-4 py-2 text-[11px] text-white dark:text-black">
                <span>9:41</span>
                <span className="flex items-center gap-1"><Smartphone size={11} /> DhanERP</span>
              </div>
              <div className="space-y-2 p-3">
                {pending.slice(0, 3).map((a) => (
                  <div key={a.id} className="rounded-xl bg-card p-2.5 shadow-sm">
                    <div className="text-[11px] font-semibold text-danger">Approval needed</div>
                    <div className="text-xs font-medium text-ink">{a.title}</div>
                    <div className="num text-xs text-muted">{tk(a.amount)}</div>
                    <div className="mt-2 grid grid-cols-2 gap-1.5">
                      <button className="rounded-md bg-brand py-1 text-[11px] font-semibold text-white dark:text-black" onClick={() => { db.decideApproval(a.id, true); setToast("Approved from phone."); }}>Approve</button>
                      <button className="rounded-md border border-line py-1 text-[11px] text-ink" onClick={() => { db.decideApproval(a.id, false); setToast("Rejected from phone."); }}>Reject</button>
                    </div>
                  </div>
                ))}
                {pending.length === 0 && <div className="py-10 text-center text-xs text-muted">No pending approvals</div>}
                <div className="rounded-xl bg-gold-soft p-2.5 text-[11px] text-ink">
                  <b>Daily summary 9:00 pm</b>
                  <br />Paddy, production, sales, cash and alerts by SMS every night.
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <Card title="Decision history" className="mt-5" pad={false}>
        <Table
          rows={done}
          rowKey={(a) => a.id}
          cols={[
            { key: "id", header: "ID", cell: (a) => a.id },
            { key: "k", header: "Type", cell: (a) => KIND[a.kind] },
            { key: "t", header: "Request", cell: (a) => a.title },
            { key: "a", header: "Amount", align: "right", cell: (a) => tk(a.amount) },
            { key: "s", header: "Decision", cell: (a) => <Badge tone={a.status === "approved" ? "ok" : "danger"}>{a.status}</Badge> },
            { key: "d", header: "Decided", cell: (a) => (a.decidedAt ? fmtDate(a.decidedAt) : "") },
          ]}
        />
      </Card>
      <Toast msg={toast} onDone={() => setToast(null)} />
    </div>
  );
}
