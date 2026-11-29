import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { triggerStorefrontSalesAgent } from "@/lib/agents/sales-agent";
import { getActiveBusinessId } from "@/lib/db/store";

const StorefrontEnquirySchema = z.object({
  name: z.string().trim().min(2, "Name is required"),
  whatsappPhone: z
    .string()
    .trim()
    .regex(/^\+?[1-9]\d{7,14}$/, "Enter a valid E.164 WhatsApp number (e.g. +919876543210)"),
  productId: z.string().min(1),
  quantity: z.coerce.number().int().positive("Quantity must be at least 1"),
  note: z.string().max(500).optional(),
  consent: z.literal(true, {
    errorMap: () => ({ message: "WhatsApp contact consent checkbox is required." }),
  }),
});

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const parsed = StorefrontEnquirySchema.parse(json);
    const businessId = await getActiveBusinessId();

    const result = await triggerStorefrontSalesAgent({
      businessId,
      name: parsed.name,
      whatsappPhone: parsed.whatsappPhone,
      productId: parsed.productId,
      quantity: parsed.quantity,
      note: parsed.note,
      consentGiven: parsed.consent,
    });

    return NextResponse.json({
      ok: true,
      enquiry: result.enquiry,
      customer: result.customer,
      outboundMessage: result.outboundMessage,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid storefront submission" },
      { status: 400 }
    );
  }
}
