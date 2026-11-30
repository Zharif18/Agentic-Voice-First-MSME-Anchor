"use client";

import { useCallback, useEffect, useState } from "react";
import { DatabaseState, JobLifecycleState } from "@/lib/types/domain";

export interface RuntimeMeta {
  demoMode: boolean;
  hasValidSupabase: boolean;
  whatsappProvider?: "simulation" | "meta" | "baileys";
  whatsappSimulationMode: boolean;
  baileysEnabled?: boolean;
  baileysWarning?: string;
  llmProvider: string;
  llmModel: string;
  voiceEngine?: "gemini-live" | "groq-loop";
  appUrl: string;
}

export function useAnchorState() {
  const [state, setState] = useState<DatabaseState | null>(null);
  const [meta, setMeta] = useState<RuntimeMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load state");
      setState(data.state);
      setMeta(data.meta);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error loading data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const handleRefreshEvent = () => {
      refresh();
    };
    window.addEventListener("sme-anchor:refresh", handleRefreshEvent);
    return () => {
      window.removeEventListener("sme-anchor:refresh", handleRefreshEvent);
    };
  }, [refresh]);

  return { state, meta, loading, error, refresh };
}

export function formatInr(amount: number | null | undefined): string {
  if (amount == null) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatTimeAgo(iso: string | null | undefined): string {
  if (!iso) return "—";
  const mins = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export const JOB_STATE_LABELS: Record<JobLifecycleState, string> = {
  enquiry_received: "Enquiry Received",
  qualifying: "Qualifying",
  awaiting_owner_review: "Awaiting Owner Review",
  quotation_sent: "Quotation Sent",
  negotiation: "Negotiation",
  order_confirmed: "Order Confirmed",
  planning: "Planning",
  material_shortage_detected: "Shortage Detected",
  purchase_requisition_pending: "PR Pending",
  procurement_pending: "Procurement Pending",
  rfq_pending_approval: "RFQ Pending Approval",
  rfq_sent: "RFQ Sent",
  quotations_received: "Quotations Received",
  supplier_selection_pending: "Supplier Selection",
  po_pending_approval: "PO Pending Approval",
  po_created: "PO Created",
  material_in_transit: "Material In Transit",
  material_received: "Material Received",
  production_in_progress: "Production In Progress",
  ready_for_dispatch: "Ready For Dispatch",
  completed: "Completed",
  cancelled: "Cancelled",
};
