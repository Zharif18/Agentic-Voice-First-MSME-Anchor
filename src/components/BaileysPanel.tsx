"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  LogOut,
  QrCode,
  Radio,
  RefreshCw,
  Send,
  ShieldAlert,
  Smartphone,
  Trash2,
} from "lucide-react";

interface BaileysStatusPayload {
  provider: string;
  enabled: boolean;
  warning: string;
  limits: {
    maxPerHour: number;
    maxPerRecipientPerDay: number;
    hourlyUsed: number;
  };
  runtime: {
    connectionState: string;
    qrCodeDataUrl: string | null;
    pairingCode: string | null;
    connectedPhone: string | null;
    sessionName: string;
    storageBackend: string;
    hasPersistedSession: boolean;
    lastError: string | null;
  };
}

export function BaileysPanel({ onActivity }: { onActivity?: () => Promise<void> | void }) {
  const [data, setData] = useState<BaileysStatusPayload | null>(null);
  const [pairingPhone, setPairingPhone] = useState("");
  const [testTo, setTestTo] = useState("919025013913");
  const [testBody, setTestBody] = useState("Namaste from SME Anchor! Testing live WhatsApp connection.");
  const [testNotice, setTestNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/whatsapp/baileys", { cache: "no-store" });
      if (res.ok) {
        setData(await res.json());
      }
    } catch {
      // ignore polling hiccups
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Auto-poll while waiting for QR scan or pairing completion
  useEffect(() => {
    const st = data?.runtime.connectionState;
    if (st === "connecting" || st === "qr_ready" || st === "pairing_code_ready") {
      const id = setInterval(() => {
        load();
      }, 1500);
      return () => clearInterval(id);
    }
  }, [data?.runtime.connectionState, load]);

  async function runAction(payload: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    setTestNotice(null);
    try {
      const res = await fetch("/api/whatsapp/baileys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Action failed");
      if (payload.action === "test_send") {
        setTestNotice(`Delivered: ${json.message?.status} (ID: ${json.message?.message_id?.slice(0, 14)}...)`);
      }
      await load();
      if (onActivity) await onActivity();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  const isConnected = data?.runtime.connectionState === "connected";

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden text-xs">
      {/* Header Bar */}
      <div className="px-4 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            <Radio className="w-4 h-4 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-sm tracking-tight text-white">
                WhatsApp Channel &amp; Baileys Engine
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-wide uppercase ${
                  isConnected
                    ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                    : "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                }`}
              >
                {data?.runtime.connectionState ?? "offline"}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Provider: <span className="font-medium text-slate-300">{data?.provider ?? "simulation"}</span> • Session:{" "}
              <span className="font-mono text-slate-300">{data?.runtime.sessionName ?? "default"}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={load}
            disabled={busy}
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 inline-flex items-center gap-1.5 text-xs transition disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${busy ? "animate-spin" : ""}`} /> Sync
          </button>
        </div>
      </div>

      <div className="p-4 space-y-4">
        {/* Metric Badges */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/70">
            <div className="text-[10px] uppercase font-semibold text-slate-400 tracking-wider">Kill Switch</div>
            <div className={`mt-0.5 font-semibold text-xs ${data?.enabled ? "text-emerald-700" : "text-rose-700"}`}>
              {data?.enabled ? "Active / Armed" : "Disabled (BAILEYS=off)"}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/70">
            <div className="text-[10px] uppercase font-semibold text-slate-400 tracking-wider">Hourly Window</div>
            <div className="mt-0.5 font-semibold text-xs text-slate-900 font-mono">
              {data?.limits.hourlyUsed ?? 0} / {data?.limits.maxPerHour ?? 10} msgs
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/70">
            <div className="text-[10px] uppercase font-semibold text-slate-400 tracking-wider">Daily Rate Cap</div>
            <div className="mt-0.5 font-semibold text-xs text-slate-900 font-mono">
              Max {data?.limits.maxPerRecipientPerDay ?? 3} / recipient
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/70">
            <div className="text-[10px] uppercase font-semibold text-slate-400 tracking-wider">Storage State</div>
            <div className="mt-0.5 font-semibold text-xs text-slate-700 truncate">
              {data?.runtime.storageBackend ?? "supabase_storage"}
            </div>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        {/* Action Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy || !data?.enabled}
            onClick={() => runAction({ action: "connect", mode: "qr" })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-medium disabled:opacity-40 transition shadow-sm"
          >
            <QrCode className="w-3.5 h-3.5 text-emerald-400" />
            Scan QR Code
          </button>

          <div className="flex items-center gap-1 bg-slate-50 p-0.5 rounded-lg border border-slate-200">
            <input
              type="text"
              value={pairingPhone}
              onChange={(e) => setPairingPhone(e.target.value)}
              placeholder="919876543210"
              disabled={!data?.enabled}
              className="px-2.5 py-1 rounded bg-white border border-slate-200 text-xs font-mono w-32 disabled:opacity-50"
            />
            <button
              type="button"
              disabled={busy || !data?.enabled}
              onClick={() => runAction({ action: "connect", mode: "pairing", pairingPhone })}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white hover:bg-slate-100 text-slate-700 font-medium text-xs disabled:opacity-40 transition"
            >
              <KeyRound className="w-3.5 h-3.5 text-slate-500" />
              Pair Code
            </button>
          </div>

          <button
            type="button"
            disabled={busy || !data?.enabled}
            onClick={() => runAction({ action: "reconnect" })}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 font-medium disabled:opacity-40 transition"
          >
            <RefreshCw className="w-3.5 h-3.5 text-slate-500" /> Reconnect
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => runAction({ action: "logout" })}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 font-medium transition"
          >
            <LogOut className="w-3.5 h-3.5 text-slate-500" /> Logout
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => runAction({ action: "invalidate" })}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-200/80 hover:bg-rose-50 text-rose-700 font-medium transition"
          >
            <Trash2 className="w-3.5 h-3.5 text-rose-500" /> Clear Session
          </button>
        </div>

        {/* QR Code Viewer */}
        {data?.runtime.qrCodeDataUrl && (
          <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 text-center inline-flex flex-col items-center">
            <div className="text-xs font-medium text-slate-300 mb-3 flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-emerald-400" />
              Scan QR code from WhatsApp &gt; Linked Devices
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={data.runtime.qrCodeDataUrl}
              alt="Baileys WhatsApp QR"
              className="w-44 h-44 rounded-lg bg-white p-2"
            />
          </div>
        )}

        {/* Pairing Code Display */}
        {data?.runtime.pairingCode && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs flex items-center justify-between">
            <span className="text-emerald-900 font-medium">WhatsApp Pairing Code:</span>
            <span className="font-mono font-bold text-lg tracking-widest text-emerald-950 bg-white px-3 py-1 rounded-lg border border-emerald-300">
              {data.runtime.pairingCode}
            </span>
          </div>
        )}

        {/* Connected Phone & Quick Dispatch Console */}
        {data?.runtime.connectedPhone && (
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs text-slate-700">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>
                  Linked Device: <strong className="font-mono text-slate-900">+{data.runtime.connectedPhone}</strong>
                </span>
              </div>
              <span className="text-[11px] text-slate-400">Quick Test Dispatch</span>
            </div>

            {/* Quick Contacts Chips */}
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: "Shyamalan T (Customer)", phone: "919025013913" },
                { label: "Pavithran P N (Supplier)", phone: "918148212664" },
                { label: "Srinithi R (Supplier)", phone: "919361779326" },
                { label: "Kirubashini V (Supplier)", phone: "919150272141" },
              ].map((c) => (
                <button
                  key={c.phone}
                  type="button"
                  onClick={() => setTestTo(c.phone)}
                  className={`px-2 py-0.5 rounded text-[11px] font-medium border transition ${
                    testTo === c.phone
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={testTo}
                onChange={(e) => setTestTo(e.target.value)}
                placeholder="Phone (91...)"
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono sm:w-40 focus:outline-none focus:ring-1 focus:ring-slate-900"
              />
              <input
                type="text"
                value={testBody}
                onChange={(e) => setTestBody(e.target.value)}
                placeholder="Message text..."
                className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:ring-1 focus:ring-slate-900"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => runAction({ action: "test_send", to: testTo, body: testBody })}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 transition shadow-sm"
              >
                <Send className="w-3.5 h-3.5" />
                Send
              </button>
            </div>

            {testNotice && (
              <div className="text-[11px] text-emerald-800 font-medium flex items-center gap-1.5 pt-0.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                {testNotice}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
