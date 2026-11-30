"use client";

import { useState } from "react";
import Link from "next/link";
import { GlobalVoiceController } from "@/components/GlobalVoiceController";
import { formatInr, useAnchorState } from "@/components/useAnchorState";
import { useVoiceUiAction } from "@/components/useVoiceUiAction";
import { Product } from "@/lib/types/domain";
import { findBestFuzzyMatch } from "@/lib/voice/ui-actions";
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  CheckCircle2,
  Clock,
  Factory,
  Layers,
  MapPin,
  MessageCircle,
  Phone,
  ShieldCheck,
  Sparkles,
  Truck,
  X,
} from "lucide-react";

export default function StorefrontPage() {
  const { state, meta, loading, refresh } = useAnchorState();
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [activeCategory, setActiveCategory] = useState<string>("all");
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

  const categories = [
    { id: "all", label: "Full Collection" },
    { id: "Office Desks", label: "Executive Workstations" },
    { id: "Storage & Credenzas", label: "Credenzas & Storage" },
    { id: "Pods & Booths", label: "Acoustic Pods" },
    { id: "Conference Tables", label: "Boardroom Tables" },
    { id: "Reception & Front Office", label: "Reception Desks" },
  ];

  useVoiceUiAction(
    ["filter_shop_category", "open_product_enquiry"],
    (payload) => {
      if (payload.action === "filter_shop_category") {
        if (payload.clear) {
          setActiveCategory("all");
          return;
        }
        const match = findBestFuzzyMatch(
          payload.category || payload.target,
          categories,
          (c) => `${c.label} ${c.id}`
        );
        setActiveCategory(match?.id ?? "all");
        return;
      }

      if (payload.action === "open_product_enquiry") {
        if (payload.close) {
          setSelectedProduct(null);
          return;
        }
        const match =
          (payload.target
            ? findBestFuzzyMatch(payload.target, products, (p) => `${p.name} ${p.sku} ${p.category}`)
            : null) ?? products[0];
        if (match) {
          setSelectedProduct(match);
        }
      }
    },
    Boolean(state)
  );

  const filteredProducts = products.filter((p) => {
    if (activeCategory === "all") return true;
    return p.category === activeCategory;
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedProduct) return;
    if (!consent) {
      setError("Please confirm the WhatsApp contact consent checkbox to continue.");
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
        `Enquiry ${json.enquiry.enquiry_code} created! Our sales agent has sent ${selectedProduct.name} specifications directly to WhatsApp (+${json.customer.whatsapp_phone}).`
      );
      setSelectedProduct(null);
      setName("");
      setAddress("");
      setWhatsappPhone("");
      setQuantity("10");
      setNote("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit enquiry");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 font-sans selection:bg-emerald-500 selection:text-white">
      {/* Top Editorial Navbar */}
      <header className="sticky top-0 z-40 bg-slate-950/85 backdrop-blur-md border-b border-slate-800/80">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-bold shadow-md shadow-emerald-950/60 shrink-0">
              <Factory className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <div className="font-semibold text-sm tracking-tight text-white flex items-center gap-2">
                <span className="truncate">TeakCraft Modular</span>
                <span className="hidden sm:inline-block text-[10px] font-mono text-emerald-400 bg-emerald-950/60 border border-emerald-800/60 px-1.5 py-0.2 rounded shrink-0">
                  Factory Direct
                </span>
              </div>
              <p className="hidden sm:block text-[11px] text-slate-400 truncate">
                Commercial &amp; Architectural Systems • Pune MIDC
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 text-xs shrink-0">
            <Link
              href="/samples"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition"
            >
              <span>Sample Gallery</span>
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-medium border border-slate-700 transition whitespace-nowrap"
            >
              <span className="sm:hidden">Command</span>
              <span className="hidden sm:inline">Owner Command</span>
              <ArrowUpRight className="w-3 h-3 text-slate-400 shrink-0" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden pt-12 pb-16 md:pt-20 md:pb-24 border-b border-slate-800/80 bg-gradient-to-b from-slate-950 via-slate-900 to-slate-900">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,_var(--tw-gradient-stops))] from-emerald-900/15 via-transparent to-transparent pointer-events-none" />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 relative z-10 space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-950/80 border border-emerald-700/40 text-emerald-300 text-xs font-medium">
            <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
            <span>Direct Commercial Manufacturing • தமிழ் &amp; English Support</span>
          </div>

          <div className="max-w-3xl space-y-4">
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight text-white leading-[1.15]">
              Engineered Teak &amp; Modular Furniture for Modern Indian Workspaces.
            </h1>
            <p className="text-sm md:text-base text-slate-300 leading-relaxed max-w-2xl">
              Precision fabricated with ISI-710 Marine Grade BWR ply, genuine Burmese teak finishes, and German soft-close hardware. Order directly from our Pune plant with fast 10–14 day lead times.
            </p>
          </div>

          {/* Value Props Strip */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-4 max-w-4xl text-xs">
            <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/70 flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="text-slate-300 font-medium">18mm BWR Marine Ply</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/70 flex items-center gap-2.5">
              <Truck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="text-slate-300 font-medium">Direct Factory Dispatches</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/70 flex items-center gap-2.5">
              <Clock className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="text-slate-300 font-medium">10–14 Day Production</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/70 flex items-center gap-2.5">
              <Phone className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="text-slate-300 font-medium">Instant WhatsApp Quotes</span>
            </div>
          </div>
        </div>
      </section>

      {/* Main Catalog View */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-10 md:py-14 space-y-8">
        {/* Success Alert Banner */}
        {successMsg && (
          <div className="p-4 rounded-xl bg-emerald-950/80 border border-emerald-600/60 text-emerald-200 text-xs sm:text-sm flex items-start justify-between gap-3 shadow-lg animate-in fade-in">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{successMsg}</span>
            </div>
            <button
              onClick={() => setSuccessMsg(null)}
              className="text-xs text-emerald-400 hover:text-white underline shrink-0 font-medium"
            >
              Close
            </button>
          </div>
        )}

        {/* Category Pills */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-800 pb-4 min-w-0">
          <div className="flex items-center gap-1.5 w-full sm:w-auto max-w-full overflow-x-auto no-scrollbar text-xs pb-1 sm:pb-0">
            {categories.map((cat) => (
              <button
                key={cat.id}
                onClick={() => setActiveCategory(cat.id)}
                className={`px-3 py-1.5 rounded-lg font-medium whitespace-nowrap shrink-0 transition-all ${
                  activeCategory === cat.id
                    ? "bg-emerald-600 text-white shadow-xs"
                    : "text-slate-400 hover:text-white hover:bg-slate-800/70"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
          <div className="text-xs text-slate-400 font-medium shrink-0">
            Showing <strong className="text-white">{filteredProducts.length}</strong> commercial designs
          </div>
        </div>

        {/* Product Grid */}
        {loading ? (
          <div className="py-20 text-center text-sm text-slate-500">Loading factory catalog...</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredProducts.map((product) => {
              const imgSrc =
                product.photo_url ||
                product.sample_image_url ||
                "https://images.unsplash.com/photo-1518455027359-f3f8164ba6bd?auto=format&fit=crop&w=1200&q=85";

              return (
                <div
                  key={product.id}
                  className="group bg-slate-950/80 rounded-2xl border border-slate-800/80 overflow-hidden flex flex-col justify-between hover:border-slate-700/80 transition-all duration-300 hover:shadow-xl shadow-black/20"
                >
                  <div>
                    {/* High-Resolution Photo Container */}
                    <div className="relative aspect-[16/10] bg-slate-900 overflow-hidden">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={imgSrc}
                        alt={product.name}
                        className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500 ease-out"
                        loading="lazy"
                      />
                      <div className="absolute top-3 left-3 flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded text-[10px] font-mono font-medium bg-slate-950/80 backdrop-blur-md text-emerald-400 border border-slate-700/60">
                          {product.sku}
                        </span>
                      </div>
                      <div className="absolute top-3 right-3">
                        <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-slate-950/80 backdrop-blur-md text-slate-300 border border-slate-700/60">
                          {product.standard_lead_days}d Lead
                        </span>
                      </div>
                    </div>

                    {/* Product Specs & Description */}
                    <div className="p-5 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-bold text-base text-white tracking-tight leading-snug">
                          {product.name}
                        </h3>
                      </div>

                      <div className="text-lg font-bold text-emerald-400 tabular-nums">
                        {formatInr(product.unit_price)}
                        <span className="text-xs font-normal text-slate-400 ml-1">/ unit ex-factory</span>
                      </div>

                      <p className="text-xs text-slate-300 leading-relaxed line-clamp-2">
                        {product.description}
                      </p>

                      {/* Technical Specs Breakdown */}
                      {product.specs && (
                        <div className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800/80 text-[11px] text-slate-300 space-y-1">
                          {Object.entries(product.specs).slice(0, 2).map(([k, v]) => (
                            <div key={k} className="flex justify-between">
                              <span className="capitalize text-slate-400">{k}:</span>
                              <span className="font-medium text-slate-200 text-right">{v}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Tamil Caption Badge */}
                      {product.tamil_caption && (
                        <div className="p-2.5 rounded-lg bg-emerald-950/40 border border-emerald-800/40 text-[11px] text-emerald-300 leading-relaxed">
                          {product.tamil_caption}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card Action */}
                  <div className="p-5 pt-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedProduct(product);
                        setError(null);
                      }}
                      className="w-full py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-emerald-600 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-all duration-200 shadow-sm group-hover:bg-emerald-600"
                    >
                      <MessageCircle className="w-4 h-4 text-emerald-400 group-hover:text-white" />
                      <span>Inquire for Factory Order</span>
                      <ArrowRight className="w-3.5 h-3.5 ml-0.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Floating "I'm Interested" Modal Sheet */}
      {selectedProduct && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-2xl shadow-black/80 animate-in fade-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-800">
              <div>
                <span className="text-[10px] font-mono text-emerald-400 bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-800/40">
                  {selectedProduct.sku}
                </span>
                <h3 className="font-bold text-lg text-white mt-1.5">{selectedProduct.name}</h3>
                <div className="text-xs text-emerald-400 font-semibold tabular-nums mt-0.5">
                  Direct Factory Price: {formatInr(selectedProduct.unit_price)} / unit
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-rose-950/60 border border-rose-800/60 text-rose-300 text-xs">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="font-medium text-slate-300">Your Full Name *</span>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Shyamalan / Srinithi"
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white placeholder-slate-500 text-xs focus:ring-1 focus:ring-emerald-500 focus:outline-hidden"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="font-medium text-slate-300">Delivery City / Address *</span>
                  <input
                    type="text"
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="e.g. OMR, Chennai / Pune MIDC"
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white placeholder-slate-500 text-xs focus:ring-1 focus:ring-emerald-500 focus:outline-hidden"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="font-medium text-slate-300">WhatsApp Mobile Number *</span>
                  <input
                    type="tel"
                    required
                    value={whatsappPhone}
                    onChange={(e) => setWhatsappPhone(e.target.value)}
                    placeholder="e.g. 9361779326 or +91 93617 79326"
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono placeholder-slate-500 text-xs focus:ring-1 focus:ring-emerald-500 focus:outline-hidden"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="font-medium text-slate-300">Required Quantity *</span>
                  <input
                    type="number"
                    min={1}
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white text-xs focus:ring-1 focus:ring-emerald-500 focus:outline-hidden"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="font-medium text-slate-300">
                  Notes or Custom Finish (English, தமிழ், or Tanglish)
                </span>
                <textarea
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. Matte Burmese teak finish, delivery by end of next week / சென்னைக்கு வேண்டும்"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white placeholder-slate-500 text-xs focus:ring-1 focus:ring-emerald-500 focus:outline-hidden"
                />
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-950/70 border border-slate-800/80 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="mt-0.5 accent-emerald-500"
                />
                <span className="text-[11px] text-slate-300 leading-relaxed">
                  I consent to receive specifications, drawings, and factory direct quotes from TeakCraft Modular on WhatsApp. *
                </span>
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition-colors flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/50 disabled:opacity-50"
              >
                {submitting ? "Dispatched on WhatsApp..." : "Send Request & Get Factory Specs on WhatsApp"}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Footer Trust Section */}
      <footer className="border-t border-slate-800/80 bg-slate-950 py-12 text-slate-400 text-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-3">
            <div className="h-8 w-8 rounded-lg bg-emerald-600/30 border border-emerald-500/40 text-emerald-400 flex items-center justify-center">
              <Factory className="w-4 h-4" />
            </div>
            <div>
              <div className="font-semibold text-white">TeakCraft Modular Furniture Mfg.</div>
              <p className="text-[11px] text-slate-400">Plot 42, Sector 10, Bhosari MIDC, Pune, Maharashtra 411026</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-[11px] text-slate-400">
            <span>GSTIN: 27AABCT8888P1Z5</span>
            <span>ISO 9001:2015 Plant</span>
            <Link href="/" className="text-emerald-400 hover:underline">
              Owner Command Center
            </Link>
          </div>
        </div>
      </footer>

      <GlobalVoiceController
        voiceEngine={meta?.voiceEngine}
        onRefreshNeeded={refresh}
      />
    </div>
  );
}
