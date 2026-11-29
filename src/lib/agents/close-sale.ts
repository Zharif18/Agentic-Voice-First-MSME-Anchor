import { processApprovalDecision } from "@/lib/agents/approval-agent";
import { confirmOrderAndPlanJob } from "@/lib/agents/planning-inventory-agent";
import { getState } from "@/lib/db/store";
import { recordAuditEvent } from "@/lib/domain/audit";

export interface CloseSaleChainResult {
  jobId: string;
  jobCode: string;
  prNumber?: string;
  rfqNumber?: string;
  dispatchedSuppliersCount: number;
  summary: string;
}

/**
 * Executes the owner-confirmed Close Sale chain:
 * planning -> inventory check -> shortage PR -> RFQ broadcast to ALL material suppliers,
 * treating the single owner confirmation as approval for PR and RFQ send.
 * Supplier selection and PO creation still require explicit owner approval.
 */
export async function executeCloseSaleChain(params: {
  businessId: string;
  enquiryId: string;
  channel?: "dashboard" | "whatsapp";
  notes?: string;
}): Promise<CloseSaleChainResult> {
  const planRes = await confirmOrderAndPlanJob({
    businessId: params.businessId,
    enquiryId: params.enquiryId,
  });

  let rfqNumber: string | undefined;
  let dispatchedSuppliersCount = 0;

  if (planRes.prApproval) {
    // 1. Treat close-sale confirmation as approval for Shortage PR -> creates RFQ for ALL matching suppliers
    await processApprovalDecision({
      approvalId: planRes.prApproval.id,
      decision: "approve",
      channel: params.channel ?? "dashboard",
      notes: params.notes ?? "Approved via owner Close Sale confirmation",
    });

    // 2. Locate pending rfq_send approval for this job and approve -> broadcasts WhatsApp RFQs
    const stateAfterPr = await getState();
    const rfq = stateAfterPr.rfqs.find((r) => r.job_id === planRes.job.id);
    rfqNumber = rfq?.rfq_number;

    const rfqApp = stateAfterPr.approvals.find(
      (a) =>
        a.job_id === planRes.job.id &&
        a.approval_type === "rfq_send" &&
        a.status === "pending"
    );
    if (rfqApp) {
      await processApprovalDecision({
        approvalId: rfqApp.id,
        decision: "approve",
        channel: params.channel ?? "dashboard",
        notes: params.notes ?? "RFQ broadcast approved via owner Close Sale confirmation",
      });
    }

    const stateAfterRfq = await getState();
    if (rfq) {
      dispatchedSuppliersCount = stateAfterRfq.rfq_recipients.filter(
        (r) => r.rfq_id === rfq.id && r.dispatch_status !== "pending"
      ).length;
    }
  }

  await recordAuditEvent({
    businessId: params.businessId,
    jobId: planRes.job.id,
    actorType: "owner",
    actorId: "owner",
    action: "close_sale_chain_executed",
    entityType: "jobs",
    entityId: planRes.job.id,
    details: {
      enquiry_id: params.enquiryId,
      pr_number: planRes.pr?.pr_number ?? null,
      rfq_number: rfqNumber ?? null,
      dispatched_suppliers_count: dispatchedSuppliersCount,
    },
  });

  const summary = planRes.pr
    ? `Confirmed ${planRes.job.job_code}, approved ${planRes.pr.pr_number}, and broadcast ${rfqNumber} to ${dispatchedSuppliersCount} material supplier(s).`
    : `Confirmed ${planRes.job.job_code}; all BOM materials available in stock (no PR/RFQ needed).`;

  return {
    jobId: planRes.job.id,
    jobCode: planRes.job.job_code,
    prNumber: planRes.pr?.pr_number,
    rfqNumber,
    dispatchedSuppliersCount,
    summary,
  };
}
