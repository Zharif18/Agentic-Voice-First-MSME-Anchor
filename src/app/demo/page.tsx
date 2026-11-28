"use client";

import { useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { useAnchorState } from "@/components/useAnchorState";
import { CheckCircle2, PlayCircle, RefreshCw } from "lucide-react";

const DEMO_STEPS = [
  "1. Customer sends a WhatsApp enquiry (30 Executive Workstations, Pune, 18 days)",
  "2. Sales Agent extracts specs & replies asking clarifying details",
  "3. Customer requests sample photos & swatches",
  "4. Sales Agent sends sample gallery link & schedules follow-up",
  "5. Owner confirms the order",
  "6. Planning Agent creates Job / Work Order & 3-item BOM",
  "7. Inventory Agent detects 18mm BWR Plywood shortage & creates PR",
  "8. Owner approves the Purchase Requisition",
  "9. Procurement Agent creates RFQ & selects 3 suppliers",
  "10. Owner approves sending the RFQ",
  "11. WhatsApp RFQs dispatched to 3 suppliers with secure links",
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
      pushLog("Owner approved PR -> RFQ drafted for 3 suppliers.", 8);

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
      pushLog(`Owner approved ${rfq.rfq_number} -> WhatsApp RFQs dispatched to 3 suppliers.`, 10);

      // Steps 12-13: Simulate 3 supplier quotes -> Normalize & Rank
      await fetch(`/api/rfqs/${rfq.id}/simulate-quotes`, { method: "POST" });
      pushLog("3 supplier quotes received, normalized & ranked (Supplier C #1).", 12);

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
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <PlayCircle className="w-5 h-5 text-emerald-600" />
              3-Minute End-to-End Demo Runner
            </h1>
            <p className="text-sm text-slate-600">
              Executes the complete 17-step customer WhatsApp enquiry → BOM → Shortage → PR → RFQ → Supplier Ranking → PO flow.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              disabled={running}
              onClick={runFullEndToEndDemo}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-50"
            >
              {running ? <RefreshCw className="w-4 h-4 animate-spin" /> : <PlayCircle className="w-4 h-4" />}
              {running ? "Running 17-Step Flow..." : "Run Full 17-Step Demo"}
            </button>
          </div>
        </div>

        {createdJobId && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-between text-sm">
            <span className="font-medium text-emerald-900">
              End-to-end flow completed! Inspect the generated Job Timeline, BOM, Comparison & Audit Log.
            </span>
            <Link
              href={`/jobs/${createdJobId}`}
              className="px-3 py-1.5 rounded bg-emerald-600 text-white text-xs font-semibold"
            >
              View Generated Job →
            </Link>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
            <h2 className="font-semibold text-sm text-slate-900 mb-2">17-Step Demo Checklist</h2>
            {DEMO_STEPS.map((step, idx) => {
              const done = idx <= completedIndex;
              return (
                <div
                  key={idx}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs ${
                    done ? "bg-emerald-50 text-emerald-900 font-medium" : "bg-slate-50 text-slate-600"
                  }`}
                >
                  <CheckCircle2
                    className={`w-4 h-4 shrink-0 ${done ? "text-emerald-600" : "text-slate-300"}`}
                  />
                  <span>{step}</span>
                </div>
              );
            })}
          </div>

          <div className="bg-slate-900 text-slate-100 rounded-xl p-4 space-y-3">
            <h2 className="font-semibold text-sm text-emerald-400">Live Execution Trace</h2>
            {log.length === 0 ? (
              <div className="text-xs text-slate-400">
                Click &ldquo;Run Full 17-Step Demo&rdquo; to execute every agent, approval gate, and WhatsApp dispatch step live against the API.
              </div>
            ) : (
              <div className="space-y-2 font-mono text-xs">
                {log.map((line, i) => (
                  <div key={i} className="text-emerald-200">
                    ✓ {line}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
