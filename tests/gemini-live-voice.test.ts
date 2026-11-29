import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as liveTokenPost } from "@/app/api/voice/live-token/route";
import { POST as toolPost } from "@/app/api/voice/tool/route";
import { APP_SESSION_COOKIE, createSessionCookieValue } from "@/lib/auth/session";
import { DEMO_IDS } from "@/lib/db/seed-data";
import { getState, insertRow, resetDemoState } from "@/lib/db/store";
import {
  executeLiveVoiceTool,
  getPendingVoiceActions,
  resetPendingVoiceActions,
} from "@/lib/voice/live-tools";

const originalFetch = globalThis.fetch;

beforeEach(() => {
  process.env.DEMO_MODE = "true";
  process.env.WHATSAPP_PROVIDER = "simulation";
  process.env.WHATSAPP_SIMULATION_MODE = "true";
  process.env.LLM_PROVIDER = "mock";
  process.env.VOICE_ENGINE = "gemini-live";
  process.env.GEMINI_LIVE_MODEL = "gemini-3.8-live";
  process.env.GEMINI_API_KEY = "test-secret-gemini-key-do-not-leak";
  resetDemoState();
  resetPendingVoiceActions();
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("1. Write Gating & Direct Execution Blocking", () => {
  it("rejects direct write tool names (confirm_order, send_rfq, approve_supplier, issue_po)", async () => {
    for (const forbidden of [
      "confirm_order",
      "send_rfq",
      "approve_supplier",
      "issue_po",
    ]) {
      await expect(
        executeLiveVoiceTool({
          name: forbidden,
          args: {},
          sessionKey: "owner-1",
          businessId: DEMO_IDS.BUSINESS,
        })
      ).rejects.toThrow(/Unsupported or forbidden voice tool/);
    }
  });

  it("cannot execute confirm when no pending_action exists", async () => {
    const beforeJobs = (await getState()).jobs.length;
    const res = await executeLiveVoiceTool({
      name: "confirm",
      args: { user_confirmation: "yes" },
      sessionKey: "owner-1",
      businessId: DEMO_IDS.BUSINESS,
    });

    expect(res.ok).toBe(false);
    expect(res.result.executed).toBe(false);
    expect(res.result.reason).toBe("no_pending_action");
    expect((await getState()).jobs.length).toBe(beforeJobs);
  });

  it("cannot execute confirm without explicit yes/confirm/ஆமா/சரி phrase", async () => {
    const prop = await executeLiveVoiceTool({
      name: "propose_confirm_order",
      args: { enquiry_id: DEMO_IDS.ENQUIRY },
      sessionKey: "owner-1",
      businessId: DEMO_IDS.BUSINESS,
    });
    expect(prop.ok).toBe(true);
    expect(prop.uiEvent?.type).toBe("pending_action");

    // Enquiry must NOT be confirmed yet
    const midEnq = (await getState()).enquiries.find((e) => e.id === DEMO_IDS.ENQUIRY);
    expect(midEnq?.status).not.toBe("order_confirmed");

    // Non-affirmative utterance must do nothing
    const badConfirm = await executeLiveVoiceTool({
      name: "confirm",
      args: { user_confirmation: "wait let me think" },
      sessionKey: "owner-1",
      businessId: DEMO_IDS.BUSINESS,
    });
    expect(badConfirm.ok).toBe(false);
    expect(badConfirm.result.executed).toBe(false);
    expect(badConfirm.result.reason).toBe("confirmation_phrase_required");
    expect(getPendingVoiceActions("owner-1")[0].status).toBe("pending");
  });

  it("executes pending_action on Tamil 'ஆமா' and blocks duplicate confirm via idempotency", async () => {
    const newEnqId = "88888888-8888-4888-8888-999999999902";
    await insertRow("enquiries", {
      id: newEnqId,
      business_id: DEMO_IDS.BUSINESS,
      customer_id: DEMO_IDS.CUSTOMER,
      product_id: DEMO_IDS.PRODUCT_DESK,
      enquiry_code: "ENQ-2026-999",
      source: "storefront",
      status: "awaiting_owner_followup",
      raw_message: "Need 4 Executive Desks in Pune",
      product_name: "Modular Teak Executive Workstation",
      quantity: 4,
      estimated_quote_inr: 58000,
      missing_fields: [],
      sample_requested: false,
      sample_sent: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    const jobsBefore = (await getState()).jobs.length;

    const prop = await executeLiveVoiceTool({
      name: "propose_confirm_order",
      args: { enquiry_id: newEnqId },
      sessionKey: "owner-1",
      businessId: DEMO_IDS.BUSINESS,
    });
    expect(prop.ok).toBe(true);
    const pendingId = prop.result.pending_action_id as string;

    // First confirm with Tamil affirmation succeeds
    const exec1 = await executeLiveVoiceTool({
      name: "confirm",
      args: { user_confirmation: "ஆமா", pending_action_id: pendingId },
      sessionKey: "owner-1",
      businessId: DEMO_IDS.BUSINESS,
    });
    expect(exec1.ok).toBe(true);
    expect(exec1.result.executed).toBe(true);

    const stateAfter1 = await getState();
    expect(stateAfter1.jobs.length).toBe(jobsBefore + 1);
    const updatedEnq = stateAfter1.enquiries.find((e) => e.id === newEnqId);
    expect(updatedEnq?.status).toBe("order_confirmed");

    // Duplicate confirm must do nothing (idempotent)
    const exec2 = await executeLiveVoiceTool({
      name: "confirm",
      args: { user_confirmation: "confirm", pending_action_id: pendingId },
      sessionKey: "owner-1",
      businessId: DEMO_IDS.BUSINESS,
    });
    expect(exec2.ok).toBe(false);
    expect(exec2.result.executed).toBe(false);
    expect(exec2.result.duplicate).toBe(true);
    expect(exec2.result.reason).toBe("duplicate_confirm");
    expect((await getState()).jobs.length).toBe(jobsBefore + 1);
  });

  it("blocks expired pending_action from executing on confirm", async () => {
    const jobsBefore = (await getState()).jobs.length;

    const prop = await executeLiveVoiceTool({
      name: "propose_confirm_order",
      args: { enquiry_id: DEMO_IDS.ENQUIRY },
      sessionKey: "owner-1",
      businessId: DEMO_IDS.BUSINESS,
      pendingTtlMs: -100, // already expired
    });
    expect(prop.ok).toBe(true);

    const exec = await executeLiveVoiceTool({
      name: "confirm",
      args: { user_confirmation: "yes" },
      sessionKey: "owner-1",
      businessId: DEMO_IDS.BUSINESS,
    });

    expect(exec.ok).toBe(false);
    expect(exec.result.executed).toBe(false);
    expect(exec.result.reason).toBe("pending_action_expired");
    expect((await getState()).jobs.length).toBe(jobsBefore);
  });

  it("discards pending_action cleanly on cancel", async () => {
    await executeLiveVoiceTool({
      name: "propose_send_rfq",
      args: { rfq_id: DEMO_IDS.RFQ },
      sessionKey: "owner-1",
      businessId: DEMO_IDS.BUSINESS,
    });

    const cancelRes = await executeLiveVoiceTool({
      name: "cancel",
      args: {},
      sessionKey: "owner-1",
      businessId: DEMO_IDS.BUSINESS,
    });
    expect(cancelRes.ok).toBe(true);
    expect(cancelRes.result.cancelled).toBe(true);
    expect(cancelRes.uiEvent?.type).toBe("clear_pending_action");

    const confirmAfterCancel = await executeLiveVoiceTool({
      name: "confirm",
      args: { user_confirmation: "சரி" },
      sessionKey: "owner-1",
      businessId: DEMO_IDS.BUSINESS,
    });
    expect(confirmAfterCancel.ok).toBe(false);
    expect(confirmAfterCancel.result.executed).toBe(false);
  });
});

describe("2. Read Tools Return Strictly Database-Backed Values", () => {
  it("get_leads returns exact enquiries & customer names from database", async () => {
    const db = await getState();
    const res = await executeLiveVoiceTool({
      name: "get_leads",
      args: {},
      sessionKey: "owner-1",
      businessId: DEMO_IDS.BUSINESS,
    });
    expect(res.ok).toBe(true);
    expect(res.uiEvent?.type).toBe("open_card");
    if (res.uiEvent?.type === "open_card") {
      expect(res.uiEvent.card).toBe("leads");
    }

    const leads = res.result.leads as Array<{ id: string; enquiry_code: string }>;
    expect(leads.length).toBe(db.enquiries.filter((e) => e.status !== "cancelled").length);
    for (const lead of leads) {
      expect(db.enquiries.some((e) => e.id === lead.id && e.enquiry_code === lead.enquiry_code)).toBe(true);
    }
  });

  it("get_inventory returns exact stock & ATP figures from database", async () => {
    const db = await getState();
    const res = await executeLiveVoiceTool({
      name: "get_inventory",
      args: {},
      sessionKey: "owner-1",
      businessId: DEMO_IDS.BUSINESS,
    });
    expect(res.ok).toBe(true);
    expect(res.uiEvent?.type).toBe("open_card");

    const items = res.result.items as Array<{
      material_id: string;
      on_hand_qty: number;
      reserved_qty: number;
      available_atp_qty: number;
    }>;
    expect(items.length).toBe(db.inventory_items.length);
    for (const item of items) {
      const dbInv = db.inventory_items.find((i) => i.material_id === item.material_id)!;
      expect(item.on_hand_qty).toBe(dbInv.on_hand_qty);
      expect(item.reserved_qty).toBe(dbInv.reserved_qty);
      expect(item.available_atp_qty).toBe(Math.max(0, dbInv.on_hand_qty - dbInv.reserved_qty));
    }
  });

  it("get_rfq_status, compare_quotes, get_job_status, and get_briefing match database state", async () => {
    const db = await getState();

    const rfqRes = await executeLiveVoiceTool({
      name: "get_rfq_status",
      args: {},
      sessionKey: "owner-1",
      businessId: DEMO_IDS.BUSINESS,
    });
    expect(rfqRes.result.totalRfqs).toBe(db.rfqs.length);

    const quotesRes = await executeLiveVoiceTool({
      name: "compare_quotes",
      args: { rfq_id: DEMO_IDS.RFQ },
      sessionKey: "owner-1",
      businessId: DEMO_IDS.BUSINESS,
    });
    const dbQuoteCount = db.supplier_quotations.filter((q) => q.rfq_id === DEMO_IDS.RFQ).length;
    expect(quotesRes.result.quote_count).toBe(dbQuoteCount);

    const jobsRes = await executeLiveVoiceTool({
      name: "get_job_status",
      args: {},
      sessionKey: "owner-1",
      businessId: DEMO_IDS.BUSINESS,
    });
    expect(jobsRes.result.totalJobs).toBe(db.jobs.length);

    const briefRes = await executeLiveVoiceTool({
      name: "get_briefing",
      args: {},
      sessionKey: "owner-1",
      businessId: DEMO_IDS.BUSINESS,
    });
    expect(briefRes.result.pending_approvals_count).toBe(
      db.approvals.filter((a) => a.status === "pending").length
    );
  });
});

describe("3. Session Enforcement & Live Token / Tool API Routes", () => {
  it("rejects unauthenticated requests to POST /api/voice/live-token and POST /api/voice/tool with 401", async () => {
    const tokenReq = new NextRequest("http://localhost:3000/api/voice/live-token", {
      method: "POST",
    });
    const tokenRes = await liveTokenPost(tokenReq);
    expect(tokenRes.status).toBe(401);

    const toolReq = new NextRequest("http://localhost:3000/api/voice/tool", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "get_leads", args: {} }),
    });
    const toolRes = await toolPost(toolReq);
    expect(toolRes.status).toBe(401);
  });

  it("mints ephemeral token cleanly with valid app session and never leaks GEMINI_API_KEY", async () => {
    const cookieVal = createSessionCookieValue({
      userId: DEMO_IDS.OWNER,
      businessId: DEMO_IDS.BUSINESS,
      role: "owner",
    });

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          name: "auth_tokens/ephemeral-demo-token-123",
          expireTime: "2026-11-29T18:00:00Z",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    ) as unknown as typeof fetch;

    const req = new NextRequest("http://localhost:3000/api/voice/live-token", {
      method: "POST",
      headers: {
        cookie: `${APP_SESSION_COOKIE}=${cookieVal}`,
      },
    });
    const res = await liveTokenPost(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.token).toBe("auth_tokens/ephemeral-demo-token-123");
    expect(json.model).toBe("gemini-3.8-live");
    expect(JSON.stringify(json)).not.toContain("test-secret-gemini-key-do-not-leak");
  });

  it("validates tool payloads with Zod and executes authorized tool calls", async () => {
    const cookieVal = createSessionCookieValue({
      userId: DEMO_IDS.OWNER,
      businessId: DEMO_IDS.BUSINESS,
      role: "owner",
    });

    // Forbidden/unknown tool rejected with 400
    const badReq = new NextRequest("http://localhost:3000/api/voice/tool", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        cookie: `${APP_SESSION_COOKIE}=${cookieVal}`,
      },
      body: JSON.stringify({ name: "confirm_order", args: {} }),
    });
    const badRes = await toolPost(badReq);
    expect(badRes.status).toBe(400);

    // Valid read tool executes with 200
    const goodReq = new NextRequest("http://localhost:3000/api/voice/tool", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        cookie: `${APP_SESSION_COOKIE}=${cookieVal}`,
      },
      body: JSON.stringify({ name: "get_briefing", args: {} }),
    });
    const goodRes = await toolPost(goodReq);
    const goodJson = await goodRes.json();
    expect(goodRes.status).toBe(200);
    expect(goodJson.ok).toBe(true);
    expect(goodJson.uiEvent?.card).toBe("briefing");
  });
});
