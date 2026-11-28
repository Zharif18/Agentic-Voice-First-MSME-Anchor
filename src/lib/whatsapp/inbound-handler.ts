import { processApprovalDecision, OwnerDecision } from "@/lib/agents/approval-agent";
import { runSalesAgent } from "@/lib/agents/sales-agent";
import { getActiveBusinessId, getState, insertRow, newUuid, updateRow } from "@/lib/db/store";
import { WhatsAppMessage, WhatsAppProvider } from "@/lib/types/domain";
import { normalizePhone, sendWhatsAppMessage } from "@/lib/whatsapp/client";

export interface NormalizedInboundMessageEvent {
  provider: WhatsAppProvider;
  messageId: string;
  chatId: string;
  fromPhone: string;
  senderName?: string;
  timestampIso: string;
  messageType: "text" | "interactive" | "image" | "document";
  textBody?: string;
  buttonReplyId?: string;
  buttonReplyTitle?: string;
  rawPayload?: Record<string, unknown>;
}

export interface NormalizedStatusEvent {
  provider: WhatsAppProvider;
  messageId: string;
  status: "sent" | "delivered" | "read" | "failed";
  errorMessage?: string | null;
}

/**
 * Shared domain event handler used by both MetaCloudAdapter webhook and BaileysAdapter
 * so agents and database logic stay completely provider-agnostic.
 */
export async function handleInboundWhatsAppMessage(
  event: NormalizedInboundMessageEvent
): Promise<{ handledAs: "approval" | "sales_enquiry" | "duplicate" | "ignored" }> {
  const state = await getState();
  const businessId = await getActiveBusinessId();
  const fromPhone = normalizePhone(event.fromPhone);
  if (!fromPhone) return { handledAs: "ignored" };

  // Deduplicate by message_id / wa_message_id
  if (event.messageId) {
    const duplicate = state.whatsapp_messages.some(
      (m) => m.message_id === event.messageId || m.wa_message_id === event.messageId
    );
    if (duplicate) return { handledAs: "duplicate" };
  }

  // Check interactive button reply OR text approval shortcut (e.g. "APPROVE:<uuid>")
  const trimmedText = event.textBody?.trim() ?? "";
  const buttonPayload =
    event.buttonReplyId ||
    (/^(APPROVE|REVISE|REJECT):[a-zA-Z0-9-]+$/i.test(trimmedText) ? trimmedText : undefined);

  if (buttonPayload && /^(APPROVE|REVISE|REJECT):/i.test(buttonPayload)) {
    const [actionRaw, approvalId] = buttonPayload.split(":");
    const decision = actionRaw.toLowerCase() as OwnerDecision;

    const inboundApprovalMsg: WhatsAppMessage = {
      id: newUuid(),
      business_id: businessId,
      provider: event.provider,
      direction: "inbound",
      counterparty_phone: fromPhone,
      counterparty_role: "owner",
      wa_message_id: event.messageId,
      message_id: event.messageId,
      chat_id: event.chatId,
      message_timestamp: event.timestampIso,
      message_type: event.buttonReplyId ? "interactive" : "text",
      body: event.buttonReplyTitle || trimmedText || buttonPayload,
      within_24h_window: true,
      status: "received",
      related_entity_type: "approvals",
      related_entity_id: approvalId,
      related_approval_id: approvalId,
      raw_payload: event.rawPayload ?? null,
      created_at: event.timestampIso,
    };
    await insertRow("whatsapp_messages", inboundApprovalMsg);

    const result = await processApprovalDecision({
      approvalId,
      decision,
      channel: "whatsapp",
      notes: `Triggered via ${event.provider} WhatsApp (${event.buttonReplyTitle ?? actionRaw})`,
    });

    await sendWhatsAppMessage({
      businessId,
      to: fromPhone,
      role: "owner",
      body: `Approval recorded (${result.approval.status}): ${result.sideEffectSummary}`,
      relatedEntityType: "approvals",
      relatedEntityId: approvalId,
      relatedApprovalId: approvalId,
    });

    return { handledAs: "approval" };
  }

  if (trimmedText) {
    await runSalesAgent({
      businessId,
      fromPhone,
      senderName: event.senderName,
      body: trimmedText,
      waMessageId: event.messageId,
      provider: event.provider,
      chatId: event.chatId,
      messageTimestamp: event.timestampIso,
      messageType: event.messageType === "image" || event.messageType === "document" ? event.messageType : "text",
      rawPayload: event.rawPayload,
    });
    return { handledAs: "sales_enquiry" };
  }

  return { handledAs: "ignored" };
}

export async function handleWhatsAppStatusUpdate(
  event: NormalizedStatusEvent
): Promise<boolean> {
  const state = await getState();
  const msg = state.whatsapp_messages.find(
    (m) => m.message_id === event.messageId || m.wa_message_id === event.messageId
  );
  if (!msg) return false;

  await updateRow("whatsapp_messages", msg.id, {
    status: event.status,
    error_message: event.errorMessage ?? null,
  });
  return true;
}
