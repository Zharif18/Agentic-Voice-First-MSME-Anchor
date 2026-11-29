import { NextRequest, NextResponse } from "next/server";
import { attachAppSessionCookie, getAppSession } from "@/lib/auth/session";
import { getConfig } from "@/lib/config";
import { getActiveBusinessId, getState } from "@/lib/db/store";
import { BAILEYS_UNOFFICIAL_WARNING } from "@/lib/whatsapp/baileys-adapter";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const cfg = getConfig();
    const state = await getState();
    const res = NextResponse.json({
      state,
      meta: {
        demoMode: cfg.demoMode,
        hasValidSupabase: cfg.hasValidSupabase,
        whatsappProvider: cfg.whatsapp.provider,
        whatsappSimulationMode: cfg.whatsapp.simulationMode,
        baileysEnabled: cfg.whatsapp.baileys.enabled,
        baileysWarning: BAILEYS_UNOFFICIAL_WARNING,
        llmProvider: cfg.llm.provider,
        llmModel: cfg.llm.model,
        voiceEngine: cfg.voice.engine,
        appUrl: cfg.appUrl,
      },
    });

    // Establish an HTTP-only owner dashboard session cookie when browsing owner pages
    const referer = req.headers.get("referer") ?? "";
    const isPublicPortal = referer.includes("/shop") || referer.includes("/quote/");
    if (!isPublicPortal) {
      const existing = await getAppSession(req);
      if (!existing) {
        const businessId = state.businesses[0]?.id ?? (await getActiveBusinessId());
        const ownerUserId = state.users[0]?.id ?? "owner-session";
        attachAppSessionCookie(res, {
          userId: ownerUserId,
          businessId,
          role: "owner",
        });
      }
    }

    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load state" },
      { status: 500 }
    );
  }
}
