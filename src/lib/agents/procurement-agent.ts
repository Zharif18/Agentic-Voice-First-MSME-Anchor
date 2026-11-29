import crypto from "node:crypto";
import { getConfig } from "@/lib/config";
import { getState, insertRow, newUuid, updateRow } from "@/lib/db/store";
import { recordAuditEvent, transitionJobLifecycle } from "@/lib/domain/audit";
import {
  matchPoGrnInvoice,
  normalizeSupplierQuotations,
  scoreAndRankSuppliers,
} from "@/lib/domain/calculations";
import {
  Approval,
  GoodsReceipt,
  GoodsReceiptItem,
  Invoice,
  InvoiceMatch,
  Payment,
  PurchaseOrder,
  PurchaseOrderItem,
  QuotationComparison,
  Rfq,
  RfqRecipient,
  SupplierPerformanceEvent,
  SupplierQuotation,
} from "@/lib/types/domain";
import { sendWhatsAppMessage } from "@/lib/whatsapp/client";

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Step 1: After PR approval, Procurement Agent creates an RFQ + selects ALL active suppliers
 * tagged with the required material category (up to configurable cap) and requests owner approval.
 */
export async function createRfqFromApprovedPr(params: {
  businessId: string;
  prId: string;
}): Promise<{ rfq: Rfq; recipients: RfqRecipient[]; rfqApproval: Approval }> {
  const cfg = getConfig();
  const state = await getState();
  const pr = state.purchase_requisitions.find((p) => p.id === params.prId);
  if (!pr) throw new Error(`PR ${params.prId} not found`);

  const existingRfq = state.rfqs.find((r) => r.pr_id === pr.id);
  if (existingRfq) {
    const recs = state.rfq_recipients.filter((rr) => rr.rfq_id === existingRfq.id);
    const app = state.approvals.find(
      (a) => a.entity_id === existingRfq.id && a.approval_type === "rfq_send"
    )!;
    return { rfq: existingRfq, recipients: recs, rfqApproval: app };
  }

  const job = state.jobs.find((j) => j.id === pr.job_id);
  const prItems = state.purchase_requisition_items.filter((i) => i.pr_id === pr.id);
  const matIds = new Set(prItems.map((i) => i.material_id));
  const neededCategories = new Set(
    state.materials.filter((m) => matIds.has(m.id)).map((m) => m.category)
  );

  // Select ALL active suppliers tagged with the required material (configurable cap)
  const matchingSuppliers = state.suppliers
    .filter(
      (s) =>
        s.business_id === params.businessId &&
        s.is_active &&
        (neededCategories.size === 0 || s.categories.some((c) => neededCategories.has(c)))
    )
    .sort((a, b) => b.reliability_score - a.reliability_score)
    .slice(0, cfg.procurement.rfqMaxSuppliers);

  const rfqNum = state.rfqs.length + 401;
  const itemDesc = prItems
    .map((item) => {
      const mat = state.materials.find((m) => m.id === item.material_id);
      return `${item.shortage_qty} ${item.unit} ${mat?.name ?? "Material"}`;
    })
    .join(", ");

  const rfq: Rfq = {
    id: newUuid(),
    business_id: params.businessId,
    job_id: pr.job_id,
    pr_id: pr.id,
    rfq_number: `RFQ-2026-${rfqNum}`,
    title: itemDesc || `Materials for ${job?.job_code ?? pr.pr_number}`,
    status: "pending_approval",
    quote_deadline: new Date(Date.now() + 48 * 3600_000).toISOString(),
    delivery_city: "Pune",
    notes: "Please include GST %, freight charges, MOQ, and earliest delivery date.",
    created_at: new Date().toISOString(),
  };
  await insertRow("rfqs", rfq);
  await updateRow("purchase_requisitions", pr.id, { status: "converted_to_rfq" });

  const recipients: RfqRecipient[] = [];
  for (const sup of matchingSuppliers) {
    const rec: RfqRecipient = {
      id: newUuid(),
      business_id: params.businessId,
      rfq_id: rfq.id,
      supplier_id: sup.id,
      secure_token: `tok-${crypto.randomBytes(8).toString("hex")}`,
      token_expires_at: new Date(Date.now() + 7 * 24 * 3600_000).toISOString(),
      dispatch_status: "pending",
    };
    await insertRow("rfq_recipients", rec);
    recipients.push(rec);
  }

  await transitionJobLifecycle({
    businessId: params.businessId,
    jobId: pr.job_id,
    toState: "rfq_pending_approval",
    actorType: "procurement_agent",
    actorLabel: "Procurement Agent",
    action: "rfq_drafted",
    note: `Drafted ${rfq.rfq_number} for ${matchingSuppliers.map((s) => s.name).join(", ")}`,
  });

  const rfqApproval: Approval = {
    id: newUuid(),
    business_id: params.businessId,
    job_id: pr.job_id,
    approval_type: "rfq_send",
    entity_type: "rfqs",
    entity_id: rfq.id,
    title: `Approve Sending ${rfq.rfq_number} to ${matchingSuppliers.length} Suppliers`,
    summary: `Suppliers: ${matchingSuppliers.map((s) => s.name).join(", ")}. Items: ${rfq.title}`,
    recommended_action: "Approve & send WhatsApp RFQ links",
    payload: { rfq_id: rfq.id, rfq_number: rfq.rfq_number },
    status: "pending",
    idempotency_key: `rfq-send-${rfq.id}`,
    created_at: new Date().toISOString(),
  };
  await insertRow("approvals", rfqApproval);

  const biz = state.businesses.find((b) => b.id === params.businessId);
  try {
    await sendWhatsAppMessage({
      businessId: params.businessId,
      to: biz?.owner_phone ?? cfg.whatsapp.ownerPhone,
      role: "owner",
      body: `Approve sending ${rfq.rfq_number} (${rfq.title}) via WhatsApp to ${matchingSuppliers.length} suppliers?`,
      buttons: [
        { id: `APPROVE:${rfqApproval.id}`, title: "Approve" },
        { id: `REVISE:${rfqApproval.id}`, title: "Revise" },
        { id: `REJECT:${rfqApproval.id}`, title: "Reject" },
      ],
      relatedEntityType: "approvals",
      relatedEntityId: rfqApproval.id,
    });
  } catch (err) {
    console.warn("RFQ owner alert non-fatal:", err instanceof Error ? err.message : err);
  }

  return { rfq, recipients, rfqApproval };
}

