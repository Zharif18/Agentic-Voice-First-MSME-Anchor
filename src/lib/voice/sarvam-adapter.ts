import { SarvamAI, SarvamAIClient } from "sarvamai";
import { getConfig } from "@/lib/config";
import type {
  SpeechAdapter,
  SttLanguage,
  TranscribeOptions,
  TranscriptionResult,
} from "@/lib/voice/speech-adapter";

export type SarvamLanguageCode = "en-IN" | "ta-IN";

export interface SarvamTranscribePayload {
  file: SarvamAI.SpeechToTextTranscriptionRequest["file"];
  model: "saaras:v4";
  mode: "transcribe";
  sample_rate: 16000;
  language_code?: SarvamLanguageCode;
}

export interface SarvamClientLike {
  speechToText: {
    transcribe: (
      request: SarvamAI.SpeechToTextTranscriptionRequest
    ) => Promise<{
      transcript: string;
      language_code?: string;
      language_probability?: number;
    }>;
  };
}

export function sanitizeSecretError(err: unknown, secretKey: string): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (!secretKey) return raw;
  return raw.split(secretKey).join("[REDACTED]");
}

export function mapAppLanguageToSarvam(
  language?: SttLanguage
): SarvamLanguageCode | undefined {
  if (language === "en") return "en-IN";
  if (language === "ta") return "ta-IN";
  return undefined;
}

export class SarvamSpeechAdapter implements SpeechAdapter {
  private apiKey: string;
  private model: string;
  private clientOverride?: SarvamClientLike;

  constructor(apiKey?: string, clientOverride?: SarvamClientLike, model?: string) {
    const cfg = getConfig();
    this.apiKey = apiKey ?? cfg.stt.sarvamApiKey;
    this.model = model ?? cfg.stt.sarvamModel ?? "saaras:v4";
    this.clientOverride = clientOverride;
  }

  async transcribe(
    audio: Blob | Buffer | Uint8Array | File,
    options?: TranscribeOptions
  ): Promise<TranscriptionResult> {
    if (!this.apiKey && !this.clientOverride) {
      throw new Error(
        "SARVAM_API_KEY is not configured. Set SARVAM_API_KEY in environment variables."
      );
    }

    const start = performance.now();
    const languageSetting = options?.language ?? "auto";
    const mappedLang = mapAppLanguageToSarvam(languageSetting);
    const contentType = options?.contentType || "audio/wav";
    const filename =
      options?.filename ||
      (contentType.includes("wav")
        ? "audio.wav"
        : contentType.includes("ogg")
        ? "audio.ogg"
        : "audio.webm");

    let fileToSend: SarvamAI.SpeechToTextTranscriptionRequest["file"];
    if (Buffer.isBuffer(audio)) {
      fileToSend = {
        data: audio,
        filename,
        contentType,
      };
    } else if (audio instanceof Uint8Array) {
      fileToSend = {
        data: Buffer.from(audio),
        filename,
        contentType,
      };
    } else if (typeof File !== "undefined" && audio instanceof File) {
      fileToSend = audio;
    } else {
      const ab = await (audio as Blob).arrayBuffer();
      fileToSend = {
        data: Buffer.from(ab),
        filename,
        contentType: (audio as Blob).type || contentType,
      };
    }

    const client: SarvamClientLike =
      this.clientOverride ??
      new SarvamAIClient({
        apiSubscriptionKey: this.apiKey,
      });

    const requestPayload: SarvamTranscribePayload = {
      file: fileToSend,
      model: (this.model as "saaras:v4") || "saaras:v4",
      mode: "transcribe",
      sample_rate: 16000,
      ...(mappedLang ? { language_code: mappedLang } : {}),
    };

    try {
      const response = await client.speechToText.transcribe(
        requestPayload as unknown as SarvamAI.SpeechToTextTranscriptionRequest
      );

      const elapsed = Math.round(performance.now() - start);
      const text = (response.transcript ?? "").trim();
      const detectedLanguage =
        response.language_code ?? mappedLang ?? (languageSetting === "auto" ? "auto" : languageSetting);

      return {
        text,
        language: detectedLanguage,
        provider: "sarvam",
        ms: elapsed,
      };
    } catch (err) {
      const safeMsg = sanitizeSecretError(err, this.apiKey);
      console.error(`[voice/sarvam-adapter] Transcription failed: ${safeMsg}`);
      throw new Error(`Sarvam AI transcription failed: ${safeMsg}`);
    }
  }
}
