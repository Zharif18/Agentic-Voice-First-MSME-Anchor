import makeWASocket, {
  AnyMessageContent,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  proto,
  WASocket,
} from "@whiskeysockets/baileys";
import QRCode from "qrcode";
import { getConfig } from "@/lib/config";
import { getState, insertRow, newUuid } from "@/lib/db/store";
import { WhatsAppMessage, WhatsAppProvider } from "@/lib/types/domain";
import {
  enforceOwnerApprovalBeforeOutbound,
  normalizePhone,
  resolveRelationIds,
  SendWhatsAppParams,
  WhatsAppChannelAdapter,
  WhatsAppChannelStatus,
} from "@/lib/whatsapp/adapter";
import {
  clearPersistedBaileysSession,
  hasPersistedBaileysSession,
  useEncryptedBaileysAuthState,
} from "@/lib/whatsapp/baileys-session-store";
import {
  handleInboundWhatsAppMessage,
  handleWhatsAppStatusUpdate,
} from "@/lib/whatsapp/inbound-handler";
import { evaluateBaileysRateLimit } from "@/lib/whatsapp/rate-limiter";

export const BAILEYS_UNOFFICIAL_WARNING =
  "Baileys is an unofficial WhatsApp Web integration intended only for local testing. Do not use your primary business WhatsApp number.";

export type BaileysAuthMode = "qr" | "pairing";

export interface BaileysRuntimeState {
  connectionState: "disabled" | "disconnected" | "connecting" | "qr_ready" | "pairing_code_ready" | "connected" | "logged_out" | "error";
  qrCodeDataUrl: string | null;
  pairingCode: string | null;
  connectedPhone: string | null;
  connectedJid: string | null;
  sessionName: string;
  storageBackend: "supabase_storage" | "local_encrypted" | "none";
  lastError: string | null;
  lastUpdatedAt: string;
}

const silentLogger = {
  level: "silent",
  fatal: () => {},
  error: () => {},
  warn: () => {},
  info: () => {},
  debug: () => {},
  trace: () => {},
  child: () => silentLogger,
};

function toIndividualJid(phoneOrJid: string): string {
  if (phoneOrJid.includes("@")) return phoneOrJid;
  return `${normalizePhone(phoneOrJid)}@s.whatsapp.net`;
}

const KNOWN_TEST_LID_TO_PHONE: Record<string, string> = {
  "218356758147227": "918148212664",
  "145277637914842": "919361779326",
  "2025169935528474": "919150272141",
  "2379287705986727": "919025013913",
  "216810737664034": "918608120262",
};

function jidToPhone(jid: string | null | undefined, altJid?: string | null): string {
  if (altJid && altJid.includes("@s.whatsapp.net")) {
    return normalizePhone(altJid.split("@")[0].split(":")[0]);
  }
  if (!jid) return "";
  const rawUser = jid.split("@")[0].split(":")[0];
  if (jid.endsWith("@lid") && KNOWN_TEST_LID_TO_PHONE[rawUser]) {
    return KNOWN_TEST_LID_TO_PHONE[rawUser];
  }
  return normalizePhone(rawUser);
}

function mapBaileysReceiptStatus(
  statusNum: number | null | undefined
): "sent" | "delivered" | "read" | "failed" | null {
  switch (statusNum) {
    case proto.WebMessageInfo.Status.ERROR:
      return "failed";
    case proto.WebMessageInfo.Status.SERVER_ACK:
      return "sent";
    case proto.WebMessageInfo.Status.DELIVERY_ACK:
      return "delivered";
    case proto.WebMessageInfo.Status.READ:
    case proto.WebMessageInfo.Status.PLAYED:
      return "read";
    default:
      return null;
  }
}

