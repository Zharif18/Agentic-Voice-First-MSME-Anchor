import { beforeEach, describe, expect, it } from "vitest";
import { DEMO_IDS } from "@/lib/db/seed-data";
import { getState, resetDemoState } from "@/lib/db/store";
import { WhatsAppMessage } from "@/lib/types/domain";
import { enforceOwnerApprovalBeforeOutbound } from "@/lib/whatsapp/adapter";
import {
  BaileysAdapter,
  extractBaileysInboundContent,
  getBaileysSessionManager,
} from "@/lib/whatsapp/baileys-adapter";
import {
  decryptSessionPayload,
  encryptSessionPayload,
} from "@/lib/whatsapp/baileys-session-store";
import { getWhatsAppAdapter } from "@/lib/whatsapp/client";
import { handleInboundWhatsAppMessage } from "@/lib/whatsapp/inbound-handler";
import { evaluateBaileysRateLimit } from "@/lib/whatsapp/rate-limiter";

beforeEach(() => {
  process.env.DEMO_MODE = "true";
  process.env.WHATSAPP_PROVIDER = "simulation";
  process.env.WHATSAPP_SIMULATION_MODE = "true";
  process.env.BAILEYS_ENABLED = "false";
  process.env.BAILEYS_MAX_OUTBOUND_PER_HOUR = "10";
  process.env.BAILEYS_MAX_OUTBOUND_PER_RECIPIENT_PER_DAY = "3";
  resetDemoState();
});

describe("BaileysAdapter Safety, Kill Switch & Channel Isolation", () => {
  it("defaults to SimulationWhatsAppAdapter for hackathon safety", () => {
    const adapter = getWhatsAppAdapter();
    expect(adapter.provider).toBe("simulation");
  });

  it("enforces hard kill switch BAILEYS_ENABLED=false", async () => {
    process.env.WHATSAPP_PROVIDER = "baileys";
    process.env.BAILEYS_ENABLED = "false";

    expect(() => getWhatsAppAdapter()).toThrow(/BAILEYS_ENABLED=false/);

    const adapter = new BaileysAdapter();
    await expect(
      adapter.sendMessage({
        businessId: DEMO_IDS.BUSINESS,
        to: "919811223344",
        role: "customer",
        body: "Hello",
      })
    ).rejects.toThrow(/BAILEYS_ENABLED=false/);

    await expect(getBaileysSessionManager().connect({ mode: "qr" })).rejects.toThrow(
      /BAILEYS_ENABLED=false/
    );
  });

  it("blocks connecting the owner's primary business number", async () => {
    process.env.BAILEYS_ENABLED = "true";
    await expect(
      getBaileysSessionManager().assertNotPrimaryBusinessNumber("919876543210")
    ).rejects.toThrow(/primary business WhatsApp number/);

    await expect(
      getBaileysSessionManager().assertNotPrimaryBusinessNumber("919900001111")
    ).resolves.toBeUndefined();
  });

  it("encrypts and decrypts Baileys session state with AES-256-GCM", () => {
    const secret = "test-session-secret-32-chars-ok!";
    const raw = JSON.stringify({ creds: { registered: true }, keys: { preKey: 1 } });
    const encrypted = encryptSessionPayload(raw, secret);
    expect(encrypted).not.toContain("registered");
    const decrypted = decryptSessionPayload(encrypted, secret);
    expect(decrypted).toBe(raw);
    expect(() => decryptSessionPayload(encrypted, "wrong-secret")).toThrow();
  });
});

