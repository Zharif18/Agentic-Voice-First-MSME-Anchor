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
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileCheck,
  FileText,
  Layers,
  MapPin,
  Package,
  PackageCheck,
  ShieldCheck,
  Sparkles,
  Truck,
  User,
  Wrench,
} from "lucide-react";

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
  const customer = state?.customers.find((c) => c.id === job?.customer_id);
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
          inspectorNotes: "18mm BWR moisture & thickness tolerance passed",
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
        <div className="p-12 text-center text-slate-500 text-xs">
          {state ? "Job not found in database." : "Loading manufacturing ledger..."}
        </div>
      </AppShell>
    );
  }

  const shortages = jobMaterials.filter((jm) => jm.shortage_qty > 0);

  return (
    <AppShell
      meta={meta}
      waConnection={state?.whatsapp_connections[0]}
      pendingApprovalsCount={pendingApprovals.length}
      onResetDemo={refresh}
    >
      <div className="space-y-6">
        {/* Navigation Breadcrumb & Header */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <Link
                href="/jobs"
                className="text-xs text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 font-medium transition mb-2"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back to Production Jobs
              </Link>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono text-sm font-bold text-slate-900 px-2.5 py-1 bg-slate-100 rounded-lg border border-slate-200">
                  {job.job_code}
                </span>
                <h1 className="text-xl font-bold text-slate-900 tracking-tight">{job.title}</h1>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-800 border border-blue-200">
                {JOB_STATE_LABELS[job.status]}
              </span>
            </div>
          </div>

          {/* Quick Info Grid */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2 border-t border-slate-100 text-xs">
            <div>
              <span className="text-[10px] uppercase font-semibold text-slate-400 block">Customer</span>
              <strong className="text-slate-900">{customer?.name ?? "Direct Buyer"}</strong>
              <div className="text-slate-500 text-[11px]">{customer?.company_name}</div>
            </div>
            <div>
              <span className="text-[10px] uppercase font-semibold text-slate-400 block">Quantity &amp; Value</span>
              <strong className="text-slate-900">{job.quantity} units</strong>
              <div className="text-emerald-700 font-mono font-semibold">{formatInr(job.agreed_price_inr)}</div>
            </div>
            <div>
              <span className="text-[10px] uppercase font-semibold text-slate-400 block">Target Dispatch</span>
              <strong className="text-slate-900">{formatShortDate(job.target_delivery_date)}</strong>
              <div className="text-slate-500 text-[11px]">{job.delivery_location ?? "Pune Factory"}</div>
            </div>
            <div>
              <span className="text-[10px] uppercase font-semibold text-slate-400 block">Engineering Specs</span>
              <div className="text-slate-700 line-clamp-2 text-[11px]">{job.specifications ?? "Standard factory specification"}</div>
            </div>
          </div>

          {/* Status Alert Banner */}
          {msg && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-950 text-xs flex items-center justify-between">
              <span className="flex items-center gap-2 font-medium">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                {msg}
              </span>
              <button onClick={() => setMsg(null)} className="underline text-emerald-800 text-[11px]">
                Dismiss
              </button>
            </div>
          )}

          {/* Shopfloor Lifecycle Actions */}
          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
            <span className="text-xs font-semibold text-slate-600 mr-2 flex items-center gap-1.5">
              <Wrench className="w-3.5 h-3.5 text-slate-400" />
              Shopfloor Actions:
            </span>
            <button
              disabled={busy}
              onClick={() => handleTransition("production_in_progress", "CNC cutting, drilling and edge-banding initialized")}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium disabled:opacity-50 transition shadow-sm"
            >
              Start Assembly &amp; CNC
            </button>
            <button
              disabled={busy}
              onClick={() => handleTransition("ready_for_dispatch", "QC tolerance checks passed. Palletized for dispatch")}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-50 transition shadow-sm"
            >
              QC Pass &amp; Pack
            </button>
            <button
              disabled={busy}
              onClick={() => handleTransition("completed", "Delivered to buyer facility and signed off")}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium disabled:opacity-50 transition shadow-sm"
            >
              Sign Delivery Signoff
            </button>
          </div>
        </div>

        {/* Two-Column Deep Dive */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Column: BOM Matrix & Procurement */}
          <div className="lg:col-span-2 space-y-6">
            {/* BOM Table */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Layers className="w-4 h-4 text-emerald-600 shrink-0" />
                    Bill of Materials (BOM) &amp; Inventory ATP
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Calculated for {job.quantity} units with autonomous factory wastage margins
                  </p>
                </div>
                {shortages.length > 0 && (
                  <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200 flex items-center gap-1.5 w-fit shrink-0">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                    {shortages.length} Shortage Detected
                  </span>
                )}
              </div>

              {/* Mobile BOM Cards (< md) */}
              <div className="md:hidden space-y-2.5">
                {jobMaterials.map((jm) => {
                  const mat = state?.materials.find((m) => m.id === jm.material_id);
                  const bom = jobBoms.find((b) => b.material_id === jm.material_id);
                  const isDeficit = jm.shortage_qty > 0;
                  return (
                    <div key={jm.id} className="rounded-xl border border-slate-200 p-3 space-y-2 text-xs bg-slate-50/50">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900">{mat?.name ?? "Raw Material"}</div>
                          <div className="text-[10px] text-slate-400 font-mono">{mat?.code}</div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold border shrink-0 ${
                            isDeficit
                              ? "bg-amber-50 text-amber-800 border-amber-200"
                              : "bg-emerald-50 text-emerald-800 border-emerald-200"
                          }`}
                        >
                          {jm.status}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-[11px] bg-white rounded-lg p-2 border border-slate-100 text-center">
                        <div>
                          <span className="text-[10px] text-slate-400 block">Required</span>
                          <strong className="font-mono text-slate-900">{jm.required_qty} {mat?.unit}</strong>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block">ATP</span>
                          <strong className="font-mono text-slate-700">{jm.available_atp_qty} {mat?.unit}</strong>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block">Balance</span>
                          {isDeficit ? (
                            <strong className="font-mono text-amber-700">-{jm.shortage_qty} {mat?.unit}</strong>
                          ) : (
                            <strong className="text-emerald-700">Covered</strong>
                          )}
                        </div>
                      </div>
                      <div className="text-[10px] text-slate-500">
                        BOM / Unit: {bom?.qty_per_unit} {mat?.unit} (+{bom?.wastage_pct}%)
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="p-2.5">Material</th>
                      <th className="p-2.5">BOM / Unit</th>
                      <th className="p-2.5">Total Required</th>
                      <th className="p-2.5">Free-to-Promise (ATP)</th>
                      <th className="p-2.5">Shortage Balance</th>
                      <th className="p-2.5">Material State</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {jobMaterials.map((jm) => {
                      const mat = state?.materials.find((m) => m.id === jm.material_id);
                      const bom = jobBoms.find((b) => b.material_id === jm.material_id);
                      const isDeficit = jm.shortage_qty > 0;
                      return (
                        <tr key={jm.id} className="hover:bg-slate-50/50">
                          <td className="p-2.5 font-medium text-slate-900">
                            <div>{mat?.name ?? "Raw Material"}</div>
                            <div className="text-[10px] text-slate-400 font-mono">{mat?.code}</div>
                          </td>
                          <td className="p-2.5 text-slate-600">
                            {bom?.qty_per_unit} {mat?.unit}
                            <span className="text-[10px] text-slate-400 ml-1">(+{bom?.wastage_pct}%)</span>
                          </td>
                          <td className="p-2.5 font-semibold text-slate-900 font-mono">
                            {jm.required_qty} {mat?.unit}
                          </td>
                          <td className="p-2.5 font-mono text-slate-700">
                            {jm.available_atp_qty} {mat?.unit}
                          </td>
                          <td className="p-2.5 font-semibold font-mono">
                            {isDeficit ? (
                              <span className="text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                                -{jm.shortage_qty} {mat?.unit}
                              </span>
                            ) : (
                              <span className="text-emerald-700">Covered</span>
                            )}
                          </td>
                          <td className="p-2.5">
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                                isDeficit
                              ? "bg-amber-50 text-amber-800 border-amber-200"
                              : "bg-emerald-50 text-emerald-800 border-emerald-200"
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

            {/* Procurement & 3-Way Match */}
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Truck className="w-4 h-4 text-blue-600" />
                    Procurement Lifecycle &amp; 3-Way Invoice Matching
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Audit trail for Purchase Requisitions (PR), RFQs, Purchase Orders (PO), and Goods Receipt Notes (GRN)
                  </p>
                </div>
              </div>

              {/* Linked Records Chips */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/60">
                  <span className="text-[10px] uppercase font-semibold text-slate-400 block">Purchase Requisitions</span>
                  {jobPrs.length === 0 ? (
                    <div className="text-slate-400 mt-1">No PR required</div>
                  ) : (
                    jobPrs.map((pr) => (
                      <div key={pr.id} className="mt-1">
                        <strong className="text-slate-900 font-mono">{pr.pr_number}</strong>
                        <div className="text-slate-500 text-[11px] font-mono">{formatInr(pr.estimated_total_inr)} ({pr.status})</div>
                      </div>
                    ))
                  )}
                </div>

                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/60">
                  <span className="text-[10px] uppercase font-semibold text-slate-400 block">RFQs Broadcasted</span>
                  {jobRfqs.length === 0 ? (
                    <div className="text-slate-400 mt-1">No RFQ sent</div>
                  ) : (
                    jobRfqs.map((r) => (
                      <div key={r.id} className="mt-1">
                        <strong className="text-slate-900 font-mono">{r.rfq_number}</strong>
                        <div className="text-slate-500 text-[11px]">{r.status}</div>
                      </div>
                    ))
                  )}
                </div>

                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/60">
                  <span className="text-[10px] uppercase font-semibold text-slate-400 block">Issued Purchase Orders</span>
                  {jobPos.length === 0 ? (
                    <div className="text-slate-400 mt-1">No PO issued</div>
                  ) : (
                    jobPos.map((po) => (
                      <div key={po.id} className="mt-1">
                        <strong className="text-slate-900 font-mono">{po.po_number}</strong>
                        <div className="text-emerald-700 font-mono text-[11px] font-semibold">{formatInr(po.total_inr)} ({po.status})</div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Record GRN Form */}
              {jobPos
                .filter((po) => po.status === "sent" || po.status === "approved")
                .map((po) => (
                  <div key={po.id} className="p-4 rounded-xl border border-blue-200 bg-blue-50/40 space-y-3">
                    <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <PackageCheck className="w-4 h-4 text-blue-600" />
                      Receive Shipment &amp; Record 3-Way Match for {po.po_number}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                      <div>
                        <label className="text-[10px] text-slate-500 font-medium block mb-1">Delivered Qty</label>
                        <input
                          value={receivedQty}
                          onChange={(e) => setReceivedQty(e.target.value)}
                          placeholder="41"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-500 font-medium block mb-1">Accepted Qty</label>
                        <input
                          value={acceptedQty}
                          onChange={(e) => setAcceptedQty(e.target.value)}
                          placeholder="41"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-500 font-medium block mb-1">Supplier Invoice #</label>
                        <input
                          value={invoiceNumber}
                          onChange={(e) => setInvoiceNumber(e.target.value)}
                          placeholder="INV-PW-2026-889"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-500 font-medium block mb-1">Invoice Amount (INR)</label>
                        <input
                          value={invoiceTotal}
                          onChange={(e) => setInvoiceTotal(e.target.value)}
                          placeholder="113362.6"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono text-xs"
                        />
                      </div>
                    </div>

                    <button
                      disabled={busy}
                      onClick={() => handleRecordGrn(po.id)}
                      className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 transition shadow-sm"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Verify 3-Way Match &amp; Queue Owner Payment Approval
                    </button>
                  </div>
                ))}

              {/* Recorded GRN Receipts */}
              {jobGrns.length > 0 && (
                <div className="space-y-2 pt-1">
                  <div className="text-xs font-semibold text-slate-700">Factory Receipt Slips (GRNs):</div>
                  {jobGrns.map((grn) => {
                    const match = state?.invoice_matches.find((m) => m.grn_id === grn.id);
                    return (
                      <div key={grn.id} className="text-xs p-3 rounded-lg bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span className="font-mono font-bold text-slate-900">{grn.grn_number}</span>
                          <span className="text-slate-600">
                            • QC: <strong className="text-emerald-800">{grn.inspection_status}</strong>
                          </span>
                          <span className="text-slate-500">• {formatShortDate(grn.received_date)}</span>
                        </div>
                        <span className="font-semibold text-emerald-900 bg-white px-2.5 py-1 rounded border border-emerald-300 font-mono text-[11px]">
                          Match: {match?.match_status ?? "PASSED"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Job Event Timeline */}
          <div className="space-y-6">
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Clock className="w-4 h-4 text-slate-600" />
                Manufacturing Timeline
              </h2>

              <ol className="relative border-l border-slate-200 ml-2 space-y-4 text-xs">
                {job.timeline
                  .slice()
                  .reverse()
                  .map((item, idx) => (
                    <li key={idx} className="ml-4 space-y-0.5">
                      <span className="absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full border-2 border-white bg-emerald-600" />
                      <div className="font-semibold text-slate-900 flex items-center justify-between">
                        <span>{JOB_STATE_LABELS[item.state]}</span>
                      </div>
                      <p className="text-slate-600 text-xs">{item.note}</p>
                      <div className="text-[11px] text-slate-400">
                        {item.actor} • {formatTimeAgo(item.timestamp)}
                      </div>
                    </li>
                  ))}
              </ol>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
