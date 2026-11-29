import { NextRequest, NextResponse } from "next/server";
import { dispatchApprovedRfq } from "@/lib/agents/procurement-agent";
import { getActiveBusinessId } from "@/lib/db/store";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const businessId = await getActiveBusinessId();

    const result = await dispatchApprovedRfq({
      businessId,
      rfqId: id,
      forceDispatchAll: true,
    });

    return NextResponse.json({
      ok: true,
      dispatchedCount: result.dispatchedCount,
      message: `RFQ successfully broadcasted to ${result.dispatchedCount} supplier(s) via WhatsApp!`,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to broadcast RFQ" },
      { status: 400 }
    );
  }
}
