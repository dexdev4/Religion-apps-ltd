// Runs the app's voice model off the main thread, so reading aloud never makes the screen stutter.
// It gets a chunk's model input and sends back the audio for it.

import * as ort from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import glueUrl from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import { VOICE_SAMPLE_RATE } from './voiceText';

export type VoiceRequest =
  | { type: 'init'; modelUrl: string; voicesUrl: string }
  | { type: 'synth'; id: number; ids: number[]; voice: number; row: number; speed: number };

export type VoiceReply =
  | { type: 'ready' }
  | { type: 'audio'; id: number; samples: Float32Array; seconds: number }
  | { type: 'error'; id?: number; message: string };

const ROWS = 400;
const DIM = 256;

let session: Promise<ort.InferenceSession> | null = null;
let voices: Promise<Uint16Array> | null = null;

/** IEEE half-precision to number (the voice tables are stored as float16 to halve their size). */
function half(h: number): number {
  const exp = (h >> 10) & 0x1f;
  const frac = h & 0x3ff;
  const sign = h & 0x8000 ? -1 : 1;
  if (exp === 0) return sign * frac * 2 ** -24;
  if (exp === 31) return frac ? NaN : sign * Infinity;
  return sign * (1 + frac / 1024) * 2 ** (exp - 15);
}

function style(table: Uint16Array, voice: number, row: number): Float32Array {
  const out = new Float32Array(DIM);
  const at = (voice * ROWS + Math.max(0, Math.min(ROWS - 1, row))) * DIM;
  for (let i = 0; i < DIM; i++) out[i] = half(table[at + i]);
  return out;
}

/**
 * Cuts the quiet ends off a chunk's audio, keeping a short natural margin, so the pauses between sentences and
 * verses can be set by the player instead.
 */
export function trimSilence(samples: Float32Array, rate = VOICE_SAMPLE_RATE): Float32Array {
  const win = Math.round(rate * 0.01);
  let peak = 0;
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
  if (!peak) return new Float32Array(0);
  const loud = (start: number) => {
    let sum = 0;
    const end = Math.min(samples.length, start + win);
    for (let i = start; i < end; i++) sum += samples[i] * samples[i];
    return Math.sqrt(sum / Math.max(1, end - start)) > peak * 0.02;
  };
  let first = 0;
  while (first < samples.length && !loud(first)) first += win;
  let last = samples.length - win;
  while (last > first && !loud(last)) last -= win;
  const from = Math.max(0, first - Math.round(rate * 0.03));
  const to = Math.min(samples.length, last + win + Math.round(rate * 0.08));
  return samples.slice(from, to);
}

async function load(modelUrl: string, voicesUrl: string) {
  ort.env.wasm.wasmPaths = { wasm: wasmUrl, mjs: glueUrl };
  // Several threads need a cross-origin isolated page; otherwise one, and the player starts more workers if one
  // can't keep up.
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, navigator.hardwareConcurrency || 1)) : 1;
  session = ort.InferenceSession.create(modelUrl, {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'all',
    // The model keeps its weights as int8: expand them once at load rather than on every sentence.
    extra: { session: { disable_quant_qdq: '1' } },
  });
  voices = fetch(voicesUrl).then(async (r) => {
    if (!r.ok) throw new Error(`voices: ${r.status}`);
    return new Uint16Array(await r.arrayBuffer());
  });
  await Promise.all([session, voices]);
}

async function synth(req: Extract<VoiceRequest, { type: 'synth' }>) {
  const [s, table] = await Promise.all([session!, voices!]);
  const result = await s.run({
    input_ids: new ort.Tensor('int64', BigInt64Array.from(req.ids, (n) => BigInt(n)), [1, req.ids.length]),
    style: new ort.Tensor('float32', style(table, req.voice, req.row), [1, DIM]),
    speed: new ort.Tensor('float32', new Float32Array([req.speed]), [1]),
  });
  const wave = result.waveform.data as Float32Array;
  // As Kitten's own code does, drop the model's last 5000 samples, which can hold a click.
  const samples = trimSilence(wave.length > 8000 ? wave.subarray(0, wave.length - 5000) : wave);
  for (const t of Object.values(result)) t.dispose?.();
  return samples;
}

// Only the worker runs this (tests import trimSilence from here without a worker).
if (typeof (globalThis as { importScripts?: unknown }).importScripts === 'function') {
  self.onmessage = async (e: MessageEvent<VoiceRequest>) => {
    const req = e.data;
    const post = (reply: VoiceReply, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(reply, transfer);
    try {
      if (req.type === 'init') {
        if (!session) await load(req.modelUrl, req.voicesUrl);
        else await Promise.all([session, voices]);
        post({ type: 'ready' });
      } else {
        const samples = await synth(req);
        post({ type: 'audio', id: req.id, samples, seconds: samples.length / VOICE_SAMPLE_RATE }, [samples.buffer]);
      }
    } catch (err) {
      post({ type: 'error', id: req.type === 'synth' ? req.id : undefined, message: String((err as Error)?.message ?? err) });
    }
  };
}
