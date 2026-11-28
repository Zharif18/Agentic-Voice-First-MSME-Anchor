"use client";

import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { formatInr, formatTimeAgo, JOB_STATE_LABELS, useAnchorState } from "@/components/useAnchorState";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  MessageSquare,
  PlayCircle,
  ShieldCheck,
  Wifi,
} from "lucide-react";
import { useState } from "react";

export default function OverviewPage() {
  const { state, meta, loading, refresh } = useAnchorState();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const pendingApprovals = state?.approvals.filter((a) => a.status === "pending") ?? [];
  const shortages = state?.job_materials.filter((jm) => jm.shortage_qty > 0) ?? [];
  const waConn = state?.whatsapp_connections[0];

  async function handleQuickApprove(approvalId: string, decision: "approve" | "reject") {
    setBusyId(approvalId);
    try {
      const res = await fetch(`/api/approvals/${approvalId}/decide`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, channel: "dashboard" }),
      });
      const json = await res.json();
      setToast(json.result?.sideEffectSummary ?? "Decision recorded");
      await refresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <AppShell
      meta={meta}
      waConnection={waConn}
      pendingApprovalsCount={pendingApprovals.length}
      onResetDemo={refresh}
    >
      <div className="space-y-6">
        {/* Header & WhatsApp Status Banner */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-slate-900">
              {state?.businesses[0]?.name ?? "SME Anchor Operations"}
            </h1>
            <p className="text-sm text-slate-600">
              WhatsApp-first enquiries, BOM planning, shortages, RFQs, and owner-gated approvals.
            </p>
          </div>
          <Link
            href="/demo"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium shadow-sm"
          >
            <PlayCircle className="w-4 h-4" />
            Launch 3-Minute Demo Script
          </Link>
        </div>

        {toast && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex items-center justify-between">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              {toast}
            </span>
            <button onClick={() => setToast(null)} className="text-xs underline">
              Dismiss
            </button>
          </div>
        )}

        {/* WhatsApp Connection Status Card */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center">
              <Wifi className="w-5 h-5 text-emerald-600" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sm text-slate-900">
                  WhatsApp Channel ({meta?.whatsappProvider ?? "simulation"})
                </span>
                <span className="px-2 py-0.5 text-[11px] font-medium rounded-full bg-emerald-100 text-emerald-800">
                  {meta?.whatsappProvider === "baileys"
                    ? "Baileys Local Test"
                    : meta?.whatsappSimulationMode
                    ? "Simulation Mode Active"
                    : "Meta Cloud API Live"}
                </span>
              </div>
              <div className="text-xs text-slate-500">
                Number: {waConn?.display_phone_number ?? "+91 98765 43210"} • Webhook:{" "}
                {waConn?.webhook_verified ? "Verified (HMAC-SHA256)" : "Pending"} • Last event:{" "}
                {formatTimeAgo(waConn?.last_webhook_at)}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <Link
              href="/inbox"
              className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 font-medium"
            >
              Open Enquiry Inbox
            </Link>
            <Link
              href="/audit"
              className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 font-medium"
            >
              Webhook Logs
            </Link>
          </div>
        </div>

        {/* KPI Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-xs text-slate-500 font-medium">Active Enquiries</div>
            <div className="text-2xl font-bold text-slate-900 mt-1">
              {loading ? "—" : state?.enquiries.filter((e) => e.status !== "cancelled").length ?? 0}
            </div>
            <div className="text-xs text-slate-500 mt-1">24h WA window tracked</div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-xs text-slate-500 font-medium">Confirmed Jobs</div>
            <div className="text-2xl font-bold text-slate-900 mt-1">
              {loading ? "—" : state?.jobs.length ?? 0}
            </div>
            <div className="text-xs text-emerald-700 mt-1">
              {state?.jobs[0] ? JOB_STATE_LABELS[state.jobs[0].status] : "No active jobs"}
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-xs text-slate-500 font-medium">Material Shortages</div>
            <div className="text-2xl font-bold text-amber-600 mt-1">
              {loading ? "—" : shortages.length}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              {shortages[0] ? `${shortages[0].shortage_qty} units short` : "All stock sufficient"}
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-xs text-slate-500 font-medium">Pending Approvals</div>
            <div className="text-2xl font-bold text-blue-600 mt-1">
              {loading ? "—" : pendingApprovals.length}
            </div>
            <div className="text-xs text-slate-500 mt-1">Owner human-in-the-loop gate</div>
          </div>
        </div>

        {/* Two-column Action Sections */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Approval Inbox Preview */}
          <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-semibold text-sm flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-blue-600" />
                Owner Approval Inbox ({pendingApprovals.length})
              </h2>
              <Link href="/approvals" className="text-xs text-blue-600 font-medium flex items-center gap-1">
                View all <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
            <div className="divide-y divide-slate-100">
              {pendingApprovals.length === 0 ? (
                <div className="p-6 text-center text-sm text-slate-500">
                  No pending approvals right now.
                </div>
              ) : (
                pendingApprovals.slice(0, 4).map((app) => (
                  <div key={app.id} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[10px] uppercase tracking-wide font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-700">
                          {app.approval_type.replace(/_/g, " ")}
                        </span>
                        <div className="font-medium text-sm text-slate-900 mt-1">{app.title}</div>
                        <div className="text-xs text-slate-600 mt-0.5">{app.summary}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        onClick={() => handleQuickApprove(app.id, "approve")}
                        disabled={busyId === app.id}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium disabled:opacity-50"
                      >
                        {busyId === app.id ? "Processing..." : "Approve"}
                      </button>
                      <button
                        onClick={() => handleQuickApprove(app.id, "reject")}
                        disabled={busyId === app.id}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium disabled:opacity-50"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Active Jobs & Shortage Watch */}
          <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-semibold text-sm flex items-center gap-2">
                <Clock className="w-4 h-4 text-emerald-600" />
                Active Jobs & Material Shortages
              </h2>
              <Link href="/jobs" className="text-xs text-blue-600 font-medium flex items-center gap-1">
                Job Board <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
            <div className="divide-y divide-slate-100">
              {(state?.jobs ?? []).map((job) => {
                const jobShortages =
                  state?.job_materials.filter((jm) => jm.job_id === job.id && jm.shortage_qty > 0) ??
                  [];
                return (
                  <Link
                    key={job.id}
                    href={`/jobs/${job.id}`}
                    className="block p-4 hover:bg-slate-50 transition"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-semibold text-slate-700">
                        {job.job_code}
                      </span>
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-800 font-medium">
                        {JOB_STATE_LABELS[job.status]}
                      </span>
                    </div>
                    <div className="font-medium text-sm text-slate-900 mt-1">{job.title}</div>
                    <div className="text-xs text-slate-500 mt-1 flex flex-wrap gap-3">
                      <span>Qty: {job.quantity}</span>
                      <span>Value: {formatInr(job.agreed_price_inr)}</span>
                      <span>Delivery: {job.delivery_location}</span>
                    </div>
                    {jobShortages.length > 0 && (
                      <div className="mt-2 inline-flex items-center gap-1.5 text-xs text-amber-700 bg-amber-50 px-2 py-1 rounded">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        {jobShortages.length} material shortage(s) flagged
                      </div>
                    )}
                  </Link>
                );
              })}

              {/* Recent WhatsApp Messages */}
              <div className="p-4 bg-slate-50/60">
                <div className="text-xs font-semibold text-slate-700 mb-2 flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                  Latest WhatsApp Activity
                </div>
                <div className="space-y-1.5">
                  {(state?.whatsapp_messages ?? [])
                    .slice(-3)
                    .reverse()
                    .map((m) => (
                      <div key={m.id} className="text-xs text-slate-600 truncate">
                        <span className="font-semibold text-slate-800">
                          [{m.direction === "inbound" ? "IN" : "OUT"} • {m.counterparty_role}]
                        </span>{" "}
                        {m.body}
                      </div>
                    ))}
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
