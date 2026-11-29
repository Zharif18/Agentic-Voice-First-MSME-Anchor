"use client";

import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Award,
  Box,
  ClipboardList,
  MessageSquare,
  ShoppingCart,
  Sparkles,
  X,
} from "lucide-react";
import { formatInr } from "@/components/useAnchorState";
import { LiveUiEvent } from "@/lib/voice/live-schema";

type OpenCardEvent = Extract<LiveUiEvent, { type: "open_card" }>;

export function LiveVoiceDataCard({
  cardEvent,
  onClose,
}: {
  cardEvent: OpenCardEvent;
  onClose: () => void;
}) {
  const { card, title, data } = cardEvent;

  const targetHref =
    card === "leads"
      ? "/inbox"
      : card === "inventory"
      ? "/inventory"
      : card === "rfq_status" || card === "quote_comparison"
      ? "/procurement"
      : card === "job_status"
      ? "/jobs"
      : "/";

  const Icon =
    card === "leads"
      ? MessageSquare
      : card === "inventory"
      ? Box
      : card === "rfq_status" || card === "quote_comparison"
      ? ShoppingCart
      : card === "job_status"
      ? ClipboardList
      : Sparkles;

  return (
    <div className="bg-white text-slate-900 rounded-2xl border border-slate-200 shadow-2xl w-full sm:w-[24rem] overflow-hidden animate-in fade-in slide-in-from-bottom-3 duration-200">
      <div className="px-4 py-3 bg-slate-950 text-white flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Icon className="w-4 h-4 text-emerald-400" />
          <span className="text-xs font-semibold tracking-tight">{title}</span>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={targetHref}
            className="text-[11px] font-medium text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-0.5"
          >
            Open page
            <ArrowUpRight className="w-3 h-3" />
          </Link>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-0.5 rounded"
            aria-label="Close card"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="p-3.5 max-h-72 overflow-y-auto space-y-2 text-xs">
        {card === "leads" && (
          <>
            <div className="flex items-center justify-between text-[11px] text-slate-500 pb-1 border-b border-slate-100">
              <span>Showing {String(data.totalLeads ?? 0)} leads</span>
              <span className="font-semibold text-emerald-700">
                {String(data.awaitingFollowupCount ?? 0)} ready for follow-up
              </span>
            </div>
            {(
              (data.leads as Array<{
                id: string;
                enquiry_code: string;
                customer_name: string;
                product_name?: string | null;
                quantity?: number | null;
                estimated_quote_inr?: number | null;
                status: string;
              }>) ?? []
            ).map((lead) => (
              <div
                key={lead.id}
                className="p-2.5 rounded-xl border border-slate-100 bg-slate-50/70 flex items-start justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 truncate">
                    {lead.customer_name}{" "}
                    <span className="text-[10px] font-mono text-slate-500">
                      ({lead.enquiry_code})
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600 truncate">
                    {lead.product_name ?? "Modular Furniture"} • Qty{" "}
                    {lead.quantity ?? "—"}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono font-semibold text-slate-900">
                    {formatInr(lead.estimated_quote_inr)}
                  </div>
                  <span
                    className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium ${
                      lead.status === "awaiting_owner_followup"
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {lead.status.replace(/_/g, " ")}
                  </span>
                </div>
              </div>
            ))}
          </>
        )}

        {card === "inventory" && (
          <>
            <div className="flex items-center justify-between text-[11px] text-slate-500 pb-1 border-b border-slate-100">
              <span>{String(data.totalItems ?? 0)} SKUs checked</span>
              <span className="font-semibold text-amber-700">
                {String(data.lowStockCount ?? 0)} low stock
              </span>
            </div>
            {(
              (data.items as Array<{
                material_id: string;
                name: string;
                unit: string;
                on_hand_qty: number;
                available_atp_qty: number;
                incoming_qty: number;
                is_below_reorder: boolean;
              }>) ?? []
            ).map((item) => (
              <div
                key={item.material_id}
                className="p-2.5 rounded-xl border border-slate-100 bg-slate-50/70 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 truncate">
                    {item.name}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    On hand: {item.on_hand_qty} {item.unit} • Incoming:{" "}
                    {item.incoming_qty}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div
                    className={`font-mono font-bold ${
                      item.is_below_reorder ? "text-rose-700" : "text-emerald-700"
                    }`}
                  >
                    {item.available_atp_qty} ATP
                  </div>
                  {item.is_below_reorder && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] text-rose-700 font-medium">
                      <AlertTriangle className="w-2.5 h-2.5" />
                      Reorder
                    </span>
                  )}
                </div>
              </div>
            ))}
          </>
        )}

        {card === "rfq_status" && (
          <>
            {(
              (data.rfqs as Array<{
                id: string;
                rfq_number: string;
                title: string;
                status: string;
                dispatched_count: number;
                recipient_count: number;
                quoted_count: number;
              }>) ?? []
            ).map((rfq) => (
              <div
                key={rfq.id}
                className="p-2.5 rounded-xl border border-slate-100 bg-slate-50/70 space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-slate-900">
                    {rfq.rfq_number}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-800 text-[10px] font-medium">
                    {rfq.status.replace(/_/g, " ")}
                  </span>
                </div>
                <div className="text-[11px] text-slate-700 truncate">
                  {rfq.title}
                </div>
                <div className="text-[11px] text-slate-500 flex items-center gap-3">
                  <span>
                    Sent: {rfq.dispatched_count}/{rfq.recipient_count}
                  </span>
                  <span className="font-semibold text-emerald-700">
                    Quotes: {rfq.quoted_count}
                  </span>
                </div>
              </div>
            ))}
          </>
        )}

        {card === "quote_comparison" && (
          <>
            {(
              (data.quotes as Array<{
                quotation_id: string;
                supplier_name: string;
                total_landed_inr: number;
                lead_time_days: number;
                recommended: boolean;
                rank?: number | null;
              }>) ?? []
            ).map((q) => (
              <div
                key={q.quotation_id}
                className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                  q.recommended
                    ? "border-emerald-300 bg-emerald-50/70"
                    : "border-slate-100 bg-slate-50/70"
                }`}
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                    {q.recommended && (
                      <Award className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    )}
                    <span className="truncate">{q.supplier_name}</span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Lead time: {q.lead_time_days} days
                    {q.rank ? ` • Rank #${q.rank}` : ""}
                  </div>
                </div>
                <div className="font-mono font-bold text-slate-900 shrink-0">
                  {formatInr(q.total_landed_inr)}
                </div>
              </div>
            ))}
            {((data.quotes as unknown[]) ?? []).length === 0 && (
              <div className="text-slate-500 py-3 text-center">
                No supplier quotations received yet.
              </div>
            )}
          </>
        )}

        {card === "job_status" && (
          <>
            {(
              (data.jobs as Array<{
                id: string;
                job_code: string;
                title: string;
                customer_name: string;
                quantity: number;
                status: string;
                agreed_price_inr?: number | null;
                shortage_lines: number;
              }>) ?? []
            ).map((job) => (
              <div
                key={job.id}
                className="p-2.5 rounded-xl border border-slate-100 bg-slate-50/70 space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-slate-900">
                    {job.job_code}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-800 text-[10px] font-medium">
                    {job.status.replace(/_/g, " ")}
                  </span>
                </div>
                <div className="text-[11px] text-slate-700 font-medium truncate">
                  {job.title} ({job.quantity} units)
                </div>
                <div className="text-[11px] text-slate-500 flex items-center justify-between">
                  <span>{job.customer_name}</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {formatInr(job.agreed_price_inr)}
                  </span>
                </div>
              </div>
            ))}
          </>
        )}

        {card === "briefing" && (
          <div className="grid grid-cols-2 gap-2">
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200">
              <div className="text-[10px] text-amber-800 font-medium">
                Pending Approvals
              </div>
              <div className="text-lg font-bold text-amber-950 font-mono">
                {String(data.pending_approvals_count ?? 0)}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
              <div className="text-[10px] text-emerald-800 font-medium">
                Ready Leads
              </div>
              <div className="text-lg font-bold text-emerald-950 font-mono">
                {String(data.leads_ready_for_followup ?? 0)}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200">
              <div className="text-[10px] text-rose-800 font-medium">
                Low Stock SKUs
              </div>
              <div className="text-lg font-bold text-rose-950 font-mono">
                {String(data.low_stock_materials_count ?? 0)}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-100 border border-slate-200">
              <div className="text-[10px] text-slate-600 font-medium">
                Quotes Received
              </div>
              <div className="text-lg font-bold text-slate-900 font-mono">
                {String(data.total_quotes_received ?? 0)}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
