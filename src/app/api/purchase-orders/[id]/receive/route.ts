import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { recordGoodsReceiptAndMatchInvoice } from "@/lib/agents/procurement-agent";
import { getState } from "@/lib/db/store";

const BodySchema = z.object({
  receivedQty: z.coerce.number().positive(),
  acceptedQty: z.coerce.number().min(0),
  inspectorNotes: z.string().default("Moisture content & thickness checked, within tolerance"),
  invoiceNumber: z.string().min(2),
  invoiceTotalInr: z.coerce.number().positive(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const parsed = BodySchema.parse(await req.json());
    const state = await getState();
    const po = state.purchase_orders.find((p) => p.id === id);
    if (!po) return NextResponse.json({ error: "PO not found" }, { status: 404 });

    const result = await recordGoodsReceiptAndMatchInvoice({
      businessId: po.business_id,
      poId: po.id,
      ...parsed,
    });

    return NextResponse.json({ ok: true, result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to record GRN" },
      { status: 400 }
    );
  }
}
