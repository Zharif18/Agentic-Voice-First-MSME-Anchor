import { NextRequest, NextResponse } from "next/server";
import { getAppSession } from "@/lib/auth/session";
import { getConfig } from "@/lib/config";

export const dynamic = "force-dynamic";

const TOKEN_TTL_MS = 15 * 60 * 1000; // 15 minutes session lifetime
const NEW_SESSION_TTL_MS = 60 * 1000; // 60 seconds to establish WebSocket

function sanitizeError(err: unknown, secretKey: string): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (!secretKey) return raw;
  return raw.split(secretKey).join("[REDACTED]");
}

export async function POST(req: NextRequest) {
  const cfg = getConfig();
  const apiKey = cfg.voice.geminiApiKey;

  try {
    // 1. Require authenticated app session
    const session = await getAppSession(req);
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized: valid app session required" },
        { status: 401 }
      );
    }

    if (cfg.voice.engine === "groq-loop") {
      return NextResponse.json(
        {
          error: "Gemini Live disabled because VOICE_ENGINE=groq-loop",
          fallbackEngine: "groq-loop",
        },
        { status: 503 }
      );
    }

    if (!apiKey) {
      return NextResponse.json(
        {
          error: "GEMINI_API_KEY is not configured on the server.",
          fallbackEngine: "groq-loop",
        },
        { status: 503 }
      );
    }

    const now = Date.now();
    const expireTime = new Date(now + TOKEN_TTL_MS).toISOString();
    const newSessionExpireTime = new Date(now + NEW_SESSION_TTL_MS).toISOString();

    const upstreamRes = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/auth_tokens",
      {
        method: "POST",
        headers: {
          "x-goog-api-key": apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          uses: 1,
          expireTime,
          newSessionExpireTime,
        }),
      }
    );

    if (!upstreamRes.ok) {
      const errBody = await upstreamRes.text().catch(() => "");
      let upstreamReason = `HTTP ${upstreamRes.status}`;
      try {
        const parsedErr = JSON.parse(errBody) as { error?: { message?: string } };
        if (parsedErr.error?.message) {
          upstreamReason = sanitizeError(parsedErr.error.message, apiKey);
        }
      } catch {
        // keep HTTP status
      }
      const safeErr = sanitizeError(errBody, apiKey).slice(0, 400);
      console.error(
        `[voice/live-token] Ephemeral token mint failed (${upstreamRes.status}): ${safeErr}`
      );
      return NextResponse.json(
        {
          error: `Gemini Live rejected key/request: ${upstreamReason}`,
          fallbackEngine: "groq-loop",
        },
        { status: 502 }
      );
    }

    const data = (await upstreamRes.json()) as {
      name?: string;
      expireTime?: string;
      newSessionExpireTime?: string;
    };

    if (!data.name) {
      console.error("[voice/live-token] Upstream response missing ephemeral token name");
      return NextResponse.json(
        {
          error: "Gemini auth_tokens response missing token name",
          fallbackEngine: "groq-loop",
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      token: data.name,
      expiresAt: data.expireTime ?? expireTime,
      newSessionExpiresAt: data.newSessionExpireTime ?? newSessionExpireTime,
      model: cfg.voice.geminiLiveModel,
      wsUrl:
        "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained",
    });
  } catch (err) {
    const safeMsg = sanitizeError(err, apiKey);
    console.error(`[voice/live-token] Error minting ephemeral token: ${safeMsg}`);
    return NextResponse.json(
      {
        error: "Unable to create Gemini Live session token",
        fallbackEngine: "groq-loop",
      },
      { status: 500 }
    );
  }
}
