import { processApprovalDecision, OwnerDecision } from "@/lib/agents/approval-agent";
import { runSalesAgent } from "@/lib/agents/sales-agent";
import { getActiveBusinessId, getState, updateRow } from "@/lib/db/store";
import { normalizePhone, sendWhatsAppMessage } from "@/lib/whatsapp/client";

export interface MetaWebhookPayload {
  object?: string;
  entry?: Array<{
    id?: string;
    changes?: Array<{
      field?: string;
      value?: {
        metadata?: { phone_number_id?: string; display_phone_number?: string };
        contacts?: Array<{ profile?: { name?: string }; wa_id?: string }>;
        messages?: Array<{
          id?: string;
          from?: string;
          timestamp?: string;
          type?: string;
          text?: { body?: string };
          interactive?: {
            type?: string;
            button_reply?: { id?: string; title?: string };
          };
        }>;
        statuses?: Array<{
          id?: string;
          status?: "sent" | "delivered" | "read" | "failed";
          recipient_id?: string;
          errors?: Array<{ code?: number; title?: string; message?: string }>;
        }>;
      };
    }>;
  }>;
}

export async function processMetaWebhookPayload(payload: MetaWebhookPayload): Promise<{
  processedMessages: number;
  processedStatuses: number;
  processedApprovals: number;
}> {
  const state = await getState();
  const businessId = await getActiveBusinessId();
  const conn = state.whatsapp_connections[0];
  if (conn) {
    await updateRow("whatsapp_connections", conn.id, {
      last_webhook_at: new Date().toISOString(),
      webhook_verified: true,
    });
  }

  let processedMessages = 0;
  let processedStatuses = 0;
  let processedApprovals = 0;

  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      if (!value) continue;

      // 1. Delivery / Read / Failed status updates
      for (const st of value.statuses ?? []) {
        if (!st.id || !st.status) continue;
        const freshState = await getState();
        const msg = freshState.whatsapp_messages.find((m) => m.wa_message_id === st.id);
        if (msg) {
          await updateRow("whatsapp_messages", msg.id, {
            status: st.status,
            error_message: st.errors?.[0]?.message ?? st.errors?.[0]?.title ?? null,
          });
        }
        processedStatuses += 1;
      }

      // 2. Inbound messages (customer enquiries or owner interactive button clicks)
      const contactMap = new Map(
        (value.contacts ?? []).map((c) => [normalizePhone(c.wa_id ?? ""), c.profile?.name])
      );

      for (const msg of value.messages ?? []) {
        const fromPhone = normalizePhone(msg.from ?? "");
        if (!fromPhone) continue;

        // Deduplicate by wa_message_id
        if (msg.id) {
          const freshState = await getState();
          const alreadySeen = freshState.whatsapp_messages.some((m) => m.wa_message_id === msg.id);
          if (alreadySeen) continue;
        }

        const buttonId = msg.interactive?.button_reply?.id;
        if (buttonId && /^(APPROVE|REVISE|REJECT):/.test(buttonId)) {
          const [actionRaw, approvalId] = buttonId.split(":");
          const decision = actionRaw.toLowerCase() as OwnerDecision;
          const result = await processApprovalDecision({
            approvalId,
            decision,
            channel: "whatsapp",
            notes: `Triggered via WhatsApp interactive button (${msg.interactive?.button_reply?.title ?? actionRaw})`,
          });

          await sendWhatsAppMessage({
            businessId,
            to: fromPhone,
            role: "owner",
            body: `Approval recorded (${result.approval.status}): ${result.sideEffectSummary}`,
            relatedEntityType: "approvals",
            relatedEntityId: approvalId,
          });
          processedApprovals += 1;
          processedMessages += 1;
          continue;
        }

        const textBody = msg.text?.body?.trim();
        if (textBody) {
          await runSalesAgent({
            businessId,
            fromPhone,
            senderName: contactMap.get(fromPhone),
            body: textBody,
            waMessageId: msg.id,
            rawPayload: msg as unknown as Record<string, unknown>,
          });
          processedMessages += 1;
        }
      }
    }
  }

  return { processedMessages, processedStatuses, processedApprovals };
}
