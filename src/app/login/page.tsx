"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createBrowserSupabaseClient } from "@/lib/db/supabase-browser";
import { Factory, Lock } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("rajesh@teakcraft.in");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setStatus(null);
    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      router.push("/");
      return;
    }

    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);
    if (error) {
      setStatus(error.message);
      return;
    }
    router.push("/");
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-6 space-y-5 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center">
            <Factory className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-bold text-lg text-slate-900">SME Anchor Owner Login</h1>
            <p className="text-xs text-slate-500">Supabase Auth • TeakCraft Modular Furniture</p>
          </div>
        </div>

        {status && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">
            {status}
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-3 text-sm">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">Email</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Supabase Auth password"
              className="w-full px-3 py-2 rounded-lg border border-slate-200"
            />
          </label>
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold flex items-center justify-center gap-2"
          >
            <Lock className="w-4 h-4" />
            {loading ? "Signing in..." : "Sign In with Supabase"}
          </button>
        </form>

        <div className="pt-3 border-t border-slate-100 text-center">
          <Link
            href="/"
            className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
          >
            Continue in Demo Mode (No Supabase Auth Required) →
          </Link>
        </div>
      </div>
    </div>
  );
}
