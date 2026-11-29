"use client";

import { use, useEffect, useState } from "react";
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Clock,
  Factory,
  FileCheck,
  FileText,
  FileUp,
  MapPin,
  Send,
  ShieldCheck,
  Truck,
} from "lucide-react";

interface RfqLookup {
  rfq: {
    id: string;
    rfq_number: string;
    title: string;
    delivery_city: string;
    quote_deadline: string;
    notes?: string;
  };
  business: { name: string; city: string; gstin?: string };
  supplier: { id: string; name: string; contact_person: string; city: string };
  items: Array<{
    materialId: string;
    materialName: string;
    code: string;
    requiredQty: number;
    unit: string;
    gstRate: number;
  }>;
  existingQuotation: { total_landed_inr: number } | null;
}

export default function SupplierQuotePortalPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);
  const [data, setData] = useState<RfqLookup | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [unitPrice, setUnitPrice] = useState("2320");
  const [freight, setFreight] = useState("950");
  const [taxPct, setTaxPct] = useState("18");
  const [moq, setMoq] = useState("20");
  const [leadDays, setLeadDays] = useState("3");
  const [paymentTerms, setPaymentTerms] = useState("30 days credit");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedTotal, setSubmittedTotal] = useState<number | null>(null);

  useEffect(() => {
    fetch(`/api/quotes/${token}`)
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error || "Invalid or expired RFQ link");
        setData(json);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Unable to load RFQ link"));
  }, [token]);

  const reqQty = data?.items[0]?.requiredQty ?? 41;
  const billedQty = Math.max(reqQty, Number(moq) || 0);
  const subtotal = billedQty * (Number(unitPrice) || 0);
  const freightNum = Number(freight) || 0;
  const gstNum = ((subtotal + freightNum) * (Number(taxPct) || 0)) / 100;
  const estimatedLanded = subtotal + freightNum + gstNum;

  function formatInr(num: number) {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(num);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append("unitPriceInr", unitPrice);
      formData.append("freightInr", freight);
      formData.append("taxPct", taxPct);
      formData.append("moqUnits", moq);
      formData.append("leadTimeDays", leadDays);
      formData.append("paymentTerms", paymentTerms);
      formData.append("notes", notes);
      if (file) formData.append("attachment", file);

      const res = await fetch(`/api/quotes/${token}`, {
        method: "POST",
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Quotation submission failed");
      setSubmittedTotal(json.result.quotation.total_landed_inr);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record quote");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-900 py-8 px-4 sm:px-6">
      <div className="max-w-xl mx-auto space-y-5">
        {/* Buyer Header Banner */}
        <div className="bg-slate-950 text-white rounded-2xl p-5 border border-slate-800 shadow-elevated flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
              <Factory className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-emerald-400 tracking-wider">
                Official Supplier Quotation Portal
              </span>
              <h1 className="font-bold text-base text-white">
                {data?.business.name ?? "TeakCraft Modular Furniture"}
              </h1>
              <div className="text-[11px] text-slate-400">
                Pune MIDC • Direct WhatsApp RFQ Dispatch
              </div>
            </div>
          </div>

          <div className="text-right hidden sm:block">
            <div className="text-[10px] text-slate-500 uppercase font-semibold">RFQ Reference</div>
            <div className="font-mono text-xs font-bold text-slate-300">
              {data?.rfq.rfq_number ?? "RFQ-PENDING"}
            </div>
          </div>
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-rose-950/50 border border-rose-800 text-rose-200 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        {submittedTotal !== null ? (
          <div className="bg-slate-950 rounded-2xl border border-emerald-500/40 p-8 text-center space-y-4 shadow-elevated animate-in fade-in">
            <div className="w-12 h-12 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto border border-emerald-500/30">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">Quotation Submitted Successfully!</h2>
              <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                Thank you, <strong>{data?.supplier.name}</strong>. Your quotation has been securely delivered to TeakCraft procurement and is being evaluated.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 inline-block font-mono">
              <span className="text-[11px] text-slate-400 block uppercase">Total Landed Quote</span>
              <span className="text-2xl font-bold text-emerald-400">{formatInr(submittedTotal)}</span>
            </div>
            <p className="text-[11px] text-slate-500">
              If selected, the formal Purchase Order will be sent directly to your WhatsApp number.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="bg-slate-950 rounded-2xl border border-slate-800 p-6 space-y-5 shadow-elevated">
            {/* Target Material Summary */}
            <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400 uppercase font-semibold text-[10px]">Material Requested</span>
                <span className="text-emerald-400 font-bold font-mono">
                  {reqQty} {data?.items[0]?.unit ?? "units"} required
                </span>
              </div>
              <div className="font-bold text-sm text-white">
                {data?.items[0]?.materialName ?? "18mm BWR Grade Marine Plywood (8x4 ft)"}
              </div>
              <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-x-3">
                <span>Destination: <strong>{data?.rfq.delivery_city ?? "Pune Factory"}</strong></span>
                <span>•</span>
                <span>Quote Deadline: <strong>{data?.rfq.quote_deadline?.slice(0, 10) ?? "In 48 hours"}</strong></span>
              </div>
            </div>

            {/* Price & Cost Inputs */}
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="text-slate-300 font-medium block mb-1">
                    Base Unit Price (₹ / {data?.items[0]?.unit ?? "sheet"}) *
                  </label>
                  <input
                    type="number"
                    required
                    value={unitPrice}
                    onChange={(e) => setUnitPrice(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white font-mono text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="text-slate-300 font-medium block mb-1">
                    Freight / Transport to Pune (₹ total)
                  </label>
                  <input
                    type="number"
                    value={freight}
                    onChange={(e) => setFreight(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white font-mono text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="text-slate-300 font-medium block mb-1">GST Tax Rate (%)</label>
                  <input
                    type="number"
                    value={taxPct}
                    onChange={(e) => setTaxPct(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white font-mono text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="text-slate-300 font-medium block mb-1">Lead Time (Days) *</label>
                  <input
                    type="number"
                    required
                    value={leadDays}
                    onChange={(e) => setLeadDays(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white font-mono text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="text-slate-300 font-medium block mb-1">Minimum Order Qty</label>
                  <input
                    type="number"
                    value={moq}
                    onChange={(e) => setMoq(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white font-mono text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="text-slate-300 font-medium text-xs block mb-1">Payment Terms</label>
                <input
                  type="text"
                  value={paymentTerms}
                  onChange={(e) => setPaymentTerms(e.target.value)}
                  placeholder="e.g. 30 days credit / 50% advance / Net 15"
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="text-slate-300 font-medium text-xs block mb-1">Additional Notes</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Specify brand (Century, Greenply), delivery schedule, or volume discounts..."
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>
            </div>

            {/* Realtime Landed Cost Preview */}
            <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 space-y-2">
              <div className="flex items-center justify-between text-xs border-b border-slate-800 pb-2">
                <span className="text-slate-400 flex items-center gap-1.5">
                  <Calculator className="w-3.5 h-3.5 text-emerald-400" />
                  Estimated Landed Cost Calculation
                </span>
                <span className="text-[11px] text-slate-500">Auto-computed</span>
              </div>
              <div className="space-y-1 text-xs text-slate-300">
                <div className="flex justify-between">
                  <span className="text-slate-400">Subtotal ({billedQty} units × ₹{unitPrice}):</span>
                  <span className="font-mono">{formatInr(subtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Freight:</span>
                  <span className="font-mono">{formatInr(freightNum)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">GST ({taxPct}%):</span>
                  <span className="font-mono">{formatInr(gstNum)}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-800 font-bold text-sm text-white">
                  <span>Total Landed Amount:</span>
                  <span className="text-emerald-400 font-mono">{formatInr(estimatedLanded)}</span>
                </div>
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm transition shadow-card flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              {submitting ? "Transmitting Quotation..." : "Submit Formal Quotation"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
