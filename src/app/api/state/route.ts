import { NextResponse } from "next/server";
import { getConfig } from "@/lib/config";
import { getState } from "@/lib/db/store";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const cfg = getConfig();
    const state = await getState();
    return NextResponse.json({
      state,
      meta: {
        demoMode: cfg.demoMode,
        hasValidSupabase: cfg.hasValidSupabase,
        whatsappSimulationMode: cfg.whatsapp.simulationMode,
        llmProvider: cfg.llm.provider,
        llmModel: cfg.llm.model,
        appUrl: cfg.appUrl,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load state" },
      { status: 500 }
    );
  }
}
