"use client";

import { useState } from "react";
import { AppShell } from "@/components/AppShell";
import { formatTimeAgo, useAnchorState } from "@/components/useAnchorState";
import { CheckCircle2, RotateCcw, ShieldCheck, XCircle } from "lucide-react";

export default function ApprovalsPage() {
  const { state, meta, refresh } = useAnchorState();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notesMap, setNotesMap] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);

  const pending = state?.approvals.filter((a) => a.status === "pending") ?? [];
  const decided = state?.approvals.filter((a) => a.status !== "pending") ?? [];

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
      setBanner(err instanceof Error ? err.message : "Error");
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
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-600" />
            Owner Approval Inbox
          </h1>
          <p className="text-sm text-slate-600">
            Agents draft & recommend, but never send RFQs, select suppliers, issue POs, or release payments without explicit owner approval.
          </p>
        </div>

        {banner && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex items-center justify-between">
            <span>{banner}</span>
            <button onClick={() => setBanner(null)} className="text-xs underline">
              Dismiss
            </button>
          </div>
        )}

        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-700">
            Pending Decisions ({pending.length})
          </h2>
          {pending.length === 0 && (
            <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-sm text-slate-500">
              All caught up — no pending owner approvals.
            </div>
          )}
          {pending.map((app) => (
            <div key={app.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 text-[11px] uppercase font-semibold rounded bg-blue-50 text-blue-700">
                    {app.approval_type.replace(/_/g, " ")}
                  </span>
                  <span className="text-xs text-slate-400 font-mono">{app.idempotency_key}</span>
                </div>
                <span className="text-xs text-slate-400">{formatTimeAgo(app.created_at)}</span>
              </div>
              <div>
                <h3 className="font-semibold text-base text-slate-900">{app.title}</h3>
                <p className="text-sm text-slate-600 mt-0.5">{app.summary}</p>
                {app.recommended_action && (
                  <div className="text-xs text-emerald-700 font-medium mt-1">
                    Recommended: {app.recommended_action}
                  </div>
                )}
              </div>

              <input
                type="text"
                value={notesMap[app.id] ?? ""}
                onChange={(e) => setNotesMap((prev) => ({ ...prev, [app.id]: e.target.value }))}
                placeholder="Optional owner note or revision instruction..."
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200"
              />

              <div className="flex flex-wrap gap-2">
                <button
                  disabled={busyId === app.id}
                  onClick={() => decide(app.id, "approve")}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Approve
                </button>
                <button
                  disabled={busyId === app.id}
                  onClick={() => decide(app.id, "revise")}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-semibold disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Revise
                </button>
                <button
                  disabled={busyId === app.id}
                  onClick={() => decide(app.id, "reject")}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 text-xs font-semibold disabled:opacity-50"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>

        {decided.length > 0 && (
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-slate-700">
              Completed Decisions ({decided.length})
            </h2>
            <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
              {decided
                .slice()
                .reverse()
                .map((app) => (
                  <div key={app.id} className="p-3.5 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-semibold text-slate-900">{app.title}</div>
                      <div className="text-slate-500">
                        Channel: {app.decision_channel ?? "dashboard"} • Key: {app.idempotency_key}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded font-semibold uppercase text-[11px] ${
                        app.status === "approved"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {app.status}
                    </span>
                  </div>
                ))}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
