import fs from "node:fs";
import path from "node:path";
import { getConfig } from "@/lib/config";
import { getState, insertRow, newUuid, updateRow } from "@/lib/db/store";
import { recordAuditEvent } from "@/lib/domain/audit";
import { extractSalesExtractionWithWrapper } from "@/lib/agents/sales-helper";
import {
  computeMissingRequiredFields,
  extractSalesEnquiryWithLlm,
} from "@/lib/llm/provider";
import {
  Approval,
  Customer,
  Enquiry,
  FollowUp,
  Product,
  WhatsAppMessage,
  WhatsAppProvider,
} from "@/lib/types/domain";
import { WhatsAppAttachment } from "@/lib/whatsapp/adapter";
import { normalizePhone, sendWhatsAppMessage } from "@/lib/whatsapp/client";
import {
  buildMultilingualSalesReply,
  CustomerLanguage,
  detectCustomerLanguage,
  TAMIL_STRINGS,
} from "@/lib/whatsapp/tamil-templates";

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
  inboundMessage?: WhatsAppMessage;
  outboundMessage: WhatsAppMessage;
  sampleImageMessages?: WhatsAppMessage[];
  followUp?: FollowUp;
  ownerAlertMessage?: WhatsAppMessage;
  approvalCreated?: Approval;
  providerUsed: string;
}

function buildProductImageAttachment(product: Product, appUrl: string): WhatsAppAttachment | undefined {
  const imgRel = product.photo_url ?? product.sample_image_url;
  if (!imgRel || imgRel.includes("#")) return undefined;

  if (imgRel.startsWith("http://") || imgRel.startsWith("https://")) {
    return {
      kind: "image",
      url: imgRel,
      mimeType: "image/jpeg",
      filename: "furniture-sample.jpg",
    };
  }

  const cleanRel = imgRel.startsWith("/") ? imgRel.slice(1) : imgRel;
  const localPath = path.join(process.cwd(), "public", cleanRel);
  const buffer = fs.existsSync(localPath) ? fs.readFileSync(localPath) : undefined;
  return {
    kind: "image",
    url: `${appUrl}${imgRel.startsWith("/") ? imgRel : `/${imgRel}`}`,
    buffer,
    mimeType: "image/png",
    filename: path.basename(cleanRel),
  };
}

async function notifyOwnerNonFatal(params: {
  businessId: string;
  ownerPhone: string;
  body: string;
  relatedEntityType: string;
  relatedEntityId: string;
  buttons?: Array<{ id: string; title: string }>;
}): Promise<WhatsAppMessage | undefined> {
  try {
    return await sendWhatsAppMessage({
      businessId: params.businessId,
      to: params.ownerPhone,
      role: "owner",
      body: params.body,
      buttons: params.buttons,
      relatedEntityType: params.relatedEntityType,
      relatedEntityId: params.relatedEntityId,
    });
  } catch (err) {
    console.warn(
      "SalesAgent owner alert failed (non-fatal):",
      err instanceof Error ? err.message : err
    );
    return undefined;
  }
}

/**
 * Triggered when a customer submits the /shop storefront "I'm interested" form
 * with explicit consent. Creates customer + enquiry (source=storefront) and sends
 * the first WhatsApp message with the product image in the customer's detected language.
 */
