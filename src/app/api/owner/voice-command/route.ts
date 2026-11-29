import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getState } from "@/lib/db/store";
import {
  classifyOwnerVoiceCommand,
  VoiceCommandTargetEnquiry,
} from "@/lib/llm/provider";

const BodySchema = z.object({
  transcript: z.string().trim().min(1, "Voice transcript is required"),
});

export async function POST(req: NextRequest) {
  try {
    const { transcript } = BodySchema.parse(await req.json());
    const state = await getState();
    const candidates: VoiceCommandTargetEnquiry[] = state.enquiries
      .filter((e) => e.status !== "order_confirmed" && e.status !== "cancelled")
      .slice()
      .reverse()
      .map((e) => {
        const cust = state.customers.find((c) => c.id === e.customer_id);
        return {
          id: e.id,
          enquiry_code: e.enquiry_code,
          customer_name: cust?.name ?? "Customer",
          product_name: e.product_name ?? "Custom Furniture",
          quantity: e.quantity ?? 1,
          estimated_quote_inr: e.estimated_quote_inr ?? (e.quantity ?? 1) * 14500,
          status: e.status,
        };
      });

    const classification = await classifyOwnerVoiceCommand(transcript, candidates);
    return NextResponse.json({ ok: true, classification });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to classify voice command" },
      { status: 400 }
    );
  }
}
