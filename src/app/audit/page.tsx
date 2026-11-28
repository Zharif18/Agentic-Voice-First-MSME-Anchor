"use client";

import { AppShell } from "@/components/AppShell";
import { formatTimeAgo, useAnchorState } from "@/components/useAnchorState";
import { Activity, MessageSquare } from "lucide-react";

export default function AuditPage() {
  const { state, meta, refresh } = useAnchorState();
  const pendingApprovals = state?.approvals.filter((a) => a.status === "pending") ?? [];

  return (
    <AppShell
      meta={meta}
      waConnection={state?.whatsapp_connections[0]}
      pendingApprovalsCount={pendingApprovals.length}
      onResetDemo={refresh}
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Activity className="w-5 h-5 text-emerald-600" />
            Immutable Audit Trail & WhatsApp Delivery Log
          </h1>
          <p className="text-sm text-slate-600">
            Every lifecycle transition, approval decision, and inbound/outbound WhatsApp Cloud API event.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
            <h2 className="font-semibold text-sm text-slate-900">
              Audit Events ({state?.audit_events.length ?? 0})
            </h2>
            <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto text-xs">
              {(state?.audit_events ?? [])
                .slice()
                .reverse()
                .map((ev) => (
                  <div key={ev.id} className="py-2.5 space-y-0.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-slate-900">{ev.action}</span>
                      <span className="text-slate-400">{formatTimeAgo(ev.created_at)}</span>
                    </div>
                    <div className="text-slate-600">
                      Actor: <span className="font-medium">{ev.actor_type}</span> • Entity:{" "}
                      {ev.entity_type}
                      {ev.to_state && (
                        <span className="ml-1 text-emerald-700">
                          ({ev.from_state ?? "—"} → {ev.to_state})
                        </span>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          </section>

          <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
            <h2 className="font-semibold text-sm text-slate-900 flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-emerald-600" />
              WhatsApp Messages & Status ({state?.whatsapp_messages.length ?? 0})
            </h2>
            <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto text-xs">
              {(state?.whatsapp_messages ?? [])
                .slice()
                .reverse()
                .map((m) => (
                  <div key={m.id} className="py-2.5 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900">
                        {m.direction.toUpperCase()} • {m.counterparty_role} (+{m.counterparty_phone})
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 font-mono text-[10px]">
                        {m.provider ?? "simulation"} • {m.message_type} • {m.status}
                      </span>
                    </div>
                    <div className="text-slate-700">{m.body}</div>
                    <div className="text-[11px] text-slate-400">
                      ID: {m.message_id ?? m.wa_message_id ?? "—"} • Chat: {m.chat_id ?? `${m.counterparty_phone}@s.whatsapp.net`} •{" "}
                      24h window: {m.within_24h_window ? "Yes (free-form)" : "No (template)"} •{" "}
                      {formatTimeAgo(m.created_at)}
                    </div>
                  </div>
                ))}
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
