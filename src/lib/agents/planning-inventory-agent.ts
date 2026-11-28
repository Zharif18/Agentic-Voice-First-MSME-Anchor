import { getConfig } from "@/lib/config";
import { getState, insertRow, newUuid, updateRow } from "@/lib/db/store";
import { recordAuditEvent, transitionJobLifecycle } from "@/lib/domain/audit";
import { calculateMaterialShortage } from "@/lib/domain/calculations";
import {
  Approval,
  BomItem,
  InventoryTransaction,
  Job,
  JobMaterial,
  PurchaseRequisition,
  PurchaseRequisitionItem,
} from "@/lib/types/domain";
import { sendWhatsAppMessage } from "@/lib/whatsapp/client";

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Planning Agent + Inventory Agent:
 * 1. Converts confirmed enquiry into a Job / Work Order.
 * 2. Generates BOM items and production window.
 * 3. Runs Inventory ATP & shortage analysis.
 * 4. Reserves available stock and raises a Purchase Requisition + Owner Approval if short.
 */
export async function confirmOrderAndPlanJob(params: {
  businessId: string;
  enquiryId: string;
  ownerUserId?: string;
}): Promise<{
  job: Job;
  bomItems: BomItem[];
  jobMaterials: JobMaterial[];
  pr?: PurchaseRequisition;
  prApproval?: Approval;
}> {
  const cfg = getConfig();
  const state = await getState();
  const enquiry = state.enquiries.find((e) => e.id === params.enquiryId);
  if (!enquiry) {
    throw new Error(`Enquiry ${params.enquiryId} not found`);
  }

  // Prevent duplicate job for same enquiry
  const existingJob = state.jobs.find((j) => j.enquiry_id === enquiry.id);
  if (existingJob) {
    if (enquiry.status !== "order_confirmed") {
      await updateRow("enquiries", enquiry.id, { status: "order_confirmed" });
    }
    const existingMaterials = state.job_materials.filter((jm) => jm.job_id === existingJob.id);
    const existingBom = state.bom_items.filter((b) => b.job_id === existingJob.id);
    const existingPr = state.purchase_requisitions.find((p) => p.job_id === existingJob.id);
    const existingPrApp = existingPr
      ? state.approvals.find((a) => a.entity_id === existingPr.id && a.approval_type === "purchase_requisition")
      : undefined;
    return {
      job: existingJob,
      bomItems: existingBom,
      jobMaterials: existingMaterials,
      pr: existingPr,
      prApproval: existingPrApp,
    };
  }

  const nowIso = new Date().toISOString();
  const customer = state.customers.find((c) => c.id === enquiry.customer_id);
  const product =
    state.products.find((p) => p.id === enquiry.product_id) ??
    state.products.find((p) => p.business_id === params.businessId);
  const qty = Math.max(1, enquiry.quantity ?? 10);
  const agreedPrice = enquiry.estimated_quote_inr ?? qty * (product?.unit_price ?? 14500);

  await updateRow("enquiries", enquiry.id, { status: "order_confirmed" });

  const jobNumber = state.jobs.length + 201;
  const job: Job = {
    id: newUuid(),
    business_id: params.businessId,
    enquiry_id: enquiry.id,
    customer_id: enquiry.customer_id,
    product_id: product?.id ?? null,
    job_code: `JOB-2026-${jobNumber}`,
    title: `${customer?.company_name || customer?.name || "Customer"} — ${qty} ${
      enquiry.product_name ?? product?.name ?? "Custom Units"
    }`,
    quantity: qty,
    specifications: enquiry.specifications ?? "Standard 18mm BWR Marine Ply + Teak Laminate",
    delivery_location: enquiry.delivery_location ?? customer?.city ?? "Pune",
    target_delivery_date: enquiry.deadline ?? addDaysIso(14),
    agreed_price_inr: agreedPrice,
    status: "order_confirmed",
    production_start_date: addDaysIso(4),
    production_end_date: addDaysIso(12),
    timeline: [
      {
        state: "order_confirmed",
        timestamp: nowIso,
        actor: "Owner",
        note: `Order confirmed from ${enquiry.enquiry_code} (INR ${agreedPrice.toLocaleString("en-IN")})`,
      },
    ],
    created_at: nowIso,
    updated_at: nowIso,
  };
  await insertRow("jobs", job);

  await recordAuditEvent({
    businessId: params.businessId,
    jobId: job.id,
    actorType: "owner",
    actorId: params.ownerUserId ?? "owner",
    action: "order_confirmed",
    entityType: "jobs",
    entityId: job.id,
    fromState: "awaiting_owner_review",
    toState: "order_confirmed",
    details: { job_code: job.job_code, quantity: qty, agreed_price_inr: agreedPrice },
  });

  // Transition to planning & create BOM
  await transitionJobLifecycle({
    businessId: params.businessId,
    jobId: job.id,
    toState: "planning",
    actorType: "planning_agent",
    actorLabel: "Planning Agent",
    action: "bom_and_schedule_created",
    note: `Planned ${qty} units (${addDaysIso(4)} to ${addDaysIso(12)}) and generated BOM`,
  });

  const materials = state.materials.filter((m) => m.business_id === params.businessId);
  const bomSpecs = [
    { match: "PLY", qtyPerUnit: 2.0, wastage: 6 },
    { match: "LAM", qtyPerUnit: 2.0, wastage: 5 },
    { match: "HINGE", qtyPerUnit: 6.0, wastage: 2 },
  ];

  const bomItems: BomItem[] = [];
  for (const spec of bomSpecs) {
    const mat = materials.find((m) => m.code.includes(spec.match));
    if (!mat) continue;
    const bom: BomItem = {
      id: newUuid(),
      business_id: params.businessId,
      product_id: product?.id ?? null,
      job_id: job.id,
      material_id: mat.id,
      qty_per_unit: spec.qtyPerUnit,
      wastage_pct: spec.wastage,
      notes: `${spec.qtyPerUnit} ${mat.unit}/unit + ${spec.wastage}% wastage`,
    };
    await insertRow("bom_items", bom);
    bomItems.push(bom);
  }

  // Inventory Agent: check ATP & calculate shortage
  const latestState = await getState();
  const jobMaterials: JobMaterial[] = [];
  const shortages: Array<{ materialId: string; unit: string; unitCost: number; qty: number; name: string }> = [];

  for (const bom of bomItems) {
    const mat = latestState.materials.find((m) => m.id === bom.material_id)!;
    const inv = latestState.inventory_items.find(
      (i) => i.business_id === params.businessId && i.material_id === bom.material_id
    );
    const requiredQty = Math.ceil(qty * bom.qty_per_unit * (1 + bom.wastage_pct / 100));
    const calc = calculateMaterialShortage({
      requiredQty,
      onHandQty: inv?.on_hand_qty ?? 0,
      reservedQty: inv?.reserved_qty ?? 0,
      incomingQty: inv?.incoming_qty ?? 0,
    });

    if (inv && calc.reservableQty > 0) {
      await updateRow("inventory_items", inv.id, {
        reserved_qty: inv.reserved_qty + calc.reservableQty,
      });
      const tx: InventoryTransaction = {
        id: newUuid(),
        business_id: params.businessId,
        material_id: mat.id,
        job_id: job.id,
        tx_type: "reserve",
        quantity: calc.reservableQty,
        reference_type: "jobs",
        reference_id: job.id,
        notes: `Reserved available stock for ${job.job_code}`,
        created_at: new Date().toISOString(),
      };
      await insertRow("inventory_transactions", tx);
    }

    const jm: JobMaterial = {
      id: newUuid(),
      business_id: params.businessId,
      job_id: job.id,
      material_id: mat.id,
      required_qty: requiredQty,
      available_atp_qty: calc.availableToPromiseQty,
      reserved_qty: calc.reservableQty,
      shortage_qty: calc.shortageQty,
      status: calc.shortageQty > 0 ? "shortage" : "sufficient",
    };
    await insertRow("job_materials", jm);
    jobMaterials.push(jm);

    if (calc.shortageQty > 0) {
      shortages.push({
        materialId: mat.id,
        unit: mat.unit,
        unitCost: mat.standard_unit_cost,
        qty: calc.shortageQty,
        name: mat.name,
      });
    }
  }

  let pr: PurchaseRequisition | undefined;
  let prApproval: Approval | undefined;

  if (shortages.length > 0) {
    const shortageSummary = shortages.map((s) => `${s.qty} ${s.unit} ${s.name}`).join(", ");
    await transitionJobLifecycle({
      businessId: params.businessId,
      jobId: job.id,
      toState: "material_shortage_detected",
      actorType: "inventory_agent",
      actorLabel: "Inventory Agent",
      action: "material_shortage_detected",
      note: `Shortage detected: ${shortageSummary}`,
      details: { shortages },
    });

    const estTotal = shortages.reduce((sum, s) => sum + s.qty * s.unitCost, 0);
    const prNum = latestState.purchase_requisitions.length + 301;

    pr = {
      id: newUuid(),
      business_id: params.businessId,
      job_id: job.id,
      pr_number: `PR-2026-${prNum}`,
      status: "pending_approval",
      estimated_total_inr: estTotal,
      required_by_date: addDaysIso(4),
      justification: `Shortage for ${job.job_code}: ${shortageSummary}`,
      created_at: new Date().toISOString(),
    };
    await insertRow("purchase_requisitions", pr);

    for (const s of shortages) {
      const pri: PurchaseRequisitionItem = {
        id: newUuid(),
        business_id: params.businessId,
        pr_id: pr.id,
        material_id: s.materialId,
        shortage_qty: s.qty,
        unit: s.unit,
        estimated_unit_cost: s.unitCost,
      };
      await insertRow("purchase_requisition_items", pri);
    }

    await transitionJobLifecycle({
      businessId: params.businessId,
      jobId: job.id,
      toState: "purchase_requisition_pending",
      actorType: "planning_agent",
      actorLabel: "Planning Agent",
      action: "purchase_requisition_created",
      note: `Created ${pr.pr_number} (Est. INR ${estTotal.toLocaleString("en-IN")}) awaiting owner approval`,
    });

    prApproval = {
      id: newUuid(),
      business_id: params.businessId,
      job_id: job.id,
      approval_type: "purchase_requisition",
      entity_type: "purchase_requisitions",
      entity_id: pr.id,
      title: `Approve ${pr.pr_number} (${shortageSummary})`,
      summary: `Job ${job.job_code} has a shortage of ${shortageSummary}. Est. INR ${estTotal.toLocaleString("en-IN")}.`,
      recommended_action: "Approve PR to draft supplier RFQ",
      payload: { pr_id: pr.id, pr_number: pr.pr_number },
      status: "pending",
      idempotency_key: `pr-approve-${pr.id}`,
      created_at: new Date().toISOString(),
    };
    await insertRow("approvals", prApproval);

    const biz = latestState.businesses.find((b) => b.id === params.businessId);
    await sendWhatsAppMessage({
      businessId: params.businessId,
      to: biz?.owner_phone ?? cfg.whatsapp.ownerPhone,
      role: "owner",
      body: `Material shortage on ${job.job_code}: ${shortageSummary}. Approve ${pr.pr_number} (Est. INR ${estTotal.toLocaleString("en-IN")})?`,
      buttons: [
        { id: `APPROVE:${prApproval.id}`, title: "Approve" },
        { id: `REVISE:${prApproval.id}`, title: "Revise" },
        { id: `REJECT:${prApproval.id}`, title: "Reject" },
      ],
      relatedEntityType: "approvals",
      relatedEntityId: prApproval.id,
    });
  } else {
    await transitionJobLifecycle({
      businessId: params.businessId,
      jobId: job.id,
      toState: "production_in_progress",
      actorType: "inventory_agent",
      actorLabel: "Inventory Agent",
      action: "materials_reserved_in_full",
      note: "All BOM materials available in stock and reserved; job cleared for production",
    });
  }

  const finalState = await getState();
  const updatedJob = finalState.jobs.find((j) => j.id === job.id) ?? job;
  return { job: updatedJob, bomItems, jobMaterials, pr, prApproval };
}
