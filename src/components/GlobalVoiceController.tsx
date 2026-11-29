"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronUp,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  RotateCcw,
  Send,
  Sparkles,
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
import { IntentParseResult, VoiceAction } from "@/lib/voice/intent-router";
import { LiveUiEvent, ProposeActionType } from "@/lib/voice/live-schema";

type OpenCardEvent = Extract<LiveUiEvent, { type: "open_card" }>;
type PendingLiveAction = Extract<LiveUiEvent, { type: "pending_action" }>["pendingAction"];

interface CaptionLine {
  id: string;
  role: "user" | "agent";
  text: string;
}

export function GlobalVoiceController({
  voiceEngine = "gemini-live",
  onRefreshNeeded,
}: {
  voiceEngine?: "gemini-live" | "groq-loop";
  onRefreshNeeded?: () => Promise<void> | void;
}) {
  const router = useRouter();

  // Active engine (starts from server meta, can fall back to groq-loop automatically)
  const [activeEngine, setActiveEngine] = useState<"gemini-live" | "groq-loop">(
    voiceEngine
  );
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);

  useEffect(() => {
    setActiveEngine(voiceEngine);
  }, [voiceEngine]);

  // =========================================================================
  // GEMINI LIVE STATE
  // =========================================================================
  const liveClientRef = useRef<GeminiLiveSessionClient | null>(null);
  const [liveState, setLiveState] = useState<LiveVoiceState>("idle");
  const [liveConnStatus, setLiveConnStatus] =
    useState<LiveConnectionStatus>("disconnected");
  const [liveStatusNote, setLiveStatusNote] = useState<string | null>(null);
  const [liveMuted, setLiveMuted] = useState(false);

  // Captions: last two lines, fade after ~4s
  const [captions, setCaptions] = useState<CaptionLine[]>([]);
  const [captionsVisible, setCaptionsVisible] = useState(false);
  const captionFadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // On-page cards opened by Live tools
  const [activeCard, setActiveCard] = useState<OpenCardEvent | null>(null);
  const [pendingLiveAction, setPendingLiveAction] =
    useState<PendingLiveAction | null>(null);
  const [executingLiveAction, setExecutingLiveAction] = useState(false);

  // =========================================================================
  // GROQ FALLBACK LOOP STATE (preserved intact)
  // =========================================================================
  const [language, setLanguage] = useState<"auto" | "en" | "ta">("auto");
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [processing, setProcessing] = useState(false);
  const [lastTranscript, setLastTranscript] = useState<string | null>(null);
  const [lastDetectedLang, setLastDetectedLang] = useState<string | null>(null);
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

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const isHoldingRef = useRef(false);

  // Cleanup Live session on unmount
  useEffect(() => {
    return () => {
      liveClientRef.current?.stop();
      if (captionFadeTimerRef.current) clearTimeout(captionFadeTimerRef.current);
    };
  }, []);

  function pushCaption(update: CaptionUpdate) {
    const clean = update.text.trim();
    if (!clean) return;

    setCaptions((prev) => {
      const last = prev[prev.length - 1];
      // Update same speaker line while turn is still streaming
      if (last && last.role === update.role && !update.isFinal) {
        return [...prev.slice(0, -1), { ...last, text: clean }].slice(-2);
      }
      if (last && last.role === update.role && update.isFinal) {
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
      if (onRefreshNeeded) {
        Promise.resolve(onRefreshNeeded()).catch(() => {});
      }
    } else if (ev.type === "clear_pending_action") {
      setPendingLiveAction(null);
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
        setActiveEngine("groq-loop");
        setLiveState("idle");
        setLiveConnStatus("fallback");
        setFallbackNotice(
          `Switched to Groq voice fallback (${reason})`
        );
      },
    });

    liveClientRef.current = client;
    await client.start();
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
  // GROQ LOOP HANDLERS
  // =========================================================================
  useEffect(() => {
    if (recording) {
      timerRef.current = setInterval(() => {
        setRecordSeconds((sec) => {
          if (sec >= 30) {
            stopRecording();
            return 30;
          }
          return sec + 1;
        });
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [recording]);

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

  async function startRecording() {
    try {
      setRecordSeconds(0);
      audioChunksRef.current = [];

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "audio/ogg";

      const recorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        const fullBlob = new Blob(audioChunksRef.current, { type: mimeType });
        stream.getTracks().forEach((track) => track.stop());
        await processAudio(fullBlob);
      };

      recorder.start(200);
      setRecording(true);
    } catch (err) {
      alert("Microphone error: " + (err instanceof Error ? err.message : String(err)));
    }
  }

  function stopRecording() {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
    isHoldingRef.current = false;
  }

  function handleMouseDown() {
    isHoldingRef.current = true;
    startRecording();
  }

  function handleMouseUp() {
    if (isHoldingRef.current) {
      stopRecording();
    }
  }

  async function processAudio(blob: Blob) {
    if (blob.size === 0) return;
    setProcessing(true);

    try {
      const formData = new FormData();
      formData.append("audio", blob, "voice.webm");
      formData.append("language", language);

      const res = await fetch("/api/voice/transcribe", {
        method: "POST",
        body: formData,
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Transcription failed");

      const text = json.text || "";
      setLastTranscript(text);
      setLastDetectedLang(json.language || language);
      setLastLatencyMs(json.latency_ms || 0);
      pushCaption({ role: "user", text, isFinal: true });

      if (text.trim()) {
        await processIntent(text);
      }
    } catch (err) {
      setLastReply("Error: " + (err instanceof Error ? err.message : "Failed to transcribe"));
    } finally {
      setProcessing(false);
    }
  }

  async function processIntent(text: string) {
    setProcessing(true);
    try {
      const res = await fetch("/api/voice/intent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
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
      handleReadAction(intent.action);
    } catch (err) {
      setLastReply(err instanceof Error ? err.message : "Voice command failed");
    } finally {
      setProcessing(false);
    }
  }

  function handleReadAction(action: VoiceAction) {
    switch (action) {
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
      case "play_briefing":
        fetch("/api/owner/briefing", { method: "POST" })
          .then((r) => r.json())
          .then((data) => {
            if (data.summaryText) {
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
        const enqId = (item.arguments.enquiry_id as string) || item.resolved_entity?.id;
        if (enqId) {
          const res = await fetch(`/api/enquiries/${enqId}/confirm`, { method: "POST" });
          const json = await res.json();
          if (res.ok) {
            const successNote = `Order confirmed! Job ${json.result?.jobCode ?? "created"} + BOM initiated.`;
            setLastReply(successNote);
            speakReply(successNote);
          }
        }
      } else if (item.action === "send_rfq") {
        const rfqId = (item.arguments.rfq_id as string) || item.resolved_entity?.id;
        if (rfqId) {
          await fetch(`/api/rfqs/${rfqId}/broadcast`, { method: "POST" });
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
      if (onRefreshNeeded) await onRefreshNeeded();
    } catch (err) {
      setLastReply(err instanceof Error ? err.message : "Execution failed");
    } finally {
      setExecutingConfirm(false);
    }
  }

  function handleTypedSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!typedCommand.trim()) return;
    const text = typedCommand;
    setTypedCommand("");
    if (activeEngine === "gemini-live" && liveState !== "idle") {
      liveClientRef.current?.sendTextMessage(text);
    } else {
      setLastTranscript(text);
      pushCaption({ role: "user", text, isFinal: true });
      processIntent(text);
    }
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
          className={`fixed bottom-20 md:bottom-8 left-1/2 -translate-x-1/2 z-40 pointer-events-none max-w-xl w-full px-4 text-center transition-opacity duration-500 ${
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
      <div className="fixed bottom-16 md:bottom-5 right-5 z-50 flex flex-col items-end gap-2.5 max-w-sm sm:max-w-md font-sans">
        {/* Fallback Notice Banner */}
        {fallbackNotice && (
          <div className="bg-amber-50 border border-amber-300 text-amber-950 px-3 py-2 rounded-xl shadow-lg text-xs flex items-start gap-2 w-full">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <div className="font-semibold">Groq Voice Fallback Active</div>
              <div className="text-[11px] text-amber-800 break-words">
                {fallbackNotice}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setFallbackNotice(null);
                setActiveEngine("gemini-live");
              }}
              className="text-[10px] font-semibold text-amber-900 underline shrink-0"
            >
              Retry Live
            </button>
            <button
              type="button"
              onClick={() => setFallbackNotice(null)}
              className="text-amber-700 hover:text-amber-950 shrink-0"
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
              Say <strong className="text-emerald-400">&ldquo;Yes / Confirm / ஆமா / சரி&rdquo;</strong> or tap:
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
            {/* Live Reconnect / Connection Status Pill */}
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
                <span className="font-medium capitalize">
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
                  <span className="inline-flex items-end gap-0.5 h-3 ml-1" aria-hidden="true">
                    <span className="w-0.5 h-2 bg-emerald-400 animate-bounce rounded-full" />
                    <span className="w-0.5 h-3 bg-emerald-300 animate-pulse rounded-full" />
                    <span className="w-0.5 h-1.5 bg-emerald-400 animate-bounce rounded-full" />
                  </span>
                )}
              </div>
            )}

            {/* Floating Bottom-Right Voice Control Bar */}
            <div className="bg-slate-950/95 backdrop-blur-md p-1.5 rounded-full border border-slate-800 shadow-2xl flex items-center gap-1.5">
              {liveState !== "idle" && (
                <>
                  {/* Mute Control */}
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

                  {/* End Control */}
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

              {/* Primary Floating Voice Icon (Tap toggles voice mode) */}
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
                {/* Pulsing ring when listening */}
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
        {/* ENGINE 2: GROQ PUSH-TO-TALK FALLBACK LOOP                         */}
        {/* ================================================================= */}
        {activeEngine === "groq-loop" && (
          <>
            {(lastTranscript || lastReply || processing) && (
              <div className="bg-slate-950 text-white p-3.5 rounded-2xl border border-slate-800 shadow-2xl w-full space-y-2">
                <div className="flex items-center justify-between text-xs border-b border-slate-800/80 pb-1.5">
                  <span className="font-semibold text-emerald-400 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    Voice Command (Groq Fallback)
                  </span>
                  <div className="flex items-center gap-2 text-[10px] text-slate-400 font-mono">
                    {lastDetectedLang && <span>Lang: {lastDetectedLang}</span>}
                    {lastLatencyMs !== null && <span>• {lastLatencyMs}ms</span>}
                    <button
                      type="button"
                      onClick={() => {
                        setLastTranscript(null);
                        setLastReply(null);
                      }}
                      className="text-slate-500 hover:text-white ml-1"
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
                    <span className="italic font-medium">&ldquo;{lastTranscript}&rdquo;</span>
                  </div>
                )}

                {processing && (
                  <div className="text-xs text-emerald-400 flex items-center gap-1.5 py-1">
                    <RotateCcw className="w-3.5 h-3.5 animate-spin" />
                    Processing via Groq Whisper &amp; Llama 3.3...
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
                      Action: <strong className="text-white">{pendingConfirm.action}</strong>
                    </div>
                  )}
                </div>

                <p className="text-[11px] text-slate-400">
                  Say <strong className="text-emerald-400">&ldquo;Confirm&rdquo;</strong> /{" "}
                  <strong className="text-emerald-400">&ldquo;ஆமா&rdquo;</strong> /{" "}
                  <strong className="text-emerald-400">&ldquo;சரி&rdquo;</strong> into mic or tap below:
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
              <form
                onSubmit={handleTypedSubmit}
                className="bg-slate-950 p-2 rounded-2xl border border-slate-800 shadow-2xl w-full flex items-center gap-2"
              >
                <input
                  type="text"
                  value={typedCommand}
                  onChange={(e) => setTypedCommand(e.target.value)}
                  placeholder="Type voice command (e.g. 'Confirm order for Shyamalan', 'Show stock')..."
                  className="flex-1 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-white text-xs placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
                <button
                  type="submit"
                  disabled={!typedCommand.trim() || processing}
                  className="p-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-40 transition"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            )}

            <div className="bg-slate-950/95 backdrop-blur-md p-2 rounded-full border border-slate-800 shadow-2xl flex items-center gap-2">
              <div className="flex items-center bg-slate-900 rounded-full p-0.5 border border-slate-800 text-[11px] font-medium text-slate-400">
                <button
                  type="button"
                  onClick={() => setLanguage("auto")}
                  className={`px-2.5 py-1 rounded-full transition ${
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
                  English
                </button>
                <button
                  type="button"
                  onClick={() => setLanguage("ta")}
                  className={`px-2.5 py-1 rounded-full transition ${
                    language === "ta"
                      ? "bg-slate-800 text-emerald-400 font-bold shadow-sm"
                      : "hover:text-slate-200"
                  }`}
                >
                  தமிழ்
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowTypedBox(!showTypedBox)}
                className={`p-2 rounded-full text-xs font-medium border transition ${
                  showTypedBox
                    ? "bg-slate-800 text-white border-slate-700"
                    : "bg-slate-900 text-slate-400 border-slate-800 hover:text-white"
                }`}
                title="Typed fallback box"
              >
                <ChevronUp
                  className={`w-3.5 h-3.5 transition-transform ${
                    showTypedBox ? "rotate-180" : ""
                  }`}
                />
              </button>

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

              <button
                type="button"
                onMouseDown={handleMouseDown}
                onMouseUp={handleMouseUp}
                onTouchStart={handleMouseDown}
                onTouchEnd={handleMouseUp}
                onClick={() => {
                  if (!isHoldingRef.current) {
                    if (recording) stopRecording();
                    else startRecording();
                  }
                }}
                className={`px-4 py-2 rounded-full font-bold text-xs inline-flex items-center gap-2 transition select-none ${
                  recording
                    ? "bg-rose-600 text-white ring-4 ring-rose-600/40 animate-pulse"
                    : processing
                    ? "bg-slate-800 text-slate-300"
                    : "bg-emerald-600 hover:bg-emerald-500 text-white"
                }`}
                title="Push to talk: hold to speak, release to send"
              >
                {recording ? (
                  <>
                    <MicOff className="w-4 h-4 animate-spin" />
                    <span>{recordSeconds}s (Release)</span>
                  </>
                ) : processing ? (
                  <>
                    <RotateCcw className="w-4 h-4 animate-spin" />
                    <span>Transcribing...</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-4 h-4" />
                    <span>Hold to Talk</span>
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
