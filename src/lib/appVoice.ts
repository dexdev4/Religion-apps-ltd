// The app's own voice: a small neural voice model (Kitten TTS nano, 15 MB) that runs on the phone itself, in a
// worker, and plays through Web Audio. Nothing is sent anywhere. It reads one sentence at a time, keeping
// about 20 seconds ready ahead, and says which part (verse) is playing so the screen can follow along.

import { nativeApp } from './native';
import { chunkKey, fallbackPhonemes, phonemeIds, voiceChunks, VOICE_SAMPLE_RATE } from './voiceText';
import type { VoiceReply, VoiceRequest } from './voice.worker';

export interface AppVoice {
  id: string;
  name: string;
  /** Row in the model's voice table. */
  index: number;
  /** The model's speed setting for this voice at 1×. */
  pace: number;
  kind: 'Female' | 'Male';
}

// Each voice's natural pace differs a lot (from about 120 to 200 words a minute). The paces below bring them
// all to about 165 words a minute at 1×, a steady reading pace, measured over Psalm 23, John 1:1-14 and
// Romans 8:31-39.
export const APP_VOICES: AppVoice[] = [
  { id: 'bruno', name: 'Bruno', index: 2, pace: 0.73, kind: 'Male' },
  { id: 'luna', name: 'Luna', index: 3, pace: 0.82, kind: 'Female' },
  { id: 'jasper', name: 'Jasper', index: 0, pace: 0.71, kind: 'Male' },
  { id: 'rosie', name: 'Rosie', index: 5, pace: 0.79, kind: 'Female' },
  { id: 'hugo', name: 'Hugo', index: 4, pace: 0.73, kind: 'Male' },
  { id: 'bella', name: 'Bella', index: 1, pace: 1.0, kind: 'Female' },
  { id: 'leo', name: 'Leo', index: 6, pace: 0.98, kind: 'Male' },
  { id: 'kiki', name: 'Kiki', index: 7, pace: 0.68, kind: 'Female' },
];

export function appVoiceById(id: string): AppVoice {
  return APP_VOICES.find((v) => v.id === id) ?? APP_VOICES[0];
}

/** Whether this device can run the app's voice at all. */
export function appVoiceSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof WebAssembly === 'object' &&
    typeof Worker === 'function' &&
    typeof (window.AudioContext ?? (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext) === 'function'
  );
}

// ---------- Pronunciations ----------

type Table = Record<string, string>;
let loadJson: (path: string) => Promise<Table> = async (path) => {
  const res = await fetch(new URL(path, document.baseURI).href);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
};

/** Lets tests read the pronunciation files from disk. */
export function setVoiceDataLoader(fn: (path: string) => Promise<Table>) {
  loadJson = fn;
  tables.clear();
  lexicon = null;
}

const tables = new Map<string, Promise<Table | null>>();
let lexicon: Promise<Table> | null = null;

function table(book: string): Promise<Table | null> {
  let t = tables.get(book);
  if (!t) {
    t = loadJson(`voice/ph/${book}.json`).catch(() => null);
    tables.set(book, t);
  }
  return t;
}

/** Phonemes for one chunk: worked out at build time where the build saw it, else word by word. */
export async function chunkPhonemes(chunk: string, book?: string): Promise<string> {
  const key = chunkKey(chunk);
  if (book) {
    const found = (await table(book))?.[key];
    if (found) return found;
  }
  for (const t of tables.values()) {
    const found = (await t)?.[key];
    if (found) return found;
  }
  lexicon ??= loadJson('voice/lexicon.json').catch(() => ({}));
  return fallbackPhonemes(chunk, await lexicon);
}

// ---------- The player ----------

export interface VoicePart {
  text: string;
  book?: string;
  /** Absent for a heading, which gets a longer pause after it. */
  verse?: number;
}

export interface VoiceEvents {
  /** A part has started to sound (index into the parts given to speak). */
  part(token: number, index: number): void;
  done(token: number): void;
  /** The voice could not run; the reader should fall back to the phone's voice. */
  failed(token: number, message: string): void;
}