describe("BaileysAdapter Rate Limits & Owner Approval Gate", () => {
  function makeBaileysMsg(phone: string, minutesAgo: number): WhatsAppMessage {
    const ts = new Date(Date.now() - minutesAgo * 60_000).toISOString();
    return {
      id: `m-${Math.random()}`,
      business_id: DEMO_IDS.BUSINESS,
      provider: "baileys",
      direction: "outbound",
      counterparty_phone: phone,
      counterparty_role: "customer",
      message_id: `b-${Math.random()}`,
      chat_id: `${phone}@s.whatsapp.net`,
      message_timestamp: ts,
      message_type: "text",
      body: "Test",
      within_24h_window: true,
      status: "sent",
      created_at: ts,
    };
  }

  it("blocks group and broadcast JIDs", () => {
    const res = evaluateBaileysRateLimit({
      recipientPhone: "120363000111@g.us",
      messages: [],
      maxPerHour: 10,
      maxPerRecipientPerDay: 3,
    });
    expect(res.allowed).toBe(false);
    expect(res.reason).toMatch(/Group broadcasting/);
  });

  it("enforces max 3 messages per recipient per day and max 10 messages per hour", () => {
    const perRecipientMsgs = [
      makeBaileysMsg("919811223344", 180),
      makeBaileysMsg("919811223344", 120),
      makeBaileysMsg("919811223344", 30),
    ];
    const dailyBlocked = evaluateBaileysRateLimit({
      recipientPhone: "919811223344",
      messages: perRecipientMsgs,
      maxPerHour: 10,
      maxPerRecipientPerDay: 3,
    });
    expect(dailyBlocked.allowed).toBe(false);
    expect(dailyBlocked.reason).toMatch(/daily limit/);

    const tenHourlyMsgs = Array.from({ length: 10 }, (_, i) =>
      makeBaileysMsg(`91980000000${i}`, 10)
    );
    const hourlyBlocked = evaluateBaileysRateLimit({
      recipientPhone: "919988776655",
      messages: tenHourlyMsgs,
      maxPerHour: 10,
      maxPerRecipientPerDay: 3,
    });
    expect(hourlyBlocked.allowed).toBe(false);
    expect(hourlyBlocked.reason).toMatch(/hourly outbound limit/);
  });

  it("enforces owner approval before sending RFQs, POs, negotiations, or customer commitments", async () => {
    await expect(
      enforceOwnerApprovalBeforeOutbound({
        businessId: DEMO_IDS.BUSINESS,
        to: "919765432101",
        role: "supplier",
        body: "RFQ payload",
        relatedEntityType: "rfqs",
        relatedEntityId: DEMO_IDS.RFQ,
      })
    ).rejects.toThrow(/Owner approval required/);

    await expect(
      enforceOwnerApprovalBeforeOutbound({
        businessId: DEMO_IDS.BUSINESS,
        to: "919811223344",
        role: "customer",
        body: "Final commitment",
        relatedEntityType: "customer_commitment",
        requiresOwnerApproval: true,
      })
    ).rejects.toThrow(/Owner approval required/);
  });
});

describe("BaileysAdapter Inbound Mapping to Domain Events", () => {
  it("extracts text, media captions, and interactive button replies", () => {
    expect(
      extractBaileysInboundContent({
        key: { remoteJid: "919811223344@s.whatsapp.net", id: "1" },
        message: {
          buttonsResponseMessage: {
            selectedButtonId: `APPROVE:${DEMO_IDS.APPR_PO}`,
            selectedDisplayText: "Approve",
          },
        },
      })
    ).toEqual({
      messageType: "interactive",
      buttonReplyId: `APPROVE:${DEMO_IDS.APPR_PO}`,
      buttonReplyTitle: "Approve",
      textBody: "Approve",
    });

    expect(
      extractBaileysInboundContent({
        key: { remoteJid: "919811223344@s.whatsapp.net", id: "2" },
        message: {
          documentMessage: { fileName: "specs.pdf", caption: "Need 25 desks" },
        },
      })
    ).toEqual({
      messageType: "document",
      textBody: "Need 25 desks",
    });
  });

  it("maps Baileys inbound text and approval button events into the shared domain pipeline", async () => {
    const salesRes = await handleInboundWhatsAppMessage({
      provider: "baileys",
      messageId: "baileys.in.test.1",
      chatId: "919855443322@s.whatsapp.net",
      fromPhone: "919855443322",
      senderName: "Meera Nair",
      timestampIso: new Date().toISOString(),
      messageType: "text",
      textBody: "Hi, need 25 Modular Teak Executive Workstations delivered to Pune in 14 days.",
    });
    expect(salesRes.handledAs).toBe("sales_enquiry");

    const apprRes = await handleInboundWhatsAppMessage({
      provider: "baileys",
      messageId: "baileys.in.test.2",
      chatId: "919876543210@s.whatsapp.net",
      fromPhone: "919876543210",
      timestampIso: new Date().toISOString(),
      messageType: "interactive",
      buttonReplyId: `APPROVE:${DEMO_IDS.APPR_PO}`,
      buttonReplyTitle: "Approve",
    });
    expect(apprRes.handledAs).toBe("approval");

    const state = await getState();
    const inboundStored = state.whatsapp_messages.find(
      (m) => m.message_id === "baileys.in.test.1"
    );
    expect(inboundStored?.provider).toBe("baileys");
    expect(inboundStored?.chat_id).toBe("919855443322@s.whatsapp.net");
    expect(inboundStored?.status).toBe("received");

    const po = state.purchase_orders.find((p) => p.id === DEMO_IDS.PO);
    expect(po?.status).toBe("sent");
  });

  it("maps WhatsApp LID JIDs to normalized test phone numbers", async () => {
    const res = await handleInboundWhatsAppMessage({
      provider: "baileys",
      messageId: "baileys.lid.test.1",
      chatId: "2379287705986727@lid",
      fromPhone: "919025013913",
      senderName: "Shyamalan T",
      timestampIso: new Date().toISOString(),
      messageType: "text",
      textBody: "Need 15 Modular Conference Credenzas in Pune in 12 days.",
    });
    expect(res.handledAs).toBe("sales_enquiry");

    const state = await getState();
    const stored = state.whatsapp_messages.find((m) => m.message_id === "baileys.lid.test.1");
    expect(stored?.chat_id).toBe("2379287705986727@lid");
    expect(stored?.counterparty_phone).toBe("919025013913");
  });
});
