import { NextRequest, NextResponse } from "next/server";
import { sendOwnerBriefingSummary } from "@/lib/agents/procurement-agent";
import { getActiveBusinessId } from "@/lib/db/store";

export async function POST(req: NextRequest) {
  try {
    let rfqId: string | undefined;
    try {
      const body = (await req.json()) as { rfqId?: string };
      rfqId = body.rfqId;
    } catch {
      rfqId = undefined;
    }
    const businessId = await getActiveBusinessId();
    const result = await sendOwnerBriefingSummary({ businessId, rfqId });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to send owner briefing" },
      { status: 400 }
    );
  }
}
