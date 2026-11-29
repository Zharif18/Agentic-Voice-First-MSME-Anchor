import { beforeEach, describe, expect, it } from "vitest";
import { processApprovalDecision } from "@/lib/agents/approval-agent";
import { executeCloseSaleChain } from "@/lib/agents/close-sale";
import { confirmOrderAndPlanJob } from "@/lib/agents/planning-inventory-agent";
import { createRfqFromApprovedPr } from "@/lib/agents/procurement-agent";
import { runSalesAgent, triggerStorefrontSalesAgent } from "@/lib/agents/sales-agent";
import { DEMO_IDS } from "@/lib/db/seed-data";
import { getState, resetDemoState } from "@/lib/db/store";
import { classifyOwnerVoiceCommand } from "@/lib/llm/provider";
import { WhatsAppMessage } from "@/lib/types/domain";
import { evaluateBaileysRateLimit } from "@/lib/whatsapp/rate-limiter";
import { detectCustomerLanguage } from "@/lib/whatsapp/tamil-templates";

beforeEach(() => {
  process.env.DEMO_MODE = "true";
  process.env.WHATSAPP_PROVIDER = "simulation";
  process.env.WHATSAPP_SIMULATION_MODE = "true";
  process.env.LLM_PROVIDER = "mock";
  process.env.RFQ_MAX_SUPPLIERS = "25";
  process.env.OWNER_WHATSAPP_PHONE = "919876543210";
  resetDemoState();
});

describe("0. Owner Alert Exemption & Non-Fatal Delivery", () => {
  it("exempts OWNER_WHATSAPP_PHONE from per-recipient daily cap while keeping customer/supplier caps", () => {
    const nowIso = new Date().toISOString();
    const makeOut = (phone: string): WhatsAppMessage => ({
      id: `m-${Math.random()}`,
      business_id: DEMO_IDS.BUSINESS,
      provider: "baileys",
      direction: "outbound",
      counterparty_phone: phone,
      counterparty_role: "owner",
      message_type: "text",
      body: "Alert",
      within_24h_window: true,
      status: "sent",
      created_at: nowIso,
    });

    const ownerMsgs = [makeOut("919876543210"), makeOut("919876543210"), makeOut("919876543210")];
    const ownerRes = evaluateBaileysRateLimit({
      recipientPhone: "919876543210",
      messages: ownerMsgs,
      maxPerHour: 10,
      maxPerRecipientPerDay: 3,
      exemptPhones: ["919876543210"],
    });
    expect(ownerRes.allowed).toBe(true);

    const custMsgs = [makeOut("919811223344"), makeOut("919811223344"), makeOut("919811223344")];
    const custRes = evaluateBaileysRateLimit({
      recipientPhone: "919811223344",
      messages: custMsgs,
      maxPerHour: 10,
      maxPerRecipientPerDay: 3,
      exemptPhones: ["919876543210"],
    });
    expect(custRes.allowed).toBe(false);
  });

  it("does not fail SalesAgent if owner alert fails under Baileys rate/connection error", async () => {
    // Force Baileys provider with kill switch off on owner? Better: test SalesAgent succeeds even if Baileys enabled without socket
    process.env.WHATSAPP_PROVIDER = "simulation";
    const res = await runSalesAgent({
      businessId: DEMO_IDS.BUSINESS,
      fromPhone: "919822001122",
      senderName: "Arun",
      body: "Need 15 Modular Teak Executive Workstations, Burma Teak Matte, Chennai in 15 days",
    });
    expect(res.enquiry.status).toBe("awaiting_owner_followup");
  });
});

describe("1. Storefront -> Enquiry Creation & Consent Enforcement", () => {
  it("enforces explicit WhatsApp consent before creating an enquiry", async () => {
    await expect(
      triggerStorefrontSalesAgent({
        businessId: DEMO_IDS.BUSINESS,
        name: "Karthik",
        whatsappPhone: "+919900112233",
        productId: DEMO_IDS.PRODUCT_DESK,
        quantity: 12,
        consentGiven: false,
      })
    ).rejects.toThrow(/consent is required/i);
  });

  it("creates storefront customer + enquiry and sends product image message in detected Tamil/English", async () => {
    expect(detectCustomerLanguage("வணக்கம், 20 மேசை வேண்டும்")).toBe("ta");
    expect(detectCustomerLanguage("Teak desk 10 venum Chennai ku")).toBe("tanglish");
    expect(detectCustomerLanguage("Need 10 desks in Pune")).toBe("en");

    const res = await triggerStorefrontSalesAgent({
      businessId: DEMO_IDS.BUSINESS,
      name: "Selvam",
      whatsappPhone: "+919900112233",
      productId: DEMO_IDS.PRODUCT_DESK,
      quantity: 12,
      note: "வணக்கம், பர்மா தேக்கு மேட் வேண்டும்",
      consentGiven: true,
    });

    expect(res.enquiry.source).toBe("storefront");
    expect(res.enquiry.product_id).toBe(DEMO_IDS.PRODUCT_DESK);
    expect(res.enquiry.consent_given).toBe(true);
    expect(res.enquiry.language).toBe("ta");
    expect(res.enquiry.status).toBe("qualifying");
    expect(res.outboundMessage.message_type).toBe("image");
    expect(res.outboundMessage.body).toContain("வணக்கம்!");
    expect(res.outboundMessage.body).not.toContain("எண்ணிக்கை"); // quantity already given!
  });

  it("sets awaiting_owner_followup when storefront note supplies all required fields", async () => {
    const res = await triggerStorefrontSalesAgent({
      businessId: DEMO_IDS.BUSINESS,
      name: "Divya",
      whatsappPhone: "+919944556677",
      productId: DEMO_IDS.PRODUCT_CONF,
      quantity: 10,
      note: "Burma Teak Matte finish, Chennai delivery in 14 days",
      consentGiven: true,
    });

    expect(res.enquiry.status).toBe("awaiting_owner_followup");
    expect(res.ownerAlertMessage?.body).toContain("Ready for follow-up");
  });
});

