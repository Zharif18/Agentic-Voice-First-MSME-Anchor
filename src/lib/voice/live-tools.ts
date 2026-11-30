import crypto from "node:crypto";
import { z } from "zod";
import { processApprovalDecision } from "@/lib/agents/approval-agent";
import { executeCloseSaleChain } from "@/lib/agents/close-sale";
import {
  dispatchApprovedPo,
  dispatchApprovedRfq,
  draftPoFromSelectedSupplier,
} from "@/lib/agents/procurement-agent";
import { getActiveBusinessId, getState } from "@/lib/db/store";
import { recordAuditEvent } from "@/lib/domain/audit";
import {
  ALL_LIVE_TOOL_NAMES,
  GEMINI_LIVE_SYSTEM_INSTRUCTION,
  GEMINI_LIVE_TOOL_DECLARATIONS,
  LIVE_CONTROL_TOOLS,
  LIVE_PROPOSE_TOOLS,
  LIVE_READ_TOOLS,
  type LiveToolName,
  type LiveUiEvent,
  type ProposeActionType,
} from "@/lib/voice/live-schema";
import type { PlatformUiActionName } from "@/lib/voice/ui-actions";

export {
  ALL_LIVE_TOOL_NAMES,
  GEMINI_LIVE_SYSTEM_INSTRUCTION,
  GEMINI_LIVE_TOOL_DECLARATIONS,
  LIVE_CONTROL_TOOLS,
  LIVE_PROPOSE_TOOLS,
  LIVE_READ_TOOLS,
  type LiveToolName,
  type LiveUiEvent,
  type ProposeActionType,
};

export interface PendingActionRecord {
  id: string;
  sessionKey: string;
  businessId: string;
  action: ProposeActionType;
  targetId: string;
  targetLabel: string;
  summary: string;
  valueInr?: number;
  quantity?: number;
  payload: Record<string, unknown>;
  idempotencyKey: string;
  status: "pending" | "executed" | "cancelled" | "expired";
  createdAt: number;
  expiresAt: number;
  executedAt?: number;
}

export interface LiveToolExecutionResponse {
  ok: boolean;
  tool: LiveToolName;
  result: Record<string, unknown>;
  uiEvent?: LiveUiEvent;
}

interface PendingStoreGlobal {
  actions: PendingActionRecord[];
  consumedIdempotencyKeys: Set<string>;
}

const g = globalThis as unknown as {
  __smeAnchorVoicePendingStore?: PendingStoreGlobal;
};

function getPendingStore(): PendingStoreGlobal {
  if (!g.__smeAnchorVoicePendingStore) {
    g.__smeAnchorVoicePendingStore = {
      actions: [],
      consumedIdempotencyKeys: new Set<string>(),
    };
  }
  return g.__smeAnchorVoicePendingStore;
}

export function resetPendingVoiceActions(): void {
  g.__smeAnchorVoicePendingStore = {
    actions: [],
    consumedIdempotencyKeys: new Set<string>(),
  };
}

export function getPendingVoiceActions(sessionKey?: string): PendingActionRecord[] {
  const store = getPendingStore();
  if (!sessionKey) return [...store.actions];
  return store.actions.filter((a) => a.sessionKey === sessionKey);
}

const DEFAULT_PENDING_TTL_MS = 120_000; // 2 minutes

const CONFIRMATION_PHRASE_REGEX =
  /\b(yes|confirm|confirmed|ok|okay|sure|proceed|approve|approved|aama|aam|sari)\b|ஆமா|ஆம்|சரி/i;

export function isValidConfirmationPhrase(phrase: string | undefined | null): boolean {
  if (!phrase || typeof phrase !== "string") return false;
  return CONFIRMATION_PHRASE_REGEX.test(phrase.trim());
}

const ToolArgsSchemas = {
  get_leads: z.object({
    status: z.string().optional(),
    limit: z.number().int().positive().max(50).optional(),
  }),
  get_inventory: z.object({
    material: z.string().optional(),
    shortages_only: z.boolean().optional(),
  }),
  get_rfq_status: z.object({
    rfq_number: z.string().optional(),
  }),
  compare_quotes: z.object({
    rfq_number: z.string().optional(),
    rfq_id: z.string().optional(),
  }),
  get_job_status: z.object({
    job_code: z.string().optional(),
  }),
  get_briefing: z.object({}),
  navigate_page: z.object({
    route: z.enum([
      "/",
      "/shop",
      "/inbox",
      "/inventory",
      "/procurement",
      "/jobs",
      "/approvals",
      "/suppliers",
      "/audit",
      "/voice-test",
    ]),
  }),
  trigger_ui_action: z.object({
    action: z.enum([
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
    ]),
    route: z.string().optional(),
    target: z.string().optional(),
    tab: z.string().optional(),
    category: z.string().optional(),
    search: z.string().optional(),
    clear: z.boolean().optional(),
    close: z.boolean().optional(),
  }),
  propose_confirm_order: z.object({
    customer: z.string().optional(),
    enquiry_code: z.string().optional(),
    enquiry_id: z.string().optional(),
  }),
  propose_send_rfq: z.object({
    rfq_number: z.string().optional(),
    job_code: z.string().optional(),
    rfq_id: z.string().optional(),
  }),
  propose_approve_supplier: z.object({
    supplier: z.string().optional(),
    rfq_number: z.string().optional(),
  }),
  propose_issue_po: z.object({
    po_number: z.string().optional(),
    job_code: z.string().optional(),
    supplier: z.string().optional(),
  }),
  confirm: z.object({
    user_confirmation: z.string().optional(),
    pending_action_id: z.string().optional(),
  }),
  cancel: z.object({
    pending_action_id: z.string().optional(),
  }),
};

