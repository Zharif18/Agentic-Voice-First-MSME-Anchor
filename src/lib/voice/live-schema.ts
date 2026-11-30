import type { VoiceUiActionPayload } from "@/lib/voice/ui-actions";

export const GEMINI_LIVE_SYSTEM_INSTRUCTION = [
  "You are the bilingual AI voice assistant for TeakCraft Modular Furniture (SME Anchor).",
  "Language rule: Always answer in the user's spoken language — English, Tamil (தமிழ்), or Tanglish.",
  "Brevity rule: Keep every spoken reply concise, clear, and strictly 1 to 2 sentences maximum.",
  "Grounding rule: Use ONLY the JSON results returned by your tool calls for all facts, stock counts, prices, customer names, RFQ numbers, and statuses. Never invent or estimate numbers.",
  "Safety & write gating rule: You must NEVER execute writes directly. For any write request (confirming an order, broadcasting an RFQ, approving a supplier, or issuing a PO), first call the corresponding propose_* tool, read back the exact summary to the user, and explicitly ask them to confirm (saying yes, confirm, ஆமா, or சரி). Call the confirm tool ONLY after the user clearly confirms, or call cancel if they decline.",
].join("\n");

export const LIVE_READ_TOOLS = [
  "get_leads",
  "get_inventory",
  "get_rfq_status",
  "compare_quotes",
  "get_job_status",
  "get_briefing",
  "navigate_page",
  "trigger_ui_action",
] as const;

export const LIVE_PROPOSE_TOOLS = [
  "propose_confirm_order",
  "propose_send_rfq",
  "propose_approve_supplier",
  "propose_issue_po",
] as const;

export const LIVE_CONTROL_TOOLS = ["confirm", "cancel"] as const;

export const ALL_LIVE_TOOL_NAMES = [
  ...LIVE_READ_TOOLS,
  ...LIVE_PROPOSE_TOOLS,
  ...LIVE_CONTROL_TOOLS,
] as const;

export type LiveToolName = (typeof ALL_LIVE_TOOL_NAMES)[number];

export type ProposeActionType =
  | "confirm_order"
  | "send_rfq"
  | "approve_supplier"
  | "issue_po";

export type LiveUiEvent =
  | {
      type: "open_card";
      card:
        | "leads"
        | "inventory"
        | "rfq_status"
        | "quote_comparison"
        | "job_status"
        | "briefing";
      title: string;
      data: Record<string, unknown>;
    }
  | {
      type: "pending_action";
      pendingAction: {
        id: string;
        action: ProposeActionType;
        targetLabel: string;
        summary: string;
        valueInr?: number;
        quantity?: number;
        expiresAt: number;
        idempotencyKey: string;
      };
    }
  | {
      type: "action_executed";
      action: ProposeActionType;
      summary: string;
      details?: Record<string, unknown>;
    }
  | {
      type: "clear_pending_action";
      reason?: string;
    }
  | {
      type: "navigate";
      route: string;
    }
  | {
      type: "ui_action";
      payload: VoiceUiActionPayload;
    };

/**
 * Gemini Live Function Declarations (v1beta BidiGenerateContentSetup format).
 * `behavior: "BLOCKING"` ensures Gemini 3.8 Live waits for exact DB tool output before speaking.
 */