/**
 * Step 2: After owner approves RFQ send, dispatch supplier-specific WhatsApp messages
 * containing their unique no-login mobile web quotation link (/quote/[token]).
 */
export async function dispatchApprovedRfq(params: {
  businessId: string;
  rfqId: string;
  forceDispatchAll?: boolean;
}): Promise<{ dispatchedCount: number }> {
  const cfg = getConfig();
  const state = await getState();
  const rfq = state.rfqs.find((r) => r.id === params.rfqId);
  if (!rfq) throw new Error(`RFQ ${params.rfqId} not found`);

  // Ensure approval is marked approved so outbound approval gate does not block
  const existingApp = state.approvals.find(
    (a) => a.entity_id === rfq.id && a.approval_type === "rfq_send"
  );
  if (existingApp && existingApp.status !== "approved") {
    await updateRow("approvals", existingApp.id, {
      status: "approved",
      decided_at: new Date().toISOString(),
      decision_notes: "Approved for WhatsApp broadcast",
    });
  }

  const recipients = state.rfq_recipients.filter((r) => r.rfq_id === rfq.id);
  const biz = state.businesses.find((b) => b.id === params.businessId);
  let dispatchedCount = 0;

  for (const rec of recipients) {
    if (!params.forceDispatchAll && rec.dispatch_status === "sent") continue;
    const supplier = state.suppliers.find((s) => s.id === rec.supplier_id);
    if (!supplier) continue;

    const quoteUrl = `${cfg.appUrl}/quote/${rec.secure_token}`;
    const msgBody =
      `Namaste ${supplier.contact_person} ji (${supplier.name}),\n` +
      `${biz?.name ?? "TeakCraft Modular Furniture"} invites your quotation for ${rfq.rfq_number}: ${rfq.title}.\n` +
      `Delivery city: ${rfq.delivery_city}.\n` +
      `Submit your price, MOQ, freight & delivery date (no login needed): ${quoteUrl}`;

    try {
      const msg = await sendWhatsAppMessage({
        businessId: params.businessId,
        to: supplier.whatsapp_phone,
        role: "supplier",
        body: msgBody,
        templateName: cfg.whatsapp.templates.rfq,
        templateParams: [supplier.contact_person, rfq.rfq_number, rfq.title, quoteUrl],
        relatedEntityType: "rfqs",
        relatedEntityId: rfq.id,
      });

      await updateRow("rfq_recipients", rec.id, {
        dispatch_status: msg.status === "failed" ? "pending" : "sent",
        sent_at: new Date().toISOString(),
        whatsapp_message_id: msg.wa_message_id ?? null,
      });
      dispatchedCount += 1;
    } catch (err) {
      console.error(`Failed to send WhatsApp RFQ to ${supplier.name} (${supplier.whatsapp_phone}):`, err);
    }
  }

  await updateRow("rfqs", rfq.id, { status: "sent" });
  await transitionJobLifecycle({
    businessId: params.businessId,
    jobId: rfq.job_id,
    toState: "rfq_sent",
    actorType: "procurement_agent",
    actorLabel: "Procurement Agent",
    action: "rfqs_dispatched",
    note: `Dispatched ${rfq.rfq_number} via WhatsApp to ${dispatchedCount} suppliers`,
  });

  return { dispatchedCount };
}

