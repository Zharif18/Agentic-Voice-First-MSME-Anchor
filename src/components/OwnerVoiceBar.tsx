"use client";

import { useState } from "react";
import { formatInr } from "@/components/useAnchorState";
import { Customer, Enquiry } from "@/lib/types/domain";
import { CheckCircle2, Mic, MicOff, Send } from "lucide-react";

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
        setStatusMsg(json.classification?.reason ?? "No close_sale intent detected.");
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Voice command failed");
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
      setStatusMsg("Web Speech API unavailable in this browser — use the typed command or Close Sale button below.");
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
      setStatusMsg(`Speech error (${ev.error ?? "unknown"}) — use typed Close sale fallback.`);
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
      product_name: enq.product_name ?? "Custom Furniture",
      quantity: enq.quantity ?? 1,
      estimated_quote_inr: enq.estimated_quote_inr ?? (enq.quantity ?? 1) * 14500,
      status: enq.status,
    });
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold text-sm text-slate-900">
            Owner Voice Command (Push-to-Talk)
          </h2>
          <p className="text-xs text-slate-500">
            Say e.g. &ldquo;Close sale for Shyamalan&rdquo; (ta-IN / en-IN) or use the typed fallback.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={lang}
            onChange={(e) => setLang(e.target.value as "en-IN" | "ta-IN")}
            className="px-2 py-1.5 rounded-lg border border-slate-200 text-xs bg-white"
          >
            <option value="en-IN">English (en-IN)</option>
            <option value="ta-IN">தமிழ் (ta-IN)</option>
          </select>
          <button
            type="button"
            onClick={handlePushToTalk}
            disabled={listening || busy}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white ${
              listening ? "bg-rose-600 animate-pulse" : "bg-slate-900 hover:bg-slate-800"
            }`}
          >
            {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            {listening ? "Listening..." : "Push to Talk"}
          </button>
        </div>
      </div>

      {/* Typed command & quick Close Sale fallback */}
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
          placeholder="Type voice command fallback (e.g. 'Close sale for ENQ-2026-101')..."
          className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
        />
        <button
          type="button"
          disabled={busy || !transcript.trim()}
          onClick={() => classifyTranscript(transcript)}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium disabled:opacity-50"
        >
          <Send className="w-3.5 h-3.5" /> Run Command
        </button>
        {openEnquiries[0] && (
          <button
            type="button"
            disabled={busy}
            onClick={() => openFallbackConfirmCard(openEnquiries[0])}
            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
          >
            Close sale ({openEnquiries[0].enquiry_code})
          </button>
        )}
      </div>

      {statusMsg && (
        <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          {statusMsg}
        </div>
      )}

      {/* Single Confirm Card for intent=close_sale */}
      {confirmCard && (
        <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-blue-950 uppercase">
              Confirm Close Sale • {confirmCard.enquiry_code}
            </span>
            <button
              type="button"
              onClick={() => setConfirmCard(null)}
              className="text-slate-500 underline"
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs bg-white p-2.5 rounded-lg border border-blue-100">
            <div>
              <span className="text-slate-500 block">Customer</span>
              <strong className="text-slate-900">{confirmCard.customer_name}</strong>
            </div>
            <div>
              <span className="text-slate-500 block">Product</span>
              <strong className="text-slate-900">{confirmCard.product_name}</strong>
            </div>
            <div>
              <span className="text-slate-500 block">Quantity</span>
              <strong className="text-slate-900">{confirmCard.quantity} units</strong>
            </div>
            <div>
              <span className="text-slate-500 block">Est. Value</span>
              <strong className="text-emerald-700">
                {formatInr(confirmCard.estimated_quote_inr)}
              </strong>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleConfirmCloseSale(confirmCard.id)}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
          >
            {busy
              ? "Running Planning -> PR -> RFQ Broadcast..."
              : "Confirm: Plan Job -> Check Stock -> Approve PR & Broadcast RFQ"}
          </button>
        </div>
      )}
    </div>
  );
}
