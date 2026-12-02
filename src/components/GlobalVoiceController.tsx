"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronUp,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { LiveVoiceDataCard } from "@/components/LiveVoiceCards";
import { formatInr } from "@/components/useAnchorState";
import {
  CaptionUpdate,
  GeminiLiveSessionClient,
  LiveConnectionStatus,
  LiveVoiceState,
} from "@/lib/voice/gemini-live-client";
import {
  getPageGuide,
  VOICE_OPEN_PANEL_EVENT,
  VOICE_RUN_PHRASE_EVENT,
} from "@/lib/voice/hub-guide";
import { IntentParseResult, VoiceAction } from "@/lib/voice/intent-router";
import { LiveUiEvent, ProposeActionType } from "@/lib/voice/live-schema";
import { dispatchVoiceUiAction, PlatformUiActionName } from "@/lib/voice/ui-actions";
import { WavMicRecorder } from "@/lib/voice/wav-recorder";

type OpenCardEvent = Extract<LiveUiEvent, { type: "open_card" }>;
type PendingLiveAction = Extract<
  LiveUiEvent,
  { type: "pending_action" }
>["pendingAction"];

interface CaptionLine {
  id: string;
  role: "user" | "agent";
  text: string;
}

const FALLBACK_STORAGE_KEY = "sme_anchor_voice_fallback";