interface Job {
  part: number;
  first: boolean;
  last: boolean;
  chunk: string;
  book?: string;
  /** Seconds of quiet after this chunk, at normal speed. */
  pause: number;
}

interface Mark {
  at: number;
  part?: number;
  end?: boolean;
}

/** Seconds of audio kept ready ahead of what is playing. */
const AHEAD = 20;
const IDLE_UNLOAD_MS = 5 * 60_000;
/** Above this share of real time (all workers together), the voice could fall behind, so it adds a worker. */
const SLOW = 0.5;

function jobsFor(parts: VoicePart[], from: number): Job[] {
  const jobs: Job[] = [];
  for (let p = from; p < parts.length; p++) {
    const chunks = voiceChunks(parts[p].text);
    chunks.forEach((chunk, i) => {
      const last = i === chunks.length - 1;
      const pause = last ? (parts[p].verse == null ? 0.65 : 0.4) : /[.!?]["']*$/.test(chunk) ? 0.28 : 0.12;
      jobs.push({ part: p, first: i === 0, last: false, chunk, book: parts[p].book, pause });
    });
  }
  if (jobs.length) jobs[jobs.length - 1].last = true;
  return jobs;
}

/** Present while the voice reads on screen. */
const READING_KEY = 'scripture-year-voice-reading';
/**
 * Whether the app last closed while the voice was reading. Android may have ended it to free memory, so this
 * time the voice keeps to one worker.
 */
const endedWhileReading = (() => {
  try {
    const was = localStorage.getItem(READING_KEY) != null;
    localStorage.removeItem(READING_KEY);
    return was;
  } catch {
    return false;
  }
})();
function markReading(on: boolean) {
  try {
    if (on) localStorage.setItem(READING_KEY, '1');
    else localStorage.removeItem(READING_KEY);
  } catch {
    // Storage may be unavailable; the mark is only a precaution.
  }
}

/**
 * How many voice workers this device may run side by side. Each reads on one processor core and takes about
 * 250 MB, so a phone with little memory keeps to one. A cross-origin isolated page needs only one, which then
 * uses several cores itself.
 */
export function maxVoiceWorkers(): number {
  if (globalThis.crossOriginIsolated || endedWhileReading) return 1;
  const cores = navigator.hardwareConcurrency || 2;
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 4;
  return Math.max(1, Math.min(3, cores - 1, memory >= 8 ? 3 : memory >= 4 ? 2 : 1));
}

/** One worker with the model loaded in it. */
interface Engine {
  worker: Worker;
  ready: boolean;
  /** Requests sent and not yet answered (the player sends one at a time). */
  busy: number;
  requests: Map<number, (reply: VoiceReply) => void>;
}

export class AppVoicePlayer {
  private engines: Engine[] = [];
  private ctx: AudioContext | null = null;
  private gen = 0;
  private token = 0;
  private jobs: Job[] = [];
  private nextJob = 0;
  /** Sentences being made, in reading order; each is played when it and those before it are ready. */
  private inFlight: { job: Job; audio: Promise<Float32Array | Error> }[] = [];
  private draining = -1;
  private nextTime = 0;
  private marks: Mark[] = [];
  private sources = new Set<AudioBufferSourceNode>();
  private ticker: ReturnType<typeof setInterval> | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private voice = APP_VOICES[0];
  private speed = 1;
  private requestId = 0;
  private failures = 0;
  private slowCount = 0;
  private paused = false;

  constructor(private events: VoiceEvents) {}

  /** Starts a worker and loads the model into it; it joins in when ready. */
  private spawn() {
    const worker = new Worker(new URL('./voice.worker.ts', import.meta.url), { type: 'module' });
    const engine: Engine = { worker, ready: false, busy: 0, requests: new Map() };
    worker.onmessage = (e: MessageEvent<VoiceReply>) => {
      const reply = e.data;
      const id = reply.type === 'audio' ? reply.id : reply.type === 'error' ? (reply.id ?? -1) : -1;
      const waiting = engine.requests.get(id);
      engine.requests.delete(id);
      waiting?.(reply);
    };
    worker.onerror = (e) => {
      for (const w of engine.requests.values()) w({ type: 'error', message: e.message || 'worker failed' });
      engine.requests.clear();
    };
    this.engines.push(engine);
    this.ask(engine, {
      type: 'init',
      modelUrl: new URL('voice/kitten-nano.onnx', document.baseURI).href,
      voicesUrl: new URL('voice/voices.bin', document.baseURI).href,
    }).then((r) => {
      if (r.type === 'error') return this.drop(engine, r.message);
      engine.ready = true;
      this.fill(this.gen);
    });
  }

  private drop(engine: Engine, message: string) {
    engine.worker.terminate();
    this.engines = this.engines.filter((e) => e !== engine);
    for (const w of engine.requests.values()) w({ type: 'error', message: 'stopped' });
    engine.requests.clear();
    if (!this.engines.length && this.ticker) this.fail(this.gen, message);
  }

  private ask(engine: Engine, req: VoiceRequest): Promise<VoiceReply> {
    // The init request is answered with id -1.
    const id = req.type === 'synth' ? req.id : -1;
    return new Promise((resolve) => {
      engine.requests.set(id, resolve);
      engine.worker.postMessage(req);
    });
  }

  private start() {
    if (!this.engines.length) this.spawn();
    if (!this.ctx) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctx({ latencyHint: 'playback' });
    }
  }

  /** Loads the model ahead of time, e.g. when a screen with a Listen button opens. */
  warmUp() {
    if (!appVoiceSupported()) return;
    try {
      this.start();
    } catch {
      // It will be tried again, and reported, when reading starts.
    }
    this.scheduleUnload();
  }

  /** Reads the parts from the given index, in the given voice, at the given speed (1 is normal). */
  speak(parts: VoicePart[], from: number, voiceId: string, speed: number, token: number) {
    this.halt();
    const gen = ++this.gen;
    this.token = token;
    this.voice = appVoiceById(voiceId);
    this.speed = speed;
    this.jobs = jobsFor(parts, from);
    this.nextJob = 0;
    this.failures = 0;
    if (this.idleTimer) clearTimeout(this.idleTimer);
    nativeApp?.keepScreenOn?.(true);
    markReading(true);
    this.ticker = setInterval(() => this.tick(), 50);
    try {
      this.start();
    } catch (err) {
      this.fail(gen, String(err));
      return;
    }
    void this.ctx!.resume().catch(() => {});
    this.nextTime = 0;
    if (!this.jobs.length) this.marks.push({ at: 0, end: true });
    this.fill(gen);
  }

  private fail(gen: number, message: string) {
    if (gen !== this.gen) return;
    const token = this.token;
    this.halt();
    this.gen++;
    this.events.failed(token, message);
  }

  /** Hands the next sentences to idle workers, while less than AHEAD seconds are ready. */
  private fill(gen: number) {
    const ctx = this.ctx;
    if (gen !== this.gen || !ctx || !this.ticker) return;
    while (this.nextJob < this.jobs.length && this.nextTime - ctx.currentTime <= AHEAD) {
      const engine = this.engines.find((e) => e.ready && !e.busy);
      if (!engine) break;
      const job = this.jobs[this.nextJob++];
      this.inFlight.push({ job, audio: this.synth(engine, job, gen) });
    }
    void this.drain(gen);
  }

  private async synth(engine: Engine, job: Job, gen: number): Promise<Float32Array | Error> {
    engine.busy++;
    try {
      const ids = phonemeIds(await chunkPhonemes(job.chunk, job.book));
      if (gen !== this.gen) return new Error('stopped');
      const started = performance.now();
      const reply = await this.ask(engine, {
        type: 'synth',
        id: ++this.requestId,
        ids: ids.length > 400 ? [...ids.slice(0, 397), ...ids.slice(-2)] : ids,
        voice: this.voice.index,
        row: Math.min(job.chunk.length, 399),
        speed: this.voice.pace * this.speed,
      });
      if (reply.type !== 'audio') return new Error(reply.type === 'error' ? reply.message : 'no audio');
      this.measure((performance.now() - started) / 1000, reply.seconds);
      return reply.samples;
    } catch (err) {
      return err instanceof Error ? err : new Error(String(err));
    } finally {
      engine.busy--;
      this.fill(this.gen);
    }
  }

  /** Adds a worker when those running can't stay well ahead of the reading. */
  private measure(took: number, seconds: number) {
    if (seconds < 1) return;
    const ready = this.engines.filter((e) => e.ready).length || 1;
    this.slowCount = took / seconds / ready > SLOW ? this.slowCount + 1 : 0;
    if (this.slowCount >= 2 && this.engines.every((e) => e.ready) && this.engines.length < maxVoiceWorkers()) {
      this.slowCount = 0;
      this.spawn();
    }
  }

  /** Plays the made sentences in order. */
  private async drain(gen: number) {
    if (this.draining === gen) return;
    this.draining = gen;
    try {
      while (gen === this.gen && this.inFlight.length) {
        const audio = await this.inFlight[0].audio;
        if (gen !== this.gen) return;
        const { job } = this.inFlight.shift()!;
        if (audio instanceof Error) {
          // One bad sentence is skipped; a voice that keeps failing gives way to the phone's.
          if (++this.failures >= 3) return this.fail(gen, audio.message);
          this.schedule(new Float32Array(0), job);
        } else {
          this.failures = 0;
          this.schedule(audio, job);
        }
        this.fill(gen);
      }
    } finally {
      if (this.draining === gen) this.draining = -1;
    }
  }

  private schedule(samples: Float32Array, job: Job) {
    const ctx = this.ctx!;
    const at = Math.max(this.nextTime, ctx.currentTime + 0.06);
    let duration = 0;
    if (samples.length) {
      const buffer = ctx.createBuffer(1, samples.length, VOICE_SAMPLE_RATE);
      buffer.getChannelData(0).set(samples);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(ctx.destination);
      src.onended = () => this.sources.delete(src);
      this.sources.add(src);
      src.start(at);
      duration = buffer.duration;
    }
    if (job.first) this.marks.push({ at, part: job.part });
    this.nextTime = at + duration + job.pause / this.speed;
    if (job.last) this.marks.push({ at: at + duration, end: true });
  }

  private tick() {
    const ctx = this.ctx;
    const gen = this.gen;
    while (this.marks.length && (!ctx || ctx.currentTime >= this.marks[0].at - 0.01)) {
      const mark = this.marks.shift()!;
      if (mark.end) {
        const token = this.token;
        this.halt();
        this.gen++;
        this.events.done(token);
        return;
      }
      this.events.part(this.token, mark.part!);
      if (gen !== this.gen) return;
    }
    if (!this.paused) this.fill(gen);
  }

  pause() {
    this.paused = true;
    void this.ctx?.suspend();
    nativeApp?.keepScreenOn?.(false);
    markReading(false);
  }

  resume() {
    this.paused = false;
    void this.ctx?.resume();
    nativeApp?.keepScreenOn?.(true);
    markReading(true);
  }

  /** Stops reading (what is ready is thrown away; the model stays loaded for a while). */
  stop() {
    this.halt();
    this.gen++;
  }

  private halt() {
    this.paused = false;
    if (this.ticker) clearInterval(this.ticker);
    this.ticker = null;
    for (const src of this.sources) {
      try {
        src.onended = null;
        src.stop();
      } catch {
        // Already stopped.
      }
    }
    this.sources.clear();
    this.marks = [];
    this.jobs = [];
    this.nextJob = 0;
    this.inFlight = [];
    this.slowCount = 0;
    if (this.ctx?.state === 'suspended') void this.ctx.resume().catch(() => {});
    nativeApp?.keepScreenOn?.(false);
    markReading(false);
    this.scheduleUnload();
  }

  private scheduleUnload() {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      if (!this.ticker) this.unload();
    }, IDLE_UNLOAD_MS);
  }

  /** Frees the model's memory; it loads again when next needed. */
  private unload() {
    for (const engine of [...this.engines]) this.drop(engine, 'unloaded');
  }
}
