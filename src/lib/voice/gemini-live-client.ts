"use client";

import {
  GEMINI_LIVE_SYSTEM_INSTRUCTION,
  GEMINI_LIVE_TOOL_DECLARATIONS,
  LiveUiEvent,
} from "@/lib/voice/live-schema";

export type LiveVoiceState =
  | "idle"
  | "connecting"
  | "listening"
  | "thinking"
  | "speaking";

export type LiveConnectionStatus =
  | "disconnected"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "fallback";

export interface CaptionUpdate {
  role: "user" | "agent";
  text: string;
  isFinal: boolean;
}

export interface GeminiLiveCallbacks {
  onStateChange: (state: LiveVoiceState) => void;
  onConnectionStatus: (status: LiveConnectionStatus, message?: string) => void;
  onCaption: (caption: CaptionUpdate) => void;
  onUiEvent: (event: LiveUiEvent) => void;
  onFallback: (reason: string) => void;
  onError?: (message: string) => void;
}

const TARGET_INPUT_SAMPLE_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;
const MAX_RECONNECT_ATTEMPTS = 3;

const WORKLET_PROCESSOR_CODE = `
class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Float32Array(2048);
    this.offset = 0;
  }
  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;
    const channel = input[0];
    for (let i = 0; i < channel.length; i++) {
      this.buffer[this.offset++] = channel[i];
      if (this.offset >= this.buffer.length) {
        this.port.postMessage(this.buffer.slice(0));
        this.offset = 0;
      }
    }
    return true;
  }
}
registerProcessor("pcm-capture-processor", PcmCaptureProcessor);
`;

function resampleFloat32To16k(input: Float32Array, sourceRate: number): Int16Array {
  if (sourceRate === TARGET_INPUT_SAMPLE_RATE) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const clamped = Math.max(-1, Math.min(1, input[i]));
      out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    }
    return out;
  }

  const ratio = sourceRate / TARGET_INPUT_SAMPLE_RATE;
  const targetLen = Math.max(1, Math.floor(input.length / ratio));
  const out = new Int16Array(targetLen);
  for (let i = 0; i < targetLen; i++) {
    const srcIdx = i * ratio;
    const i0 = Math.floor(srcIdx);
    const i1 = Math.min(input.length - 1, i0 + 1);
    const frac = srcIdx - i0;
    const sample = input[i0] * (1 - frac) + input[i1] * frac;
    const clamped = Math.max(-1, Math.min(1, sample));
    out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  return out;
}

function int16ToBase64(int16: Int16Array): string {
  const bytes = new Uint8Array(int16.buffer, int16.byteOffset, int16.byteLength);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 32768;
  }
  return float32;
}

export class GeminiLiveSessionClient {
  private callbacks: GeminiLiveCallbacks;
  private ws: WebSocket | null = null;
  private micStream: MediaStream | null = null;
  private captureCtx: AudioContext | null = null;
  private playbackCtx: AudioContext | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private scriptProcessor: ScriptProcessorNode | null = null;
  private workletBlobUrl: string | null = null;

  private activeSources = new Set<AudioBufferSourceNode>();
  private nextPlaybackTime = 0;

  private isSessionDesired = false;
  private setupComplete = false;
  private isMuted = false;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private resumptionHandle: string | null = null;

  private cancelledToolIds = new Set<string>();
  private lastUserTranscript = "";
  private currentAgentTurnText = "";
  private currentState: LiveVoiceState = "idle";

  constructor(callbacks: GeminiLiveCallbacks) {
    this.callbacks = callbacks;
  }

  private setState(next: LiveVoiceState) {
    if (this.currentState !== next) {
      this.currentState = next;
      this.callbacks.onStateChange(next);
    }
  }

