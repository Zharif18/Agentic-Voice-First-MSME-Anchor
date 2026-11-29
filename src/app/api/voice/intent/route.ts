import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { routeVoiceIntent, VOICE_ACTIONS } from "@/lib/voice/intent-router";

const IntentRequestSchema = z.object({
  transcript: z.string().trim().min(1, "Transcript is required"),
  context: z
    .object({
      pendingAction: z
        .object({
          action: z.enum(VOICE_ACTIONS),
          arguments: z.record(z.unknown()).optional(),
          resolved_entity: z.unknown().optional(),
        })
        .nullable()
        .optional(),
    })
    .optional(),
});

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = IntentRequestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid intent request", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const result = await routeVoiceIntent(parsed.data.transcript, parsed.data.context);
    return NextResponse.json({ ok: true, intent: result });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Failed to parse voice intent",
        intent: {
          action: "unknown",
          arguments: {},
          confidence: 0,
          reply: "An error occurred while processing command. Please try typing.",
          language: "en",
          is_write_action: false,
          requires_confirmation: false,
        },
      },
      { status: 500 }
    );
  }
}
