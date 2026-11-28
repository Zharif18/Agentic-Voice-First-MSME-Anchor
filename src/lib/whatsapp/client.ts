import crypto from "node:crypto";
import { getConfig } from "@/lib/config";
import { insertRow, newUuid } from "@/lib/db/store";
import { WhatsAppMessage } from "@/lib/types/domain";

export interface InteractiveButton {
  id: string;
  title: string; // Max 20 chars per Meta spec
}

export interface SendWhatsAppParams {
  businessId: string;
  to: string;
  role: "customer" | "owner" | "supplier";
  body: string;
  lastInboundAt?: string | null;
  templateName?: string;
  templateParams?: string[];
  buttons?: InteractiveButton[];
  relatedEntityType?: string;
  relatedEntityId?: string;
}

export function normalizePhone(phone: string): string {
  return phone.replace(/[^\d]/g, "");
}

export function isWithin24HourWindow(lastInboundAt?: string | null): boolean {
  if (!lastInboundAt) return false;
  const diffMs = Date.now() - new Date(lastInboundAt).getTime();
  return diffMs >= 0 && diffMs <= 24 * 60 * 60 * 1000;
}

export function verifyWebhookChallenge(
  mode: string | null,
  token: string | null,
  challenge: string | null
): { valid: boolean; challenge?: string } {
  const cfg = getConfig();
  if (mode === "subscribe" && token === cfg.whatsapp.verifyToken && challenge) {
    return { valid: true, challenge };
  }
  return { valid: false };
}

export function verifyMetaSignature(rawBody: string, signatureHeader: string | null): boolean {
  const cfg = getConfig();
  const secret = cfg.whatsapp.appSecret;
  // If app secret is not configured in local simulation mode, allow explicit simulation requests
  if (!secret) {
    return cfg.whatsapp.simulationMode;
  }
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) {
    return false;
  }
  const expected =
    "sha256=" + crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  const expectedBuf = Buffer.from(expected, "utf8");
  const actualBuf = Buffer.from(signatureHeader, "utf8");
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export async function sendWhatsAppMessage(params: SendWhatsAppParams): Promise<WhatsAppMessage> {
  const cfg = getConfig();
  const phone = normalizePhone(params.to);
  const withinWindow = params.role === "customer" ? isWithin24HourWindow(params.lastInboundAt) : true;

  // Outside the 24h customer-service window, Meta requires an approved template message
  const useTemplate = Boolean(params.templateName) && (!withinWindow || params.role === "supplier");
  const useInteractive = !useTemplate && Boolean(params.buttons && params.buttons.length > 0);

  let payload: Record<string, unknown>;
  let messageType: WhatsAppMessage["message_type"] = "text";

  if (useTemplate && params.templateName) {
    messageType = "template";
    payload = {
      messaging_product: "whatsapp",
      to: phone,
      type: "template",
      template: {
        name: params.templateName,
        language: { code: "en" },
        components: [
          {
            type: "body",
            parameters: (params.templateParams ?? [params.body]).map((text) => ({
              type: "text",
              text: text.slice(0, 1000),
            })),
          },
        ],
      },
    };
  } else if (useInteractive && params.buttons) {
    messageType = "interactive";
    payload = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: phone,
      type: "interactive",
      interactive: {
        type: "button",
        body: { text: params.body.slice(0, 1024) },
        action: {
          buttons: params.buttons.slice(0, 3).map((b) => ({
            type: "reply",
            reply: {
              id: b.id,
              title: b.title.slice(0, 20),
            },
          })),
        },
      },
    };
  } else {
    messageType = "text";
    payload = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: phone,
      type: "text",
      text: { preview_url: true, body: params.body },
    };
  }

  let status: WhatsAppMessage["status"] = "simulated";
  let waMessageId = `wamid.sim.${Date.now()}.${Math.floor(Math.random() * 1000)}`;
  let errorMessage: string | null = null;

  if (!cfg.whatsapp.simulationMode && cfg.whatsapp.accessToken && cfg.whatsapp.phoneNumberId) {
    try {
      const url = `https://graph.facebook.com/${cfg.whatsapp.apiVersion}/${cfg.whatsapp.phoneNumberId}/messages`;
      const resp = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${cfg.whatsapp.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });
      const json = (await resp.json()) as {
        messages?: Array<{ id: string }>;
        error?: { message: string };
      };
      if (resp.ok && json.messages?.[0]?.id) {
        status = "sent";
        waMessageId = json.messages[0].id;
      } else {
        status = "failed";
        errorMessage = json.error?.message ?? `HTTP ${resp.status}`;
      }
    } catch (err) {
      status = "failed";
      errorMessage = err instanceof Error ? err.message : "Network error sending WhatsApp message";
    }
  }

  const record: WhatsAppMessage = {
    id: newUuid(),
    business_id: params.businessId,
    direction: "outbound",
    counterparty_phone: phone,
    counterparty_role: params.role,
    wa_message_id: waMessageId,
    message_type: messageType,
    body: params.body,
    template_name: useTemplate ? params.templateName ?? null : null,
    interactive_payload: useInteractive ? payload : null,
    within_24h_window: withinWindow,
    status,
    error_message: errorMessage,
    related_entity_type: params.relatedEntityType ?? null,
    related_entity_id: params.relatedEntityId ?? null,
    raw_payload: payload,
    created_at: new Date().toISOString(),
  };

  await insertRow("whatsapp_messages", record);
  return record;
}