  async start(): Promise<void> {
    if (this.isSessionDesired) return;
    this.isSessionDesired = true;
    this.reconnectAttempts = 0;
    this.setupComplete = false;

    try {
      // Pre-warm playback context synchronously inside user tap gesture
      if (!this.playbackCtx || this.playbackCtx.state === "closed") {
        this.playbackCtx = new AudioContext({ sampleRate: OUTPUT_SAMPLE_RATE });
      }
      if (this.playbackCtx.state === "suspended") {
        await this.playbackCtx.resume();
      }
      if (!this.isSessionDesired) {
        this.stopInternal();
        return;
      }

      // Connect Live WebSocket & verify ephemeral token before capturing microphone
      await this.connectWebSocket(false);
      if (!this.isSessionDesired) {
        this.stopInternal();
        return;
      }

      await this.ensureAudioPipeline();
      if (!this.isSessionDesired) {
        this.stopInternal();
        return;
      }
    } catch (err) {
      if (!this.isSessionDesired) {
        this.stopInternal();
        return;
      }
      const msg = err instanceof Error ? err.message : "Failed to start Gemini Live";
      this.isSessionDesired = false;
      this.stopInternal();
      this.callbacks.onConnectionStatus("fallback", msg);
      this.callbacks.onFallback(msg);
    }
  }

  stop(): void {
    this.isSessionDesired = false;
    this.stopInternal();
    this.callbacks.onConnectionStatus("disconnected", "Voice session ended");
    this.setState("idle");
  }

  setMuted(muted: boolean): void {
    this.isMuted = muted;
    if (muted && this.ws && this.ws.readyState === WebSocket.OPEN && this.setupComplete) {
      this.ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
    }
  }

