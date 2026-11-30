"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { formatInr, formatShortDate, formatTimeAgo, useAnchorState } from "@/components/useAnchorState";
import { useVoiceUiAction } from "@/components/useVoiceUiAction";
import { findBestFuzzyMatch } from "@/lib/voice/ui-actions";
import {
  Award,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileCheck,
  FileText,
  MessageCircle,
  Phone,
  RefreshCw,
  Send,
  ShoppingCart,
  Sparkles,
  Truck,
  Users,
} from "lucide-react";

export default function ProcurementPage() {
  const { state, meta, refresh } = useAnchorState();
  const [selectedSupplierId, setSelectedSupplierId] = useState<string | null>(null);
  const [simulatingRfqId, setSimulatingRfqId] = useState<string | null>(null);
  const [broadcastingRfqId, setBroadcastingRfqId] = useState<string | null>(null);
  const [issuingPoForQuoteId, setIssuingPoForQuoteId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const chatFeedRef = useRef<HTMLElement | null>(null);

  // Auto-sync every 5s when Baileys is active so live supplier quotes appear immediately
  useEffect(() => {
    if (meta?.whatsappProvider !== "baileys") return;
    const interval = setInterval(() => {
      refresh();
    }, 5000);
    return () => clearInterval(interval);
  }, [meta?.whatsappProvider, refresh]);

  const suppliers = state?.suppliers ?? [];
  const materials = state?.materials ?? [];
  const rfqs = state?.rfqs ?? [];
  const rfqRecipients = state?.rfq_recipients ?? [];
  const quotations = state?.supplier_quotations ?? [];
  const comparisons = state?.quotation_comparisons ?? [];
  const scores = state?.supplier_scores ?? [];
  const purchaseOrders = state?.purchase_orders ?? [];
  const messages = state?.whatsapp_messages ?? [];
  const pendingApprovals = state?.approvals.filter((a) => a.status === "pending") ?? [];

  useVoiceUiAction(
    ["filter_supplier_chat", "refresh_quotes", "simulate_quotes"],
    (payload) => {
      if (payload.action === "refresh_quotes") {
        void refresh();
        setMsg("Refreshed supplier quotations and WhatsApp feed.");
        return;
      }

      if (payload.action === "simulate_quotes") {
        const targetRfq =
          (payload.target
            ? findBestFuzzyMatch(payload.target, rfqs, (r) => `${r.rfq_number} ${r.title}`)
            : null) ?? rfqs[rfqs.length - 1];
        if (targetRfq) {
          void handleSimulateQuotes(targetRfq.id);
        } else {
          setMsg("No active RFQ found to simulate quotes.");
        }
        return;
      }

      if (payload.action === "filter_supplier_chat") {
        if (payload.clear || payload.close) {
          setSelectedSupplierId(null);
          setMsg("Cleared supplier chat filter (showing all suppliers).");
          return;
        }
        const match = findBestFuzzyMatch(
          payload.target,
          suppliers,
          (s) => `${s.name} ${s.contact_person} ${s.city}`
        );
        if (match) {
          setSelectedSupplierId(match.id);
          setMsg(`Filtered WhatsApp chat for ${match.name}.`);
          setTimeout(() => {
            chatFeedRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
          }, 100);
        } else {
          setMsg(
            payload.target
              ? `Could not find supplier matching "${payload.target}".`
              : "Please specify which supplier chat to filter."
          );
        }
      }
    },
    Boolean(state)
  );

  async function handleBroadcastRfq(rfqId: string) {
    setBroadcastingRfqId(rfqId);
    try {
      const res = await fetch(`/api/rfqs/${rfqId}/broadcast`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to broadcast");
      setMsg(json.message || "Broadcasted RFQ to suppliers via WhatsApp!");
      await refresh();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Error broadcasting RFQ");
    } finally {
      setBroadcastingRfqId(null);
    }
  }

  async function handleSimulateQuotes(rfqId: string) {
    setSimulatingRfqId(rfqId);
    try {
      const res = await fetch(`/api/rfqs/${rfqId}/simulate-quotes`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to simulate");
      setMsg(`Received ${json.submittedCount} supplier quotation(s) and calculated normalized comparison!`);
      await refresh();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Error generating quotes");
    } finally {
      setSimulatingRfqId(null);
    }
  }

  async function handleSelectSupplierAndIssuePo(rfqId: string, supplierId: string, quoteId: string) {
    setIssuingPoForQuoteId(quoteId);
    try {
      const res = await fetch("/api/procurement/select-supplier-po", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rfqId, supplierId, quotationId: quoteId, autoDispatch: true }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to issue PO");
      setMsg(json.message || "Purchase order generated and sent!");
      await refresh();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Error issuing PO");
    } finally {
      setIssuingPoForQuoteId(null);
    }
  }

  // Filter messages for supplier WhatsApp feed
  const supplierPhones = new Set(suppliers.map((s) => s.whatsapp_phone.replace(/\D/g, "")));
  const supplierMessages = messages.filter((m) => {
    const counterDigits = (m.counterparty_phone ?? "").replace(/\D/g, "");
    if (selectedSupplierId) {
      const targetSup = suppliers.find((s) => s.id === selectedSupplierId);
      const targetDigits = (targetSup?.whatsapp_phone ?? "").replace(/\D/g, "");
      return counterDigits === targetDigits;
    }
    return supplierPhones.has(counterDigits);
  });

  return (
    <AppShell
      meta={meta}
      waConnection={state?.whatsapp_connections[0]}
      pendingApprovalsCount={pendingApprovals.length}
      onResetDemo={refresh}
    >
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-emerald-100 text-emerald-800">
                <ShoppingCart className="w-5 h-5" />
              </span>
              <h1 className="text-xl font-bold text-slate-900">Procurement &amp; Supplier Management</h1>
            </div>
            <p className="text-xs text-slate-600 mt-1">
              Active RFQs, live supplier WhatsApp exchanges, quote comparison table, and instant Purchase Order generation.
            </p>
          </div>
          <button
            onClick={() => refresh()}
            className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5 text-slate-700 w-fit"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Quotes
          </button>
        </div>

        {/* Global Feedback Banner */}
        {msg && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 text-xs flex items-center justify-between">
            <span className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              {msg}
            </span>
            <button onClick={() => setMsg(null)} className="underline hover:no-underline font-medium">
              Dismiss
            </button>
          </div>
        )}

        {/* SECTION 1: Suppliers Directory Table */}
        <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-600" />
                Suppliers Directory ({suppliers.length})
              </h2>
              <p className="text-[11px] text-slate-500">
                Registered vendors tagged by materials supplied and historical performance.
              </p>
            </div>
            <span className="text-[10px] font-medium text-slate-500 bg-slate-100 px-2.5 py-1 rounded-full w-fit">
              Tap a supplier to filter WhatsApp logs
            </span>
          </div>

          {/* Mobile Supplier Cards (< md) */}
          <div className="md:hidden space-y-2.5">
            {suppliers.map((sup) => {
              const isSelected = selectedSupplierId === sup.id;
              const suppliedMats = (sup.categories ?? []).map((code: string) => {
                const mat = materials.find((m) => m.code === code || m.category === code);
                return mat?.name || code;
              });
              return (
                <div
                  key={sup.id}
                  onClick={() => setSelectedSupplierId(isSelected ? null : sup.id)}
                  className={`rounded-xl border p-3 space-y-2 text-xs cursor-pointer transition ${
                    isSelected ? "border-emerald-400 bg-emerald-50/40" : "border-slate-200 bg-slate-50/40"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900">{sup.name}</div>
                      <div className="text-[11px] text-slate-500">{sup.contact_person} • {sup.city}</div>
                      <div className="font-mono text-[11px] text-slate-700 mt-0.5 inline-flex items-center gap-1">
                        <Phone className="w-3 h-3 text-emerald-600" />+{sup.whatsapp_phone}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 shrink-0">
                      {sup.reliability_score}%
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {suppliedMats.map((m: string, idx: number) => (
                      <span key={idx} className="px-2 py-0.5 rounded text-[10px] bg-white border border-slate-200 text-slate-700">
                        {m}
                      </span>
                    ))}
                  </div>

                  <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-200/70">
                    <span className="text-slate-600">
                      {sup.on_time_rate}% on-time • {sup.avg_lead_time_days}d lead
                    </span>
                    <span className="text-emerald-700 font-semibold underline">
                      {isSelected ? "Showing Chat" : "Filter Chat"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                <tr>
                  <th className="p-3 w-48">Supplier Name</th>
                  <th className="p-3 w-36">WhatsApp Number</th>
                  <th className="p-3 min-w-[200px]">Materials Supplied</th>
                  <th className="p-3 w-28 text-center">Orders Covered</th>
                  <th className="p-3 w-28 text-center">Avg Lead Days</th>
                  <th className="p-3 w-28 text-center">Reliability</th>
                  <th className="p-3 text-right w-24">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {suppliers.map((sup) => {
                  const isSelected = selectedSupplierId === sup.id;
                  const suppliedMats = (sup.categories ?? []).map((code: string) => {
                    const mat = materials.find((m) => m.code === code || m.category === code);
                    return mat?.name || code;
                  });

                  return (
                    <tr
                      key={sup.id}
                      onClick={() => setSelectedSupplierId(isSelected ? null : sup.id)}
                      className={`hover:bg-slate-50 cursor-pointer transition ${
                        isSelected ? "bg-emerald-50/60 font-medium" : ""
                      }`}
                    >
                      <td className="p-3">
                        <div className="font-semibold text-slate-900">{sup.name}</div>
                        <div className="text-[10px] text-slate-500">{sup.contact_person} • {sup.city}</div>
                      </td>

                      <td className="p-3 font-mono text-[11px]">
                        <span className="inline-flex items-center gap-1 text-slate-800">
                          <Phone className="w-3 h-3 text-emerald-600" />
                          +{sup.whatsapp_phone}
                        </span>
                      </td>

                      <td className="p-3">
                        <div className="flex flex-wrap gap-1">
                          {suppliedMats.map((m: string, idx: number) => (
                            <span
                              key={idx}
                              className="px-2 py-0.5 rounded text-[10px] bg-slate-100 text-slate-700 capitalize"
                            >
                              {m}
                            </span>
                          ))}
                        </div>
                      </td>

                      <td className="p-3 text-center font-semibold text-slate-800">
                        {sup.on_time_rate}% on-time
                      </td>

                      <td className="p-3 text-center text-slate-700">
                        {sup.avg_lead_time_days} days
                      </td>

                      <td className="p-3 text-center">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                          {sup.reliability_score}%
                        </span>
                      </td>

                      <td className="p-3 text-right">
                        <span className="text-[11px] text-emerald-700 font-semibold underline">
                          {isSelected ? "Showing" : "Filter Chat"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* SECTION 2: WhatsApp Messages Feed / Preview with Suppliers */}
        <section ref={chatFeedRef} className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <MessageCircle className="w-4 h-4 text-emerald-600" />
                Supplier WhatsApp Interaction Preview
              </h2>
              <p className="text-[11px] text-slate-500">
                Transparent view of all outbound RFQ broadcasts, reminders sent to vendors, and inbound replies.
              </p>
            </div>
            {selectedSupplierId && (
              <button
                onClick={() => setSelectedSupplierId(null)}
                className="text-xs text-slate-600 underline hover:text-slate-900"
              >
                Clear filter (show all suppliers)
              </button>
            )}
          </div>

          <div className="bg-slate-100 rounded-xl p-4 max-h-72 overflow-y-auto space-y-2.5">
            {supplierMessages.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No WhatsApp messages exchanged with suppliers yet. RFQ broadcasts will appear here automatically.
              </div>
            ) : (
              supplierMessages
                .slice()
                .reverse()
                .map((msg) => {
                  const isInbound = msg.direction === "inbound";
                  const sup = suppliers.find(
                    (s) =>
                      s.whatsapp_phone.replace(/\D/g, "") ===
                      (msg.counterparty_phone ?? "").replace(/\D/g, "")
                  );
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isInbound ? "items-start" : "items-end"}`}
                    >
                      <div
                        className={`max-w-[80%] rounded-xl p-3 text-xs shadow-sm ${
                          isInbound
                            ? "bg-white text-slate-900 border border-slate-200 rounded-bl-sm"
                            : "bg-emerald-800 text-white rounded-br-sm"
                        }`}
                      >
                        <div className="text-[10px] font-semibold opacity-80 mb-0.5">
                          {isInbound ? `${sup?.name || "Supplier"} (+${msg.counterparty_phone})` : "Procurement Agent"}
                        </div>
                        <div className="whitespace-pre-wrap">{msg.body}</div>
                        <div className="text-[9px] opacity-60 text-right mt-1">
                          {formatTimeAgo(msg.created_at)} • Status: {msg.status}
                        </div>
                      </div>
                    </div>
                  );
                })
            )}
          </div>
        </section>

        {/* SECTION 3: Active RFQ Quotation Comparison Table */}
        <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <FileText className="w-4 h-4 text-amber-600" />
                Active RFQs &amp; Supplier Quotation Comparison
              </h2>
              <p className="text-[11px] text-slate-500">
                Review received supplier quotes, normalized landed costs, and select the winning supplier to generate the PO.
              </p>
            </div>
          </div>

          {rfqs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
              No active RFQs. Once an order is confirmed on the Customer Leads page, shortages trigger RFQs here.
            </div>
          ) : (
            rfqs
              .slice()
              .reverse()
              .map((rfq) => {
                const recipients = rfqRecipients.filter((r) => r.rfq_id === rfq.id);
                const rfqQuotes = quotations.filter((q) => q.rfq_id === rfq.id);
                const comparison = comparisons.find((c) => c.rfq_id === rfq.id);
                const rankedQuotes = scores.filter((s) => s.comparison_id === comparison?.id);

                return (
                  <div key={rfq.id} className="rounded-xl border border-slate-200 overflow-hidden space-y-3 p-4 bg-slate-50/50">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-200 pb-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-slate-900">{rfq.rfq_number}</span>
                          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-200 text-slate-800">
                            {rfq.status}
                          </span>
                          <span className="text-xs text-slate-600">
                            Deadline: <strong>{rfq.quote_deadline ? formatShortDate(rfq.quote_deadline) : "Immediate"}</strong>
                          </span>
                        </div>
                        <div className="text-xs text-slate-600 mt-1">
                          Broadcasted to <strong>{recipients.length} suppliers</strong> • Received <strong>{rfqQuotes.length} quotes</strong>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={broadcastingRfqId === rfq.id}
                          onClick={() => handleBroadcastRfq(rfq.id)}
                          className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs disabled:opacity-50 flex items-center gap-1.5 shadow-sm"
                        >
                          <Send className="w-3.5 h-3.5" />
                          {broadcastingRfqId === rfq.id ? "Sending WhatsApp..." : "Broadcast RFQ on WhatsApp"}
                        </button>

                        <button
                          type="button"
                          disabled={simulatingRfqId === rfq.id}
                          onClick={() => handleSimulateQuotes(rfq.id)}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold text-xs disabled:opacity-50 flex items-center gap-1.5"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          {simulatingRfqId === rfq.id ? "Receiving Quotes..." : "Simulate Incoming Quotes"}
                        </button>
                      </div>
                    </div>

                    {/* Mobile Link Pill for each supplier */}
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-medium text-slate-700">
                        Supplier Recipients &amp; Mobile Quotation Portals:
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {recipients.map((rec) => {
                          const sup = suppliers.find((s) => s.id === rec.supplier_id);
                          return (
                            <div
                              key={rec.id}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] text-slate-800 font-medium shadow-xs"
                            >
                              <span>{sup?.name ?? "Supplier"}</span>
                              <span className="text-slate-400 font-mono text-[10px]">
                                (+{sup?.whatsapp_phone})
                              </span>
                              <span
                                className={`px-1.5 py-0.2 rounded text-[9px] font-bold ${
                                  rec.dispatch_status === "sent"
                                    ? "bg-emerald-100 text-emerald-800"
                                    : rec.dispatch_status === "quoted"
                                    ? "bg-blue-100 text-blue-800"
                                    : "bg-amber-100 text-amber-800"
                                }`}
                              >
                                {rec.dispatch_status}
                              </span>
                              <Link
                                href={`/quote/${rec.secure_token}`}
                                target="_blank"
                                className="text-emerald-700 hover:text-emerald-900 ml-1"
                                title="Open Mobile Quote Form"
                              >
                                <ExternalLink className="w-3 h-3" />
                              </Link>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Quotation Comparison Table */}
                    <div className="bg-white rounded-lg border border-slate-200 overflow-hidden mt-3">
                      <div className="p-2.5 bg-slate-100 font-semibold text-xs text-slate-800 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                        <span>Landed Cost &amp; Quality Comparison Table</span>
                        {comparison?.summary && (
                          <span className="text-[11px] text-emerald-800 font-normal">
                            Recommendation: <strong>{comparison.summary}</strong>
                          </span>
                        )}
                      </div>

                      {/* Mobile Quote Comparison Cards (< md) */}
                      <div className="md:hidden divide-y divide-slate-100">
                        {rfqQuotes.length === 0 ? (
                          <div className="p-4 text-center text-slate-500 text-xs">
                            No quotes submitted yet. Tap &ldquo;Simulate Incoming Quotes&rdquo; or open one of the mobile links above.
                          </div>
                        ) : (
                          rfqQuotes.map((quote) => {
                            const sup = suppliers.find((s) => s.id === quote.supplier_id);
                            const score = rankedQuotes.find((s) => s.quotation_id === quote.id);
                            const isTop = score?.rank === 1;
                            const isSelected = quote.status === "selected";
                            return (
                              <div key={quote.id} className={`p-3 space-y-2 text-xs ${isTop ? "bg-emerald-50/40" : ""}`}>
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                                      {isTop ? (
                                        <span className="inline-flex items-center gap-0.5 text-amber-600 font-bold">
                                          <Award className="w-3.5 h-3.5" /> #1
                                        </span>
                                      ) : score ? (
                                        <span className="text-slate-500 font-bold">#{score.rank}</span>
                                      ) : null}
                                      <span className="truncate">{sup?.name || "Supplier"}</span>
                                    </div>
                                    <div className="text-[10px] text-slate-500 font-mono">+{sup?.whatsapp_phone}</div>
                                  </div>
                                  <div className="text-right shrink-0">
                                    <div className="font-bold text-slate-900 tabular-nums">{formatInr(quote.total_landed_inr)}</div>
                                    <div className="text-[10px] text-slate-500">Landed</div>
                                  </div>
                                </div>
                                <div className="flex items-center justify-between text-[11px] text-slate-600">
                                  <span>Rate: {formatInr(quote.items[0]?.unit_price ?? 0)} • {quote.lead_time_days}d</span>
                                  {score && <span className="font-semibold text-slate-800">{score.total_weighted_score.toFixed(1)}/100</span>}
                                </div>
                                <div className="flex items-center justify-between gap-2 pt-1">
                                  <span className="text-[10px] text-slate-500">{quote.payment_terms || "Standard 30 Days"}</span>
                                  {isSelected ? (
                                    <span className="px-2 py-1 rounded bg-blue-100 text-blue-800 font-bold text-[10px]">
                                      PO Issued
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={issuingPoForQuoteId === quote.id}
                                      onClick={() => handleSelectSupplierAndIssuePo(rfq.id, quote.supplier_id, quote.id)}
                                      className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px] disabled:opacity-50"
                                    >
                                      {issuingPoForQuoteId === quote.id ? "Issuing PO..." : "Issue PO"}
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>

                      <div className="hidden md:block overflow-x-auto">
                        <table className="w-full text-xs text-left">
                        <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                          <tr>
                            <th className="p-2.5 w-16 text-center">Rank</th>
                            <th className="p-2.5 w-44">Supplier Name</th>
                            <th className="p-2.5 w-32 text-right">Quoted Rate</th>
                            <th className="p-2.5 w-28 text-center">Lead Days</th>
                            <th className="p-2.5 w-32 text-right">Landed Cost</th>
                            <th className="p-2.5 w-24 text-center">Score</th>
                            <th className="p-2.5 min-w-[160px]">Payment Terms</th>
                            <th className="p-2.5 text-right w-36">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {rfqQuotes.length === 0 ? (
                            <tr>
                              <td colSpan={8} className="p-4 text-center text-slate-500 text-xs">
                                No quotes submitted yet. Click &ldquo;Simulate Incoming Quotes&rdquo; or open one of the mobile links above.
                              </td>
                            </tr>
                          ) : (
                            rfqQuotes.map((quote) => {
                              const sup = suppliers.find((s) => s.id === quote.supplier_id);
                              const score = rankedQuotes.find((s) => s.quotation_id === quote.id);
                              const isTop = score?.rank === 1;
                              const isSelected = quote.status === "selected";

                              return (
                                <tr
                                  key={quote.id}
                                  className={`hover:bg-slate-50 transition ${
                                    isTop ? "bg-emerald-50/40" : ""
                                  }`}
                                >
                                  <td className="p-2.5 text-center">
                                    {isTop ? (
                                      <span className="inline-flex items-center gap-0.5 text-amber-600 font-bold">
                                        <Award className="w-3.5 h-3.5" /> #1
                                      </span>
                                    ) : score ? (
                                      <span className="text-slate-600 font-medium">#{score.rank}</span>
                                    ) : (
                                      "—"
                                    )}
                                  </td>

                                  <td className="p-2.5 font-semibold text-slate-900">
                                    {sup?.name || "Supplier"}
                                    <div className="text-[10px] text-slate-500 font-mono">
                                      +{sup?.whatsapp_phone}
                                    </div>
                                  </td>

                                  <td className="p-2.5 text-right font-medium text-slate-800">
                                    {formatInr(quote.items[0]?.unit_price ?? 0)}
                                  </td>

                                  <td className="p-2.5 text-center text-slate-700">
                                    {quote.lead_time_days} days
                                  </td>

                                  <td className="p-2.5 text-right font-bold text-slate-900">
                                    {formatInr(quote.total_landed_inr)}
                                  </td>

                                  <td className="p-2.5 text-center">
                                    {score ? (
                                      <span className="font-semibold text-slate-800">
                                        {score.total_weighted_score.toFixed(1)} / 100
                                      </span>
                                    ) : (
                                      "—"
                                    )}
                                  </td>

                                  <td className="p-2.5 text-slate-600 text-[11px]">
                                    {quote.payment_terms || "Standard 30 Days"}
                                  </td>

                                  <td className="p-2.5 text-right">
                                    {isSelected ? (
                                      <span className="px-2 py-1 rounded bg-blue-100 text-blue-800 font-bold text-[10px]">
                                        PO Issued
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled={issuingPoForQuoteId === quote.id}
                                        onClick={() =>
                                          handleSelectSupplierAndIssuePo(
                                            rfq.id,
                                            quote.supplier_id,
                                            quote.id
                                          )
                                        }
                                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px] disabled:opacity-50"
                                      >
                                        {issuingPoForQuoteId === quote.id ? "Issuing PO..." : "Issue PO"}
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
                  </div>
                );
              })
          )}
        </section>

        {/* SECTION 4: Generated Purchase Orders (POs) */}
        <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <h2 className="font-bold text-sm text-slate-900 flex items-center gap-2">
            <FileCheck className="w-4 h-4 text-emerald-600" />
            Issued Purchase Orders ({purchaseOrders.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {purchaseOrders.length === 0 ? (
              <div className="p-4 text-slate-400 text-center col-span-2">
                No Purchase Orders issued yet. Select a winning supplier above to generate a PO.
              </div>
            ) : (
              purchaseOrders.map((po) => {
                const sup = suppliers.find((s) => s.id === po.supplier_id);
                return (
                  <div key={po.id} className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-slate-900">{po.po_number}</span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                        {po.status}
                      </span>
                    </div>
                    <div className="text-slate-800 font-medium">
                      Vendor: <strong>{sup?.name}</strong> (+{sup?.whatsapp_phone})
                    </div>
                    <div className="text-slate-600 flex justify-between">
                      <span>Total Amount: <strong>{formatInr(po.total_inr)}</strong></span>
                      <span>Delivery by: <strong>{formatShortDate(po.expected_delivery_date)}</strong></span>
                    </div>
                    <div className="text-[10px] text-slate-500 pt-1 border-t border-slate-200">
                      Dispatched to vendor on WhatsApp • Terms: {po.payment_terms}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
