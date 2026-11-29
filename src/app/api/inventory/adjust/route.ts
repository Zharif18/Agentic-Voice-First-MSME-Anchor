import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getState, insertRow, newUuid, updateRow } from "@/lib/db/store";
import { getActiveBusinessId } from "@/lib/db/store";
import { InventoryTransaction } from "@/lib/types/domain";

const AdjustSchema = z.object({
  inventoryItemId: z.string().min(1),
  quantityDelta: z.number(),
  reason: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const parsed = AdjustSchema.parse(json);
    const businessId = await getActiveBusinessId();
    const state = await getState();

    const inv = state.inventory_items.find(
      (i) => i.id === parsed.inventoryItemId && i.business_id === businessId
    );
    if (!inv) {
      return NextResponse.json({ error: "Inventory item not found" }, { status: 404 });
    }

    const newOnHand = Math.max(0, inv.on_hand_qty + parsed.quantityDelta);
    await updateRow("inventory_items", inv.id, {
      on_hand_qty: newOnHand,
    });

    const tx: InventoryTransaction = {
      id: newUuid(),
      business_id: businessId,
      material_id: inv.material_id,
      job_id: null,
      tx_type: parsed.quantityDelta >= 0 ? "receipt" : "adjustment",
      quantity: Math.abs(parsed.quantityDelta),
      reference_type: "manual_adjustment",
      reference_id: null,
      notes: parsed.reason || "Manual inventory adjustment via dashboard",
      created_at: new Date().toISOString(),
    };
    await insertRow("inventory_transactions", tx);

    return NextResponse.json({ ok: true, newOnHand });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Adjustment failed" },
      { status: 400 }
    );
  }
}
