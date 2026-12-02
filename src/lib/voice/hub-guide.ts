export const TOUR_STORAGE_KEY = "sme_anchor_guided_tour_v1";
export const BANNER_DISMISSED_PREFIX = "sme_anchor_banner_dismissed_v1:";
export const VOICE_RUN_PHRASE_EVENT = "sme-anchor:run-voice-phrase";
export const VOICE_OPEN_PANEL_EVENT = "sme-anchor:open-voice-panel";

export interface HeroStat {
  value: string;
  label: string;
  source: string;
}

export const HERO_STATS: HeroStat[] = [
  {
    value: "10.6%",
    label: "of Indians speak English as a 2nd/3rd language",
    source: "Census 2011",
  },
  {
    value: "40%",
    label: "of MSME operational time lost to manual follow-ups",
    source: "Industry estimate",
  },
  {
    value: "3x",
    label: "faster speech than typing",
    source: "Stanford HCI study",
  },
];

export interface GuidedTourStep {
  number: number;
  id: string;
  pageName: string;
  href: string;
  whatToDo: string;
  sayEnglish: string;
  sayTamil: string;
}

export const GUIDED_TOUR_STEPS: GuidedTourStep[] = [
  {
    number: 1,
    id: "inbox",
    pageName: "Customer Leads Inbox",
    href: "/inbox",
    whatToDo: "Review inbound WhatsApp enquiries and open a customer chat thread.",
    sayEnglish: "Show leads",
    sayTamil: "வாடிக்கையாளர் பட்டியல் காட்டு",
  },
  {
    number: 2,
    id: "jobs",
    pageName: "Production Jobs & BOM",
    href: "/jobs",
    whatToDo: "Inspect JOB-2026-201 across its 22-state lifecycle and 3-item BOM.",
    sayEnglish: "Open jobs page",
    sayTamil: "ஷ்யாமலன் ஆர்டரை கன்ஃபர்ம் பண்ணு",
  },
  {
    number: 3,
    id: "inventory",
    pageName: "Inventory & ATP",
    href: "/inventory",
    whatToDo: "Check Available-to-Promise stock and spot the 41-sheet plywood shortage.",
    sayEnglish: "Show inventory",
    sayTamil: "ஸ்டாக் நிலைமை காட்டு",
  },
  {
    number: 4,
    id: "procurement",
    pageName: "Procurement & RFQs",
    href: "/procurement",
    whatToDo: "Review supplier WhatsApp logs and broadcast or simulate RFQ responses.",
    sayEnglish: "Send RFQ for Job 201",
    sayTamil: "ஜாப் 201க்கு RFQ அனுப்பு",
  },
  {
    number: 5,
    id: "supplier-quote",
    pageName: "Supplier Quote Link",
    href: "/quote/tok-sahyadri-demo-001",
    whatToDo: "Open the zero-login mobile supplier form to submit rate, freight, GST & MOQ.",
    sayEnglish: "Show RFQ status",
    sayTamil: "RFQ நிலைமை காட்டு",
  },
  {
    number: 6,
    id: "best-supplier",
    pageName: "Best Supplier Ranking",
    href: "/procurement",
    whatToDo: "Compare normalized landed costs (freight + 18% GST + MOQ + reliability).",
    sayEnglish: "Show best supplier",
    sayTamil: "சிறந்த சப்ளையரை காட்டு",
  },
  {
    number: 7,
    id: "approvals",
    pageName: "Owner Approvals",
    href: "/approvals",
    whatToDo: "Approve, revise, or reject gated PRs, RFQs, supplier picks, and draft POs.",
    sayEnglish: "Open approvals",
    sayTamil: "ஆமா",
  },
  {
    number: 8,
    id: "audit",
    pageName: "Audit Timeline",
    href: "/audit",
    whatToDo: "Inspect immutable state transitions, idempotency keys & WhatsApp wire logs.",
    sayEnglish: "Open audit timeline",
    sayTamil: "ஆடிட் டைம்லைன் திற",
  },
];

export interface VoiceCheatPhrase {
  id: string;
  phrase: string;
  label: string;
  kind: "read" | "write" | "confirm";
}

export const VOICE_CHEAT_PHRASES: VoiceCheatPhrase[] = [
  { id: "leads", phrase: "Show leads", label: "Show leads", kind: "read" },
  { id: "inventory", phrase: "Show inventory", label: "Show inventory", kind: "read" },
  {
    id: "confirm-order",
    phrase: "Confirm order for Shyamalan",
    label: "Confirm order for Shyamalan",
    kind: "write",
  },
  {
    id: "send-rfq",
    phrase: "Send RFQ for Job 201",
    label: "Send RFQ for Job 201",
    kind: "write",
  },
  {
    id: "best-supplier",
    phrase: "Show best supplier",
    label: "Show best supplier",
    kind: "read",
  },
  {
    id: "confirm-yes",
    phrase: "ஆமா",
    label: "\"ஆமா\" / \"yes\" to confirm",
    kind: "confirm",
  },
];

