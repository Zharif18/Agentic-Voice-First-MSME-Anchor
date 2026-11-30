"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { BaileysPanel } from "@/components/BaileysPanel";
import { formatInr, formatShortDate, formatTimeAgo, useAnchorState } from "@/components/useAnchorState";
import { useVoiceUiAction } from "@/components/useVoiceUiAction";
import { findBestFuzzyMatch } from "@/lib/voice/ui-actions";
import { Customer, Enquiry, WhatsAppMessage } from "@/lib/types/domain";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  Filter,
  MapPin,
  MessageCircle,
  MessageSquare,
  Package,
  Phone,
  Send,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  User,
  X,
} from "lucide-react";

export default function CustomerLeadsPage() {
  const { state, meta, refresh } = useAnchorState();
  const [activeTab, setActiveTab] = useState<"all" | "replied" | "pending" | "confirmed">("all");
  const [selectedEnquiry, setSelectedEnquiry] = useState<Enquiry | null>(null);
  const [replyText, setReplyText] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [showBaileysSettings, setShowBaileysSettings] = useState(false);

  // Auto-sync every 5s when Baileys is active so live customer replies pop up
  useEffect(() => {
    if (meta?.whatsappProvider !== "baileys") return;
    const interval = setInterval(() => {
      refresh();
    }, 5000);
    return () => clearInterval(interval);
  }, [meta?.whatsappProvider, refresh]);

  const enquiries = state?.enquiries ?? [];
  const customers = state?.customers ?? [];
  const products = state?.products ?? [];
  const messages = state?.whatsapp_messages ?? [];
  const jobs = state?.jobs ?? [];
  const pendingApprovals = state?.approvals.filter((a) => a.status === "pending") ?? [];

  useVoiceUiAction(
    ["filter_inbox_tab", "open_lead_chat", "toggle_whatsapp_settings"],
    (payload) => {
      if (payload.action === "filter_inbox_tab") {
        const tab = (payload.tab || payload.target || "all").toLowerCase();
        if (tab.includes("repl") || tab.includes("ready")) setActiveTab("replied");
        else if (tab.includes("pend") || tab.includes("await")) setActiveTab("pending");
        else if (tab.includes("conf")) setActiveTab("confirmed");
        else setActiveTab("all");
        return;
      }

      if (payload.action === "toggle_whatsapp_settings") {
        setShowBaileysSettings(payload.close ? false : !showBaileysSettings);
        return;
      }

      if (payload.action === "open_lead_chat") {
        if (payload.close) {
          setSelectedEnquiry(null);
          return;
        }
        const match = findBestFuzzyMatch(
          payload.target,
          enquiries,
          (e) => {
            const c = customers.find((cust) => cust.id === e.customer_id);
            return `${c?.name ?? ""} ${e.enquiry_code} ${e.product_name ?? ""}`;
          }
        );
        if (match) {
          setSelectedEnquiry(match);
          const cust = customers.find((c) => c.id === match.customer_id);
          setFeedback(`Opened WhatsApp thread for ${cust?.name ?? match.enquiry_code}.`);
        } else {
          setFeedback(
            payload.target
              ? `No customer lead found matching "${payload.target}".`
              : "Please specify which customer's chat to open."
          );
        }
      }
    },
    Boolean(state)
  );

  // Sort: "Replied & Interested" first, then newest enquiries
  const sortedEnquiries = [...enquiries].sort((a, b) => {
    const isReadyA = a.status === "awaiting_owner_followup" || a.status === "awaiting_owner_review";
    const isReadyB = b.status === "awaiting_owner_followup" || b.status === "awaiting_owner_review";
    if (isReadyA && !isReadyB) return -1;
    if (!isReadyA && isReadyB) return 1;
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });

  const filteredEnquiries = sortedEnquiries.filter((e) => {
    if (activeTab === "replied") {
      return e.status === "awaiting_owner_followup" || e.status === "awaiting_owner_review";
    }
    if (activeTab === "pending") {
      return e.status === "qualifying" || e.status === "enquiry_received";
    }
    if (activeTab === "confirmed") {
      return e.status === "order_confirmed";
    }
    return true;
  });

  const repliedCount = enquiries.filter(
    (e) => e.status === "awaiting_owner_followup" || e.status === "awaiting_owner_review"
  ).length;
  const pendingCount = enquiries.filter(
    (e) => e.status === "qualifying" || e.status === "enquiry_received"
  ).length;
  const confirmedCount = enquiries.filter((e) => e.status === "order_confirmed").length;

  async function handleConfirmOrder(enquiryId: string) {
    setConfirmingId(enquiryId);
    try {
      const res = await fetch(`/api/enquiries/${enquiryId}/confirm`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to confirm order");
      setFeedback(
        `Order confirmed! Created ${json.result.jobCode} + BOM. Planning Agent checked inventory and broadcasted RFQ to matching suppliers.`
      );
      await refresh();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Error confirming order");
    } finally {
      setConfirmingId(null);
    }
  }

  async function handleSendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedEnquiry || !replyText.trim()) return;
    const cust = customers.find((c) => c.id === selectedEnquiry.customer_id);
    if (!cust) return;

    setSendingReply(true);
    try {
      const res = await fetch("/api/enquiries/simulate-message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fromPhone: cust.whatsapp_phone,
          senderName: cust.name,
          body: replyText,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to send");
      setReplyText("");
      setFeedback(`Message sent to ${cust.name}!`);
      await refresh();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Failed to send");
    } finally {
      setSendingReply(false);
    }
  }

  // Find messages related to selected enquiry
  const selectedCustomer = selectedEnquiry
    ? customers.find((c) => c.id === selectedEnquiry.customer_id)
    : null;
  const selectedProduct = selectedEnquiry
    ? products.find((p) => p.id === selectedEnquiry.product_id)
    : null;
  const activeJob = selectedEnquiry
    ? jobs.find((j) => j.enquiry_id === selectedEnquiry.id)
    : null;

  const threadMessages = selectedCustomer
    ? messages
        .filter((m) => {
          const cleanCustPhone = custPhoneDigits(selectedCustomer.whatsapp_phone);
          const cleanCounter = custPhoneDigits(m.counterparty_phone);
          return (
            m.related_enquiry_id === selectedEnquiry?.id ||
            m.related_entity_id === selectedEnquiry?.id ||
            cleanCounter === cleanCustPhone
          );
        })
        .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
    : [];

  function custPhoneDigits(p?: string | null) {
    return (p ?? "").replace(/\D/g, "");
  }

  return (
    <AppShell
      meta={meta}
      waConnection={state?.whatsapp_connections[0]}
      pendingApprovalsCount={pendingApprovals.length}
      onResetDemo={refresh}
    >
      <div className="space-y-5">
        {/* Top Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-emerald-100 text-emerald-800">
                <MessageSquare className="w-5 h-5" />
              </span>
              <h1 className="text-xl font-bold text-slate-900">Customer Leads &amp; Inquiries</h1>
            </div>
            <p className="text-xs text-slate-600 mt-1">
              Live sheet of customers who clicked &ldquo;I&apos;m interested&rdquo; on the storefront. Review details, check replies, and confirm orders.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              onClick={() => setShowBaileysSettings(!showBaileysSettings)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 flex items-center gap-1.5 font-medium text-slate-700"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
              {showBaileysSettings ? "Hide WhatsApp Settings" : "WhatsApp Connection"}
            </button>
            <Link
              href="/shop"
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-medium flex items-center gap-1.5"
            >
              <ShoppingBag className="w-3.5 h-3.5 text-emerald-400" />
              Open Storefront
            </Link>
          </div>
        </div>

        {/* Optional Collapsible WhatsApp / Baileys Panel */}
        {showBaileysSettings && (
          <div className="animate-in fade-in duration-200">
            <BaileysPanel onActivity={refresh} />
          </div>
        )}

        {/* Global Feedback Banner */}
        {feedback && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 text-xs flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              {feedback}
            </span>
            <button onClick={() => setFeedback(null)} className="underline hover:no-underline font-medium">
              Dismiss
            </button>
          </div>
        )}

        {/* Summary Filter Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2">
          <button
            onClick={() => setActiveTab("all")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              activeTab === "all"
                ? "bg-slate-900 text-white"
                : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
            }`}
          >
            All Inquiries ({enquiries.length})
          </button>
          <button
            onClick={() => setActiveTab("replied")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              activeTab === "replied"
                ? "bg-emerald-600 text-white"
                : "bg-white border border-slate-200 text-emerald-700 hover:bg-emerald-50"
            }`}
          >
            <Sparkles className="w-3 h-3" />
            Replied &amp; Interested ({repliedCount})
          </button>
          <button
            onClick={() => setActiveTab("pending")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              activeTab === "pending"
                ? "bg-amber-600 text-white"
                : "bg-white border border-slate-200 text-amber-700 hover:bg-amber-50"
            }`}
          >
            <Clock className="w-3 h-3" />
            Awaiting Customer Reply ({pendingCount})
          </button>
          <button
            onClick={() => setActiveTab("confirmed")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              activeTab === "confirmed"
                ? "bg-blue-600 text-white"
                : "bg-white border border-slate-200 text-blue-700 hover:bg-blue-50"
            }`}
          >
            <CheckCircle2 className="w-3 h-3" />
            Orders Confirmed ({confirmedCount})
          </button>
        </div>

        {/* Mobile Leads Card List (< md) */}
        <div className="md:hidden space-y-3">
          {filteredEnquiries.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-xs text-slate-500">
              No customer leads found in this view. Submit a lead from the{" "}
              <Link href="/shop" className="text-emerald-600 underline font-medium">
                Storefront
              </Link>
              .
            </div>
          ) : (
            filteredEnquiries.map((enq) => {
              const cust = customers.find((c) => c.id === enq.customer_id);
              const prod = products.find((p) => p.id === enq.product_id);
              const isConfirmed = enq.status === "order_confirmed";
              const isReady =
                enq.status === "awaiting_owner_followup" ||
                enq.status === "awaiting_owner_review";
              const cPhone = custPhoneDigits(cust?.whatsapp_phone);
              const custMsgs = messages.filter(
                (m) =>
                  m.related_enquiry_id === enq.id ||
                  custPhoneDigits(m.counterparty_phone) === cPhone
              );
              const lastMsg = custMsgs[custMsgs.length - 1];

              return (
                <div
                  key={enq.id}
                  onClick={() => setSelectedEnquiry(enq)}
                  className={`bg-white rounded-xl border p-3.5 space-y-2.5 shadow-xs cursor-pointer ${
                    isReady ? "border-emerald-300 bg-emerald-50/20" : "border-slate-200"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono font-bold text-xs text-slate-900">
                          {enq.enquiry_code}
                        </span>
                        <span className="text-[10px] text-slate-500">
                          • {formatTimeAgo(enq.created_at)}
                        </span>
                      </div>
                      <div className="font-semibold text-sm text-slate-900 mt-0.5 truncate">
                        {cust?.name || "Customer"}
                      </div>
                      {cust?.company_name && (
                        <div className="text-[11px] text-slate-500 truncate">{cust.company_name}</div>
                      )}
                    </div>
                    {isConfirmed ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 shrink-0">
                        Order Placed
                      </span>
                    ) : isReady ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 shrink-0">
                        Replied &amp; Ready
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 shrink-0">
                        Awaiting Reply
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px] bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                    <div>
                      <span className="text-[10px] text-slate-400 block">Product</span>
                      <span className="font-medium text-slate-900 line-clamp-1">
                        {enq.product_name || prod?.name || "Modular Furniture"}
                      </span>
                      <span className="text-slate-600">{enq.quantity} units</span>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] text-slate-400 block">Est. Value</span>
                      <span className="font-bold text-emerald-700 font-mono">
                        {formatInr(enq.estimated_quote_inr ?? 0)}
                      </span>
                      <div className="text-[10px] text-slate-500 truncate">
                        {enq.delivery_location || cust?.city || "Pune"}
                      </div>
                    </div>
                  </div>

                  {lastMsg && (
                    <div className="text-[11px] text-slate-600 line-clamp-2 bg-slate-50/70 rounded px-2 py-1">
                      <span className={lastMsg.direction === "inbound" ? "font-semibold text-emerald-700" : "font-semibold text-slate-500"}>
                        {lastMsg.direction === "inbound" ? "Customer: " : "Bot: "}
                      </span>
                      {lastMsg.body}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => setSelectedEnquiry(enq)}
                      className="text-[11px] font-semibold text-slate-700 hover:text-slate-900 inline-flex items-center gap-1"
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                      Open Chat
                    </button>
                    {!isConfirmed && (
                      <button
                        type="button"
                        disabled={confirmingId === enq.id}
                        onClick={() => handleConfirmOrder(enq.id)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px] disabled:opacity-50 inline-flex items-center gap-1"
                      >
                        {confirmingId === enq.id ? "Placing..." : "Confirm Order"}
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Leads Sheet / Table (>= md) */}
        <div className="hidden md:block bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                <tr>
                  <th className="p-3 w-28">Code / Date</th>
                  <th className="p-3 w-48">Customer Name</th>
                  <th className="p-3 w-36">WhatsApp Number</th>
                  <th className="p-3 w-40">Delivery Location</th>
                  <th className="p-3 w-56">Product &amp; Qty</th>
                  <th className="p-3 w-28">Est. Value</th>
                  <th className="p-3 min-w-[200px]">Latest WhatsApp Status</th>
                  <th className="p-3 w-32">Status</th>
                  <th className="p-3 text-right w-44">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredEnquiries.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="p-8 text-center text-slate-500">
                      No customer leads found in this view. Submit a lead from the{" "}
                      <Link href="/shop" className="text-emerald-600 underline font-medium">
                        Storefront
                      </Link>
                      .
                    </td>
                  </tr>
                ) : (
                  filteredEnquiries.map((enq) => {
                    const cust = customers.find((c) => c.id === enq.customer_id);
                    const prod = products.find((p) => p.id === enq.product_id);
                    const isConfirmed = enq.status === "order_confirmed";
                    const isReady =
                      enq.status === "awaiting_owner_followup" ||
                      enq.status === "awaiting_owner_review";

                    // Find latest message for this customer
                    const cPhone = custPhoneDigits(cust?.whatsapp_phone);
                    const custMsgs = messages.filter(
                      (m) =>
                        m.related_enquiry_id === enq.id ||
                        custPhoneDigits(m.counterparty_phone) === cPhone
                    );
                    const lastMsg = custMsgs[custMsgs.length - 1];

                    return (
                      <tr
                        key={enq.id}
                        className={`hover:bg-slate-50/80 transition cursor-pointer ${
                          isReady ? "bg-emerald-50/30" : ""
                        }`}
                        onClick={() => setSelectedEnquiry(enq)}
                      >
                        {/* Code / Date */}
                        <td className="p-3">
                          <div className="font-mono font-bold text-slate-900">{enq.enquiry_code}</div>
                          <div className="text-[10px] text-slate-500">{formatTimeAgo(enq.created_at)}</div>
                        </td>

                        {/* Customer */}
                        <td className="p-3">
                          <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                            <User className="w-3 h-3 text-slate-400" />
                            {cust?.name || "Customer"}
                          </div>
                          {cust?.company_name && (
                            <div className="text-[11px] text-slate-500 truncate max-w-[160px]">
                              {cust.company_name}
                            </div>
                          )}
                        </td>

                        {/* WhatsApp Phone */}
                        <td className="p-3 font-mono text-[11px]">
                          <span className="inline-flex items-center gap-1 text-slate-800">
                            <Phone className="w-3 h-3 text-emerald-600" />
                            +{cust?.whatsapp_phone}
                          </span>
                        </td>

                        {/* Location / Address */}
                        <td className="p-3 text-slate-700">
                          <div className="flex items-center gap-1 truncate max-w-[140px]">
                            <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>{enq.delivery_location || cust?.city || "Not specified"}</span>
                          </div>
                        </td>

                        {/* Product & Qty */}
                        <td className="p-3">
                          <div className="font-medium text-slate-900 truncate max-w-[200px]">
                            {enq.product_name || prod?.name || "Modular Furniture"}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Qty: <strong className="text-slate-800">{enq.quantity} units</strong>
                            {enq.finish && ` • ${enq.finish}`}
                          </div>
                        </td>

                        {/* Est Value */}
                        <td className="p-3 font-semibold text-slate-900">
                          {formatInr(enq.estimated_quote_inr ?? 0)}
                        </td>

                        {/* Latest WhatsApp Message & Reply */}
                        <td className="p-3 text-slate-600">
                          {lastMsg ? (
                            <div className="truncate max-w-[260px] text-[11px]">
                              <span
                                className={`font-semibold mr-1 ${
                                  lastMsg.direction === "inbound"
                                    ? "text-emerald-700"
                                    : "text-slate-500"
                                }`}
                              >
                                {lastMsg.direction === "inbound" ? "Customer:" : "Bot:"}
                              </span>
                              {lastMsg.body}
                            </div>
                          ) : (
                            <span className="text-slate-400 italic text-[11px]">No message yet</span>
                          )}
                        </td>

                        {/* Status Badge */}
                        <td className="p-3">
                          {isConfirmed ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800">
                              Order Placed
                            </span>
                          ) : isReady ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 flex items-center gap-1 w-fit">
                              <Sparkles className="w-2.5 h-2.5" />
                              Replied &amp; Ready
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800">
                              Awaiting Reply
                            </span>
                          )}
                        </td>

                        {/* Action Button */}
                        <td className="p-3 text-right" onClick={(e) => e.stopPropagation()}>
                          {isConfirmed ? (
                            <span className="text-[11px] font-medium text-blue-700">
                              Job Active
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={confirmingId === enq.id}
                              onClick={() => handleConfirmOrder(enq.id)}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px] disabled:opacity-50 inline-flex items-center gap-1"
                            >
                              {confirmingId === enq.id ? "Placing..." : "Confirm Order"}
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* WhatsApp Conversation Slide-over Drawer */}
        {selectedEnquiry && selectedCustomer && (
          <div className="fixed inset-0 z-50 bg-black/40 flex justify-end">
            <div className="bg-white w-full max-w-lg h-full shadow-2xl flex flex-col justify-between animate-in slide-in-from-right duration-200">
              {/* Drawer Header */}
              <div className="p-4 border-b border-slate-200 flex items-start justify-between bg-slate-900 text-white">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-800 text-emerald-400">
                      {selectedEnquiry.enquiry_code}
                    </span>
                    <span className="text-xs text-slate-300">
                      {selectedEnquiry.status.replace(/_/g, " ")}
                    </span>
                  </div>
                  <h3 className="font-bold text-base mt-1">{selectedCustomer.name}</h3>
                  <div className="text-xs text-slate-300 flex items-center gap-2 mt-0.5 font-mono">
                    <Phone className="w-3 h-3 text-emerald-400" />
                    +{selectedCustomer.whatsapp_phone}
                    {selectedCustomer.city && ` • ${selectedCustomer.city}`}
                  </div>
                </div>
                <button
                  onClick={() => setSelectedEnquiry(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Inquiry Details Banner */}
              <div className="p-3 bg-slate-50 border-b border-slate-200 text-xs space-y-1">
                <div className="flex justify-between items-center">
                  <span className="font-semibold text-slate-800">
                    {selectedEnquiry.quantity}x {selectedEnquiry.product_name}
                  </span>
                  <span className="font-bold text-emerald-700">
                    {formatInr(selectedEnquiry.estimated_quote_inr ?? 0)}
                  </span>
                </div>
                <div className="text-slate-600 text-[11px]">
                  Specs: {selectedEnquiry.specifications || "Standard"}
                  {selectedEnquiry.delivery_location && ` • Destination: ${selectedEnquiry.delivery_location}`}
                </div>
              </div>

              {/* WhatsApp Messages Scrollable Body */}
              <div className="flex-1 p-4 overflow-y-auto space-y-3 bg-slate-100">
                <div className="text-center">
                  <span className="text-[10px] uppercase tracking-wider text-slate-500 bg-white/80 px-2.5 py-1 rounded-full border border-slate-200">
                    Live WhatsApp Thread
                  </span>
                </div>

                {threadMessages.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    No WhatsApp messages found for this lead.
                  </div>
                ) : (
                  threadMessages.map((msg) => {
                    const isInbound = msg.direction === "inbound";
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isInbound ? "items-start" : "items-end"}`}
                      >
                        <div
                          className={`max-w-[85%] rounded-2xl p-3 text-xs shadow-sm ${
                            isInbound
                              ? "bg-white text-slate-900 border border-slate-200 rounded-bl-sm"
                              : "bg-emerald-700 text-white rounded-br-sm"
                          }`}
                        >
                          <div className="text-[10px] font-semibold opacity-75 mb-0.5">
                            {isInbound ? selectedCustomer.name : "Sales Agent / Owner"}
                          </div>
                          <div className="whitespace-pre-wrap">{msg.body}</div>
                          <div className="text-[9px] opacity-60 text-right mt-1">
                            {formatTimeAgo(msg.created_at)}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Drawer Footer: Reply or Confirm Order */}
              <div className="p-4 border-t border-slate-200 bg-white space-y-3">
                <form onSubmit={handleSendReply} className="flex gap-2">
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Type a message or simulated customer reply..."
                    className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-xs focus:ring-1 focus:ring-emerald-500"
                  />
                  <button
                    type="submit"
                    disabled={sendingReply || !replyText.trim()}
                    className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-50 flex items-center gap-1"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Send
                  </button>
                </form>

                {selectedEnquiry.status !== "order_confirmed" ? (
                  <button
                    type="button"
                    disabled={confirmingId === selectedEnquiry.id}
                    onClick={() => handleConfirmOrder(selectedEnquiry.id)}
                    className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {confirmingId === selectedEnquiry.id
                      ? "Placing Order & Running Planning..."
                      : "Confirm Order — Trigger Planning & Procurement"}
                  </button>
                ) : (
                  <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-900 text-xs text-center font-medium">
                    Order Confirmed — Active Work Order in Production
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
