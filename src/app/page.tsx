"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { useAnchorState } from "@/components/useAnchorState";
import {
  CAPABILITY_TILES,
  dispatchOpenVoicePanel,
  dispatchVoicePhrase,
  GUIDED_TOUR_STEPS,
  HERO_STATS,
  loadCompletedTourSteps,
  saveCompletedTourSteps,
  toggleTourStepCompletion,
  VOICE_CHEAT_PHRASES,
} from "@/lib/voice/hub-guide";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Copy,
  Keyboard,
  Languages,
  Mic,
  Play,
  PlayCircle,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

export default function StartHereHubPage() {
  const { state, meta, refresh } = useAnchorState();
  const [completedSteps, setCompletedSteps] = useState<string[]>([]);
  const [activeStepIndex, setActiveStepIndex] = useState<number>(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lastTriggeredPhrase, setLastTriggeredPhrase] = useState<string | null>(null);

  const pendingApprovals = state?.approvals.filter((a) => a.status === "pending") ?? [];

  useEffect(() => {
    const saved = loadCompletedTourSteps();
    setCompletedSteps(saved);
    const firstIncompleteIdx = GUIDED_TOUR_STEPS.findIndex((s) => !saved.includes(s.id));
    setActiveStepIndex(firstIncompleteIdx >= 0 ? firstIncompleteIdx : 0);
  }, []);

  function handleToggleStep(stepId: string) {
    setCompletedSteps((prev) => toggleTourStepCompletion(prev, stepId));
  }

  function handleNextStep() {
    const currentStep = GUIDED_TOUR_STEPS[activeStepIndex];
    let updated = completedSteps;
    if (currentStep && !completedSteps.includes(currentStep.id)) {
      updated = toggleTourStepCompletion(completedSteps, currentStep.id);
      setCompletedSteps(updated);
    }

    const nextIdx = GUIDED_TOUR_STEPS.findIndex(
      (s, idx) => idx > activeStepIndex && !updated.includes(s.id)
    );
    const fallbackIdx =
      nextIdx >= 0
        ? nextIdx
        : GUIDED_TOUR_STEPS.findIndex((s) => !updated.includes(s.id));
    const targetIdx = fallbackIdx >= 0 ? fallbackIdx : (activeStepIndex + 1) % GUIDED_TOUR_STEPS.length;
    setActiveStepIndex(targetIdx);

    const targetEl = document.getElementById(`tour-step-${GUIDED_TOUR_STEPS[targetIdx].id}`);
    targetEl?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function handleResetTour() {
    saveCompletedTourSteps([]);
    setCompletedSteps([]);
    setActiveStepIndex(0);
  }

  function handleStartTour() {
    const el = document.getElementById("guided-tour");
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function handleTapPhrase(phrase: string, stepIdToComplete?: string) {
    setLastTriggeredPhrase(phrase);
    if (stepIdToComplete && !completedSteps.includes(stepIdToComplete)) {
      setCompletedSteps((prev) => toggleTourStepCompletion(prev, stepIdToComplete));
    }
    dispatchVoicePhrase(phrase);
  }

  async function handleCopyPhrase(id: string, phrase: string) {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(phrase);
      }
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      // ignore clipboard permissions
    }
  }

  const completedCount = completedSteps.length;
  const totalSteps = GUIDED_TOUR_STEPS.length;
  const progressPct = Math.round((completedCount / totalSteps) * 100);

  return (
    <AppShell
      meta={meta}
      waConnection={state?.whatsapp_connections[0]}
      pendingApprovalsCount={pendingApprovals.length}
      onResetDemo={refresh}
    >
      <div className="space-y-8">
        {/* 1. HERO SECTION */}
        <section className="bg-slate-950 text-white rounded-2xl border border-slate-800 p-5 sm:p-8 shadow-sm space-y-6">
          <div className="space-y-3 max-w-3xl">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-emerald-950/90 border border-emerald-700/50 text-emerald-300 text-[11px] font-semibold">
              <Compass className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Start Here • Judge Walkthrough Hub</span>
            </div>

            <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-white leading-tight">
              SME Anchor — talk to your factory.
            </h1>

            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              Voice-first operations for Indian MSMEs. Agents draft, owners approve.
            </p>
          </div>

          {/* 3-Card Stat Row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {HERO_STATS.map((stat) => (
              <div
                key={stat.value}
                className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 space-y-1.5"
              >
                <div className="text-2xl font-bold text-emerald-400 font-mono tabular-nums">
                  {stat.value}
                </div>
                <p className="text-xs text-slate-200 leading-snug font-medium">
                  {stat.label}
                </p>
                <p className="text-[11px] text-slate-400 font-mono">
                  Source: {stat.source}
                </p>
              </div>
            ))}
          </div>

          {/* Primary CTAs + Safety & Fallback Copy */}
          <div className="space-y-3 pt-1">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <button
                type="button"
                onClick={handleStartTour}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition shadow-sm"
              >
                <Play className="w-4 h-4 fill-current shrink-0" />
                <span>Start the 3-minute guided tour</span>
              </button>

              <Link
                href="/demo"
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition"
              >
                <PlayCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Run auto demo (17 steps)</span>
              </Link>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs pt-2 border-t border-slate-800/80">
              <div className="inline-flex items-center gap-2 text-emerald-300 font-medium">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Nothing is sent, ordered, or paid without your confirmation.</span>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-slate-300">
                <button
                  type="button"
                  onClick={() => dispatchOpenVoicePanel()}
                  className="inline-flex items-center gap-1.5 text-slate-200 hover:text-white underline underline-offset-2 font-medium"
                >
                  <Keyboard className="w-3.5 h-3.5 text-emerald-400" />
                  <span>No mic? Type in the box</span>
                </button>
                <span className="text-slate-600">•</span>
                <Link
                  href="/demo"
                  className="text-emerald-400 hover:text-emerald-300 underline underline-offset-2 font-medium"
                >
                  Auto demo
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* 2. GUIDED TOUR (8 NUMBERED STEPS + STICKY PROGRESS BAR) */}
        <section id="guided-tour" className="space-y-4 scroll-mt-16">
          {/* Sticky Progress Header */}
          <div className="sticky top-12 sm:top-14 z-20 bg-white/95 backdrop-blur-md rounded-xl border border-slate-200 p-3.5 sm:p-4 shadow-sm space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base sm:text-lg font-bold text-slate-900">
                    3-Minute Guided Tour
                  </h2>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 font-mono">
                    {completedCount} / {totalSteps} done ({progressPct}%)
                  </span>
                </div>
                <p className="text-xs text-slate-600">
                  Follow all 8 steps in order or tap &ldquo;Say this&rdquo; to test voice commands live.
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {completedCount > 0 && (
                  <button
                    type="button"
                    onClick={handleResetTour}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-600 inline-flex items-center gap-1"
                    title="Reset tour checklist"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleNextStep}
                  className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
                >
                  <span>Next step</span>
                  <ArrowRight className="w-3.5 h-3.5 text-emerald-400" />
                </button>
              </div>
            </div>

            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-600 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
                aria-label={`Tour progress ${progressPct}%`}
              />
            </div>
          </div>

          {/* 8 Step Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {GUIDED_TOUR_STEPS.map((step, idx) => {
              const isDone = completedSteps.includes(step.id);
              const isCurrent = idx === activeStepIndex;
              return (
                <article
                  key={step.id}
                  id={`tour-step-${step.id}`}
                  className={`rounded-xl border p-4 bg-white transition flex flex-col justify-between gap-3 ${
                    isDone
                      ? "border-emerald-300 bg-emerald-50/20"
                      : isCurrent
                      ? "border-slate-900 ring-1 ring-slate-900/10 shadow-sm"
                      : "border-slate-200"
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`h-7 w-7 rounded-lg text-xs font-bold font-mono flex items-center justify-center shrink-0 ${
                            isDone
                              ? "bg-emerald-600 text-white"
                              : "bg-slate-900 text-white"
                          }`}
                        >
                          {isDone ? <Check className="w-4 h-4" /> : step.number}
                        </span>
                        <div className="min-w-0">
                          <h3 className="font-bold text-sm text-slate-900 truncate">
                            {step.pageName}
                          </h3>
                          <span className="text-[11px] font-mono text-slate-500">
                            {step.href}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleToggleStep(step.id)}
                        aria-pressed={isDone}
                        aria-label={`Mark step ${step.number} ${step.pageName} complete`}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border inline-flex items-center gap-1 shrink-0 transition ${
                          isDone
                            ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                            : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{isDone ? "Done" : "Mark done"}</span>
                      </button>
                    </div>

                    <p className="text-xs text-slate-700 leading-relaxed">
                      {step.whatToDo}
                    </p>

                    {/* Say This EN & Tamil */}
                    <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-2.5 space-y-1.5 text-xs">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                        <Mic className="w-3 h-3 text-emerald-600" />
                        <span>Say this</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleTapPhrase(step.sayEnglish, step.id)}
                          className="px-2 py-1 rounded-md bg-white hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-slate-900 font-medium text-[11px] text-left transition"
                          title="Run English phrase via voice router"
                        >
                          EN: &ldquo;{step.sayEnglish}&rdquo;
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTapPhrase(step.sayTamil, step.id)}
                          lang="ta"
                          className="px-2 py-1 rounded-md bg-white hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-slate-900 font-medium text-[11px] text-left transition"
                          title="Run Tamil phrase via voice router"
                        >
                          தமிழ்: &ldquo;{step.sayTamil}&rdquo;
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <Link
                      href={step.href}
                      onClick={() => {
                        if (!isDone) handleToggleStep(step.id);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
                    >
                      <span>Open page</span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-emerald-400" />
                    </Link>

                    <button
                      type="button"
                      onClick={() => handleTapPhrase(step.sayEnglish, step.id)}
                      className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-900 underline underline-offset-2"
                    >
                      Try phrase
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* 3. VOICE CHEAT CARD */}
        <section
          id="voice-cheat-card"
          className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="p-1.5 rounded-lg bg-emerald-100 text-emerald-800">
                  <Sparkles className="w-4 h-4" />
                </span>
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  Voice Cheat Card
                </h2>
              </div>
              <p className="text-xs text-slate-600 mt-1">
                Tap any phrase to run it through the voice intent router (typed fallback). Write commands always stop at the confirmation card.
              </p>
            </div>

            {lastTriggeredPhrase && (
              <div className="text-[11px] font-mono bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded-lg w-fit">
                Sent: &ldquo;{lastTriggeredPhrase}&rdquo;
              </div>
            )}
          </div>

          {/* 6 Phrases Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {VOICE_CHEAT_PHRASES.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:border-emerald-300 transition"
              >
                <button
                  type="button"
                  onClick={() => handleTapPhrase(item.phrase)}
                  className="flex-1 min-w-0 text-left space-y-0.5"
                >
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                        item.kind === "write"
                          ? "bg-amber-100 text-amber-800"
                          : item.kind === "confirm"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-200 text-slate-800"
                      }`}
                    >
                      {item.kind === "write"
                        ? "Confirm Card"
                        : item.kind === "confirm"
                        ? "Confirm"
                        : "Read"}
                    </span>
                    <span className="text-[10px] text-slate-500">Tap to run</span>
                  </div>
                  <div
                    lang={/[\u0B80-\u0BFF]/.test(item.phrase) ? "ta" : "en"}
                    className="text-xs font-semibold text-slate-900 break-words"
                  >
                    {item.label}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleCopyPhrase(item.id, item.phrase)}
                  className="p-2 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 hover:text-slate-900 shrink-0"
                  title={`Copy "${item.phrase}"`}
                  aria-label={`Copy phrase ${item.phrase}`}
                >
                  {copiedId === item.id ? (
                    <ClipboardCheck className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            ))}
          </div>

          {/* Safety, Fallback, and Arrow Callouts to Bottom-Right Mic + Language Toggle */}
          <div className="rounded-xl bg-slate-950 text-slate-200 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-emerald-300 font-semibold">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Nothing is sent, ordered, or paid without your confirmation.</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-slate-300">
                <button
                  type="button"
                  onClick={() => dispatchOpenVoicePanel()}
                  className="inline-flex items-center gap-1.5 underline underline-offset-2 hover:text-white font-medium"
                >
                  <Keyboard className="w-3.5 h-3.5 text-emerald-400" />
                  <span>No mic? Type in the box</span>
                </button>
                <span className="text-slate-600">•</span>
                <Link
                  href="/demo"
                  className="text-emerald-400 hover:text-emerald-300 underline underline-offset-2 font-medium"
                >
                  Open Auto Demo (17 steps)
                </Link>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 shrink-0">
              <Languages className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="text-[11px] text-slate-200 font-medium">
                Language toggle (<strong className="text-white">Auto | EN | தமிழ்</strong>) &amp; floating mic dock
              </span>
              <ArrowDownRight
                className="w-4 h-4 text-emerald-400 animate-bounce shrink-0"
                aria-hidden="true"
              />
            </div>
          </div>
        </section>

        {/* 4. CAPABILITIES GRID (8 TILES) */}
        <section className="space-y-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              Platform Capabilities
            </h2>
            <p className="text-xs text-slate-600">
              Jump directly into any operational module across the manufacturing lifecycle.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {CAPABILITY_TILES.map((tile) => (
              <Link
                key={tile.title}
                href={tile.href}
                className="group bg-white rounded-xl border border-slate-200 hover:border-emerald-500 p-4 flex flex-col justify-between gap-2.5 transition shadow-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-bold text-sm text-slate-900 group-hover:text-emerald-700 transition">
                      {tile.title}
                    </h3>
                    <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 shrink-0 transition" />
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {tile.description}
                  </p>
                </div>
                <span className="text-[11px] font-mono text-slate-400 group-hover:text-emerald-700">
                  {tile.href}
                </span>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
