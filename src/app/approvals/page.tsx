"use client";

import { useState } from "react";
import { AppShell } from "@/components/AppShell";
import { formatTimeAgo, useAnchorState } from "@/components/useAnchorState";
import { useVoiceUiAction } from "@/components/useVoiceUiAction";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Filter,
  RotateCcw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";

export default function ApprovalsPage() {
  const { state, meta, refresh } = useAnchorState();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notesMap, setNotesMap] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [filterTab, setFilterTab] = useState<"pending" | "history">("pending");

  const pending = state?.approvals.filter((a) => a.status === "pending") ?? [];
  const decided = state?.approvals.filter((a) => a.status !== "pending") ?? [];

  useVoiceUiAction(
    ["filter_approvals_tab"],
    (payload) => {
      const tab = (payload.tab || payload.target || "pending").toLowerCase();
      setFilterTab(tab.includes("hist") || tab.includes("audit") ? "history" : "pending");
    },
    Boolean(state)
  );

  async function decide(id: string, decision: "approve" | "revise" | "reject") {
    setBusyId(id);
    try {
      const res = await fetch(`/api/approvals/${id}/decide`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          channel: "dashboard",
          notes: notesMap[id] || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Decision failed");
      setBanner(json.result.sideEffectSummary);
      await refresh();
    } catch (err) {
      setBanner(err instanceof Error ? err.message : "Error recording decision");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <AppShell
      meta={meta}
      waConnection={state?.whatsapp_connections[0]}
      pendingApprovalsCount={pending.length}
      onResetDemo={refresh}
    >
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-blue-100 text-blue-800">
                <ShieldCheck className="w-5 h-5" />
              </span>
              <h1 className="text-xl font-bold text-slate-900">Governance &amp; Owner Approval Inbox</h1>
            </div>
            <p className="text-xs text-slate-600 mt-1">
              Autonomous agents draft and recommend with zero human toil, but never dispatch RFQs, select suppliers, issue POs, or release funds without explicit owner sign-off.
            </p>
          </div>

          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg">
            <button
              onClick={() => setFilterTab("pending")}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition ${
                filterTab === "pending"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Pending ({pending.length})
            </button>
            <button
              onClick={() => setFilterTab("history")}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition ${
                filterTab === "history"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Audit History ({decided.length})
            </button>
          </div>
        </div>

        {/* Global Action Banner */}
        {banner && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 text-xs flex items-center justify-between gap-3 animate-in fade-in">
            <span className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              {banner}
            </span>
            <button onClick={() => setBanner(null)} className="underline hover:no-underline font-medium text-emerald-800">
              Dismiss
            </button>
          </div>
        )}

        {/* Pending Decisions List */}
        {filterTab === "pending" && (
          <div className="space-y-4">
            {pending.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-12 text-center space-y-2">
                <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-semibold text-slate-900">All caught up</h3>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  No governance approvals require your attention right now. When customer orders or supplier quotes are processed, actionable cards will appear here.
                </p>
              </div>
            ) : (
              pending.map((app) => (
                <div
                  key={app.id}
                  className="bg-white rounded-xl border border-slate-200 hover:border-slate-300 shadow-subtle p-5 space-y-4 transition"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="px-2.5 py-0.5 text-[11px] uppercase font-bold tracking-wide rounded bg-blue-50 text-blue-800 border border-blue-200 shrink-0">
                        {app.approval_type.replace(/_/g, " ")}
                      </span>
                      <span className="text-[11px] text-slate-400 font-mono break-all">
                        Key: {app.idempotency_key}
                      </span>
                    </div>
                    <span className="text-xs text-slate-400 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {formatTimeAgo(app.created_at)}
                    </span>
                  </div>

                  <div>
                    <h3 className="font-bold text-base text-slate-900">{app.title}</h3>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">{app.summary}</p>
                    {app.recommended_action && (
                      <div className="p-2.5 rounded-lg bg-emerald-50/80 border border-emerald-200 text-xs text-emerald-950 mt-2.5 flex items-center gap-2 font-medium">
                        <Sparkles className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>Autonomous Recommendation: {app.recommended_action}</span>
                      </div>
                    )}
                  </div>

                  {/* Decision Controls */}
                  <div className="pt-2 space-y-3">
                    <input
                      type="text"
                      value={notesMap[app.id] ?? ""}
                      onChange={(e) => setNotesMap((prev) => ({ ...prev, [app.id]: e.target.value }))}
                      placeholder="Optional owner instruction, discount threshold, or feedback for the procurement agent..."
                      className="w-full px-3.5 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-1 focus:ring-slate-900 bg-slate-50/50"
                    />

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        disabled={busyId === app.id}
                        onClick={() => decide(app.id, "approve")}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-50 transition shadow-sm"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Approve &amp; Dispatch
                      </button>
                      <button
                        disabled={busyId === app.id}
                        onClick={() => decide(app.id, "revise")}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-semibold disabled:opacity-50 transition"
                      >
                        <RotateCcw className="w-4 h-4 text-amber-700" />
                        Request Revision
                      </button>
                      <button
                        disabled={busyId === app.id}
                        onClick={() => decide(app.id, "reject")}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 text-xs font-semibold disabled:opacity-50 transition"
                      >
                        <XCircle className="w-4 h-4 text-rose-600" />
                        Reject
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* Completed Decisions Ledger */}
        {filterTab === "history" && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="p-3">Decision</th>
                    <th className="p-3">Action Item</th>
                    <th className="p-3">Type</th>
                    <th className="p-3">Channel</th>
                    <th className="p-3">Decision Notes</th>
                    <th className="p-3 text-right">Decided</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {decided.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-slate-500">
                        No historical decisions recorded yet.
                      </td>
                    </tr>
                  ) : (
                    decided
                      .slice()
                      .reverse()
                      .map((app) => (
                        <tr key={app.id} className="hover:bg-slate-50/50">
                          <td className="p-3">
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase ${
                                app.status === "approved"
                                  ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                                  : app.status === "revise_requested"
                                  ? "bg-amber-50 text-amber-800 border border-amber-200"
                                  : "bg-rose-50 text-rose-800 border border-rose-200"
                              }`}
                            >
                              {app.status}
                            </span>
                          </td>
                          <td className="p-3">
                            <div className="font-semibold text-slate-900">{app.title}</div>
                            <div className="text-[11px] text-slate-400 font-mono">{app.idempotency_key}</div>
                          </td>
                          <td className="p-3 text-slate-600">
                            {app.approval_type.replace(/_/g, " ")}
                          </td>
                          <td className="p-3 text-slate-600 font-medium">
                            {app.decision_channel ?? "dashboard"}
                          </td>
                          <td className="p-3 text-slate-600">
                            {app.decision_notes ?? "Approved per standard manufacturing threshold"}
                          </td>
                          <td className="p-3 text-right text-slate-400 whitespace-nowrap">
                            {app.decided_at ? formatTimeAgo(app.decided_at) : "—"}
                          </td>
                        </tr>
                      ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