export interface CapabilityTile {
  title: string;
  href: string;
  description: string;
}

export const CAPABILITY_TILES: CapabilityTile[] = [
  {
    title: "Customer Leads Inbox",
    href: "/inbox",
    description: "Qualifies inbound WhatsApp enquiries and lets owners confirm orders.",
  },
  {
    title: "Production Jobs & BOM",
    href: "/jobs",
    description: "Tracks work orders across a 22-state manufacturing lifecycle and BOM.",
  },
  {
    title: "Inventory & ATP",
    href: "/inventory",
    description: "Computes Available-to-Promise stock and raises shortage PRs.",
  },
  {
    title: "Procurement & RFQs",
    href: "/procurement",
    description: "Broadcasts multi-vendor WhatsApp RFQs and ranks landed-cost quotes.",
  },
  {
    title: "Supplier Quote Portal",
    href: "/quote/tok-sahyadri-demo-001",
    description: "Zero-login mobile quote submission with unit rate, freight & GST.",
  },
  {
    title: "Owner Approvals",
    href: "/approvals",
    description: "Idempotent human-in-the-loop gate before any dispatch or PO.",
  },
  {
    title: "Audit Timeline",
    href: "/audit",
    description: "Immutable ledger of agent state transitions and WhatsApp messages.",
  },
  {
    title: "Voice STT Lab",
    href: "/voice-test",
    description: "Benchmarks Sarvam & Groq STT across Auto, English, and Tamil.",
  },
];

export interface PageGuideInfo {
  key: string;
  title: string;
  whatItDoes: string;
  trySaying: string;
  suggestedPhrases: [string, string, string];
}

const PAGE_GUIDES: Record<string, PageGuideInfo> = {
  "/": {
    key: "hub",
    title: "Start Here Hub",
    whatItDoes: "Guided judge walkthrough, voice cheat card, and direct links to all factory modules.",
    trySaying: "Show leads",
    suggestedPhrases: ["Show leads", "Show inventory", "Show best supplier"],
  },
  "/inbox": {
    key: "inbox",
    title: "Customer Leads Inbox",
    whatItDoes: "Manage WhatsApp buyer enquiries, open chat threads, and confirm orders.",
    trySaying: "Confirm order for Shyamalan",
    suggestedPhrases: [
      "Confirm order for Shyamalan",
      "Show inventory",
      "Open jobs page",
    ],
  },
  "/jobs": {
    key: "jobs",
    title: "Production Jobs & BOM",
    whatItDoes: "Track active work orders across 22 lifecycle states and inspect BOM shortages.",
    trySaying: "Send RFQ for Job 201",
    suggestedPhrases: [
      "Send RFQ for Job 201",
      "Show inventory",
      "Open approvals",
    ],
  },
  "/inventory": {
    key: "inventory",
    title: "Inventory & ATP",
    whatItDoes: "Inspect on-hand stock, job reservations, ATP balances, and material shortages.",
    trySaying: "Show best supplier",
    suggestedPhrases: [
      "Show best supplier",
      "Send RFQ for Job 201",
      "Refresh stock",
    ],
  },
  "/procurement": {
    key: "procurement",
    title: "Procurement & RFQs",
    whatItDoes: "Filter supplier WhatsApp chats, simulate or compare quotes, and issue POs.",
    trySaying: "Show best supplier",
    suggestedPhrases: [
      "Show best supplier",
      "Filter chat for Sahyadri",
      "Open approvals",
    ],
  },
  "/approvals": {
    key: "approvals",
    title: "Owner Approvals",
    whatItDoes: "Review and authorize every gated PR, RFQ broadcast, supplier choice, and PO.",
    trySaying: "Open audit timeline",
    suggestedPhrases: [
      "Open audit timeline",
      "Show best supplier",
      "ஆமா",
    ],
  },
  "/suppliers": {
    key: "suppliers",
    title: "Supplier Directory",
    whatItDoes: "Review verified vendors, GSTINs, lead times, and on-time reliability scores.",
    trySaying: "Show best supplier",
    suggestedPhrases: [
      "Show best supplier",
      "Show RFQ status",
      "Open approvals",
    ],
  },
  "/audit": {
    key: "audit",
    title: "Audit Timeline",
    whatItDoes: "Verify append-only system transitions, actor signatures, and WhatsApp wire logs.",
    trySaying: "Show leads",
    suggestedPhrases: ["Show leads", "Open approvals", "Show inventory"],
  },
  "/voice-test": {
    key: "voice-test",
    title: "Voice STT Lab",
    whatItDoes: "Compare Auto, English, and Tamil STT transcriptions and test intent parsing.",
    trySaying: "Show leads",
    suggestedPhrases: [
      "Show leads",
      "Confirm order for Shyamalan",
      "Send RFQ for Job 201",
    ],
  },
  "/shop": {
    key: "shop",
    title: "Public Storefront",
    whatItDoes: "Customer-facing catalog that sends enquiries directly to the factory WhatsApp inbox.",
    trySaying: "Show leads",
    suggestedPhrases: [
      "Show leads",
      "Executive Workstation",
      "Open approvals",
    ],
  },
  "/demo": {
    key: "demo",
    title: "17-Step Auto Demo",
    whatItDoes: "Runs the full WhatsApp enquiry-to-PO manufacturing sequence automatically.",
    trySaying: "Open audit timeline",
    suggestedPhrases: [
      "Show leads",
      "Show best supplier",
      "Open audit timeline",
    ],
  },
};

