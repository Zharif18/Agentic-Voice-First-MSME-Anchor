import crypto from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { processApprovalDecision } from "@/lib/agents/approval-agent";
import { DEMO_IDS } from "@/lib/db/seed-data";
import { getState, resetDemoState } from "@/lib/db/store";
import {
  calculateMaterialShortage,
  matchPoGrnInvoice,
  normalizeSupplierQuotations,
  scoreAndRankSuppliers,
} from "@/lib/domain/calculations";
import { deterministicExtractSalesIntent } from "@/lib/llm/provider";
import { verifyMetaSignature, verifyWebhookChallenge } from "@/lib/whatsapp/client";
import { processMetaWebhookPayload } from "@/lib/whatsapp/webhook-processor";

beforeEach(() => {
  process.env.DEMO_MODE = "true";
  process.env.WHATSAPP_SIMULATION_MODE = "true";
  process.env.WHATSAPP_VERIFY_TOKEN = "test-verify-token";
  process.env.WHATSAPP_APP_SECRET = "test-app-secret";
  resetDemoState();
});

describe("1. Sales Agent Intent Extraction", () => {
  it("extracts product, quantity, location, deadline, budget, and sample requests", () => {
    const res = deterministicExtractSalesIntent(
      "Hi, we need 35 Modular Teak Executive Workstations delivered to Mumbai in 20 days. Budget around 5.2 lakh. Please share sample photos.",
      undefined,
      "http://localhost:3000"
    );

    expect(res.product_name).toBe("Modular Teak Executive Workstation");
    expect(res.quantity).toBe(35);
    expect(res.delivery_location).toBe("Mumbai");
    expect(res.deadline).toBeTruthy();
    expect(res.budget_inr).toBe(520000);
    expect(res.sample_requested).toBe(true);
    expect(res.intent).toBe("sample_request");
    expect(res.reply_message).toContain("http://localhost:3000/samples");
  });

  it("identifies missing fields and asks clarifying questions", () => {
    const res = deterministicExtractSalesIntent("Hi, I want executive workstations");
    expect(res.missing_fields).toContain("quantity");
    expect(res.missing_fields).toContain("delivery location");
    expect(res.missing_fields).toContain("target delivery date");
    expect(res.reply_message.toLowerCase()).toContain("quantity");
  });
});

describe("2. Inventory ATP & Shortage Calculation", () => {
  it("computes free stock, ATP, reservable qty, and net shortage", () => {
    const result = calculateMaterialShortage({
      requiredQty: 53,
      onHandQty: 18,
      reservedQty: 6,
      incomingQty: 0,
    });
    expect(result.freeOnHandQty).toBe(12);
    expect(result.availableToPromiseQty).toBe(12);
    expect(result.reservableQty).toBe(12);
    expect(result.shortageQty).toBe(41);
  });

  it("accounts for incoming PO quantities in ATP", () => {
    const result = calculateMaterialShortage({
      requiredQty: 50,
      onHandQty: 20,
      reservedQty: 5,
      incomingQty: 40,
    });
    expect(result.availableToPromiseQty).toBe(55);
    expect(result.shortageQty).toBe(0);
  });
});

describe("3. Quotation Normalization & Supplier Scoring", () => {
  it("normalizes freight, GST, MOQ excess and ranks Supplier C #1", async () => {
    const state = await getState();
    const normalized = normalizeSupplierQuotations(
      state.supplier_quotations,
      state.suppliers,
      41
    );

    const rowB = normalized.find((r) => r.supplier_id === DEMO_IDS.SUPPLIER_B)!;
    const rowC = normalized.find((r) => r.supplier_id === DEMO_IDS.SUPPLIER_C)!;

    expect(rowB.moq_excess_units).toBe(9);
    expect(rowC.moq_excess_units).toBe(0);
    expect(rowC.total_landed_inr).toBeLessThan(rowB.total_landed_inr);

    const scores = scoreAndRankSuppliers(DEMO_IDS.BUSINESS, DEMO_IDS.COMP, normalized, 41);
    expect(scores[0].supplier_id).toBe(DEMO_IDS.SUPPLIER_C);
    expect(scores[0].rank).toBe(1);
    expect(scores[0].total_weighted_score).toBeGreaterThan(scores[1].total_weighted_score);
  });
});

