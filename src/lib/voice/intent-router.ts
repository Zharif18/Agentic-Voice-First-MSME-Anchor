import { z } from "zod";
import { getConfig } from "@/lib/config";
import { getState } from "@/lib/db/store";
import { callOpenAICompatibleJson } from "@/lib/llm/provider";
import { findBestFuzzyMatch } from "@/lib/voice/ui-actions";

export const VOICE_ACTIONS = [
  "show_leads",
  "show_inventory",
  "show_rfq_status",
  "show_best_supplier",
  "confirm_order",
  "send_rfq",
  "approve_supplier",
  "issue_po",
  "play_briefing",
  "navigate",
  "ui_action",
  "confirm",
  "cancel",
  "unknown",
] as const;

export type VoiceAction = (typeof VOICE_ACTIONS)[number];

const UI_ACTION_ENUM = [
  "filter_supplier_chat",
  "refresh_quotes",
  "simulate_quotes",
  "filter_inbox_tab",
  "open_lead_chat",
  "toggle_whatsapp_settings",
  "filter_inventory",
  "open_restock_modal",
  "refresh_stock",
  "filter_jobs",
  "inspect_job",
  "filter_approvals_tab",
  "filter_audit_tab",
  "filter_shop_category",
  "open_product_enquiry",
  "listen_briefing",
] as const;

export const IntentRouterSchema = z.object({
  action: z.enum(VOICE_ACTIONS),
  arguments: z.object({
    customer: z.string().optional(),
    job: z.string().optional(),
    supplier: z.string().optional(),
    enquiry_id: z.string().optional(),
    enquiry_code: z.string().optional(),
    job_id: z.string().optional(),
    job_code: z.string().optional(),
    supplier_id: z.string().optional(),
    rfq_id: z.string().optional(),
    po_id: z.string().optional(),
    route: z.string().optional(),
    ui_action: z.enum(UI_ACTION_ENUM).optional(),
    target: z.string().optional(),
    tab: z.string().optional(),
    category: z.string().optional(),
    search: z.string().optional(),
    clear: z.boolean().optional(),
    close: z.boolean().optional(),
  }).default({}),
  confidence: z.number().min(0).max(1).default(0.9),
  reply: z.string().min(1),
  language: z.enum(["en", "ta", "ta-Latn"]).default("en"),
});

export type IntentRouterOutput = z.infer<typeof IntentRouterSchema>;

export interface IntentParseResult extends IntentRouterOutput {
  is_write_action: boolean;
  requires_confirmation: boolean;
  resolved_entity?: {
    type: "customer" | "job" | "supplier" | "rfq" | "po";
    id: string;
    label: string;
    summary: string;
    value?: number;
    quantity?: number;
  };
}

export const WRITE_ACTIONS: ReadonlySet<VoiceAction> = new Set([
  "confirm_order",
  "send_rfq",
  "approve_supplier",
  "issue_po",
]);

/**
 * Deterministic intent parser fallback for fast offline tests & safety
 */
