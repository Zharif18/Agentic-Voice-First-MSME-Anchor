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
      const ab = await audio.arrayBuffer();
      fileToSend = {
        data: Buffer.from(ab),
        filename: audio.name || filename,
        contentType: audio.type || contentType,
      };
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
        timeoutInSeconds: 30,
        maxRetries: 1,
        fetch: createSarvamResilientFetch(),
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
      const rawCause =
        err instanceof Error && "cause" in err && err.cause
          ? ` (${sanitizeSecretError(err.cause, this.apiKey)})`
          : "";
      const safeMsg = sanitizeSecretError(err, this.apiKey) + rawCause;
      console.error(`[voice/sarvam-adapter] Transcription failed: ${safeMsg}`);
      throw new Error(`Sarvam AI transcription failed: ${safeMsg}`);
    }
  }
}

let sarvamKeepAliveAgent: import("node:https").Agent | null = null;

/**
 * Node `fetch` (Undici) enforces a hardcoded 10s connectTimeout and streams
 * `FormData` with `duplex: "half"` through Next.js's patched `fetch`, which
 * throws opaque `TypeError: fetch failed` errors on cold TLS handshakes or
 * closed keep-alive sockets. Pre-serializing the multipart payload to a Buffer
 * and sending it over `node:https` with a 25s timeout + one fresh-socket retry
 * eliminates the failure while delegating to `globalThis.fetch` under Vitest.
 */
function createSarvamResilientFetch(): typeof fetch {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const isMockedFetch =
      typeof globalThis.fetch === "function" &&
      ("mock" in globalThis.fetch || Boolean(process.env.VITEST));

    if (isMockedFetch) {
      return globalThis.fetch(input, init);
    }

    const urlStr =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;

    const method = (init?.method || (input instanceof Request ? input.method : "GET")).toUpperCase();
    const headerMap: Record<string, string> = {};

    const incomingHeaders = new Headers(
      init?.headers ?? (input instanceof Request ? input.headers : undefined)
    );
    incomingHeaders.forEach((value, key) => {
      if (key.toLowerCase() !== "content-length" && key.toLowerCase() !== "host") {
        headerMap[key] = value;
      }
    });

    let bodyBuffer: Buffer | undefined;
    if (init?.body != null) {
      const serializerInit: RequestInit & { duplex?: "half" } = {
        method,
        body: init.body,
        duplex: "half",
      };
      const serialized = new Request(urlStr, serializerInit);
      const serializedContentType = serialized.headers.get("content-type");
      if (serializedContentType && !incomingHeaders.has("content-type")) {
        headerMap["content-type"] = serializedContentType;
      }
      bodyBuffer = Buffer.from(await serialized.arrayBuffer());
      headerMap["content-length"] = String(bodyBuffer.length);
    }

    const https = await import("node:https");
    if (!sarvamKeepAliveAgent) {
      sarvamKeepAliveAgent = new https.Agent({
        keepAlive: true,
        maxSockets: 8,
      });
    }

    const sendOnce = (useFreshSocket: boolean): Promise<Response> =>
      new Promise((resolve, reject) => {
        const req = https.request(
          urlStr,
          {
            method,
            headers: headerMap,
            family: 4,
            timeout: 25_000,
            agent: useFreshSocket ? false : sarvamKeepAliveAgent!,
          },
          (res) => {
            const chunks: Buffer[] = [];
            res.on("data", (chunk: Buffer) => chunks.push(chunk));
            res.on("end", () => {
              const resHeaders = new Headers();
              for (const [k, v] of Object.entries(res.headers)) {
                if (Array.isArray(v)) {
                  for (const item of v) resHeaders.append(k, item);
                } else if (v !== undefined) {
                  resHeaders.set(k, v);
                }
              }
              const payload = Buffer.concat(chunks);
              resolve(
                new Response(payload, {
                  status: res.statusCode ?? 500,
                  statusText: res.statusMessage ?? "",
                  headers: resHeaders,
                })
              );
            });
          }
        );

        const onAbort = () => {
          req.destroy(new DOMException("The operation was aborted.", "AbortError"));
        };
        if (init?.signal) {
          if (init.signal.aborted) {
            onAbort();
            return;
          }
          init.signal.addEventListener("abort", onAbort, { once: true });
        }

        req.on("timeout", () => {
          req.destroy(new Error("Sarvam HTTPS request timed out after 25000ms"));
        });
        req.on("error", (err) => {
          if (init?.signal) init.signal.removeEventListener("abort", onAbort);
          reject(err);
        });
        req.on("close", () => {
          if (init?.signal) init.signal.removeEventListener("abort", onAbort);
        });

        if (bodyBuffer) {
          req.end(bodyBuffer);
        } else {
          req.end();
        }
      });

    try {
      return await sendOnce(false);
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        throw err;
      }
      // Retry once on a fresh non-pooled socket if keep-alive socket reset or timed out.
      return await sendOnce(true);
    }
  };
}
