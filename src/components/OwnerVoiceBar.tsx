"use client";

import { useState } from "react";
import { formatInr } from "@/components/useAnchorState";
import { Customer, Enquiry } from "@/lib/types/domain";
import {
  ArrowRight,
  CheckCircle2,
  Mic,
  MicOff,
  Radio,
  Send,
  Sparkles,
  Volume2,
  X,
} from "lucide-react";

interface VoiceTarget {
  id: string;
  enquiry_code: string;
  customer_name: string;
  product_name: string;
  quantity: number;
  estimated_quote_inr: number;
  status: string;
}

interface SpeechRecognitionEventLike {
  results: { [index: number]: { [index: number]: { transcript: string } } };
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function OwnerVoiceBar({
  enquiries,
  customers,
  onCompleted,
}: {
  enquiries: Enquiry[];
  customers: Customer[];
  onCompleted: () => Promise<void>;
}) {
  const [lang, setLang] = useState<"en-IN" | "ta-IN">("en-IN");
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [confirmCard, setConfirmCard] = useState<VoiceTarget | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const openEnquiries = enquiries.filter(
    (e) => e.status !== "order_confirmed" && e.status !== "cancelled"
  );

  async function classifyTranscript(text: string) {
    if (!text.trim()) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/owner/voice-command", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript: text }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to classify");
      if (json.classification?.intent === "close_sale" && json.classification.target_enquiry) {
        setConfirmCard(json.classification.target_enquiry);
      } else {
        setConfirmCard(null);
        setStatusMsg(json.classification?.reason ?? "No close_sale intent recognized. Try saying 'Close sale for Shyamalan'.");
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Voice command processing failed");
    } finally {
      setBusy(false);
    }
  }

  function handlePushToTalk() {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setStatusMsg("Web Speech API not available in this browser. Use the typed command bar below.");
      return;
    }

    const recognition = new SpeechRec();
    recognition.lang = lang;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    setListening(true);
    setStatusMsg(null);

