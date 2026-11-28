import { NextRequest, NextResponse } from "next/server";
import { confirmOrderAndPlanJob } from "@/lib/agents/planning-inventory-agent";
import { getActiveBusinessId } from "@/lib/db/store";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const businessId = await getActiveBusinessId();
    const result = await confirmOrderAndPlanJob({
      businessId,
      enquiryId: id,
    });
    return NextResponse.json({ ok: true, result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to confirm order" },
      { status: 400 }
    );
  }
}