export const VoiceToolCallSchema = z.object({
  name: z.enum(ALL_LIVE_TOOL_NAMES),
  args: z.record(z.unknown()).default({}),
});

async function createPendingAction(params: {
  sessionKey: string;
  businessId: string;
  action: ProposeActionType;
  targetId: string;
  targetLabel: string;
  summary: string;
  valueInr?: number;
  quantity?: number;
  payload: Record<string, unknown>;
  ttlMs?: number;
}): Promise<PendingActionRecord> {
  const store = getPendingStore();
  const now = Date.now();
  const ttlMs = params.ttlMs ?? DEFAULT_PENDING_TTL_MS;
  const id = `pa-${crypto.randomUUID()}`;
  const idempotencyKey = `${params.action}:${params.targetId}:${crypto
    .createHash("sha256")
    .update(`${params.sessionKey}:${params.action}:${params.targetId}:${now}:${id}`)
    .digest("hex")
    .slice(0, 12)}`;

  // Supersede any older still-pending actions for the same session so "latest pending_action" is unambiguous
  for (const prev of store.actions) {
    if (prev.sessionKey === params.sessionKey && prev.status === "pending") {
      prev.status = "cancelled";
    }
  }

  const record: PendingActionRecord = {
    id,
    sessionKey: params.sessionKey,
    businessId: params.businessId,
    action: params.action,
    targetId: params.targetId,
    targetLabel: params.targetLabel,
    summary: params.summary,
    valueInr: params.valueInr,
    quantity: params.quantity,
    payload: params.payload,
    idempotencyKey,
    status: "pending",
    createdAt: now,
    expiresAt: now + ttlMs,
  };

  store.actions.push(record);

  await recordAuditEvent({
    businessId: params.businessId,
    actorType: "owner",
    actorId: params.sessionKey,
    action: "voice_pending_action_created",
    entityType: "voice_pending_actions",
    entityId: record.id,
    details: {
      pending_action_id: record.id,
      proposed_action: record.action,
      target_id: record.targetId,
      target_label: record.targetLabel,
      idempotency_key: record.idempotencyKey,
      expires_at: new Date(record.expiresAt).toISOString(),
    },
  });

  return record;
}