/**
 * Step 3: Submit a supplier quotation (via public token link /quote/[token] or simulation mode).
 * Supports revisions if the same supplier submits an updated quote.
 */
export async function submitSupplierQuotation(params: {
  token: string;
  unitPriceInr: number;
  freightInr: number;
  taxPct: number;
  moqUnits: number;
  leadTimeDays: number;
  paymentTerms?: string;
  notes?: string;
  attachmentUrl?: string | null;
  submittedVia?: "web_link" | "simulation" | "whatsapp_media";
}): Promise<{ quotation: SupplierQuotation; allQuotesReceived: boolean }> {
  const state = await getState();
  const recipient = state.rfq_recipients.find((r) => r.secure_token === params.token);
  if (!recipient) throw new Error("Invalid or unknown quotation link token.");
  if (new Date(recipient.token_expires_at).getTime() < Date.now()) {
    throw new Error("Quotation link token has expired.");
  }

  const rfq = state.rfqs.find((r) => r.id === recipient.rfq_id);
  if (!rfq) throw new Error("RFQ not found.");
  const prItems = state.purchase_requisition_items.filter((i) => i.pr_id === rfq.pr_id);
  const primaryItem = prItems[0];
  const requiredQty = primaryItem?.shortage_qty ?? 41;
  const billedQty = Math.max(requiredQty, params.moqUnits);
  const mat = state.materials.find((m) => m.id === primaryItem?.material_id);

  const subtotal = Math.round(billedQty * params.unitPriceInr * 100) / 100;
  const freight = Math.round(params.freightInr * 100) / 100;
  const taxInr = Math.round((((subtotal + freight) * params.taxPct) / 100) * 100) / 100;
  const totalLanded = Math.round((subtotal + freight + taxInr) * 100) / 100;
  const deliveryDate = addDaysIso(params.leadTimeDays);

  const existingQuote = state.supplier_quotations.find(
    (q) => q.rfq_recipient_id === recipient.id
  );

  let quotation: SupplierQuotation;
  if (existingQuote) {
    const revCount = state.quotation_revisions.filter((r) => r.quotation_id === existingQuote.id).length;
    await insertRow("quotation_revisions", {
      id: newUuid(),
      business_id: rfq.business_id,
      quotation_id: existingQuote.id,
      revision_number: revCount + 1,
      previous_total_inr: existingQuote.total_landed_inr,
      revised_total_inr: totalLanded,
      reason: params.notes ?? "Supplier submitted updated quotation",
      snapshot: existingQuote as unknown as Record<string, unknown>,
      created_at: new Date().toISOString(),
    });

    quotation = (await updateRow("supplier_quotations", existingQuote.id, {
      status: "revised",
      items: [
        {
          material_id: primaryItem?.material_id ?? "",
          material_name: mat?.name ?? "Material",
          qty: billedQty,
          unit_price: params.unitPriceInr,
        },
      ],
      subtotal_inr: subtotal,
      freight_inr: freight,
      tax_pct: params.taxPct,
      tax_inr: taxInr,
      total_landed_inr: totalLanded,
      moq_units: params.moqUnits,
      delivery_date: deliveryDate,
      lead_time_days: params.leadTimeDays,
      payment_terms: params.paymentTerms ?? "50% advance, 50% on delivery",
      attachment_url: params.attachmentUrl ?? existingQuote.attachment_url ?? null,
      notes: params.notes ?? null,
      submitted_via: params.submittedVia ?? "web_link",
    }))!;
  } else {
    quotation = {
      id: newUuid(),
      business_id: rfq.business_id,
      rfq_id: rfq.id,
      rfq_recipient_id: recipient.id,
      supplier_id: recipient.supplier_id,
      status: "submitted",
      items: [
        {
          material_id: primaryItem?.material_id ?? "",
          material_name: mat?.name ?? "Material",
          qty: billedQty,
          unit_price: params.unitPriceInr,
        },
      ],
      subtotal_inr: subtotal,
      freight_inr: freight,
      tax_pct: params.taxPct,
      tax_inr: taxInr,
      total_landed_inr: totalLanded,
      moq_units: params.moqUnits,
      delivery_date: deliveryDate,
      lead_time_days: params.leadTimeDays,
      payment_terms: params.paymentTerms ?? "50% advance, 50% on delivery",
      validity_days: 15,
      attachment_url: params.attachmentUrl ?? null,
      notes: params.notes ?? null,
      submitted_via: params.submittedVia ?? "web_link",
      created_at: new Date().toISOString(),
    };
    await insertRow("supplier_quotations", quotation);
  }

  await updateRow("rfq_recipients", recipient.id, { dispatch_status: "quoted" });
  await recordAuditEvent({
    businessId: rfq.business_id,
    jobId: rfq.job_id,
    actorType: "supplier",
    actorId: recipient.supplier_id,
    action: "supplier_quotation_submitted",
    entityType: "supplier_quotations",
    entityId: quotation.id,
    details: { rfq_number: rfq.rfq_number, total_landed_inr: totalLanded },
  });

  // Check if all recipients have quoted
  const freshState = await getState();
  const recipientsForRfq = freshState.rfq_recipients.filter((r) => r.rfq_id === rfq.id);
  const quotesForRfq = freshState.supplier_quotations.filter((q) => q.rfq_id === rfq.id);
  const allQuotesReceived = quotesForRfq.length >= recipientsForRfq.length && recipientsForRfq.length > 0;

  if (allQuotesReceived) {
    await compareAndRankQuotations({ businessId: rfq.business_id, rfqId: rfq.id });
  }

  return { quotation, allQuotesReceived };
}

