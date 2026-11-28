"use client";

import { use, useEffect, useState } from "react";
import { CheckCircle2, Factory, FileUp, ShieldCheck } from "lucide-react";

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
        if (!r.ok) throw new Error(json.error || "Invalid link");
        setData(json);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Unable to load RFQ"));
  }, [token]);

  const reqQty = data?.items[0]?.requiredQty ?? 41;
  const billedQty = Math.max(reqQty, Number(moq) || 0);
  const subtotal = billedQty * (Number(unitPrice) || 0);
  const freightNum = Number(freight) || 0;
  const gstNum = ((subtotal + freightNum) * (Number(taxPct) || 0)) / 100;
  const estimatedLanded = subtotal + freightNum + gstNum;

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
      if (!res.ok) throw new Error(json.error || "Submission failed");
      setSubmittedTotal(json.result.quotation.total_landed_inr);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 py-6 px-4">
      <div className="max-w-lg mx-auto space-y-4">
        <div className="bg-slate-900 text-white rounded-xl p-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Factory className="w-5 h-5 text-emerald-400" />
            <div>
              <div className="font-semibold text-sm">{data?.business.name ?? "SME Anchor RFQ"}</div>
              <div className="text-[11px] text-slate-400">Secure Supplier Quotation Link</div>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
            <ShieldCheck className="w-3.5 h-3.5" /> No Login Required
          </span>
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
            {error}
          </div>
        )}

        {submittedTotal !== null && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 text-center space-y-2">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
            <h2 className="font-bold text-lg text-emerald-950">Quotation Submitted!</h2>
            <p className="text-sm text-emerald-800">
              Total Landed Value: <strong>INR {submittedTotal.toLocaleString("en-IN")}</strong>.
              The buyer&apos;s procurement team will review and confirm via WhatsApp.
            </p>
          </div>
        )}

        {data && submittedTotal === null && (
          <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <div className="text-xs font-mono text-slate-500">{data.rfq.rfq_number}</div>
              <h1 className="font-bold text-base text-slate-900 mt-0.5">{data.rfq.title}</h1>
              <div className="text-xs text-slate-600 mt-1">
                Supplier: <strong>{data.supplier.name}</strong> ({data.supplier.contact_person}) •
                Deliver to: <strong>{data.rfq.delivery_city}</strong>
              </div>
            </div>

            <div className="bg-slate-50 rounded-lg p-3 text-xs space-y-1">
              {data.items.map((item) => (
                <div key={item.materialId} className="flex justify-between font-medium">
                  <span>{item.materialName}</span>
                  <span>
                    {item.requiredQty} {item.unit}
                  </span>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Unit Price (INR)</span>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700">MOQ (Units)</span>
                <input
                  type="number"
                  required
                  value={moq}
                  onChange={(e) => setMoq(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Freight Charges (INR)</span>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={freight}
                  onChange={(e) => setFreight(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700">GST (%)</span>
                <input
                  type="number"
                  step="0.1"
                  required
                  value={taxPct}
                  onChange={(e) => setTaxPct(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Delivery Lead Time (Days)</span>
                <input
                  type="number"
                  required
                  value={leadDays}
                  onChange={(e) => setLeadDays(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Payment Terms</span>
                <input
                  type="text"
                  value={paymentTerms}
                  onChange={(e) => setPaymentTerms(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200"
                />
              </label>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-700">Attach Quote PDF / Image (Optional)</span>
              <div className="flex items-center gap-2 p-2.5 rounded-lg border border-dashed border-slate-300 bg-slate-50">
                <FileUp className="w-4 h-4 text-slate-500" />
                <input
                  type="file"
                  accept=".pdf,image/*"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  className="text-xs"
                />
              </div>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-700">Notes / Grade Certificate</span>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="ISI 710 grade, valid for 15 days..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200"
              />
            </label>

            <div className="p-3 rounded-lg bg-slate-900 text-white text-xs flex items-center justify-between">
              <span>Normalized Total Landed (incl. Freight & GST)</span>
              <strong className="text-sm text-emerald-400">
                INR {estimatedLanded.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
              </strong>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm disabled:opacity-50"
            >
              {submitting ? "Submitting Quotation..." : "Submit Quotation"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
