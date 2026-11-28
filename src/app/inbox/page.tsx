"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { BaileysPanel } from "@/components/BaileysPanel";
import { formatInr, formatTimeAgo, useAnchorState } from "@/components/useAnchorState";
import { CheckCircle2, Image as ImageIcon, MessageSquare, Send, Sparkles } from "lucide-react";

const SAMPLE_PROMPTS = [
  "Hi, we need 30 Modular Teak Executive Workstations delivered to Pune in 18 days. Budget around 4.5 lakh.",
  "Can you please share sample photos and specs for the Burma Teak finish?",
  "Looks great! Please confirm the order and proceed.",
];

export default function InboxPage() {
  const { state, meta, refresh } = useAnchorState();
  const [phone, setPhone] = useState("919025013913");
  const [senderName, setSenderName] = useState("Shyamalan T");
  const [messageText, setMessageText] = useState("");
  const [sending, setSending] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const pendingApprovals = state?.approvals.filter((a) => a.status === "pending") ?? [];

  // Auto-sync inbound/outbound WhatsApp stream every 5s when Baileys is active
  useEffect(() => {
    if (meta?.whatsappProvider !== "baileys") return;
    const id = setInterval(() => {
      refresh();
    }, 5000);
    return () => clearInterval(id);
  }, [meta?.whatsappProvider, refresh]);

  async function handleSendCustomerMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!messageText.trim()) return;
    setSending(true);
    try {
      const res = await fetch("/api/enquiries/simulate-message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fromPhone: phone, senderName, body: messageText }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed");
      setFeedback(
        `Sales Agent (${json.result.providerUsed}) replied & updated ${json.result.enquiry.enquiry_code}`
      );
      setMessageText("");
      await refresh();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Error");
    } finally {
      setSending(false);
    }
  }

  async function handleConfirmOrder(enquiryId: string) {
    setConfirmingId(enquiryId);
    try {
      const res = await fetch(`/api/enquiries/${enquiryId}/confirm`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to confirm");
      setFeedback(
        `Order confirmed -> Created ${json.result.job.job_code} + BOM${
          json.result.pr ? ` + ${json.result.pr.pr_number}` : ""
        }`
      );
      await refresh();
    } finally {
      setConfirmingId(null);
    }
  }

  return (
    <AppShell
      meta={meta}
      waConnection={state?.whatsapp_connections[0]}
      pendingApprovalsCount={pendingApprovals.length}
      onResetDemo={refresh}
    >
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold text-slate-900">WhatsApp Enquiry Inbox</h1>
            <p className="text-sm text-slate-600">
              Sales Agent extracts product, qty, specs, location, budget & handles sample requests within the 24h WhatsApp window.
            </p>
          </div>
          <Link
            href="/samples"
            className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50"
          >
            <ImageIcon className="w-3.5 h-3.5 text-emerald-600" />
            View Customer Sample Gallery
          </Link>
        </div>

        {feedback && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex items-center justify-between">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              {feedback}
            </span>
            <button onClick={() => setFeedback(null)} className="text-xs underline">
              Close
            </button>
          </div>
        )}

        <BaileysPanel onActivity={refresh} />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Enquiries List */}
          <div className="lg:col-span-7 space-y-3">
            {(state?.enquiries ?? [])
              .slice()
              .reverse()
              .map((enq) => {
                const cust = state?.customers.find((c) => c.id === enq.customer_id);
                return (
                  <div key={enq.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-slate-800">
                            {enq.enquiry_code}
                          </span>
                          <span className="px-2 py-0.5 text-[11px] rounded-full bg-blue-50 text-blue-700 font-medium">
                            {enq.status.replace(/_/g, " ")}
                          </span>
                          {enq.sample_requested && (
                            <span className="px-2 py-0.5 text-[11px] rounded-full bg-amber-50 text-amber-800 font-medium">
                              Sample {enq.sample_sent ? "Sent" : "Requested"}
                            </span>
                          )}
                        </div>
                        <div className="font-semibold text-sm text-slate-900 mt-1">
                          {cust?.name ?? "Customer"} • {cust?.company_name ?? cust?.whatsapp_phone}
                        </div>
                      </div>
                      <span className="text-xs text-slate-400">{formatTimeAgo(enq.updated_at)}</span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs bg-slate-50 p-3 rounded-lg">
                      <div>
                        <span className="text-slate-500">Product:</span>{" "}
                        <span className="font-medium text-slate-900">{enq.product_name ?? "TBD"}</span>
                      </div>
                      <div>
                        <span className="text-slate-500">Qty:</span>{" "}
                        <span className="font-medium text-slate-900">{enq.quantity ?? "TBD"}</span>
                      </div>
                      <div>
                        <span className="text-slate-500">Location:</span>{" "}
                        <span className="font-medium text-slate-900">{enq.delivery_location ?? "TBD"}</span>
                      </div>
                      <div>
                        <span className="text-slate-500">Deadline:</span>{" "}
                        <span className="font-medium text-slate-900">{enq.deadline ?? "TBD"}</span>
                      </div>
                      <div>
                        <span className="text-slate-500">Est. Quote:</span>{" "}
                        <span className="font-medium text-slate-900">
                          {formatInr(enq.estimated_quote_inr)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500">Missing:</span>{" "}
                        <span className="font-medium text-amber-700">
                          {enq.missing_fields.length > 0 ? enq.missing_fields.join(", ") : "Complete"}
                        </span>
                      </div>
                    </div>

                    <div className="text-xs text-slate-600 whitespace-pre-line bg-slate-50/50 border border-slate-100 rounded p-2.5">
                      {enq.raw_message}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-slate-500">
                        Specs: {enq.specifications ?? "Pending"}
                      </span>
                      {enq.status !== "order_confirmed" && (
                        <button
                          onClick={() => handleConfirmOrder(enq.id)}
                          disabled={confirmingId === enq.id}
                          className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                        >
                          {confirmingId === enq.id
                            ? "Planning BOM..."
                            : "Owner Confirm Order → Create Job & BOM"}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
          </div>

          {/* Right: Customer WhatsApp Simulator & Conversation Thread */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-sm flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-emerald-600" />
                  Inbound WhatsApp Message Simulator
                </h2>
                <span className="text-[11px] font-mono text-slate-500">
                  LLM: {meta?.llmProvider ?? "groq"}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {SAMPLE_PROMPTS.map((p, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setMessageText(p)}
                    className="text-[11px] px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-left"
                  >
                    Prompt #{idx + 1}
                  </button>
                ))}
              </div>

              <form onSubmit={handleSendCustomerMessage} className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={senderName}
                    onChange={(e) => setSenderName(e.target.value)}
                    placeholder="Customer Name"
                    className="px-3 py-1.5 text-xs rounded-lg border border-slate-200"
                  />
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="WhatsApp Phone"
                    className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 font-mono"
                  />
                </div>
                <textarea
                  rows={3}
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  placeholder="Type a customer WhatsApp message (e.g., 'Need 30 executive teak desks in Pune next month, please send sample photos')..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <button
                  type="submit"
                  disabled={sending}
                  className="w-full flex items-center justify-center gap-2 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  {sending ? "Sales Agent Processing..." : "Send as Customer WhatsApp"}
                </button>
              </form>
            </div>

            {/* Live WhatsApp Thread */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
              <h3 className="font-semibold text-sm flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-emerald-600" />
                WhatsApp Message Stream
              </h3>
              <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                {(state?.whatsapp_messages ?? [])
                  .slice()
                  .reverse()
                  .slice(0, 12)
                  .map((m) => (
                    <div
                      key={m.id}
                      className={`p-2.5 rounded-lg text-xs ${
                        m.direction === "inbound"
                          ? "bg-slate-100 text-slate-900 mr-6"
                          : "bg-emerald-50 border border-emerald-100 text-emerald-950 ml-6"
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] text-slate-500 mb-1">
                        <span className="font-semibold uppercase">
                          {m.direction} • {m.counterparty_role} ({m.counterparty_phone})
                        </span>
                        <span>
                          {m.message_type} • {m.status}
                        </span>
                      </div>
                      <div className="whitespace-pre-line">{m.body}</div>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
