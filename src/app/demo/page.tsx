"use client";

import { useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { useAnchorState } from "@/components/useAnchorState";
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Layers,
  PlayCircle,
  RefreshCw,
  Sparkles,
  Terminal,
} from "lucide-react";

const DEMO_STEPS = [
  "1. Customer sends a WhatsApp enquiry (30 Executive Workstations, Pune, 18 days)",
  "2. Sales Agent extracts specs & replies asking clarifying details",
  "3. Customer requests sample photos & swatches",
  "4. Sales Agent sends sample gallery link & schedules follow-up",
  "5. Owner confirms the order",
  "6. Planning Agent creates Job / Work Order & 3-item BOM",
  "7. Inventory Agent detects 18mm BWR Plywood shortage & creates PR",
  "8. Owner approves the Purchase Requisition",
  "9. Procurement Agent creates RFQ & selects verified suppliers",
  "10. Owner approves sending the RFQ",
  "11. WhatsApp RFQs dispatched to suppliers with secure links",
  "12. Supplier quotes submitted via mobile link / simulation mode",
  "13. Procurement Agent normalizes & ranks suppliers (Supplier C #1)",
  "14. Owner approves Supplier C (Precision Wood & Hardware Co.)",
  "15. System creates Draft Purchase Order",
  "16. Owner approves the Purchase Order",
  "17. PO sent via WhatsApp & Job Timeline updated",
];

