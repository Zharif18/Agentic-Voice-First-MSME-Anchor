"use client";

import Link from "next/link";
import { formatInr, useAnchorState } from "@/components/useAnchorState";
import { ArrowLeft, CheckCircle2, Factory, ShoppingBag } from "lucide-react";

export default function SamplesGalleryPage() {
  const { state, loading } = useAnchorState();
  const products = state?.products ?? [];

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-emerald-600 flex items-center justify-center text-white">
              <Factory className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-bold text-lg text-slate-900">
                TeakCraft Modular Furniture — Sample &amp; Spec Gallery
              </h1>
              <p className="text-xs text-slate-500">
                Bhosari MIDC, Pune • Live catalog from Supabase products table
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <Link
              href="/shop"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-medium"
            >
              <ShoppingBag className="w-3.5 h-3.5" /> Storefront
            </Link>
            <Link
              href="/"
              className="font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Dashboard
            </Link>
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading sample gallery...</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {products.map((p) => {
              const imgSrc = p.photo_url || p.sample_image_url || "/products/teak-workstation.png";
              const specEntries = Object.entries(p.specs ?? {});
              return (
                <div
                  key={p.id}
                  id={p.sku.toLowerCase()}
                  className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm flex flex-col justify-between"
                >
                  <div>
                    <div className="h-44 bg-slate-900 overflow-hidden relative">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={imgSrc} alt={p.name} className="w-full h-full object-cover" />
                      <span className="absolute top-2.5 left-2.5 text-[10px] font-mono px-2 py-0.5 rounded bg-black/60 text-white">
                        {p.sku}
                      </span>
                    </div>
                    <div className="p-4 space-y-2.5">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-bold text-slate-900">{p.name}</span>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-emerald-700">{formatInr(p.unit_price)} / unit</span>
                        <span className="text-slate-500">Lead: {p.standard_lead_days}d</span>
                      </div>
                      <p className="text-xs text-slate-600">{p.description}</p>
                      {p.tamil_caption && (
                        <p className="text-xs text-emerald-900 bg-emerald-50 p-2 rounded border border-emerald-100">
                          {p.tamil_caption}
                        </p>
                      )}
                      {specEntries.length > 0 && (
                        <ul className="space-y-1 text-[11px] text-slate-700 pt-1">
                          {specEntries.map(([k, v]) => (
                            <li key={k} className="flex items-start gap-1.5">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                              <span>
                                <strong className="capitalize">{k}:</strong> {String(v)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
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
