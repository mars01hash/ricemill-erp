"use client";

import { LogIn, LogOut, ShieldAlert } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { AlertList, ArrivalModal, CctvWall, ExitScanModal, STATUS_LABEL, STATUS_TONE, VisitModal } from "@/components/gate-ui";
import { Badge, Button, Card, PageHeader, Stat, Table, Toast } from "@/components/ui";
import { DEMO_TODAY } from "@/lib/config";
import { PURPOSE, fmtMin, hhmm, minutesBetween, nowStamp, passBlocker, turnaround, visitAlerts } from "@/lib/gate";
import { useT } from "@/lib/i18n";
import { useDb, useUi } from "@/lib/store";
import { addDays, cn } from "@/lib/util";

export default function SecurityPage() {
  const t = useT();
  const db = useDb();
  const role = useUi((s) => s.role);
  const [arrive, setArrive] = useState(false);
  const [exit, setExit] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);
  const now = nowStamp();

  const d = useMemo(() => {
    const today = db.gateVisits.filter((v) => v.arrivedAt.startsWith(DEMO_TODAY));
    const waiting = db.gateVisits.filter((v) => v.status === "waiting");
    const inside = db.gateVisits.filter((v) => v.status === "inside");
    const recent = db.gateVisits.filter((v) => v.arrivedAt >= `${DEMO_TODAY.slice(0, 8)}01` || v.status === "inside" || v.status === "waiting");
    const alerts = recent
      .map((v) => ({ v, a: visitAlerts(v, db.truckTares, now) }))
      .filter((x) => x.a.length && (x.v.status !== "exited" || x.v.arrivedAt.startsWith(DEMO_TODAY)));
    const turns = db.gateVisits.filter((v) => v.outAt && v.outAt >= addDays(DEMO_TODAY, -6)).map(turnaround).filter((x): x is number => x != null);
    return { today, waiting, inside, alerts, avgTurn: turns.length ? Math.round(turns.reduce((a, b) => a + b, 0) / turns.length) : 0 };
  }, [db.gateVisits, db.truckTares, now]);
  const canGate = ["owner", "manager", "gate", "security"].includes(role);

  return (
    <div>
      <PageHeader
        title={t("Security Desk")}
        actions={
          canGate && (
            <>
              <Button variant="secondary" onClick={() => setExit(true)}><LogOut size={15} /> Exit scan</Button>
              <Button onClick={() => setArrive(true)}><LogIn size={15} /> Vehicle arrival</Button>
            </>
          )
        }
      />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Inside now" value={d.inside.length} sub={`${d.inside.filter((v) => v.gatePass).length} with gate pass`} />
        <Stat label="Waiting at gate" value={d.waiting.length} sub={d.waiting.length ? `Longest ${fmtMin(Math.max(...d.waiting.map((v) => minutesBetween(v.arrivedAt, now))))}` : "Queue clear"} />
        <Stat label="In today" value={d.today.filter((v) => v.inAt).length} sub={`${d.today.filter((v) => v.status === "denied").length} denied`} />
        <Stat label="Out today" value={d.today.filter((v) => v.status === "exited").length} />
        <Stat label="Avg turnaround (7 days)" value={d.avgTurn ? fmtMin(d.avgTurn) : "-"} sub="Let in to exit" />
      </div>

      <div className="mb-4 grid gap-4 xl:grid-cols-5">
        <Card title={`Alerts (${d.alerts.length})`} className="xl:col-span-2" actions={d.alerts.some((x) => x.a.some((a) => a.level === "danger")) && <ShieldAlert size={18} className="text-danger" />}>
          {d.alerts.length ? (
            <ul className="max-h-80 space-y-3 overflow-y-auto pr-1">
              {d.alerts.map(({ v, a }) => (
                <li key={v.id}>
                  <button className="mb-1 text-left text-sm font-semibold text-ink hover:text-brand" onClick={() => setOpen(v.id)}>
                    {v.vehicleNo} <span className="font-normal text-muted">· {PURPOSE[v.purpose].label} · {STATUS_LABEL[v.status]}</span>
                  </button>
                  <AlertList alerts={a} />
                </li>
              ))}
            </ul>
          ) : (
            <div className="text-sm text-muted">No alerts.</div>
          )}
        </Card>
        <Card title="CCTV" subtitle="Simulated feeds. Live cameras connect through the recorder (NVR) in Phase 2." className="xl:col-span-3">
          <CctvWall compact />
        </Card>
      </div>

      <div className="mb-4 grid gap-4 xl:grid-cols-2">
        <Card pad={false} title={`Waiting queue (${d.waiting.length})`}>
          <Table
            rows={d.waiting}
            rowKey={(v) => v.id}
            onRowClick={(v) => setOpen(v.id)}
            empty="No vehicles waiting"
            cols={[
              { key: "p", header: "Vehicle", cell: (v) => <div>{v.vehicleNo}<div className="text-[11px] font-normal text-muted">{v.driver.name}</div></div> },
              { key: "pu", header: "Purpose", cell: (v) => <div className="max-w-[180px] truncate">{PURPOSE[v.purpose].label}<div className="truncate text-[11px] text-muted">{v.party}</div></div> },
              { key: "a", header: "Arrived", cell: (v) => hhmm(v.arrivedAt) },
              { key: "w", header: "Waiting", align: "right", cell: (v) => { const m = minutesBetween(v.arrivedAt, now); return <span className={m > 45 ? "text-warn" : ""}>{fmtMin(m)}</span>; } },
              { key: "f", header: "", cell: (v) => (visitAlerts(v, db.truckTares, now).some((a) => a.level === "danger") ? <Badge tone="danger">Check</Badge> : null) },
              {
                key: "x",
                header: "",
                cell: (v) =>
                  canGate && (
                    <div className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                      <Button size="sm" variant="ghost" onClick={() => { db.denyVehicle(v.id, "Denied by security"); setToast(`${v.vehicleNo} denied.`); }}>Deny</Button>
                      <Button size="sm" disabled={!!db.truckTares.find((x) => x.truckNo === v.vehicleNo)?.blocked} onClick={() => { db.admitVehicle(v.id); setToast(`${v.vehicleNo} let in.`); }}>Let in</Button>
                    </div>
                  ),
              },
            ]}
          />
        </Card>
        <Card pad={false} title={`Inside the factory (${d.inside.length})`}>
          <Table
            rows={d.inside}
            rowKey={(v) => v.id}
            onRowClick={(v) => setOpen(v.id)}
            empty="No vehicles inside"
            cols={[
              { key: "p", header: "Vehicle", cell: (v) => <div>{v.vehicleNo}<div className="text-[11px] font-normal text-muted">{PURPOSE[v.purpose].label}</div></div> },
              { key: "in", header: "In at", cell: (v) => hhmm(v.inAt) },
              { key: "t", header: "Inside", align: "right", cell: (v) => { const m = minutesBetween(v.inAt!, now); return <span className={m > 180 ? "text-warn" : ""}>{fmtMin(m)}</span>; } },
              {
                key: "s",
                header: "Next step",
                cell: (v) => {
                  const b = passBlocker(v);
                  return v.gatePass ? <Badge tone="ok">Pass {v.gatePass.no}</Badge> : <span className={cn("text-xs", b ? "text-muted" : "text-ok")}>{b ?? "Ready for gate pass"}</span>;
                },
              },
            ]}
          />
        </Card>
      </div>

      <Card pad={false} title="Today's movement log">
        <Table
          rows={d.today}
          rowKey={(v) => v.id}
          onRowClick={(v) => setOpen(v.id)}
          cols={[
            { key: "id", header: "Visit", cell: (v) => v.id },
            { key: "p", header: "Vehicle", cell: (v) => v.vehicleNo },
            { key: "pu", header: "Purpose", cell: (v) => PURPOSE[v.purpose].label },
            { key: "pa", header: "Party", cell: (v) => <span className="block max-w-[220px] truncate">{v.party}</span> },
            { key: "a", header: "Arrived", cell: (v) => hhmm(v.arrivedAt) },
            { key: "i", header: "In", cell: (v) => hhmm(v.inAt) },
            { key: "o", header: "Out", cell: (v) => hhmm(v.outAt) },
            { key: "g", header: "Gate pass", cell: (v) => <span className="font-mono text-xs">{v.gatePass?.no ?? "-"}</span> },
            { key: "s", header: "Status", cell: (v) => <Badge tone={STATUS_TONE[v.status]}>{STATUS_LABEL[v.status]}</Badge> },
          ]}
        />
      </Card>

      {arrive && <ArrivalModal onClose={() => setArrive(false)} onDone={(m, id) => { setArrive(false); setToast(m); setOpen(id); }} />}
      {exit && <ExitScanModal onClose={() => setExit(false)} onToast={setToast} />}
      {open && <VisitModal id={open} onClose={() => setOpen(null)} onToast={setToast} />}
      <Toast msg={toast} onDone={clearToast} />
    </div>
  );
}