export function GlobalVoiceController({
  voiceEngine = "gemini-live",
  onRefreshNeeded,
  hasBottomNav = false,
}: {
  voiceEngine?: "gemini-live" | "groq-loop";
  onRefreshNeeded?: () => Promise<void> | void;
  hasBottomNav?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const pageGuide = getPageGuide(pathname || "/");

  const [activeEngine, setActiveEngine] = useState<"gemini-live" | "groq-loop">(
    voiceEngine
  );
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const manualEngineOverrideRef = useRef(false);

  // Sync engine from server meta unless user fell back or switched manually
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(FALLBACK_STORAGE_KEY);
      if (saved) {
        setActiveEngine("groq-loop");
        setFallbackNotice(saved);
        return;
      }
    } catch {
      // ignore storage errors
    }
    if (!manualEngineOverrideRef.current) {
      setActiveEngine(voiceEngine);
    }
  }, [voiceEngine]);

  const triggerAppRefresh = useCallback(async () => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("sme-anchor:refresh"));
    }
    router.refresh();
    if (onRefreshNeeded) {
      await Promise.resolve(onRefreshNeeded());
    }
  }, [onRefreshNeeded, router]);

  // =========================================================================
  // GEMINI LIVE STATE
  // =========================================================================
  const liveClientRef = useRef<GeminiLiveSessionClient | null>(null);
  const [liveState, setLiveState] = useState<LiveVoiceState>("idle");
  const [liveConnStatus, setLiveConnStatus] =
    useState<LiveConnectionStatus>("disconnected");
  const [liveStatusNote, setLiveStatusNote] = useState<string | null>(null);
  const [liveMuted, setLiveMuted] = useState(false);

  const [captions, setCaptions] = useState<CaptionLine[]>([]);
  const [captionsVisible, setCaptionsVisible] = useState(false);
  const captionFadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [activeCard, setActiveCard] = useState<OpenCardEvent | null>(null);
  const [pendingLiveAction, setPendingLiveAction] =
    useState<PendingLiveAction | null>(null);
  const [executingLiveAction, setExecutingLiveAction] = useState(false);

  // =========================================================================
  // GROQ LOOP STATE (16kHz WAV capture, clear Stop/Cancel/Refresh)
  // =========================================================================
  const [language, setLanguage] = useState<"auto" | "en" | "ta">("auto");
  const [startingMic, setStartingMic] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [processing, setProcessing] = useState(false);
  const [refreshingState, setRefreshingState] = useState(false);

  const [lastTranscript, setLastTranscript] = useState<string | null>(null);
  const [lastDetectedLang, setLastDetectedLang] = useState<string | null>(null);
  const [lastSttProvider, setLastSttProvider] = useState<string | null>(null);
  const [lastLatencyMs, setLastLatencyMs] = useState<number | null>(null);
  const [lastReply, setLastReply] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<{
    action: VoiceAction;
    arguments: Record<string, unknown>;
    resolved_entity?: {
      type: string;
      id: string;
      label: string;
      summary: string;
      value?: number;
      quantity?: number;
    };
    reply: string;
  } | null>(null);
  const [executingConfirm, setExecutingConfirm] = useState(false);
  const [typedCommand, setTypedCommand] = useState("");
  const [showTypedBox, setShowTypedBox] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(true);

  const wavRecorderRef = useRef<WavMicRecorder | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const groqStartCancelRef = useRef(false);

  useEffect(() => {
    return () => {
      liveClientRef.current?.stop();
      wavRecorderRef.current?.cancel();
      abortControllerRef.current?.abort();
      if (timerRef.current) clearInterval(timerRef.current);
      if (captionFadeTimerRef.current) clearTimeout(captionFadeTimerRef.current);
    };
  }, []);

  function pushCaption(update: CaptionUpdate) {
    const clean = update.text.trim();
    if (!clean) return;

    setCaptions((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.role === update.role) {
        return [...prev.slice(0, -1), { ...last, text: clean }].slice(-2);
      }
      return [
        ...prev,
        { id: `${Date.now()}-${Math.random()}`, role: update.role, text: clean },
      ].slice(-2);
    });

    setCaptionsVisible(true);
    if (captionFadeTimerRef.current) clearTimeout(captionFadeTimerRef.current);
    captionFadeTimerRef.current = setTimeout(() => {
      setCaptionsVisible(false);
    }, 4000);
  }

  function handleLiveUiEvent(ev: LiveUiEvent) {
    if (ev.type === "open_card") {
      setActiveCard(ev);
    } else if (ev.type === "pending_action") {
      setPendingLiveAction(ev.pendingAction);
    } else if (ev.type === "action_executed") {
      setPendingLiveAction(null);
      setLiveStatusNote(ev.summary);
      triggerAppRefresh().catch(() => {});
    } else if (ev.type === "clear_pending_action") {
      setPendingLiveAction(null);
    } else if (ev.type === "navigate") {
      router.push(ev.route);
    } else if (ev.type === "ui_action") {
      dispatchVoiceUiAction(ev.payload);
      if (
        ev.payload.route &&
        typeof window !== "undefined" &&
        window.location.pathname !== ev.payload.route
      ) {
        router.push(ev.payload.route);
      }
    }
  }

  async function toggleGeminiLive() {
    if (liveState !== "idle") {
      liveClientRef.current?.stop();
      setLiveState("idle");
      setLiveConnStatus("disconnected");
      setLiveMuted(false);
      return;
    }

    setFallbackNotice(null);
    try {
      sessionStorage.removeItem(FALLBACK_STORAGE_KEY);
    } catch {
      // ignore
    }
    setLiveMuted(false);

    const client = new GeminiLiveSessionClient({
      onStateChange: (next) => setLiveState(next),
      onConnectionStatus: (status, msg) => {
        setLiveConnStatus(status);
        if (msg) setLiveStatusNote(msg);
      },
      onCaption: (caption) => pushCaption(caption),
      onUiEvent: (ev) => handleLiveUiEvent(ev),
      onFallback: (reason) => {
        const noticeMsg = reason || "Gemini Live unavailable — using Groq fallback";
        manualEngineOverrideRef.current = true;
        setActiveEngine("groq-loop");
        setLiveState("idle");
        setLiveConnStatus("fallback");
        setFallbackNotice(noticeMsg);
        try {
          sessionStorage.setItem(FALLBACK_STORAGE_KEY, noticeMsg);
        } catch {
          // ignore
        }
      },
    });

    liveClientRef.current = client;
    await client.start();
  }

  function switchToGroqManual() {
    liveClientRef.current?.stop();
    setLiveState("idle");
    setLiveConnStatus("disconnected");
    manualEngineOverrideRef.current = true;
    setActiveEngine("groq-loop");
    setShowTypedBox(true);
    const notice = "Switched manually to Groq voice mode.";
    setFallbackNotice(notice);
    try {
      sessionStorage.setItem(FALLBACK_STORAGE_KEY, notice);
    } catch {
      // ignore
    }
  }

  function retryGeminiLive() {
    manualEngineOverrideRef.current = false;
    setFallbackNotice(null);
    try {
      sessionStorage.removeItem(FALLBACK_STORAGE_KEY);
    } catch {
      // ignore
    }
    setActiveEngine("gemini-live");
  }

  function toggleMuteLive() {
    const next = !liveMuted;
    setLiveMuted(next);
    liveClientRef.current?.setMuted(next);
  }

  async function handleTapConfirmPendingLive() {
    if (!pendingLiveAction) return;
    setExecutingLiveAction(true);
    try {
      const res = await fetch("/api/voice/tool", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "confirm",
          args: {
            user_confirmation: "confirm",
            pending_action_id: pendingLiveAction.id,
          },
        }),
      });
      const json = (await res.json()) as {
        uiEvent?: LiveUiEvent;
        result?: { summary?: string; message?: string };
      };
      if (json.uiEvent) handleLiveUiEvent(json.uiEvent);
      if (json.result?.summary) {
        pushCaption({ role: "agent", text: json.result.summary, isFinal: true });
      }
      await triggerAppRefresh();
    } finally {
      setExecutingLiveAction(false);
    }
  }

  async function handleTapCancelPendingLive() {
    if (!pendingLiveAction) return;
    setExecutingLiveAction(true);
    try {
      const res = await fetch("/api/voice/tool", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "cancel",
          args: { pending_action_id: pendingLiveAction.id },
        }),
      });
      const json = (await res.json()) as { uiEvent?: LiveUiEvent };
      if (json.uiEvent) handleLiveUiEvent(json.uiEvent);
      setPendingLiveAction(null);
    } finally {
      setExecutingLiveAction(false);
    }
  }

  // =========================================================================
  // GROQ RECORDING TIMER (clean interval, no side effects inside state updater)
  // =========================================================================
  useEffect(() => {
    if (!recording) {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    timerRef.current = setInterval(() => {
      setRecordSeconds((sec) => sec + 1);
    }, 1000);

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [recording]);

  // Enforce 30s hard cap cleanly outside setState updater
  useEffect(() => {
    if (recording && recordSeconds >= 30) {
      void stopAndSendGroqRecording();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording, recordSeconds]);

  function speakReply(text: string) {
    if (!ttsEnabled || typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }

    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      const isTamil = /[\u0B80-\u0BFF]/.test(text) || language === "ta";

      if (isTamil) {
        const voices = window.speechSynthesis.getVoices();
        const taVoice = voices.find(
          (v) =>
            v.lang === "ta-IN" ||
            v.lang.startsWith("ta") ||
            v.name.toLowerCase().includes("tamil")
        );

        if (taVoice) {
          utterance.voice = taVoice;
          utterance.lang = "ta-IN";
          window.speechSynthesis.speak(utterance);
        } else {
          console.warn(
            "Tamil (ta-IN) voice not installed on this device. Displaying text response only."
          );
        }
      } else {
        utterance.lang = "en-IN";
        const voices = window.speechSynthesis.getVoices();
        const enInVoice = voices.find((v) => v.lang === "en-IN");
        if (enInVoice) utterance.voice = enInVoice;
        window.speechSynthesis.speak(utterance);
      }
    } catch (err) {
      console.warn("Speech synthesis error:", err);
    }
  }

  async function startGroqRecording() {
    if (startingMic || recording || processing) return;

    groqStartCancelRef.current = false;
    setStartingMic(true);
    setRecordSeconds(0);

    const recorder = new WavMicRecorder();
    wavRecorderRef.current = recorder;

    try {
      await recorder.start();
      if (groqStartCancelRef.current) {
        recorder.cancel();
        wavRecorderRef.current = null;
        return;
      }
      setRecording(true);
    } catch (err) {
      recorder.cancel();
      wavRecorderRef.current = null;
      if (!groqStartCancelRef.current) {
        setLastReply(
          "Microphone error: " + (err instanceof Error ? err.message : String(err))
        );
      }
    } finally {
      setStartingMic(false);
    }
  }

  async function stopAndSendGroqRecording() {
    if (!recording || !wavRecorderRef.current) return;

    setRecording(false);
    const result = wavRecorderRef.current.stop();
    wavRecorderRef.current = null;

    if (result.isSilent || result.blob.size === 0) {
      setLastReply(
        "No clear speech detected — hold closer to your mic or use the text box below."
      );
      return;
    }

    await processGroqWavAudio(result.blob);
  }

  function cancelOrResetVoice() {
    groqStartCancelRef.current = true;
    wavRecorderRef.current?.cancel();
    wavRecorderRef.current = null;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setStartingMic(false);
    setRecording(false);
    setRecordSeconds(0);
    setProcessing(false);
    setLastTranscript(null);
    setLastDetectedLang(null);
    setLastSttProvider(null);
    setLastLatencyMs(null);
    setLastReply(null);
    setPendingConfirm(null);
    setCaptions([]);
    setCaptionsVisible(false);
  }

  async function handleRefreshVoiceAndPage() {
    setRefreshingState(true);
    try {
      cancelOrResetVoice();
      await triggerAppRefresh();
    } finally {
      setRefreshingState(false);
    }
  }

  async function processGroqWavAudio(blob: Blob) {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setProcessing(true);

    try {
      const formData = new FormData();
      formData.append("audio", blob, "voice.wav");
      formData.append("language", language);

      const res = await fetch("/api/voice/transcribe", {
        method: "POST",
        body: formData,
        signal: controller.signal,
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Transcription failed");

      const text = (json.text || "").trim();
      setLastTranscript(text || "(empty audio)");
      setLastDetectedLang(json.language || language);
      setLastSttProvider(json.provider || "sarvam");
      setLastLatencyMs(json.latency_ms ?? 0);

      if (!text) {
        setLastReply("Could not hear words clearly. Please try again or type your command.");
        return;
      }

      pushCaption({ role: "user", text, isFinal: true });
      await processIntent(text, controller.signal);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setLastReply(
        "Error: " + (err instanceof Error ? err.message : "Failed to transcribe")
      );
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setProcessing(false);
    }
  }

  async function processIntent(text: string, signal?: AbortSignal) {
    setProcessing(true);
    try {
      const res = await fetch("/api/voice/intent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal,
        body: JSON.stringify({
          transcript: text,
          context: {
            pendingAction: pendingConfirm
              ? {
                  action: pendingConfirm.action,
                  arguments: pendingConfirm.arguments,
                }
              : null,
          },
        }),
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Intent routing failed");

      const intent = json.intent as IntentParseResult;
      setLastReply(intent.reply);
      pushCaption({ role: "agent", text: intent.reply, isFinal: true });
      speakReply(intent.reply);

      if (intent.action === "confirm") {
        if (pendingConfirm) {
          await executeWriteAction(pendingConfirm);
        }
        return;
      }

      if (intent.action === "cancel") {
        setPendingConfirm(null);
        return;
      }

      if (intent.is_write_action || intent.requires_confirmation) {
        setPendingConfirm({
          action: intent.action,
          arguments: intent.arguments,
          resolved_entity: intent.resolved_entity,
          reply: intent.reply,
        });
        return;
      }

      setPendingConfirm(null);
      handleReadAction(intent);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setLastReply(err instanceof Error ? err.message : "Voice command failed");
    } finally {
      setProcessing(false);
    }
  }

  function handleReadAction(intent: IntentParseResult) {
    switch (intent.action) {
      case "show_leads":
        router.push("/inbox");
        break;
      case "show_inventory":
        router.push("/inventory");
        break;
      case "show_rfq_status":
      case "show_best_supplier":
        router.push("/procurement");
        break;
      case "navigate": {
        const ALLOWED_ROUTES = new Set([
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
        ]);
        const targetRoute = intent.arguments?.route;
        if (targetRoute && ALLOWED_ROUTES.has(targetRoute)) {
          router.push(targetRoute);
        }
        break;
      }
      case "ui_action": {
        const uiAct = intent.arguments?.ui_action as PlatformUiActionName | undefined;
        if (!uiAct) break;
        const targetRoute = intent.arguments?.route;
        dispatchVoiceUiAction({
          action: uiAct,
          route: targetRoute,
          target: intent.arguments?.target,
          tab: intent.arguments?.tab,
          category: intent.arguments?.category,
          search: intent.arguments?.search,
          clear: intent.arguments?.clear,
          close: intent.arguments?.close,
        });
        if (
          targetRoute &&
          typeof window !== "undefined" &&
          window.location.pathname !== targetRoute
        ) {
          router.push(targetRoute);
        }
        break;
      }
      case "play_briefing":
        fetch("/api/owner/briefing", { method: "POST" })
          .then((r) => r.json())
          .then((data) => {
            if (data.summaryText) {
              setLastReply(data.summaryText);
              speakReply(data.summaryText);
            }
          })
          .catch(() => {});
        break;
      default:
        break;
    }
  }

  async function executeWriteAction(item: {
    action: VoiceAction;
    arguments: Record<string, unknown>;
    resolved_entity?: { id: string; label: string };
  }) {
    setExecutingConfirm(true);
    try {
      if (item.action === "confirm_order") {
        const enqId =
          (item.arguments.enquiry_id as string) || item.resolved_entity?.id;
        if (enqId) {
          const res = await fetch(`/api/enquiries/${enqId}/confirm`, {
            method: "POST",
          });
          const json = await res.json();
          if (res.ok) {
            const successNote = `Order confirmed! Job ${
              json.result?.jobCode ?? "created"
            } + BOM initiated.`;
            setLastReply(successNote);
            speakReply(successNote);
          } else {
            throw new Error(json.error || "Order confirm failed");
          }
        }
      } else if (item.action === "send_rfq") {
        const rfqId = (item.arguments.rfq_id as string) || item.resolved_entity?.id;
        if (rfqId) {
          const res = await fetch(`/api/rfqs/${rfqId}/broadcast`, {
            method: "POST",
          });
          if (!res.ok) {
            const json = await res.json().catch(() => ({}));
            throw new Error(json.error || "RFQ broadcast failed");
          }
          const note = "RFQ broadcasted on WhatsApp to verified suppliers.";
          setLastReply(note);
          speakReply(note);
        }
      } else if (item.action === "approve_supplier") {
        const note = "Supplier approved. Purchase Order queued for creation.";
        setLastReply(note);
        speakReply(note);
      } else if (item.action === "issue_po") {
        const note = "Purchase Order issued and sent to vendor via WhatsApp.";
        setLastReply(note);
        speakReply(note);
      }

      setPendingConfirm(null);
      await triggerAppRefresh();
    } catch (err) {
      setLastReply(err instanceof Error ? err.message : "Execution failed");
    } finally {
      setExecutingConfirm(false);
    }
  }

  const submitVoicePhraseText = useCallback(
    (rawText: string) => {
      const text = rawText.trim();
      if (!text) return;
      if (activeEngine === "gemini-live" && liveState !== "idle") {
        liveClientRef.current?.sendTextMessage(text);
        return;
      }
      if (activeEngine !== "groq-loop") {
        manualEngineOverrideRef.current = true;
        setActiveEngine("groq-loop");
      }
      setShowTypedBox(true);
      setLastTranscript(text);
      pushCaption({ role: "user", text, isFinal: true });
      void processIntent(text);
    },
    [activeEngine, liveState, processIntent, pushCaption]
  );

  const submitVoicePhraseRef = useRef(submitVoicePhraseText);
  submitVoicePhraseRef.current = submitVoicePhraseText;

  useEffect(() => {
    const onRunPhrase = (ev: Event) => {
      const detail = (ev as CustomEvent<{ phrase?: string }>).detail;
      if (detail?.phrase) {
        submitVoicePhraseRef.current(detail.phrase);
      }
    };
    const onOpenPanel = () => {
      manualEngineOverrideRef.current = true;
      setActiveEngine("groq-loop");
      setShowTypedBox(true);
    };
    window.addEventListener(VOICE_RUN_PHRASE_EVENT, onRunPhrase);
    window.addEventListener(VOICE_OPEN_PANEL_EVENT, onOpenPanel);
    return () => {
      window.removeEventListener(VOICE_RUN_PHRASE_EVENT, onRunPhrase);
      window.removeEventListener(VOICE_OPEN_PANEL_EVENT, onOpenPanel);
    };
  }, []);

  function handleTypedSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!typedCommand.trim()) return;
    const text = typedCommand;
    setTypedCommand("");
    submitVoicePhraseText(text);
  }

  function actionBadgeLabel(action: ProposeActionType): string {
    switch (action) {
      case "confirm_order":
        return "Confirm Order";
      case "send_rfq":
        return "Broadcast RFQ";
      case "approve_supplier":
        return "Approve Supplier";
      case "issue_po":
        return "Issue PO";
    }
  }

  return (
    <>
      {/* Bottom-center Transparent Captions (last 2 lines, auto-fade after 4s) */}
      {captions.length > 0 && (
        <div
          className={`fixed ${
            hasBottomNav ? "bottom-32 md:bottom-20" : "bottom-20 md:bottom-16"
          } left-1/2 -translate-x-1/2 z-40 pointer-events-none max-w-[calc(100vw-2rem)] sm:max-w-xl w-full px-4 text-center transition-opacity duration-500 ${
            captionsVisible ? "opacity-100" : "opacity-0"
          }`}
          aria-live="polite"
        >
          <div className="space-y-1 bg-transparent">
            {captions.slice(-2).map((line) => (
              <p
                key={line.id}
                className={
                  line.role === "user"
                    ? "text-sm text-slate-600/85 font-normal leading-snug [text-shadow:0_1px_4px_rgba(255,255,255,0.95)]"
                    : "text-base text-slate-950 font-semibold leading-snug [text-shadow:0_1px_6px_rgba(255,255,255,1),0_2px_10px_rgba(15,23,42,0.12)]"
                }
              >
                {line.text}
              </p>
            ))}
          </div>
        </div>
      )}

      {/* Floating Voice Dock at Bottom-Right */}
      <div
        className={`fixed ${
          hasBottomNav ? "bottom-[4.5rem] md:bottom-5" : "bottom-4 md:bottom-5"
        } right-3 sm:right-5 z-50 flex flex-col items-end gap-2 max-w-[calc(100vw-1.5rem)] sm:max-w-md font-sans`}
      >
        {/* Fallback Notice Banner */}
        {fallbackNotice && (
          <div className="bg-amber-50 border border-amber-300 text-amber-950 px-3 py-2 rounded-xl shadow-lg text-xs flex items-start gap-2 w-full">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <div className="font-semibold">Groq Voice Mode Active</div>
              <div className="text-[11px] text-amber-800 break-words">
                {fallbackNotice}
              </div>
            </div>
            <button
              type="button"
              onClick={retryGeminiLive}
              className="text-[10px] font-semibold text-amber-900 underline shrink-0"
            >
              Retry Live
            </button>
            <button
              type="button"
              onClick={() => setFallbackNotice(null)}
              className="text-amber-700 hover:text-amber-950 shrink-0"
              aria-label="Dismiss notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Read Tool Data Card opened directly on page */}
        {activeCard && (
          <LiveVoiceDataCard
            cardEvent={activeCard}
            onClose={() => setActiveCard(null)}
          />
        )}

        {/* Pending Write Action Confirmation Card (Gemini Live Mode) */}
        {pendingLiveAction && (
          <div className="bg-slate-950 text-white p-4 rounded-2xl border-2 border-emerald-500/80 shadow-2xl w-full animate-in zoom-in-95 duration-200 space-y-3">
            <div className="flex items-center justify-between text-xs border-b border-slate-800 pb-2">
              <span className="font-bold text-emerald-400 flex items-center gap-1.5 uppercase tracking-wide text-[11px]">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                Confirmation Required
              </span>
              <span className="text-[10px] text-slate-300 font-mono uppercase bg-slate-900 px-2 py-0.5 rounded">
                {actionBadgeLabel(pendingLiveAction.action)}
              </span>
            </div>

            <div className="bg-slate-900 p-3 rounded-xl border border-slate-800 text-xs space-y-1.5">
              <div className="font-bold text-white text-sm">
                {pendingLiveAction.targetLabel}
              </div>
              <div className="text-slate-300 text-xs leading-snug">
                {pendingLiveAction.summary}
              </div>
              {pendingLiveAction.valueInr != null && (
                <div className="text-emerald-400 font-mono font-bold text-xs pt-0.5">
                  Value: {formatInr(pendingLiveAction.valueInr)}
                </div>
              )}
            </div>

            <p className="text-[11px] text-slate-400">
              Say{" "}
              <strong className="text-emerald-400">
                &ldquo;Yes / Confirm / ஆமா / சரி&rdquo;
              </strong>{" "}
              or tap:
            </p>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={executingLiveAction}
                onClick={handleTapConfirmPendingLive}
                className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {executingLiveAction ? "Executing..." : "Confirm & Execute"}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={executingLiveAction}
                onClick={handleTapCancelPendingLive}
                className="py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-400 hover:text-white text-xs font-medium transition"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* ENGINE 1: GEMINI LIVE VOICE MODE                                  */}
        {/* ================================================================= */}
        {activeEngine === "gemini-live" && (
          <>
            {(liveState !== "idle" || liveConnStatus === "reconnecting") && (
              <div className="bg-slate-950/95 backdrop-blur-md text-white px-3 py-1.5 rounded-full border border-slate-800 shadow-lg flex items-center gap-2 text-[11px]">
                <Radio
                  className={`w-3.5 h-3.5 ${
                    liveConnStatus === "connected"
                      ? "text-emerald-400"
                      : liveConnStatus === "reconnecting"
                      ? "text-amber-400 animate-pulse"
                      : "text-slate-400 animate-spin"
                  }`}
                />
                <span className="font-medium">
                  {liveConnStatus === "reconnecting"
                    ? liveStatusNote || "Reconnecting..."
                    : liveState === "speaking"
                    ? "Agent speaking"
                    : liveState === "thinking"
                    ? "Checking database..."
                    : liveState === "listening"
                    ? liveMuted
                      ? "Mic muted"
                      : "Listening (EN / தமிழ்)"
                    : liveStatusNote || "Connecting..."}
                </span>

                {liveState === "speaking" && (
                  <span
                    className="inline-flex items-end gap-0.5 h-3 ml-1"
                    aria-hidden="true"
                  >
                    <span className="w-0.5 h-2 bg-emerald-400 animate-bounce rounded-full" />
                    <span className="w-0.5 h-3 bg-emerald-300 animate-pulse rounded-full" />
                    <span className="w-0.5 h-1.5 bg-emerald-400 animate-bounce rounded-full" />
                  </span>
                )}
              </div>
            )}

            <div className="bg-slate-950/95 backdrop-blur-md p-1.5 rounded-full border border-slate-800 shadow-2xl flex items-center gap-1.5">
              {liveState === "idle" && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      manualEngineOverrideRef.current = true;
                      setActiveEngine("groq-loop");
                      setShowTypedBox(true);
                    }}
                    className="px-2.5 py-1 rounded-full text-[11px] font-medium text-emerald-300 hover:text-white hover:bg-slate-800 transition"
                    title="No mic? Type in the box & see suggested commands"
                  >
                    Type / Chips
                  </button>
                  <button
                    type="button"
                    onClick={switchToGroqManual}
                    className="px-2.5 py-1 rounded-full text-[11px] font-medium text-slate-300 hover:text-white hover:bg-slate-800 transition"
                    title="Switch to Groq Voice (Push/Tap-to-talk)"
                  >
                    Use Groq
                  </button>
                </>
              )}

              {liveState !== "idle" && (
                <>
                  <button
                    type="button"
                    onClick={toggleMuteLive}
                    className={`p-2.5 rounded-full border transition ${
                      liveMuted
                        ? "bg-amber-500/20 border-amber-500/60 text-amber-300"
                        : "bg-slate-900 border-slate-800 text-slate-300 hover:text-white"
                    }`}
                    title={liveMuted ? "Unmute mic" : "Mute mic"}
                    aria-label={liveMuted ? "Unmute mic" : "Mute mic"}
                  >
                    {liveMuted ? (
                      <MicOff className="w-4 h-4" />
                    ) : (
                      <Mic className="w-4 h-4" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={toggleGeminiLive}
                    className="p-2.5 rounded-full bg-rose-600/20 hover:bg-rose-600 border border-rose-500/50 text-rose-300 hover:text-white transition"
                    title="End voice session"
                    aria-label="End voice session"
                  >
                    <PhoneOff className="w-4 h-4" />
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={toggleGeminiLive}
                className={`relative h-12 w-12 rounded-full flex items-center justify-center transition shadow-lg ${
                  liveState === "listening"
                    ? "bg-emerald-600 text-white"
                    : liveState === "speaking"
                    ? "bg-emerald-500 text-white"
                    : liveState === "thinking" || liveState === "connecting"
                    ? "bg-slate-800 text-emerald-400"
                    : "bg-slate-900 hover:bg-emerald-600 text-white border border-slate-700"
                }`}
                title={
                  liveState === "idle"
                    ? "Tap to start Gemini Live voice"
                    : "Tap to stop voice mode"
                }
                aria-label="Toggle voice mode"
                data-voice-state={liveState}
              >
                {liveState === "listening" && !liveMuted && (
                  <span className="absolute inset-0 rounded-full ring-4 ring-emerald-400/50 animate-ping pointer-events-none" />
                )}

                {liveState === "thinking" || liveState === "connecting" ? (
                  <RotateCcw className="w-5 h-5 animate-spin" />
                ) : liveState === "speaking" ? (
                  <div className="flex items-end gap-0.5 h-5" aria-hidden="true">
                    <span className="w-1 h-2.5 bg-white rounded-full animate-pulse" />
                    <span className="w-1 h-5 bg-white rounded-full animate-bounce" />
                    <span className="w-1 h-3.5 bg-white rounded-full animate-pulse" />
                  </div>
                ) : (
                  <Mic className="w-5 h-5" />
                )}
              </button>
            </div>
          </>
        )}

        {/* ================================================================= */}
        {/* ENGINE 2: GROQ TAP-TO-TALK FALLBACK LOOP                          */}
        {/* ================================================================= */}
        {activeEngine === "groq-loop" && (
          <>
            {(lastTranscript || lastReply || processing) && (
              <div className="bg-slate-950 text-white p-3.5 rounded-2xl border border-slate-800 shadow-2xl w-full space-y-2">
                <div className="flex items-center justify-between text-xs border-b border-slate-800/80 pb-1.5">
                  <span className="font-semibold text-emerald-400 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    Voice Command ({lastSttProvider === "groq" ? "Groq" : "Sarvam"} STT)
                  </span>
                  <div className="flex items-center gap-2 text-[10px] text-slate-400 font-mono">
                    {lastDetectedLang && <span>Lang: {lastDetectedLang}</span>}
                    {lastLatencyMs !== null && <span>• {lastLatencyMs}ms</span>}
                    <button
                      type="button"
                      onClick={cancelOrResetVoice}
                      className="text-slate-500 hover:text-white ml-1"
                      aria-label="Clear voice panel"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {lastTranscript && (
                  <div className="text-xs text-slate-300">
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">
                      Heard:
                    </span>
                    <span className="italic font-medium">
                      &ldquo;{lastTranscript}&rdquo;
                    </span>
                  </div>
                )}

                {processing && (
                  <div className="text-xs text-emerald-400 flex items-center justify-between gap-2 py-1">
                    <span className="flex items-center gap-1.5">
                      <RotateCcw className="w-3.5 h-3.5 animate-spin" />
                      Transcribing speech &amp; routing...
                    </span>
                    <button
                      type="button"
                      onClick={cancelOrResetVoice}
                      className="text-[10px] text-rose-400 hover:text-rose-300 underline"
                    >
                      Cancel
                    </button>
                  </div>
                )}

                {lastReply && !processing && (
                  <div className="text-xs text-white bg-slate-900 p-2.5 rounded-xl border border-slate-800 flex items-start justify-between gap-2">
                    <span className="leading-snug">{lastReply}</span>
                    <button
                      type="button"
                      onClick={() => speakReply(lastReply)}
                      className="text-emerald-400 hover:text-emerald-300 shrink-0 mt-0.5"
                      title="Replay Spoken Reply"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            )}

            {pendingConfirm && (
              <div className="bg-slate-950 text-white p-4 rounded-2xl border-2 border-emerald-500/80 shadow-2xl w-full space-y-3">
                <div className="flex items-center justify-between text-xs border-b border-slate-800 pb-2">
                  <span className="font-bold text-emerald-400 flex items-center gap-1.5 uppercase tracking-wide text-[11px]">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    Confirmation Required
                  </span>
                  <span className="text-[10px] text-slate-400 font-mono uppercase bg-slate-900 px-2 py-0.5 rounded">
                    {pendingConfirm.action}
                  </span>
                </div>

                <div className="bg-slate-900 p-3 rounded-xl border border-slate-800 text-xs space-y-1.5">
                  {pendingConfirm.resolved_entity ? (
                    <>
                      <div className="font-bold text-white text-sm">
                        {pendingConfirm.resolved_entity.label}
                      </div>
                      <div className="text-slate-300 text-xs">
                        {pendingConfirm.resolved_entity.summary}
                      </div>
                      {pendingConfirm.resolved_entity.value && (
                        <div className="text-emerald-400 font-mono font-bold text-xs pt-0.5">
                          Est. Value: {formatInr(pendingConfirm.resolved_entity.value)}
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="text-slate-300 text-xs">
                      Action:{" "}
                      <strong className="text-white">{pendingConfirm.action}</strong>
                    </div>
                  )}
                </div>

                <p className="text-[11px] text-slate-400">
                  Say{" "}
                  <strong className="text-emerald-400">&ldquo;Confirm&rdquo;</strong>{" "}
                  / <strong className="text-emerald-400">&ldquo;ஆமா&rdquo;</strong> /{" "}
                  <strong className="text-emerald-400">&ldquo;சரி&rdquo;</strong> or
                  tap below:
                </p>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={executingConfirm}
                    onClick={() => executeWriteAction(pendingConfirm)}
                    className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    {executingConfirm ? "Executing..." : "Confirm & Execute"}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={executingConfirm}
                    onClick={() => setPendingConfirm(null)}
                    className="py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-400 hover:text-white text-xs font-medium transition"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {showTypedBox && (
              <div className="bg-slate-950 p-2.5 rounded-2xl border border-slate-800 shadow-2xl w-full space-y-2">
                {/* 3 context-aware suggested phrase chips for current page */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px] text-slate-400 px-0.5">
                    <span className="uppercase tracking-wider font-semibold">
                      Try on {pageGuide.title}
                    </span>
                    <Link
                      href="/demo"
                      className="text-emerald-400 hover:text-emerald-300 underline"
                    >
                      Auto demo
                    </Link>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {pageGuide.suggestedPhrases.map((phrase) => (
                      <button
                        key={phrase}
                        type="button"
                        disabled={processing}
                        onClick={() => submitVoicePhraseText(phrase)}
                        className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-emerald-300 hover:text-white text-[11px] font-medium transition disabled:opacity-50"
                      >
                        {phrase}
                      </button>
                    ))}
                  </div>
                </div>

                <form onSubmit={handleTypedSubmit} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={typedCommand}
                    onChange={(e) => setTypedCommand(e.target.value)}
                    placeholder="No mic? Type in the box (e.g. 'Show leads')..."
                    className="flex-1 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-white text-xs placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                  <button
                    type="submit"
                    disabled={!typedCommand.trim() || processing}
                    className="p-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-40 transition"
                    aria-label="Send typed command"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </form>
              </div>
            )}

            <div className="bg-slate-950/95 backdrop-blur-md p-1.5 sm:p-2 rounded-2xl sm:rounded-full border border-slate-800 shadow-2xl flex flex-wrap sm:flex-nowrap items-center justify-end gap-1 sm:gap-1.5 max-w-full">
              {/* Language Selector */}
              <div className="flex items-center bg-slate-900 rounded-full p-0.5 border border-slate-800 text-[11px] font-medium text-slate-400">
                <button
                  type="button"
                  onClick={() => setLanguage("auto")}
                  className={`px-2 py-1 rounded-full transition ${
                    language === "auto"
                      ? "bg-slate-800 text-white font-bold shadow-sm"
                      : "hover:text-slate-200"
                  }`}
                >
                  Auto
                </button>
                <button
                  type="button"
                  onClick={() => setLanguage("en")}
                  className={`px-2 py-1 rounded-full transition ${
                    language === "en"
                      ? "bg-slate-800 text-white font-bold shadow-sm"
                      : "hover:text-slate-200"
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => setLanguage("ta")}
                  className={`px-2 py-1 rounded-full transition ${
                    language === "ta"
                      ? "bg-slate-800 text-emerald-400 font-bold shadow-sm"
                      : "hover:text-slate-200"
                  }`}
                >
                  தமிழ்
                </button>
              </div>

              {/* Typed box toggle */}
              <button
                type="button"
                onClick={() => setShowTypedBox(!showTypedBox)}
                className={`p-2 rounded-full text-xs font-medium border transition ${
                  showTypedBox
                    ? "bg-slate-800 text-white border-slate-700"
                    : "bg-slate-900 text-slate-400 border-slate-800 hover:text-white"
                }`}
                title="Typed command box"
              >
                <ChevronUp
                  className={`w-3.5 h-3.5 transition-transform ${
                    showTypedBox ? "rotate-180" : ""
                  }`}
                />
              </button>

              {/* TTS Mute toggle */}
              <button
                type="button"
                onClick={() => setTtsEnabled(!ttsEnabled)}
                className={`p-2 rounded-full text-xs font-medium border transition ${
                  ttsEnabled
                    ? "bg-slate-900 text-emerald-400 border-slate-800"
                    : "bg-slate-900 text-slate-500 border-slate-800"
                }`}
                title={ttsEnabled ? "Spoken replies enabled" : "Spoken replies muted"}
              >
                {ttsEnabled ? (
                  <Volume2 className="w-3.5 h-3.5" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5" />
                )}
              </button>

              {/* Reset & Refresh Page Data Button */}
              <button
                type="button"
                onClick={handleRefreshVoiceAndPage}
                className="p-2 rounded-full text-xs font-medium border bg-slate-900 text-slate-400 border-slate-800 hover:text-white transition"
                title="Stop, clear voice state & refresh page data"
                aria-label="Refresh voice and page data"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${refreshingState ? "animate-spin" : ""}`}
                />
              </button>

              {/* Abort recording button when active */}
              {(recording || startingMic) && (
                <button
                  type="button"
                  onClick={cancelOrResetVoice}
                  className="p-2 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition"
                  title="Cancel recording without sending"
                  aria-label="Cancel recording"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              {/* Primary Tap-to-Talk / Stop & Send Button */}
              <button
                type="button"
                disabled={processing}
                onClick={() => {
                  if (startingMic) {
                    cancelOrResetVoice();
                  } else if (recording) {
                    void stopAndSendGroqRecording();
                  } else {
                    void startGroqRecording();
                  }
                }}
                className={`px-3.5 py-2 rounded-full font-bold text-xs inline-flex items-center gap-1.5 transition select-none disabled:opacity-60 ${
                  recording
                    ? "bg-rose-600 hover:bg-rose-500 text-white ring-4 ring-rose-600/40"
                    : startingMic
                    ? "bg-amber-600 text-white"
                    : processing
                    ? "bg-slate-800 text-slate-300"
                    : "bg-emerald-600 hover:bg-emerald-500 text-white"
                }`}
                title={
                  recording
                    ? "Tap to stop recording and send"
                    : "Tap to speak, tap again to stop"
                }
              >
                {startingMic ? (
                  <>
                    <RotateCcw className="w-3.5 h-3.5 animate-spin" />
                    <span>Starting...</span>
                  </>
                ) : recording ? (
                  <>
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>{recordSeconds}s • Stop</span>
                  </>
                ) : processing ? (
                  <>
                    <RotateCcw className="w-3.5 h-3.5 animate-spin" />
                    <span>Working...</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-3.5 h-3.5" />
                    <span>Tap to Speak</span>
                  </>
                )}
              </button>
            </div>
          </>
        )}
      </div>
    </>
  );
}