export function extractBaileysInboundContent(msg: proto.IWebMessageInfo): {
  messageType: "text" | "interactive" | "image" | "document";
  textBody?: string;
  buttonReplyId?: string;
  buttonReplyTitle?: string;
} {
  const m = msg.message;
  if (!m) return { messageType: "text" };

  if (m.buttonsResponseMessage) {
    return {
      messageType: "interactive",
      buttonReplyId: m.buttonsResponseMessage.selectedButtonId ?? undefined,
      buttonReplyTitle: m.buttonsResponseMessage.selectedDisplayText ?? undefined,
      textBody: m.buttonsResponseMessage.selectedDisplayText ?? undefined,
    };
  }
  if (m.templateButtonReplyMessage) {
    return {
      messageType: "interactive",
      buttonReplyId: m.templateButtonReplyMessage.selectedId ?? undefined,
      buttonReplyTitle: m.templateButtonReplyMessage.selectedDisplayText ?? undefined,
      textBody: m.templateButtonReplyMessage.selectedDisplayText ?? undefined,
    };
  }
  if (m.listResponseMessage) {
    return {
      messageType: "interactive",
      buttonReplyId: m.listResponseMessage.singleSelectReply?.selectedRowId ?? undefined,
      buttonReplyTitle: m.listResponseMessage.title ?? undefined,
      textBody: m.listResponseMessage.title ?? undefined,
    };
  }
  if (m.imageMessage) {
    return {
      messageType: "image",
      textBody: m.imageMessage.caption || "[Customer sent an image]",
    };
  }
  if (m.documentMessage) {
    const fileLabel = m.documentMessage.fileName || "document";
    return {
      messageType: "document",
      textBody: m.documentMessage.caption || `[Customer sent document: ${fileLabel}]`,
    };
  }
  const text = m.conversation || m.extendedTextMessage?.text || "";
  return {
    messageType: "text",
    textBody: text,
  };
}

class BaileysSessionManager {
  private socket: WASocket | null = null;
  private clearAuthFn: (() => Promise<void>) | null = null;
  private state: BaileysRuntimeState = {
    connectionState: "disabled",
    qrCodeDataUrl: null,
    pairingCode: null,
    connectedPhone: null,
    connectedJid: null,
    sessionName: getConfig().whatsapp.baileys.sessionName,
    storageBackend: "none",
    lastError: null,
    lastUpdatedAt: new Date().toISOString(),
  };

  assertEnabled(): void {
    const cfg = getConfig();
    if (!cfg.whatsapp.baileys.enabled) {
      throw new Error(
        "BaileysAdapter is disabled by hard kill switch (BAILEYS_ENABLED=false). Set BAILEYS_ENABLED=true only for local consent-based testing."
      );
    }
  }

  async assertNotPrimaryBusinessNumber(candidatePhone: string): Promise<void> {
    const clean = normalizePhone(candidatePhone);
    if (!clean) return;
    const cfg = getConfig();
    const db = await getState();
    const primaryOwner = normalizePhone(db.businesses[0]?.owner_phone ?? cfg.whatsapp.ownerPhone);
    if (primaryOwner && clean === primaryOwner) {
      throw new Error(
        "Refusing to connect the owner's primary business WhatsApp number to Baileys. Use a separate dedicated test number."
      );
    }
  }

  async getRuntimeStatus(): Promise<BaileysRuntimeState & { enabled: boolean; hasPersistedSession: boolean }> {
    const cfg = getConfig();
    const persisted = await hasPersistedBaileysSession(cfg.whatsapp.baileys.sessionName);
    if (!cfg.whatsapp.baileys.enabled) {
      return {
        ...this.state,
        connectionState: "disabled",
        sessionName: cfg.whatsapp.baileys.sessionName,
        enabled: false,
        hasPersistedSession: persisted,
      };
    }
    return {
      ...this.state,
      sessionName: cfg.whatsapp.baileys.sessionName,
      enabled: true,
      hasPersistedSession: persisted,
    };
  }

