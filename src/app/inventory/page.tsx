"use client";

import { AppShell } from "@/components/AppShell";
import { formatInr, formatTimeAgo, useAnchorState } from "@/components/useAnchorState";
import { Box } from "lucide-react";

export default function InventoryPage() {
  const { state, meta, refresh } = useAnchorState();
  const pendingApprovals = state?.approvals.filter((a) => a.status === "pending") ?? [];

  return (
    <AppShell
      meta={meta}
      waConnection={state?.whatsapp_connections[0]}
      pendingApprovalsCount={pendingApprovals.length}
      onResetDemo={refresh}
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Box className="w-5 h-5 text-emerald-600" />
            Inventory & Available-to-Promise (ATP)
          </h1>
          <p className="text-sm text-slate-600">
            Live raw-material stock, reservations, incoming PO quantities, and shortage thresholds.
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="p-3">Material</th>
                <th className="p-3">Location</th>
                <th className="p-3">On Hand</th>
                <th className="p-3">Reserved</th>
                <th className="p-3">Incoming PO</th>
                <th className="p-3">ATP</th>
                <th className="p-3">Reorder Level</th>
                <th className="p-3">Std. Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(state?.inventory_items ?? []).map((inv) => {
                const mat = state?.materials.find((m) => m.id === inv.material_id);
                const atp = Math.max(0, inv.on_hand_qty - inv.reserved_qty) + inv.incoming_qty;
                const low = mat ? atp <= mat.reorder_level : false;
                return (
                  <tr key={inv.id}>
                    <td className="p-3">
                      <div className="font-semibold text-slate-900">{mat?.name}</div>
                      <div className="font-mono text-[11px] text-slate-500">{mat?.code}</div>
                    </td>
                    <td className="p-3 text-slate-600">{inv.warehouse_location}</td>
                    <td className="p-3 font-medium">
                      {inv.on_hand_qty} {mat?.unit}
                    </td>
                    <td className="p-3">{inv.reserved_qty}</td>
                    <td className="p-3 text-blue-700 font-medium">{inv.incoming_qty}</td>
                    <td className={`p-3 font-bold ${low ? "text-amber-700" : "text-emerald-700"}`}>
                      {atp} {mat?.unit}
                    </td>
                    <td className="p-3">{mat?.reorder_level}</td>
                    <td className="p-3">{formatInr(mat?.standard_unit_cost)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
          <h2 className="font-semibold text-sm text-slate-900">Inventory Transactions</h2>
          <div className="divide-y divide-slate-100 text-xs">
            {(state?.inventory_transactions ?? [])
              .slice()
              .reverse()
              .map((tx) => {
                const mat = state?.materials.find((m) => m.id === tx.material_id);
                return (
                  <div key={tx.id} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <span className="uppercase font-semibold px-1.5 py-0.5 rounded bg-slate-100 mr-2">
                        {tx.tx_type}
                      </span>
                      <span className="font-medium">{mat?.name}</span> • Qty: {tx.quantity} •{" "}
                      <span className="text-slate-500">{tx.notes}</span>
                    </div>
                    <span className="text-slate-400">{formatTimeAgo(tx.created_at)}</span>
                  </div>
                );
              })}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
