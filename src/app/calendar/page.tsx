"use client";

import { useState } from "react";
import { AppShell } from "@/components/AppShell";
import { formatShortDate, formatTimeAgo, useAnchorState } from "@/components/useAnchorState";
import { CalendarClock, Send } from "lucide-react";

export default function CalendarPage() {
  const { state, meta, refresh } = useAnchorState();
  const [running, setRunning] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const pendingApprovals = state?.approvals.filter((a) => a.status === "pending") ?? [];

  async function runScheduler(forceAll: boolean) {
    setRunning(true);
    try {
      const res = await fetch("/api/cron/follow-ups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ forceAll }),
      });
      const json = await res.json();
      setMsg(`Scheduler dispatched ${json.processed} follow-up reminder(s) via WhatsApp.`);
      await refresh();
    } finally {
      setRunning(false);
    }
  }

  return (
    <AppShell
      meta={meta}
      waConnection={state?.whatsapp_connections[0]}
      pendingApprovalsCount={pendingApprovals.length}
      onResetDemo={refresh}
    >
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <CalendarClock className="w-5 h-5 text-emerald-600" />
              Follow-Up Calendar & Scheduler
            </h1>
            <p className="text-sm text-slate-600">
              Automated customer & supplier follow-ups (free-form within 24h window, approved WhatsApp templates outside 24h).
            </p>
          </div>
          <div className="flex gap-2">
            <button
              disabled={running}
              onClick={() => runScheduler(false)}
              className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium hover:bg-slate-50"
            >
              Run Due Reminders
            </button>
            <button
              disabled={running}
              onClick={() => runScheduler(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              <Send className="w-3.5 h-3.5" />
              Dispatch Scheduled Now
            </button>
          </div>
        </div>

        {msg && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm">
            {msg}
          </div>
        )}

        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
          {(state?.follow_ups ?? []).length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-500">No follow-ups scheduled.</div>
          ) : (
            (state?.follow_ups ?? [])
              .slice()
              .reverse()
              .map((fu) => (
                <div key={fu.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-slate-900">{fu.recipient_name}</span>
                      <span className="font-mono text-slate-500">+{fu.recipient_phone}</span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 uppercase text-[10px]">
                        {fu.entity_type}
                      </span>
                    </div>
                    <div className="text-sm text-slate-700">{fu.message_text}</div>
                    <div className="text-xs text-slate-400">
                      Scheduled: {formatShortDate(fu.scheduled_for)} ({formatTimeAgo(fu.created_at)})
                    </div>
                  </div>
                  <span
                    className={`self-start px-2.5 py-1 rounded-full text-xs font-semibold ${
                      fu.status === "sent"
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {fu.status}
                  </span>
                </div>
              ))
          )}
        </div>
      </div>
    </AppShell>
  );
}