describe("4. Approval Idempotency & Owner Gate", () => {
  it("processes an approval exactly once and treats duplicate submissions as idempotent no-op", async () => {
    const stateBefore = await getState();
    const poCountBefore = stateBefore.purchase_orders.length;

    const first = await processApprovalDecision({
      approvalId: DEMO_IDS.APPR_SUP,
      decision: "approve",
      channel: "dashboard",
    });
    expect(first.alreadyProcessed).toBe(false);
    expect(first.approval.status).toBe("approved");

    const second = await processApprovalDecision({
      approvalId: DEMO_IDS.APPR_SUP,
      decision: "approve",
      channel: "whatsapp",
    });
    expect(second.alreadyProcessed).toBe(true);

    const stateAfter = await getState();
    // Seed already has PO for QUOTE_C, so duplicate approval didn't duplicate POs
    expect(stateAfter.purchase_orders.length).toBe(poCountBefore);
  });

  it("blocks RFQ dispatch when owner rejects rfq_send approval", async () => {
    const res = await processApprovalDecision({
      approvalId: DEMO_IDS.APPR_RFQ,
      decision: "reject",
      channel: "dashboard",
      notes: "Need one more supplier quote",
    });
    expect(res.approval.status).toBe("rejected");
    const state = await getState();
    const rfq = state.rfqs.find((r) => r.id === DEMO_IDS.RFQ)!;
    expect(rfq.status).toBe("pending_approval");
  });
});

describe("5. WhatsApp Webhook Verification & Processing", () => {
  it("verifies Meta GET challenge token", () => {
    expect(verifyWebhookChallenge("subscribe", "test-verify-token", "12345")).toEqual({
      valid: true,
      challenge: "12345",
    });
    expect(verifyWebhookChallenge("subscribe", "wrong-token", "12345").valid).toBe(false);
  });

  it("verifies HMAC-SHA256 signature header", () => {
    const raw = JSON.stringify({ hello: "world" });
    const sig =
      "sha256=" + crypto.createHmac("sha256", "test-app-secret").update(raw, "utf8").digest("hex");
    expect(verifyMetaSignature(raw, sig)).toBe(true);
    expect(verifyMetaSignature(raw, "sha256=deadbeef")).toBe(false);
  });

  it("processes inbound customer message, interactive owner approval, and status updates", async () => {
    const inboundPayload = {
      object: "whatsapp_business_account",
      entry: [
        {
          changes: [
            {
              value: {
                contacts: [{ profile: { name: "Anil Kapoor" }, wa_id: "919800112233" }],
                messages: [
                  {
                    id: "wamid.test.inbound.1",
                    from: "919800112233",
                    type: "text",
                    text: {
                      body: "Need 20 Modular Conference Credenzas in Pune in 15 days.",
                    },
                  },
                  {
                    id: "wamid.test.btn.1",
                    from: "919876543210",
                    type: "interactive",
                    interactive: {
                      type: "button_reply",
                      button_reply: { id: `APPROVE:${DEMO_IDS.APPR_PO}`, title: "Approve" },
                    },
                  },
                ],
                statuses: [
                  {
                    id: "wamid.seed.002",
                    status: "read" as const,
                  },
                ],
              },
            },
          ],
        },
      ],
    };

    const result = await processMetaWebhookPayload(inboundPayload);
    expect(result.processedMessages).toBe(2);
    expect(result.processedApprovals).toBe(1);
    expect(result.processedStatuses).toBe(1);

    const state = await getState();
    const readMsg = state.whatsapp_messages.find((m) => m.wa_message_id === "wamid.seed.002");
    expect(readMsg?.status).toBe("read");

    const po = state.purchase_orders.find((p) => p.id === DEMO_IDS.PO);
    expect(po?.status).toBe("sent");
  });
});

describe("6. 3-Way PO-GRN-Invoice Matching", () => {
  it("flags full_match when PO, GRN accepted value, and invoice match", async () => {
    const state = await getState();
    const po = state.purchase_orders[0];
    const poItems = state.purchase_order_items;
    const match = matchPoGrnInvoice(
      po,
      poItems,
      [
        {
          id: "grni-1",
          business_id: DEMO_IDS.BUSINESS,
          grn_id: "grn-1",
          material_id: DEMO_IDS.MAT_PLY,
          ordered_qty: 41,
          received_qty: 41,
          accepted_qty: 41,
          rejected_qty: 0,
        },
      ],
      {
        id: "inv-1",
        business_id: DEMO_IDS.BUSINESS,
        po_id: po.id,
        supplier_id: po.supplier_id,
        invoice_number: "INV-101",
        invoice_date: "2026-11-28",
        subtotal_inr: po.subtotal_inr,
        tax_inr: po.tax_inr,
        total_inr: po.total_inr,
        status: "received",
        created_at: new Date().toISOString(),
      }
    );

    expect(match.matchStatus).toBe("full_match");
    expect(match.discrepancies).toHaveLength(0);
  });
});
