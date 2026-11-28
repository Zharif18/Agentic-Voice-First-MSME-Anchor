"use client";

import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { formatInr, formatShortDate, JOB_STATE_LABELS, useAnchorState } from "@/components/useAnchorState";
import { JOB_LIFECYCLE_STATES } from "@/lib/types/domain";
import { ArrowRight, ClipboardList } from "lucide-react";

export default function JobsPage() {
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
            <ClipboardList className="w-5 h-5 text-emerald-600" />
            Job Board (22-State Manufacturing Lifecycle)
          </h1>
          <p className="text-sm text-slate-600">
            Track confirmed orders from BOM & shortage detection through RFQ, PO, GRN, production, and dispatch.
          </p>
        </div>

        {/* Lifecycle State Strip */}
        <div className="bg-white rounded-xl border border-slate-200 p-3 overflow-x-auto">
          <div className="flex items-center gap-1.5 min-w-max">
            {JOB_LIFECYCLE_STATES.map((st) => {
              const count = state?.jobs.filter((j) => j.status === st).length ?? 0;
              return (
                <span
                  key={st}
                  className={`px-2 py-1 rounded text-[11px] font-medium border ${
                    count > 0
                      ? "bg-emerald-600 text-white border-emerald-600"
                      : "bg-slate-50 text-slate-500 border-slate-200"
                  }`}
                >
                  {JOB_STATE_LABELS[st]} {count > 0 ? `(${count})` : ""}
                </span>
              );
            })}
          </div>
        </div>

        {/* Job Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(state?.jobs ?? [])
            .slice()
            .reverse()
            .map((job) => {
              const customer = state?.customers.find((c) => c.id === job.customer_id);
              const shortages =
                state?.job_materials.filter((jm) => jm.job_id === job.id && jm.shortage_qty > 0) ??
                [];
              return (
                <div
                  key={job.id}
                  className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-slate-700">
                        {job.job_code}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700">
                        {JOB_STATE_LABELS[job.status]}
                      </span>
                    </div>
                    <h2 className="font-semibold text-base text-slate-900">{job.title}</h2>
                    <div className="text-xs text-slate-600">
                      Customer: {customer?.name} ({customer?.company_name})
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-2.5 rounded-lg">
                      <div>Qty: {job.quantity} units</div>
                      <div>Agreed: {formatInr(job.agreed_price_inr)}</div>
                      <div>Target: {formatShortDate(job.target_delivery_date)}</div>
                      <div>Location: {job.delivery_location ?? "Pune"}</div>
                    </div>
                    {shortages.length > 0 && (
                      <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
                        Material Shortage: {shortages.map((s) => `${s.shortage_qty} units`).join(", ")}
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                    <span className="text-xs text-slate-500">
                      {job.timeline.length} timeline events
                    </span>
                    <Link
                      href={`/jobs/${job.id}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                    >
                      Open Job Detail <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              );
            })}
        </div>
      </div>
    </AppShell>
  );
}
