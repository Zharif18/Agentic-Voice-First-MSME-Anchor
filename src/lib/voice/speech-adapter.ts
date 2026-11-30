import { getConfig } from "@/lib/config";
import { SarvamSpeechAdapter } from "@/lib/voice/sarvam-adapter";

export type SttLanguage = "auto" | "en" | "ta";
export type SttProvider = "sarvam" | "groq" | "browser" | "gnani";

export interface TranscribeOptions {
  language?: SttLanguage;
  prompt?: string;
  provider?: SttProvider;
  filename?: string;
  contentType?: string;
}

export interface TranscriptionResult {
  text: string;
  language: string;
  provider: SttProvider;
  ms: number;
}

export const VOCABULARY_PROMPT =
  "plywood, teak, RFQ, purchase order, supplier, confirm order, stock, quotation, ஆர்டர், சப்ளையர், ப்ளைவுட், டீக், ஆமா, சரி.";

const VOCABULARY_PROMPT_EN =
  "TeakCraft modular furniture, plywood, teak, RFQ, purchase order, supplier, confirm order, stock, quotation, Shyamalan.";

const VOCABULARY_PROMPT_TA =
  "ஆர்டர், சப்ளையர், ப்ளைவுட், டீக், ஆமா, சரி, கன்ஃபர்ம், RFQ, purchase order.";

export interface SpeechAdapter {
  transcribe(
    audio: Blob | Buffer | Uint8Array | File,
    options?: TranscribeOptions
  ): Promise<TranscriptionResult>;
}

export class GroqSpeechAdapter implements SpeechAdapter {
  private apiKey: string;
  private baseUrl: string;
  private model: string;

  constructor(apiKey?: string, baseUrl?: string, model?: string) {
    const cfg = getConfig();
    this.apiKey = apiKey ?? cfg.stt.groqApiKey;
    this.baseUrl = baseUrl ?? cfg.stt.groqBaseUrl;
    this.model = model ?? cfg.stt.whisperModel ?? "whisper-large-v3";
  }

  async transcribe(
    audio: Blob | Buffer | Uint8Array | File,
    options?: TranscribeOptions
  ): Promise<TranscriptionResult> {
    if (!this.apiKey) {
      throw new Error(
        "GROQ_API_KEY is not configured. Set GROQ_API_KEY in environment variables."
      );
    }

    const start = performance.now();
    const languageSetting = options?.language ?? "auto";
    const promptText =
      options?.prompt ??
      (languageSetting === "en"
        ? VOCABULARY_PROMPT_EN
        : languageSetting === "ta"
        ? VOCABULARY_PROMPT_TA
        : VOCABULARY_PROMPT_EN);

    // Convert Buffer/Uint8Array to File/Blob for multipart/form-data
    let fileToSend: File | Blob;
    const contentType = options?.contentType || "audio/webm";
    const filename =
      options?.filename ||
      (contentType.includes("wav")
        ? "audio.wav"
        : contentType.includes("ogg")
        ? "audio.ogg"
        : "audio.webm");

    if (typeof File !== "undefined" && audio instanceof File) {
      fileToSend = audio;
    } else if (typeof Blob !== "undefined" && audio instanceof Blob) {
      fileToSend = new File([audio], filename, { type: audio.type || contentType });
    } else {
      const u8: Uint8Array =
        audio instanceof Uint8Array
          ? audio
          : Buffer.from(audio as unknown as ArrayLike<number>);
      const blob = new Blob([u8.buffer as ArrayBuffer], { type: contentType });
      fileToSend = new File([blob], filename, { type: contentType });
    }

    const formData = new FormData();
    formData.append("file", fileToSend, filename);
    formData.append("model", this.model);
    formData.append("response_format", "verbose_json");
    formData.append("temperature", "0");
    formData.append("prompt", promptText);

    // When language is auto, omit language parameter to let Whisper auto-detect
    if (languageSetting === "en" || languageSetting === "ta") {
      formData.append("language", languageSetting);
    }

    const endpoint = `${this.baseUrl.replace(/\/+$/, "")}/audio/transcriptions`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: formData,
    });

    const elapsed = Math.round(performance.now() - start);

    if (!res.ok) {
      let errBody = "";
      try {
        errBody = await res.text();
      } catch {
        // ignore
      }
      throw new Error(`Groq Whisper transcription failed (${res.status}): ${errBody || res.statusText}`);
    }

    const json = (await res.json()) as {
      text?: string;
      language?: string;
      duration?: number;
    };

    const text = (json.text ?? "").trim();
    const detectedLanguage = json.language || (languageSetting !== "auto" ? languageSetting : "unknown");

    return {
      text,
      language: detectedLanguage,
      provider: "groq",
      ms: elapsed,
    };
  }
}

export class BrowserSpeechAdapter implements SpeechAdapter {
  async transcribe(
    audio: Blob | Buffer | Uint8Array | File,
    options?: TranscribeOptions
  ): Promise<TranscriptionResult> {
    const start = performance.now();
    // Browser STT executes client-side using Web Speech API (webkitSpeechRecognition).
    // When invoked server-side as an adapter, it confirms browser speech routing.
    const languageSetting = options?.language === "ta" ? "ta-IN" : options?.language === "en" ? "en-IN" : "auto";
    const elapsed = Math.round(performance.now() - start);

    return {
      text: "[Browser Web Speech API transcription handled on client]",
      language: languageSetting,
      provider: "browser",
      ms: elapsed,
    };
  }
}

export class GnaniSpeechAdapter implements SpeechAdapter {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async transcribe(_audio: Blob | Buffer | Uint8Array | File, _options?: TranscribeOptions): Promise<TranscriptionResult> {
    throw new Error("Gnani STT provider not configured");
  }
}

export { SarvamSpeechAdapter };

export function getSpeechAdapter(requestedProvider?: SttProvider): SpeechAdapter {
  const cfg = getConfig();
  const provider = requestedProvider ?? cfg.stt.provider;

  switch (provider) {
    case "sarvam":
      return new SarvamSpeechAdapter();
    case "groq":
      return new GroqSpeechAdapter();
    case "browser":
      return new BrowserSpeechAdapter();
    case "gnani":
      return new GnaniSpeechAdapter();
    default:
      return new SarvamSpeechAdapter();
  }
}
