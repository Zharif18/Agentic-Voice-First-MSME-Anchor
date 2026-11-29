"use client";

import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { formatTimeAgo, useAnchorState } from "@/components/useAnchorState";
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Layers,
  MapPin,
  MessageSquare,
  Phone,
  ShieldCheck,
  Star,
  Truck,
  Users,
} from "lucide-react";

export default function SuppliersPage() {
  const { state, meta, refresh } = useAnchorState();
  const pendingApprovals = state?.approvals.filter((a) => a.status === "pending") ?? [];
  const suppliers = state?.suppliers ?? [];
  const performanceEvents = state?.supplier_performance_events ?? [];

  const avgOnTime = suppliers.length > 0
    ? Math.round(suppliers.reduce((acc, s) => acc + s.on_time_rate, 0) / suppliers.length)
    : 0;
  const avgLeadDays = suppliers.length > 0
    ? (suppliers.reduce((acc, s) => acc + s.avg_lead_time_days, 0) / suppliers.length).toFixed(1)
    : "0";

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
                <Users className="w-5 h-5" />
              </span>
              <h1 className="text-xl font-bold text-slate-900">Verified Supplier CRM &amp; Reliability Ledger</h1>
            </div>
            <p className="text-xs text-slate-600 mt-1">
              Active vendor directory for TeakCraft factory procurement: real WhatsApp routing, delivery lead times, distance from Pune, and automated QC scorecards.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/procurement"
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-medium text-xs inline-flex items-center gap-1.5 shadow-sm transition"
            >
              Open Procurement Dashboard
              <ArrowRight className="w-3.5 h-3.5 text-emerald-400" />
            </Link>
          </div>
        </div>

        {/* Aggregate KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-subtle">
            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Verified Vendors</div>
            <div className="mt-1 text-2xl font-bold text-slate-900 font-mono">{suppliers.length}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Pune &amp; Maharashtra region</div>
          </div>
          <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-subtle">
            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Avg. On-Time Delivery</div>
            <div className="mt-1 text-2xl font-bold text-emerald-700 font-mono">{avgOnTime}%</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Historical fulfillment rating</div>
          </div>
          <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-subtle">
            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Mean Factory Lead Time</div>
            <div className="mt-1 text-2xl font-bold text-slate-900 font-mono">{avgLeadDays} days</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Average dock arrival time</div>
          </div>
          <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-subtle">
            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">QC Event Audits</div>
            <div className="mt-1 text-2xl font-bold text-blue-600 font-mono">{performanceEvents.length}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Recorded vendor scorecards</div>
          </div>
        </div>

        {/* Suppliers Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {suppliers.map((sup) => {
            const events = performanceEvents.filter((e) => e.supplier_id === sup.id);

            return (
              <div
                key={sup.id}
                className="bg-white rounded-xl border border-slate-200 hover:border-slate-300 p-5 space-y-4 shadow-sm hover:shadow-subtle transition flex flex-col justify-between"
              >
                <div className="space-y-3">
                  {/* Top Bar */}
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <h2 className="font-bold text-base text-slate-900">{sup.name}</h2>
                        <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">Contact: {sup.contact_person}</div>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 text-xs font-bold border border-emerald-200">
                      <Star className="w-3.5 h-3.5 fill-emerald-600 text-emerald-600" />
                      {sup.reliability_score.toFixed(0)}/100
                    </span>
                  </div>

                  {/* Vendor Details */}
                  <div className="space-y-1.5 text-xs text-slate-600 pt-1">
                    <div className="flex items-center gap-2">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{sup.city} ({sup.distance_km} km from factory)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="font-mono text-slate-900 font-medium">+{sup.whatsapp_phone}</span>
                    </div>
                    <div className="flex items-center gap-2 font-mono text-[11px] text-slate-500">
                      <span>GSTIN:</span>
                      <span className="text-slate-700">{sup.gstin}</span>
                    </div>
                  </div>

                  {/* Operational Metrics */}
                  <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 p-2.5 rounded-lg border border-slate-200/70 text-xs">
                    <div>
                      <div className="text-[10px] uppercase font-semibold text-slate-400">Avg Lead</div>
                      <div className="font-bold text-slate-900 font-mono mt-0.5">{sup.avg_lead_time_days}d</div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase font-semibold text-slate-400">On-Time</div>
                      <div className="font-bold text-emerald-700 font-mono mt-0.5">{sup.on_time_rate}%</div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase font-semibold text-slate-400">Track Record</div>
                      <div className="font-bold text-slate-900 font-mono mt-0.5">{sup.past_experience_score}/100</div>
                    </div>
                  </div>

                  {/* Supplied Categories */}
                  <div className="space-y-1">
                    <span className="text-[10px] uppercase font-semibold text-slate-400 block">Materials Supplied</span>
                    <div className="flex flex-wrap gap-1.5">
                      {sup.categories.map((cat) => (
                        <span
                          key={cat}
                          className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-medium border border-slate-200/60"
                        >
                          {cat}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Performance Events Ledger */}
                {events && events.length > 0 && (
                  <div className="pt-3 border-t border-slate-100 text-[11px] text-slate-600 space-y-1.5">
                    <span className="text-[10px] uppercase font-semibold text-slate-400 block">Recent Audit Scorecard</span>
                    {events.slice(-2).map((ev) => (
                      <div key={ev.id} className="flex items-center justify-between gap-1 text-[11px]">
                        <span className="font-medium text-slate-800 truncate">
                          {ev.event_type.replace(/_/g, " ")}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`font-mono font-semibold ${
                              ev.score_delta >= 0 ? "text-emerald-700" : "text-rose-700"
                            }`}
                          >
                            {ev.score_delta >= 0 ? `+${ev.score_delta}` : ev.score_delta} pts
                          </span>
                          <span className="text-slate-400">• {formatTimeAgo(ev.created_at)}</span>
                        </div>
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