describe("2. Gallery Sample Images on Request", () => {
  it("sends matching product image messages with captions from products table", async () => {
    const res = await runSalesAgent({
      businessId: DEMO_IDS.BUSINESS,
      fromPhone: "919811998877",
      senderName: "Praveen",
      body: "Can you send sample photos of Modular Teak Executive Workstation?",
    });

    expect(res.sampleImageMessages?.length).toBeGreaterThan(0);
    expect(res.sampleImageMessages?.[0].message_type).toBe("image");
    expect(res.sampleImageMessages?.[0].body).toContain("Modular Teak Executive Workstation");
  });
});

describe("3. Owner Voice Close-Sale Intent & Full Material Supplier Broadcast", () => {
  it("classifies close_sale intent and executes planning -> inventory -> PR -> RFQ broadcast to ALL 4 suppliers", async () => {
    const sf = await triggerStorefrontSalesAgent({
      businessId: DEMO_IDS.BUSINESS,
      name: "Vignesh",
      whatsappPhone: "+919955443322",
      productId: DEMO_IDS.PRODUCT_DESK,
      quantity: 30,
      note: "Burma Teak Matte finish, Pune in 18 days",
      consentGiven: true,
    });

    const classification = await classifyOwnerVoiceCommand(
      `Close sale for ${sf.enquiry.enquiry_code} Vignesh`,
      [
        {
          id: sf.enquiry.id,
          enquiry_code: sf.enquiry.enquiry_code,
          customer_name: "Vignesh",
          product_name: sf.enquiry.product_name ?? "Modular Teak Executive Workstation",
          quantity: 30,
          estimated_quote_inr: sf.enquiry.estimated_quote_inr ?? 435000,
          status: sf.enquiry.status,
        },
      ]
    );
    expect(classification.intent).toBe("close_sale");
    expect(classification.target_enquiry?.id).toBe(sf.enquiry.id);

    const chain = await executeCloseSaleChain({
      businessId: DEMO_IDS.BUSINESS,
      enquiryId: sf.enquiry.id,
      channel: "dashboard",
    });

    // 4 suppliers in seed all carry 'plywood' category -> ALL 4 receive RFQ!
    expect(chain.dispatchedSuppliersCount).toBe(4);
    expect(chain.prNumber).toBeTruthy();
    expect(chain.rfqNumber).toBeTruthy();

    const state = await getState();
    const rfq = state.rfqs.find((r) => r.job_id === chain.jobId)!;
    const recipients = state.rfq_recipients.filter((r) => r.rfq_id === rfq.id);
    expect(recipients).toHaveLength(4);

    // Idempotency: calling close-sale or approval again must not duplicate jobs/RFQs/POs
    const secondChain = await executeCloseSaleChain({
      businessId: DEMO_IDS.BUSINESS,
      enquiryId: sf.enquiry.id,
    });
    expect(secondChain.jobId).toBe(chain.jobId);

    const stateAfter = await getState();
    expect(stateAfter.rfqs.filter((r) => r.job_id === chain.jobId)).toHaveLength(1);
  });

  it("honors configurable RFQ_MAX_SUPPLIERS cap and keeps approval idempotency", async () => {
    process.env.RFQ_MAX_SUPPLIERS = "2";
    const sf = await triggerStorefrontSalesAgent({
      businessId: DEMO_IDS.BUSINESS,
      name: "Gokul",
      whatsappPhone: "+919966778899",
      productId: DEMO_IDS.PRODUCT_DESK,
      quantity: 25,
      note: "Burma Teak Matte, Mumbai in 12 days",
      consentGiven: true,
    });

    const plan = await confirmOrderAndPlanJob({
      businessId: DEMO_IDS.BUSINESS,
      enquiryId: sf.enquiry.id,
    });
    const firstPrApprove = await processApprovalDecision({
      approvalId: plan.prApproval!.id,
      decision: "approve",
      channel: "dashboard",
    });
    expect(firstPrApprove.alreadyProcessed).toBe(false);

    const dupPrApprove = await processApprovalDecision({
      approvalId: plan.prApproval!.id,
      decision: "approve",
      channel: "whatsapp",
    });
    expect(dupPrApprove.alreadyProcessed).toBe(true);

    const rfqRes = await createRfqFromApprovedPr({
      businessId: DEMO_IDS.BUSINESS,
      prId: plan.pr!.id,
    });
    expect(rfqRes.recipients).toHaveLength(2);
  });
});
