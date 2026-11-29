import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  dispatchApprovedPo,
  draftPoFromSelectedSupplier,
} from "@/lib/agents/procurement-agent";
import { getActiveBusinessId, getState, updateRow } from "@/lib/db/store";

const SelectSupplierSchema = z.object({
  rfqId: z.string().min(1),
  supplierId: z.string().min(1),
  quotationId: z.string().min(1),
  autoDispatch: z.boolean().default(true),
});

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const parsed = SelectSupplierSchema.parse(json);
    const businessId = await getActiveBusinessId();

    // 1. Draft PO from the chosen quote
    const { po, poApproval } = await draftPoFromSelectedSupplier({
      businessId,
      rfqId: parsed.rfqId,
      supplierId: parsed.supplierId,
      quotationId: parsed.quotationId,
    });

    // 2. Mark approval approved & dispatch PO directly to supplier on WhatsApp
    if (parsed.autoDispatch) {
      await updateRow("approvals", poApproval.id, {
        status: "approved",
        decided_at: new Date().toISOString(),
        decision_notes: "Approved directly via Procurement Agent dashboard",
      });
      const dispatched = await dispatchApprovedPo({
        businessId,
        poId: po.id,
      });
      return NextResponse.json({
        ok: true,
        po: dispatched,
        status: "dispatched",
        message: `Purchase Order ${po.po_number} approved and dispatched to supplier via WhatsApp!`,
      });
    }

    return NextResponse.json({
      ok: true,
      po,
      poApproval,
      status: "drafted",
      message: `Purchase Order ${po.po_number} drafted and awaiting confirmation.`,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to select supplier and issue PO" },
      { status: 400 }
    );
  }
}