  sendTextMessage(text: string): void {
    const trimmed = text.trim();
    if (!trimmed) return;
    this.lastUserTranscript = trimmed;
    this.callbacks.onCaption({ role: "user", text: trimmed, isFinal: true });
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.setupComplete) {
      this.setState("thinking");
      this.ws.send(JSON.stringify({ realtimeInput: { text: trimmed } }));
    }
  }

  private async ensureAudioPipeline(): Promise<void> {
    if (!this.micStream) {
      this.micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    }

    if (!this.playbackCtx || this.playbackCtx.state === "closed") {
      this.playbackCtx = new AudioContext({ sampleRate: OUTPUT_SAMPLE_RATE });
    }
    if (this.playbackCtx.state === "suspended") {
      await this.playbackCtx.resume();
    }

    if (!this.captureCtx || this.captureCtx.state === "closed") {
      this.captureCtx = new AudioContext({ sampleRate: TARGET_INPUT_SAMPLE_RATE });
    }
    if (this.captureCtx.state === "suspended") {
      await this.captureCtx.resume();
    }

    if (!this.workletNode && !this.scriptProcessor) {
      const source = this.captureCtx.createMediaStreamSource(this.micStream);
      const sourceRate = this.captureCtx.sampleRate;

      const handlePcmChunk = (float32: Float32Array) => {
        if (
          !this.isSessionDesired ||
          this.isMuted ||
          !this.setupComplete ||
          !this.ws ||
          this.ws.readyState !== WebSocket.OPEN
        ) {
          return;
        }
        const int16 = resampleFloat32To16k(float32, sourceRate);
        const b64 = int16ToBase64(int16);
        this.ws.send(
          JSON.stringify({
            realtimeInput: {
              audio: {
                mimeType: "audio/pcm;rate=16000",
                data: b64,
              },
            },
          })
        );
      };

      if (this.captureCtx.audioWorklet) {
        try {
          const blob = new Blob([WORKLET_PROCESSOR_CODE], {
            type: "application/javascript",
          });
          this.workletBlobUrl = URL.createObjectURL(blob);
          await this.captureCtx.audioWorklet.addModule(this.workletBlobUrl);
          this.workletNode = new AudioWorkletNode(this.captureCtx, "pcm-capture-processor");
          this.workletNode.port.onmessage = (e) => {
            if (e.data instanceof Float32Array) {
              handlePcmChunk(e.data);
            }
          };
          source.connect(this.workletNode);
          // Connect to a silent gain node so some browsers keep audio graph alive without feedback
          const silentGain = this.captureCtx.createGain();
          silentGain.gain.value = 0;
          this.workletNode.connect(silentGain);
          silentGain.connect(this.captureCtx.destination);
          return;
        } catch {
          // Fall back to ScriptProcessorNode below
        }
      }

      this.scriptProcessor = this.captureCtx.createScriptProcessor(2048, 1, 1);
      this.scriptProcessor.onaudioprocess = (e) => {
        const inputData = e.inputBuffer.getChannelData(0);
        handlePcmChunk(new Float32Array(inputData));
      };
      const silentGain = this.captureCtx.createGain();
      silentGain.gain.value = 0;
      source.connect(this.scriptProcessor);
      this.scriptProcessor.connect(silentGain);
      silentGain.connect(this.captureCtx.destination);
    }
  }

  private async connectWebSocket(isReconnect: boolean): Promise<void> {
    if (!this.isSessionDesired) return;

    this.setState("connecting");
    this.callbacks.onConnectionStatus(
      isReconnect ? "reconnecting" : "connecting",
      isReconnect
        ? `Reconnecting (${this.reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS})...`
        : "Minting secure Live session token..."
    );

    const tokenRes = await fetch("/api/voice/live-token", { method: "POST" });
    const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
      ok?: boolean;
      token?: string;
      model?: string;
      wsUrl?: string;
      error?: string;
      fallbackEngine?: string;
    };

    if (!tokenRes.ok || !tokenJson.token || !tokenJson.wsUrl) {
      throw new Error(tokenJson.error || `Live token request failed (${tokenRes.status})`);
    }

    const wsEndpoint = `${tokenJson.wsUrl}?access_token=${encodeURIComponent(tokenJson.token)}`;
    const modelName = tokenJson.model || "gemini-3.8-live";

    await new Promise<void>((resolve, reject) => {
      let opened = false;
      let settled = false;
      const ws = new WebSocket(wsEndpoint);
      this.ws = ws;

      const handshakeTimeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          try {
            ws.close();
          } catch {
            // ignore
          }
          reject(new Error("Gemini Live connection timed out"));
        }
      }, 12000);

      ws.onopen = () => {
        opened = true;
        const setupPayload: Record<string, unknown> = {
          setup: {
            model: modelName.startsWith("models/") ? modelName : `models/${modelName}`,
            generationConfig: {
              responseModalities: ["AUDIO"],
            },
            systemInstruction: {
              parts: [{ text: GEMINI_LIVE_SYSTEM_INSTRUCTION }],
            },
            tools: [
              {
                functionDeclarations: GEMINI_LIVE_TOOL_DECLARATIONS,
              },
            ],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            sessionResumption: this.resumptionHandle
              ? { handle: this.resumptionHandle }
              : {},
          },
        };
        ws.send(JSON.stringify(setupPayload));
      };

      ws.onmessage = async (event) => {
        try {
          const text =
            typeof event.data === "string"
              ? event.data
              : event.data instanceof Blob
              ? await event.data.text()
              : "";
          if (!text) return;

          const msg = JSON.parse(text) as Record<string, unknown>;

          if (msg.setupComplete !== undefined) {
            this.setupComplete = true;
            this.reconnectAttempts = 0;
            this.callbacks.onConnectionStatus("connected", "Gemini Live active");
            this.setState("listening");
            if (!settled) {
              settled = true;
              clearTimeout(handshakeTimeout);
              resolve();
            }
            return;
          }

          await this.handleServerMessage(msg);
        } catch (err) {
          console.warn("[GeminiLiveClient] Failed to process message:", err);
        }
      };

      ws.onerror = () => {
        if (!settled && !opened) {
          settled = true;
          clearTimeout(handshakeTimeout);
          reject(new Error("WebSocket handshake error"));
        }
      };

      ws.onclose = (ev) => {
        clearTimeout(handshakeTimeout);
        this.setupComplete = false;

        if (!this.isSessionDesired) return;

        if (!settled) {
          settled = true;
          reject(
            new Error(
              ev.reason || `Live socket closed before setup (code ${ev.code})`
            )
          );
          return;
        }

        // Handle unexpected disconnect after setup with automatic reconnect
        this.scheduleReconnect(ev.reason || `Connection lost (${ev.code})`);
      };
    });
  }

  private scheduleReconnect(reason: string): void {
    if (!this.isSessionDesired) return;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);

    if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      this.isSessionDesired = false;
      this.stopInternal();
      const msg = `Live connection failed after ${MAX_RECONNECT_ATTEMPTS} retries (${reason})`;
      this.callbacks.onConnectionStatus("fallback", msg);
      this.callbacks.onFallback(msg);
      return;
    }

    this.reconnectAttempts += 1;
    const delayMs = 800 * Math.pow(2, this.reconnectAttempts - 1);
    this.callbacks.onConnectionStatus(
      "reconnecting",
      `Disconnected (${reason}). Reconnecting in ${Math.round(delayMs / 1000)}s...`
    );
    this.setState("connecting");

    this.reconnectTimer = setTimeout(() => {
      this.connectWebSocket(true).catch((err) => {
        const msg = err instanceof Error ? err.message : "Reconnect failed";
        this.scheduleReconnect(msg);
      });
    }, delayMs);
  }

  private async handleServerMessage(msg: Record<string, unknown>): Promise<void> {
    // 1. Session resumption handle updates
    const resumption = msg.sessionResumptionUpdate as
      | { resumable?: boolean; newHandle?: string }
      | undefined;
    if (resumption?.newHandle) {
      this.resumptionHandle = resumption.newHandle;
    }

    // 2. GoAway notice before server closes socket (~10 min boundary)
    if (msg.goAway) {
      this.callbacks.onConnectionStatus(
        "reconnecting",
        "Refreshing Live session window..."
      );
      if (this.ws) {
        try {
          this.ws.close(1000, "GoAway refresh");
        } catch {
          // ignore
        }
      }
      return;
    }

    // 3. Tool call cancellation (barge-in during tool dispatch)
    const cancellation = msg.toolCallCancellation as { ids?: string[] } | undefined;
    if (cancellation?.ids) {
      for (const id of cancellation.ids) {
        this.cancelledToolIds.add(id);
      }
    }

    // 4. Server content (audio, transcriptions, interruption, turnComplete)
    const serverContent = msg.serverContent as
      | {
          interrupted?: boolean;
          turnComplete?: boolean;
          generationComplete?: boolean;
          inputTranscription?: { text?: string };
          interimInputTranscription?: { text?: string };
          outputTranscription?: { text?: string };
          modelTurn?: {
            parts?: Array<{
              text?: string;
              inlineData?: { mimeType?: string; data?: string };
            }>;
          };
        }
      | undefined;

    if (serverContent) {
      // Interruption (barge-in): immediately stop playback and clear audio queue
      if (serverContent.interrupted) {
        this.stopAllPlayback();
        this.currentAgentTurnText = "";
        this.setState("listening");
      }

      // User speech transcriptions
      if (serverContent.interimInputTranscription?.text) {
        const txt = serverContent.interimInputTranscription.text;
        this.lastUserTranscript = txt;
        this.callbacks.onCaption({ role: "user", text: txt, isFinal: false });
      }
      if (serverContent.inputTranscription?.text) {
        const txt = serverContent.inputTranscription.text;
        this.lastUserTranscript = txt;
        this.currentAgentTurnText = "";
        this.callbacks.onCaption({ role: "user", text: txt, isFinal: true });
      }

      // Agent speech transcription
      if (serverContent.outputTranscription?.text) {
        const chunk = serverContent.outputTranscription.text;
        this.currentAgentTurnText = this.currentAgentTurnText
          ? `${this.currentAgentTurnText}${chunk}`
          : chunk;
        this.callbacks.onCaption({
          role: "agent",
          text: this.currentAgentTurnText.trim(),
          isFinal: Boolean(serverContent.turnComplete || serverContent.generationComplete),
        });
      }

      // Audio playback parts — process ALL parts in each event
      if (serverContent.modelTurn?.parts) {
        for (const part of serverContent.modelTurn.parts) {
          if (part.inlineData?.data) {
            this.enqueuePcmAudio(part.inlineData.data);
          }
        }
      }

      if (serverContent.turnComplete) {
        if (this.currentAgentTurnText.trim()) {
          this.callbacks.onCaption({
            role: "agent",
            text: this.currentAgentTurnText.trim(),
            isFinal: true,
          });
        }
        this.currentAgentTurnText = "";
        if (this.activeSources.size === 0) {
          this.setState("listening");
        }
      }
    }

    // 5. Function Calls (execute server-side via /api/voice/tool)
    const toolCall = msg.toolCall as
      | {
          functionCalls?: Array<{
            id: string;
            name: string;
            args?: Record<string, unknown>;
          }>;
        }
      | undefined;

    if (toolCall?.functionCalls && toolCall.functionCalls.length > 0) {
      this.setState("thinking");
      const functionResponses: Array<{
        id: string;
        name: string;
        response: Record<string, unknown>;
      }> = [];

      for (const call of toolCall.functionCalls) {
        if (this.cancelledToolIds.has(call.id)) {
          this.cancelledToolIds.delete(call.id);
          continue;
        }

        const args = { ...(call.args ?? {}) };
        if (call.name === "confirm" && !args.user_confirmation && this.lastUserTranscript) {
          args.user_confirmation = this.lastUserTranscript;
        }

        try {
          const res = await fetch("/api/voice/tool", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: call.name,
              args,
            }),
          });
          const data = (await res.json()) as {
            ok?: boolean;
            result?: Record<string, unknown>;
            uiEvent?: LiveUiEvent;
            error?: string;
          };

          if (data.uiEvent) {
            this.callbacks.onUiEvent(data.uiEvent);
          }

          functionResponses.push({
            id: call.id,
            name: call.name,
            response: data.result ?? { ok: res.ok, error: data.error },
          });
        } catch (err) {
          functionResponses.push({
            id: call.id,
            name: call.name,
            response: {
              ok: false,
              error: err instanceof Error ? err.message : "Tool call failed",
            },
          });
        }
      }

      if (
        functionResponses.length > 0 &&
        this.ws &&
        this.ws.readyState === WebSocket.OPEN
      ) {
        this.ws.send(
          JSON.stringify({
            toolResponse: {
              functionResponses,
            },
          })
        );
      }
    }
  }

  private enqueuePcmAudio(base64Data: string): void {
    if (!this.playbackCtx || this.playbackCtx.state === "closed") return;
    if (this.playbackCtx.state === "suspended") {
      this.playbackCtx.resume().catch(() => {});
    }

    const float32 = base64ToFloat32(base64Data);
    if (float32.length === 0) return;

    const buffer = this.playbackCtx.createBuffer(1, float32.length, OUTPUT_SAMPLE_RATE);
    buffer.copyToChannel(float32 as unknown as Float32Array<ArrayBuffer>, 0);

    const source = this.playbackCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.playbackCtx.destination);

    const now = this.playbackCtx.currentTime;
    const startAt = Math.max(now + 0.015, this.nextPlaybackTime);
    this.nextPlaybackTime = startAt + buffer.duration;

    this.activeSources.add(source);
    this.setState("speaking");

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0 && this.isSessionDesired && this.currentState === "speaking") {
        this.setState("listening");
      }
    };

    source.start(startAt);
  }

  private stopAllPlayback(): void {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // already stopped
      }
    }
    this.activeSources.clear();
    this.nextPlaybackTime = 0;
  }

  private stopInternal(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    this.stopAllPlayback();
    this.setupComplete = false;

    if (this.ws) {
      try {
        this.ws.close(1000, "Client stopped session");
      } catch {
        // ignore
      }
      this.ws = null;
    }

    if (this.workletNode) {
      try {
        this.workletNode.disconnect();
      } catch {
        // ignore
      }
      this.workletNode = null;
    }

    if (this.scriptProcessor) {
      try {
        this.scriptProcessor.disconnect();
      } catch {
        // ignore
      }
      this.scriptProcessor = null;
    }

    if (this.workletBlobUrl) {
      URL.revokeObjectURL(this.workletBlobUrl);
      this.workletBlobUrl = null;
    }

    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }

    if (this.captureCtx && this.captureCtx.state !== "closed") {
      this.captureCtx.close().catch(() => {});
      this.captureCtx = null;
    }

    if (this.playbackCtx && this.playbackCtx.state !== "closed") {
      this.playbackCtx.close().catch(() => {});
      this.playbackCtx = null;
    }
  }
}
