import { NextRequest, NextResponse } from "next/server";
import { getAppSession } from "@/lib/auth/session";
import { executeLiveVoiceTool, VoiceToolCallSchema } from "@/lib/voice/live-tools";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    // 1. Check app session
    const session = await getAppSession(req);
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized: valid app session required" },
        { status: 401 }
      );
    }

    // 2. Validate payload with Zod
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = VoiceToolCallSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid tool call request",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    // 3. Execute tool server-side
    const output = await executeLiveVoiceTool({
      name: parsed.data.name,
      args: parsed.data.args,
      sessionKey: session.userId,
      businessId: session.businessId,
    });

    return NextResponse.json(output);
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Voice tool execution failed",
      },
      { status: 400 }
    );
  }
}