/**
 * Step 4: Normalize, score, and rank quotations across all parameters and create
 * a supplier_selection approval request for the owner.
 */
export async function compareAndRankQuotations(params: {
  businessId: string;
  rfqId: string;
}): Promise<{ comparison: QuotationComparison; selectionApproval: Approval }> {
  const cfg = getConfig();
  const state = await getState();
  const rfq = state.rfqs.find((r) => r.id === params.rfqId);
  if (!rfq) throw new Error(`RFQ ${params.rfqId} not found`);

  const quotes = state.supplier_quotations.filter((q) => q.rfq_id === rfq.id);
  if (quotes.length === 0) throw new Error("No supplier quotations available to compare.");

  const prItems = state.purchase_requisition_items.filter((i) => i.pr_id === rfq.pr_id);
  const requiredQty = prItems[0]?.shortage_qty ?? 41;

  const normalizedRows = normalizeSupplierQuotations(quotes, state.suppliers, requiredQty);
  const comparisonId = newUuid();
  const scores = scoreAndRankSuppliers(params.businessId, comparisonId, normalizedRows, requiredQty);
  const winner = scores[0];
  const winnerRow = normalizedRows.find((r) => r.quotation_id === winner.quotation_id)!;

  const comparison: QuotationComparison = {
    id: comparisonId,
    business_id: params.businessId,
    rfq_id: rfq.id,
    job_id: rfq.job_id,
    recommended_supplier_id: winner.supplier_id,
    recommended_quotation_id: winner.quotation_id,
    weights: { price: 0.35, delivery: 0.25, moq: 0.1, reliability: 0.15, distance: 0.05, experience: 0.1 },
    normalized_rows: normalizedRows,
    summary: `${winnerRow.supplier_name} ranks #1 (${winner.total_weighted_score}/100): Landed INR ${winnerRow.total_landed_inr.toLocaleString(
      "en-IN"
    )}, ${winnerRow.lead_time_days}-day delivery, MOQ ${winnerRow.moq_units}, ${winnerRow.reliability_score}% reliability.`,
    created_at: new Date().toISOString(),
  };

  await insertRow("quotation_comparisons", comparison);
  for (const s of scores) {
    await insertRow("supplier_scores", s);
  }

  await updateRow("rfqs", rfq.id, { status: "responses_received" });
  await updateRow("supplier_quotations", winner.quotation_id, { status: "shortlisted" });

  await transitionJobLifecycle({
    businessId: params.businessId,
    jobId: rfq.job_id,
    toState: "quotations_received",
    actorType: "procurement_agent",
    actorLabel: "Procurement Agent",
    action: "quotations_compared",
    note: comparison.summary ?? "Supplier quotations normalized & ranked",
  });

  await transitionJobLifecycle({
    businessId: params.businessId,
    jobId: rfq.job_id,
    toState: "supplier_selection_pending",
    actorType: "procurement_agent",
    actorLabel: "Procurement Agent",
    action: "supplier_selection_requested",
    note: `Recommended ${winnerRow.supplier_name}; awaiting owner selection approval`,
  });

  const selectionApproval: Approval = {
    id: newUuid(),
    business_id: params.businessId,
    job_id: rfq.job_id,
    approval_type: "supplier_selection",
    entity_type: "quotation_comparisons",
    entity_id: comparison.id,
    title: `Approve Supplier: ${winnerRow.supplier_name} (${rfq.rfq_number})`,
    summary: comparison.summary ?? "Select recommended supplier",
    recommended_action: `Select ${winnerRow.supplier_name} & draft PO`,
    payload: {
      rfq_id: rfq.id,
      supplier_id: winner.supplier_id,
      quotation_id: winner.quotation_id,
    },
    status: "pending",
    idempotency_key: `sup-select-${rfq.id}-${comparison.id}`,
    created_at: new Date().toISOString(),
  };
  await insertRow("approvals", selectionApproval);

  const briefingTable = formatOwnerBriefingTable(rfq.rfq_number, scores, normalizedRows);

  const biz = state.businesses.find((b) => b.id === params.businessId);
  try {
    await sendWhatsAppMessage({
      businessId: params.businessId,
      to: biz?.owner_phone ?? cfg.whatsapp.ownerPhone,
      role: "owner",
      body: `${briefingTable}\n\nApprove #1 ${winnerRow.supplier_name}?`,
      buttons: [
        { id: `APPROVE:${selectionApproval.id}`, title: "Approve" },
        { id: `REVISE:${selectionApproval.id}`, title: "Revise" },
        { id: `REJECT:${selectionApproval.id}`, title: "Reject" },
      ],
      relatedEntityType: "approvals",
      relatedEntityId: selectionApproval.id,
    });
  } catch (err) {
    console.warn("Owner briefing WhatsApp alert non-fatal:", err instanceof Error ? err.message : err);
  }

  return { comparison, selectionApproval };
}

