import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { runSalesAgent } from "@/lib/agents/sales-agent";
import { getActiveBusinessId } from "@/lib/db/store";

const BodySchema = z.object({
  fromPhone: z.string().min(8).default("919811223344"),
  senderName: z.string().optional(),
  body: z.string().min(1),
});

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const parsed = BodySchema.parse(json);
    const businessId = await getActiveBusinessId();
    const result = await runSalesAgent({
      businessId,
      fromPhone: parsed.fromPhone,
      senderName: parsed.senderName ?? "Rohan Mehta",
      body: parsed.body,
    });
    return NextResponse.json({ ok: true, result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to process message" },
      { status: 400 }
    );
  }
}
