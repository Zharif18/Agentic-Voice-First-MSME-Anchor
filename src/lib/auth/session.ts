import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getConfig } from "@/lib/config";
import { getActiveBusinessId } from "@/lib/db/store";
import { createServerAuthSupabaseClient } from "@/lib/db/supabase-client";

export const APP_SESSION_COOKIE = "sme_anchor_session";
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

export interface AppSession {
  authenticated: boolean;
  userId: string;
  businessId: string;
  role: "owner" | "sales" | "procurement" | "store";
  source: "supabase" | "cookie";
  expiresAt: number;
}

function getSessionSecret(): string {
  const cfg = getConfig();
  return (
    process.env.APP_SESSION_SECRET ||
    cfg.supabaseServiceRoleKey ||
    cfg.whatsapp.baileys.sessionSecret ||
    cfg.cronSecret
  );
}

function signPayload(encodedPayload: string): string {
  return crypto
    .createHmac("sha256", getSessionSecret())
    .update(encodedPayload)
    .digest("base64url");
}

export function createSessionCookieValue(params: {
  userId: string;
  businessId: string;
  role?: AppSession["role"];
  ttlMs?: number;
}): string {
  const now = Date.now();
  const payload = {
    sub: params.userId,
    businessId: params.businessId,
    role: params.role ?? "owner",
    iat: now,
    exp: now + (params.ttlMs ?? SESSION_TTL_MS),
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf-8").toString("base64url");
  const sig = signPayload(encoded);
  return `${encoded}.${sig}`;
}

export function verifySessionCookieValue(rawToken: string | undefined | null): AppSession | null {
  if (!rawToken || !rawToken.includes(".")) return null;
  const parts = rawToken.split(".");
  if (parts.length !== 2) return null;

  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = signPayload(encoded);
  const a = Buffer.from(providedSig, "utf-8");
  const b = Buffer.from(expectedSig, "utf-8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf-8")) as {
      sub?: string;
      businessId?: string;
      role?: AppSession["role"];
      exp?: number;
    };
    if (!parsed.sub || !parsed.businessId || typeof parsed.exp !== "number") {
      return null;
    }
    if (Date.now() > parsed.exp) {
      return null;
    }
    return {
      authenticated: true,
      userId: parsed.sub,
      businessId: parsed.businessId,
      role: parsed.role ?? "owner",
      source: "cookie",
      expiresAt: parsed.exp,
    };
  } catch {
    return null;
  }
}

/**
 * Verifies the active app session from either Supabase Auth cookies or the
 * HMAC-signed `sme_anchor_session` HTTP-only cookie. Never trusts unauthenticated requests.
 */
export async function getAppSession(req?: NextRequest): Promise<AppSession | null> {
  // 1. Check Supabase Auth session when configured
  try {
    const supabase = await createServerAuthSupabaseClient();
    if (supabase) {
      const { data } = await supabase.auth.getUser();
      if (data?.user) {
        const businessId = await getActiveBusinessId();
        return {
          authenticated: true,
          userId: data.user.id,
          businessId,
          role: "owner",
          source: "supabase",
          expiresAt: Date.now() + SESSION_TTL_MS,
        };
      }
    }
  } catch {
    // Next.js cookies() may throw outside request context (e.g. unit tests)
  }

  // 2. Check signed HTTP-only app session cookie
  const cookieVal = req?.cookies?.get(APP_SESSION_COOKIE)?.value;
  if (cookieVal) {
    return verifySessionCookieValue(cookieVal);
  }

  return null;
}

export function attachAppSessionCookie(
  res: NextResponse,
  params: { userId: string; businessId: string; role?: AppSession["role"] }
): NextResponse {
  const token = createSessionCookieValue(params);
  res.cookies.set(APP_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
  return res;
}