export default function DemoRunnerPage() {
  const { state, meta, refresh } = useAnchorState();
  const [completedIndex, setCompletedIndex] = useState<number>(-1);
  const [running, setRunning] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [createdJobId, setCreatedJobId] = useState<string | null>(null);

  const pendingApprovals = state?.approvals.filter((a) => a.status === "pending") ?? [];

  async function runFullEndToEndDemo() {
    setRunning(true);
    setLog([]);
    setCompletedIndex(-1);
    const pushLog = (line: string, stepIdx: number) => {
      setLog((prev) => [...prev, line]);
      setCompletedIndex(stepIdx);
    };

    try {
      // Reset seed cleanly first
      await fetch("/api/demo/seed", { method: "POST" });

      // Steps 1-2: Customer WhatsApp enquiry -> Sales Agent reply
      const r1 = await fetch("/api/enquiries/simulate-message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fromPhone: "919899001122",
          senderName: "Karan Malhotra",
          body: "Hi, we need 30 Modular Teak Executive Workstations for our Pune office in 18 days.",
        }),
      }).then((r) => r.json());
      const enqId = r1.result.enquiry.id;
      pushLog(`Customer enquiry ${r1.result.enquiry.enquiry_code} captured.`, 1);

      // Steps 3-4: Sample request -> sample link + follow-up
      await fetch("/api/enquiries/simulate-message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fromPhone: "919899001122",
          senderName: "Karan Malhotra",
          body: "Please share sample photos and laminate swatch details.",
        }),
      });
      pushLog("Sample gallery link sent & 24h follow-up scheduled.", 3);

      // Steps 5-7: Owner confirms order -> Job + BOM + Inventory shortage + PR
      const rConfirm = await fetch(`/api/enquiries/${enqId}/confirm`, { method: "POST" }).then((r) =>
        r.json()
      );
      const job = rConfirm.result.job;
      setCreatedJobId(job.id);
      const prApproval = rConfirm.result.prApproval;
      pushLog(
        `Order confirmed -> ${job.job_code} created with BOM, shortage detected & ${rConfirm.result.pr?.pr_number} raised.`,
        6
      );

      // Steps 8-9: Owner approves PR -> Procurement Agent creates RFQ
      if (prApproval) {
        await fetch(`/api/approvals/${prApproval.id}/decide`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ decision: "approve", channel: "dashboard" }),
        });
      }
      pushLog("Owner approved PR -> RFQ drafted for verified suppliers.", 8);

      // Steps 10-11: Owner approves RFQ send -> WhatsApp RFQs dispatched
      let st = await fetch("/api/state").then((r) => r.json());
      const rfq = st.state.rfqs.find((r: { job_id: string }) => r.job_id === job.id);
      const rfqApp = st.state.approvals.find(
        (a: { job_id: string; approval_type: string; status: string }) =>
          a.job_id === job.id && a.approval_type === "rfq_send" && a.status === "pending"
      );
      if (rfqApp) {
        await fetch(`/api/approvals/${rfqApp.id}/decide`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ decision: "approve", channel: "whatsapp" }),
        });
      }
      pushLog(`Owner approved ${rfq.rfq_number} -> WhatsApp RFQs dispatched to verified suppliers.`, 10);

      // Steps 12-13: Simulate supplier quotes -> Normalize & Rank
      await fetch(`/api/rfqs/${rfq.id}/simulate-quotes`, { method: "POST" });
      pushLog("Supplier quotes received, normalized & ranked (Supplier C #1).", 12);

      // Steps 14-15: Owner approves Supplier C -> Draft PO created
      st = await fetch("/api/state").then((r) => r.json());
      const supApp = st.state.approvals.find(
        (a: { job_id: string; approval_type: string; status: string }) =>
          a.job_id === job.id && a.approval_type === "supplier_selection" && a.status === "pending"
      );
      if (supApp) {
        await fetch(`/api/approvals/${supApp.id}/decide`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ decision: "approve", channel: "whatsapp" }),
        });
      }
      pushLog("Owner approved Supplier C -> Draft PO created.", 14);

      // Steps 16-17: Owner approves PO -> PO sent & Job timeline updated
      st = await fetch("/api/state").then((r) => r.json());
      const poApp = st.state.approvals.find(
        (a: { job_id: string; approval_type: string; status: string }) =>
          a.job_id === job.id && a.approval_type === "purchase_order" && a.status === "pending"
      );
      if (poApp) {
        await fetch(`/api/approvals/${poApp.id}/decide`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ decision: "approve", channel: "dashboard" }),
        });
      }
      pushLog("Owner approved PO -> Dispatched via WhatsApp & Job timeline updated!", 16);

      await refresh();
    } catch (err) {
      setLog((prev) => [...prev, `Error: ${err instanceof Error ? err.message : "Failed"}`]);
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
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-emerald-100 text-emerald-800">
                <PlayCircle className="w-5 h-5" />
              </span>
              <h1 className="text-xl font-bold text-slate-900">3-Minute Executive Demo Orchestrator</h1>
            </div>
            <p className="text-xs text-slate-600 mt-1">
              Autonomous walkthrough executing the full 17-step manufacturing cycle: WhatsApp enquiry, BOM generation, inventory shortage, RFQ broadcast, quotation comparison, and PO dispatch.
            </p>
          </div>

          <div className="flex gap-2">
            <button
              disabled={running}
              onClick={runFullEndToEndDemo}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition shadow-card disabled:opacity-50"
            >
              {running ? <RefreshCw className="w-4 h-4 animate-spin" /> : <PlayCircle className="w-4 h-4" />}
              {running ? "Executing 17-Step Cycle..." : "Run 17-Step Demo"}
            </button>
          </div>
        </div>

        {createdJobId && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-3 shadow-subtle animate-in fade-in">
            <div className="flex items-center gap-2 text-xs font-medium text-emerald-950">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <span>Full lifecycle execution completed! Inspect the newly generated Job, BOM, and Purchase Order.</span>
            </div>
            <Link
              href={`/jobs/${createdJobId}`}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition"
            >
              Inspect Job Lifecycle <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Checklist */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
            <h2 className="font-bold text-sm text-slate-900 mb-1 flex items-center justify-between">
              <span>17-Step Manufacturing Pipeline</span>
              <span className="text-xs font-normal text-slate-400">
                {completedIndex >= 0 ? `${completedIndex + 1}/17 completed` : "Ready"}
              </span>
            </h2>

            <div className="space-y-1.5">
              {DEMO_STEPS.map((step, idx) => {
                const done = idx <= completedIndex;
                return (
                  <div
                    key={idx}
                    className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs transition ${
                      done
                        ? "bg-emerald-50/80 text-emerald-950 font-medium border border-emerald-200/60"
                        : "bg-slate-50/70 text-slate-600 border border-transparent"
                    }`}
                  >
                    <CheckCircle2
                      className={`w-4 h-4 shrink-0 ${done ? "text-emerald-600" : "text-slate-300"}`}
                    />
                    <span className="leading-snug">{step}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Realtime Terminal Execution Trace */}
          <div className="bg-slate-950 text-slate-100 rounded-xl border border-slate-800 p-5 shadow-elevated space-y-3 flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-xs font-mono font-bold text-emerald-400">
                <Terminal className="w-4 h-4" />
                <span>Live Execution Terminal</span>
              </div>
              <span className="text-[10px] uppercase font-mono text-slate-400">Agentic Orchestrator</span>
            </div>

            <div className="flex-1 min-h-[360px] max-h-[600px] overflow-y-auto space-y-2 font-mono text-xs pr-1">
              {log.length === 0 ? (
                <div className="text-slate-500 text-xs py-12 text-center">
                  Click &ldquo;Run 17-Step Demo&rdquo; above to execute every agent, inventory ATP check, RFQ broadcast, and WhatsApp dispatch step live against the database.
                </div>
              ) : (
                log.map((line, i) => (
                  <div key={i} className="text-emerald-300 flex items-start gap-2">
                    <span className="text-emerald-500 font-bold shrink-0">&gt;</span>
                    <span className="leading-relaxed">{line}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
