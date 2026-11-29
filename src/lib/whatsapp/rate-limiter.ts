import { WhatsAppMessage } from "@/lib/types/domain";

export interface RateLimitCheckInput {
  recipientPhone: string;
  messages: WhatsAppMessage[];
  maxPerHour: number;
  maxPerRecipientPerDay: number;
  exemptPhones?: string[];
  nowMs?: number;
}

export interface RateLimitCheckResult {
  allowed: boolean;
  reason?: string;
  hourlyCount: number;
  recipientDailyCount: number;
}

/**
 * Evaluates Baileys outbound rate limits:
 * - Maximum outbound messages per hour across the Baileys channel (default 10)
 * - Maximum outbound messages per recipient per 24h day (default 3)
 * - Blocks group JIDs / broadcast JIDs to forbid bulk or group broadcasting
 */
export function evaluateBaileysRateLimit(input: RateLimitCheckInput): RateLimitCheckResult {
  const cleanRecipient = input.recipientPhone.trim();
  if (cleanRecipient.includes("@g.us") || cleanRecipient.includes("@broadcast")) {
    return {
      allowed: false,
      reason: "Group broadcasting and broadcast lists are strictly disabled in BaileysAdapter.",
      hourlyCount: 0,
      recipientDailyCount: 0,
    };
  }

  const normalizedPhone = cleanRecipient.replace(/[^\d]/g, "");
  const now = input.nowMs ?? Date.now();
  const oneHourAgo = now - 60 * 60 * 1000;
  const oneDayAgo = now - 24 * 60 * 60 * 1000;

  const baileysOutbound = input.messages.filter(
    (m) =>
      m.provider === "baileys" &&
      m.direction === "outbound" &&
      m.status !== "failed"
  );

  const hourlyCount = baileysOutbound.filter(
    (m) => new Date(m.message_timestamp ?? m.created_at).getTime() >= oneHourAgo
  ).length;

  if (hourlyCount >= input.maxPerHour) {
    return {
      allowed: false,
      reason: `Baileys hourly outbound limit reached (${hourlyCount}/${input.maxPerHour} messages/hour).`,
      hourlyCount,
      recipientDailyCount: 0,
    };
  }

  const exemptSet = new Set(
    (input.exemptPhones ?? []).map((p) => p.replace(/[^\d]/g, "")).filter(Boolean)
  );
  const isExemptFromDailyCap = exemptSet.has(normalizedPhone);

  const recipientDailyCount = baileysOutbound.filter(
    (m) =>
      m.counterparty_phone.replace(/[^\d]/g, "") === normalizedPhone &&
      new Date(m.message_timestamp ?? m.created_at).getTime() >= oneDayAgo
  ).length;

  if (!isExemptFromDailyCap && recipientDailyCount >= input.maxPerRecipientPerDay) {
    return {
      allowed: false,
      reason: `Baileys daily limit reached for +${normalizedPhone} (${recipientDailyCount}/${input.maxPerRecipientPerDay} messages/day).`,
      hourlyCount,
      recipientDailyCount,
    };
  }

  return {
    allowed: true,
    hourlyCount,
    recipientDailyCount,
  };
}
