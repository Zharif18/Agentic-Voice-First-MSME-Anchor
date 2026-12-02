"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  ArrowUpRight,
  Box,
  CheckSquare,
  ChevronRight,
  ClipboardList,
  Compass,
  Factory,
  Home,
  Menu,
  MessageSquare,
  Mic,
  Package,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Users,
  Wifi,
  X,
} from "lucide-react";
import { RuntimeMeta } from "@/components/useAnchorState";
import { WhatsAppConnection } from "@/lib/types/domain";
import { GlobalVoiceController } from "@/components/GlobalVoiceController";
import {
  dispatchVoicePhrase,
  getPageGuide,
  isPageBannerDismissed,
  setPageBannerDismissed,
} from "@/lib/voice/hub-guide";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  step?: string;
  badge?: number;
  highlight?: boolean;
}

const PRIMARY_OPS: NavItem[] = [
  { href: "/shop", label: "Storefront", icon: ShoppingBag, step: "01" },
  { href: "/inbox", label: "Customer Leads", icon: MessageSquare, step: "02" },
  { href: "/inventory", label: "Inventory & ATP", icon: Box, step: "03" },
  { href: "/procurement", label: "Procurement & RFQs", icon: ShoppingCart, step: "04" },
];

const MANAGEMENT: NavItem[] = [
  { href: "/", label: "Start Here Guide", icon: Compass },
  { href: "/voice-test", label: "Voice STT Lab", icon: Mic },
  { href: "/jobs", label: "Production Jobs & BOM", icon: ClipboardList },
  { href: "/approvals", label: "Owner Approvals", icon: CheckSquare },
  { href: "/suppliers", label: "Supplier Directory", icon: Users },
  { href: "/audit", label: "Audit Timeline", icon: Activity },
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(true);

  const pageGuide = getPageGuide(pathname);

  useEffect(() => {
    setBannerDismissed(isPageBannerDismissed(pageGuide.key));
  }, [pageGuide.key]);

  function handleDismissBanner() {
    setBannerDismissed(true);
    setPageBannerDismissed(pageGuide.key, true);
  }

  async function handleReset() {
    setResetting(true);
    try {
      await fetch("/api/demo/seed", { method: "POST" });
      if (onResetDemo) await onResetDemo();
    } finally {
      setResetting(false);
    }
  }

  // Derive page title from pathname
  const currentNav = [...PRIMARY_OPS, ...MANAGEMENT].find((item) =>
    item.href === "/" ? pathname === "/" : pathname.startsWith(item.href)
  );

  return (
    <div className="min-h-screen flex bg-slate-50 font-sans antialiased text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-slate-950 text-slate-300 border-r border-slate-800/80 z-40 select-none">
        {/* Brand Lockup */}
        <div className="p-4 border-b border-slate-800/70 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-3 group">
            <div className="h-9 w-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-bold shadow-md shadow-emerald-950/40 group-hover:bg-emerald-500 transition-colors">
              <Factory className="w-5 h-5" />
            </div>
            <div>
              <div className="font-semibold text-sm tracking-tight text-white flex items-center gap-1.5">
                <span>SME Anchor</span>
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              </div>
              <div className="text-[10px] text-slate-400 tracking-wide uppercase font-medium">
                TeakCraft • Pune MIDC
              </div>
            </div>
          </Link>
        </div>

        {/* Navigation Groups */}
        <div className="flex-1 p-3 overflow-y-auto space-y-6">
          {/* Operations Group */}
          <div>
            <div className="px-2.5 mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500 flex items-center justify-between">
              <span>Core Operations</span>
              <span className="text-[9px] font-mono text-emerald-400 bg-emerald-950/60 px-1.5 py-0.2 rounded border border-emerald-800/50">
                Workflow
              </span>
            </div>
            <nav className="space-y-0.5">
              {PRIMARY_OPS.map((item) => {
                const Icon = item.icon;
                const active = pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`group flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-medium transition-all ${
                      active
                        ? "bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 shadow-xs"
                        : "text-slate-300 hover:bg-slate-900 hover:text-white"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon
                        className={`w-4 h-4 transition-colors ${
                          active ? "text-emerald-400" : "text-slate-400 group-hover:text-slate-200"
                        }`}
                      />
                      <span>{item.label}</span>
                    </span>
                    <span
                      className={`text-[9px] font-mono tracking-wider px-1.5 py-0.5 rounded ${
                        active
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "text-slate-500 group-hover:text-slate-400"
                      }`}
                    >
                      {item.step}
                    </span>
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Management Group */}
          <div>
            <div className="px-2.5 mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Management &amp; Controls
            </div>
            <nav className="space-y-0.5">
              {MANAGEMENT.map((item) => {
                const Icon = item.icon;
                const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                const hasApprovalBadge = item.href === "/approvals" && pendingApprovalsCount > 0;

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`group flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-medium transition-all ${
                      active
                        ? "bg-slate-800 text-white border border-slate-700/60 shadow-xs"
                        : "text-slate-400 hover:bg-slate-900 hover:text-slate-200"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon
                        className={`w-4 h-4 transition-colors ${
                          active ? "text-white" : "text-slate-500 group-hover:text-slate-300"
                        }`}
                      />
                      <span>{item.label}</span>
                    </span>
                    {hasApprovalBadge && (
                      <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-amber-500 text-slate-950">
                        {pendingApprovalsCount}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>

        {/* System & Connection Status Footer */}
        <div className="p-3 border-t border-slate-800/80 bg-slate-950/90 text-xs space-y-2">
          {/* Channel Status */}
          <div className="flex items-center justify-between text-[11px] p-2 rounded-lg bg-slate-900/80 border border-slate-800/60">
            <span className="flex items-center gap-1.5 text-slate-400">
              <Wifi className="w-3.5 h-3.5 text-emerald-400" />
              <span>WhatsApp Channel</span>
            </span>
            <span className="font-medium text-emerald-400 flex items-center gap-1 font-mono text-[10px]">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block animate-pulse" />
              {meta?.whatsappProvider === "baileys"
                ? "Baileys Live"
                : meta?.whatsappSimulationMode
                ? "Simulation"
                : waConnection?.status ?? "Meta Live"}
            </span>
          </div>

          {/* Quick Engine Meta */}
          <div className="flex items-center justify-between px-2 text-[10px] text-slate-400 font-mono">
            <span>LLM: {meta?.llmProvider ?? "groq"}</span>
            <span>Store: {meta?.demoMode ? "Local" : "Supabase PG"}</span>
          </div>

          {/* Action Strip */}
          <div className="pt-1 flex items-center gap-2">
            <button
              onClick={handleReset}
              disabled={resetting}
              className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[11px] font-medium text-slate-300 transition-colors disabled:opacity-50"
              title="Reset sample data back to standard demo state"
            >
              <RefreshCw className={`w-3 h-3 ${resetting ? "animate-spin text-emerald-400" : ""}`} />
              <span>{resetting ? "Resetting..." : "Reset Data"}</span>
            </button>
            <Link
              href="/samples"
              className="py-1.5 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[11px] font-medium text-slate-300 transition-colors flex items-center gap-1"
            >
              <span>Samples</span>
              <ArrowUpRight className="w-2.5 h-2.5 text-slate-400" />
            </Link>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 w-full md:pl-64 flex flex-col min-h-screen">
        {/* Top Operational Bar */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-3 sm:px-4 py-2.5 sm:py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            {/* Mobile Menu Trigger */}
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 shrink-0"
              aria-label="Open Navigation"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Breadcrumb Indicator */}
            <div className="flex items-center gap-1.5 sm:gap-2 text-xs min-w-0">
              <span className="text-slate-600 font-medium hidden sm:inline shrink-0">TeakCraft</span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 hidden sm:inline shrink-0" />
              <span className="font-semibold text-slate-900 flex items-center gap-1.5 truncate">
                {currentNav?.icon && <currentNav.icon className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                <span className="truncate">{currentNav?.label ?? "Dashboard"}</span>
              </span>
            </div>
          </div>

          {/* Right Header Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 text-xs shrink-0">
            <Link
              href="/"
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-semibold border transition-colors whitespace-nowrap ${
                pathname === "/"
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-200"
              }`}
              title="Return to Start Here Judge Guide"
            >
              <Compass className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Guide</span>
            </Link>
            <Link
              href="/shop"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100/80 text-emerald-800 font-semibold border border-emerald-200/80 transition-colors whitespace-nowrap"
            >
              <ShoppingBag className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span className="sm:hidden">Storefront</span>
              <span className="hidden sm:inline">Public Storefront</span>
              <ArrowUpRight className="w-3 h-3 text-emerald-600 shrink-0" />
            </Link>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 min-w-0 w-full p-3 sm:p-5 md:p-8 max-w-7xl mx-auto pb-28 md:pb-12">
          {pathname !== "/" && !bannerDismissed && (
            <div
              role="region"
              aria-label="Page guide banner"
              className="mb-4 rounded-xl bg-emerald-50/90 border border-emerald-200 px-3.5 py-2.5 text-xs text-slate-800 flex items-start sm:items-center justify-between gap-2.5"
            >
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
                <span className="font-semibold text-emerald-900">
                  {pageGuide.whatItDoes}
                </span>
                <button
                  type="button"
                  onClick={() => dispatchVoicePhrase(pageGuide.trySaying)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white hover:bg-emerald-100 border border-emerald-300 text-emerald-900 font-semibold text-[11px] transition"
                >
                  <Mic className="w-3 h-3 text-emerald-600 shrink-0" />
                  <span>Try saying: &ldquo;{pageGuide.trySaying}&rdquo;</span>
                </button>
              </div>
              <button
                type="button"
                onClick={handleDismissBanner}
                aria-label="Dismiss page guide"
                className="p-1 rounded-md text-slate-500 hover:text-slate-900 hover:bg-emerald-100/80 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          {children}
        </main>
      </div>

      {/* Mobile Slide-Over Menu */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden bg-slate-950/60 backdrop-blur-xs flex"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-72 max-w-[85vw] bg-slate-950 text-slate-200 h-full p-4 flex flex-col justify-between shadow-2xl overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                <div className="flex items-center gap-2.5">
                  <div className="h-8 w-8 rounded-lg bg-emerald-600 flex items-center justify-center text-white font-bold">
                    <Factory className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="font-semibold text-sm text-white">SME Anchor</div>
                    <div className="text-[10px] text-slate-400">TeakCraft Furniture</div>
                  </div>
                </div>
                <button
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                  aria-label="Close Navigation"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Mobile Links */}
              <div className="space-y-4">
                <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                  Core Operations
                </div>
                <nav className="space-y-1">
                  {PRIMARY_OPS.map((item) => {
                    const active = pathname.startsWith(item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMobileMenuOpen(false)}
                        className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium ${
                          active
                            ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/25"
                            : "text-slate-200 hover:bg-slate-800"
                        }`}
                      >
                        <span className="flex items-center gap-3">
                          <item.icon className="w-4 h-4 text-emerald-400" />
                          <span>{item.label}</span>
                        </span>
                        <span className="text-[10px] font-mono text-slate-500">{item.step}</span>
                      </Link>
                    );
                  })}
                </nav>

                <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider pt-2 border-t border-slate-800">
                  Management
                </div>
                <nav className="space-y-1">
                  {MANAGEMENT.map((item) => {
                    const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMobileMenuOpen(false)}
                        className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium ${
                          active
                            ? "bg-slate-800 text-white border border-slate-700"
                            : "text-slate-200 hover:bg-slate-800"
                        }`}
                      >
                        <span className="flex items-center gap-3">
                          <item.icon className="w-4 h-4 text-slate-400" />
                          <span>{item.label}</span>
                        </span>
                        {item.href === "/approvals" && pendingApprovalsCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-slate-950 font-bold text-[10px]">
                            {pendingApprovalsCount}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </nav>
              </div>
            </div>

            <div className="pt-4 mt-4 border-t border-slate-800 text-xs text-slate-400 space-y-2.5">
              <div className="flex items-center justify-between text-[11px] p-2 rounded-lg bg-slate-900/80 border border-slate-800/60">
                <span className="flex items-center gap-1.5 text-slate-400">
                  <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                  <span>WhatsApp</span>
                </span>
                <span className="font-medium text-emerald-400 font-mono text-[10px]">
                  {meta?.whatsappProvider === "baileys"
                    ? "Baileys Live"
                    : meta?.whatsappSimulationMode
                    ? "Simulation"
                    : waConnection?.status ?? "Meta Live"}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleReset}
                  disabled={resetting}
                  className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[11px] font-medium text-slate-300 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${resetting ? "animate-spin text-emerald-400" : ""}`} />
                  <span>{resetting ? "Resetting..." : "Reset Data"}</span>
                </button>
                <Link
                  href="/samples"
                  onClick={() => setMobileMenuOpen(false)}
                  className="py-1.5 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[11px] font-medium text-slate-300 flex items-center gap-1"
                >
                  <span>Samples</span>
                  <ArrowUpRight className="w-2.5 h-2.5 text-slate-400" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Thumb Bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5 text-[10px] shadow-lg">
        {[
          { href: "/shop", label: "Shop", icon: ShoppingBag },
          { href: "/inbox", label: "Leads", icon: MessageSquare },
          { href: "/inventory", label: "Stock", icon: Box },
          { href: "/procurement", label: "Procure", icon: ShoppingCart },
          { href: "/", label: "Guide", icon: Compass },
        ].map((item) => {
          const Icon = item.icon;
          const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center py-2 transition-colors ${
                active ? "text-emerald-700 font-semibold" : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <Icon className="w-4 h-4 mb-0.5" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Global Voice Controller (Gemini Live + Groq Fallback) */}
      <GlobalVoiceController
        voiceEngine={meta?.voiceEngine}
        onRefreshNeeded={onResetDemo}
        hasBottomNav
      />
    </div>
  );
}