export async function executeLiveVoiceTool(params: {
  name: string;
  args?: Record<string, unknown>;
  sessionKey: string;
  businessId?: string;
  pendingTtlMs?: number;
}): Promise<LiveToolExecutionResponse> {
  const nameParsed = z.enum(ALL_LIVE_TOOL_NAMES).safeParse(params.name);
  if (!nameParsed.success) {
    throw new Error(
      `Unsupported or forbidden voice tool "${params.name}". Write actions must go through propose_* and confirm.`
    );
  }

  const toolName = nameParsed.data;
  const rawArgs = params.args ?? {};
  const argsParsed = ToolArgsSchemas[toolName].safeParse(rawArgs);
  if (!argsParsed.success) {
    throw new Error(`Invalid arguments for tool ${toolName}: ${argsParsed.error.message}`);
  }

  const state = await getState();
  const businessId = params.businessId ?? state.businesses[0]?.id ?? (await getActiveBusinessId());

  // =========================================================================
  // READ TOOLS (Database-backed, zero mutations, open matching UI card)
  // =========================================================================
  if (toolName === "get_leads") {
    const { status, limit } = argsParsed.data as z.infer<typeof ToolArgsSchemas.get_leads>;
    const priorityOrder: Record<string, number> = {
      awaiting_owner_followup: 0,
      awaiting_owner_review: 1,
      negotiation: 2,
      quotation_sent: 3,
      qualifying: 4,
      enquiry_received: 5,
      order_confirmed: 6,
      cancelled: 7,
    };

    const rows = state.enquiries
      .filter((e) => e.business_id === businessId)
      .filter((e) => (status ? e.status === status : e.status !== "cancelled"))
      .sort((a, b) => (priorityOrder[a.status] ?? 9) - (priorityOrder[b.status] ?? 9))
      .slice(0, limit ?? 10)
      .map((e) => {
        const cust = state.customers.find((c) => c.id === e.customer_id);
        return {
          id: e.id,
          enquiry_code: e.enquiry_code,
          customer_name: cust?.name ?? "Customer",
          phone: cust?.whatsapp_phone ?? null,
          city: e.delivery_location ?? cust?.city ?? null,
          product_name: e.product_name ?? null,
          quantity: e.quantity ?? null,
          finish: e.finish ?? null,
          deadline: e.deadline ?? null,
          estimated_quote_inr: e.estimated_quote_inr ?? null,
          status: e.status,
        };
      });

    const awaitingFollowupCount = state.enquiries.filter(
      (e) => e.business_id === businessId && e.status === "awaiting_owner_followup"
    ).length;

    const payload = {
      totalLeads: rows.length,
      awaitingFollowupCount,
      leads: rows,
    };

    return {
      ok: true,
      tool: toolName,
      result: payload,
      uiEvent: {
        type: "open_card",
        card: "leads",
        title: "Customer Leads Inbox",
        data: payload,
      },
    };
  }

  if (toolName === "get_inventory") {
    const { material, shortages_only } = argsParsed.data as z.infer<typeof ToolArgsSchemas.get_inventory>;
    const filterTerm = material?.toLowerCase().trim();

    const items = state.inventory_items
      .filter((inv) => inv.business_id === businessId)
      .map((inv) => {
        const mat = state.materials.find((m) => m.id === inv.material_id);
        const availableAtpQty = Math.max(0, inv.on_hand_qty - inv.reserved_qty);
        const reorderLevel = mat?.reorder_level ?? 0;
        const isBelowReorder = availableAtpQty <= reorderLevel;
        return {
          material_id: inv.material_id,
          code: mat?.code ?? "",
          name: mat?.name ?? "Material",
          unit: mat?.unit ?? "unit",
          on_hand_qty: inv.on_hand_qty,
          reserved_qty: inv.reserved_qty,
          available_atp_qty: availableAtpQty,
          incoming_qty: inv.incoming_qty,
          reorder_level: reorderLevel,
          is_below_reorder: isBelowReorder,
          warehouse_location: inv.warehouse_location,
        };
      })
      .filter((item) => {
        if (filterTerm) {
          const hit =
            item.name.toLowerCase().includes(filterTerm) ||
            item.code.toLowerCase().includes(filterTerm);
          if (!hit) return false;
        }
        if (shortages_only && !item.is_below_reorder) return false;
        return true;
      });

    const payload = {
      totalItems: items.length,
      lowStockCount: items.filter((i) => i.is_below_reorder).length,
      items,
    };

    return {
      ok: true,
      tool: toolName,
      result: payload,
      uiEvent: {
        type: "open_card",
        card: "inventory",
        title: "Inventory & ATP Stock",
        data: payload,
      },
    };
  }

  if (toolName === "get_rfq_status") {
    const { rfq_number } = argsParsed.data as z.infer<typeof ToolArgsSchemas.get_rfq_status>;
    const rfqFilter = rfq_number?.toLowerCase().trim();

    const rfqs = state.rfqs
      .filter((r) => r.business_id === businessId)
      .filter((r) => (!rfqFilter ? true : r.rfq_number.toLowerCase().includes(rfqFilter)))
      .map((r) => {
        const recs = state.rfq_recipients.filter((rr) => rr.rfq_id === r.id);
        const quotes = state.supplier_quotations.filter((q) => q.rfq_id === r.id);
        const job = state.jobs.find((j) => j.id === r.job_id);
        return {
          id: r.id,
          rfq_number: r.rfq_number,
          title: r.title,
          status: r.status,
          job_code: job?.job_code ?? null,
          recipient_count: recs.length,
          dispatched_count: recs.filter((rr) => rr.dispatch_status !== "pending").length,
          quoted_count: quotes.length,
          quote_deadline: r.quote_deadline,
        };
      });

    const payload = {
      totalRfqs: rfqs.length,
      rfqs,
    };

    return {
      ok: true,
      tool: toolName,
      result: payload,
      uiEvent: {
        type: "open_card",
        card: "rfq_status",
        title: "RFQ Dispatch & Responses",
        data: payload,
      },
    };
  }

  if (toolName === "compare_quotes") {
    const { rfq_number, rfq_id } = argsParsed.data as z.infer<typeof ToolArgsSchemas.compare_quotes>;
    const targetRfq = rfq_id
      ? state.rfqs.find((r) => r.id === rfq_id)
      : rfq_number
      ? state.rfqs.find((r) => r.rfq_number.toLowerCase().includes(rfq_number.toLowerCase()))
      : [...state.rfqs]
          .reverse()
          .find((r) => state.supplier_quotations.some((q) => q.rfq_id === r.id)) ??
        state.rfqs[state.rfqs.length - 1];

    const comparison = targetRfq
      ? [...state.quotation_comparisons].reverse().find((c) => c.rfq_id === targetRfq.id)
      : [...state.quotation_comparisons].reverse()[0];

    const quotes = targetRfq
      ? state.supplier_quotations
          .filter((q) => q.rfq_id === targetRfq.id)
          .map((q) => {
            const sup = state.suppliers.find((s) => s.id === q.supplier_id);
            const score = comparison
              ? state.supplier_scores.find(
                  (sc) => sc.comparison_id === comparison.id && sc.quotation_id === q.id
                )
              : undefined;
            return {
              quotation_id: q.id,
              supplier_id: q.supplier_id,
              supplier_name: sup?.name ?? "Supplier",
              total_landed_inr: q.total_landed_inr,
              lead_time_days: q.lead_time_days,
              reliability_score: sup?.reliability_score ?? null,
              rank: score?.rank ?? null,
              weighted_score: score?.total_weighted_score ?? null,
              recommended: comparison?.recommended_supplier_id === q.supplier_id || score?.rank === 1,
              status: q.status,
            };
          })
          .sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99) || a.total_landed_inr - b.total_landed_inr)
      : [];

    const payload = {
      rfq_id: targetRfq?.id ?? null,
      rfq_number: targetRfq?.rfq_number ?? null,
      rfq_title: targetRfq?.title ?? null,
      quote_count: quotes.length,
      recommended_supplier: quotes.find((q) => q.recommended)?.supplier_name ?? quotes[0]?.supplier_name ?? null,
      quotes,
    };

    return {
      ok: true,
      tool: toolName,
      result: payload,
      uiEvent: {
        type: "open_card",
        card: "quote_comparison",
        title: `Quote Comparison${targetRfq ? ` • ${targetRfq.rfq_number}` : ""}`,
        data: payload,
      },
    };
  }

  if (toolName === "get_job_status") {
    const { job_code } = argsParsed.data as z.infer<typeof ToolArgsSchemas.get_job_status>;
    const filterCode = job_code?.toLowerCase().trim();

    const jobs = state.jobs
      .filter((j) => j.business_id === businessId)
      .filter((j) =>
        !filterCode
          ? true
          : j.job_code.toLowerCase().includes(filterCode) || j.title.toLowerCase().includes(filterCode)
      )
      .map((j) => {
        const cust = state.customers.find((c) => c.id === j.customer_id);
        const shortages = state.job_materials.filter(
          (jm) => jm.job_id === j.id && jm.shortage_qty > 0
        );
        const pos = state.purchase_orders.filter((p) => p.job_id === j.id);
        return {
          id: j.id,
          job_code: j.job_code,
          title: j.title,
          customer_name: cust?.name ?? "Customer",
          quantity: j.quantity,
          status: j.status,
          agreed_price_inr: j.agreed_price_inr ?? null,
          target_delivery_date: j.target_delivery_date ?? null,
          shortage_lines: shortages.length,
          po_count: pos.length,
        };
      });

    const payload = {
      totalJobs: jobs.length,
      jobs,
    };

    return {
      ok: true,
      tool: toolName,
      result: payload,
      uiEvent: {
        type: "open_card",
        card: "job_status",
        title: "Production Jobs & BOM",
        data: payload,
      },
    };
  }

  if (toolName === "get_briefing") {
    const pendingApprovals = state.approvals.filter(
      (a) => a.business_id === businessId && a.status === "pending"
    );
    const awaitingFollowupLeads = state.enquiries.filter(
      (e) => e.business_id === businessId && e.status === "awaiting_owner_followup"
    );
    const shortages = state.inventory_items.filter((inv) => {
      const mat = state.materials.find((m) => m.id === inv.material_id);
      const atp = Math.max(0, inv.on_hand_qty - inv.reserved_qty);
      return inv.business_id === businessId && atp <= (mat?.reorder_level ?? 0);
    });
    const activeRfqs = state.rfqs.filter(
      (r) => r.business_id === businessId && r.status !== "closed"
    );
    const receivedQuotes = state.supplier_quotations.filter((q) => q.business_id === businessId);
    const pendingPos = state.purchase_orders.filter(
      (p) => p.business_id === businessId && p.status === "pending_approval"
    );

    const payload = {
      business_name: state.businesses.find((b) => b.id === businessId)?.name ?? "TeakCraft",
      pending_approvals_count: pendingApprovals.length,
      pending_approval_titles: pendingApprovals.slice(0, 5).map((a) => a.title),
      leads_ready_for_followup: awaitingFollowupLeads.length,
      low_stock_materials_count: shortages.length,
      active_rfqs_count: activeRfqs.length,
      total_quotes_received: receivedQuotes.length,
      pending_pos_count: pendingPos.length,
      active_jobs_count: state.jobs.filter((j) => j.business_id === businessId && j.status !== "completed" && j.status !== "cancelled").length,
    };

    return {
      ok: true,
      tool: toolName,
      result: payload,
      uiEvent: {
        type: "open_card",
        card: "briefing",
        title: "While You Were Away Briefing",
        data: payload,
      },
    };
  }

  if (toolName === "navigate_page") {
    const { route } = argsParsed.data as z.infer<typeof ToolArgsSchemas.navigate_page>;
    return {
      ok: true,
      tool: toolName,
      result: { navigated: true, route },
      uiEvent: {
        type: "navigate",
        route,
      },
    };
  }

  if (toolName === "trigger_ui_action") {
    const data = argsParsed.data as z.infer<typeof ToolArgsSchemas.trigger_ui_action>;
    const actionName = data.action as PlatformUiActionName;
    const defaultRoutes: Record<PlatformUiActionName, string> = {
      filter_supplier_chat: "/procurement",
      refresh_quotes: "/procurement",
      simulate_quotes: "/procurement",
      filter_inbox_tab: "/inbox",
      open_lead_chat: "/inbox",
      toggle_whatsapp_settings: "/inbox",
      filter_inventory: "/inventory",
      open_restock_modal: "/inventory",
      refresh_stock: "/inventory",
      filter_jobs: "/jobs",
      inspect_job: "/jobs",
      filter_approvals_tab: "/approvals",
      filter_audit_tab: "/audit",
      filter_shop_category: "/shop",
      open_product_enquiry: "/shop",
      listen_briefing: "/",
    };
    const route = data.route ?? defaultRoutes[actionName];
    return {
      ok: true,
      tool: toolName,
      result: { triggered: true, action: actionName, route, target: data.target },
      uiEvent: {
        type: "ui_action",
        payload: {
          action: actionName,
          route,
          target: data.target,
          tab: data.tab,
          category: data.category,
          search: data.search,
          clear: data.clear,
          close: data.close,
        },
      },
    };
  }

  // =========================================================================
  // WRITE PROPOSAL TOOLS (Create pending_action ONLY — NEVER mutate business state)
  // =========================================================================
  if (toolName === "propose_confirm_order") {
    const { customer, enquiry_code, enquiry_id } = argsParsed.data as z.infer<
      typeof ToolArgsSchemas.propose_confirm_order
    >;
    const openEnquiries = state.enquiries.filter(
      (e) =>
        e.business_id === businessId &&
        e.status !== "order_confirmed" &&
        e.status !== "cancelled"
    );

    let matched = openEnquiries.find((e) => {
      if (enquiry_id && e.id === enquiry_id) return true;
      if (enquiry_code && e.enquiry_code.toLowerCase() === enquiry_code.toLowerCase()) return true;
      if (customer) {
        const c = state.customers.find((cust) => cust.id === e.customer_id);
        if (c && c.name.toLowerCase().includes(customer.toLowerCase())) return true;
      }
      return false;
    });

    if (!matched && !customer && !enquiry_code && !enquiry_id && openEnquiries.length === 1) {
      matched = openEnquiries[0];
    }

    if (!matched) {
      return {
        ok: false,
        tool: toolName,
        result: {
          found: false,
          ambiguous: openEnquiries.length > 1,
          candidates: openEnquiries.slice(0, 5).map((e) => {
            const c = state.customers.find((cust) => cust.id === e.customer_id);
            return {
              enquiry_code: e.enquiry_code,
              customer_name: c?.name ?? "Customer",
              product_name: e.product_name,
              quantity: e.quantity,
            };
          }),
          message:
            customer || enquiry_code
              ? `No open enquiry found matching "${customer ?? enquiry_code}".`
              : "Please specify which customer's order you want to confirm.",
        },
      };
    }

    const cust = state.customers.find((c) => c.id === matched.customer_id);
    const label = `${cust?.name ?? "Customer"} • ${matched.enquiry_code}`;
    const summary = `Confirm order for ${cust?.name ?? "Customer"} (${matched.enquiry_code}): ${
      matched.quantity ?? 1
    } x ${matched.product_name ?? "Modular Furniture"}${
      matched.estimated_quote_inr
        ? ` valued at INR ${matched.estimated_quote_inr.toLocaleString("en-IN")}`
        : ""
    }.`;

    const pa = await createPendingAction({
      sessionKey: params.sessionKey,
      businessId,
      action: "confirm_order",
      targetId: matched.id,
      targetLabel: label,
      summary,
      valueInr: matched.estimated_quote_inr ?? undefined,
      quantity: matched.quantity ?? undefined,
      payload: {
        enquiryId: matched.id,
        enquiryCode: matched.enquiry_code,
        customerName: cust?.name ?? "Customer",
      },
      ttlMs: params.pendingTtlMs,
    });

    return {
      ok: true,
      tool: toolName,
      result: {
        pending_action_id: pa.id,
        idempotency_key: pa.idempotencyKey,
        expires_at: new Date(pa.expiresAt).toISOString(),
        summary: pa.summary,
        requires_confirmation: true,
      },
      uiEvent: {
        type: "pending_action",
        pendingAction: {
          id: pa.id,
          action: pa.action,
          targetLabel: pa.targetLabel,
          summary: pa.summary,
          valueInr: pa.valueInr,
          quantity: pa.quantity,
          expiresAt: pa.expiresAt,
          idempotencyKey: pa.idempotencyKey,
        },
      },
    };
  }

  if (toolName === "propose_send_rfq") {
    const { rfq_number, job_code, rfq_id } = argsParsed.data as z.infer<
      typeof ToolArgsSchemas.propose_send_rfq
    >;
    const candidateRfqs = state.rfqs.filter(
      (r) => r.business_id === businessId && r.status !== "closed"
    );

    let matchedRfq = candidateRfqs.find((r) => {
      if (rfq_id && r.id === rfq_id) return true;
      if (rfq_number && r.rfq_number.toLowerCase().includes(rfq_number.toLowerCase())) return true;
      if (job_code) {
        const job = state.jobs.find((j) => j.id === r.job_id);
        if (job && job.job_code.toLowerCase().includes(job_code.toLowerCase())) return true;
      }
      return false;
    });

    if (!matchedRfq && !rfq_id && !rfq_number && !job_code && candidateRfqs.length === 1) {
      matchedRfq = candidateRfqs[0];
    }

    if (!matchedRfq) {
      return {
        ok: false,
        tool: toolName,
        result: {
          found: false,
          candidates: candidateRfqs.slice(0, 5).map((r) => ({
            rfq_number: r.rfq_number,
            title: r.title,
            status: r.status,
          })),
          message: "No matching open RFQ found. Please specify the RFQ number or job code.",
        },
      };
    }

    const recipientsCount = state.rfq_recipients.filter((rr) => rr.rfq_id === matchedRfq.id).length;
    const summary = `Broadcast ${matchedRfq.rfq_number} (${matchedRfq.title}) to ${recipientsCount} material supplier(s) on WhatsApp.`;

    const pa = await createPendingAction({
      sessionKey: params.sessionKey,
      businessId,
      action: "send_rfq",
      targetId: matchedRfq.id,
      targetLabel: matchedRfq.rfq_number,
      summary,
      quantity: recipientsCount,
      payload: {
        rfqId: matchedRfq.id,
        rfqNumber: matchedRfq.rfq_number,
      },
      ttlMs: params.pendingTtlMs,
    });

    return {
      ok: true,
      tool: toolName,
      result: {
        pending_action_id: pa.id,
        idempotency_key: pa.idempotencyKey,
        expires_at: new Date(pa.expiresAt).toISOString(),
        summary: pa.summary,
        requires_confirmation: true,
      },
      uiEvent: {
        type: "pending_action",
        pendingAction: {
          id: pa.id,
          action: pa.action,
          targetLabel: pa.targetLabel,
          summary: pa.summary,
          quantity: pa.quantity,
          expiresAt: pa.expiresAt,
          idempotencyKey: pa.idempotencyKey,
        },
      },
    };
  }

  if (toolName === "propose_approve_supplier") {
    const { supplier, rfq_number } = argsParsed.data as z.infer<
      typeof ToolArgsSchemas.propose_approve_supplier
    >;

    const pendingSelectionApp = state.approvals.find(
      (a) =>
        a.business_id === businessId &&
        a.approval_type === "supplier_selection" &&
        a.status === "pending" &&
        (!supplier || a.title.toLowerCase().includes(supplier.toLowerCase()))
    );

    let rfqId = pendingSelectionApp?.payload?.rfq_id as string | undefined;
    let supplierId = pendingSelectionApp?.payload?.supplier_id as string | undefined;
    let quotationId = pendingSelectionApp?.payload?.quotation_id as string | undefined;

    if (!quotationId) {
      const targetRfq = rfq_number
        ? state.rfqs.find((r) => r.rfq_number.toLowerCase().includes(rfq_number.toLowerCase()))
        : undefined;
      const matchingQuotes = state.supplier_quotations.filter((q) => {
        if (q.business_id !== businessId) return false;
        if (targetRfq && q.rfq_id !== targetRfq.id) return false;
        if (supplier) {
          const sup = state.suppliers.find((s) => s.id === q.supplier_id);
          return Boolean(sup && sup.name.toLowerCase().includes(supplier.toLowerCase()));
        }
        return false;
      });
      if (matchingQuotes.length > 0) {
        const q = matchingQuotes[0];
        rfqId = q.rfq_id;
        supplierId = q.supplier_id;
        quotationId = q.id;
      }
    }

    if (!quotationId || !rfqId || !supplierId) {
      return {
        ok: false,
        tool: toolName,
        result: {
          found: false,
          message: supplier
            ? `No quotation found from supplier "${supplier}".`
            : "Please specify which supplier quotation you want to approve.",
        },
      };
    }

    const sup = state.suppliers.find((s) => s.id === supplierId);
    const quote = state.supplier_quotations.find((q) => q.id === quotationId);
    const rfq = state.rfqs.find((r) => r.id === rfqId);
    const summary = `Approve supplier ${sup?.name ?? "Supplier"} for ${
      rfq?.rfq_number ?? "RFQ"
    } at INR ${quote?.total_landed_inr?.toLocaleString("en-IN") ?? "—"} and draft Purchase Order.`;

    const pa = await createPendingAction({
      sessionKey: params.sessionKey,
      businessId,
      action: "approve_supplier",
      targetId: quotationId,
      targetLabel: `${sup?.name ?? "Supplier"} • ${rfq?.rfq_number ?? "RFQ"}`,
      summary,
      valueInr: quote?.total_landed_inr,
      payload: {
        approvalId: pendingSelectionApp?.id ?? null,
        rfqId,
        supplierId,
        quotationId,
      },
      ttlMs: params.pendingTtlMs,
    });

    return {
      ok: true,
      tool: toolName,
      result: {
        pending_action_id: pa.id,
        idempotency_key: pa.idempotencyKey,
        expires_at: new Date(pa.expiresAt).toISOString(),
        summary: pa.summary,
        requires_confirmation: true,
      },
      uiEvent: {
        type: "pending_action",
        pendingAction: {
          id: pa.id,
          action: pa.action,
          targetLabel: pa.targetLabel,
          summary: pa.summary,
          valueInr: pa.valueInr,
          expiresAt: pa.expiresAt,
          idempotencyKey: pa.idempotencyKey,
        },
      },
    };
  }

  if (toolName === "propose_issue_po") {
    const { po_number, job_code, supplier } = argsParsed.data as z.infer<
      typeof ToolArgsSchemas.propose_issue_po
    >;
    const candidatePos = state.purchase_orders.filter(
      (p) =>
        p.business_id === businessId &&
        (p.status === "pending_approval" || p.status === "draft")
    );

    let matchedPo = candidatePos.find((p) => {
      if (po_number && p.po_number.toLowerCase().includes(po_number.toLowerCase())) return true;
      if (job_code) {
        const job = state.jobs.find((j) => j.id === p.job_id);
        if (job && job.job_code.toLowerCase().includes(job_code.toLowerCase())) return true;
      }
      if (supplier) {
        const sup = state.suppliers.find((s) => s.id === p.supplier_id);
        if (sup && sup.name.toLowerCase().includes(supplier.toLowerCase())) return true;
      }
      return false;
    });

    if (!matchedPo && !po_number && !job_code && !supplier && candidatePos.length === 1) {
      matchedPo = candidatePos[0];
    }

    if (!matchedPo) {
      return {
        ok: false,
        tool: toolName,
        result: {
          found: false,
          candidates: candidatePos.map((p) => ({
            po_number: p.po_number,
            total_inr: p.total_inr,
            status: p.status,
          })),
          message: "No pending Purchase Order found matching those details.",
        },
      };
    }

    const sup = state.suppliers.find((s) => s.id === matchedPo.supplier_id);
    const poApproval = state.approvals.find(
      (a) =>
        a.entity_id === matchedPo.id &&
        a.approval_type === "purchase_order" &&
        a.status === "pending"
    );
    const summary = `Issue ${matchedPo.po_number} to ${sup?.name ?? "Supplier"} for INR ${matchedPo.total_inr.toLocaleString("en-IN")} via WhatsApp.`;

    const pa = await createPendingAction({
      sessionKey: params.sessionKey,
      businessId,
      action: "issue_po",
      targetId: matchedPo.id,
      targetLabel: `${matchedPo.po_number} • ${sup?.name ?? "Supplier"}`,
      summary,
      valueInr: matchedPo.total_inr,
      payload: {
        poId: matchedPo.id,
        poNumber: matchedPo.po_number,
        approvalId: poApproval?.id ?? null,
      },
      ttlMs: params.pendingTtlMs,
    });

    return {
      ok: true,
      tool: toolName,
      result: {
        pending_action_id: pa.id,
        idempotency_key: pa.idempotencyKey,
        expires_at: new Date(pa.expiresAt).toISOString(),
        summary: pa.summary,
        requires_confirmation: true,
      },
      uiEvent: {
        type: "pending_action",
        pendingAction: {
          id: pa.id,
          action: pa.action,
          targetLabel: pa.targetLabel,
          summary: pa.summary,
          valueInr: pa.valueInr,
          expiresAt: pa.expiresAt,
          idempotencyKey: pa.idempotencyKey,
        },
      },
    };
  }

  // =========================================================================
  // CONFIRM & CANCEL TOOLS
  // =========================================================================
  if (toolName === "confirm") {
    const { user_confirmation, pending_action_id } = argsParsed.data as z.infer<
      typeof ToolArgsSchemas.confirm
    >;

    if (!isValidConfirmationPhrase(user_confirmation)) {
      return {
        ok: false,
        tool: toolName,
        result: {
          executed: false,
          reason: "confirmation_phrase_required",
          message:
            "Explicit verbal confirmation (yes, confirm, ஆமா, or சரி) is required before executing.",
        },
      };
    }

    const store = getPendingStore();
    const candidate = pending_action_id
      ? store.actions.find(
          (a) => a.id === pending_action_id && a.sessionKey === params.sessionKey
        )
      : [...store.actions]
          .reverse()
          .find((a) => a.sessionKey === params.sessionKey && a.status === "pending");

    if (!candidate) {
      return {
        ok: false,
        tool: toolName,
        result: {
          executed: false,
          reason: "no_pending_action",
          message: "No active pending action to confirm.",
        },
      };
    }

    // Duplicate / idempotency guard (in-memory + persisted audit_events)
    const alreadyInAudit = state.audit_events.some(
      (evt) =>
        evt.action === "voice_pending_action_confirmed" &&
        (evt.details as Record<string, unknown>)?.idempotency_key === candidate.idempotencyKey
    );

    if (
      candidate.status === "executed" ||
      store.consumedIdempotencyKeys.has(candidate.idempotencyKey) ||
      alreadyInAudit
    ) {
      return {
        ok: false,
        tool: toolName,
        result: {
          executed: false,
          duplicate: true,
          reason: "duplicate_confirm",
          message: `Action ${candidate.targetLabel} was already confirmed earlier (idempotent no-op).`,
        },
      };
    }

    if (candidate.status === "cancelled") {
      return {
        ok: false,
        tool: toolName,
        result: {
          executed: false,
          reason: "pending_action_cancelled",
          message: "This pending action was cancelled.",
        },
      };
    }

    if (candidate.status === "expired" || Date.now() > candidate.expiresAt) {
      candidate.status = "expired";
      return {
        ok: false,
        tool: toolName,
        result: {
          executed: false,
          reason: "pending_action_expired",
          message: "Confirmation window expired. Please propose the action again.",
        },
        uiEvent: { type: "clear_pending_action", reason: "expired" },
      };
    }

    // Lock idempotency BEFORE side effect execution
    candidate.status = "executed";
    candidate.executedAt = Date.now();
    store.consumedIdempotencyKeys.add(candidate.idempotencyKey);

    let executionSummary = "";
    let executionDetails: Record<string, unknown> = {};

    if (candidate.action === "confirm_order") {
      const enquiryId = candidate.payload.enquiryId as string;
      const res = await executeCloseSaleChain({
        businessId: candidate.businessId,
        enquiryId,
        channel: "dashboard",
        notes: `Confirmed via Gemini Live voice ("${user_confirmation}")`,
      });
      executionSummary = res.summary;
      executionDetails = {
        jobId: res.jobId,
        jobCode: res.jobCode,
        prNumber: res.prNumber,
        rfqNumber: res.rfqNumber,
        dispatchedSuppliersCount: res.dispatchedSuppliersCount,
      };
    } else if (candidate.action === "send_rfq") {
      const rfqId = candidate.payload.rfqId as string;
      const pendingRfqApproval = state.approvals.find(
        (a) =>
          a.entity_id === rfqId &&
          a.approval_type === "rfq_send" &&
          a.status === "pending"
      );
      if (pendingRfqApproval) {
        const res = await processApprovalDecision({
          approvalId: pendingRfqApproval.id,
          decision: "approve",
          channel: "dashboard",
          notes: `Confirmed via Gemini Live voice ("${user_confirmation}")`,
        });
        executionSummary = res.sideEffectSummary;
        executionDetails = { rfqId, approvalId: pendingRfqApproval.id };
      } else {
        const res = await dispatchApprovedRfq({
          businessId: candidate.businessId,
          rfqId,
          forceDispatchAll: true,
        });
        executionSummary = `Broadcasted ${candidate.targetLabel} to ${res.dispatchedCount} supplier(s) via WhatsApp.`;
        executionDetails = { rfqId, dispatchedCount: res.dispatchedCount };
      }
    } else if (candidate.action === "approve_supplier") {
      const approvalId = candidate.payload.approvalId as string | null;
      const rfqId = candidate.payload.rfqId as string;
      const supplierId = candidate.payload.supplierId as string;
      const quotationId = candidate.payload.quotationId as string;
      if (approvalId) {
        const res = await processApprovalDecision({
          approvalId,
          decision: "approve",
          channel: "dashboard",
          notes: `Confirmed via Gemini Live voice ("${user_confirmation}")`,
        });
        executionSummary = res.sideEffectSummary;
        executionDetails = { approvalId, rfqId, supplierId, quotationId };
      } else {
        const res = await draftPoFromSelectedSupplier({
          businessId: candidate.businessId,
          rfqId,
          supplierId,
          quotationId,
        });
        executionSummary = `Approved supplier and drafted ${res.po.po_number} awaiting final PO release.`;
        executionDetails = { poId: res.po.id, poNumber: res.po.po_number };
      }
    } else if (candidate.action === "issue_po") {
      const approvalId = candidate.payload.approvalId as string | null;
      const poId = candidate.payload.poId as string;
      if (approvalId) {
        const res = await processApprovalDecision({
          approvalId,
          decision: "approve",
          channel: "dashboard",
          notes: `Confirmed via Gemini Live voice ("${user_confirmation}")`,
        });
        executionSummary = res.sideEffectSummary;
        executionDetails = { approvalId, poId };
      } else {
        const po = await dispatchApprovedPo({
          businessId: candidate.businessId,
          poId,
        });
        executionSummary = `Issued ${po.po_number} to supplier via WhatsApp.`;
        executionDetails = { poId: po.id, poNumber: po.po_number };
      }
    }

    await recordAuditEvent({
      businessId: candidate.businessId,
      actorType: "owner",
      actorId: params.sessionKey,
      action: "voice_pending_action_confirmed",
      entityType: "voice_pending_actions",
      entityId: candidate.id,
      fromState: "pending",
      toState: "executed",
      details: {
        pending_action_id: candidate.id,
        executed_action: candidate.action,
        idempotency_key: candidate.idempotencyKey,
        user_confirmation,
        ...executionDetails,
      },
    });

    return {
      ok: true,
      tool: toolName,
      result: {
        executed: true,
        action: candidate.action,
        idempotency_key: candidate.idempotencyKey,
        summary: executionSummary,
        details: executionDetails,
      },
      uiEvent: {
        type: "action_executed",
        action: candidate.action,
        summary: executionSummary,
        details: executionDetails,
      },
    };
  }

  if (toolName === "cancel") {
    const { pending_action_id } = argsParsed.data as z.infer<typeof ToolArgsSchemas.cancel>;
    const store = getPendingStore();
    const candidate = pending_action_id
      ? store.actions.find(
          (a) => a.id === pending_action_id && a.sessionKey === params.sessionKey
        )
      : [...store.actions]
          .reverse()
          .find((a) => a.sessionKey === params.sessionKey && a.status === "pending");

    if (!candidate) {
      return {
        ok: true,
        tool: toolName,
        result: {
          cancelled: false,
          message: "No active pending action to cancel.",
        },
        uiEvent: { type: "clear_pending_action", reason: "none" },
      };
    }

    candidate.status = "cancelled";
    await recordAuditEvent({
      businessId: candidate.businessId,
      actorType: "owner",
      actorId: params.sessionKey,
      action: "voice_pending_action_cancelled",
      entityType: "voice_pending_actions",
      entityId: candidate.id,
      fromState: "pending",
      toState: "cancelled",
      details: {
        pending_action_id: candidate.id,
        proposed_action: candidate.action,
      },
    });

    return {
      ok: true,
      tool: toolName,
      result: {
        cancelled: true,
        pending_action_id: candidate.id,
        message: `Cancelled ${candidate.targetLabel}.`,
      },
      uiEvent: { type: "clear_pending_action", reason: "cancelled" },
    };
  }

  throw new Error(`Unhandled tool: ${toolName}`);
}
