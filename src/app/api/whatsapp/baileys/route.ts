import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getConfig } from "@/lib/config";
import { getActiveBusinessId, getState } from "@/lib/db/store";
import {
  BAILEYS_UNOFFICIAL_WARNING,
  BaileysAdapter,
  getBaileysSessionManager,
} from "@/lib/whatsapp/baileys-adapter";
import { evaluateBaileysRateLimit } from "@/lib/whatsapp/rate-limiter";

export const dynamic = "force-dynamic";

const ActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("connect"),
    mode: z.enum(["qr", "pairing"]).default("qr"),
    pairingPhone: z.string().optional(),
  }),
  z.object({ action: z.literal("reconnect") }),
  z.object({ action: z.literal("logout") }),
  z.object({ action: z.literal("invalidate") }),
  z.object({
    action: z.literal("test_send"),
    to: z.string().min(8),
    body: z.string().min(1),
    attachmentUrl: z.string().optional(),
    attachmentKind: z.enum(["image", "document"]).optional(),
  }),
]);

export async function GET() {
  const cfg = getConfig();
  const manager = getBaileysSessionManager();
  await manager.ensureConnectedFromPersistedSession();
  const runtime = await manager.getRuntimeStatus();
  const state = await getState();
  const rate = evaluateBaileysRateLimit({
    recipientPhone: cfg.whatsapp.baileys.ownerNumber || "0",
    messages: state.whatsapp_messages,
    maxPerHour: cfg.whatsapp.baileys.maxOutboundPerHour,
    maxPerRecipientPerDay: cfg.whatsapp.baileys.maxOutboundPerRecipientPerDay,
  });

  return NextResponse.json({
    provider: cfg.whatsapp.provider,
    enabled: cfg.whatsapp.baileys.enabled,
    warning: BAILEYS_UNOFFICIAL_WARNING,
    limits: {
      maxPerHour: cfg.whatsapp.baileys.maxOutboundPerHour,
      maxPerRecipientPerDay: cfg.whatsapp.baileys.maxOutboundPerRecipientPerDay,
      hourlyUsed: rate.hourlyCount,
    },
    runtime,
  });
}

export async function POST(req: NextRequest) {
  try {
    const parsed = ActionSchema.parse(await req.json());
    const manager = getBaileysSessionManager();

    switch (parsed.action) {
      case "connect": {
        const runtime = await manager.connect({
          mode: parsed.mode,
          pairingPhone: parsed.pairingPhone,
        });
        return NextResponse.json({ ok: true, runtime });
      }
      case "reconnect": {
        const runtime = await manager.reconnect();
        return NextResponse.json({ ok: true, runtime });
      }
      case "logout": {
        const runtime = await manager.logout();
        return NextResponse.json({ ok: true, runtime });
      }
      case "invalidate": {
        const runtime = await manager.invalidateSession();
        return NextResponse.json({ ok: true, runtime });
      }
      case "test_send": {
        const businessId = await getActiveBusinessId();
        const adapter = new BaileysAdapter();
        const msg = await adapter.sendMessage({
          businessId,
          to: parsed.to,
          role: "customer",
          body: parsed.body,
          attachment: parsed.attachmentUrl
            ? {
                kind: parsed.attachmentKind ?? "document",
                url: parsed.attachmentUrl,
                mimeType:
                  parsed.attachmentKind === "image" ? "image/jpeg" : "application/pdf",
                filename: parsed.attachmentKind === "image" ? "sample.jpg" : "quote.pdf",
              }
            : undefined,
        });
        return NextResponse.json({ ok: true, message: msg });
      }
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Baileys operation failed" },
      { status: 400 }
    );
  }
}
