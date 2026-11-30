import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSpeechAdapter, SttLanguage, SttProvider } from "@/lib/voice/speech-adapter";
import { getConfig } from "@/lib/config";

const QueryOrFieldSchema = z.object({
  language: z.enum(["auto", "en", "ta"]).optional().default("auto"),
  provider: z.enum(["groq", "browser", "gnani"]).optional(),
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

    const adapter = getSpeechAdapter(requestedProvider);
    const result = await adapter.transcribe(audioFile, {
      language: requestedLanguage,
      provider: requestedProvider,
      prompt: customPrompt,
      filename: actualName,
      contentType: actualType,
    });

    const totalLatency = Math.round(performance.now() - start);

    return NextResponse.json({
      text: result.text,
      language: result.language,
      provider: result.provider,
      latency_ms: totalLatency,
    });
  } catch (err) {
    const totalLatency = Math.round(performance.now() - start);
    const cfg = getConfig();
    const hasKey = Boolean(cfg.stt.groqApiKey);

    const errorMessage =
      err instanceof Error
        ? err.message
        : "Voice transcription error occurred";

    // Clean error reporting without exposing sensitive headers or crashing
    const friendlyError = !hasKey
      ? "GROQ_API_KEY missing from environment. Set GROQ_API_KEY to enable voice transcription."
      : errorMessage;

    return NextResponse.json(
      {
        error: friendlyError,
        text: "",
        language: requestedLanguage,
        provider: requestedProvider ?? cfg.stt.provider ?? "groq",
        latency_ms: totalLatency,
      },
      { status: 500 }
    );
  }
}
