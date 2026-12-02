"use client";

import { useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { OwnerVoiceBar } from "@/components/OwnerVoiceBar";
import { formatInr, formatShortDate, formatTimeAgo, JOB_STATE_LABELS, useAnchorState } from "@/components/useAnchorState";
import { useVoiceUiAction } from "@/components/useVoiceUiAction";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Award,
  Box,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock,
  Layers,
  MessageCircle,
  MessageSquare,
  PlayCircle,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Truck,
  Users,
  Volume2,
  Wifi,
} from "lucide-react";

export default function OverviewPage() {
  const { state, meta, loading, refresh } = useAnchorState();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const pendingApprovals = state?.approvals.filter((a) => a.status === "pending") ?? [];
  const shortages = state?.job_materials.filter((jm) => jm.shortage_qty > 0) ?? [];
  const waConn = state?.whatsapp_connections[0];
  const enquiries = state?.enquiries ?? [];
  const customers = state?.customers ?? [];
  const jobs = state?.jobs ?? [];
  const materials = state?.materials ?? [];

  const readyEnquiries = enquiries.filter(
    (e) => e.status === "awaiting_owner_followup" || e.status === "awaiting_owner_review"
  );

  const latestComparison = state?.quotation_comparisons
    ? [...state.quotation_comparisons].reverse()[0]
    : undefined;
  const latestScores = latestComparison
    ? (state?.supplier_scores ?? [])
        .filter((s) => s.comparison_id === latestComparison.id)
        .sort((a, b) => a.rank - b.rank)
    : [];
  const latestRfq = latestComparison
    ? state?.rfqs.find((r) => r.id === latestComparison.rfq_id)
    : undefined;

  function playBriefingSpeech() {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setToast("Speech synthesis is not supported in this browser.");
      return;
    }
    if (!latestComparison) return;
    window.speechSynthesis.cancel();
    const topScore = latestScores[0];
    const topRow = latestComparison.normalized_rows.find(
      (r) => r.quotation_id === topScore?.quotation_id
    );
    const spoken = `While you were away, ${latestComparison.normalized_rows.length} supplier quotes arrived for ${
      latestRfq?.rfq_number ?? "your RFQ"
    }. ${
      topRow
        ? `Top recommendation is ${topRow.supplier_name}, total landed rupees ${Math.round(
            topRow.total_landed_inr
          )}, delivery in ${topRow.lead_time_days} days.`
        : ""
    } Your explicit approval is required before selecting a supplier or creating a purchase order.`;
    const utter = new SpeechSynthesisUtterance(spoken);
    utter.lang = "en-IN";
    window.speechSynthesis.speak(utter);
  }

  async function sendBriefingToWhatsApp() {
    const res = await fetch("/api/owner/briefing", { method: "POST" });
    const json = await res.json();
    setToast(json.sent ? "Briefing summary dispatched to owner WhatsApp." : json.summaryText || "Prepared briefing.");
    await refresh();
  }

  useVoiceUiAction(
    ["listen_briefing"],
    () => {
      playBriefingSpeech();
    },
    Boolean(state)
  );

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
        {/* Top Header & Factory Context */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2 border-b border-slate-200">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono text-emerald-800 bg-emerald-50 w-fit px-2.5 py-0.5 rounded-full border border-emerald-200">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              <span>FACTORY OPERATIONS COMMAND • LIVE</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900 mt-1">
              TeakCraft Modular Furniture
            </h1>
            <p className="text-xs text-slate-600 mt-0.5">
              Pune MIDC • Direct WhatsApp Sales, Production BOMs, Material Shortages &amp; RFQs.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <Link
              href="/demo"
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shadow-sm transition"
            >
              <PlayCircle className="w-4 h-4 text-emerald-400" />
              <span>3-Min Demo Script</span>
            </Link>
          </div>
        </div>

        {/* Global Toast Notification */}
        {toast && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 text-xs flex items-center justify-between shadow-xs animate-in fade-in">
            <span className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              {toast}
            </span>
            <button onClick={() => setToast(null)} className="underline hover:no-underline font-medium">
              Dismiss
            </button>
          </div>
        )}

        {/* Priority 1: Attention Required Alert Banner */}
        {pendingApprovals.length > 0 && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-xs">
            <div className="flex items-start sm:items-center gap-3">
              <div className="p-2 rounded-lg bg-amber-500 text-slate-950 shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <div className="font-bold text-xs uppercase tracking-wider text-amber-800">
                  Owner Action Required
                </div>
                <div className="text-sm font-semibold text-slate-900 mt-0.5">
                  You have {pendingApprovals.length} pending decision{pendingApprovals.length > 1 ? "s" : ""} awaiting your authorization.
                </div>
                <div className="text-xs text-slate-600 mt-0.5">
                  {pendingApprovals.map((a) => a.title).join(" • ")}
                </div>
              </div>
            </div>
            <Link
              href="/approvals"
              className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 shrink-0 transition"
            >
              <span>Review Approvals</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        )}

        {/* Priority 2: Owner Push-to-Talk Voice Command */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-5">
          <OwnerVoiceBar
            enquiries={state?.enquiries ?? []}
            customers={state?.customers ?? []}
            onCompleted={refresh}
          />
        </section>

        {/* Priority 3: While You Were Away — Executive Supplier Quote Briefing */}
        {latestComparison && (
          <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="p-1 rounded bg-emerald-100 text-emerald-800">
                    <Sparkles className="w-3.5 h-3.5" />
                  </span>
                  <h2 className="font-bold text-sm text-slate-900">
                    While You Were Away — Supplier Quotes Received ({latestRfq?.rfq_number ?? "RFQ"})
                  </h2>
                </div>
                <p className="text-xs text-slate-600 max-w-2xl">{latestComparison.summary}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={playBriefingSpeech}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold transition"
                >
                  <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Listen Briefing</span>
                </button>
                <button
                  type="button"
                  onClick={sendBriefingToWhatsApp}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 font-medium transition"
                >
                  <Send className="w-3 h-3 text-slate-500" />
                  <span>Send to WA</span>
                </button>
              </div>
            </div>

            {/* Mobile Quote Comparison Cards */}
            <div className="md:hidden space-y-2.5">
              {latestScores.map((sc) => {
                const row = latestComparison.normalized_rows.find(
                  (r) => r.quotation_id === sc.quotation_id
                );
                if (!row) return null;
                const isTop = sc.rank === 1;
                return (
                  <div
                    key={sc.id}
                    className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                      isTop
                        ? "bg-emerald-50/50 border-emerald-200"
                        : "bg-slate-50/60 border-slate-200"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 flex items-center gap-1.5 min-w-0 truncate">
                        {isTop ? (
                          <span className="inline-flex items-center gap-0.5 text-amber-600 font-bold shrink-0">
                            <Award className="w-3.5 h-3.5" /> #1
                          </span>
                        ) : (
                          <span className="text-slate-500 shrink-0">#{sc.rank}</span>
                        )}
                        <span className="truncate">{row.supplier_name}</span>
                      </span>
                      <span className="font-bold text-slate-900 tabular-nums shrink-0">
                        {formatInr(row.total_landed_inr)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                      <span>Lead: {row.lead_time_days} days</span>
                      {isTop && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                          AI Pick (Needs Approval)
                        </span>
                      )}
                    </div>
                    {!isTop && sc.rationale && (
                      <div className="text-[11px] text-slate-500">{sc.rationale}</div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop Comparison Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="p-2.5 w-16 text-center">Rank</th>
                    <th className="p-2.5 w-56">Supplier</th>
                    <th className="p-2.5 w-32 text-right">Total Landed Cost</th>
                    <th className="p-2.5 w-28 text-center">Lead Time</th>
                    <th className="p-2.5 min-w-[200px]">Recommendation Analysis</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {latestScores.map((sc) => {
                    const row = latestComparison.normalized_rows.find(
                      (r) => r.quotation_id === sc.quotation_id
                    );
                    if (!row) return null;
                    const isTop = sc.rank === 1;
                    return (
                      <tr key={sc.id} className={isTop ? "bg-emerald-50/40 font-medium" : ""}>
                        <td className="p-2.5 text-center">
                          {isTop ? (
                            <span className="inline-flex items-center gap-1 text-amber-600 font-bold">
                              <Award className="w-3.5 h-3.5" /> #1
                            </span>
                          ) : (
                            <span className="text-slate-600">#{sc.rank}</span>
                          )}
                        </td>
                        <td className="p-2.5 font-semibold text-slate-900">{row.supplier_name}</td>
                        <td className="p-2.5 text-right font-bold text-slate-900 tabular-nums">
                          {formatInr(row.total_landed_inr)}
                        </td>
                        <td className="p-2.5 text-center text-slate-700">{row.lead_time_days} days</td>
                        <td className="p-2.5">
                          {isTop ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                              AI Pick: Lowest Landed Cost &amp; High Reliability (Needs Approval)
                            </span>
                          ) : (
                            <span className="text-slate-500 text-[11px]">{sc.rationale}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* 4-Stat Executive KPI Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Link
            href="/inbox"
            className="group p-4 bg-white rounded-xl border border-slate-200 hover:border-emerald-500 transition shadow-xs flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                <span>Customer Pipeline</span>
                <MessageSquare className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 transition" />
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2 tabular-nums">
                {enquiries.length} Inquiries
              </div>
            </div>
            <div className="text-[11px] text-emerald-700 font-semibold mt-3 flex items-center gap-1">
              <span>{readyEnquiries.length} ready for follow-up</span>
              <ChevronRight className="w-3 h-3 group-hover:translate-x-0.5 transition" />
            </div>
          </Link>

          <Link
            href="/jobs"
            className="group p-4 bg-white rounded-xl border border-slate-200 hover:border-emerald-500 transition shadow-xs flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                <span>Production Jobs</span>
                <ClipboardList className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 transition" />
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2 tabular-nums">
                {jobs.length} Active Jobs
              </div>
            </div>
            <div className="text-[11px] text-slate-600 mt-3 truncate font-medium">
              {jobs[0] ? `${jobs[0].job_code} (${JOB_STATE_LABELS[jobs[0].status]})` : "No jobs"}
            </div>
          </Link>

          <Link
            href="/inventory"
            className="group p-4 bg-white rounded-xl border border-slate-200 hover:border-emerald-500 transition shadow-xs flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                <span>Inventory Shortages</span>
                <Box className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 transition" />
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2 tabular-nums">
                {shortages.length > 0 ? (
                  <span className="text-rose-600">{shortages.length} Shortages</span>
                ) : (
                  <span className="text-emerald-700">Healthy</span>
                )}
              </div>
            </div>
            <div className="text-[11px] text-slate-600 mt-3 font-medium">
              {shortages.length > 0 ? "Requires RFQ replenishment" : "All BOM items in stock"}
            </div>
          </Link>

          <Link
            href="/approvals"
            className="group p-4 bg-white rounded-xl border border-slate-200 hover:border-emerald-500 transition shadow-xs flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                <span>Pending Approvals</span>
                <ShieldCheck className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 transition" />
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2 tabular-nums">
                {pendingApprovals.length > 0 ? (
                  <span className="text-amber-600">{pendingApprovals.length} Gated</span>
                ) : (
                  <span className="text-emerald-700">0 Pending</span>
                )}
              </div>
            </div>
            <div className="text-[11px] text-slate-600 mt-3 font-medium">
              Human-in-the-loop control
            </div>
          </Link>
        </section>

        {/* 2-Column Command Grid: Leads Ready for Follow-up vs Factory Shortages */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Left Column: Customer Inquiries Ready for Follow-up */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                  <MessageCircle className="w-4 h-4 text-emerald-600" />
                  Customer Leads Ready for Confirmation ({readyEnquiries.length})
                </h3>
                <p className="text-[11px] text-slate-500">
                  Customers who replied with specs &amp; are awaiting owner order placement.
                </p>
              </div>
              <Link
                href="/inbox"
                className="text-xs text-emerald-700 font-semibold hover:underline flex items-center gap-1"
              >
                <span>View All</span>
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>

            <div className="divide-y divide-slate-100">
              {readyEnquiries.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  No leads awaiting confirmation. Submit inquiries from the{" "}
                  <Link href="/shop" className="text-emerald-600 underline font-medium">
                    Storefront
                  </Link>
                  .
                </div>
              ) : (
                readyEnquiries.slice(0, 4).map((enq) => {
                  const cust = customers.find((c) => c.id === enq.customer_id);
                  return (
                    <div key={enq.id} className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
                      <div className="min-w-0">
                        <div className="font-semibold text-xs text-slate-900 flex flex-wrap items-center gap-2">
                          <span>{cust?.name || "Customer"}</span>
                          <span className="text-[10px] font-mono font-medium text-slate-400">
                            {enq.enquiry_code}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 mt-0.5 break-words">
                          {enq.quantity}x {enq.product_name} • {formatInr(enq.estimated_quote_inr ?? 0)}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                          +{cust?.whatsapp_phone} • {enq.delivery_location || cust?.city || "Pune"}
                        </div>
                      </div>

                      <Link
                        href="/inbox"
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px] shrink-0 w-fit"
                      >
                        Review &amp; Place Order
                      </Link>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Column: Material Shortages & RFQs */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                  <Box className="w-4 h-4 text-amber-600" />
                  Material Shortages &amp; RFQs ({shortages.length})
                </h3>
                <p className="text-[11px] text-slate-500">
                  Calculated by Planning Agent against Available-to-Promise inventory.
                </p>
              </div>
              <Link
                href="/procurement"
                className="text-xs text-emerald-700 font-semibold hover:underline flex items-center gap-1"
              >
                <span>Procurement Hub</span>
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>

            <div className="divide-y divide-slate-100">
              {shortages.length === 0 ? (
                <div className="py-8 text-center text-xs text-emerald-700 font-medium">
                  ✓ All confirmed jobs have sufficient raw materials in stock.
                </div>
              ) : (
                shortages.slice(0, 4).map((sh) => {
                  const mat = materials.find((m) => m.id === sh.material_id);
                  const job = jobs.find((j) => j.id === sh.job_id);
                  return (
                    <div key={sh.id} className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
                      <div className="min-w-0">
                        <div className="font-semibold text-xs text-slate-900 flex flex-wrap items-center gap-2">
                          <span>{mat?.name}</span>
                          <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-rose-100 text-rose-800 shrink-0">
                            Shortage: {sh.shortage_qty} {mat?.unit}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Job: <strong>{job?.job_code}</strong> • Required: {sh.required_qty} {mat?.unit}
                        </div>
                      </div>

                      <Link
                        href="/procurement"
                        className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold text-[11px] shrink-0 w-fit"
                      >
                        RFQ Broadcast
                      </Link>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
