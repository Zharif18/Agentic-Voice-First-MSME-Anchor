import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { getConfig } from "@/lib/config";
import { createInitialSeedState, DEMO_IDS } from "@/lib/db/seed-data";
import { createServiceSupabaseClient } from "@/lib/db/supabase-client";
import { DatabaseState } from "@/lib/types/domain";

export type TableName = keyof DatabaseState;

const ALL_TABLES: TableName[] = [
  "businesses",
  "users",
  "whatsapp_connections",
  "customers",
  "suppliers",
  "products",
  "materials",
  "inventory_items",
  "inventory_transactions",
  "enquiries",
  "jobs",
  "bom_items",
  "job_materials",
  "purchase_requisitions",
  "purchase_requisition_items",
  "rfqs",
  "rfq_recipients",
  "supplier_quotations",
  "quotation_revisions",
  "quotation_comparisons",
  "supplier_scores",
  "approvals",
  "purchase_orders",
  "purchase_order_items",
  "goods_receipts",
  "goods_receipt_items",
  "invoices",
  "invoice_matches",
  "payments",
  "supplier_performance_events",
  "follow_ups",
  "whatsapp_messages",
  "audit_events",
];

const DEMO_STORE_PATH = path.join(process.cwd(), ".demo-store.json");

let memoryState: DatabaseState | null = null;

function isTestEnv(): boolean {
  return process.env.NODE_ENV === "test" || Boolean(process.env.VITEST);
}

export function newUuid(): string {
  return crypto.randomUUID();
}

export function readDemoState(): DatabaseState {
  if (isTestEnv()) {
    if (!memoryState) {
      memoryState = createInitialSeedState();
    }
    return memoryState;
  }

  try {
    if (fs.existsSync(DEMO_STORE_PATH)) {
      const raw = fs.readFileSync(DEMO_STORE_PATH, "utf-8");
      const parsed = JSON.parse(raw) as DatabaseState;
      memoryState = parsed;
      return parsed;
    }
  } catch {
    // Re-initialize if file is corrupt
  }

  const fresh = createInitialSeedState();
  writeDemoState(fresh);
  return fresh;
}

export function writeDemoState(state: DatabaseState): void {
  memoryState = state;
  if (isTestEnv()) return;
  fs.writeFileSync(DEMO_STORE_PATH, JSON.stringify(state, null, 2), "utf-8");
}

export function resetDemoState(customState?: DatabaseState): DatabaseState {
  const next = customState ?? createInitialSeedState();
  writeDemoState(next);
  return next;
}

export async function getState(): Promise<DatabaseState> {
  const cfg = getConfig();
  if (cfg.demoMode) {
    return readDemoState();
  }

  const supabase = createServiceSupabaseClient();
  const entries = await Promise.all(
    ALL_TABLES.map(async (table) => {
      const { data, error } = await supabase.from(table).select("*");
      if (error) {
        throw new Error(`Supabase read failed for ${table}: ${error.message}`);
      }
      return [table, data ?? []] as const;
    })
  );

  return Object.fromEntries(entries) as unknown as DatabaseState;
}

const OPTIONAL_EXTENDED_COLUMNS = [
  "provider",
  "message_id",
  "chat_id",
  "message_timestamp",
  "related_enquiry_id",
  "related_job_id",
  "related_rfq_id",
  "related_approval_id",
  "tamil_caption",
  "photo_url",
  "source",
  "consent_given",
  "consent_timestamp",
  "language",
  "finish",
];

function stripOptionalAdapterColumns(payload: Record<string, unknown>): Record<string, unknown> {
  const copy = { ...payload };
  for (const col of OPTIONAL_EXTENDED_COLUMNS) {
    delete copy[col];
  }
  return copy;
}

