import { NextRequest, NextResponse } from "next/server";
import { executeCloseSaleChain } from "@/lib/agents/close-sale";
import { getActiveBusinessId } from "@/lib/db/store";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const businessId = await getActiveBusinessId();
    const result = await executeCloseSaleChain({
      businessId,
      enquiryId: id,
      channel: "dashboard",
    });
    return NextResponse.json({ ok: true, result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to confirm order" },
      { status: 400 }
    );
  }
}