  async ensureConnectedFromPersistedSession(): Promise<void> {
    const cfg = getConfig();
    if (!cfg.whatsapp.baileys.enabled) return;
    if (this.socket || this.state.connectionState === "connecting" || this.state.connectionState === "connected") {
      return;
    }
    const persisted = await hasPersistedBaileysSession(cfg.whatsapp.baileys.sessionName);
    if (persisted) {
      await this.connect({ mode: "qr" }).catch(() => {});
    }
  }

  async connect(options?: {
    mode?: BaileysAuthMode;
    pairingPhone?: string;
  }): Promise<BaileysRuntimeState> {
    this.assertEnabled();
    const cfg = getConfig();
    const mode = options?.mode ?? "qr";
    const sessionName = cfg.whatsapp.baileys.sessionName;
    const targetPairingPhone = normalizePhone(
      options?.pairingPhone || cfg.whatsapp.baileys.ownerNumber
    );

    if (mode === "pairing") {
      if (!targetPairingPhone || targetPairingPhone.includes("X")) {
        throw new Error(
          "Provide a valid separate test WhatsApp phone number (e.g. 9198XXXXXXXX) for pairing-code auth."
        );
      }
      await this.assertNotPrimaryBusinessNumber(targetPairingPhone);
    }

    if (this.socket && this.state.connectionState === "connected") {
      return this.state;
    }

    if (this.socket) {
      try {
        this.socket.end(undefined);
      } catch {
        // Ignore cleanup errors
      }
      this.socket = null;
    }

    const { state: authState, storageBackend, saveCreds, clearSession } =
      await useEncryptedBaileysAuthState(sessionName);
    this.clearAuthFn = clearSession;

    this.state = {
      ...this.state,
      connectionState: "connecting",
      qrCodeDataUrl: null,
      pairingCode: null,
      sessionName,
      storageBackend,
      lastError: null,
      lastUpdatedAt: new Date().toISOString(),
    };

    const { version } = await fetchLatestBaileysVersion();
    const sock = makeWASocket({
      version,
      auth: {
        creds: authState.creds,
        keys: makeCacheableSignalKeyStore(authState.keys, silentLogger),
      },
      logger: silentLogger,
      printQRInTerminal: false,
      syncFullHistory: false,
      markOnlineOnConnect: false,
    });

    this.socket = sock;
    sock.ev.on("creds.update", saveCreds);

    sock.ev.on("connection.update", async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr && mode === "qr") {
        const qrDataUrl = await QRCode.toDataURL(qr, { width: 260, margin: 1 });
        this.state = {
          ...this.state,
          connectionState: "qr_ready",
          qrCodeDataUrl: qrDataUrl,
          lastUpdatedAt: new Date().toISOString(),
        };
      }

      if (connection === "open") {
        const connectedJid = sock.user?.id ?? null;
        const connectedPhone = jidToPhone(connectedJid);
        try {
          await this.assertNotPrimaryBusinessNumber(connectedPhone);
        } catch (err) {
          this.state = {
            ...this.state,
            connectionState: "error",
            lastError: err instanceof Error ? err.message : "Primary number blocked",
            lastUpdatedAt: new Date().toISOString(),
          };
          await this.logout();
          return;
        }

        this.state = {
          ...this.state,
          connectionState: "connected",
          qrCodeDataUrl: null,
          pairingCode: null,
          connectedJid,
          connectedPhone,
          lastError: null,
          lastUpdatedAt: new Date().toISOString(),
        };
      }

      if (connection === "close") {
        const statusCode = (lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)
          ?.output?.statusCode;
        const loggedOut = statusCode === DisconnectReason.loggedOut;

        if (loggedOut) {
          await clearSession();
          this.socket = null;
          this.state = {
            ...this.state,
            connectionState: "logged_out",
            qrCodeDataUrl: null,
            pairingCode: null,
            connectedJid: null,
            connectedPhone: null,
            lastError: "Session logged out or invalidated on WhatsApp Web.",
            lastUpdatedAt: new Date().toISOString(),
          };
        } else {
          this.state = {
            ...this.state,
            connectionState: "disconnected",
            lastError:
              (lastDisconnect?.error as Error | undefined)?.message ?? "Connection closed",
            lastUpdatedAt: new Date().toISOString(),
          };
          // Auto-reconnect only if Baileys kill switch is still enabled
          if (getConfig().whatsapp.baileys.enabled) {
            setTimeout(() => {
              this.connect({ mode: "qr" }).catch(() => {});
            }, 2500);
          }
        }
      }
    });

    // Request pairing code if requested and not yet registered
    if (mode === "pairing" && !authState.creds.registered && targetPairingPhone) {
      setTimeout(async () => {
        try {
          if (this.socket === sock && !authState.creds.registered) {
            const code = await sock.requestPairingCode(targetPairingPhone);
            this.state = {
              ...this.state,
              connectionState: "pairing_code_ready",
              pairingCode: code,
              lastUpdatedAt: new Date().toISOString(),
            };
          }
        } catch (err) {
          this.state = {
            ...this.state,
            connectionState: "error",
            lastError: err instanceof Error ? err.message : "Failed to request pairing code",
            lastUpdatedAt: new Date().toISOString(),
          };
        }
      }, 1500);
    }

    // Inbound & phone-originated messages (text, media, interactive button replies) — NO group chats, NO contact scraping
    sock.ev.on("messages.upsert", async ({ messages, type }) => {
      if (type !== "notify") return;
      for (const msg of messages) {
        if (!msg.key) continue;
        const chatId = msg.key.remoteJid ?? "";
        if (!chatId || chatId.endsWith("@g.us") || chatId === "status@broadcast") {
          continue;
        }

        let resolvedAltJid = msg.key.remoteJidAlt ?? null;
        if (!resolvedAltJid && chatId.endsWith("@lid")) {
          try {
            const pn = await sock.signalRepository?.lidMapping?.getPNForLID?.(chatId);
            if (pn) resolvedAltJid = pn;
          } catch {
            // Fall back to KNOWN_TEST_LID_TO_PHONE
          }
        }
        const fromPhone = jidToPhone(chatId, resolvedAltJid);
        const messageId = msg.key.id || `baileys.in.${Date.now()}`;
        const tsSeconds =
          typeof msg.messageTimestamp === "number"
            ? msg.messageTimestamp
            : Number(msg.messageTimestamp ?? 0);
        const timestampIso =
          tsSeconds > 0 ? new Date(tsSeconds * 1000).toISOString() : new Date().toISOString();

        const extracted = extractBaileysInboundContent(msg);

        // If sent directly from the connected WhatsApp phone itself, record outbound log without triggering SalesAgent
        if (msg.key.fromMe) {
          if (!extracted.textBody) continue;
          const dbState = await getState();
          const alreadyLogged = dbState.whatsapp_messages.some(
            (m) => m.message_id === messageId || m.wa_message_id === messageId
          );
          if (!alreadyLogged) {
            const businessId = dbState.businesses[0]?.id;
            if (businessId) {
              await insertRow("whatsapp_messages", {
                id: newUuid(),
                business_id: businessId,
                provider: "baileys",
                direction: "outbound",
                counterparty_phone: fromPhone,
                counterparty_role: "customer",
                wa_message_id: messageId,
                message_id: messageId,
                chat_id: chatId,
                message_timestamp: timestampIso,
                message_type: extracted.messageType,
                body: extracted.textBody,
                within_24h_window: true,
                status: "sent",
                raw_payload: { source: "connected_phone_fromMe", chatId, messageId },
                created_at: timestampIso,
              });
            }
          }
          continue;
        }

        await handleInboundWhatsAppMessage({
          provider: "baileys",
          messageId,
          chatId,
          fromPhone,
          senderName: msg.pushName ?? undefined,
          timestampIso,
          messageType: extracted.messageType,
          textBody: extracted.textBody,
          buttonReplyId: extracted.buttonReplyId,
          buttonReplyTitle: extracted.buttonReplyTitle,
          rawPayload: msg as unknown as Record<string, unknown>,
        });
      }
    });

    // Delivery / Read / Failed receipt updates
    sock.ev.on("messages.update", async (updates) => {
      for (const item of updates) {
        const messageId = item.key?.id;
        const mapped = mapBaileysReceiptStatus(item.update?.status);
        if (!messageId || !mapped) continue;
        await handleWhatsAppStatusUpdate({
          provider: "baileys",
          messageId,
          status: mapped,
        });
      }
    });

    // Wait briefly so initial QR / pairing code / open event is captured before returning HTTP response
    const deadline = Date.now() + 4000;
    while (Date.now() < deadline) {
      if (
        this.state.connectionState === "qr_ready" ||
        this.state.connectionState === "pairing_code_ready" ||
        this.state.connectionState === "connected" ||
        this.state.connectionState === "error"
      ) {
        break;
      }
      await new Promise((r) => setTimeout(r, 250));
    }

    return this.state;
  }

  async reconnect(): Promise<BaileysRuntimeState> {
    this.assertEnabled();
    if (this.socket) {
      try {
        this.socket.end(undefined);
      } catch {
        // ignore
      }
      this.socket = null;
    }
    return this.connect({ mode: "qr" });
  }

  async logout(): Promise<BaileysRuntimeState> {
    const cfg = getConfig();
    if (this.socket) {
      try {
        await this.socket.logout();
      } catch {
        try {
          this.socket.end(undefined);
        } catch {
          // ignore
        }
      }
      this.socket = null;
    }
    if (this.clearAuthFn) {
      await this.clearAuthFn();
    } else {
      await clearPersistedBaileysSession(cfg.whatsapp.baileys.sessionName);
    }
    this.state = {
      ...this.state,
      connectionState: "logged_out",
      qrCodeDataUrl: null,
      pairingCode: null,
      connectedJid: null,
      connectedPhone: null,
      lastError: null,
      lastUpdatedAt: new Date().toISOString(),
    };
    return this.state;
  }

  async invalidateSession(): Promise<BaileysRuntimeState> {
    const cfg = getConfig();
    if (this.socket) {
      try {
        this.socket.end(undefined);
      } catch {
        // ignore
      }
      this.socket = null;
    }
    await clearPersistedBaileysSession(cfg.whatsapp.baileys.sessionName);
    this.state = {
      ...this.state,
      connectionState: "disconnected",
      qrCodeDataUrl: null,
      pairingCode: null,
      connectedJid: null,
      connectedPhone: null,
      lastError: "Session invalidated locally and in storage.",
      lastUpdatedAt: new Date().toISOString(),
    };
    return this.state;
  }

  getActiveSocket(): WASocket | null {
    return this.socket;
  }
}