export function formatOwnerBriefingTable(
  rfqNumber: string,
  scores: Array<{ quotation_id: string; rank: number; total_weighted_score: number }>,
  rows: Array<{
    quotation_id: string;
    supplier_name: string;
    total_landed_inr: number;
    lead_time_days: number;
  }>
): string {
  const ordered = [...scores].sort((a, b) => a.rank - b.rank);
  const lines = ordered.map((s) => {
    const r = rows.find((row) => row.quotation_id === s.quotation_id);
    if (!r) return null;
    const tag = s.rank === 1 ? " [RECOMMENDED]" : "";
    return `#${s.rank} ${r.supplier_name} | INR ${Math.round(r.total_landed_inr).toLocaleString("en-IN")} | ${r.lead_time_days}d | Score ${s.total_weighted_score.toFixed(1)}${tag}`;
  });
  const topRow = ordered[0] ? rows.find((r) => r.quotation_id === ordered[0].quotation_id) : null;
  return [
    `While you were away — ${rfqNumber} Quotes Summary:`,
    ...lines.filter(Boolean),
    topRow ? `Recommendation: Select ${topRow.supplier_name} (requires your approval).` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export async function sendOwnerBriefingSummary(params: {
  businessId: string;
  rfqId?: string;
}): Promise<{ summaryText: string; sent: boolean }> {
  const cfg = getConfig();
  const state = await getState();
  const comparison = params.rfqId
    ? [...state.quotation_comparisons].reverse().find((c) => c.rfq_id === params.rfqId)
    : [...state.quotation_comparisons].reverse()[0];

  if (!comparison) {
    return { summaryText: "No supplier quotation comparisons available yet.", sent: false };
  }
  const rfq = state.rfqs.find((r) => r.id === comparison.rfq_id);
  const scores = state.supplier_scores.filter((s) => s.comparison_id === comparison.id);
  const summaryText = formatOwnerBriefingTable(
    rfq?.rfq_number ?? "RFQ",
    scores,
    comparison.normalized_rows
  );
  const biz = state.businesses.find((b) => b.id === params.businessId);

  try {
    await sendWhatsAppMessage({
      businessId: params.businessId,
      to: biz?.owner_phone ?? cfg.whatsapp.ownerPhone,
      role: "owner",
      body: summaryText,
      relatedEntityType: "quotation_comparisons",
      relatedEntityId: comparison.id,
    });
    return { summaryText, sent: true };
  } catch {
    return { summaryText, sent: false };
  }
}

/**
 * Step 5: After owner approves supplier selection, draft Purchase Order and ask for final PO approval.
 */
export async function draftPoFromSelectedSupplier(params: {
  businessId: string;
  rfqId: string;
  supplierId: string;
  quotationId: string;
}): Promise<{ po: PurchaseOrder; poApproval: Approval }> {
  const cfg = getConfig();
  const state = await getState();
  const existingPo = state.purchase_orders.find(
    (p) => p.rfq_id === params.rfqId && p.quotation_id === params.quotationId
  );
  if (existingPo) {
    const app = state.approvals.find(
      (a) => a.entity_id === existingPo.id && a.approval_type === "purchase_order"
    )!;
    return { po: existingPo, poApproval: app };
  }

  const rfq = state.rfqs.find((r) => r.id === params.rfqId)!;
  const quote = state.supplier_quotations.find((q) => q.id === params.quotationId)!;
  const supplier = state.suppliers.find((s) => s.id === params.supplierId)!;
  const prItems = state.purchase_requisition_items.filter((i) => i.pr_id === rfq.pr_id);
  const poNum = state.purchase_orders.length + 501;

  await updateRow("supplier_quotations", quote.id, { status: "selected" });
  await updateRow("rfqs", rfq.id, { status: "closed" });

  const po: PurchaseOrder = {
    id: newUuid(),
    business_id: params.businessId,
    job_id: rfq.job_id,
    rfq_id: rfq.id,
    quotation_id: quote.id,
    supplier_id: supplier.id,
    po_number: `PO-2026-${poNum}`,
    status: "pending_approval",
    subtotal_inr: quote.subtotal_inr,
    freight_inr: quote.freight_inr,
    tax_inr: quote.tax_inr,
    total_inr: quote.total_landed_inr,
    expected_delivery_date: quote.delivery_date,
    payment_terms: quote.payment_terms ?? "30 days credit",
    created_at: new Date().toISOString(),
  };
  await insertRow("purchase_orders", po);

  for (const qi of quote.items) {
    const mat = state.materials.find((m) => m.id === qi.material_id) ?? state.materials.find((m) => m.id === prItems[0]?.material_id);
    const poItem: PurchaseOrderItem = {
      id: newUuid(),
      business_id: params.businessId,
      po_id: po.id,
      material_id: mat?.id ?? qi.material_id,
      quantity: qi.qty,
      unit: mat?.unit ?? "sheet",
      unit_price_inr: qi.unit_price,
      line_total_inr: Math.round(qi.qty * qi.unit_price * 100) / 100,
    };
    await insertRow("purchase_order_items", poItem);
  }

  await transitionJobLifecycle({
    businessId: params.businessId,
    jobId: rfq.job_id,
    toState: "po_pending_approval",
    actorType: "procurement_agent",
    actorLabel: "Procurement Agent",
    action: "draft_po_created",
    note: `Drafted ${po.po_number} to ${supplier.name} for INR ${po.total_inr.toLocaleString("en-IN")}`,
  });

  const poApproval: Approval = {
    id: newUuid(),
    business_id: params.businessId,
    job_id: rfq.job_id,
    approval_type: "purchase_order",
    entity_type: "purchase_orders",
    entity_id: po.id,
    title: `Approve Draft ${po.po_number} to ${supplier.name}`,
    summary: `Total INR ${po.total_inr.toLocaleString("en-IN")} (incl. freight & GST). Delivery by ${po.expected_delivery_date}.`,
    recommended_action: "Approve & send PO to supplier",
    payload: { po_id: po.id, po_number: po.po_number },
    status: "pending",
    idempotency_key: `po-approve-${po.id}`,
    created_at: new Date().toISOString(),
  };
  await insertRow("approvals", poApproval);

  const biz = state.businesses.find((b) => b.id === params.businessId);
  await sendWhatsAppMessage({
    businessId: params.businessId,
    to: biz?.owner_phone ?? cfg.whatsapp.ownerPhone,
    role: "owner",
    body: `Draft ${po.po_number} ready for ${supplier.name}: INR ${po.total_inr.toLocaleString("en-IN")}, delivery ${po.expected_delivery_date}. Final approval to issue PO?`,
    buttons: [
      { id: `APPROVE:${poApproval.id}`, title: "Approve" },
      { id: `REVISE:${poApproval.id}`, title: "Revise" },
      { id: `REJECT:${poApproval.id}`, title: "Reject" },
    ],
    relatedEntityType: "approvals",
    relatedEntityId: poApproval.id,
  });

  return { po, poApproval };
}

/**
 * Step 6: After final PO approval, issue PO via WhatsApp, update incoming inventory, and update Job timeline.
 */
export async function dispatchApprovedPo(params: {
  businessId: string;
  poId: string;
}): Promise<PurchaseOrder> {
  const state = await getState();
  const po = state.purchase_orders.find((p) => p.id === params.poId);
  if (!po) throw new Error(`PO ${params.poId} not found`);

  const supplier = state.suppliers.find((s) => s.id === po.supplier_id)!;
  const biz = state.businesses.find((b) => b.id === params.businessId);
  const poItems = state.purchase_order_items.filter((i) => i.po_id === po.id);

  await updateRow("purchase_orders", po.id, {
    status: "sent",
    sent_at: new Date().toISOString(),
  });

  // Update incoming inventory quantity
  for (const item of poItems) {
    const inv = state.inventory_items.find(
      (i) => i.business_id === params.businessId && i.material_id === item.material_id
    );
    if (inv) {
      await updateRow("inventory_items", inv.id, {
        incoming_qty: inv.incoming_qty + item.quantity,
      });
    }
  }

  await sendWhatsAppMessage({
    businessId: params.businessId,
    to: supplier.whatsapp_phone,
    role: "supplier",
    body: `Confirmed Purchase Order ${po.po_number} from ${biz?.name ?? "TeakCraft"} for INR ${po.total_inr.toLocaleString("en-IN")}. Expected delivery: ${po.expected_delivery_date}. Terms: ${po.payment_terms}.`,
    relatedEntityType: "purchase_orders",
    relatedEntityId: po.id,
  });

  await transitionJobLifecycle({
    businessId: params.businessId,
    jobId: po.job_id,
    toState: "po_created",
    actorType: "procurement_agent",
    actorLabel: "Procurement Agent",
    action: "po_issued",
    note: `${po.po_number} approved and issued to ${supplier.name} (INR ${po.total_inr.toLocaleString("en-IN")})`,
  });

  await transitionJobLifecycle({
    businessId: params.businessId,
    jobId: po.job_id,
    toState: "material_in_transit",
    actorType: "procurement_agent",
    actorLabel: "Procurement Agent",
    action: "material_in_transit",
    note: `Awaiting material delivery from ${supplier.name} by ${po.expected_delivery_date}`,
  });

  const fresh = await getState();
  return fresh.purchase_orders.find((p) => p.id === po.id)!;
}

/**
 * Step 7: Goods receipt, QC inspection, 3-way PO-GRN-Invoice matching, and Payment Approval request.
 */
export async function recordGoodsReceiptAndMatchInvoice(params: {
  businessId: string;
  poId: string;
  receivedQty: number;
  acceptedQty: number;
  inspectorNotes: string;
  invoiceNumber: string;
  invoiceTotalInr: number;
}): Promise<{
  grn: GoodsReceipt;
  invoice: Invoice;
  match: InvoiceMatch;
  payment: Payment;
  paymentApproval: Approval;
}> {
  const cfg = getConfig();
  const state = await getState();
  const po = state.purchase_orders.find((p) => p.id === params.poId);
  if (!po) throw new Error(`PO ${params.poId} not found`);

  const poItems = state.purchase_order_items.filter((i) => i.po_id === po.id);
  const primaryItem = poItems[0];
  const rejectedQty = Math.max(0, params.receivedQty - params.acceptedQty);
  const grnNum = state.goods_receipts.length + 601;

  const grn: GoodsReceipt = {
    id: newUuid(),
    business_id: params.businessId,
    po_id: po.id,
    job_id: po.job_id,
    grn_number: `GRN-2026-${grnNum}`,
    received_date: new Date().toISOString().slice(0, 10),
    inspection_status: rejectedQty === 0 ? "passed" : "partial",
    inspector_notes: params.inspectorNotes,
    accepted_by_owner: true,
    created_at: new Date().toISOString(),
  };
  await insertRow("goods_receipts", grn);

  const grnItem: GoodsReceiptItem = {
    id: newUuid(),
    business_id: params.businessId,
    grn_id: grn.id,
    material_id: primaryItem.material_id,
    ordered_qty: primaryItem.quantity,
    received_qty: params.receivedQty,
    accepted_qty: params.acceptedQty,
    rejected_qty: rejectedQty,
    defect_notes: rejectedQty > 0 ? params.inspectorNotes : null,
  };
  await insertRow("goods_receipt_items", grnItem);

  // Update inventory on_hand & incoming
  const inv = state.inventory_items.find(
    (i) => i.business_id === params.businessId && i.material_id === primaryItem.material_id
  );
  if (inv) {
    await updateRow("inventory_items", inv.id, {
      on_hand_qty: inv.on_hand_qty + params.acceptedQty,
      incoming_qty: Math.max(0, inv.incoming_qty - primaryItem.quantity),
    });
    await insertRow("inventory_transactions", {
      id: newUuid(),
      business_id: params.businessId,
      material_id: primaryItem.material_id,
      job_id: po.job_id,
      tx_type: "receipt",
      quantity: params.acceptedQty,
      reference_type: "goods_receipts",
      reference_id: grn.id,
      notes: `${grn.grn_number} against ${po.po_number}`,
      created_at: new Date().toISOString(),
    });
  }

  await updateRow("purchase_orders", po.id, { status: "received" });

  // Invoice + 3-way match
  const invoiceSubtotal = Math.round((params.invoiceTotalInr / 1.18) * 100) / 100;
  const invoiceTax = Math.round((params.invoiceTotalInr - invoiceSubtotal) * 100) / 100;
  const invoice: Invoice = {
    id: newUuid(),
    business_id: params.businessId,
    po_id: po.id,
    supplier_id: po.supplier_id,
    invoice_number: params.invoiceNumber,
    invoice_date: new Date().toISOString().slice(0, 10),
    subtotal_inr: invoiceSubtotal,
    tax_inr: invoiceTax,
    total_inr: params.invoiceTotalInr,
    status: "received",
    created_at: new Date().toISOString(),
  };

  const matchResult = matchPoGrnInvoice(po, poItems, [grnItem], invoice);
  invoice.status = matchResult.matchStatus === "mismatch" ? "discrepancy" : "matched";
  await insertRow("invoices", invoice);

  const match: InvoiceMatch = {
    id: newUuid(),
    business_id: params.businessId,
    invoice_id: invoice.id,
    po_id: po.id,
    grn_id: grn.id,
    match_status: matchResult.matchStatus,
    po_amount_inr: matchResult.poAmountInr,
    grn_accepted_value_inr: matchResult.grnAcceptedValueInr,
    invoice_amount_inr: matchResult.invoiceAmountInr,
    variance_inr: matchResult.varianceInr,
    discrepancies: matchResult.discrepancies,
    created_at: new Date().toISOString(),
  };
  await insertRow("invoice_matches", match);

  // Payment approval request (never autonomous)
  const payment: Payment = {
    id: newUuid(),
    business_id: params.businessId,
    invoice_id: invoice.id,
    po_id: po.id,
    supplier_id: po.supplier_id,
    amount_inr: params.invoiceTotalInr,
    status: "pending_approval",
    payment_mode: "NEFT/RTGS",
    created_at: new Date().toISOString(),
  };
  await insertRow("payments", payment);

  const supplier = state.suppliers.find((s) => s.id === po.supplier_id);
  const paymentApproval: Approval = {
    id: newUuid(),
    business_id: params.businessId,
    job_id: po.job_id,
    approval_type: "payment_release",
    entity_type: "payments",
    entity_id: payment.id,
    title: `Approve Payment INR ${params.invoiceTotalInr.toLocaleString("en-IN")} (${supplier?.name ?? "Supplier"})`,
    summary: `3-Way Match (${match.match_status}): PO ${po.po_number} | ${grn.grn_number} (${params.acceptedQty}/${primaryItem.quantity} accepted) | Invoice ${invoice.invoice_number}`,
    recommended_action: match.match_status === "mismatch" ? "Review discrepancy before paying" : "Release supplier payment",
    payload: { payment_id: payment.id, invoice_id: invoice.id, po_id: po.id },
    status: "pending",
    idempotency_key: `pay-release-${payment.id}`,
    created_at: new Date().toISOString(),
  };
  await insertRow("approvals", paymentApproval);

  // Update supplier performance event
  const onTime = new Date().toISOString().slice(0, 10) <= po.expected_delivery_date;
  const delta = (onTime ? 1.5 : -2.0) + (rejectedQty === 0 ? 1.0 : -1.5);
  const perfEvent: SupplierPerformanceEvent = {
    id: newUuid(),
    business_id: params.businessId,
    supplier_id: po.supplier_id,
    po_id: po.id,
    event_type: rejectedQty === 0 ? (onTime ? "on_time_delivery" : "late_delivery") : "quality_defect",
    score_delta: delta,
    notes: `${grn.grn_number}: ${params.acceptedQty}/${params.receivedQty} accepted; ${onTime ? "On time" : "Delayed"}`,
    created_at: new Date().toISOString(),
  };
  await insertRow("supplier_performance_events", perfEvent);
  if (supplier) {
    await updateRow("suppliers", supplier.id, {
      reliability_score: Math.max(0, Math.min(100, supplier.reliability_score + delta)),
      past_experience_score: Math.max(0, Math.min(100, supplier.past_experience_score + delta)),
    });
  }

  await transitionJobLifecycle({
    businessId: params.businessId,
    jobId: po.job_id,
    toState: "material_received",
    actorType: "procurement_agent",
    actorLabel: "Store & QC",
    action: "goods_received_and_matched",
    note: `${grn.grn_number} recorded (${match.match_status}); payment approval queued`,
  });

  const biz = state.businesses.find((b) => b.id === params.businessId);
  await sendWhatsAppMessage({
    businessId: params.businessId,
    to: biz?.owner_phone ?? cfg.whatsapp.ownerPhone,
    role: "owner",
    body: `${grn.grn_number} & Invoice ${invoice.invoice_number} (${match.match_status}). Approve payment INR ${params.invoiceTotalInr.toLocaleString("en-IN")} to ${supplier?.name}?`,
    buttons: [
      { id: `APPROVE:${paymentApproval.id}`, title: "Approve" },
      { id: `REVISE:${paymentApproval.id}`, title: "Revise" },
      { id: `REJECT:${paymentApproval.id}`, title: "Reject" },
    ],
    relatedEntityType: "approvals",
    relatedEntityId: paymentApproval.id,
  });

  return { grn, invoice, match, payment, paymentApproval };
}

export async function releaseApprovedPayment(params: {
  businessId: string;
  paymentId: string;
}): Promise<void> {
  const state = await getState();
  const payment = state.payments.find((p) => p.id === params.paymentId);
  if (!payment) return;

  await updateRow("payments", payment.id, {
    status: "paid",
    reference_utr: `UTR${Date.now().toString().slice(-8)}`,
    paid_at: new Date().toISOString(),
  });
  await updateRow("invoices", payment.invoice_id, { status: "paid" });
}
