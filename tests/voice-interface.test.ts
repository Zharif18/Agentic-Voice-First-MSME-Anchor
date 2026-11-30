import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as transcribePost } from "@/app/api/voice/transcribe/route";
import { resetDemoState } from "@/lib/db/store";
import {
  deterministicParseIntent,
  routeVoiceIntent,
  WRITE_ACTIONS,
  IntentRouterSchema,
  VOICE_ACTIONS,
} from "@/lib/voice/intent-router";
import {
  SarvamClientLike,
  SarvamSpeechAdapter,
} from "@/lib/voice/sarvam-adapter";
import {
  BrowserSpeechAdapter,
  GnaniSpeechAdapter,
  GroqSpeechAdapter,
  getSpeechAdapter,
  VOCABULARY_PROMPT,
} from "@/lib/voice/speech-adapter";

const originalFetch = globalThis.fetch;

beforeEach(() => {
  process.env.DEMO_MODE = "true";
  process.env.WHATSAPP_PROVIDER = "simulation";
  process.env.WHATSAPP_SIMULATION_MODE = "true";
  process.env.LLM_PROVIDER = "mock";
  delete process.env.STT_PROVIDER;
  process.env.SARVAM_API_KEY = "sk_test_sarvam_secret_key_999";
  process.env.GROQ_API_KEY = "gsk_test_groq_secret_key_999";
  resetDemoState();
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("1. English Voice Commands (5 test cases)", () => {
  const mockCandidates = {
    enquiries: [
      {
        id: "enq-shyamalan",
        enquiry_code: "ENQ-101",
        customer_name: "Shyamalan",
        product_name: "Teak Dining Table",
        quantity: 2,
        estimated_quote_inr: 45000,
      },
    ],
    jobs: [{ id: "job-201", job_code: "JOB-201", title: "Teak Dining Table Batch" }],
    suppliers: [{ id: "sup-woodland", name: "Woodland Timber Works" }],
  };

  it("Command 1: 'Confirm order for Shyamalan' parses to confirm_order", () => {
    const res = deterministicParseIntent("Confirm order for Shyamalan", mockCandidates);
    expect(res.action).toBe("confirm_order");
    expect(res.is_write_action).toBe(true);
    expect(res.requires_confirmation).toBe(true);
    expect(res.arguments.customer).toBe("Shyamalan");
    expect(res.resolved_entity?.type).toBe("customer");
  });

  it("Command 2: 'Show inventory and stock status' parses to show_inventory", () => {
    const res = deterministicParseIntent("Show inventory and stock status", mockCandidates);
    expect(res.action).toBe("show_inventory");
    expect(res.is_write_action).toBe(false);
    expect(res.requires_confirmation).toBe(false);
  });

  it("Command 3: 'Broadcast RFQ to suppliers' parses to send_rfq", () => {
    const res = deterministicParseIntent("Broadcast RFQ to suppliers", mockCandidates);
    expect(res.action).toBe("send_rfq");
    expect(res.is_write_action).toBe(true);
    expect(res.requires_confirmation).toBe(true);
  });

  it("Command 4: 'Show best supplier' parses to show_best_supplier", () => {
    const res = deterministicParseIntent("Show best supplier and quote comparison", mockCandidates);
    expect(res.action).toBe("show_best_supplier");
    expect(res.is_write_action).toBe(false);
    expect(res.requires_confirmation).toBe(false);
  });

  it("Command 5: 'Play while you were away briefing' parses to play_briefing", () => {
    const res = deterministicParseIntent("Play while you were away briefing", mockCandidates);
    expect(res.action).toBe("play_briefing");
    expect(res.is_write_action).toBe(false);
    expect(res.requires_confirmation).toBe(false);
  });
});

describe("2. Tamil & Tanglish Voice Commands (5 test cases)", () => {
  const mockCandidates = {
    enquiries: [
      {
        id: "enq-shyamalan",
        enquiry_code: "ENQ-101",
        customer_name: "Shyamalan",
        product_name: "Teak Dining Table",
        quantity: 2,
        estimated_quote_inr: 45000,
      },
    ],
    jobs: [{ id: "job-201", job_code: "JOB-201", title: "Teak Dining Table Batch" }],
    suppliers: [{ id: "sup-woodland", name: "Woodland Timber Works" }],
  };

  it("Command 1 (Tamil): 'ஷ்யாமலன் ஆர்டரை கன்ஃபர்ம் பண்ணு' parses to confirm_order", () => {
    const res = deterministicParseIntent("ஷ்யாமலன் ஆர்டரை கன்ஃபர்ம் பண்ணு", mockCandidates);
    expect(res.action).toBe("confirm_order");
    expect(res.is_write_action).toBe(true);
    expect(res.requires_confirmation).toBe(true);
    expect(res.language).toBe("ta");
    expect(res.reply).toContain("ஆர்டரை உறுதிப்படுத்தவா");
  });

  it("Command 2 (Tamil): 'வாடிக்கையாளர் பட்டியல் காட்டு' parses to show_leads", () => {
    const res = deterministicParseIntent("வாடிக்கையாளர் பட்டியல் காட்டு", mockCandidates);
    expect(res.action).toBe("show_leads");
    expect(res.is_write_action).toBe(false);
    expect(res.requires_confirmation).toBe(false);
    expect(res.language).toBe("ta");
  });

  it("Command 3 (Tanglish): 'Job 201 ku RFQ broadcast pannu' parses to send_rfq", () => {
    const res = deterministicParseIntent("Job 201 ku RFQ broadcast pannu", mockCandidates);
    expect(res.action).toBe("send_rfq");
    expect(res.is_write_action).toBe(true);
    expect(res.requires_confirmation).toBe(true);
  });

  it("Command 4 (Tamil Affirmation): 'ஆமா சரி' parses to confirm", () => {
    const res = deterministicParseIntent("ஆமா சரி");
    expect(res.action).toBe("confirm");
    expect(res.is_write_action).toBe(false);
    expect(res.requires_confirmation).toBe(false);
    expect(res.reply).toBe("உறுதிப்படுத்தப்பட்டது.");
  });

  it("Command 5 (Tamil Cancellation): 'வேண்டாம் கேன்சல் பண்ணு' parses to cancel", () => {
    const res = deterministicParseIntent("வேண்டாம் கேன்சல் பண்ணு");
    expect(res.action).toBe("cancel");
    expect(res.is_write_action).toBe(false);
    expect(res.requires_confirmation).toBe(false);
    expect(res.reply).toBe("ரத்து செய்யப்பட்டது.");
  });
});

describe("3. Confirmation Gating & Write Action Safety", () => {
  it("strictly enforces confirmation for all write actions", () => {
    for (const act of WRITE_ACTIONS) {
      expect(["confirm_order", "send_rfq", "approve_supplier", "issue_po"]).toContain(act);
    }
  });

  it("executes pending write action when owner says 'ஆமா' or 'confirm'", async () => {
    const pending = {
      action: "confirm_order" as const,
      arguments: { customer: "Shyamalan", enquiry_id: "enq-101" },
      resolved_entity: {
        type: "customer" as const,
        id: "enq-101",
        label: "Shyamalan • ENQ-101",
        summary: "Teak Dining Table",
      },
    };

    // Voice affirmation in Tamil
    const resultTa = await routeVoiceIntent("ஆமா செய்", { pendingAction: pending });
    expect(resultTa.action).toBe("confirm");
    expect(resultTa.requires_confirmation).toBe(false);
    expect(resultTa.is_write_action).toBe(false);

    // Voice affirmation in English
    const resultEn = await routeVoiceIntent("yes confirm it", { pendingAction: pending });
    expect(resultEn.action).toBe("confirm");
    expect(resultEn.requires_confirmation).toBe(false);
  });

  it("cancels pending write action safely when owner says 'வேண்டாம்' or 'cancel'", async () => {
    const pending = {
      action: "send_rfq" as const,
      arguments: { job_id: "job-201" },
    };

    const result = await routeVoiceIntent("வேண்டாம் நிறுத்து", { pendingAction: pending });
    expect(result.action).toBe("cancel");
    expect(result.requires_confirmation).toBe(false);
  });
});

describe("4. Speech Adapter & Provider Routing", () => {
  it("defaults to SarvamSpeechAdapter and routes Groq/Browser/Gnani adapters", () => {
    expect(getSpeechAdapter()).toBeInstanceOf(SarvamSpeechAdapter);
    expect(getSpeechAdapter("sarvam")).toBeInstanceOf(SarvamSpeechAdapter);
    expect(getSpeechAdapter("groq")).toBeInstanceOf(GroqSpeechAdapter);
    expect(getSpeechAdapter("browser")).toBeInstanceOf(BrowserSpeechAdapter);
  });

  it("calls Sarvam speechToText.transcribe with saaras:v4 and maps auto/en/ta correctly", async () => {
    const calls: Array<Record<string, unknown>> = [];
    const mockClient: SarvamClientLike = {
      speechToText: {
        transcribe: vi.fn(async (req) => {
          calls.push(req as unknown as Record<string, unknown>);
          return {
            transcript: "Show leads",
            language_code: (req as unknown as { language_code?: string }).language_code ?? "en-IN",
          };
        }),
      },
    };

    const adapter = new SarvamSpeechAdapter("sk_test_sarvam_secret_key_999", mockClient);
    const wavBytes = new Uint8Array([82, 73, 70, 70]);

    // 1. auto -> omits language_code
    const resAuto = await adapter.transcribe(wavBytes, { language: "auto" });
    expect(resAuto.provider).toBe("sarvam");
    expect(resAuto.text).toBe("Show leads");
    expect(calls[0]).toMatchObject({
      model: "saaras:v4",
      mode: "transcribe",
      sample_rate: 16000,
    });
    expect("language_code" in calls[0]).toBe(false);

    // 2. en -> passes "en-IN"
    const resEn = await adapter.transcribe(wavBytes, { language: "en" });
    expect(resEn.language).toBe("en-IN");
    expect(calls[1]).toMatchObject({
      model: "saaras:v4",
      mode: "transcribe",
      sample_rate: 16000,
      language_code: "en-IN",
    });

    // 3. ta -> passes "ta-IN"
    const resTa = await adapter.transcribe(wavBytes, { language: "ta" });
    expect(resTa.language).toBe("ta-IN");
    expect(calls[2]).toMatchObject({
      model: "saaras:v4",
      mode: "transcribe",
      sample_rate: 16000,
      language_code: "ta-IN",
    });
  });

  it("never logs or exposes SARVAM_API_KEY when Sarvam throws an error", async () => {
    const secret = "sk_test_sarvam_secret_key_999";
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const failingClient: SarvamClientLike = {
      speechToText: {
        transcribe: vi.fn(async () => {
          throw new Error(`Unauthorized subscription key ${secret}`);
        }),
      },
    };

    const adapter = new SarvamSpeechAdapter(secret, failingClient);
    let caughtMsg = "";
    try {
      await adapter.transcribe(new Uint8Array([1, 2, 3, 4]), { language: "en" });
    } catch (err) {
      caughtMsg = err instanceof Error ? err.message : String(err);
    }

    expect(caughtMsg).toContain("[REDACTED]");
    expect(caughtMsg).not.toContain(secret);
    for (const callArgs of errorSpy.mock.calls) {
      expect(callArgs.join(" ")).not.toContain(secret);
    }
  });

  it("falls back automatically to Groq Whisper in /api/voice/transcribe when Sarvam fails or key missing", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const secretSarvam = "sk_test_sarvam_secret_key_999";
    process.env.SARVAM_API_KEY = secretSarvam;

    // 1st fetch: Sarvam fails with error containing secret; 2nd fetch: Groq succeeds
    let fetchCount = 0;
    globalThis.fetch = vi.fn(async (input) => {
      fetchCount += 1;
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : String(input);
      if (url.includes("sarvam")) {
        return new Response(`Sarvam upstream error using ${secretSarvam}`, { status: 502 });
      }
      return new Response(JSON.stringify({ text: "Open storefront page", language: "english" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;

    const audioBase64 = Buffer.from("RIFF0000WAVEfmt ").toString("base64");
    const req = new NextRequest("http://localhost:3000/api/voice/transcribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        audioBase64,
        language: "en",
        mimeType: "audio/wav",
        filename: "voice.wav",
      }),
    });

    const res = await transcribePost(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(fetchCount).toBeGreaterThanOrEqual(2);
    expect(json.provider).toBe("groq");
    expect(json.fallback_from).toBe("sarvam");
    expect(json.text).toBe("Open storefront page");
    expect(JSON.stringify(json)).not.toContain(secretSarvam);
    for (const callArgs of warnSpy.mock.calls) {
      expect(callArgs.join(" ")).not.toContain(secretSarvam);
    }
  });

  it("throws clear error for Gnani adapter stub", async () => {
    const adapter = new GnaniSpeechAdapter();
    await expect(adapter.transcribe(new Uint8Array(100))).rejects.toThrow(
      "Gnani STT provider not configured"
    );
  });

  it("throws clear error when Groq API key is missing", async () => {
    const adapter = new GroqSpeechAdapter("");
    await expect(adapter.transcribe(new Uint8Array(100))).rejects.toThrow(
      "GROQ_API_KEY is not configured"
    );
  });

  it("includes all domain keywords in vocabulary bias prompt", () => {
    const requiredKeywords = [
      "plywood",
      "teak",
      "RFQ",
      "purchase order",
      "supplier",
      "confirm order",
      "stock",
      "quotation",
      "ஆர்டர்",
      "சப்ளையர்",
      "ப்ளைவுட்",
      "டீக்",
      "ஆமா",
      "சரி",
    ];

    for (const kw of requiredKeywords) {
      expect(VOCABULARY_PROMPT.toLowerCase()).toContain(kw.toLowerCase());
    }
  });
});

describe("5. Schema Validation & Graceful Fallback", () => {
  it("validates allowed intent schema and rejects arbitrary actions", () => {
    const valid = IntentRouterSchema.safeParse({
      action: "show_inventory",
      arguments: {},
      confidence: 0.95,
      reply: "Showing inventory",
      language: "en",
    });
    expect(valid.success).toBe(true);

    const invalid = IntentRouterSchema.safeParse({
      action: "delete_database_now",
      arguments: {},
      confidence: 1.0,
      reply: "Deleting",
      language: "en",
    });
    expect(invalid.success).toBe(false);
  });

  it("returns action=unknown gracefully for nonsense voice input without crashing", () => {
    const result = deterministicParseIntent("blablabla xyz 999 123 !@#");
    expect(result.action).toBe("unknown");
    expect(result.is_write_action).toBe(false);
    expect(result.requires_confirmation).toBe(false);
    expect(result.reply.length).toBeGreaterThan(0);
  });

  it("parses page navigation commands cleanly (storefront, approvals, jobs)", () => {
    const shop = deterministicParseIntent("Open storefront page.");
    expect(shop.action).toBe("navigate");
    expect(shop.arguments.route).toBe("/shop");

    const approvals = deterministicParseIntent("Open approvals");
    expect(approvals.action).toBe("navigate");
    expect(approvals.arguments.route).toBe("/approvals");

    const jobs = deterministicParseIntent("Show production jobs page");
    expect(jobs.action).toBe("navigate");
    expect(jobs.arguments.route).toBe("/jobs");
  });

  it("parses page UI button actions cleanly including fuzzy supplier Filter Chat", () => {
    const suppliers = [
      { id: "sup-1", name: "Sahyadri Timber & Boards" },
      { id: "sup-2", name: "Deccan Plywood Depot" },
      { id: "sup-3", name: "Precision Wood & Hardware Co." },
      { id: "sup-4", name: "Kaveri Laminates & Boards" },
    ];
    const materials = [{ id: "mat-1", name: "18mm BWR Marine Plywood Sheet", code: "PLY-18" }];
    const products = [{ id: "prod-1", name: "Modular Teak Executive Workstation", category: "Office Desks" }];
    const enquiries = [{ id: "enq-1", enquiry_code: "ENQ-101", customer_name: "Shyamalan" }];
    const jobs = [{ id: "job-1", job_code: "JOB-201", title: "Teak Dining" }];

    // Exact phonetic slip from user's voice transcript!
    const filterSup = deterministicParseIntent(
      "The Decon plywood report filter the chart action. Click that button.",
      { suppliers }
    );
    expect(filterSup.action).toBe("ui_action");
    expect(filterSup.arguments.ui_action).toBe("filter_supplier_chat");
    expect(filterSup.arguments.route).toBe("/procurement");
    expect(filterSup.arguments.target).toBe("Deccan Plywood Depot");

    const leadChat = deterministicParseIntent("Open chat for Shyamalan", { enquiries });
    expect(leadChat.action).toBe("ui_action");
    expect(leadChat.arguments.ui_action).toBe("open_lead_chat");
    expect(leadChat.arguments.route).toBe("/inbox");
    expect(leadChat.arguments.target).toBe("Shyamalan");

    const restock = deterministicParseIntent("Restock marine plywood", { materials });
    expect(restock.action).toBe("ui_action");
    expect(restock.arguments.ui_action).toBe("open_restock_modal");
    expect(restock.arguments.route).toBe("/inventory");

    const inspectBom = deterministicParseIntent("Inspect BOM for JOB-201", { jobs });
    expect(inspectBom.action).toBe("ui_action");
    expect(inspectBom.arguments.ui_action).toBe("inspect_job");
    expect(inspectBom.arguments.route).toBe("/jobs");

    const shopInterest = deterministicParseIntent("Click I'm interested on Executive Workstation", { products });
    expect(shopInterest.action).toBe("ui_action");
    expect(shopInterest.arguments.ui_action).toBe("open_product_enquiry");
    expect(shopInterest.arguments.route).toBe("/shop");
  });

  it("enforces all 14 defined actions in schema", () => {
    expect(VOICE_ACTIONS).toHaveLength(14);
  });
});
