import Link from "next/link";
import { ArrowLeft, CheckCircle2, Factory } from "lucide-react";

const SAMPLES = [
  {
    id: "teak-workstation",
    sku: "TC-EXEC-DESK-01",
    name: "Modular Teak Executive Workstation",
    price: "INR 14,500 / unit",
    dimensions: "1500 x 750 x 750 mm",
    specs: [
      "18mm ISI-710 BWR Marine Plywood Core",
      "1mm Burma Teak Matte Anti-Scratch Laminate",
      "Integrated Aluminium Flip-Top Cable Grommet",
      "3-Drawer Pedestal with SS 304 Soft-Close Channels",
    ],
    swatchColor: "bg-amber-800",
    swatchLabel: "Burma Teak Matte",
  },
  {
    id: "conference-credenza",
    sku: "TC-CONF-CRED-02",
    name: "Modular Conference Credenza",
    price: "INR 16,200 / unit",
    dimensions: "1800 x 450 x 800 mm",
    specs: [
      "18mm BWR Marine Plywood Structural Body",
      "Acoustic Slatted Fascia with Matte Walnut/Teak Finish",
      "6x SS 304 Soft-Close Concealed Hinges",
      "Adjustable Internal Shelving + Levelling Glides",
    ],
    swatchColor: "bg-stone-700",
    swatchLabel: "Smoked Walnut & Teak",
  },
];

export default function SamplesGalleryPage() {
  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-emerald-600 flex items-center justify-center text-white">
              <Factory className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-bold text-lg text-slate-900">
                TeakCraft Modular Furniture — Sample & Spec Gallery
              </h1>
              <p className="text-xs text-slate-500">
                Bhosari MIDC, Pune • Physical laminate + ply swatch boxes dispatched within 24 hours
              </p>
            </div>
          </div>
          <Link
            href="/"
            className="text-xs font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Dashboard
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {SAMPLES.map((s) => (
            <div
              key={s.id}
              id={s.id}
              className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm"
            >
              <div className={`h-40 ${s.swatchColor} p-5 flex flex-col justify-between text-white`}>
                <span className="self-start text-[11px] font-mono px-2 py-0.5 rounded bg-black/30">
                  {s.sku}
                </span>
                <div>
                  <div className="text-xs opacity-80">Finish Swatch: {s.swatchLabel}</div>
                  <div className="font-bold text-lg">{s.name}</div>
                </div>
              </div>
              <div className="p-4 space-y-3">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-bold text-emerald-700">{s.price}</span>
                  <span className="text-xs text-slate-500">{s.dimensions}</span>
                </div>
                <ul className="space-y-1.5 text-xs text-slate-700">
                  {s.specs.map((sp) => (
                    <li key={sp} className="flex items-start gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      {sp}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
