import { getConfig } from "@/lib/config";
import { getState, insertRow, newUuid } from "@/lib/db/store";
import { WhatsAppMessage, WhatsAppProvider } from "@/lib/types/domain";

export interface InteractiveButton {
  id: string;
  title: string; // Max 20 chars per Meta spec
}

export interface WhatsAppAttachment {
  kind: "image" | "document";
  url?: string;
  buffer?: Buffer;
  mimeType: string;
  filename?: string;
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
  attachment?: WhatsAppAttachment;
  requiresOwnerApproval?: boolean;
  relatedEntityType?: string;
  relatedEntityId?: string;
  relatedEnquiryId?: string;
  relatedJobId?: string;
  relatedRfqId?: string;
  relatedApprovalId?: string;
}

export interface WhatsAppChannelStatus {
  provider: WhatsAppProvider;
  connected: boolean;
  status: string;
  warning?: string;
  details?: Record<string, unknown>;
}

export interface WhatsAppChannelAdapter {
  readonly provider: WhatsAppProvider;
  sendMessage(params: SendWhatsAppParams): Promise<WhatsAppMessage>;
  getStatus(): Promise<WhatsAppChannelStatus>;
}

export function normalizePhone(phone: string): string {
  return phone.replace(/[^\d]/g, "");
}

export function isWithin24HourWindow(lastInboundAt?: string | null): boolean {
  if (!lastInboundAt) return false;
  const diffMs = Date.now() - new Date(lastInboundAt).getTime();
  return diffMs >= 0 && diffMs <= 24 * 60 * 60 * 1000;
}

export function resolveRelationIds(params: SendWhatsAppParams) {
  const type = params.relatedEntityType;
  const id = params.relatedEntityId;
  return {
    related_enquiry_id: params.relatedEnquiryId ?? (type === "enquiries" ? id ?? null : null),
    related_job_id: params.relatedJobId ?? (type === "jobs" ? id ?? null : null),
    related_rfq_id: params.relatedRfqId ?? (type === "rfqs" ? id ?? null : null),
    related_approval_id: params.relatedApprovalId ?? (type === "approvals" ? id ?? null : null),
  };
}

/**
 * Enforces human-in-the-loop owner approval before sending any RFQ,
 * supplier negotiation message, PO, or final customer commitment.
 */
export async function enforceOwnerApprovalBeforeOutbound(
  params: SendWhatsAppParams
): Promise<void> {
  const gatedTypes = new Set([
    "rfqs",
    "purchase_orders",
    "supplier_negotiation",
    "customer_commitment",
  ]);
  const mustCheck =
    Boolean(params.requiresOwnerApproval) ||
    (params.relatedEntityType ? gatedTypes.has(params.relatedEntityType) : false);

  if (!mustCheck) return;

  const state = await getState();
  const entityId = params.relatedRfqId ?? params.relatedEntityId;
  const hasApproved = state.approvals.some(
    (a) =>
      a.status === "approved" &&
      (a.entity_id === entityId ||
        (params.relatedApprovalId && a.id === params.relatedApprovalId))
  );

  if (!hasApproved) {
    throw new Error(
      `Owner approval required before sending outbound WhatsApp message for ${
        params.relatedEntityType ?? "protected action"
      }.`
    );
  }
}

