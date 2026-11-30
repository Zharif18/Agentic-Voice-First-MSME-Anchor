"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { formatInr, formatShortDate, JOB_STATE_LABELS, useAnchorState } from "@/components/useAnchorState";
import { useVoiceUiAction } from "@/components/useVoiceUiAction";
import { findBestFuzzyMatch } from "@/lib/voice/ui-actions";
import { JOB_LIFECYCLE_STATES, JobLifecycleState } from "@/lib/types/domain";
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  CheckCircle2,
  ChevronRight,
  Clock,
  Filter,
  Layers,
  Search,
  Truck,
  Wrench,
} from "lucide-react";

export default function JobsPage() {
  const router = useRouter();
  const { state, meta, refresh } = useAnchorState();
  const [selectedState, setSelectedState] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const pendingApprovals = state?.approvals.filter((a) => a.status === "pending") ?? [];
  const jobs = state?.jobs ?? [];
  const customers = state?.customers ?? [];
  const jobMaterials = state?.job_materials ?? [];

  useVoiceUiAction(
    ["filter_jobs", "inspect_job"],
    (payload) => {
      if (payload.action === "filter_jobs") {
        if (payload.clear) {
          setSelectedState("all");
          setSearchQuery("");
          return;
        }
        if (payload.tab) {
          const matchedState =
            payload.tab.toLowerCase() === "all"
              ? "all"
              : JOB_LIFECYCLE_STATES.find(
                  (s) =>
                    s.toLowerCase().includes(payload.tab!.toLowerCase()) ||
                    JOB_STATE_LABELS[s].toLowerCase().includes(payload.tab!.toLowerCase())
                ) ?? "all";
          setSelectedState(matchedState);
        }
        if (payload.search !== undefined) {
          setSearchQuery(payload.search);
        } else if (payload.target && !payload.tab) {
          setSearchQuery(payload.target);
        }
        return;
      }

      if (payload.action === "inspect_job") {
        const match =
          (payload.target
            ? findBestFuzzyMatch(payload.target, jobs, (j) => {
                const c = customers.find((cust) => cust.id === j.customer_id);
                return `${j.job_code} ${j.title} ${c?.name ?? ""}`;
              })
            : null) ?? jobs[jobs.length - 1];
        if (match) {
          router.push(`/jobs/${match.id}`);
        }
      }
    },
    Boolean(state)
  );

  // Filter jobs
  const filteredJobs = jobs
    .slice()
    .reverse()
    .filter((j) => {
      if (selectedState !== "all" && j.status !== selectedState) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const cust = customers.find((c) => c.id === j.customer_id);
        return (
          j.job_code.toLowerCase().includes(q) ||
          j.title.toLowerCase().includes(q) ||
          (cust?.name ?? "").toLowerCase().includes(q) ||
          (cust?.company_name ?? "").toLowerCase().includes(q)
        );
      }
      return true;
    });

  const activeJobsCount = jobs.filter((j) => j.status !== "completed" && j.status !== "cancelled").length;
  const shortageJobsCount = jobs.filter((j) =>
    jobMaterials.some((jm) => jm.job_id === j.id && jm.shortage_qty > 0)
  ).length;
  const totalWipValue = jobs
    .filter((j) => j.status !== "completed" && j.status !== "cancelled")
    .reduce((sum, j) => sum + (j.agreed_price_inr ?? 0), 0);

  return (
    <AppShell
      meta={meta}
      waConnection={state?.whatsapp_connections[0]}
      pendingApprovalsCount={pendingApprovals.length}
      onResetDemo={refresh}
    >
      <div className="space-y-6">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-emerald-100 text-emerald-800">
                <Layers className="w-5 h-5" />
              </span>
              <h1 className="text-xl font-bold text-slate-900">Production Jobs &amp; Lifecycle Board</h1>
            </div>
            <p className="text-xs text-slate-600 mt-1">
              Autonomous manufacturing orchestrator: BOM generation, inventory reservation, shortage RFQ broadcast, and production floor tracking.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/inbox"
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-medium text-xs inline-flex items-center gap-1.5 shadow-sm transition"
            >
              Confirm New Inquiries
              <ArrowRight className="w-3.5 h-3.5 text-emerald-400" />
            </Link>
          </div>
        </div>

        {/* Operational KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-subtle">
            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Active WIP Jobs</div>
            <div className="mt-1 text-2xl font-bold text-slate-900 font-mono">{activeJobsCount}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Under manufacturing pipeline</div>
          </div>
          <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-subtle">
            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Total Pipeline Value</div>
            <div className="mt-1 text-2xl font-bold text-emerald-700 font-mono">{formatInr(totalWipValue)}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Committed factory revenue</div>
          </div>
          <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-subtle">
            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Shortage Alerts</div>
            <div className={`mt-1 text-2xl font-bold font-mono ${shortageJobsCount > 0 ? "text-amber-600" : "text-slate-900"}`}>
              {shortageJobsCount}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Triggered RFQ broadcasts</div>
          </div>
          <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-subtle">
            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Governance Approvals</div>
            <div className={`mt-1 text-2xl font-bold font-mono ${pendingApprovals.length > 0 ? "text-blue-600" : "text-slate-900"}`}>
              {pendingApprovals.length}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Pending owner sign-off</div>
          </div>
        </div>

        {/* Filter bar & Search */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-3.5 h-3.5 absolute left-3 top-3 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by job code, customer, or product..."
              className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-900"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
            <button
              onClick={() => setSelectedState("all")}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
                selectedState === "all"
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              All Jobs ({jobs.length})
            </button>
            {JOB_LIFECYCLE_STATES.map((st) => {
              const count = jobs.filter((j) => j.status === st).length;
              if (count === 0 && selectedState !== st) return null;
              return (
                <button
                  key={st}
                  onClick={() => setSelectedState(st)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
                    selectedState === st
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {JOB_STATE_LABELS[st]} ({count})
                </button>
              );
            })}
          </div>
        </div>

        {/* Job Cards Matrix */}
        <div className="space-y-3">
          {filteredJobs.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500 text-xs">
              No production jobs match the selected filters.
            </div>
          ) : (
            filteredJobs.map((job) => {
              const customer = customers.find((c) => c.id === job.customer_id);
              const shortages = jobMaterials.filter((jm) => jm.job_id === job.id && jm.shortage_qty > 0);
              const isShortage = shortages.length > 0;
              const hasCompleted = job.status === "completed";

              return (
                <div
                  key={job.id}
                  className="bg-white rounded-xl border border-slate-200 hover:border-slate-300 p-4 shadow-sm transition hover:shadow-subtle"
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    {/* Primary Left Details */}
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-slate-900 px-2 py-0.5 bg-slate-100 rounded border border-slate-200">
                          {job.job_code}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                            hasCompleted
                              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                              : isShortage
                              ? "bg-amber-50 text-amber-800 border-amber-200"
                              : "bg-blue-50 text-blue-800 border-blue-200"
                          }`}
                        >
                          {JOB_STATE_LABELS[job.status]}
                        </span>
                        <span className="text-slate-400 text-xs hidden sm:inline">•</span>
                        <span className="text-xs text-slate-500">
                          Target: <strong className="text-slate-700">{formatShortDate(job.target_delivery_date)}</strong>
                        </span>
                      </div>

                      <h2 className="text-sm font-bold text-slate-900 line-clamp-2 sm:truncate">
                        {job.title}
                      </h2>

                      <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-4 gap-y-1">
                        <span>
                          Customer: <strong className="text-slate-900">{customer?.name ?? "Customer"}</strong> ({customer?.company_name ?? "Direct"})
                        </span>
                        <span>
                          Quantity: <strong className="text-slate-900">{job.quantity} units</strong>
                        </span>
                        <span>
                          Value: <strong className="text-emerald-700 font-mono">{formatInr(job.agreed_price_inr)}</strong>
                        </span>
                        <span>
                          Dispatch: <strong className="text-slate-800">{job.delivery_location ?? "Pune Factory"}</strong>
                        </span>
                      </div>

                      {isShortage && (
                        <div className="p-2 rounded-lg bg-amber-50/80 border border-amber-200 text-amber-900 text-xs flex items-center gap-2 mt-2">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span>
                            Raw Material Shortage:{" "}
                            {shortages.map((s) => {
                              const mat = state?.materials.find((m) => m.id === s.material_id);
                              return `${mat?.name ?? "Material"} (${s.shortage_qty} ${mat?.unit ?? "units"})`;
                            }).join(", ")}.
                            Automated RFQ has been broadcasted to verified plywood vendors.
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Right Action Drilldown */}
                    <div className="flex items-center gap-3 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                      <div className="text-right hidden sm:block">
                        <div className="text-[11px] text-slate-400">Events Logged</div>
                        <div className="text-xs font-semibold text-slate-700">{job.timeline?.length ?? 0} milestones</div>
                      </div>
                      <Link
                        href={`/jobs/${job.id}`}
                        className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition shadow-sm"
                      >
                        Inspect BOM &amp; Stepper
                        <ChevronRight className="w-3.5 h-3.5 text-emerald-400" />
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </AppShell>
  );
}
