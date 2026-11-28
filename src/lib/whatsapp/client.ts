import crypto from "node:crypto";
import { getConfig } from "@/lib/config";
import { WhatsAppMessage } from "@/lib/types/domain";
import {
  MetaCloudWhatsAppAdapter,
  normalizePhone,
  SendWhatsAppParams,
  SimulationWhatsAppAdapter,
  WhatsAppChannelAdapter,
} from "@/lib/whatsapp/adapter";
import { BaileysAdapter } from "@/lib/whatsapp/baileys-adapter";

export type { InteractiveButton, SendWhatsAppParams, WhatsAppChannelAdapter } from "@/lib/whatsapp/adapter";
export { isWithin24HourWindow, normalizePhone } from "@/lib/whatsapp/adapter";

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

/**
 * Resolves the active WhatsAppChannelAdapter without leaking provider details
 * into agents or database workflows.
 * Defaults to SimulationWhatsAppAdapter for hackathon safety.
 * Enforces BAILEYS_ENABLED=true kill switch before activating BaileysAdapter.
 */
export function getWhatsAppAdapter(): WhatsAppChannelAdapter {
  const cfg = getConfig();
  if (cfg.whatsapp.provider === "baileys") {
    if (!cfg.whatsapp.baileys.enabled) {
      throw new Error(
        "WHATSAPP_PROVIDER=baileys is blocked while BAILEYS_ENABLED=false. Switch to simulation or enable BAILEYS_ENABLED=true."
      );
    }
    return new BaileysAdapter();
  }
  if (cfg.whatsapp.provider === "meta" && !cfg.whatsapp.simulationMode) {
    return new MetaCloudWhatsAppAdapter();
  }
  return new SimulationWhatsAppAdapter();
}

export async function sendWhatsAppMessage(params: SendWhatsAppParams): Promise<WhatsAppMessage> {
  const adapter = getWhatsAppAdapter();
  return adapter.sendMessage({
    ...params,
    to: normalizePhone(params.to),
  });
}
