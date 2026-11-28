import { getState, updateRow } from "@/lib/db/store";
import { normalizePhone } from "@/lib/whatsapp/client";
import {
  handleInboundWhatsAppMessage,
  handleWhatsAppStatusUpdate,
} from "@/lib/whatsapp/inbound-handler";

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
          image?: { caption?: string };
          document?: { caption?: string; filename?: string };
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

      for (const st of value.statuses ?? []) {
        if (!st.id || !st.status) continue;
        await handleWhatsAppStatusUpdate({
          provider: "meta",
          messageId: st.id,
          status: st.status,
          errorMessage: st.errors?.[0]?.message ?? st.errors?.[0]?.title ?? null,
        });
        processedStatuses += 1;
      }

      const contactMap = new Map(
        (value.contacts ?? []).map((c) => [normalizePhone(c.wa_id ?? ""), c.profile?.name])
      );

      for (const msg of value.messages ?? []) {
        const fromPhone = normalizePhone(msg.from ?? "");
        if (!fromPhone) continue;

        const messageId = msg.id ?? `wamid.meta.in.${Date.now()}`;
        const timestampIso = msg.timestamp
          ? new Date(Number(msg.timestamp) * 1000).toISOString()
          : new Date().toISOString();

        const result = await handleInboundWhatsAppMessage({
          provider: "meta",
          messageId,
          chatId: `${fromPhone}@s.whatsapp.net`,
          fromPhone,
          senderName: contactMap.get(fromPhone),
          timestampIso,
          messageType: msg.interactive?.button_reply
            ? "interactive"
            : msg.image
            ? "image"
            : msg.document
            ? "document"
            : "text",
          textBody:
            msg.text?.body ??
            msg.image?.caption ??
            msg.document?.caption ??
            (msg.document?.filename ? `[Document: ${msg.document.filename}]` : undefined),
          buttonReplyId: msg.interactive?.button_reply?.id,
          buttonReplyTitle: msg.interactive?.button_reply?.title,
          rawPayload: msg as unknown as Record<string, unknown>,
        });

        if (result.handledAs === "approval") {
          processedApprovals += 1;
          processedMessages += 1;
        } else if (result.handledAs === "sales_enquiry") {
          processedMessages += 1;
        }
      }
    }
  }

  return { processedMessages, processedStatuses, processedApprovals };
}
