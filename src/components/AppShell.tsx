"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Box,
  CalendarClock,
  CheckSquare,
  ClipboardList,
  Factory,
  Home,
  MessageSquare,
  PlayCircle,
  RefreshCw,
  ShoppingBag,
  ShoppingCart,
  Users,
  Wifi,
} from "lucide-react";
import { RuntimeMeta } from "@/components/useAnchorState";
import { WhatsAppConnection } from "@/lib/types/domain";
import { useState } from "react";

const NAV_ITEMS = [
  { href: "/", label: "Overview", icon: Home },
  { href: "/inbox", label: "Inbox", icon: MessageSquare },
  { href: "/shop", label: "Storefront", icon: ShoppingBag },
  { href: "/jobs", label: "Jobs", icon: ClipboardList },
  { href: "/approvals", label: "Approvals", icon: CheckSquare },
  { href: "/procurement", label: "Procurement", icon: ShoppingCart },
  { href: "/inventory", label: "Inventory", icon: Box },
  { href: "/suppliers", label: "Suppliers", icon: Users },
  { href: "/calendar", label: "Follow-ups", icon: CalendarClock },
  { href: "/audit", label: "Audit Log", icon: Activity },
  { href: "/demo", label: "3-Min Demo", icon: PlayCircle },
];

export function AppShell({
  children,
  meta,
  waConnection,
  pendingApprovalsCount = 0,
  onResetDemo,
}: {
  children: React.ReactNode;
  meta: RuntimeMeta | null;
  waConnection?: WhatsAppConnection;
  pendingApprovalsCount?: number;
  onResetDemo?: () => Promise<void>;
}) {
  const pathname = usePathname();
  const [resetting, setResetting] = useState(false);

  async function handleReset() {
    setResetting(true);
    try {
      await fetch("/api/demo/seed", { method: "POST" });
      if (onResetDemo) await onResetDemo();
    } finally {
      setResetting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-slate-900 text-slate-100 border-r border-slate-800">
        <div className="p-4 border-b border-slate-800 flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-lg bg-emerald-500 flex items-center justify-center text-slate-950 font-bold">
            <Factory className="w-5 h-5" />
          </div>
          <div>
            <div className="font-semibold text-sm tracking-tight text-white">SME Anchor</div>
            <div className="text-[11px] text-slate-400">TeakCraft Furniture • Pune</div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center justify-between px-3 py-2 rounded-lg text-sm transition ${
                  active
                    ? "bg-emerald-500/15 text-emerald-300 font-medium"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4" />
                  {item.label}
                </span>
                {item.href === "/approvals" && pendingApprovalsCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[11px] font-semibold rounded-full bg-amber-500 text-slate-950">
                    {pendingApprovalsCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800 space-y-2 text-xs">
          <div className="flex items-center justify-between text-slate-300">
            <span className="flex items-center gap-1.5">
              <Wifi className="w-3.5 h-3.5 text-emerald-400" />
              WhatsApp
            </span>
            <span className="px-2 py-0.5 rounded bg-slate-800 text-emerald-300 font-medium">
              {meta?.whatsappProvider === "baileys"
                ? "Baileys (Test)"
                : meta?.whatsappSimulationMode
                ? "Simulation"
                : waConnection?.status ?? "Meta Live"}
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-400">
            <span>LLM</span>
            <span className="font-mono text-[11px] text-slate-200">{meta?.llmProvider ?? "groq"}</span>
          </div>
          <div className="flex items-center justify-between text-slate-400">
            <span>Store</span>
            <span className="font-mono text-[11px] text-slate-200">
              {meta?.demoMode ? "Demo Local" : "Supabase PG"}
            </span>
          </div>
          <div className="pt-1 flex gap-2">
            <button
              onClick={handleReset}
              disabled={resetting}
              className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 transition disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${resetting ? "animate-spin" : ""}`} />
              {resetting ? "Resetting..." : "Reset Seed"}
            </button>
            <Link
              href="/samples"
              className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200"
            >
              Samples
            </Link>
          </div>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="md:hidden sticky top-0 z-30 bg-slate-900 text-white px-4 py-3 flex items-center justify-between border-b border-slate-800">
        <div className="flex items-center gap-2">
          <Factory className="w-5 h-5 text-emerald-400" />
          <span className="font-semibold text-sm">SME Anchor</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
            {meta?.whatsappProvider === "baileys"
              ? "Baileys"
              : meta?.whatsappSimulationMode
              ? "WA Sim"
              : "WA Live"}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/demo"
            className="text-xs px-2.5 py-1 rounded bg-emerald-500 text-slate-950 font-semibold"
          >
            3-Min Demo
          </Link>
          <button
            onClick={handleReset}
            disabled={resetting}
            className="p-1.5 rounded bg-slate-800 text-slate-200"
            title="Reset Seed"
          >
            <RefreshCw className={`w-4 h-4 ${resetting ? "animate-spin" : ""}`} />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 md:pl-64 pb-20 md:pb-8">
        <div className="max-w-7xl mx-auto p-4 md:p-6">{children}</div>
      </main>

      {/* Mobile Bottom Nav */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 grid grid-cols-5 text-[10px]">
        {[
          { href: "/", label: "Home", icon: Home },
          { href: "/inbox", label: "Inbox", icon: MessageSquare },
          { href: "/jobs", label: "Jobs", icon: ClipboardList },
          { href: "/approvals", label: "Approvals", icon: CheckSquare },
          { href: "/procurement", label: "Quotes", icon: ShoppingCart },
        ].map((item) => {
          const Icon = item.icon;
          const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`relative flex flex-col items-center justify-center py-2 ${
                active ? "text-emerald-600 font-semibold" : "text-slate-500"
              }`}
            >
              <Icon className="w-4 h-4 mb-0.5" />
              <span>{item.label}</span>
              {item.href === "/approvals" && pendingApprovalsCount > 0 && (
                <span className="absolute top-1 right-4 px-1 rounded-full bg-amber-500 text-slate-950 text-[9px] font-bold">
                  {pendingApprovalsCount}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
