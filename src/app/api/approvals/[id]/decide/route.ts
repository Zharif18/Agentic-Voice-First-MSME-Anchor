import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { processApprovalDecision } from "@/lib/agents/approval-agent";

const DecisionSchema = z.object({
  decision: z.enum(["approve", "revise", "reject"]),
  notes: z.string().optional(),
  channel: z.enum(["dashboard", "whatsapp"]).default("dashboard"),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const json = await req.json();
    const parsed = DecisionSchema.parse(json);
    const result = await processApprovalDecision({
      approvalId: id,
      decision: parsed.decision,
      channel: parsed.channel,
      notes: parsed.notes,
    });
    return NextResponse.json({ ok: true, result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to process approval" },
      { status: 400 }
    );
  }
}
