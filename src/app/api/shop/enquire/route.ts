import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { triggerStorefrontSalesAgent } from "@/lib/agents/sales-agent";
import { getActiveBusinessId } from "@/lib/db/store";

const StorefrontEnquirySchema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  address: z.string().trim().optional(),
  whatsappPhone: z
    .string()
    .trim()
    .transform((val) => {
      const digits = val.replace(/\D/g, "");
      if (digits.length === 10) return `91${digits}`;
      return digits;
    })
    .refine((val) => val.length >= 10 && val.length <= 15, {
      message: "Please enter a valid 10-digit mobile number or international WhatsApp number.",
    }),
  productId: z.string().min(1),
  quantity: z.coerce.number().int().positive("Quantity must be at least 1"),
  note: z.string().max(500).optional(),
  consent: z.boolean().refine((val) => val === true, {
    message: "WhatsApp contact consent checkbox is required.",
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
      address: parsed.address,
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
