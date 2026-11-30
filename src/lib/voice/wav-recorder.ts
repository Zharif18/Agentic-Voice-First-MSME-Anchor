"use client";

const TARGET_SAMPLE_RATE = 16000;

function resampleTo16k(input: Float32Array, sourceRate: number): Float32Array {
  if (sourceRate === TARGET_SAMPLE_RATE) return input;
  const ratio = sourceRate / TARGET_SAMPLE_RATE;
  const outLen = Math.max(1, Math.floor(input.length / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const nextIdx = Math.min(input.length - 1, idx + 1);
    const frac = pos - idx;
    out[i] = input[idx] * (1 - frac) + input[nextIdx] * frac;
  }
  return out;
}

function encodeWavFromFloat32(samples: Float32Array, sampleRate: number): Blob {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, "data");
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: "audio/wav" });
}

export interface RecordedWavResult {
  blob: Blob;
  durationSec: number;
  rms: number;
  isSilent: boolean;
}

/**
 * Clean 16 kHz mono WAV microphone recorder with abort-safe lifecycle.
 * Prevents stuck mic streams when stopped during permission prompts or rapid clicks.
 */
export class WavMicRecorder {
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private processor: ScriptProcessorNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private chunks: Float32Array[] = [];
  private aborted = false;
  private startedAt = 0;
  private sampleRate = TARGET_SAMPLE_RATE;

  async start(): Promise<void> {
    this.aborted = false;
    this.chunks = [];

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    if (this.aborted) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error("Recording cancelled");
    }

    this.stream = stream;
    const ctx = new AudioContext({ sampleRate: TARGET_SAMPLE_RATE });
    if (ctx.state === "suspended") {
      await ctx.resume();
    }

    if (this.aborted) {
      stream.getTracks().forEach((t) => t.stop());
      ctx.close().catch(() => {});
      throw new Error("Recording cancelled");
    }

    this.audioCtx = ctx;
    this.sampleRate = ctx.sampleRate;
    this.source = ctx.createMediaStreamSource(stream);
    this.processor = ctx.createScriptProcessor(2048, 1, 1);

    this.processor.onaudioprocess = (ev) => {
      if (this.aborted) return;
      const channel = ev.inputBuffer.getChannelData(0);
      this.chunks.push(new Float32Array(channel));
    };

    const silentGain = ctx.createGain();
    silentGain.gain.value = 0;

    this.source.connect(this.processor);
    this.processor.connect(silentGain);
    silentGain.connect(ctx.destination);
    this.startedAt = performance.now();
  }

  stop(): RecordedWavResult {
    const durationSec = this.startedAt
      ? (performance.now() - this.startedAt) / 1000
      : 0;
    const captured = [...this.chunks];
    const sourceRate = this.sampleRate;
    this.cleanup();

    const totalSamples = captured.reduce((acc, c) => acc + c.length, 0);
    if (totalSamples === 0) {
      return {
        blob: new Blob([], { type: "audio/wav" }),
        durationSec,
        rms: 0,
        isSilent: true,
      };
    }

    const merged = new Float32Array(totalSamples);
    let pos = 0;
    let sumSq = 0;
    for (const chunk of captured) {
      merged.set(chunk, pos);
      pos += chunk.length;
      for (let i = 0; i < chunk.length; i++) {
        sumSq += chunk[i] * chunk[i];
      }
    }

    const rms = Math.sqrt(sumSq / totalSamples);
    const resampled = resampleTo16k(merged, sourceRate);
    const wavBlob = encodeWavFromFloat32(resampled, TARGET_SAMPLE_RATE);

    return {
      blob: wavBlob,
      durationSec,
      rms,
      isSilent: durationSec < 0.25 || rms < 0.0015,
    };
  }

  cancel(): void {
    this.aborted = true;
    this.cleanup();
  }

  private cleanup(): void {
    this.chunks = [];
    if (this.processor) {
      try {
        this.processor.disconnect();
      } catch {
        // ignore
      }
      this.processor.onaudioprocess = null;
      this.processor = null;
    }
    if (this.source) {
      try {
        this.source.disconnect();
      } catch {
        // ignore
      }
      this.source = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.audioCtx && this.audioCtx.state !== "closed") {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
  }
}
