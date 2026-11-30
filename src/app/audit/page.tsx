"use client";

import { useState } from "react";
import { AppShell } from "@/components/AppShell";
import { formatTimeAgo, useAnchorState } from "@/components/useAnchorState";
import { useVoiceUiAction } from "@/components/useVoiceUiAction";
import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Filter,
  Layers,
  MessageSquare,
  Search,
  Shield,
  Smartphone,
} from "lucide-react";

export default function AuditPage() {
  const { state, meta, refresh } = useAnchorState();
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<"all" | "audit" | "whatsapp">("all");

  const pendingApprovals = state?.approvals.filter((a) => a.status === "pending") ?? [];
  const auditEvents = state?.audit_events ?? [];
  const whatsappMessages = state?.whatsapp_messages ?? [];

  useVoiceUiAction(
    ["filter_audit_tab"],
    (payload) => {
      if (payload.clear) {
        setActiveTab("all");
        setSearchQuery("");
        return;
      }
      if (payload.tab || payload.target) {
        const t = (payload.tab || payload.target || "all").toLowerCase();
        if (t.includes("whatsapp") || t.includes("wire") || t.includes("message")) {
          setActiveTab("whatsapp");
        } else if (t.includes("audit") || t.includes("event") || t.includes("system")) {
          setActiveTab("audit");
        } else if (t.includes("all")) {
          setActiveTab("all");
        }
      }
      if (payload.search !== undefined) {
        setSearchQuery(payload.search);
      }
    },
    Boolean(state)
  );

  const filteredAudit = auditEvents
    .slice()
    .reverse()
    .filter((ev) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        ev.action.toLowerCase().includes(q) ||
        ev.actor_type.toLowerCase().includes(q) ||
        ev.entity_type.toLowerCase().includes(q) ||
        (ev.to_state ?? "").toLowerCase().includes(q)
      );
    });

  const filteredMessages = whatsappMessages
    .slice()
    .reverse()
    .filter((m) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        m.body.toLowerCase().includes(q) ||
        m.counterparty_phone.includes(q) ||
        m.counterparty_role.toLowerCase().includes(q) ||
        (m.status ?? "").toLowerCase().includes(q)
      );
    });

  return (
    <AppShell
      meta={meta}
      waConnection={state?.whatsapp_connections[0]}
      pendingApprovalsCount={pendingApprovals.length}
      onResetDemo={refresh}
    >
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-emerald-100 text-emerald-800">
                <Activity className="w-5 h-5" />
              </span>
              <h1 className="text-xl font-bold text-slate-900">Immutable Compliance &amp; WhatsApp Wire Log</h1>
            </div>
            <p className="text-xs text-slate-600 mt-1">
              Complete audit ledger: state transitions, actor signatures, idempotency hashes, and raw WhatsApp network transmissions.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-lg w-fit max-w-full">
            <button
              onClick={() => setActiveTab("all")}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition ${
                activeTab === "all" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              All Logs
            </button>
            <button
              onClick={() => setActiveTab("audit")}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition ${
                activeTab === "audit" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              System Events ({auditEvents.length})
            </button>
            <button
              onClick={() => setActiveTab("whatsapp")}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition ${
                activeTab === "whatsapp" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              WhatsApp Wire ({whatsappMessages.length})
            </button>
          </div>
        </div>

        {/* Search Bar */}
        <div className="bg-white p-3 rounded-xl border border-slate-200">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-3 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search audit actions, phone numbers, state transitions, or message payloads..."
              className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-900"
            />
          </div>
        </div>

        {/* Dual Log Streams */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Audit Events */}
          {(activeTab === "all" || activeTab === "audit") && (
            <section className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-emerald-600" />
                  <h2 className="text-sm font-bold text-slate-900">
                    System Lifecycle Ledger ({filteredAudit.length})
                  </h2>
                </div>
                <span className="text-[11px] text-slate-400">Append-Only</span>
              </div>

              <div className="divide-y divide-slate-100 max-h-[640px] overflow-y-auto text-xs pr-1">
                {filteredAudit.length === 0 ? (
                  <div className="py-8 text-center text-slate-400">No matching audit events</div>
                ) : (
                  filteredAudit.map((ev) => (
                    <div key={ev.id} className="py-3 space-y-1 hover:bg-slate-50/50 rounded-lg px-2 -mx-2 transition">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-slate-900 text-xs">{ev.action}</span>
                        <span className="text-[11px] text-slate-400 whitespace-nowrap">{formatTimeAgo(ev.created_at)}</span>
                      </div>
                      <div className="text-slate-600 text-[11px] flex flex-wrap items-center gap-x-2">
                        <span>
                          Actor: <strong className="text-slate-800">{ev.actor_type}</strong>
                        </span>
                        <span>•</span>
                        <span>
                          Entity: <strong className="text-slate-800">{ev.entity_type}</strong>
                        </span>
                        {ev.to_state && (
                          <>
                            <span>•</span>
                            <span className="text-emerald-700 font-medium">
                              {ev.from_state ?? "init"} &rarr; {ev.to_state}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          )}

          {/* WhatsApp Wire Log */}
          {(activeTab === "all" || activeTab === "whatsapp") && (
            <section className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-emerald-600" />
                  <h2 className="text-sm font-bold text-slate-900">
                    WhatsApp Wire Log ({filteredMessages.length})
                  </h2>
                </div>
                <span className="text-[11px] text-slate-400">Baileys &amp; Cloud API</span>
              </div>

              <div className="divide-y divide-slate-100 max-h-[640px] overflow-y-auto text-xs pr-1">
                {filteredMessages.length === 0 ? (
                  <div className="py-8 text-center text-slate-400">No matching WhatsApp messages</div>
                ) : (
                  filteredMessages.map((m) => {
                    const isOutbound = m.direction === "outbound";
                    return (
                      <div key={m.id} className="py-3 space-y-1.5 hover:bg-slate-50/50 rounded-lg px-2 -mx-2 transition">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5 font-semibold text-xs text-slate-900 min-w-0">
                            {isOutbound ? (
                              <ArrowUpRight className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                            ) : (
                              <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            )}
                            <span className="uppercase text-[11px] font-bold text-slate-700">{m.direction}</span>
                            <span className="text-slate-400">•</span>
                            <span className="capitalize">{m.counterparty_role}</span>
                            <span className="font-mono text-slate-500 font-normal">+{m.counterparty_phone}</span>
                          </div>

                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold uppercase shrink-0 ${
                              m.status === "delivered" || m.status === "sent"
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {m.provider ?? "baileys"} • {m.status}
                          </span>
                        </div>

                        <div className="text-slate-700 text-xs bg-slate-50 p-2.5 rounded-lg border border-slate-100 leading-relaxed font-sans break-words">
                          {m.body}
                        </div>

                        <div className="text-[10px] text-slate-400 flex flex-wrap items-center gap-x-2 font-mono">
                          <span>ID: {m.message_id ? `${m.message_id.slice(0, 16)}...` : "—"}</span>
                          <span>•</span>
                          <span>24h window: {m.within_24h_window ? "active" : "template"}</span>
                          <span>•</span>
                          <span>{formatTimeAgo(m.created_at)}</span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </AppShell>
  );
}
