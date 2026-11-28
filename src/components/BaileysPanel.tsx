"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, KeyRound, LogOut, QrCode, RefreshCw, ShieldAlert, Trash2 } from "lucide-react";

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
        setTestNotice(`Message status: ${json.message?.status} (ID: ${json.message?.message_id})`);
      }
      await load();
      if (onActivity) await onActivity();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-sm text-slate-900">
            WhatsApp Channel & Baileys Local Test Adapter
          </span>
          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-800">
            Active Provider: {data?.provider ?? "simulation"}
          </span>
        </div>
        <button
          type="button"
          onClick={load}
          className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1"
        >
          <RefreshCw className="w-3 h-3" /> Refresh
        </button>
      </div>

      {/* Required Safety Warning */}
      <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 text-xs flex items-start gap-2">
        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <div>
          <strong>Warning:</strong>{" "}
          {data?.warning ??
            "Baileys is an unofficial WhatsApp Web integration intended only for local testing. Do not use your primary business WhatsApp number."}
        </div>
      </div>

      {/* Kill Switch & Rate Limit Readout */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
          <div className="text-slate-500">Kill Switch</div>
          <div className={`font-semibold ${data?.enabled ? "text-emerald-700" : "text-rose-700"}`}>
            {data?.enabled ? "ENABLED" : "DISABLED (BAILEYS_ENABLED=false)"}
          </div>
        </div>
        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
          <div className="text-slate-500">Session State</div>
          <div className="font-semibold text-slate-900">
            {data?.runtime.connectionState ?? "disabled"}
          </div>
        </div>
        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
          <div className="text-slate-500">Hourly Cap</div>
          <div className="font-semibold text-slate-900">
            {data?.limits.hourlyUsed ?? 0} / {data?.limits.maxPerHour ?? 10} msg/hr
          </div>
        </div>
        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
          <div className="text-slate-500">Recipient Cap</div>
          <div className="font-semibold text-slate-900">
            Max {data?.limits.maxPerRecipientPerDay ?? 3} msg/day
          </div>
        </div>
      </div>

      {error && (
        <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-1.5">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {data?.runtime.lastError && (
        <div className="p-2 rounded bg-slate-50 text-xs text-slate-600">
          Last status note: {data.runtime.lastError}
        </div>
      )}

      {/* Auth & Session Controls */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          disabled={busy || !data?.enabled}
          onClick={() => runAction({ action: "connect", mode: "qr" })}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium disabled:opacity-40"
        >
          <QrCode className="w-3.5 h-3.5" />
          Connect via QR
        </button>

        <div className="flex items-center gap-1">
          <input
            type="text"
            value={pairingPhone}
            onChange={(e) => setPairingPhone(e.target.value)}
            placeholder="Test # (e.g. 9198...)"
            disabled={!data?.enabled}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-mono w-36 disabled:opacity-50"
          />
          <button
            type="button"
            disabled={busy || !data?.enabled}
            onClick={() => runAction({ action: "connect", mode: "pairing", pairingPhone })}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium disabled:opacity-40"
          >
            <KeyRound className="w-3.5 h-3.5" />
            Pair Code
          </button>
        </div>

        <button
          type="button"
          disabled={busy || !data?.enabled}
          onClick={() => runAction({ action: "reconnect" })}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs disabled:opacity-40"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Reconnect
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => runAction({ action: "logout" })}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
        >
          <LogOut className="w-3.5 h-3.5" /> Logout
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => runAction({ action: "invalidate" })}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-700 text-xs"
        >
          <Trash2 className="w-3.5 h-3.5" /> Invalidate Session
        </button>
      </div>

      {data?.runtime.qrCodeDataUrl && (
        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 inline-block">
          <div className="text-xs font-medium text-slate-700 mb-2">
            Scan QR with your dedicated test WhatsApp number:
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={data.runtime.qrCodeDataUrl} alt="Baileys WhatsApp QR" className="w-48 h-48" />
        </div>
      )}

      {data?.runtime.pairingCode && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs">
          WhatsApp Pairing Code:{" "}
          <span className="font-mono font-bold text-base tracking-widest text-emerald-900">
            {data.runtime.pairingCode}
          </span>
        </div>
      )}

      {data?.runtime.connectedPhone && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 space-y-2">
          <div className="text-xs text-emerald-800 font-medium">
            Connected Test Number: +{data.runtime.connectedPhone} (Session stored in{" "}
            {data.runtime.storageBackend})
          </div>
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {[
              { label: "Shyamalan T (Cust)", phone: "919025013913" },
              { label: "Mom (Cust)", phone: "918608120262" },
              { label: "pavithran P N (Sup)", phone: "918148212664" },
              { label: "Srinithi R (Sup)", phone: "919361779326" },
              { label: "kirubashini V (Sup)", phone: "919150272141" },
            ].map((c) => (
              <button
                key={c.phone}
                type="button"
                onClick={() => setTestTo(c.phone)}
                className={`px-2 py-0.5 rounded border ${
                  testTo === c.phone
                    ? "bg-emerald-700 text-white border-emerald-700"
                    : "bg-white text-slate-700 border-slate-200"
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
              placeholder="Recipient phone"
              className="px-2.5 py-1.5 rounded border border-slate-200 bg-white text-xs font-mono sm:w-36"
            />
            <input
              type="text"
              value={testBody}
              onChange={(e) => setTestBody(e.target.value)}
              placeholder="Test message..."
              className="flex-1 px-2.5 py-1.5 rounded border border-slate-200 bg-white text-xs"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => runAction({ action: "test_send", to: testTo, body: testBody })}
              className="px-3 py-1.5 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold disabled:opacity-50"
            >
              Send Test WA
            </button>
          </div>
          {testNotice && <div className="text-[11px] text-emerald-900 font-medium">{testNotice}</div>}
        </div>
      )}
    </div>
  );
}