export function buildMetaMessagePayload(params: SendWhatsAppParams): {
  phone: string;
  withinWindow: boolean;
  useTemplate: boolean;
  useInteractive: boolean;
  messageType: WhatsAppMessage["message_type"];
  payload: Record<string, unknown>;
} {
  const phone = normalizePhone(params.to);
  const withinWindow = params.role === "customer" ? isWithin24HourWindow(params.lastInboundAt) : true;
  const useTemplate = Boolean(params.templateName) && (!withinWindow || params.role === "supplier");
  const useInteractive = !useTemplate && Boolean(params.buttons && params.buttons.length > 0);

  let payload: Record<string, unknown>;
  let messageType: WhatsAppMessage["message_type"] = "text";

  if (params.attachment) {
    messageType = params.attachment.kind;
    payload = {
      messaging_product: "whatsapp",
      to: phone,
      type: params.attachment.kind,
      [params.attachment.kind]: {
        link: params.attachment.url ?? "",
        caption: params.body,
        ...(params.attachment.kind === "document" && params.attachment.filename
          ? { filename: params.attachment.filename }
          : {}),
      },
    };
  } else if (useTemplate && params.templateName) {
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

  return { phone, withinWindow, useTemplate, useInteractive, messageType, payload };
}

export class SimulationWhatsAppAdapter implements WhatsAppChannelAdapter {
  readonly provider: WhatsAppProvider = "simulation";

  async getStatus(): Promise<WhatsAppChannelStatus> {
    return {
      provider: "simulation",
      connected: true,
      status: "simulation",
    };
  }

  async sendMessage(params: SendWhatsAppParams): Promise<WhatsAppMessage> {
    await enforceOwnerApprovalBeforeOutbound(params);
    const { phone, withinWindow, useTemplate, useInteractive, messageType, payload } =
      buildMetaMessagePayload(params);
    const waMessageId = `wamid.sim.${Date.now()}.${Math.floor(Math.random() * 1000)}`;
    const nowIso = new Date().toISOString();

    const record: WhatsAppMessage = {
      id: newUuid(),
      business_id: params.businessId,
      provider: "simulation",
      direction: "outbound",
      counterparty_phone: phone,
      counterparty_role: params.role,
      wa_message_id: waMessageId,
      message_id: waMessageId,
      chat_id: `${phone}@s.whatsapp.net`,
      message_timestamp: nowIso,
      message_type: messageType,
      body: params.body,
      template_name: useTemplate ? params.templateName ?? null : null,
      interactive_payload: useInteractive ? payload : null,
      within_24h_window: withinWindow,
      status: "simulated",
      error_message: null,
      related_entity_type: params.relatedEntityType ?? null,
      related_entity_id: params.relatedEntityId ?? null,
      ...resolveRelationIds(params),
      raw_payload: payload,
      created_at: nowIso,
    };

    await insertRow("whatsapp_messages", record);
    return record;
  }
}

export class MetaCloudWhatsAppAdapter implements WhatsAppChannelAdapter {
  readonly provider: WhatsAppProvider = "meta";

  async getStatus(): Promise<WhatsAppChannelStatus> {
    const cfg = getConfig();
    const configured = Boolean(cfg.whatsapp.accessToken && cfg.whatsapp.phoneNumberId);
    return {
      provider: "meta",
      connected: configured,
      status: configured ? "connected" : "disconnected",
    };
  }

  async sendMessage(params: SendWhatsAppParams): Promise<WhatsAppMessage> {
    await enforceOwnerApprovalBeforeOutbound(params);
    const cfg = getConfig();
    const { phone, withinWindow, useTemplate, useInteractive, messageType, payload } =
      buildMetaMessagePayload(params);

    let status: WhatsAppMessage["status"] = "failed";
    let waMessageId = `wamid.meta.${Date.now()}`;
    let errorMessage: string | null = null;

    if (!cfg.whatsapp.accessToken || !cfg.whatsapp.phoneNumberId) {
      errorMessage = "Meta Cloud API credentials are not configured.";
    } else {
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
        errorMessage = err instanceof Error ? err.message : "Network error sending Meta message";
      }
    }

    const nowIso = new Date().toISOString();
    const record: WhatsAppMessage = {
      id: newUuid(),
      business_id: params.businessId,
      provider: "meta",
      direction: "outbound",
      counterparty_phone: phone,
      counterparty_role: params.role,
      wa_message_id: waMessageId,
      message_id: waMessageId,
      chat_id: `${phone}@s.whatsapp.net`,
      message_timestamp: nowIso,
      message_type: messageType,
      body: params.body,
      template_name: useTemplate ? params.templateName ?? null : null,
      interactive_payload: useInteractive ? payload : null,
      within_24h_window: withinWindow,
      status,
      error_message: errorMessage,
      related_entity_type: params.relatedEntityType ?? null,
      related_entity_id: params.relatedEntityId ?? null,
      ...resolveRelationIds(params),
      raw_payload: payload,
      created_at: nowIso,
    };

    await insertRow("whatsapp_messages", record);
    return record;
  }
}
