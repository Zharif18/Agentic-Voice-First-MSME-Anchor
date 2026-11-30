"use client";

import { useState } from "react";
import { AppShell } from "@/components/AppShell";
import { formatInr, formatTimeAgo, useAnchorState } from "@/components/useAnchorState";
import { useVoiceUiAction } from "@/components/useVoiceUiAction";
import { findBestFuzzyMatch } from "@/lib/voice/ui-actions";
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Box,
  CheckCircle2,
  PackagePlus,
  Plus,
  RefreshCw,
  Search,
} from "lucide-react";

export default function InventoryPage() {
  const { state, meta, refresh } = useAnchorState();
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [adjustingItem, setAdjustingItem] = useState<{ id: string; name: string; current: number; unit: string } | null>(null);
  const [adjustQty, setAdjustQty] = useState<string>("20");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const materials = state?.materials ?? [];
  const inventoryItems = state?.inventory_items ?? [];
  const transactions = state?.inventory_transactions ?? [];
  const pendingApprovals = state?.approvals.filter((a) => a.status === "pending") ?? [];

  // Compute status for all inventory items
  const itemsWithMetrics = inventoryItems.map((inv) => {
    const mat = materials.find((m) => m.id === inv.material_id);
    const atp = Math.max(0, inv.on_hand_qty - inv.reserved_qty) + inv.incoming_qty;
    const isShortage = mat ? atp <= mat.reorder_level : false;
    const shortageAmount = mat ? Math.max(0, mat.reorder_level - atp) : 0;
    return {
      inv,
      mat,
      atp,
      isShortage,
      shortageAmount,
    };
  });

  const totalItems = itemsWithMetrics.length;
  const shortageCount = itemsWithMetrics.filter((i) => i.isShortage).length;
  const healthyCount = totalItems - shortageCount;

  const filteredItems = itemsWithMetrics.filter(({ mat }) => {
    if (!mat) return false;
    const matchesSearch =
      mat.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      mat.code.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCategory =
      selectedCategory === "all" || mat.category.toLowerCase() === selectedCategory.toLowerCase();
    return matchesSearch && matchesCategory;
  });

  const categories = Array.from(new Set(materials.map((m) => m.category))).filter(Boolean);

  useVoiceUiAction(
    ["filter_inventory", "open_restock_modal", "refresh_stock"],
    (payload) => {
      if (payload.action === "refresh_stock") {
        void refresh();
        setMsg("Refreshed warehouse inventory levels.");
        return;
      }

      if (payload.action === "filter_inventory") {
        if (payload.clear) {
          setSearchTerm("");
          setSelectedCategory("all");
          return;
        }
        if (payload.category) {
          const catMatch =
            payload.category.toLowerCase() === "all"
              ? "all"
              : findBestFuzzyMatch(payload.category, categories, (c) => c) ?? "all";
          setSelectedCategory(catMatch);
        }
        if (payload.search !== undefined) {
          setSearchTerm(payload.search);
        } else if (payload.target && !payload.category) {
          setSearchTerm(payload.target);
        }
        return;
      }

      if (payload.action === "open_restock_modal") {
        if (payload.close) {
          setAdjustingItem(null);
          return;
        }
        const match = findBestFuzzyMatch(
          payload.target,
          itemsWithMetrics,
          (i) => `${i.mat?.name ?? ""} ${i.mat?.code ?? ""}`
        );
        if (match) {
          setAdjustingItem({
            id: match.inv.id,
            name: match.mat?.name ?? "Material",
            current: match.inv.on_hand_qty,
            unit: match.mat?.unit ?? "units",
          });
        } else {
          setMsg(
            payload.target
              ? `No inventory material found matching "${payload.target}".`
              : "Please specify which material to restock."
          );
        }
      }
    },
    Boolean(state)
  );

  async function handleAdjustStock(e: React.FormEvent) {
    e.preventDefault();
    if (!adjustingItem) return;
    setSaving(true);
    try {
      const res = await fetch("/api/inventory/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          inventoryItemId: adjustingItem.id,
          quantityDelta: Number(adjustQty),
          reason: `Restocked ${adjustQty} ${adjustingItem.unit} via Inventory Manager`,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to adjust stock");
      setMsg(`Stock updated for ${adjustingItem.name}! New on-hand: ${json.newOnHand} ${adjustingItem.unit}`);
      setAdjustingItem(null);
      await refresh();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Error updating stock");
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell
      meta={meta}
      waConnection={state?.whatsapp_connections[0]}
      pendingApprovalsCount={pendingApprovals.length}
      onResetDemo={refresh}
    >
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-emerald-100 text-emerald-800">
                <Box className="w-5 h-5" />
              </span>
              <h1 className="text-xl font-bold text-slate-900">Inventory &amp; Stock Management</h1>
            </div>
            <p className="text-xs text-slate-600 mt-1">
              Clear-cut view of current raw materials on hand, stock reserved for confirmed jobs, and shortages that need to be filled.
            </p>
          </div>
          <button
            onClick={() => refresh()}
            className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5 text-slate-700 w-fit"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Stock
          </button>
        </div>

        {/* Global Feedback */}
        {msg && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 text-xs flex items-center justify-between">
            <span className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              {msg}
            </span>
            <button onClick={() => setMsg(null)} className="underline hover:no-underline font-medium">
              Dismiss
            </button>
          </div>
        )}

        {/* Top Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200 flex items-center gap-3">
            <div className="p-3 rounded-lg bg-slate-100 text-slate-700">
              <Box className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs text-slate-500 font-medium">Tracked Materials</div>
              <div className="text-xl font-bold text-slate-900">{totalItems} SKUs</div>
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-emerald-200 bg-emerald-50/20 flex items-center gap-3">
            <div className="p-3 rounded-lg bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs text-emerald-800 font-medium">Sufficient Stock</div>
              <div className="text-xl font-bold text-emerald-700">{healthyCount} SKUs</div>
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-rose-200 bg-rose-50/20 flex items-center gap-3">
            <div className="p-3 rounded-lg bg-rose-100 text-rose-700">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs text-rose-800 font-medium">Needs to be Filled!</div>
              <div className="text-xl font-bold text-rose-700">{shortageCount} Shortages</div>
            </div>
          </div>
        </div>

        {/* Search & Category Filter */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2 flex-1 sm:max-w-md w-full">
            <div className="relative w-full">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search material by name or SKU..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 bg-white text-xs focus:ring-1 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div className="flex items-center gap-1.5 w-full sm:w-auto max-w-full overflow-x-auto no-scrollbar text-xs pb-1 sm:pb-0">
            <button
              onClick={() => setSelectedCategory("all")}
              className={`px-3 py-1.5 rounded-lg font-medium whitespace-nowrap shrink-0 transition ${
                selectedCategory === "all"
                  ? "bg-slate-900 text-white"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              All Categories
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 rounded-lg font-medium capitalize whitespace-nowrap shrink-0 transition ${
                  selectedCategory === cat
                    ? "bg-slate-900 text-white"
                    : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Mobile Inventory Cards (< md) */}
        <div className="md:hidden space-y-3">
          {filteredItems.map(({ inv, mat, atp, isShortage, shortageAmount }) => (
            <div
              key={inv.id}
              className={`bg-white rounded-xl border p-3.5 space-y-2.5 shadow-xs ${
                isShortage ? "border-rose-300 bg-rose-50/20" : "border-slate-200"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-sm text-slate-900 leading-snug">{mat?.name}</div>
                  <div className="flex items-center gap-2 mt-1 flex-wrap">
                    <span className="font-mono text-[10px] text-slate-500">{mat?.code}</span>
                    <span className="capitalize px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-medium">
                      {mat?.category}
                    </span>
                  </div>
                </div>
                {isShortage ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 inline-flex items-center gap-1 shrink-0">
                    <AlertTriangle className="w-2.5 h-2.5" />
                    Fill {shortageAmount} {mat?.unit}
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800 inline-flex items-center gap-1 shrink-0">
                    <CheckCircle2 className="w-2.5 h-2.5" />
                    In Stock
                  </span>
                )}
              </div>

              <div className="grid grid-cols-4 gap-2 text-[11px] bg-slate-50 rounded-lg p-2.5 border border-slate-100 text-center">
                <div>
                  <span className="text-[10px] text-slate-400 block">On Hand</span>
                  <strong className="text-slate-900">{inv.on_hand_qty}</strong>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block">Reserved</span>
                  <strong className="text-slate-700">{inv.reserved_qty}</strong>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block">Incoming</span>
                  <strong className="text-blue-700">{inv.incoming_qty > 0 ? `+${inv.incoming_qty}` : "—"}</strong>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block">ATP</span>
                  <strong className={isShortage ? "text-rose-700" : "text-emerald-700"}>{atp}</strong>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>
                  Reorder level: <strong className="text-slate-700">{mat?.reorder_level} {mat?.unit}</strong>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setAdjustingItem({
                      id: inv.id,
                      name: mat?.name ?? "Material",
                      current: inv.on_hand_qty,
                      unit: mat?.unit ?? "units",
                    })
                  }
                  className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 font-semibold text-[11px] text-slate-800 inline-flex items-center gap-1"
                >
                  <Plus className="w-3 h-3 text-emerald-600" />
                  Restock
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* The Clean Single-Page Desktop Inventory Table (>= md) */}
        <div className="hidden md:block bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                <tr>
                  <th className="p-3 w-56">Material Name &amp; SKU</th>
                  <th className="p-3 w-28">Category</th>
                  <th className="p-3 w-28 text-right">On Hand</th>
                  <th className="p-3 w-28 text-right">Reserved (Jobs)</th>
                  <th className="p-3 w-28 text-right">Incoming PO</th>
                  <th className="p-3 w-32 text-right">Free to Promise (ATP)</th>
                  <th className="p-3 w-28 text-right">Reorder Level</th>
                  <th className="p-3 w-36">Status</th>
                  <th className="p-3 text-right w-28">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredItems.map(({ inv, mat, atp, isShortage, shortageAmount }) => {
                  return (
                    <tr
                      key={inv.id}
                      className={`hover:bg-slate-50/80 transition ${
                        isShortage ? "bg-rose-50/30" : ""
                      }`}
                    >
                      <td className="p-3">
                        <div className="font-semibold text-slate-900">{mat?.name}</div>
                        <div className="font-mono text-[10px] text-slate-500">{mat?.code}</div>
                      </td>

                      <td className="p-3">
                        <span className="capitalize px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-medium">
                          {mat?.category}
                        </span>
                      </td>

                      <td className="p-3 text-right font-medium text-slate-900">
                        {inv.on_hand_qty} {mat?.unit}
                      </td>

                      <td className="p-3 text-right text-slate-600">
                        {inv.reserved_qty} {mat?.unit}
                      </td>

                      <td className="p-3 text-right text-blue-700 font-medium">
                        {inv.incoming_qty > 0 ? `+${inv.incoming_qty} ${mat?.unit}` : "—"}
                      </td>

                      <td className="p-3 text-right">
                        <span
                          className={`font-bold ${
                            isShortage ? "text-rose-700" : "text-emerald-700"
                          }`}
                        >
                          {atp} {mat?.unit}
                        </span>
                      </td>

                      <td className="p-3 text-right text-slate-600">
                        {mat?.reorder_level} {mat?.unit}
                      </td>

                      <td className="p-3">
                        {isShortage ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 inline-flex items-center gap-1">
                            <AlertTriangle className="w-2.5 h-2.5" />
                            Shortage: Fill {shortageAmount} {mat?.unit}!
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800 inline-flex items-center gap-1">
                            <CheckCircle2 className="w-2.5 h-2.5" />
                            In Stock
                          </span>
                        )}
                      </td>

                      <td className="p-3 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setAdjustingItem({
                              id: inv.id,
                              name: mat?.name ?? "Material",
                              current: inv.on_hand_qty,
                              unit: mat?.unit ?? "units",
                            })
                          }
                          className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 font-semibold text-[11px] text-slate-700 inline-flex items-center gap-1"
                        >
                          <Plus className="w-3 h-3 text-emerald-600" />
                          Restock
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Adjust Stock Modal */}
        {adjustingItem && (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-xl">
              <div>
                <h3 className="font-bold text-base text-slate-900">Restock Material</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Update inventory on-hand count for <strong>{adjustingItem.name}</strong>.
                </p>
                <div className="text-xs font-mono text-emerald-700 font-semibold mt-1">
                  Current stock: {adjustingItem.current} {adjustingItem.unit}
                </div>
              </div>

              <form onSubmit={handleAdjustStock} className="space-y-3 text-xs">
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700">
                    Quantity to Add (+) or Deduct (-)
                  </span>
                  <input
                    type="number"
                    required
                    value={adjustQty}
                    onChange={(e) => setAdjustQty(e.target.value)}
                    placeholder="e.g. 20"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-semibold"
                  />
                </label>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setAdjustQty("10")}
                    className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-[11px] font-medium"
                  >
                    +10
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjustQty("25")}
                    className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-[11px] font-medium"
                  >
                    +25
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjustQty("50")}
                    className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-[11px] font-medium"
                  >
                    +50
                  </button>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setAdjustingItem(null)}
                    className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs disabled:opacity-50"
                  >
                    {saving ? "Updating..." : "Save Stock Level"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Recent Transactions */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <h2 className="font-semibold text-sm text-slate-900">Recent Inventory Logs</h2>
          <div className="divide-y divide-slate-100 text-xs max-h-56 overflow-y-auto">
            {transactions.length === 0 ? (
              <div className="text-slate-400 py-3 text-center">No inventory transactions yet.</div>
            ) : (
              transactions
                .slice()
                .reverse()
                .slice(0, 10)
                .map((tx) => {
                  const mat = materials.find((m) => m.id === tx.material_id);
                  return (
                    <div key={tx.id} className="py-2.5 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        {tx.tx_type === "reserve" ? (
                          <ArrowDownCircle className="w-4 h-4 text-amber-600" />
                        ) : (
                          <ArrowUpCircle className="w-4 h-4 text-emerald-600" />
                        )}
                        <div>
                          <span className="font-medium text-slate-900">{mat?.name}</span>
                          <span className="text-slate-500 ml-2 font-mono">
                            {tx.tx_type === "reserve" ? "-" : "+"}
                            {tx.quantity} {mat?.unit}
                          </span>
                          <div className="text-[10px] text-slate-400">{tx.notes}</div>
                        </div>
                      </div>
                      <span className="text-[10px] text-slate-400">{formatTimeAgo(tx.created_at)}</span>
                    </div>
                  );
                })
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
