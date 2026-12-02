import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it } from "vitest";
import { POST as voiceIntentPost } from "@/app/api/voice/intent/route";
import { resetDemoState, getState } from "@/lib/db/store";
import { deterministicParseIntent } from "@/lib/voice/intent-router";
import {
  CAPABILITY_TILES,
  getPageGuide,
  GUIDED_TOUR_STEPS,
  HERO_STATS,
  isPageBannerDismissed,
  loadCompletedTourSteps,
  saveCompletedTourSteps,
  setPageBannerDismissed,
  toggleTourStepCompletion,
  TOUR_STORAGE_KEY,
  VOICE_CHEAT_PHRASES,
} from "@/lib/voice/hub-guide";

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
}

function resolveAppRouteFile(href: string): boolean {
  const clean = href.split("?")[0].split("#")[0];
  if (clean === "/") return fs.existsSync(path.join(process.cwd(), "src/app/page.tsx"));
  const direct = path.join(process.cwd(), "src/app", clean, "page.tsx");
  if (fs.existsSync(direct)) return true;
  if (clean.startsWith("/quote/")) {
    return fs.existsSync(path.join(process.cwd(), "src/app/quote/[token]/page.tsx"));
  }
  if (clean.startsWith("/jobs/")) {
    return fs.existsSync(path.join(process.cwd(), "src/app/jobs/[id]/page.tsx"));
  }
  return false;
}

describe("Start Here Judge Hub & Guide Helpers", () => {
  beforeEach(() => {
    process.env.DEMO_MODE = "true";
    process.env.LLM_PROVIDER = "mock";
    resetDemoState();
  });

  it("defines the 3 hero stats, 8 tour steps, 6 voice cheat phrases, and 8 capability tiles", () => {
    expect(HERO_STATS).toHaveLength(3);
    expect(GUIDED_TOUR_STEPS).toHaveLength(8);
    expect(VOICE_CHEAT_PHRASES).toHaveLength(6);
    expect(CAPABILITY_TILES).toHaveLength(8);

    for (const step of GUIDED_TOUR_STEPS) {
      expect(step.sayEnglish.trim().length).toBeGreaterThan(0);
      expect(step.sayTamil.trim().length).toBeGreaterThan(0);
    }
  });

  it("persists guided tour completion and per-page banner dismissal in localStorage", () => {
    const storage = createMemoryStorage();

    expect(loadCompletedTourSteps(storage)).toEqual([]);

    let steps = toggleTourStepCompletion([], "inbox", storage);
    expect(steps).toEqual(["inbox"]);
    expect(loadCompletedTourSteps(storage)).toEqual(["inbox"]);

    steps = toggleTourStepCompletion(steps, "approvals", storage);
    expect(steps).toEqual(["inbox", "approvals"]);
    expect(loadCompletedTourSteps(storage)).toEqual(["inbox", "approvals"]);

    // Toggle off removes step and persists
    steps = toggleTourStepCompletion(steps, "inbox", storage);
    expect(steps).toEqual(["approvals"]);
    expect(loadCompletedTourSteps(storage)).toEqual(["approvals"]);

    // Ignores unknown/corrupt step IDs
    storage.setItem(TOUR_STORAGE_KEY, JSON.stringify(["inbox", "nonexistent_step"]));
    expect(loadCompletedTourSteps(storage)).toEqual(["inbox"]);

    saveCompletedTourSteps([], storage);
    expect(loadCompletedTourSteps(storage)).toEqual([]);

    // Per-page banner dismissal isolation
    expect(isPageBannerDismissed("inbox", storage)).toBe(false);
    expect(isPageBannerDismissed("procurement", storage)).toBe(false);
    setPageBannerDismissed("inbox", true, storage);
    expect(isPageBannerDismissed("inbox", storage)).toBe(true);
    expect(isPageBannerDismissed("procurement", storage)).toBe(false);
    setPageBannerDismissed("inbox", false, storage);
    expect(isPageBannerDismissed("inbox", storage)).toBe(false);
  });

  it("resolves every guided tour href, capability tile href, and provides 3 context phrases per page", () => {
    for (const step of GUIDED_TOUR_STEPS) {
      expect(resolveAppRouteFile(step.href)).toBe(true);
    }
    for (const tile of CAPABILITY_TILES) {
      expect(resolveAppRouteFile(tile.href)).toBe(true);
    }

    const routes = [
      "/",
      "/inbox",
      "/jobs",
      "/jobs/123",
      "/inventory",
      "/procurement",
      "/approvals",
      "/suppliers",
      "/audit",
      "/voice-test",
      "/shop",
      "/demo",
      "/quote/tok-sahyadri-demo-001",
    ];
    for (const route of routes) {
      const guide = getPageGuide(route);
      expect(guide.whatItDoes.length).toBeGreaterThan(5);
      expect(guide.trySaying.length).toBeGreaterThan(2);
      expect(guide.suggestedPhrases).toHaveLength(3);
    }
  });

  it("routes Voice Cheat Card write phrases through the confirmation gate without executing writes", async () => {
    const beforeState = await getState();
    const initialJobsCount = beforeState.jobs.length;
    const initialRfqsCount = beforeState.rfqs.length;
    const initialAuditCount = beforeState.audit_events.length;

    const writePhrases = VOICE_CHEAT_PHRASES.filter((p) => p.kind === "write");
    expect(writePhrases.map((p) => p.phrase)).toEqual([
      "Confirm order for Shyamalan",
      "Send RFQ for Job 201",
    ]);

    for (const item of writePhrases) {
      const req = new NextRequest("http://localhost:3000/api/voice/intent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript: item.phrase }),
      });
      const res = await voiceIntentPost(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.intent.is_write_action).toBe(true);
      expect(json.intent.requires_confirmation).toBe(true);
    }

    // Confirm no jobs, RFQs, or audit writes happened before user confirmation
    const afterState = await getState();
    expect(afterState.jobs.length).toBe(initialJobsCount);
    expect(afterState.rfqs.length).toBe(initialRfqsCount);
    expect(afterState.audit_events.length).toBe(initialAuditCount);

    // Read phrases and Tamil/English confirm phrases parse cleanly
    expect(deterministicParseIntent("Show leads").action).toBe("show_leads");
    expect(deterministicParseIntent("Show inventory").action).toBe("show_inventory");
    expect(deterministicParseIntent("Show best supplier").action).toBe("show_best_supplier");
    expect(deterministicParseIntent("ஆமா").action).toBe("confirm");
    expect(deterministicParseIntent("yes").action).toBe("confirm");
  });
});
