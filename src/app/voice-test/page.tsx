"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { useAnchorState } from "@/components/useAnchorState";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Globe,
  Mic,
  MicOff,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  Volume2,
} from "lucide-react";

interface TranscribeResultCard {
  setting: "auto" | "en" | "ta";
  label: string;
  transcript: string;
  detectedLanguage: string;
  latencyMs: number;
  provider: string;
  error?: string;
  loading: boolean;
}

export default function VoiceTestPage() {
  const { state, meta, refresh } = useAnchorState();
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [runningComparison, setRunningComparison] = useState(false);
  const [manualText, setManualText] = useState("");
  const [intentOutput, setIntentOutput] = useState<{
    action: string;
    arguments: Record<string, unknown>;
    reply: string;
    requires_confirmation: boolean;
    confidence: number;
  } | null>(null);
  const [intentLoading, setIntentLoading] = useState(false);

  const [cards, setCards] = useState<Record<"auto" | "en" | "ta", TranscribeResultCard>>({
    auto: {
      setting: "auto",
      label: "Auto-Detect Language",
      transcript: "",
      detectedLanguage: "—",
      latencyMs: 0,
      provider: "groq",
      loading: false,
    },
    en: {
      setting: "en",
      label: "Forced English (en)",
      transcript: "",
      detectedLanguage: "—",
      latencyMs: 0,
      provider: "groq",
      loading: false,
    },
    ta: {
      setting: "ta",
      label: "Forced Tamil (ta)",
      transcript: "",
      detectedLanguage: "—",
      latencyMs: 0,
      provider: "groq",
      loading: false,
    },
  });

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const audioElementRef = useRef<HTMLAudioElement | null>(null);

  // Enforce 30-second recording cap (protects against exceeding 25 MB payload)
  useEffect(() => {
    if (recording) {
      timerRef.current = setInterval(() => {
        setRecordSeconds((prev) => {
          if (prev >= 30) {
            stopRecording();
            return 30;
          }
          return prev + 1;
        });
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [recording]);

  async function startRecording() {
    try {
      setAudioUrl(null);
      setAudioBlob(null);
      setRecordSeconds(0);
      setIntentOutput(null);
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
        if (e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      recorder.onstop = () => {
        const fullBlob = new Blob(audioChunksRef.current, { type: mimeType });
        setAudioBlob(fullBlob);
        const url = URL.createObjectURL(fullBlob);
        setAudioUrl(url);

        // Stop all audio tracks
        stream.getTracks().forEach((track) => track.stop());

        // Run side-by-side benchmark on this audio
        runSideBySideTranscription(fullBlob);
      };

      recorder.start(250);
      setRecording(true);
    } catch (err) {
      alert("Microphone access denied or unavailable: " + (err instanceof Error ? err.message : String(err)));
    }
  }

  function stopRecording() {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  }

  async function runSingleTranscription(blob: Blob, lang: "auto" | "en" | "ta") {
    const formData = new FormData();
    formData.append("audio", blob, "sample.webm");
    formData.append("language", lang);

    setCards((prev) => ({
      ...prev,
      [lang]: { ...prev[lang], loading: true, error: undefined },
    }));

    try {
      const res = await fetch("/api/voice/transcribe", {
        method: "POST",
        body: formData,
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || `Failed (${res.status})`);
      }

      setCards((prev) => ({
        ...prev,
        [lang]: {
          ...prev[lang],
          transcript: json.text || "(No speech detected)",
          detectedLanguage: json.language || lang,
          latencyMs: json.latency_ms || 0,
          provider: json.provider || "groq",
          loading: false,
        },
      }));

      return json.text;
    } catch (err) {
      setCards((prev) => ({
        ...prev,
        [lang]: {
          ...prev[lang],
          error: err instanceof Error ? err.message : "Transcription failed",
          loading: false,
        },
      }));
      return null;
    }
  }

  async function runSideBySideTranscription(blob: Blob) {
    setRunningComparison(true);
    try {
      const [autoText] = await Promise.all([
        runSingleTranscription(blob, "auto"),
        runSingleTranscription(blob, "en"),
        runSingleTranscription(blob, "ta"),
      ]);

      if (autoText) {
        classifyVoiceIntent(autoText);
      }
    } finally {
      setRunningComparison(false);
    }
  }

  async function classifyVoiceIntent(text: string) {
    if (!text.trim()) return;
    setIntentLoading(true);
    try {
      const res = await fetch("/api/voice/intent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript: text }),
      });
      const json = await res.json();
      if (res.ok && json.intent) {
        setIntentOutput(json.intent);
      }
    } finally {
      setIntentLoading(false);
    }
  }

  function handleReplayAudio() {
    if (audioUrl) {
      if (!audioElementRef.current) {
        audioElementRef.current = new Audio(audioUrl);
      } else {
        audioElementRef.current.src = audioUrl;
      }
      audioElementRef.current.play();
    }
  }

  const sampleCommands = [
    { label: "Close Sale (English)", text: "Confirm order for Shyamalan" },
    { label: "Check Stock (English)", text: "Show inventory and stock status" },
    { label: "RFQ Broadcast (Tanglish)", text: "Job 201 ku RFQ broadcast pannu" },
    { label: "Confirm Order (Tamil)", text: "ஷ்யாமலன் ஆர்டரை கன்ஃபர்ம் பண்ணு" },
    { label: "Show Leads (Tamil)", text: "வாடிக்கையாளர் பட்டியல் காட்டு" },
    { label: "Affirmative (Tamil)", text: "ஆமா சரி" },
  ];

  return (
    <AppShell
      meta={meta}
      waConnection={state?.whatsapp_connections[0]}
      pendingApprovalsCount={state?.approvals.filter((a) => a.status === "pending").length ?? 0}
      onResetDemo={refresh}
    >
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-emerald-100 text-emerald-800">
                <Mic className="w-5 h-5" />
              </span>
              <h1 className="text-xl font-bold text-slate-900">
                Voice Benchmark &amp; STT Lab
              </h1>
            </div>
            <p className="text-xs text-slate-600 mt-1">
              Record a sentence to run it concurrently across Groq Whisper-large-v3 settings (Auto, Forced English, Forced Tamil).
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="px-3 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
              Provider: <strong className="text-slate-900 font-mono">Groq Whisper-large-v3</strong>
            </span>
          </div>
        </div>

        {/* Recording Console */}
        <div className="bg-slate-950 text-white rounded-2xl border border-slate-800 p-6 space-y-5 shadow-elevated">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={recording ? stopRecording : startRecording}
                className={`p-4 rounded-full transition-all shadow-card flex items-center justify-center ${
                  recording
                    ? "bg-rose-600 hover:bg-rose-500 animate-pulse ring-4 ring-rose-600/40"
                    : "bg-emerald-600 hover:bg-emerald-500"
                }`}
              >
                {recording ? <MicOff className="w-6 h-6 text-white" /> : <Mic className="w-6 h-6 text-white" />}
              </button>

              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-sm text-white">
                    {recording ? "Recording..." : "Push / Tap to Record"}
                  </span>
                  {recording && (
                    <span className="text-xs font-mono font-bold text-rose-400 bg-rose-950/80 px-2 py-0.5 rounded border border-rose-800">
                      {recordSeconds}s / 30s max
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  Speak in English, Tamil (தமிழ்), or Tanglish. Max 30s (25 MB limit enforced).
                </p>
              </div>
            </div>

            {audioUrl && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleReplayAudio}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-emerald-400 text-xs font-semibold inline-flex items-center gap-2 transition"
                >
                  <Play className="w-4 h-4 fill-emerald-400 text-emerald-400" />
                  Replay Audio
                </button>
                {audioBlob && (
                  <button
                    type="button"
                    disabled={runningComparison}
                    onClick={() => runSideBySideTranscription(audioBlob)}
                    className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium inline-flex items-center gap-1.5 transition"
                  >
                    <RotateCcw className={`w-3.5 h-3.5 ${runningComparison ? "animate-spin" : ""}`} />
                    Re-run
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Sample quick tests fallback */}
          <div className="pt-3 border-t border-slate-800/80">
            <span className="text-[11px] uppercase font-semibold text-slate-500 block mb-2">
              Or test intent classification with pre-configured phrases:
            </span>
            <div className="flex flex-wrap gap-2">
              {sampleCommands.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => {
                    setManualText(s.text);
                    classifyVoiceIntent(s.text);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 text-xs transition"
                >
                  <strong className="text-emerald-400">{s.label}:</strong> {s.text}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 3-Way Side-by-Side Comparison Grid */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Globe className="w-4 h-4 text-emerald-600" />
              Side-by-Side Language Decoding Benchmark
            </h2>
            <span className="text-xs text-slate-500">
              {runningComparison ? "Decoding all 3 streams..." : "Independent Groq Whisper runs"}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {(["auto", "en", "ta"] as const).map((key) => {
              const card = cards[key];
              return (
                <div
                  key={key}
                  className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3 flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <span className="font-bold text-xs text-slate-900">{card.label}</span>
                      <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        {card.setting}
                      </span>
                    </div>

                    <div className="min-h-[90px] p-3 rounded-lg bg-slate-50 border border-slate-100 text-xs text-slate-900 font-sans leading-relaxed">
                      {card.loading ? (
                        <div className="text-slate-400 flex items-center gap-2 py-6 justify-center">
                          <RotateCcw className="w-4 h-4 animate-spin text-emerald-600" />
                          Transcribing...
                        </div>
                      ) : card.error ? (
                        <div className="text-rose-600 flex items-start gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{card.error}</span>
                        </div>
                      ) : card.transcript ? (
                        card.transcript
                      ) : (
                        <span className="text-slate-400 italic">No audio recorded yet</span>
                      )}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 grid grid-cols-2 gap-2 text-[11px] text-slate-500 font-mono">
                    <div>
                      Lang: <strong className="text-slate-800">{card.detectedLanguage}</strong>
                    </div>
                    <div className="text-right">
                      Latency: <strong className="text-emerald-700">{card.latencyMs} ms</strong>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Intent Router Test Output */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-600" />
              Intent Router &amp; Action Classification
            </h2>
            {intentLoading && <span className="text-xs text-slate-400">Classifying...</span>}
          </div>

          {intentOutput ? (
            <div className="space-y-3 animate-in fade-in">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200/70 text-xs">
                <div>
                  <span className="text-[10px] uppercase font-semibold text-slate-400 block">Classified Action</span>
                  <strong className="text-slate-900 font-mono text-sm">{intentOutput.action}</strong>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-semibold text-slate-400 block">Write Action Gate</span>
                  <span
                    className={`inline-block mt-0.5 px-2 py-0.5 rounded text-[11px] font-bold uppercase ${
                      intentOutput.requires_confirmation
                        ? "bg-amber-100 text-amber-900 border border-amber-300"
                        : "bg-emerald-100 text-emerald-900 border border-emerald-300"
                    }`}
                  >
                    {intentOutput.requires_confirmation ? "Requires Owner Confirm" : "Immediate Read"}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-semibold text-slate-400 block">Confidence</span>
                  <strong className="text-emerald-700 font-mono">
                    {(intentOutput.confidence * 100).toFixed(0)}%
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-semibold text-slate-400 block">Arguments</span>
                  <div className="font-mono text-[11px] text-slate-700 truncate">
                    {Object.keys(intentOutput.arguments).length > 0
                      ? JSON.stringify(intentOutput.arguments)
                      : "None"}
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 text-xs flex items-center justify-between">
                <div>
                  <span className="text-[10px] uppercase font-bold text-emerald-800 block">Spoken Reply Output:</span>
                  <div className="text-sm font-semibold mt-0.5">{intentOutput.reply}</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const utterance = new SpeechSynthesisUtterance(intentOutput.reply);
                    utterance.lang = /[\u0B80-\u0BFF]/.test(intentOutput.reply) ? "ta-IN" : "en-IN";
                    window.speechSynthesis?.speak(utterance);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-medium inline-flex items-center gap-1.5 shadow-sm"
                >
                  <Volume2 className="w-3.5 h-3.5" /> Speak
                </button>
              </div>
            </div>
          ) : (
            <div className="text-xs text-slate-400 py-4 text-center">
              Record a sentence above or click a sample phrase to test intent extraction.
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
