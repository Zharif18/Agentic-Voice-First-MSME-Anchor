import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getConfig } from "@/lib/config";
import { sanitizeSecretError } from "@/lib/voice/sarvam-adapter";
import {
  getSpeechAdapter,
  SttLanguage,
  SttProvider,
  TranscriptionResult,
} from "@/lib/voice/speech-adapter";

const QueryOrFieldSchema = z.object({
  language: z.enum(["auto", "en", "ta"]).optional().default("auto"),
  provider: z.enum(["sarvam", "groq", "browser", "gnani"]).optional(),
  prompt: z.string().max(1000).optional(),
});

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const start = performance.now();
  let requestedLanguage: SttLanguage = "auto";
  let requestedProvider: SttProvider | undefined;

  try {
    const contentType = req.headers.get("content-type") || "";
    let audioFile: File | Blob | null = null;
    let customPrompt: string | undefined;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const rawLang = formData.get("language")?.toString();
      const rawProvider = formData.get("provider")?.toString();
      const rawPrompt = formData.get("prompt")?.toString();

      const parsedMeta = QueryOrFieldSchema.safeParse({
        language: rawLang || "auto",
        provider: rawProvider || undefined,
        prompt: rawPrompt || undefined,
      });

      if (!parsedMeta.success) {
        return NextResponse.json(
          {
            error: "Invalid voice request parameters",
            details: parsedMeta.error.flatten(),
            latency_ms: Math.round(performance.now() - start),
          },
          { status: 400 }
        );
      }

      requestedLanguage = parsedMeta.data.language;
      requestedProvider = parsedMeta.data.provider;
      customPrompt = parsedMeta.data.prompt;

      const fileCandidate = formData.get("file") || formData.get("audio");
      if (fileCandidate && typeof fileCandidate === "object" && "size" in fileCandidate) {
        audioFile = fileCandidate as File;
      }
    } else if (contentType.includes("application/json")) {
      const body = await req.json();
      const parsed = QueryOrFieldSchema.extend({
        audioBase64: z.string().min(1, "audioBase64 is required"),
        filename: z.string().optional(),
        mimeType: z.string().optional().default("audio/webm"),
      }).safeParse(body);

      if (!parsed.success) {
        return NextResponse.json(
          {
            error: "Invalid JSON voice payload",
            details: parsed.error.flatten(),
            latency_ms: Math.round(performance.now() - start),
          },
          { status: 400 }
        );
      }

      requestedLanguage = parsed.data.language;
      requestedProvider = parsed.data.provider;
      customPrompt = parsed.data.prompt;

      const buffer = Buffer.from(parsed.data.audioBase64, "base64");
      audioFile = new File([buffer], parsed.data.filename || "audio.webm", {
        type: parsed.data.mimeType,
      });
    } else {
      // Raw audio binary body
      const blob = await req.blob();
      if (blob.size > 0) {
        audioFile = blob;
      }
    }

    if (!audioFile || audioFile.size === 0) {
      return NextResponse.json(
        {
          error: "No audio stream provided. Upload audio/webm, audio/ogg, or audio/wav file.",
          latency_ms: Math.round(performance.now() - start),
        },
        { status: 400 }
      );
    }

    // 25 MB limit check (Groq maximum file size)
    const MAX_BYTES = 25 * 1024 * 1024;
    if (audioFile.size > MAX_BYTES) {
      return NextResponse.json(
        {
          error: `Audio file exceeds 25 MB limit (${(audioFile.size / (1024 * 1024)).toFixed(1)} MB). Keep recordings under 30 seconds.`,
          latency_ms: Math.round(performance.now() - start),
        },
        { status: 413 }
      );
    }

    const actualType = audioFile.type || "audio/webm";
    const actualName =
      ("name" in audioFile && typeof audioFile.name === "string" && audioFile.name) ||
      (actualType.includes("wav")
        ? "audio.wav"
        : actualType.includes("ogg")
        ? "audio.ogg"
        : "audio.webm");

    const cfg = getConfig();
    const effectiveProvider: SttProvider = requestedProvider ?? cfg.stt.provider;
    const transcribeOpts = {
      language: requestedLanguage,
      provider: effectiveProvider,
      prompt: customPrompt,
      filename: actualName,
      contentType: actualType,
    };

    let result: TranscriptionResult;
    let fallbackFrom: SttProvider | undefined;

    if (effectiveProvider === "sarvam") {
      try {
        const sarvamAdapter = getSpeechAdapter("sarvam");
        result = await sarvamAdapter.transcribe(audioFile, transcribeOpts);
      } catch (sarvamErr) {
        const safeSarvamErr = sanitizeSecretError(sarvamErr, cfg.stt.sarvamApiKey);
        console.warn(
          `[voice/transcribe] Sarvam STT failed (${safeSarvamErr}); falling back to Groq Whisper.`
        );
        fallbackFrom = "sarvam";
        const groqAdapter = getSpeechAdapter("groq");
        result = await groqAdapter.transcribe(audioFile, {
          ...transcribeOpts,
          provider: "groq",
        });
      }
    } else {
      const adapter = getSpeechAdapter(effectiveProvider);
      result = await adapter.transcribe(audioFile, transcribeOpts);
    }

    const totalLatency = Math.round(performance.now() - start);

    return NextResponse.json({
      text: result.text,
      language: result.language,
      provider: result.provider,
      ...(fallbackFrom ? { fallback_from: fallbackFrom } : {}),
      latency_ms: totalLatency,
    });
  } catch (err) {
    const totalLatency = Math.round(performance.now() - start);
    const cfg = getConfig();
    const hasSarvamKey = Boolean(cfg.stt.sarvamApiKey);
    const hasGroqKey = Boolean(cfg.stt.groqApiKey);

    const rawErrorMessage =
      err instanceof Error
        ? err.message
        : "Voice transcription error occurred";
    const errorMessage = sanitizeSecretError(
      sanitizeSecretError(rawErrorMessage, cfg.stt.sarvamApiKey),
      cfg.stt.groqApiKey
    );

    const friendlyError =
      !hasSarvamKey && !hasGroqKey
        ? "SARVAM_API_KEY and GROQ_API_KEY missing from environment. Configure at least one STT key."
        : errorMessage;

    return NextResponse.json(
      {
        error: friendlyError,
        text: "",
        language: requestedLanguage,
        provider: requestedProvider ?? cfg.stt.provider ?? "sarvam",
        latency_ms: totalLatency,
      },
      { status: 500 }
    );
  }
}