const globalForBaileys = globalThis as unknown as {
  __baileysSessionManager?: BaileysSessionManager;
};

export function getBaileysSessionManager(): BaileysSessionManager {
  if (!globalForBaileys.__baileysSessionManager) {
    globalForBaileys.__baileysSessionManager = new BaileysSessionManager();
  }
  return globalForBaileys.__baileysSessionManager;
}

export class BaileysAdapter implements WhatsAppChannelAdapter {
  readonly provider: WhatsAppProvider = "baileys";

  async getStatus(): Promise<WhatsAppChannelStatus> {
    const runtime = await getBaileysSessionManager().getRuntimeStatus();
    return {
      provider: "baileys",
      connected: runtime.connectionState === "connected",
      status: runtime.connectionState,
      warning: BAILEYS_UNOFFICIAL_WARNING,
      details: runtime as unknown as Record<string, unknown>,
    };
  }

  async sendMessage(params: SendWhatsAppParams): Promise<WhatsAppMessage> {
    const cfg = getConfig();
    const manager = getBaileysSessionManager();

    // 1. Hard kill switch
    manager.assertEnabled();

    // 2. Enforce owner approval before RFQs, negotiations, POs, or customer commitments
    await enforceOwnerApprovalBeforeOutbound(params);

    const phone = normalizePhone(params.to);
    const chatId = toIndividualJid(params.to);

    // 3. Enforce rate limits (max 10/hr & max 3/recipient/day) & block group broadcasts
    // Exempt OWNER_WHATSAPP_PHONE from per-recipient daily cap; keep caps for customers & suppliers
    const dbState = await getState();
    const rateCheck = evaluateBaileysRateLimit({
      recipientPhone: params.to,
      messages: dbState.whatsapp_messages,
      maxPerHour: cfg.whatsapp.baileys.maxOutboundPerHour,
      maxPerRecipientPerDay: cfg.whatsapp.baileys.maxOutboundPerRecipientPerDay,
      exemptPhones: [cfg.whatsapp.ownerPhone, dbState.businesses[0]?.owner_phone ?? ""],
    });
    if (!rateCheck.allowed) {
      throw new Error(rateCheck.reason || "Baileys rate limit exceeded.");
    }

    // 4. Format text (including interactive button fallback instructions if buttons present)
    let textBody = params.body;
    let messageType: WhatsAppMessage["message_type"] = "text";
    if (params.attachment) {
      messageType = params.attachment.kind;
    } else if (params.buttons && params.buttons.length > 0) {
      messageType = "interactive";
      const optionsText = params.buttons
        .map((b) => `• Reply "${b.id}" for ${b.title}`)
        .join("\n");
      textBody = `${params.body}\n\n${optionsText}`;
    }

    await manager.ensureConnectedFromPersistedSession();
    const sock = manager.getActiveSocket();
    const runtime = await manager.getRuntimeStatus();
    let status: WhatsAppMessage["status"] = "failed";
    let messageId = `baileys.out.${Date.now()}`;
    let errorMessage: string | null = null;

    if (!sock || runtime.connectionState !== "connected") {
      errorMessage = `Baileys session is not connected (current state: ${runtime.connectionState}). Connect via QR or pairing code first.`;
    } else {
      try {
        let content: AnyMessageContent;
        if (params.attachment?.kind === "image") {
          const media = params.attachment.buffer ?? { url: params.attachment.url ?? "" };
          content = { image: media, caption: textBody };
        } else if (params.attachment?.kind === "document") {
          const media = params.attachment.buffer ?? { url: params.attachment.url ?? "" };
          content = {
            document: media,
            mimetype: params.attachment.mimeType,
            fileName: params.attachment.filename ?? "attachment.pdf",
            caption: textBody,
          };
        } else {
          content = { text: textBody };
        }

        const sent = await sock.sendMessage(chatId, content);
        if (sent?.key?.id) {
          messageId = sent.key.id;
          status = "sent";
        } else {
          status = "sent";
        }
      } catch (err) {
        status = "failed";
        errorMessage = err instanceof Error ? err.message : "Baileys send failed";
      }
    }

    const nowIso = new Date().toISOString();
    const record: WhatsAppMessage = {
      id: newUuid(),
      business_id: params.businessId,
      provider: "baileys",
      direction: "outbound",
      counterparty_phone: phone,
      counterparty_role: params.role,
      wa_message_id: messageId,
      message_id: messageId,
      chat_id: chatId,
      message_timestamp: nowIso,
      message_type: messageType,
      body: textBody,
      template_name: null,
      interactive_payload: params.buttons ? { buttons: params.buttons } : null,
      within_24h_window: true,
      status,
      error_message: errorMessage,
      related_entity_type: params.relatedEntityType ?? null,
      related_entity_id: params.relatedEntityId ?? null,
      ...resolveRelationIds(params),
      raw_payload: { provider: "baileys", chatId, messageId },
      created_at: nowIso,
    };

    await insertRow("whatsapp_messages", record);
    return record;
  }
}
