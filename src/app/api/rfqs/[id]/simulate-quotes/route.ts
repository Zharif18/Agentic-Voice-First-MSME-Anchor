import { NextRequest, NextResponse } from "next/server";
import { submitSupplierQuotation } from "@/lib/agents/procurement-agent";
import { getState } from "@/lib/db/store";

/**
 * Simulation mode endpoint: generates realistic supplier quotes for all pending
 * recipients of an RFQ so reviewers can complete the end-to-end flow rapidly.
 */
export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const state = await getState();
    const rfq = state.rfqs.find((r) => r.id === id);
    if (!rfq) {
      return NextResponse.json({ error: "RFQ not found" }, { status: 404 });
    }

    const recipients = state.rfq_recipients.filter((r) => r.rfq_id === rfq.id);
    const presets = [
      { unitPriceInr: 2450, freightInr: 1800, taxPct: 18, moqUnits: 25, leadTimeDays: 6, paymentTerms: "50% advance, 50% on delivery" },
      { unitPriceInr: 2280, freightInr: 3200, taxPct: 18, moqUnits: 50, leadTimeDays: 8, paymentTerms: "100% advance" },
      { unitPriceInr: 2320, freightInr: 950, taxPct: 18, moqUnits: 20, leadTimeDays: 3, paymentTerms: "30 days credit" },
    ];

    const submitted = [];
    for (let idx = 0; idx < recipients.length; idx++) {
      const rec = recipients[idx];
      const alreadyQuoted = state.supplier_quotations.some((q) => q.rfq_recipient_id === rec.id);
      if (alreadyQuoted) continue;
      const preset = presets[idx % presets.length];
      const res = await submitSupplierQuotation({
        token: rec.secure_token,
        ...preset,
        notes: "Simulated supplier response for rapid walkthrough",
        submittedVia: "simulation",
      });
      submitted.push(res.quotation);
    }

    return NextResponse.json({ ok: true, submittedCount: submitted.length });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Simulation failed" },
      { status: 400 }
    );
  }
}
