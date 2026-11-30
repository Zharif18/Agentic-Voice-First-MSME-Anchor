export const VOICE_UI_ACTION_EVENT = "sme-anchor:ui-action";
const PENDING_UI_ACTION_KEY = "sme_anchor_pending_ui_action";

export type PlatformUiActionName =
  | "filter_supplier_chat"
  | "refresh_quotes"
  | "simulate_quotes"
  | "filter_inbox_tab"
  | "open_lead_chat"
  | "toggle_whatsapp_settings"
  | "filter_inventory"
  | "open_restock_modal"
  | "refresh_stock"
  | "filter_jobs"
  | "inspect_job"
  | "filter_approvals_tab"
  | "filter_audit_tab"
  | "filter_shop_category"
  | "open_product_enquiry"
  | "listen_briefing";

export interface VoiceUiActionPayload {
  action: PlatformUiActionName;
  route?: string;
  target?: string;
  tab?: string;
  category?: string;
  search?: string;
  clear?: boolean;
  close?: boolean;
  createdAt?: number;
}

/**
 * Levenshtein edit distance for resilient voice entity matching
 * (handles Whisper phonetic slips like "Decon plywood report" -> "Deccan Plywood Depot").
 */
function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = temp;
    }
  }
  return dp[n];
}

function normalizeTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\u0B80-\u0BFF]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

const STOP_WORDS = new Set([
  "the",
  "for",
  "and",
  "click",
  "open",
  "show",
  "button",
  "action",
  "filter",
  "chat",
  "chart",
  "page",
  "view",
  "that",
  "this",
  "with",
  "please",
  "of",
  "in",
  "to",
  "on",
]);

/**
 * Scores a query phrase against a candidate name/label, returning [0..1].
 */
export function scoreFuzzyMatch(query: string, candidate: string): number {
  const qNorm = query.toLowerCase().trim();
  const cNorm = candidate.toLowerCase().trim();
  if (!qNorm || !cNorm) return 0;
  if (cNorm === qNorm) return 1.0;
  if (cNorm.includes(qNorm) || qNorm.includes(cNorm)) return 0.92;

  const qTokens = normalizeTokens(qNorm).filter((t) => !STOP_WORDS.has(t));
  const cTokens = normalizeTokens(cNorm).filter((t) => !STOP_WORDS.has(t));
  if (qTokens.length === 0 || cTokens.length === 0) return 0;

  let matchedWeight = 0;
  for (const qt of qTokens) {
    let bestTokenScore = 0;
    for (const ct of cTokens) {
      if (qt === ct) {
        bestTokenScore = 1.0;
        break;
      }
      if (ct.includes(qt) || qt.includes(ct)) {
        bestTokenScore = Math.max(bestTokenScore, 0.85);
        continue;
      }
      const dist = levenshtein(qt, ct);
      const maxLen = Math.max(qt.length, ct.length);
      const sim = 1 - dist / maxLen;
      if (sim >= 0.55) {
        bestTokenScore = Math.max(bestTokenScore, sim);
      }
    }
    matchedWeight += bestTokenScore;
  }

  // Normalize by min(qTokens, cTokens) so extra command words don't over-penalize
  const denom = Math.max(1, Math.min(qTokens.length, cTokens.length));
  return Math.min(0.95, matchedWeight / denom);
}

export function findBestFuzzyMatch<T>(
  query: string | undefined | null,
  items: T[],
  getLabel: (item: T) => string,
  minScore = 0.45
): T | null {
  if (!query || !query.trim() || items.length === 0) return null;
  let bestItem: T | null = null;
  let bestScore = minScore;
  for (const item of items) {
    const score = scoreFuzzyMatch(query, getLabel(item));
    if (score > bestScore) {
      bestScore = score;
      bestItem = item;
    }
  }
  return bestItem;
}

/**
 * Dispatches a UI button action immediately on the active page and/or queues it
 * in sessionStorage so cross-page navigation completes the button click upon mount.
 */
export function dispatchVoiceUiAction(payload: VoiceUiActionPayload): void {
  if (typeof window === "undefined") return;
  const enriched: VoiceUiActionPayload = {
    ...payload,
    createdAt: Date.now(),
  };

  try {
    sessionStorage.setItem(PENDING_UI_ACTION_KEY, JSON.stringify(enriched));
  } catch {
    // ignore storage errors
  }

  window.dispatchEvent(
    new CustomEvent<VoiceUiActionPayload>(VOICE_UI_ACTION_EVENT, {
      detail: enriched,
    })
  );
}

export function consumeQueuedVoiceUiAction(
  allowedActions: PlatformUiActionName[]
): VoiceUiActionPayload | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(PENDING_UI_ACTION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as VoiceUiActionPayload;
    // Expire queued actions older than 10 seconds
    if (parsed.createdAt && Date.now() - parsed.createdAt > 10_000) {
      sessionStorage.removeItem(PENDING_UI_ACTION_KEY);
      return null;
    }
    if (allowedActions.includes(parsed.action)) {
      sessionStorage.removeItem(PENDING_UI_ACTION_KEY);
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

export function clearQueuedVoiceUiAction(action: PlatformUiActionName): void {
  if (typeof window === "undefined") return;
  try {
    const raw = sessionStorage.getItem(PENDING_UI_ACTION_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as VoiceUiActionPayload;
    if (parsed.action === action) {
      sessionStorage.removeItem(PENDING_UI_ACTION_KEY);
    }
  } catch {
    // ignore
  }
}