    recognition.onresult = (ev) => {
      const spoken = ev.results[0]?.[0]?.transcript ?? "";
      setTranscript(spoken);
      setListening(false);
      classifyTranscript(spoken);
    };
    recognition.onerror = (ev) => {
      setListening(false);
      setStatusMsg(`Speech recognition note (${ev.error ?? "error"}). You can type the command below.`);
    };
    recognition.onend = () => setListening(false);
    recognition.start();
  }

  async function handleConfirmCloseSale(enquiryId: string) {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/enquiries/${enquiryId}/close-sale`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Close sale failed");
      setConfirmCard(null);
      setStatusMsg(json.result.summary);
      await onCompleted();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Close sale failed");
    } finally {
      setBusy(false);
    }
  }

  function openFallbackConfirmCard(enq: Enquiry) {
    const cust = customers.find((c) => c.id === enq.customer_id);
    setConfirmCard({
      id: enq.id,
      enquiry_code: enq.enquiry_code,
      customer_name: cust?.name ?? "Customer",
      product_name: enq.product_name ?? "Modular Furniture",
      quantity: enq.quantity ?? 1,
      estimated_quote_inr: enq.estimated_quote_inr ?? (enq.quantity ?? 1) * 14500,
      status: enq.status,
    });
  }

  return (
    <div className="bg-slate-950 text-white rounded-xl border border-slate-800 shadow-elevated p-4 space-y-3">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            <Radio className="w-4 h-4 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-sm text-white tracking-tight">
                Owner Voice Command Center
              </span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold uppercase bg-slate-800 text-slate-300 border border-slate-700">
                Push-to-Talk
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Speak in English or Tamil: e.g. &ldquo;Close sale for Shyamalan&rdquo; or &ldquo;Order confirm pannu&rdquo;
            </p>
          </div>
        </div>

        {/* Language selector & Push to Talk button */}
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="flex items-center bg-slate-900 rounded-lg p-0.5 border border-slate-800">
            <button
              type="button"
              onClick={() => setLang("en-IN")}
              className={`px-2.5 py-1 rounded text-xs font-medium transition ${
                lang === "en-IN" ? "bg-slate-800 text-white shadow-sm" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              en-IN
            </button>
            <button
              type="button"
              onClick={() => setLang("ta-IN")}
              className={`px-2.5 py-1 rounded text-xs font-medium transition ${
                lang === "ta-IN" ? "bg-slate-800 text-emerald-400 shadow-sm" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              தமிழ் (ta-IN)
            </button>
          </div>

          <button
            type="button"
            onClick={handlePushToTalk}
            disabled={listening || busy}
            className={`inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2 rounded-lg text-xs font-semibold transition flex-1 sm:flex-initial ${
              listening
                ? "bg-rose-600 text-white ring-4 ring-rose-600/30 animate-pulse"
                : "bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm"
            }`}
          >
            {listening ? <MicOff className="w-4 h-4 animate-spin" /> : <Mic className="w-4 h-4" />}
            {listening ? "Listening to mic..." : "Push to Talk"}
          </button>
        </div>
      </div>

      {/* Input box & Fallback actions */}
      <div className="flex flex-col sm:flex-row gap-2 pt-1">
        <div className="relative flex-1">
          <input
            type="text"
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") classifyTranscript(transcript);
            }}
            placeholder="Type voice command fallback (e.g. 'Close sale for Shyamalan' or 'ENQ-2026-101')..."
            className="w-full px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 font-sans"
          />
          {transcript && (
            <button
              type="button"
              onClick={() => setTranscript("")}
              className="absolute right-2.5 top-2.5 text-slate-500 hover:text-slate-300"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <button
          type="button"
          disabled={busy || !transcript.trim()}
          onClick={() => classifyTranscript(transcript)}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold disabled:opacity-40 transition border border-slate-700"
        >
          <Send className="w-3.5 h-3.5 text-emerald-400" /> Run
        </button>

        {openEnquiries[0] && (
          <button
            type="button"
            disabled={busy}
            onClick={() => openFallbackConfirmCard(openEnquiries[0])}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-950/80 hover:bg-emerald-900 border border-emerald-700/60 text-emerald-300 text-xs font-semibold transition"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Quick Close ({openEnquiries[0].enquiry_code})
          </button>
        )}
      </div>

      {statusMsg && (
        <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Single Confirm Card for intent=close_sale */}
      {confirmCard && (
        <div className="p-4 rounded-xl bg-slate-900 border border-emerald-500/40 space-y-3 animate-in fade-in duration-200">
          <div className="flex items-center justify-between text-xs border-b border-slate-800 pb-2">
            <span className="font-semibold text-emerald-400 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              CONFIRM ORDER &amp; AUTONOMOUS PLANNING: {confirmCard.enquiry_code}
            </span>
            <button
              type="button"
              onClick={() => setConfirmCard(null)}
              className="text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-slate-950 p-3 rounded-lg border border-slate-800">
            <div>
              <span className="text-[10px] uppercase font-semibold text-slate-500 block">Customer</span>
              <strong className="text-white text-xs">{confirmCard.customer_name}</strong>
            </div>
            <div>
              <span className="text-[10px] uppercase font-semibold text-slate-500 block">Product</span>
              <strong className="text-white text-xs truncate block">{confirmCard.product_name}</strong>
            </div>
            <div>
              <span className="text-[10px] uppercase font-semibold text-slate-500 block">Quantity</span>
              <strong className="text-white text-xs">{confirmCard.quantity} units</strong>
            </div>
            <div>
              <span className="text-[10px] uppercase font-semibold text-slate-500 block">Est. Value</span>
              <strong className="text-emerald-400 text-xs font-mono">
                {formatInr(confirmCard.estimated_quote_inr)}
              </strong>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-slate-400">
              One confirmation triggers: Planning Agent &rarr; BOM &rarr; Inventory Check &rarr; Shortage PR &rarr; Automatic RFQ Broadcast.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleConfirmCloseSale(confirmCard.id)}
              className="w-full sm:w-auto px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition shadow-card flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {busy ? "Running Automated Pipeline..." : "Confirm & Execute Chain"}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