export const GEMINI_LIVE_TOOL_DECLARATIONS = [
  {
    name: "get_leads",
    description:
      "Fetch customer leads and storefront enquiries from the database, prioritized by replied leads awaiting owner follow-up. Opens the Leads card.",
    behavior: "BLOCKING",
    parameters: {
      type: "OBJECT",
      properties: {
        status: {
          type: "STRING",
          description:
            "Optional enquiry status filter (e.g., awaiting_owner_followup, qualifying).",
        },
        limit: {
          type: "INTEGER",
          description: "Maximum number of leads to return (default 10).",
        },
      },
    },
  },
  {
    name: "get_inventory",
    description:
      "Fetch warehouse inventory levels, reserved stock, incoming PO stock, and reorder shortages from the database. Opens the Inventory card.",
    behavior: "BLOCKING",
    parameters: {
      type: "OBJECT",
      properties: {
        material: {
          type: "STRING",
          description: "Optional material name or code filter (e.g., plywood, veneer, hinge).",
        },
        shortages_only: {
          type: "BOOLEAN",
          description: "Set true to show only items below reorder level or in shortage.",
        },
      },
    },
  },
  {
    name: "get_rfq_status",
    description:
      "Fetch active RFQs, supplier dispatch status, and quotation reply counts from the database. Opens the RFQ Status card.",
    behavior: "BLOCKING",
    parameters: {
      type: "OBJECT",
      properties: {
        rfq_number: {
          type: "STRING",
          description: "Optional RFQ number filter (e.g., RFQ-2026-401).",
        },
      },
    },
  },
  {
    name: "compare_quotes",
    description:
      "Fetch ranked supplier quotation comparisons (unit price, landed cost, lead time, reliability score) from the database. Opens the Quote Comparison card.",
    behavior: "BLOCKING",
    parameters: {
      type: "OBJECT",
      properties: {
        rfq_number: {
          type: "STRING",
          description: "Optional RFQ number to inspect quotes for.",
        },
        rfq_id: {
          type: "STRING",
          description: "Optional RFQ ID to inspect quotes for.",
        },
      },
    },
  },
  {
    name: "get_job_status",
    description:
      "Fetch production jobs, lifecycle stage, quantity, agreed price, and linked shortages/POs from the database. Opens the Jobs card.",
    behavior: "BLOCKING",
    parameters: {
      type: "OBJECT",
      properties: {
        job_code: {
          type: "STRING",
          description: "Optional job code (e.g., JOB-201).",
        },
      },
    },
  },
  {
    name: "get_briefing",
    description:
      "Fetch the executive 'While You Were Away' operations briefing from the database (pending approvals, leads ready for follow-up, stock shortages, RFQ quotes). Opens the Briefing card.",
    behavior: "BLOCKING",
    parameters: {
      type: "OBJECT",
      properties: {},
    },
  },
  {
    name: "navigate_page",
    description:
      "Navigate the user to any page in SME Anchor (storefront /shop, leads /inbox, inventory /inventory, procurement /procurement, jobs /jobs, approvals /approvals, suppliers /suppliers, audit /audit, voice-test /voice-test, home /).",
    behavior: "BLOCKING",
    parameters: {
      type: "OBJECT",
      properties: {
        route: {
          type: "STRING",
          description:
            "Target route: '/shop', '/inbox', '/inventory', '/procurement', '/jobs', '/approvals', '/suppliers', '/audit', '/voice-test', or '/'.",
        },
      },
      required: ["route"],
    },
  },
  {
    name: "trigger_ui_action",
    description:
      "Click a read-only UI button, filter, tab, chat drawer, or modal on a page (e.g., filter_supplier_chat on /procurement, open_lead_chat or filter_inbox_tab on /inbox, open_restock_modal or filter_inventory on /inventory, inspect_job on /jobs, filter_approvals_tab on /approvals, filter_audit_tab on /audit, open_product_enquiry or filter_shop_category on /shop).",
    behavior: "BLOCKING",
    parameters: {
      type: "OBJECT",
      properties: {
        action: {
          type: "STRING",
          description:
            "One of: filter_supplier_chat, refresh_quotes, simulate_quotes, filter_inbox_tab, open_lead_chat, toggle_whatsapp_settings, filter_inventory, open_restock_modal, refresh_stock, filter_jobs, inspect_job, filter_approvals_tab, filter_audit_tab, filter_shop_category, open_product_enquiry, listen_briefing.",
        },
        route: {
          type: "STRING",
          description: "Optional page route where this button lives.",
        },
        target: {
          type: "STRING",
          description: "Supplier name, customer name, material name, product name, or job code.",
        },
        tab: {
          type: "STRING",
          description: "Tab name (e.g. replied, pending, confirmed, history, all, whatsapp, audit).",
        },
        category: {
          type: "STRING",
          description: "Category filter name.",
        },
        clear: {
          type: "BOOLEAN",
          description: "Set true to clear filters.",
        },
        close: {
          type: "BOOLEAN",
          description: "Set true to close drawer/modal.",
        },
      },
      required: ["action"],
    },
  },
  {
    name: "propose_confirm_order",
    description:
      "Propose confirming an open customer enquiry/order. Creates a pending_action requiring explicit user confirmation before closing the sale, planning BOM, and raising shortage PR/RFQ.",
    behavior: "BLOCKING",
    parameters: {
      type: "OBJECT",
      properties: {
        customer: {
          type: "STRING",
          description: "Customer name (e.g., Shyamalan, Aarav).",
        },
        enquiry_code: {
          type: "STRING",
          description: "Enquiry code (e.g., ENQ-101).",
        },
        enquiry_id: {
          type: "STRING",
          description: "Enquiry ID.",
        },
      },
    },
  },
  {
    name: "propose_send_rfq",
    description:
      "Propose broadcasting an RFQ to matching material suppliers via WhatsApp. Creates a pending_action requiring explicit user confirmation.",
    behavior: "BLOCKING",
    parameters: {
      type: "OBJECT",
      properties: {
        rfq_number: {
          type: "STRING",
          description: "RFQ number (e.g., RFQ-2026-401).",
        },
        job_code: {
          type: "STRING",
          description: "Job code associated with the RFQ (e.g., JOB-201).",
        },
        rfq_id: {
          type: "STRING",
          description: "RFQ ID.",
        },
      },
    },
  },
  {
    name: "propose_approve_supplier",
    description:
      "Propose approving a supplier quotation to draft a Purchase Order. Creates a pending_action requiring explicit user confirmation.",
    behavior: "BLOCKING",
    parameters: {
      type: "OBJECT",
      properties: {
        supplier: {
          type: "STRING",
          description: "Supplier name (e.g., Woodland Timber, Konkan Timbers).",
        },
        rfq_number: {
          type: "STRING",
          description: "Optional RFQ number.",
        },
      },
    },
  },
  {
    name: "propose_issue_po",
    description:
      "Propose issuing and dispatching a drafted/pending Purchase Order to the supplier via WhatsApp. Creates a pending_action requiring explicit user confirmation.",
    behavior: "BLOCKING",
    parameters: {
      type: "OBJECT",
      properties: {
        po_number: {
          type: "STRING",
          description: "PO number (e.g., PO-2026-501).",
        },
        job_code: {
          type: "STRING",
          description: "Job code.",
        },
        supplier: {
          type: "STRING",
          description: "Supplier name.",
        },
      },
    },
  },
  {
    name: "confirm",
    description:
      "Execute the latest unexpired pending_action ONLY AFTER the user explicitly says yes, confirm, ஆமா, or சரி.",
    behavior: "BLOCKING",
    parameters: {
      type: "OBJECT",
      properties: {
        user_confirmation: {
          type: "STRING",
          description:
            "The exact affirmative phrase spoken by the user (e.g., 'yes', 'confirm', 'ஆமா', 'சரி').",
        },
        pending_action_id: {
          type: "STRING",
          description: "Optional pending_action ID if known.",
        },
      },
      required: ["user_confirmation"],
    },
  },
  {
    name: "cancel",
    description:
      "Cancel and discard the latest active pending_action when the user says no, cancel, or வேண்டாம்.",
    behavior: "BLOCKING",
    parameters: {
      type: "OBJECT",
      properties: {
        pending_action_id: {
          type: "STRING",
          description: "Optional pending_action ID to cancel.",
        },
      },
    },
  },
] as const;