export function getPageGuide(pathname: string): PageGuideInfo {
  if (pathname.startsWith("/jobs/")) {
    return {
      key: "job-detail",
      title: "Job Detail & BOM",
      whatItDoes: "Inspect per-unit BOM, Available-to-Promise gaps, linked PR/RFQ/POs, and GRN matching.",
      trySaying: "Send RFQ for Job 201",
      suggestedPhrases: [
        "Send RFQ for Job 201",
        "Show inventory",
        "Open approvals",
      ],
    };
  }
  if (pathname.startsWith("/quote/")) {
    return {
      key: "quote",
      title: "Supplier Quote Portal",
      whatItDoes: "Zero-login mobile portal where vendors submit unit rate, freight, GST, MOQ & lead time.",
      trySaying: "Show best supplier",
      suggestedPhrases: [
        "Show best supplier",
        "Show RFQ status",
        "Open approvals",
      ],
    };
  }
  return (
    PAGE_GUIDES[pathname] ?? {
      key: pathname.replace(/[^a-z0-9]/gi, "_") || "page",
      title: "Operations View",
      whatItDoes: "Use voice or navigation to inspect leads, inventory, RFQs, approvals, and audit logs.",
      trySaying: "Show leads",
      suggestedPhrases: ["Show leads", "Show inventory", "Show best supplier"],
    }
  );
}

export function loadCompletedTourSteps(storage?: Pick<Storage, "getItem"> | null): string[] {
  const store = storage ?? (typeof window !== "undefined" ? window.localStorage : null);
  if (!store) return [];
  try {
    const raw = store.getItem(TOUR_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const validIds = new Set(GUIDED_TOUR_STEPS.map((s) => s.id));
    return parsed.filter((id): id is string => typeof id === "string" && validIds.has(id));
  } catch {
    return [];
  }
}

export function saveCompletedTourSteps(
  steps: string[],
  storage?: Pick<Storage, "setItem"> | null
): void {
  const store = storage ?? (typeof window !== "undefined" ? window.localStorage : null);
  if (!store) return;
  try {
    store.setItem(TOUR_STORAGE_KEY, JSON.stringify(Array.from(new Set(steps))));
  } catch {
    // ignore storage failures
  }
}

export function toggleTourStepCompletion(
  current: string[],
  stepId: string,
  storage?: Pick<Storage, "setItem"> | null
): string[] {
  const exists = current.includes(stepId);
  const next = exists ? current.filter((id) => id !== stepId) : [...current, stepId];
  saveCompletedTourSteps(next, storage);
  return next;
}

export function isPageBannerDismissed(
  pageKey: string,
  storage?: Pick<Storage, "getItem"> | null
): boolean {
  const store = storage ?? (typeof window !== "undefined" ? window.localStorage : null);
  if (!store) return false;
  try {
    return store.getItem(`${BANNER_DISMISSED_PREFIX}${pageKey}`) === "1";
  } catch {
    return false;
  }
}

export function setPageBannerDismissed(
  pageKey: string,
  dismissed: boolean,
  storage?: Pick<Storage, "setItem" | "removeItem"> | null
): void {
  const store = storage ?? (typeof window !== "undefined" ? window.localStorage : null);
  if (!store) return;
  try {
    const k = `${BANNER_DISMISSED_PREFIX}${pageKey}`;
    if (dismissed) store.setItem(k, "1");
    else store.removeItem(k);
  } catch {
    // ignore storage failures
  }
}

export function dispatchVoicePhrase(phrase: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(VOICE_RUN_PHRASE_EVENT, { detail: { phrase } }));
}

export function dispatchOpenVoicePanel(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(VOICE_OPEN_PANEL_EVENT));
}
