"use client";

import { AppShell } from "@/components/AppShell";
import { formatTimeAgo, useAnchorState } from "@/components/useAnchorState";
import { MapPin, Phone, Star, Users } from "lucide-react";

export default function SuppliersPage() {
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
            <Users className="w-5 h-5 text-emerald-600" />
            Supplier CRM & Reliability Ledger
          </h1>
          <p className="text-sm text-slate-600">
            Verified vendor contacts, distance from Pune factory, on-time delivery %, and QC performance events.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(state?.suppliers ?? []).map((sup) => {
            const events = state?.supplier_performance_events.filter(
              (e) => e.supplier_id === sup.id
            );
            return (
              <div key={sup.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-start justify-between">
                  <div>
                    <h2 className="font-semibold text-base text-slate-900">{sup.name}</h2>
                    <div className="text-xs text-slate-500">{sup.contact_person}</div>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 text-xs font-bold">
                    <Star className="w-3 h-3 fill-emerald-600 text-emerald-600" />
                    {sup.reliability_score.toFixed(0)}
                  </span>
                </div>

                <div className="text-xs text-slate-600 space-y-1">
                  <div className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                    {sup.city} ({sup.distance_km} km away)
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                    +{sup.whatsapp_phone}
                  </div>
                  <div className="font-mono text-[11px] text-slate-500">GSTIN: {sup.gstin}</div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 p-2 rounded-lg text-xs">
                  <div>
                    <div className="text-slate-500">Lead</div>
                    <div className="font-semibold">{sup.avg_lead_time_days}d</div>
                  </div>
                  <div>
                    <div className="text-slate-500">On-Time</div>
                    <div className="font-semibold">{sup.on_time_rate}%</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Exp.</div>
                    <div className="font-semibold">{sup.past_experience_score}</div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1">
                  {sup.categories.map((cat) => (
                    <span
                      key={cat}
                      className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px]"
                    >
                      {cat}
                    </span>
                  ))}
                </div>

                {events && events.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-600 space-y-1">
                    {events.slice(-2).map((ev) => (
                      <div key={ev.id}>
                        <span className="font-medium">{ev.event_type.replace(/_/g, " ")}</span> (
                        {ev.score_delta >= 0 ? `+${ev.score_delta}` : ev.score_delta}) •{" "}
                        {formatTimeAgo(ev.created_at)}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </AppShell>
  );
}
