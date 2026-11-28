import { getConfig } from "@/lib/config";
import { getState, insertRow, newUuid, updateRow } from "@/lib/db/store";
import { recordAuditEvent } from "@/lib/domain/audit";
import { extractSalesExtractionWithWrapper } from "@/lib/agents/sales-helper";
import { Approval, Customer, Enquiry, FollowUp, WhatsAppMessage, WhatsAppProvider } from "@/lib/types/domain";
import { normalizePhone, sendWhatsAppMessage } from "@/lib/whatsapp/client";

export interface InboundCustomerMessageInput {
  businessId: string;
  fromPhone: string;
  senderName?: string;
  body: string;
  waMessageId?: string;
  provider?: WhatsAppProvider;
  chatId?: string;
  messageTimestamp?: string;
  messageType?: "text" | "image" | "document";
  rawPayload?: Record<string, unknown>;
}

export interface SalesAgentResult {
  customer: Customer;
  enquiry: Enquiry;
  inboundMessage: WhatsAppMessage;
  outboundMessage: WhatsAppMessage;
  followUp?: FollowUp;
  ownerAlertMessage?: WhatsAppMessage;
  approvalCreated?: Approval;
  providerUsed: string;
}

export async function runSalesAgent(input: InboundCustomerMessageInput): Promise<SalesAgentResult> {
  const cfg = getConfig();
  const state = await getState();
  const phone = normalizePhone(input.fromPhone);
  const nowIso = new Date().toISOString();

  // 1. Find or create customer
  let customer = state.customers.find(
    (c) => c.business_id === input.businessId && normalizePhone(c.whatsapp_phone) === phone
  );

  if (!customer) {
    customer = {
      id: newUuid(),
      business_id: input.businessId,
      name: input.senderName || `Customer ${phone.slice(-4)}`,
      company_name: null,
      whatsapp_phone: phone,
      email: null,
      city: null,
      gstin: null,
      last_inbound_at: nowIso,
      notes: "Created via inbound WhatsApp message",
      created_at: nowIso,
    };
    await insertRow("customers", customer);
  } else {
    const updatedCust = await updateRow("customers", customer.id, { last_inbound_at: nowIso });
    if (updatedCust) customer = updatedCust;
  }

  // 2. Store inbound WhatsApp message
  const msgId = input.waMessageId ?? `wamid.in.${Date.now()}`;
  const inboundMessage: WhatsAppMessage = {
    id: newUuid(),
    business_id: input.businessId,
    provider: input.provider ?? cfg.whatsapp.provider,
    direction: "inbound",
    counterparty_phone: phone,
    counterparty_role: "customer",
    wa_message_id: msgId,
    message_id: msgId,
    chat_id: input.chatId ?? `${phone}@s.whatsapp.net`,
    message_timestamp: input.messageTimestamp ?? nowIso,
    message_type: input.messageType ?? "text",
    body: input.body,
    within_24h_window: true,
    status: "received",
    raw_payload: input.rawPayload ?? null,
    created_at: input.messageTimestamp ?? nowIso,
  };
  await insertRow("whatsapp_messages", inboundMessage);

  // 3. Find latest active enquiry for this customer
  let enquiry = [...state.enquiries]
    .reverse()
    .find(
      (e) =>
        e.business_id === input.businessId &&
        e.customer_id === customer.id &&
        e.status !== "order_confirmed" &&
        e.status !== "cancelled"
    );

  // 4. Extract intent & fields via Groq (or fallback)
  const { extraction, providerUsed } = await extractSalesExtractionWithWrapper(input.body, enquiry);

  const matchedProduct = state.products.find(
    (p) =>
      p.business_id === input.businessId &&
      extraction.product_name &&
      p.name.toLowerCase().includes(extraction.product_name.toLowerCase().split(" ")[0])
  );

  const qty = extraction.quantity ?? enquiry?.quantity ?? null;
  const unitPrice = matchedProduct?.unit_price ?? 14500;
  const estimatedQuoteInr = qty ? qty * unitPrice : enquiry?.estimated_quote_inr ?? null;

  const nextStatus: Enquiry["status"] =
    extraction.intent === "order_confirm" || extraction.missing_fields.length === 0
      ? "awaiting_owner_review"
      : "qualifying";

  if (!enquiry) {
    const count = state.enquiries.length + 101;
    enquiry = {
      id: newUuid(),
      business_id: input.businessId,
      customer_id: customer.id,
      product_id: matchedProduct?.id ?? null,
      enquiry_code: `ENQ-2026-${count}`,
      status: nextStatus,
      raw_message: input.body,
      product_name: extraction.product_name ?? matchedProduct?.name ?? null,
      quantity: qty,
      specifications: extraction.specifications,
      deadline: extraction.deadline,
      delivery_location: extraction.delivery_location,
      budget_inr: extraction.budget_inr,
      sample_requested: extraction.sample_requested,
      sample_sent: extraction.sample_requested,
      missing_fields: extraction.missing_fields,
      estimated_quote_inr: estimatedQuoteInr,
      created_at: nowIso,
      updated_at: nowIso,
    };
    await insertRow("enquiries", enquiry);
  } else {
    const updatedEnq = await updateRow("enquiries", enquiry.id, {
      product_id: matchedProduct?.id ?? enquiry.product_id,
      status: nextStatus,
      raw_message: `${enquiry.raw_message}\nCustomer: ${input.body}`,
      product_name: extraction.product_name ?? enquiry.product_name,
      quantity: qty,
      specifications: extraction.specifications ?? enquiry.specifications,
      deadline: extraction.deadline ?? enquiry.deadline,
      delivery_location: extraction.delivery_location ?? enquiry.delivery_location,
      budget_inr: extraction.budget_inr ?? enquiry.budget_inr,
      sample_requested: enquiry.sample_requested || extraction.sample_requested,
      sample_sent: enquiry.sample_sent || extraction.sample_requested,
      missing_fields: extraction.missing_fields,
      estimated_quote_inr: estimatedQuoteInr,
    });
    if (updatedEnq) enquiry = updatedEnq;
  }

  // 5. Reply to customer within 24-hour window (free-form)
  const outboundMessage = await sendWhatsAppMessage({
    businessId: input.businessId,
    to: phone,
    role: "customer",
    body: extraction.reply_message,
    lastInboundAt: nowIso,
    relatedEntityType: "enquiries",
    relatedEntityId: enquiry.id,
  });

  // 6. Schedule follow-up if sample requested or still qualifying
  let followUp: FollowUp | undefined;
  if (extraction.sample_requested || extraction.missing_fields.length > 0) {
    followUp = {
      id: newUuid(),
      business_id: input.businessId,
      entity_type: "enquiry",
      entity_id: enquiry.id,
      recipient_phone: phone,
      recipient_name: customer.name,
      channel: "whatsapp",
      scheduled_for: new Date(Date.now() + 24 * 3600_000).toISOString(),
      message_text: extraction.sample_requested
        ? `Namaste ${customer.name} ji, did you get a chance to review our TeakCraft sample swatches for ${enquiry.enquiry_code}?`
        : `Namaste ${customer.name} ji, gentle follow-up on ${enquiry.enquiry_code} — please share ${extraction.missing_fields.join(", ")} so we can send your quote.`,
      status: "scheduled",
      requires_owner_approval: false,
      created_at: nowIso,
    };
    await insertRow("follow_ups", followUp);
  }

  // 7. Notify owner & create approval when enquiry is ready or order_confirm requested
  let approvalCreated: Approval | undefined;
  let ownerAlertMessage: WhatsAppMessage | undefined;
  const business = state.businesses.find((b) => b.id === input.businessId);
  const ownerPhone = business?.owner_phone ?? cfg.whatsapp.ownerPhone;

  if (nextStatus === "awaiting_owner_review") {
    const idempotencyKey = `enq-confirm-${enquiry.id}-${enquiry.quantity ?? 0}`;
    const existingApproval = state.approvals.find((a) => a.idempotency_key === idempotencyKey);
    if (!existingApproval) {
      approvalCreated = {
        id: newUuid(),
        business_id: input.businessId,
        job_id: null,
        approval_type: "order_confirmation",
        entity_type: "enquiries",
        entity_id: enquiry.id,
        title: `Confirm Order for ${enquiry.enquiry_code} (${customer.name})`,
        summary: `${enquiry.quantity ?? "?"}x ${enquiry.product_name ?? "Custom Furniture"} • Location: ${enquiry.delivery_location ?? "TBD"} • Est. INR ${(estimatedQuoteInr ?? 0).toLocaleString("en-IN")}`,
        recommended_action: "Confirm order & trigger Planning + BOM + Inventory check",
        payload: { enquiry_id: enquiry.id },
        status: "pending",
        idempotency_key: idempotencyKey,
        created_at: nowIso,
      };
      await insertRow("approvals", approvalCreated);

      ownerAlertMessage = await sendWhatsAppMessage({
        businessId: input.businessId,
        to: ownerPhone,
        role: "owner",
        body: `New qualified enquiry ${enquiry.enquiry_code} from ${customer.name}: ${enquiry.quantity ?? "?"}x ${enquiry.product_name ?? "units"}, Est INR ${(estimatedQuoteInr ?? 0).toLocaleString("en-IN")}. Approve to confirm order & plan BOM?`,
        buttons: [
          { id: `APPROVE:${approvalCreated.id}`, title: "Approve" },
          { id: `REVISE:${approvalCreated.id}`, title: "Revise" },
          { id: `REJECT:${approvalCreated.id}`, title: "Reject" },
        ],
        relatedEntityType: "approvals",
        relatedEntityId: approvalCreated.id,
      });
    }
  } else {
    ownerAlertMessage = await sendWhatsAppMessage({
      businessId: input.businessId,
      to: ownerPhone,
      role: "owner",
      body: `Sales Agent update (${enquiry.enquiry_code}): ${customer.name} asked about ${enquiry.product_name ?? "products"}${extraction.sample_requested ? " + requested sample" : ""}. Missing: ${extraction.missing_fields.join(", ") || "None"}.`,
      relatedEntityType: "enquiries",
      relatedEntityId: enquiry.id,
    });
  }

  await recordAuditEvent({
    businessId: input.businessId,
    actorType: "sales_agent",
    actorId: providerUsed,
    action: extraction.sample_requested ? "sample_sent_and_followup_created" : "enquiry_processed",
    entityType: "enquiries",
    entityId: enquiry.id,
    fromState: enquiry.status,
    toState: nextStatus,
    details: {
      customer_phone: phone,
      intent: extraction.intent,
      sample_requested: extraction.sample_requested,
      missing_fields: extraction.missing_fields,
    },
  });

  return {
    customer,
    enquiry,
    inboundMessage,
    outboundMessage,
    followUp,
    ownerAlertMessage,
    approvalCreated,
    providerUsed,
  };
}
