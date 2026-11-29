"use client";

import { useState } from "react";
import Link from "next/link";
import { formatInr, useAnchorState } from "@/components/useAnchorState";
import { Product } from "@/lib/types/domain";
import { CheckCircle2, Factory, MessageCircle, ShoppingBag, X } from "lucide-react";

export default function StorefrontPage() {
  const { state, loading } = useAnchorState();
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [whatsappPhone, setWhatsappPhone] = useState("");
  const [quantity, setQuantity] = useState("10");
  const [note, setNote] = useState("");
  const [consent, setConsent] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const products = state?.products ?? [];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedProduct) return;
    if (!consent) {
      setError("Please tick the WhatsApp consent checkbox to continue.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/shop/enquire", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          address: address.trim() || undefined,
          whatsappPhone,
          productId: selectedProduct.id,
          quantity: Number(quantity),
          note: note.trim() || undefined,
          consent,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not submit enquiry");
      setSuccessMsg(
        `Enquiry ${json.enquiry.enquiry_code} created! Our Sales Agent has dispatched a WhatsApp message directly to ${json.customer.whatsapp_phone}.`
      );
      setSelectedProduct(null);
      setName("");
      setAddress("");
      setWhatsappPhone("");
      setQuantity("10");
      setNote("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-slate-900 text-white px-4 py-4 border-b border-slate-800">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-emerald-500 text-slate-950 flex items-center justify-center">
              <Factory className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-bold text-base">TeakCraft Modular Furniture — Storefront</h1>
              <p className="text-xs text-slate-400">
                Direct Factory Orders • Pune MIDC • English &amp; தமிழ் WhatsApp Support
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <Link href="/samples" className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700">
              Sample Gallery
            </Link>
            <Link href="/" className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 font-medium">
              Owner Dashboard
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto p-4 md:p-6 space-y-6">
        {successMsg && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 text-sm flex items-start justify-between gap-3">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              {successMsg}
            </span>
            <button onClick={() => setSuccessMsg(null)} className="text-xs underline">
              Close
            </button>
          </div>
        )}

        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <ShoppingBag className="w-5 h-5 text-emerald-600" />
              Furniture Catalog ({products.length})
            </h2>
            <p className="text-xs text-slate-600">
              Select a product and tap &ldquo;I&apos;m interested&rdquo; to receive specs, sample image &amp; quote directly on WhatsApp.
            </p>
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading catalog...</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {products.map((product) => {
              const imgSrc = product.photo_url || product.sample_image_url || "/products/teak-workstation.png";
              return (
                <div
                  key={product.id}
                  className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm flex flex-col justify-between"
                >
                  <div>
                    <div className="h-48 bg-slate-900 overflow-hidden">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={imgSrc}
                        alt={product.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-mono text-slate-500">{product.sku}</span>
                        <span className="text-sm font-bold text-emerald-700">
                          {formatInr(product.unit_price)}
                        </span>
                      </div>
                      <h3 className="font-bold text-base text-slate-900">{product.name}</h3>
                      <p className="text-xs text-slate-600">{product.description}</p>
                      {product.tamil_caption && (
                        <p className="text-xs text-emerald-900 bg-emerald-50/70 rounded p-2 border border-emerald-100">
                          {product.tamil_caption}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="p-4 pt-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedProduct(product);
                        setError(null);
                      }}
                      className="w-full py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-2"
                    >
                      <MessageCircle className="w-4 h-4 text-emerald-400" />
                      I&apos;m interested
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Interest Modal */}
      {selectedProduct && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-mono text-slate-500">{selectedProduct.sku}</div>
                <h3 className="font-bold text-base text-slate-900">{selectedProduct.name}</h3>
                <div className="text-xs text-emerald-700 font-semibold">
                  {formatInr(selectedProduct.unit_price)} / unit
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                className="p-1 rounded hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {error && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Your Name *</span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Srinithi / Shyamalan / Kirubashini"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Delivery Address / City *</span>
                <input
                  type="text"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="e.g. OMR, Chennai / Anna Nagar / Coimbatore"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-medium text-slate-700">WhatsApp Mobile Number *</span>
                <input
                  type="tel"
                  required
                  value={whatsappPhone}
                  onChange={(e) => setWhatsappPhone(e.target.value)}
                  placeholder="e.g. 9361779326 or +91 93617 79326"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono text-sm"
                />
                <span className="text-[10px] text-slate-500">
                  We will immediately send product details &amp; pricing directly to this WhatsApp number.
                </span>
              </label>

              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Quantity *</span>
                <input
                  type="number"
                  min={1}
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-medium text-slate-700">
                  Optional Note (English, தமிழ், or Tanglish)
                </span>
                <textarea
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. Burma teak matte finish, Chennai delivery in 15 days / சென்னைக்கு வேண்டும்"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
                />
              </label>

              <label className="flex items-start gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="mt-0.5"
                />
                <span className="text-[11px] text-slate-700">
                  I consent to receive WhatsApp messages, product images, and quotation updates from
                  TeakCraft Modular Furniture for this enquiry. *
                </span>
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm disabled:opacity-50"
              >
                {submitting ? "Sending on WhatsApp..." : "Submit & Get Details on WhatsApp"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
