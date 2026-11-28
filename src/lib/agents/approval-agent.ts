import { getState, updateRow } from "@/lib/db/store";
import { recordAuditEvent } from "@/lib/domain/audit";
import { confirmOrderAndPlanJob } from "@/lib/agents/planning-inventory-agent";
import {
  createRfqFromApprovedPr,
  dispatchApprovedPo,
  dispatchApprovedRfq,
  draftPoFromSelectedSupplier,
  releaseApprovedPayment,
} from "@/lib/agents/procurement-agent";
import { Approval, ApprovalChannel } from "@/lib/types/domain";

export type OwnerDecision = "approve" | "revise" | "reject";

export interface ApprovalDecisionResult {
  approval: Approval;
  alreadyProcessed: boolean;
  sideEffectSummary: string;
}

/**
 * Approval Agent:
 * Enforces human-in-the-loop gates and strict idempotency so duplicate clicks
 * or duplicate WhatsApp button webhook retries never double-create POs, RFQs, or payments.
 */
export async function processApprovalDecision(params: {
  approvalId: string;
  decision: OwnerDecision;
  channel: ApprovalChannel;
  decidedByUserId?: string;
  notes?: string;
}): Promise<ApprovalDecisionResult> {
  const state = await getState();
  const approval = state.approvals.find((a) => a.id === params.approvalId);
  if (!approval) {
    throw new Error(`Approval ${params.approvalId} not found.`);
  }

  // Idempotency guard: if already decided, return safely without repeating side effects
  if (approval.status !== "pending") {
    return {
      approval,
      alreadyProcessed: true,
      sideEffectSummary: `Approval already ${approval.status} at ${approval.decided_at ?? "earlier"} (idempotent no-op).`,
    };
  }

  const nextStatus =
    params.decision === "approve"
      ? "approved"
      : params.decision === "revise"
      ? "revise_requested"
      : "rejected";

  const decidedAt = new Date().toISOString();
  const updated = (await updateRow("approvals", approval.id, {
    status: nextStatus,
    decided_by: params.decidedByUserId ?? state.users[0]?.id ?? null,
    decision_channel: params.channel,
    decision_notes: params.notes ?? null,
    decided_at: decidedAt,
  }))!;

  await recordAuditEvent({
    businessId: approval.business_id,
    jobId: approval.job_id ?? null,
    actorType: "owner",
    actorId: params.decidedByUserId ?? "owner",
    action: `approval_${nextStatus}`,
    entityType: approval.entity_type,
    entityId: approval.entity_id,
    fromState: "pending",
    toState: nextStatus,
    details: {
      approval_id: approval.id,
      approval_type: approval.approval_type,
      channel: params.channel,
      notes: params.notes ?? null,
    },
  });

  if (nextStatus !== "approved") {
    return {
      approval: updated,
      alreadyProcessed: false,
      sideEffectSummary: `Marked ${approval.approval_type} as ${nextStatus}; no autonomous action taken.`,
    };
  }

  // Execute approved downstream workflow step
  let sideEffectSummary = "Approved.";
  switch (approval.approval_type) {
    case "order_confirmation": {
      const enquiryId = (approval.payload?.enquiry_id as string) || approval.entity_id;
      const res = await confirmOrderAndPlanJob({
        businessId: approval.business_id,
        enquiryId,
        ownerUserId: params.decidedByUserId,
      });
      sideEffectSummary = `Created ${res.job.job_code}, generated BOM & shortage check${
        res.pr ? `, raised ${res.pr.pr_number}` : ""
      }.`;
      break;
    }

    case "purchase_requisition": {
      const prId = (approval.payload?.pr_id as string) || approval.entity_id;
      await updateRow("purchase_requisitions", prId, { status: "approved" });
      const res = await createRfqFromApprovedPr({
        businessId: approval.business_id,
        prId,
      });
      sideEffectSummary = `Approved PR and drafted ${res.rfq.rfq_number} for ${res.recipients.length} suppliers (awaiting RFQ send approval).`;
      break;
    }

    case "rfq_send": {
      const rfqId = (approval.payload?.rfq_id as string) || approval.entity_id;
      await updateRow("rfqs", rfqId, { status: "approved" });
      const res = await dispatchApprovedRfq({
        businessId: approval.business_id,
        rfqId,
      });
      sideEffectSummary = `Dispatched WhatsApp RFQs to ${res.dispatchedCount} suppliers with unique mobile quotation links.`;
      break;
    }

    case "supplier_selection": {
      const rfqId = approval.payload?.rfq_id as string;
      const supplierId = approval.payload?.supplier_id as string;
      const quotationId = approval.payload?.quotation_id as string;
      const res = await draftPoFromSelectedSupplier({
        businessId: approval.business_id,
        rfqId,
        supplierId,
        quotationId,
      });
      sideEffectSummary = `Selected supplier and created draft ${res.po.po_number} (awaiting final PO approval).`;
      break;
    }

    case "purchase_order": {
      const poId = (approval.payload?.po_id as string) || approval.entity_id;
      const po = await dispatchApprovedPo({
        businessId: approval.business_id,
        poId,
      });
      sideEffectSummary = `Approved and dispatched ${po.po_number} via WhatsApp; job timeline updated.`;
      break;
    }

    case "payment_release": {
      const paymentId = (approval.payload?.payment_id as string) || approval.entity_id;
      await releaseApprovedPayment({
        businessId: approval.business_id,
        paymentId,
      });
      sideEffectSummary = `Payment approved and marked paid.`;
      break;
    }

    default:
      sideEffectSummary = `Approval ${approval.approval_type} recorded.`;
  }

  return {
    approval: updated,
    alreadyProcessed: false,
    sideEffectSummary,
  };
}