export async function triggerStorefrontSalesAgent(input: {
  businessId: string;
  name: string;
  address?: string;
  whatsappPhone: string;
  productId: string;
  quantity: number;
  note?: string;
  consentGiven: boolean;
}): Promise<SalesAgentResult> {
  if (!input.consentGiven) {
    throw new Error("Explicit WhatsApp contact consent is required.");
  }

  const cfg = getConfig();
  const state = await getState();
  const phone = normalizePhone(input.whatsappPhone);
  const nowIso = new Date().toISOString();

  const product = state.products.find((p) => p.id === input.productId);
  if (!product) {
    throw new Error(`Product ${input.productId} not found.`);
  }

  let customer = state.customers.find(
    (c) => c.business_id === input.businessId && normalizePhone(c.whatsapp_phone) === phone
  );
  if (!customer) {
    customer = {
      id: newUuid(),
      business_id: input.businessId,
      name: input.name,
      company_name: null,
      whatsapp_phone: phone,
      email: null,
      city: input.address?.trim() ?? null,
      gstin: null,
      last_inbound_at: nowIso,
      notes: "Created via /shop storefront with consent",
      created_at: nowIso,
    };
    await insertRow("customers", customer);
  } else {
    const updated = await updateRow("customers", customer.id, {
      name: input.name || customer.name,
      city: input.address?.trim() || customer.city,
      last_inbound_at: nowIso,
    });
    if (updated) customer = updated;
  }

  const noteText = input.note?.trim() ?? "";
  const detectedLang: CustomerLanguage = noteText ? detectCustomerLanguage(noteText) : "en";
  const { extraction, providerUsed } = await extractSalesEnquiryWithLlm(
    noteText || `${input.quantity} ${product.name}`,
    {
      product_name: product.name,
      quantity: input.quantity,
    }
  );

  const deliveryLoc = input.address?.trim() || extraction.delivery_location;

  const missingRequired = computeMissingRequiredFields({
    quantity: input.quantity,
    finish: extraction.finish,
    delivery_location: deliveryLoc,
    deadline: extraction.deadline,
  });

  const isComplete = missingRequired.length === 0;
  const enquiryStatus: Enquiry["status"] = isComplete ? "awaiting_owner_followup" : "qualifying";
  const estimatedQuoteInr = input.quantity * product.unit_price;

  const enquiry: Enquiry = {
    id: newUuid(),
    business_id: input.businessId,
    customer_id: customer.id,
    product_id: product.id,
    enquiry_code: `ENQ-2026-${state.enquiries.length + 101}`,
    source: "storefront",
    consent_given: true,
    consent_timestamp: nowIso,
    language: detectedLang,
    finish: extraction.finish ?? null,
    status: enquiryStatus,
    raw_message: `Storefront enquiry for ${input.quantity}x ${product.name}${noteText ? ` | Note: ${noteText}` : ""}${input.address ? ` | Address: ${input.address}` : ""}`,
    product_name: product.name,
    quantity: input.quantity,
    specifications: extraction.specifications ?? Object.values(product.specs ?? {}).join(", "),
    deadline: extraction.deadline,
    delivery_location: deliveryLoc,
    budget_inr: extraction.budget_inr,
    sample_requested: false,
    sample_sent: false,
    missing_fields: missingRequired.map((f) =>
      f === "city" ? "delivery location" : f === "deadline" ? "target delivery date" : f
    ),
    estimated_quote_inr: estimatedQuoteInr,
    created_at: nowIso,
    updated_at: nowIso,
  };
  await insertRow("enquiries", enquiry);

  const replyBody = buildMultilingualSalesReply({
    language: detectedLang,
    customerName: customer.name,
    productName: product.name,
    tamilCaption: product.tamil_caption,
    missingFields: missingRequired,
    appUrl: cfg.appUrl,
  });

  const attachment = buildProductImageAttachment(product, cfg.appUrl);
  let outboundMessage: WhatsAppMessage;
  try {
    outboundMessage = await sendWhatsAppMessage({
      businessId: input.businessId,
      to: phone,
      role: "customer",
      body: replyBody,
      attachment,
      lastInboundAt: nowIso,
      relatedEntityType: "enquiries",
      relatedEntityId: enquiry.id,
      relatedEnquiryId: enquiry.id,
    });
  } catch (sendErr) {
    // If sending with media attachment failed, fallback cleanly to direct text send
    console.warn("Outbound with attachment failed, retrying text-only:", sendErr);
    outboundMessage = await sendWhatsAppMessage({
      businessId: input.businessId,
      to: phone,
      role: "customer",
      body: `${replyBody}\n\nProduct photo: ${product.photo_url || product.sample_image_url}`,
      lastInboundAt: nowIso,
      relatedEntityType: "enquiries",
      relatedEntityId: enquiry.id,
      relatedEnquiryId: enquiry.id,
    });
  }

  const business = state.businesses.find((b) => b.id === input.businessId);
  const ownerPhone = business?.owner_phone ?? cfg.whatsapp.ownerPhone;
  const ownerAlertMessage = await notifyOwnerNonFatal({
    businessId: input.businessId,
    ownerPhone,
    body: isComplete
      ? `Ready for follow-up (${enquiry.enquiry_code}): ${customer.name} wants ${enquiry.quantity}x ${product.name} (${enquiry.finish}, ${enquiry.delivery_location}, by ${enquiry.deadline}). Est INR ${estimatedQuoteInr.toLocaleString("en-IN")}.`
      : `New storefront enquiry ${enquiry.enquiry_code} from ${customer.name}: ${enquiry.quantity}x ${product.name}. Missing: ${enquiry.missing_fields.join(", ")}.`,
    relatedEntityType: "enquiries",
    relatedEntityId: enquiry.id,
  });

  await recordAuditEvent({
    businessId: input.businessId,
    actorType: "sales_agent",
    actorId: providerUsed,
    action: "storefront_enquiry_created",
    entityType: "enquiries",
    entityId: enquiry.id,
    fromState: "enquiry_received",
    toState: enquiryStatus,
    details: {
      source: "storefront",
      product_id: product.id,
      language: detectedLang,
      consent_given: true,
      missing_fields: enquiry.missing_fields,
    },
  });

  return {
    customer,
    enquiry,
    outboundMessage,
    ownerAlertMessage,
    providerUsed,
  };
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
  const lang: CustomerLanguage =
    extraction.language !== "en"
      ? extraction.language
      : enquiry?.language ?? "en";

  const matchedProduct =
    (enquiry?.product_id
      ? state.products.find((p) => p.id === enquiry?.product_id)
      : undefined) ??
    state.products.find(
      (p) =>
        p.business_id === input.businessId &&
        extraction.product_name &&
        p.name.toLowerCase().includes(extraction.product_name.toLowerCase().split(" ")[0])
    ) ??
    state.products.find((p) => p.business_id === input.businessId);

  const qty = extraction.quantity ?? enquiry?.quantity ?? null;
  const finish = extraction.finish ?? enquiry?.finish ?? null;
  const deliveryLocation = extraction.delivery_location ?? enquiry?.delivery_location ?? null;
  const deadline = extraction.deadline ?? enquiry?.deadline ?? null;

  const missingRequired = computeMissingRequiredFields({
    quantity: qty,
    finish,
    delivery_location: deliveryLocation,
    deadline,
  });

  const unitPrice = matchedProduct?.unit_price ?? 14500;
  const estimatedQuoteInr = qty ? qty * unitPrice : enquiry?.estimated_quote_inr ?? null;

  const nextStatus: Enquiry["status"] =
    extraction.intent === "order_confirm"
      ? "awaiting_owner_review"
      : missingRequired.length === 0
      ? "awaiting_owner_followup"
      : "qualifying";

  if (!enquiry) {
    const count = state.enquiries.length + 101;
    enquiry = {
      id: newUuid(),
      business_id: input.businessId,
      customer_id: customer.id,
      product_id: matchedProduct?.id ?? null,
      enquiry_code: `ENQ-2026-${count}`,
      source: "whatsapp",
      consent_given: true,
      language: lang,
      finish,
      status: nextStatus,
      raw_message: input.body,
      product_name: extraction.product_name ?? matchedProduct?.name ?? null,
      quantity: qty,
      specifications: extraction.specifications,
      deadline,
      delivery_location: deliveryLocation,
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
      language: lang,
      finish,
      raw_message: `${enquiry.raw_message}\nCustomer: ${input.body}`,
      product_name: extraction.product_name ?? enquiry.product_name,
      quantity: qty,
      specifications: extraction.specifications ?? enquiry.specifications,
      deadline,
      delivery_location: deliveryLocation,
      budget_inr: extraction.budget_inr ?? enquiry.budget_inr,
      sample_requested: enquiry.sample_requested || extraction.sample_requested,
      sample_sent: enquiry.sample_sent || extraction.sample_requested,
      missing_fields: extraction.missing_fields,
      estimated_quote_inr: estimatedQuoteInr,
    });
    if (updatedEnq) enquiry = updatedEnq;
  }

  // 5. If customer requested sample/photos/references, send matching product images with captions
  const sampleImageMessages: WhatsAppMessage[] = [];
  if (extraction.sample_requested) {
    const matchingProducts = state.products
      .filter(
        (p) =>
          p.business_id === input.businessId &&
          (!extraction.product_name ||
            p.name.toLowerCase().includes(extraction.product_name.toLowerCase().split(" ")[0]) ||
            p.id === matchedProduct?.id)
      )
      .slice(0, 2);
    const toSend = matchingProducts.length > 0 ? matchingProducts : matchedProduct ? [matchedProduct] : [];
    for (const prod of toSend) {
      const att = buildProductImageAttachment(prod, cfg.appUrl);
      const caption =
        lang === "ta"
          ? `${prod.name} — ₹${prod.unit_price.toLocaleString("en-IN")} | ${prod.tamil_caption ?? prod.description ?? ""}`
          : `${prod.name} (₹${prod.unit_price.toLocaleString("en-IN")}/unit) — ${prod.description ?? ""}${
              prod.tamil_caption ? `\n${prod.tamil_caption}` : ""
            }`;
      const imgMsg = await sendWhatsAppMessage({
        businessId: input.businessId,
        to: phone,
        role: "customer",
        body: caption,
        attachment: att,
        lastInboundAt: nowIso,
        relatedEntityType: "enquiries",
        relatedEntityId: enquiry.id,
        relatedEnquiryId: enquiry.id,
      });
      sampleImageMessages.push(imgMsg);
    }
  }

  // 6. Reply to customer in detected language (fixed Tamil strings for ta/tanglish, LLM/structured for en)
  const replyBody =
    lang === "ta" || lang === "tanglish"
      ? buildMultilingualSalesReply({
          language: lang,
          customerName: customer.name,
          productName: enquiry.product_name ?? matchedProduct?.name ?? "Modular Furniture",
          tamilCaption: matchedProduct?.tamil_caption,
          missingFields: missingRequired,
          sampleRequested: extraction.sample_requested,
          appUrl: cfg.appUrl,
        })
      : extraction.reply_message;

  const outboundMessage = await sendWhatsAppMessage({
    businessId: input.businessId,
    to: phone,
    role: "customer",
    body: replyBody,
    lastInboundAt: nowIso,
    relatedEntityType: "enquiries",
    relatedEntityId: enquiry.id,
    relatedEnquiryId: enquiry.id,
  });

  // 7. Schedule follow-up if sample requested or still qualifying
  let followUp: FollowUp | undefined;
  if (extraction.sample_requested || missingRequired.length > 0) {
    followUp = {
      id: newUuid(),
      business_id: input.businessId,
      entity_type: "enquiry",
      entity_id: enquiry.id,
      recipient_phone: phone,
      recipient_name: customer.name,
      channel: "whatsapp",
      scheduled_for: new Date(Date.now() + 24 * 3600_000).toISOString(),
      message_text:
        lang === "ta"
          ? TAMIL_STRINGS.sampleMessage(enquiry.product_name ?? "TeakCraft", cfg.appUrl)
          : extraction.sample_requested
          ? `Namaste ${customer.name} ji, did you get a chance to review our TeakCraft sample photos for ${enquiry.enquiry_code}?`
          : `Namaste ${customer.name} ji, gentle follow-up on ${enquiry.enquiry_code} — please share ${extraction.missing_fields.join(", ")} so we can send your quote.`,
      status: "scheduled",
      requires_owner_approval: false,
      created_at: nowIso,
    };
    await insertRow("follow_ups", followUp);
  }

  // 8. Notify owner (NON-FATAL try/catch)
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

      ownerAlertMessage = await notifyOwnerNonFatal({
        businessId: input.businessId,
        ownerPhone,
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
  } else if (nextStatus === "awaiting_owner_followup") {
    ownerAlertMessage = await notifyOwnerNonFatal({
      businessId: input.businessId,
      ownerPhone,
      body: `Ready for follow-up (${enquiry.enquiry_code}): ${customer.name} • ${qty}x ${enquiry.product_name} (${finish}, ${deliveryLocation}, by ${deadline}). Est INR ${(estimatedQuoteInr ?? 0).toLocaleString("en-IN")}.`,
      relatedEntityType: "enquiries",
      relatedEntityId: enquiry.id,
    });
  } else {
    ownerAlertMessage = await notifyOwnerNonFatal({
      businessId: input.businessId,
      ownerPhone,
      body: `Sales Agent update (${enquiry.enquiry_code}): ${customer.name} asked about ${enquiry.product_name ?? "products"}${extraction.sample_requested ? " + sample photos sent" : ""}. Missing: ${extraction.missing_fields.join(", ") || "None"}.`,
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
      language: lang,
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
    sampleImageMessages,
    followUp,
    ownerAlertMessage,
    approvalCreated,
    providerUsed,
  };
}