export function deterministicParseIntent(
  rawTranscript: string,
  stateCandidates?: {
    enquiries?: Array<{ id: string; enquiry_code: string; customer_name: string; product_name?: string; quantity?: number; estimated_quote_inr?: number }>;
    jobs?: Array<{ id: string; job_code: string; title: string }>;
    suppliers?: Array<{ id: string; name: string }>;
    materials?: Array<{ id: string; name: string; code: string }>;
    products?: Array<{ id: string; name: string; category: string }>;
  }
): IntentParseResult {
  const t = rawTranscript.toLowerCase().trim();

  // Affirmative confirmations
  if (
    /^(yes|confirm|ok|okay|approve|proceed|sure|ஆமா|சரி|ஆம்|aama|aam|sari|confirm pannu|yes please)$/i.test(t) ||
    t.includes("ஆமா") ||
    t.includes("சரி") ||
    (t.includes("confirm") && t.split(" ").length <= 3)
  ) {
    return {
      action: "confirm",
      arguments: {},
      confidence: 0.98,
      reply: t.includes("ஆமா") || t.includes("சரி") ? "உறுதிப்படுத்தப்பட்டது." : "Confirmed.",
      language: t.includes("ஆமா") || t.includes("சரி") ? "ta" : "en",
      is_write_action: false,
      requires_confirmation: false,
    };
  }

  // Cancellations
  if (
    /^(no|cancel|stop|abort|don't|dont|வேண்டாம்|வேணாம்|vendaam|venam|cancel pannu)$/i.test(t) ||
    t.includes("வேண்டாம்") ||
    t.includes("வேணாம்")
  ) {
    return {
      action: "cancel",
      arguments: {},
      confidence: 0.98,
      reply: t.includes("வேண்டாம்") || t.includes("வேணாம்") ? "ரத்து செய்யப்பட்டது." : "Cancelled.",
      language: t.includes("வேண்டாம்") || t.includes("வேணாம்") ? "ta" : "en",
      is_write_action: false,
      requires_confirmation: false,
    };
  }

  // -1. Specific Page UI Button Actions (checked before generic navigation)
  // A) Procurement: Filter Supplier Chat / Filter Chart / Clear Supplier Filter
  if (
    t.includes("filter chat") ||
    t.includes("filter the chat") ||
    t.includes("filter chart") ||
    t.includes("filter the chart") ||
    t.includes("clear filter") ||
    t.includes("show all suppliers") ||
    (t.includes("supplier") && t.includes("chat"))
  ) {
    if (t.includes("clear") || t.includes("show all")) {
      return {
        action: "ui_action",
        arguments: {
          ui_action: "filter_supplier_chat",
          route: "/procurement",
          clear: true,
        },
        confidence: 0.95,
        reply: "Showing WhatsApp messages for all suppliers.",
        language: "en",
        is_write_action: false,
        requires_confirmation: false,
      };
    }

    const matchedSup = stateCandidates?.suppliers
      ? findBestFuzzyMatch(rawTranscript, stateCandidates.suppliers, (s) => s.name, 0.35)
      : null;

    return {
      action: "ui_action",
      arguments: {
        ui_action: "filter_supplier_chat",
        route: "/procurement",
        target: matchedSup?.name ?? rawTranscript,
      },
      confidence: 0.94,
      reply: matchedSup
        ? `Filtering WhatsApp chat for ${matchedSup.name}.`
        : "Filtering supplier WhatsApp chat.",
      language: "en",
      is_write_action: false,
      requires_confirmation: false,
    };
  }

  // B) Procurement: Refresh Quotes / Simulate Incoming Quotes
  if (t.includes("refresh quote") || t.includes("reload quote")) {
    return {
      action: "ui_action",
      arguments: { ui_action: "refresh_quotes", route: "/procurement" },
      confidence: 0.94,
      reply: "Refreshing supplier quotations.",
      language: "en",
      is_write_action: false,
      requires_confirmation: false,
    };
  }

  if (t.includes("simulate quote") || t.includes("simulate incoming quote")) {
    return {
      action: "ui_action",
      arguments: {
        ui_action: "simulate_quotes",
        route: "/procurement",
        target: rawTranscript,
      },
      confidence: 0.94,
      reply: "Simulating incoming supplier quotes.",
      language: "en",
      is_write_action: false,
      requires_confirmation: false,
    };
  }

  // C) Inbox: Filter tabs, Open lead WhatsApp drawer, Toggle WhatsApp settings
  if (
    t.includes("replied tab") ||
    t.includes("replied and interested") ||
    t.includes("replied leads") ||
    t.includes("awaiting reply") ||
    t.includes("awaiting customer") ||
    t.includes("confirmed tab") ||
    t.includes("all inquiries")
  ) {
    const tab = t.includes("repl")
      ? "replied"
      : t.includes("await")
      ? "pending"
      : t.includes("confirm")
      ? "confirmed"
      : "all";
    return {
      action: "ui_action",
      arguments: { ui_action: "filter_inbox_tab", route: "/inbox", tab },
      confidence: 0.94,
      reply: `Filtering Customer Leads to ${tab}.`,
      language: "en",
      is_write_action: false,
      requires_confirmation: false,
    };
  }

  if (t.includes("whatsapp connection") || t.includes("whatsapp setting")) {
    return {
      action: "ui_action",
      arguments: {
        ui_action: "toggle_whatsapp_settings",
        route: "/inbox",
        close: t.includes("hide") || t.includes("close"),
      },
      confidence: 0.94,
      reply: t.includes("hide") || t.includes("close")
        ? "Hiding WhatsApp connection settings."
        : "Opening WhatsApp connection settings.",
      language: "en",
      is_write_action: false,
      requires_confirmation: false,
    };
  }

  if (
    (t.includes("open chat") || t.includes("show chat") || t.includes("thread") || t.includes("conversation")) &&
    !t.includes("supplier")
  ) {
    const matchedEnq = stateCandidates?.enquiries
      ? findBestFuzzyMatch(rawTranscript, stateCandidates.enquiries, (e) => `${e.customer_name} ${e.enquiry_code}`, 0.35)
      : null;
    return {
      action: "ui_action",
      arguments: {
        ui_action: "open_lead_chat",
        route: "/inbox",
        target: matchedEnq?.customer_name ?? rawTranscript,
        close: t.includes("close"),
      },
      confidence: 0.92,
      reply: matchedEnq
        ? `Opening WhatsApp thread for ${matchedEnq.customer_name}.`
        : "Opening customer WhatsApp thread.",
      language: "en",
      is_write_action: false,
      requires_confirmation: false,
    };
  }

  // D) Inventory: Refresh Stock, Open Restock Modal, Search/Filter Inventory
  if (t.includes("refresh stock") || t.includes("reload stock")) {
    return {
      action: "ui_action",
      arguments: { ui_action: "refresh_stock", route: "/inventory" },
      confidence: 0.94,
      reply: "Refreshing stock levels.",
      language: "en",
      is_write_action: false,
      requires_confirmation: false,
    };
  }

  if (t.includes("restock")) {
    const matchedMat = stateCandidates?.materials
      ? findBestFuzzyMatch(rawTranscript, stateCandidates.materials, (m) => `${m.name} ${m.code}`, 0.35)
      : null;
    return {
      action: "ui_action",
      arguments: {
        ui_action: "open_restock_modal",
        route: "/inventory",
        target: matchedMat?.name ?? rawTranscript,
        close: t.includes("close") || t.includes("cancel"),
      },
      confidence: 0.93,
      reply: matchedMat
        ? `Opening restock dialog for ${matchedMat.name}.`
        : "Opening restock dialog.",
      language: "en",
      is_write_action: false,
      requires_confirmation: false,
    };
  }

  if ((t.includes("search") || t.includes("filter")) && (t.includes("inventory") || t.includes("stock") || t.includes("material"))) {
    const matchedMat = stateCandidates?.materials
      ? findBestFuzzyMatch(rawTranscript, stateCandidates.materials, (m) => `${m.name} ${m.code}`, 0.35)
      : null;
    return {
      action: "ui_action",
      arguments: {
        ui_action: "filter_inventory",
        route: "/inventory",
        search: matchedMat?.name ?? rawTranscript.replace(/search|filter|inventory|stock|material|for|in/gi, "").trim(),
      },
      confidence: 0.9,
      reply: "Filtering warehouse inventory.",
      language: "en",
      is_write_action: false,
      requires_confirmation: false,
    };
  }

  // E) Jobs: Inspect BOM & Stepper for a specific job
  if (
    (t.includes("inspect") && (t.includes("bom") || t.includes("job") || t.includes("stepper"))) ||
    (t.includes("open bom"))
  ) {
    const matchedJob = stateCandidates?.jobs
      ? findBestFuzzyMatch(rawTranscript, stateCandidates.jobs, (j) => `${j.job_code} ${j.title}`, 0.35)
      : null;
    return {
      action: "ui_action",
      arguments: {
        ui_action: "inspect_job",
        route: "/jobs",
        target: matchedJob?.job_code ?? rawTranscript,
      },
      confidence: 0.93,
      reply: matchedJob ? `Inspecting BOM for ${matchedJob.job_code}.` : "Opening job BOM.",
      language: "en",
      is_write_action: false,
      requires_confirmation: false,
    };
  }

  // F) Approvals tabs
  if (t.includes("audit history") || t.includes("approval history") || t.includes("pending tab")) {
    return {
      action: "ui_action",
      arguments: {
        ui_action: "filter_approvals_tab",
        route: "/approvals",
        tab: t.includes("hist") ? "history" : "pending",
      },
      confidence: 0.93,
      reply: t.includes("hist") ? "Showing approval audit history." : "Showing pending approvals.",
      language: "en",
      is_write_action: false,
      requires_confirmation: false,
    };
  }

  // G) Audit tabs
  if (t.includes("whatsapp wire") || t.includes("system events") || t.includes("all logs")) {
    const tab = t.includes("wire") ? "whatsapp" : t.includes("system") ? "audit" : "all";
    return {
      action: "ui_action",
      arguments: { ui_action: "filter_audit_tab", route: "/audit", tab },
      confidence: 0.93,
      reply: `Switching Audit log view to ${tab}.`,
      language: "en",
      is_write_action: false,
      requires_confirmation: false,
    };
  }

  // H) Storefront (/shop) buttons: Category filter & "I'm interested"
  if (
    t.includes("i'm interested") ||
    t.includes("im interested") ||
    t.includes("i am interested") ||
    t.includes("enquire about") ||
    t.includes("request quote for")
  ) {
    const matchedProd = stateCandidates?.products
      ? findBestFuzzyMatch(rawTranscript, stateCandidates.products, (p) => `${p.name} ${p.category}`, 0.35)
      : null;
    return {
      action: "ui_action",
      arguments: {
        ui_action: "open_product_enquiry",
        route: "/shop",
        target: matchedProd?.name ?? rawTranscript,
      },
      confidence: 0.94,
      reply: matchedProd
        ? `Opening enquiry form for ${matchedProd.name}.`
        : "Opening product enquiry form.",
      language: "en",
      is_write_action: false,
      requires_confirmation: false,
    };
  }

  if (
    t.includes("full collection") ||
    t.includes("executive workstation") ||
    t.includes("credenza") ||
    t.includes("acoustic pod") ||
    t.includes("boardroom") ||
    t.includes("reception desk")
  ) {
    return {
      action: "ui_action",
      arguments: {
        ui_action: "filter_shop_category",
        route: "/shop",
        category: rawTranscript,
      },
      confidence: 0.92,
      reply: "Filtering storefront catalog category.",
      language: "en",
      is_write_action: false,
      requires_confirmation: false,
    };
  }

  // 0. Direct Page Navigation (storefront, jobs, approvals, suppliers, audit, dashboard, voice-test)
  if (
    t.includes("storefront") ||
    t.includes("shop") ||
    t.includes("catalog") ||
    t.includes("ஸ்டோர்") ||
    t.includes("கடை")
  ) {
    const isTamilNav = /[\u0B80-\u0BFF]/.test(t);
    return {
      action: "navigate",
      arguments: { route: "/shop" },
      confidence: 0.96,
      reply: isTamilNav ? "ஸ்டோர்ஃப்ரன்ட் பக்கம் திறக்கப்படுகிறது." : "Opening Storefront.",
      language: isTamilNav ? "ta" : "en",
      is_write_action: false,
      requires_confirmation: false,
    };
  }

  if (t.includes("approval")) {
    return {
      action: "navigate",
      arguments: { route: "/approvals" },
      confidence: 0.94,
      reply: "Opening Owner Approvals.",
      language: "en",
      is_write_action: false,
      requires_confirmation: false,
    };
  }

  if (t.includes("audit")) {
    return {
      action: "navigate",
      arguments: { route: "/audit" },
      confidence: 0.94,
      reply: "Opening Audit Timeline.",
      language: "en",
      is_write_action: false,
      requires_confirmation: false,
    };
  }

  if (t.includes("voice lab") || t.includes("voice test")) {
    return {
      action: "navigate",
      arguments: { route: "/voice-test" },
      confidence: 0.94,
      reply: "Opening Voice STT Lab.",
      language: "en",
      is_write_action: false,
      requires_confirmation: false,
    };
  }

  if (
    (t.includes("home") || t.includes("dashboard") || t.includes("overview") || t.includes("executive")) &&
    (t.includes("open") || t.includes("go") || t.includes("show") || t.includes("move") || t.includes("page"))
  ) {
    return {
      action: "navigate",
      arguments: { route: "/" },
      confidence: 0.94,
      reply: "Opening Executive Command.",
      language: "en",
      is_write_action: false,
      requires_confirmation: false,
    };
  }

  if (
    (t.includes("job") || t.includes("bom")) &&
    (t.includes("open") || t.includes("show") || t.includes("go") || t.includes("move") || t.includes("page"))
  ) {
    return {
      action: "navigate",
      arguments: { route: "/jobs" },
      confidence: 0.94,
      reply: "Opening Production Jobs & BOM.",
      language: "en",
      is_write_action: false,
      requires_confirmation: false,
    };
  }

  if (
    t.includes("supplier") &&
    (t.includes("open") || t.includes("directory") || t.includes("list") || t.includes("page")) &&
    !t.includes("best") &&
    !t.includes("approve") &&
    !t.includes("select")
  ) {
    return {
      action: "navigate",
      arguments: { route: "/suppliers" },
      confidence: 0.92,
      reply: "Opening Supplier Directory.",
      language: "en",
      is_write_action: false,
      requires_confirmation: false,
    };
  }

  // 1. show_leads
  if (
    t.includes("lead") ||
    t.includes("inbox") ||
    t.includes("customer") ||
    t.includes("enquiry") ||
    t.includes("வாடிக்கையாளர்") ||
    t.includes("கஸ்டமர்") ||
    t.includes("leads kaattu")
  ) {
    return {
      action: "show_leads",
      arguments: {},
      confidence: 0.95,
      reply: t.includes("காட்டு") ? "வாடிக்கையாளர் பட்டியல் திறக்கப்படுகிறது." : "Opening Customer Leads inbox.",
      language: t.includes("காட்டு") ? "ta" : "en",
      is_write_action: false,
      requires_confirmation: false,
    };
  }

  // 2. show_inventory
  if (
    t.includes("inventory") ||
    t.includes("stock") ||
    t.includes("கையிருப்பு") ||
    t.includes("சரக்கு") ||
    t.includes("இன்வெண்டரி") ||
    t.includes("stock check")
  ) {
    return {
      action: "show_inventory",
      arguments: {},
      confidence: 0.95,
      reply: t.includes("சரக்கு") || t.includes("கையிருப்பு") ? "இன்வெண்டரி விவரங்கள் திறக்கப்படுகிறது." : "Opening Inventory & ATP stock view.",
      language: t.includes("சரக்கு") ? "ta" : "en",
      is_write_action: false,
      requires_confirmation: false,
    };
  }

  // 3. show_rfq_status
  if (
    t.includes("rfq status") ||
    t.includes("quote status") ||
    t.includes("procurement") ||
    (t.includes("rfq") && (t.includes("open") || t.includes("show") || t.includes("page"))) ||
    t.includes("rfq நிலவரம்") ||
    t.includes("rfq enna aachu")
  ) {
    return {
      action: "show_rfq_status",
      arguments: {},
      confidence: 0.95,
      reply: t.includes("நிலவரம்") ? "RFQ நிலவரம் காண்பிக்கப்படுகிறது." : "Displaying RFQ quotation status.",
      language: t.includes("நிலவரம்") ? "ta" : "en",
      is_write_action: false,
      requires_confirmation: false,
    };
  }

  // 4. show_best_supplier
  if (
    t.includes("best supplier") ||
    t.includes("recommended supplier") ||
    t.includes("சிறந்த சப்ளையர்") ||
    t.includes("best vendor") ||
    t.includes("yaar nalladhu")
  ) {
    return {
      action: "show_best_supplier",
      arguments: {},
      confidence: 0.92,
      reply: t.includes("சிறந்த") ? "சிறந்த சப்ளையர் ஒப்பீடு திறக்கப்படுகிறது." : "Opening best supplier quotation comparison.",
      language: t.includes("சிறந்த") ? "ta" : "en",
      is_write_action: false,
      requires_confirmation: false,
    };
  }

  // 5. play_briefing
  if (
    t.includes("briefing") ||
    t.includes("while you were away") ||
    t.includes("ப்ரீஃபிங்") ||
    t.includes("summary padi")
  ) {
    return {
      action: "play_briefing",
      arguments: {},
      confidence: 0.95,
      reply: t.includes("ப்ரீஃபிங்") ? "சுருக்க உரை வாசிக்கப்படுகிறது." : "Playing executive briefing.",
      language: t.includes("ப்ரீஃபிங்") ? "ta" : "en",
      is_write_action: false,
      requires_confirmation: false,
    };
  }

  // 6. confirm_order (Write Action)
  if (
    (t.includes("confirm") && (t.includes("order") || t.includes("sale") || t.includes("enquiry"))) ||
    t.includes("close sale") ||
    t.includes("ஆர்ட") ||
    t.includes("கன்ஃபர்ம்") ||
    t.includes("order confirm")
  ) {
    let matchedEnq = stateCandidates?.enquiries?.[0];
    if (stateCandidates?.enquiries) {
      for (const e of stateCandidates.enquiries) {
        if (
          t.includes(e.customer_name.toLowerCase()) ||
          t.includes(e.enquiry_code.toLowerCase())
        ) {
          matchedEnq = e;
          break;
        }
      }
    }

    const isTamil = /[\u0B80-\u0BFF]/.test(t) || t.includes("ஆர்ட") || t.includes("கன்ஃபர்ம்");

    return {
      action: "confirm_order",
      arguments: {
        customer: matchedEnq?.customer_name,
        enquiry_id: matchedEnq?.id,
        enquiry_code: matchedEnq?.enquiry_code,
      },
      confidence: 0.93,
      reply: isTamil
        ? `${matchedEnq?.customer_name ?? "வாடிக்கையாளர்"} ஆர்டரை உறுதிப்படுத்தவா? சொல்லுங்கள் "ஆமா" அல்லது "சரி".`
        : `Confirm order for ${matchedEnq?.customer_name ?? "customer"} (${matchedEnq?.enquiry_code ?? "ENQ"})? Say "confirm" to execute.`,
      language: isTamil ? "ta" : "en",
      is_write_action: true,
      requires_confirmation: true,
      resolved_entity: matchedEnq
        ? {
            type: "customer",
            id: matchedEnq.id,
            label: `${matchedEnq.customer_name} • ${matchedEnq.enquiry_code}`,
            summary: `${matchedEnq.product_name ?? "Modular Furniture"} (${matchedEnq.quantity ?? 1} units)`,
            value: matchedEnq.estimated_quote_inr,
            quantity: matchedEnq.quantity,
          }
        : undefined,
    };
  }

  // 7. send_rfq (Write Action)
  if (
    t.includes("send rfq") ||
    t.includes("broadcast rfq") ||
    (t.includes("rfq") && (t.includes("broadcast") || t.includes("send") || t.includes("அனுப்பு") || t.includes("anuppu") || t.includes("pannu"))) ||
    t.includes("rfq அனுப்பு") ||
    t.includes("rfq anuppu")
  ) {
    let matchedJob = stateCandidates?.jobs?.[0];
    if (stateCandidates?.jobs) {
      for (const j of stateCandidates.jobs) {
        const numOnly = j.job_code.replace(/\D/g, "");
        if (
          t.includes(j.job_code.toLowerCase()) ||
          (numOnly && t.includes(numOnly)) ||
          t.includes(j.title.toLowerCase())
        ) {
          matchedJob = j;
          break;
        }
      }
    }

    const isTamil = /[\u0B80-\u0BFF]/.test(t) || t.includes("அனுப்பு") || t.includes("pannu");

    return {
      action: "send_rfq",
      arguments: {
        job: matchedJob?.job_code,
        job_id: matchedJob?.id,
      },
      confidence: 0.9,
      reply: isTamil
        ? `ஜாப் ${matchedJob?.job_code ?? "WIP"}க்கு RFQ அனுப்பவா? சொல்லுங்கள் "ஆமா".`
        : `Broadcast RFQ to verified suppliers for ${matchedJob?.job_code ?? "Job"}? Say "confirm".`,
      language: isTamil ? "ta" : "en",
      is_write_action: true,
      requires_confirmation: true,
      resolved_entity: matchedJob
        ? {
            type: "job",
            id: matchedJob.id,
            label: matchedJob.job_code,
            summary: matchedJob.title,
          }
        : undefined,
    };
  }

  // 8. approve_supplier (Write Action)
  if (
    t.includes("approve supplier") ||
    t.includes("select supplier") ||
    t.includes("சப்ளையர் அப்ரூவ்") ||
    t.includes("supplier approve")
  ) {
    let matchedSup = stateCandidates?.suppliers?.[0];
    if (stateCandidates?.suppliers) {
      for (const s of stateCandidates.suppliers) {
        if (t.includes(s.name.toLowerCase())) {
          matchedSup = s;
          break;
        }
      }
    }
    return {
      action: "approve_supplier",
      arguments: {
        supplier: matchedSup?.name,
        supplier_id: matchedSup?.id,
      },
      confidence: 0.9,
      reply: t.includes("சப்ளையர்")
        ? `${matchedSup?.name ?? "சப்ளையர்"} தேர்வை ஏற்கவா? சொல்லுங்கள் "சரி".`
        : `Approve supplier ${matchedSup?.name ?? "selected vendor"}? Say "confirm".`,
      language: t.includes("சப்ளையர்") ? "ta" : "en",
      is_write_action: true,
      requires_confirmation: true,
      resolved_entity: matchedSup
        ? {
            type: "supplier",
            id: matchedSup.id,
            label: matchedSup.name,
            summary: "Rank #1 Landed Cost Supplier",
          }
        : undefined,
    };
  }

  // 9. issue_po (Write Action)
  if (
    t.includes("issue po") ||
    t.includes("send po") ||
    t.includes("purchase order") ||
    t.includes("பி.ஓ அனுப்பு") ||
    t.includes("po anuppu")
  ) {
    const matchedJob = stateCandidates?.jobs?.[0];
    return {
      action: "issue_po",
      arguments: {
        job: matchedJob?.job_code,
        job_id: matchedJob?.id,
      },
      confidence: 0.9,
      reply: t.includes("அனுப்பு")
        ? `பர்ச்சேஸ் ஆர்டர் (PO) வழங்கவா? சொல்லுங்கள் "ஆமா".`
        : `Issue official Purchase Order for ${matchedJob?.job_code ?? "Job"}? Say "confirm".`,
      language: t.includes("அனுப்பு") ? "ta" : "en",
      is_write_action: true,
      requires_confirmation: true,
      resolved_entity: matchedJob
        ? {
            type: "po",
            id: matchedJob.id,
            label: `PO for ${matchedJob.job_code}`,
            summary: matchedJob.title,
          }
        : undefined,
    };
  }

  // Unknown fallback
  const isTamil = /[\u0B80-\u0BFF]/.test(t) || t.includes("enna") || t.includes("kaattu") || t.includes("pannu");
  return {
    action: "unknown",
    arguments: {},
    confidence: 0.2,
    reply: isTamil
      ? "மன்னிக்கவும், புரியவில்லை. தயவுசெய்து மீண்டும் சொல்லுங்கள் அல்லது தட்டச்சு செய்யுங்கள்."
      : "I didn't quite catch that. Please repeat your command or use the typed fallback.",
    language: isTamil ? "ta" : "en",
    is_write_action: false,
    requires_confirmation: false,
  };
}

/**
 * Full Intent Classifier utilizing Groq Llama 3.3 70B with strict Zod schema validation
 */
export async function routeVoiceIntent(
  transcript: string,
  context?: {
    pendingAction?: {
      action: VoiceAction;
      arguments?: Record<string, unknown>;
      resolved_entity?: unknown;
    } | null;
  }
): Promise<IntentParseResult> {
  const cfg = getConfig();
  const trimmed = transcript.trim();

  // Load real state candidates from store
  let enquiriesCandidates: Array<{ id: string; enquiry_code: string; customer_name: string; product_name?: string; quantity?: number; estimated_quote_inr?: number }> = [];
  let jobsCandidates: Array<{ id: string; job_code: string; title: string }> = [];
  let suppliersCandidates: Array<{ id: string; name: string }> = [];
  let materialsCandidates: Array<{ id: string; name: string; code: string }> = [];
  let productsCandidates: Array<{ id: string; name: string; category: string }> = [];

  try {
    const state = await getState();
    enquiriesCandidates = state.enquiries
      .filter((e) => e.status !== "order_confirmed" && e.status !== "cancelled")
      .map((e) => {
        const c = state.customers.find((cust) => cust.id === e.customer_id);
        return {
          id: e.id,
          enquiry_code: e.enquiry_code,
          customer_name: c?.name ?? "Customer",
          product_name: e.product_name ?? undefined,
          quantity: e.quantity ?? undefined,
          estimated_quote_inr: e.estimated_quote_inr ?? undefined,
        };
      });

    jobsCandidates = state.jobs.map((j) => ({
      id: j.id,
      job_code: j.job_code,
      title: j.title,
    }));

    suppliersCandidates = state.suppliers.map((s) => ({
      id: s.id,
      name: s.name,
    }));

    materialsCandidates = state.materials.map((m) => ({
      id: m.id,
      name: m.name,
      code: m.code,
    }));

    productsCandidates = state.products.map((p) => ({
      id: p.id,
      name: p.name,
      category: p.category,
    }));
  } catch {
    // ignore db lookup failure in offline tests
  }

  // If there is an active pending confirmation card, check if user confirms or cancels
  if (context?.pendingAction) {
    const lower = trimmed.toLowerCase();
    if (
      /^(yes|confirm|ok|okay|approve|proceed|sure|ஆமா|சரி|ஆம்|aama|aam|sari)$/i.test(lower) ||
      lower.includes("ஆமா") ||
      lower.includes("சரி")
    ) {
      return {
        action: "confirm",
        arguments: context.pendingAction.arguments ?? {},
        confidence: 0.99,
        reply: lower.includes("ஆமா") || lower.includes("சரி") ? "உறுதிப்படுத்தப்பட்டது! செயல்முறை தொடங்குகிறது." : "Confirmed! Executing action.",
        language: lower.includes("ஆமா") || lower.includes("சரி") ? "ta" : "en",
        is_write_action: false,
        requires_confirmation: false,
      };
    }
    if (
      /^(no|cancel|stop|abort|don't|dont|வேண்டாம்|வேணாம்|vendaam|venam)$/i.test(lower) ||
      lower.includes("வேண்டாம்") ||
      lower.includes("வேணாம்")
    ) {
      return {
        action: "cancel",
        arguments: {},
        confidence: 0.99,
        reply: lower.includes("வேண்டாம்") ? "ரத்து செய்யப்பட்டது." : "Action cancelled.",
        language: lower.includes("வேண்டாம்") ? "ta" : "en",
        is_write_action: false,
        requires_confirmation: false,
      };
    }
  }

  // Deterministic baseline
  const fallback = deterministicParseIntent(trimmed, {
    enquiries: enquiriesCandidates,
    jobs: jobsCandidates,
    suppliers: suppliersCandidates,
    materials: materialsCandidates,
    products: productsCandidates,
  });

  // If Groq is available, use LLM for natural variations across Tamil, Tanglish & English
  if (cfg.llm.provider === "groq" && cfg.llm.groqApiKey) {
    try {
      const systemPrompt = `You are SME Anchor's Voice Intent Classifier for Indian manufacturing MSME owners.
Supported Languages: English, Tamil (தமிழ்), Tanglish (Tamil in Latin script).

FIXED ALLOWED ACTIONS ONLY:
- "show_leads": user wants to view customer enquiries, leads, or buyer requests (/inbox)
- "show_inventory": user wants stock, BOM, available-to-promise inventory levels (/inventory)
- "show_rfq_status": user wants status of sent supplier RFQs or vendor replies (/procurement)
- "show_best_supplier": user wants ranked quotation comparison or top supplier (/procurement)
- "navigate": user wants to open or move to a specific page (args: route must be one of "/shop", "/inbox", "/inventory", "/procurement", "/jobs", "/approvals", "/suppliers", "/audit", "/voice-test", "/")
- "ui_action": user wants to click a UI button/filter/tab/drawer/modal on a page!
  Set args.ui_action and args.route from these exact options:
  1. "filter_supplier_chat" (route: "/procurement", target: EXACT supplier name from Suppliers list, or clear: true): "Filter Chat" button for a supplier (even if STT misheard "Filter Chart" or "Decon plywood report" -> match closest supplier like "Deccan Plywood Depot")
  2. "refresh_quotes" (route: "/procurement"): "Refresh Quotes" button
  3. "simulate_quotes" (route: "/procurement", target?: RFQ number): "Simulate Incoming Quotes" button
  4. "filter_inbox_tab" (route: "/inbox", tab: "all"|"replied"|"pending"|"confirmed"): Leads inbox filter tabs
  5. "open_lead_chat" (route: "/inbox", target: customer name or enquiry code, or close: true): open/close customer WhatsApp chat drawer
  6. "toggle_whatsapp_settings" (route: "/inbox", close?: boolean): "WhatsApp Connection" toggle
  7. "filter_inventory" (route: "/inventory", search?: string, category?: string, clear?: true): search or category pills
  8. "open_restock_modal" (route: "/inventory", target: material name, or close: true): "Restock" button for a material
  9. "refresh_stock" (route: "/inventory"): "Refresh Stock" button
  10. "filter_jobs" (route: "/jobs", tab?: state, search?: string, clear?: true): job search/filter pills
  11. "inspect_job" (route: "/jobs", target: job_code or customer): "Inspect BOM & Stepper" button
  12. "filter_approvals_tab" (route: "/approvals", tab: "pending"|"history"): "Pending" / "Audit History" tabs
  13. "filter_audit_tab" (route: "/audit", tab: "all"|"audit"|"whatsapp", search?: string): Audit Log view tabs
  14. "filter_shop_category" (route: "/shop", category: string, clear?: true): Storefront category pills
  15. "open_product_enquiry" (route: "/shop", target: product name, or close: true): "I'm interested" button on a product
  16. "listen_briefing" (route: "/"): "Listen Briefing" button on Executive Command
- "confirm_order": user wants to confirm a customer enquiry into an order (args: customer, enquiry_id, enquiry_code)
- "send_rfq": user wants to broadcast RFQ to suppliers (args: job, job_id, rfq_id)
- "approve_supplier": user wants to select/approve a supplier quotation (args: supplier, supplier_id)
- "issue_po": user wants to issue formal Purchase Order to vendor (args: job, job_id, po_id)
- "play_briefing": user wants audio summary of what happened while away
- "confirm": user explicitly confirms (yes, aama, sari, ok, approve)
- "cancel": user cancels (no, stop, vendaam, cancel)
- "unknown": command does not match or is ambiguous

AVAILABLE LIVE ENTITIES IN SYSTEM:
Active Enquiries: ${JSON.stringify(enquiriesCandidates.slice(0, 6))}
Active Jobs: ${JSON.stringify(jobsCandidates.slice(0, 6))}
Suppliers: ${JSON.stringify(suppliersCandidates.slice(0, 10))}
Materials: ${JSON.stringify(materialsCandidates.slice(0, 8))}
Products: ${JSON.stringify(productsCandidates.slice(0, 8))}

RULES:
1. Return strictly valid JSON conforming to this schema:
{
  "action": "show_leads" | "show_inventory" | "show_rfq_status" | "show_best_supplier" | "navigate" | "ui_action" | "confirm_order" | "send_rfq" | "approve_supplier" | "issue_po" | "play_briefing" | "confirm" | "cancel" | "unknown",
  "arguments": {
    "customer": string or omit,
    "job": string or omit,
    "supplier": string or omit,
    "enquiry_id": string or omit,
    "enquiry_code": string or omit,
    "job_id": string or omit,
    "route": string or omit,
    "ui_action": string or omit,
    "target": string or omit,
    "tab": string or omit,
    "category": string or omit,
    "search": string or omit,
    "clear": boolean or omit,
    "close": boolean or omit
  },
  "confidence": number between 0.0 and 1.0,
  "reply": "concise one-line spoken reply in the USER's language (Tamil script for Tamil, English for English)",
  "language": "en" | "ta" | "ta-Latn"
}
2. Note speech-to-text phonetic slips: "filter chart" = "Filter Chat", "Decon plywood report" = "Deccan Plywood Depot". Match closest entity from Suppliers/Materials/Products/Enquiries above.
3. If confidence is low or action is unknown, set action to "unknown" and ask user to repeat or type. Never guess writes.`;

      const raw = await callOpenAICompatibleJson(
        cfg.llm.groqBaseUrl,
        cfg.llm.groqApiKey,
        cfg.llm.model || "llama-3.3-70b-versatile",
        systemPrompt,
        `User voice command transcript: "${trimmed}"`
      );

      const parsed = IntentRouterSchema.safeParse(JSON.parse(raw));
      if (parsed.success && parsed.data.action !== "unknown") {
        const action = parsed.data.action;
        const isWrite = WRITE_ACTIONS.has(action);

        // Resolve matched entity
        let resolvedEntity = fallback.resolved_entity;
        if (action === "confirm_order") {
          const match = enquiriesCandidates.find(
            (e) =>
              e.id === parsed.data.arguments.enquiry_id ||
              e.enquiry_code.toLowerCase() === parsed.data.arguments.enquiry_code?.toLowerCase() ||
              (parsed.data.arguments.customer &&
                e.customer_name.toLowerCase().includes(parsed.data.arguments.customer.toLowerCase()))
          ) || enquiriesCandidates[0];

          if (match) {
            resolvedEntity = {
              type: "customer",
              id: match.id,
              label: `${match.customer_name} • ${match.enquiry_code}`,
              summary: `${match.product_name ?? "Modular Furniture"} (${match.quantity ?? 1} units)`,
              value: match.estimated_quote_inr,
              quantity: match.quantity,
            };
          }
        }

        return {
          action,
          arguments: parsed.data.arguments,
          confidence: parsed.data.confidence,
          reply: parsed.data.reply,
          language: parsed.data.language,
          is_write_action: isWrite,
          requires_confirmation: isWrite,
          resolved_entity: resolvedEntity,
        };
      }
    } catch {
      // Gracefully fall back to deterministic parser
    }
  }

  return fallback;
}
