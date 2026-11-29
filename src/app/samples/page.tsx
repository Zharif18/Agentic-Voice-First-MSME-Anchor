"use client";

import Link from "next/link";
import { formatInr, useAnchorState } from "@/components/useAnchorState";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  Factory,
  Layers,
  MapPin,
  MessageSquare,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
} from "lucide-react";

export default function SamplesGalleryPage() {
  const { state, loading } = useAnchorState();
  const products = state?.products ?? [];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto space-y-8">
        {/* Navigation & Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-800 pb-6">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
              <Factory className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold text-emerald-400 uppercase tracking-widest">
                  TeakCraft Factory Specimen
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] bg-slate-800 text-slate-300 border border-slate-700">
                  Pune MIDC Direct
                </span>
              </div>
              <h1 className="font-bold text-2xl text-white tracking-tight mt-0.5">
                Architectural Furniture &amp; Spec Gallery
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <Link
              href="/shop"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold shadow-sm transition"
            >
              <ShoppingBag className="w-4 h-4" /> Open Storefront
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white transition"
            >
              <ArrowLeft className="w-4 h-4" /> Owner Command
            </Link>
          </div>
        </div>

        {/* Intro Banner */}
        <div className="bg-slate-900 rounded-2xl border border-slate-800 p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              Verified Commercial MSME Manufacturing Specs
            </h2>
            <p className="text-xs text-slate-400 max-w-2xl leading-relaxed">
              Every unit engineered using 18mm BWR marine ply, high-pressure matte laminates, precision CNC edge-banding, and certified heavy-duty fittings. Dispatched directly from Bhosari MIDC Pune.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 text-xs font-mono">
              6 Seeded SKU Master Catalog
            </span>
          </div>
        </div>

        {/* Gallery Grid */}
        {loading ? (
          <div className="p-16 text-center text-xs text-slate-500 font-mono">
            Loading architectural specimen database...
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {products.map((p) => {
              const imgSrc = p.photo_url || p.sample_image_url || "/products/teak-workstation.png";
              const specEntries = Object.entries(p.specs ?? {});

              return (
                <div
                  key={p.id}
                  id={p.sku.toLowerCase()}
                  className="bg-slate-900 rounded-2xl border border-slate-800 hover:border-slate-700 overflow-hidden shadow-elevated transition flex flex-col justify-between group"
                >
                  <div>
                    {/* High-res Image Container */}
                    <div className="h-52 bg-slate-950 overflow-hidden relative">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={imgSrc}
                        alt={p.name}
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-transparent pointer-events-none" />
                      <span className="absolute top-3 left-3 text-[10px] font-mono font-bold px-2.5 py-1 rounded-md bg-slate-950/80 backdrop-blur-sm text-emerald-400 border border-slate-800">
                        {p.sku}
                      </span>
                      <span className="absolute bottom-3 left-3 text-xs font-mono font-bold text-white">
                        {formatInr(p.unit_price)} <span className="text-[10px] text-slate-400 font-normal">/ unit</span>
                      </span>
                      <span className="absolute bottom-3 right-3 text-[11px] font-medium text-slate-300 bg-slate-900/80 px-2 py-0.5 rounded backdrop-blur-sm border border-slate-700">
                        Lead: {p.standard_lead_days}d
                      </span>
                    </div>

                    {/* Content Section */}
                    <div className="p-5 space-y-3">
                      <h3 className="font-bold text-base text-white tracking-tight">{p.name}</h3>
                      <p className="text-xs text-slate-400 leading-relaxed">{p.description}</p>

                      {p.tamil_caption && (
                        <div className="p-2.5 rounded-xl bg-emerald-950/40 border border-emerald-800/40 text-emerald-300 text-xs">
                          {p.tamil_caption}
                        </div>
                      )}

                      {specEntries.length > 0 && (
                        <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
                          <span className="text-[10px] uppercase font-semibold text-slate-500 block">
                            Engineering Specs
                          </span>
                          <div className="space-y-1 text-xs text-slate-300">
                            {specEntries.map(([k, v]) => (
                              <div key={k} className="flex items-center justify-between text-[11px]">
                                <span className="capitalize text-slate-400">{k}:</span>
                                <strong className="font-mono text-slate-200">{String(v)}</strong>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card Bottom CTA */}
                  <div className="p-4 bg-slate-950/50 border-t border-slate-800/80 flex items-center justify-between">
                    <span className="text-[11px] text-slate-400">Direct Factory Dispatch</span>
                    <Link
                      href="/shop"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400 hover:text-emerald-300 transition"
                    >
                      Inquire on WhatsApp &rarr;
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
