"use client";

import { useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { formatInr, formatShortDate, useAnchorState } from "@/components/useAnchorState";
import { Award, ExternalLink, FileText, ShoppingCart, Sparkles } from "lucide-react";

export default function ProcurementPage() {
  const { state, meta, refresh } = useAnchorState();
  const [simulatingRfqId, setSimulatingRfqId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const pendingApprovals = state?.approvals.filter((a) => a.status === "pending") ?? [];

  async function simulateQuotes(rfqId: string) {
    setSimulatingRfqId(rfqId);
    try {
      const res = await fetch(`/api/rfqs/${rfqId}/simulate-quotes`, { method: "POST" });
      const json = await res.json();
      setMsg(`Simulated ${json.submittedCount} supplier quotation(s) and ran comparison ranking.`);
      await refresh();
    } finally {
      setSimulatingRfqId(null);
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
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <ShoppingCart className="w-5 h-5 text-emerald-600" />
            Procurement, RFQs & Quotation Comparison
          </h1>
          <p className="text-sm text-slate-600">
            Track Purchase Requisitions, supplier WhatsApp RFQs, no-login mobile quote links, normalized landed cost comparisons, and Purchase Orders.
          </p>
        </div>

        {msg && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm">
            {msg}
          </div>
        )}

        {/* Purchase Requisitions */}
        <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <h2 className="font-semibold text-sm text-slate-900 flex items-center gap-2">
            <FileText className="w-4 h-4 text-amber-600" />
            Purchase Requisitions ({state?.purchase_requisitions.length ?? 0})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {(state?.purchase_requisitions ?? []).map((pr) => (
              <div key={pr.id} className="p-3 rounded-lg border border-slate-200 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold">{pr.pr_number}</span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 font-medium">{pr.status}</span>
                </div>
                <div className="text-slate-700">{pr.justification}</div>
                <div className="text-slate-500">
                  Est. {formatInr(pr.estimated_total_inr)} • Required by{" "}
                  {formatShortDate(pr.required_by_date)}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* RFQ Tracker + Mobile Links */}
        <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
          <h2 className="font-semibold text-sm text-slate-900">
            RFQ Tracker & Supplier Quote Links
          </h2>
          {(state?.rfqs ?? []).map((rfq) => {
            const recipients = state?.rfq_recipients.filter((r) => r.rfq_id === rfq.id) ?? [];
            return (
              <div key={rfq.id} className="p-4 rounded-lg border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-xs font-bold text-slate-800">
                      {rfq.rfq_number}
                    </span>
                    <span className="ml-2 px-2 py-0.5 text-[11px] rounded bg-blue-50 text-blue-700 font-medium">
                      {rfq.status}
                    </span>
                    <div className="font-medium text-sm text-slate-900 mt-0.5">{rfq.title}</div>
                  </div>
                  <button
                    disabled={simulatingRfqId === rfq.id}
                    onClick={() => simulateQuotes(rfq.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                    {simulatingRfqId === rfq.id ? "Simulating..." : "Simulate Supplier Quotes"}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {recipients.map((rec) => {
                    const sup = state?.suppliers.find((s) => s.id === rec.supplier_id);
                    return (
                      <div key={rec.id} className="p-2.5 rounded bg-slate-50 border border-slate-100 text-xs space-y-1">
                        <div className="font-semibold text-slate-900">{sup?.name}</div>
                        <div className="text-slate-500">
                          Status: <span className="font-medium text-slate-800">{rec.dispatch_status}</span>
                        </div>
                        <Link
                          href={`/quote/${rec.secure_token}`}
                          target="_blank"
                          className="inline-flex items-center gap-1 text-emerald-700 font-medium hover:underline"
                        >
                          Open No-Login Quote Form <ExternalLink className="w-3 h-3" />
                        </Link>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </section>

        {/* Normalized Quotation Comparisons */}
        {(state?.quotation_comparisons ?? []).map((comp) => {
          const scores = state?.supplier_scores
            .filter((s) => s.comparison_id === comp.id)
            .sort((a, b) => a.rank - b.rank);
          const rfq = state?.rfqs.find((r) => r.id === comp.rfq_id);

          return (
            <section key={comp.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold text-sm text-slate-900 flex items-center gap-2">
                  <Award className="w-4 h-4 text-emerald-600" />
                  Normalized Quotation Comparison ({rfq?.rfq_number})
                </h2>
                <span className="text-xs text-emerald-700 font-medium">{comp.summary}</span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-2 pr-3">Rank</th>
                      <th className="py-2 pr-3">Supplier</th>
                      <th className="py-2 pr-3">Subtotal</th>
                      <th className="py-2 pr-3">Freight</th>
                      <th className="py-2 pr-3">GST (18%)</th>
                      <th className="py-2 pr-3">Total Landed</th>
                      <th className="py-2 pr-3">MOQ</th>
                      <th className="py-2 pr-3">Lead</th>
                      <th className="py-2 pr-3">Dist.</th>
                      <th className="py-2 pr-3">Reliability</th>
                      <th className="py-2">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(scores ?? []).map((sc) => {
                      const row = comp.normalized_rows.find(
                        (r) => r.quotation_id === sc.quotation_id
                      );
                      if (!row) return null;
                      return (
                        <tr
                          key={sc.id}
                          className={sc.rank === 1 ? "bg-emerald-50/50 font-medium" : ""}
                        >
                          <td className="py-2.5 pr-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                sc.rank === 1
                                  ? "bg-emerald-600 text-white"
                                  : "bg-slate-200 text-slate-700"
                              }`}
                            >
                              #{sc.rank}
                            </span>
                          </td>
                          <td className="py-2.5 pr-3">
                            <div className="text-slate-900 font-semibold">{row.supplier_name}</div>
                            <div className="text-[11px] text-slate-500">{row.payment_terms}</div>
                          </td>
                          <td className="py-2.5 pr-3">{formatInr(row.subtotal_inr)}</td>
                          <td className="py-2.5 pr-3">{formatInr(row.freight_inr)}</td>
                          <td className="py-2.5 pr-3">{formatInr(row.tax_inr)}</td>
                          <td className="py-2.5 pr-3 font-bold text-slate-900">
                            {formatInr(row.total_landed_inr)}
                          </td>
                          <td className="py-2.5 pr-3">
                            {row.moq_units}
                            {row.moq_excess_units > 0 && (
                              <span className="text-amber-700 ml-1">(+{row.moq_excess_units})</span>
                            )}
                          </td>
                          <td className="py-2.5 pr-3">{row.lead_time_days}d</td>
                          <td className="py-2.5 pr-3">{row.distance_km} km</td>
                          <td className="py-2.5 pr-3">{row.reliability_score}%</td>
                          <td className="py-2.5 font-bold text-emerald-700">
                            {sc.total_weighted_score.toFixed(1)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })}

        {/* Purchase Orders */}
        <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <h2 className="font-semibold text-sm text-slate-900">
            Purchase Orders ({state?.purchase_orders.length ?? 0})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {(state?.purchase_orders ?? []).map((po) => {
              const sup = state?.suppliers.find((s) => s.id === po.supplier_id);
              return (
                <div key={po.id} className="p-3 rounded-lg border border-slate-200 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-slate-900">{po.po_number}</span>
                    <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold">
                      {po.status}
                    </span>
                  </div>
                  <div className="font-medium text-slate-800">{sup?.name}</div>
                  <div className="text-slate-600">
                    Total: {formatInr(po.total_inr)} • Expected: {formatShortDate(po.expected_delivery_date)}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