export async function insertRow<T extends TableName>(
  table: T,
  row: DatabaseState[T][number]
): Promise<DatabaseState[T][number]> {
  const cfg = getConfig();
  if (cfg.demoMode) {
    const state = readDemoState();
    (state[table] as unknown[]).push(row);
    writeDemoState(state);
    return row;
  }

  const supabase = createServiceSupabaseClient();
  const payload = row as unknown as Record<string, unknown>;
  const { data, error } = await supabase
    .from(table as string)
    .insert(payload)
    .select()
    .single();
  if (error) {
    // Graceful fallback if 0003/0004 migrations have not been applied to Supabase yet
    if (/column .* does not exist|schema cache|enquiries_status_check/i.test(error.message)) {
      const sanitized = stripOptionalAdapterColumns(payload);
      if (table === "enquiries" && sanitized.status === "awaiting_owner_followup") {
        sanitized.status = "awaiting_owner_review";
      }
      const retry = await supabase
        .from(table as string)
        .insert(sanitized)
        .select()
        .single();
      if (!retry.error) {
        return retry.data as unknown as DatabaseState[T][number];
      }
    }
    throw new Error(`Supabase insert failed for ${table}: ${error.message}`);
  }
  return data as unknown as DatabaseState[T][number];
}

export async function updateRow<T extends TableName>(
  table: T,
  id: string,
  patch: Partial<DatabaseState[T][number]>
): Promise<DatabaseState[T][number] | null> {
  const cfg = getConfig();
  if (cfg.demoMode) {
    const state = readDemoState();
    const list = state[table] as unknown as Array<{ id: string } & Record<string, unknown>>;
    const idx = list.findIndex((item) => item.id === id);
    if (idx === -1) return null;
    list[idx] = { ...list[idx], ...patch, updated_at: new Date().toISOString() };
    writeDemoState(state);
    return list[idx] as unknown as DatabaseState[T][number];
  }

  const supabase = createServiceSupabaseClient();
  const patchPayload = patch as unknown as Record<string, unknown>;
  const { data, error } = await supabase
    .from(table as string)
    .update(patchPayload)
    .eq("id", id)
    .select()
    .single();
  if (error) {
    if (/column .* does not exist|schema cache|enquiries_status_check/i.test(error.message)) {
      const sanitized = stripOptionalAdapterColumns(patchPayload);
      if (table === "enquiries" && sanitized.status === "awaiting_owner_followup") {
        sanitized.status = "awaiting_owner_review";
      }
      const retry = await supabase
        .from(table as string)
        .update(sanitized)
        .eq("id", id)
        .select()
        .single();
      if (!retry.error) {
        return retry.data as unknown as DatabaseState[T][number];
      }
    }
    throw new Error(`Supabase update failed for ${table}: ${error.message}`);
  }
  return data as unknown as DatabaseState[T][number];
}

export async function getActiveBusinessId(): Promise<string> {
  const state = await getState();
  return state.businesses[0]?.id ?? DEMO_IDS.BUSINESS;
}

export async function seedDatabase(): Promise<{ mode: "demo" | "supabase"; seeded: boolean }> {
  const cfg = getConfig();
  if (cfg.demoMode) {
    resetDemoState();
    return { mode: "demo", seeded: true };
  }

  const supabase = createServiceSupabaseClient();
  const seed = createInitialSeedState();

  // Clear existing demo-business rows in reverse dependency order so Reset Seed is always conflict-free
  for (const table of [...ALL_TABLES].reverse()) {
    const col = table === "businesses" ? "id" : "business_id";
    const { error } = await supabase.from(table as string).delete().eq(col, DEMO_IDS.BUSINESS);
    if (error) {
      throw new Error(`Supabase cleanup failed on ${table}: ${error.message}`);
    }
  }

  for (const table of ALL_TABLES) {
    const rows = seed[table] as unknown as Array<Record<string, unknown>>;
    if (rows.length > 0) {
      const { error } = await supabase.from(table as string).insert(rows);
      if (error) {
        throw new Error(`Supabase seed failed on ${table}: ${error.message}`);
      }
    }
  }
  return { mode: "supabase", seeded: true };
}
