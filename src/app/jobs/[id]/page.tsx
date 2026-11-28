"use client";

import { use, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import {
  formatInr,
  formatShortDate,
  formatTimeAgo,
  JOB_STATE_LABELS,
  useAnchorState,
} from "@/components/useAnchorState";
import { JobLifecycleState } from "@/lib/types/domain";
import { ArrowLeft, CheckCircle2, PackageCheck, Truck } from "lucide-react";

export default function JobDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { state, meta, refresh } = useAnchorState();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [receivedQty, setReceivedQty] = useState("41");
  const [acceptedQty, setAcceptedQty] = useState("41");
  const [invoiceNumber, setInvoiceNumber] = useState("INV-PW-2026-889");
  const [invoiceTotal, setInvoiceTotal] = useState("113362.6");

  const pendingApprovals = state?.approvals.filter((a) => a.status === "pending") ?? [];
  const job = state?.jobs.find((j) => j.id === id);
  const jobMaterials = state?.job_materials.filter((jm) => jm.job_id === id) ?? [];
  const jobBoms = state?.bom_items.filter((b) => b.job_id === id) ?? [];
  const jobPrs = state?.purchase_requisitions.filter((p) => p.job_id === id) ?? [];
  const jobRfqs = state?.rfqs.filter((r) => r.job_id === id) ?? [];
  const jobPos = state?.purchase_orders.filter((p) => p.job_id === id) ?? [];
  const jobGrns = state?.goods_receipts.filter((g) => g.job_id === id) ?? [];
  const jobAudits = state?.audit_events.filter((a) => a.job_id === id) ?? [];

  async function handleTransition(toState: JobLifecycleState, note: string) {
    setBusy(true);
    try {
      await fetch(`/api/jobs/${id}/transition`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ toState, note }),
      });
      setMsg(`Job moved to ${JOB_STATE_LABELS[toState]}`);
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleRecordGrn(poId: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/purchase-orders/${poId}/receive`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          receivedQty: Number(receivedQty),
          acceptedQty: Number(acceptedQty),
          inspectorNotes: "18mm thickness & BWR moisture test passed",
          invoiceNumber,
          invoiceTotalInr: Number(invoiceTotal),
        }),
      });
      const json = await res.json();
      setMsg(
        `Recorded ${json.result.grn.grn_number} • 3-Way Match: ${json.result.match.match_status} • Payment Approval queued`
      );
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  if (!job) {
    return (
      <AppShell meta={meta} pendingApprovalsCount={pendingApprovals.length} onResetDemo={refresh}>
        <div className="p-8 text-center text-slate-500">
          {state ? "Job not found." : "Loading job..."}
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell
      meta={meta}
      waConnection={state?.whatsapp_connections[0]}
      pendingApprovalsCount={pendingApprovals.length}
      onResetDemo={refresh}
    >
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <Link href="/jobs" className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1">
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Job Board
            </Link>
            <h1 className="text-xl font-bold text-slate-900 mt-1">
              {job.job_code} — {job.title}
            </h1>
            <p className="text-xs text-slate-600">{job.specifications}</p>
          </div>
          <span className="self-start px-3 py-1 rounded-full bg-blue-100 text-blue-800 text-xs font-semibold">
            {JOB_STATE_LABELS[job.status]}
          </span>
        </div>

        {msg && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            {msg}
          </div>
        )}

        {/* Quick Production Transitions */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-600 mr-2">Shopfloor Actions:</span>
          <button
            disabled={busy}
            onClick={() => handleTransition("production_in_progress", "Cutting & edge-banding started")}
            className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium disabled:opacity-50"
          >
            Start Production
          </button>
          <button
            disabled={busy}
            onClick={() => handleTransition("ready_for_dispatch", "QC passed, packed for dispatch")}
            className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium disabled:opacity-50"
          >
            Ready for Dispatch
          </button>
          <button
            disabled={busy}
            onClick={() => handleTransition("completed", "Delivered and signed off by customer")}
            className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium disabled:opacity-50"
          >
            Mark Completed
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Timeline */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
            <h2 className="font-semibold text-sm text-slate-900">Job Timeline</h2>
            <ol className="space-y-3 border-l-2 border-emerald-200 pl-4 ml-2">
              {job.timeline
                .slice()
                .reverse()
                .map((item, idx) => (
                  <li key={idx} className="relative">
                    <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-4 ring-white" />
                    <div className="text-xs font-semibold text-slate-900">
                      {JOB_STATE_LABELS[item.state]}
                    </div>
                    <div className="text-xs text-slate-600">{item.note}</div>
                    <div className="text-[11px] text-slate-400">
                      {item.actor} • {formatTimeAgo(item.timestamp)}
                    </div>
                  </li>
                ))}
            </ol>
          </div>

          {/* BOM & Material Requirements */}
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
              <h2 className="font-semibold text-sm text-slate-900">
                BOM & Material Shortage Analysis
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-2">Material</th>
                      <th className="py-2">BOM/Unit</th>
                      <th className="py-2">Required</th>
                      <th className="py-2">ATP</th>
                      <th className="py-2">Shortage</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {jobMaterials.map((jm) => {
                      const mat = state?.materials.find((m) => m.id === jm.material_id);
                      const bom = jobBoms.find((b) => b.material_id === jm.material_id);
                      return (
                        <tr key={jm.id}>
                          <td className="py-2.5 font-medium text-slate-900">{mat?.name}</td>
                          <td className="py-2.5">
                            {bom?.qty_per_unit} {mat?.unit} (+{bom?.wastage_pct}%)
                          </td>
                          <td className="py-2.5">{jm.required_qty}</td>
                          <td className="py-2.5">{jm.available_atp_qty}</td>
                          <td className="py-2.5 font-semibold text-amber-700">
                            {jm.shortage_qty > 0 ? `${jm.shortage_qty} ${mat?.unit}` : "0"}
                          </td>
                          <td className="py-2.5">
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                                jm.shortage_qty > 0
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-emerald-100 text-emerald-800"
                              }`}
                            >
                              {jm.status}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Linked PR, RFQ, PO, GRN + 3-Way Match */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
              <h2 className="font-semibold text-sm text-slate-900 flex items-center gap-2">
                <Truck className="w-4 h-4 text-blue-600" />
                Procurement, Goods Receipt & 3-Way Matching
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-slate-50">
                  <div className="text-slate-500">Purchase Requisitions</div>
                  {jobPrs.map((pr) => (
                    <div key={pr.id} className="font-medium text-slate-900 mt-1">
                      {pr.pr_number} ({pr.status}) • {formatInr(pr.estimated_total_inr)}
                    </div>
                  ))}
                </div>
                <div className="p-3 rounded-lg bg-slate-50">
                  <div className="text-slate-500">RFQs</div>
                  {jobRfqs.map((r) => (
                    <div key={r.id} className="font-medium text-slate-900 mt-1">
                      {r.rfq_number} ({r.status})
                    </div>
                  ))}
                </div>
                <div className="p-3 rounded-lg bg-slate-50">
                  <div className="text-slate-500">Purchase Orders</div>
                  {jobPos.map((po) => (
                    <div key={po.id} className="font-medium text-slate-900 mt-1">
                      {po.po_number} ({po.status}) • {formatInr(po.total_inr)}
                    </div>
                  ))}
                </div>
              </div>

              {jobPos
                .filter((po) => po.status === "sent" || po.status === "approved")
                .map((po) => (
                  <div key={po.id} className="p-3 rounded-lg border border-blue-200 bg-blue-50/40 space-y-2">
                    <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                      <PackageCheck className="w-4 h-4 text-blue-600" />
                      Record Goods Receipt (GRN) & 3-Way Invoice Match for {po.po_number}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                      <input
                        value={receivedQty}
                        onChange={(e) => setReceivedQty(e.target.value)}
                        placeholder="Received Qty"
                        className="px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                      />
                      <input
                        value={acceptedQty}
                        onChange={(e) => setAcceptedQty(e.target.value)}
                        placeholder="Accepted Qty"
                        className="px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                      />
                      <input
                        value={invoiceNumber}
                        onChange={(e) => setInvoiceNumber(e.target.value)}
                        placeholder="Supplier Invoice #"
                        className="px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                      />
                      <input
                        value={invoiceTotal}
                        onChange={(e) => setInvoiceTotal(e.target.value)}
                        placeholder="Invoice Total INR"
                        className="px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                      />
                    </div>
                    <button
                      disabled={busy}
                      onClick={() => handleRecordGrn(po.id)}
                      className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50"
                    >
                      Save GRN + Run PO-GRN-Invoice Match + Request Payment Approval
                    </button>
                  </div>
                ))}

              {jobGrns.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-700">Recorded GRNs & Matches</div>
                  {jobGrns.map((grn) => {
                    const match = state?.invoice_matches.find((m) => m.grn_id === grn.id);
                    return (
                      <div key={grn.id} className="text-xs p-2.5 rounded bg-emerald-50 border border-emerald-200">
                        <span className="font-semibold">{grn.grn_number}</span> • QC:{" "}
                        {grn.inspection_status} • Received: {formatShortDate(grn.received_date)} •{" "}
                        3-Way Match: <span className="font-semibold">{match?.match_status ?? "—"}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Job Audit Events */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
              <h2 className="font-semibold text-sm text-slate-900">Job Audit Events</h2>
              <div className="divide-y divide-slate-100 text-xs">
                {jobAudits
                  .slice()
                  .reverse()
                  .map((aud) => (
                    <div key={aud.id} className="py-2 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-semibold text-slate-800">{aud.action}</span>{" "}
                        <span className="text-slate-500">by {aud.actor_type}</span>
                        {aud.to_state && (
                          <span className="ml-2 text-emerald-700">
                            ({aud.from_state ?? "—"} → {aud.to_state})
                          </span>
                        )}
                      </div>
                      <span className="text-slate-400">{formatTimeAgo(aud.created_at)}</span>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
