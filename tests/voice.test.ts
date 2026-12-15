import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  chunkKey,
  fallbackPhonemes,
  MAX_CHUNK,
  numberWords,
  phonemeIds,
  voiceChunks,
  voiceText,
  VOICE_SAMPLE_RATE,
} from '../src/lib/voiceText';
import type { VoiceRequest } from '../src/lib/voice.worker';

// ---------- Stand-ins for the browser: a voice worker the test answers by hand, and an audio clock it sets ----------

class FakeWorker {
  static all: FakeWorker[] = [];
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: { message: string }) => void) | null = null;
  pending: Extract<VoiceRequest, { type: 'synth' }>[] = [];
  terminated = false;
  constructor(public url: URL) {
    FakeWorker.all.push(this);
  }
  postMessage(req: VoiceRequest) {
    if (req.type === 'init') setTimeout(() => this.onmessage?.({ data: { type: 'ready' } }), 0);
    else this.pending.push(req);
  }
  /** Answers the oldest request with this many seconds of sound. */
  answer(seconds = 2) {
    const req = this.pending.shift()!;
    const samples = new Float32Array(Math.round(seconds * VOICE_SAMPLE_RATE)).fill(0.1);
    this.onmessage?.({ data: { type: 'audio', id: req.id, samples, seconds } });
  }
  answerError() {
    const req = this.pending.shift()!;
    this.onmessage?.({ data: { type: 'error', id: req.id, message: 'out of memory' } });
  }
  terminate() {
    this.terminated = true;
  }
}

class FakeAudioContext {
  static last: FakeAudioContext;
  currentTime = 0;
  state = 'running';
  destination = {};
  started: { at: number; duration: number }[] = [];
  constructor() {
    FakeAudioContext.last = this;
  }
  resume() {
    this.state = 'running';
    return Promise.resolve();
  }
  suspend() {
    this.state = 'suspended';
    return Promise.resolve();
  }
  createBuffer(_channels: number, length: number, rate: number) {
    const data = new Float32Array(length);
    return { duration: length / rate, getChannelData: () => data };
  }
  createBufferSource() {
    const ctx = this;
    return {
      buffer: null as { duration: number } | null,
      onended: null,
      connect() {},
      start(at: number) {
        ctx.started.push({ at, duration: this.buffer!.duration });
      },
      stop() {},
    };
  }
}

vi.stubGlobal('window', { AudioContext: FakeAudioContext, addEventListener: () => {} });
vi.stubGlobal('document', { baseURI: 'https://app.test/', addEventListener: () => {} });
vi.stubGlobal('Worker', FakeWorker);
vi.stubGlobal('navigator', { hardwareConcurrency: 8, deviceMemory: 8 });

type AppVoice = typeof import('../src/lib/appVoice');
let av: AppVoice;
let ra: typeof import('../src/lib/readAloud');
const fromDisk = async (p: string) => JSON.parse(fs.readFileSync(path.join(__dirname, '../public', p), 'utf8'));

beforeAll(async () => {
  const bible = await import('../src/lib/bible');
  bible.setBookLoader(async (id) => fromDisk(`bible/${id}.json`));
  av = await import('../src/lib/appVoice');
  av.setVoiceDataLoader(fromDisk);
  ra = await import('../src/lib/readAloud');
});

// ---------- Text ----------

describe('text for the voice', () => {
  it('reads small capitals, quotes, dashes, brackets and ranges as words and pauses', () => {
    expect(voiceText('The LORD is my shepherd; I shall not want.')).toBe('the lord is my shepherd; i shall not want.');
    expect(voiceText('“Hear, O Israel”—the ‘Shema’ (Deut 6:4–9) & more…')).toBe(
      `"hear, o israel" — the 'shema', deut 6:4 to 9, and more,`,
    );
    expect(voiceText('  ,; a   b ,  c ')).toBe('a b, c');
  });

  it('splits into sentences, keeps closing quotes and numbers whole, and ends every piece with punctuation', () => {
    expect(voiceChunks('He said, “Go.” Then he went! Was it 3.5 cubits? Yes')).toEqual([
      'he said, "go."',
      'then he went!',
      'was it 3.5 cubits?',
      'yes,',
    ]);
  });

  it('splits long sentences at their pauses, then between words', () => {
    const long = Array.from({ length: 12 }, (_, i) => `and the ${numberWords(i + 1)} gate was made of gold`).join(', ') + '.';
    const chunks = voiceChunks(long);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) {
      expect(c.length).toBeLessThanOrEqual(MAX_CHUNK + 1);
      expect(c).toMatch(/[.!?,;:]["']*$/);
    }
    expect(chunks.join(' ').replace(/,/g, '')).toBe(voiceText(long).replace(/,/g, ''));
    const words = voiceChunks(`${'word '.repeat(80)}end.`);
    expect(words.every((c) => c.length <= MAX_CHUNK + 1)).toBe(true);
  });

  it('numbers its symbols as the model expects, with start and end marks', () => {
    expect(phonemeIds('')).toEqual([0, 10, 0]);
    const ids = phonemeIds('ðə lˈɔːɹd.');
    expect(ids[0]).toBe(0);
    expect(ids.slice(-2)).toEqual([10, 0]);
    expect(ids).toHaveLength(2 + 10 + 1);
    expect(phonemeIds('"')[1]).toBe(15);
    expect(phonemeIds("'")[1]).toBe(176);
    expect(phonemeIds('a\u0000☃b')).toEqual(phonemeIds('ab'));
  });

  it('says numbers in words', () => {
    expect(numberWords(0)).toBe('zero');
    expect(numberWords(21)).toBe('twenty one');
    expect(numberWords(153)).toBe('one hundred fifty three');
    expect(numberWords(144000)).toBe('one hundred forty four thousand');
  });

  it('keys chunks by their exact text', () => {
    expect(chunkKey('in the beginning')).toBe(chunkKey('in the beginning'));
    expect(chunkKey('in the beginning')).not.toBe(chunkKey('in the beginning,'));
  });

  it('reads text the build never saw word by word, keeping its pauses', () => {
    const lexicon = { grace: 'ɡɹˈeɪs', peace: 'pˈiːs', to: 'tə', you: 'juː', three: 'θɹˈiː' };
    expect(fallbackPhonemes('grace to you, peace. 3', lexicon)).toBe('ɡɹˈeɪs tə juː , pˈiːs . θɹˈiː');
    expect(fallbackPhonemes('zzzq grace', lexicon)).toBe('ɡɹˈeɪs');
  });
});

describe('pronunciations built with the app', () => {
  it('has every chunk of every chapter the app can read, as the app builds them', async () => {
    const books = fs.readdirSync(path.join(__dirname, '../public/bible')).filter((f) => f.endsWith('.json'));
    expect(books.length).toBeGreaterThanOrEqual(73);
    let checked = 0;
    const missing: string[] = [];
    for (const file of books) {
      const id = file.slice(0, -5);
      const table: Record<string, string> = await fromDisk(`voice/ph/${id}.json`);
      const { chapters } = await fromDisk(`bible/${id}.json`);
      const parts = await ra.chapterParts(id, chapters.map((_: unknown, i: number) => i + 1));
      for (const part of parts) {
        for (const chunk of voiceChunks(part.text)) {
          checked++;
          if (!table[chunkKey(chunk)] && missing.length < 5) missing.push(`${id}: ${chunk}`);
        }
      }
    }
    // When this fails, the Bible text or the chunking changed: run npm run voice:build.
    expect(missing).toEqual([]);
    expect(checked).toBeGreaterThan(50000);
  }, 60000);

  it('looks up a verse in its book, and falls back word by word for anything else', async () => {
    const [verse] = voiceChunks('In the beginning God created the heaven and the earth.');
    const known = await av.chunkPhonemes(verse, 'GEN');
    expect(known).toMatch(/bɪɡˈɪnɪŋ/);
    const unseen = await av.chunkPhonemes('grace and peace to the beginning of everything,');
    expect(unseen).toMatch(/ɡɹˈeɪs/);
    expect(unseen).toMatch(/,$/);
  });
});

describe('quiet ends', () => {
  it('trims silence to a short margin and returns nothing for silence', async () => {
    const { trimSilence } = await import('../src/lib/voice.worker');
    const rate = VOICE_SAMPLE_RATE;
    const wave = new Float32Array(rate * 2);
    for (let i = rate / 2; i < rate; i++) wave[i] = Math.sin(i / 5) * 0.5;
    const out = trimSilence(wave);
    expect(out.length).toBeGreaterThan(rate * 0.5);
    expect(out.length).toBeLessThan(rate * 0.5 + rate * 0.14);
    expect(trimSilence(new Float32Array(1000))).toHaveLength(0);
  });
});

// ---------- The player ----------

describe('the app voice player', () => {
  const events = { part: vi.fn(), done: vi.fn(), failed: vi.fn() };
  let player: InstanceType<AppVoice['AppVoicePlayer']>;
  const parts = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ text: `Grace and peace to you, verse ${i + 1}.`, verse: i + 1 }));
  const workers = () => FakeWorker.all.filter((w) => !w.terminated);
  const waitFor = (fn: () => unknown) => vi.waitFor(fn, { timeout: 2000, interval: 5 });

  beforeEach(() => {
    FakeWorker.all = [];
    for (const f of Object.values(events)) f.mockReset();
    player = new av.AppVoicePlayer(events);
  });
  afterEach(() => {
    player.stop();
    vi.restoreAllMocks();
  });

  it('reads the parts in order and says when each starts and when it is done', async () => {
    player.speak([{ text: 'Genesis, chapter 1.', book: 'GEN' }, ...parts(2)], 0, 'bruno', 1, 7);
    const [w] = FakeWorker.all;
    for (let i = 0; i < 3; i++) {
      await waitFor(() => expect(w.pending).toHaveLength(1));
      const req = w.pending[0];
      expect(req.voice).toBe(2);
      expect(req.speed).toBeCloseTo(0.73);
      expect(req.ids[0]).toBe(0);
      w.answer(1 + i);
    }
    const ctx = FakeAudioContext.last;
    await waitFor(() => expect(ctx.started).toHaveLength(3));
    expect(ctx.started.map((s) => s.duration)).toEqual([1, 2, 3]);
    // Each starts after the one before has ended, with a pause (longer after the heading).
    expect(ctx.started[1].at - (ctx.started[0].at + 1)).toBeCloseTo(0.65);
    expect(ctx.started[2].at - (ctx.started[1].at + 2)).toBeCloseTo(0.4);
    ctx.currentTime = ctx.started[1].at + 0.1;
    await waitFor(() => expect(events.part.mock.calls).toEqual([[7, 0], [7, 1]]));
    expect(events.done).not.toHaveBeenCalled();
    ctx.currentTime = 100;
    await waitFor(() => expect(events.done).toHaveBeenCalledWith(7));
    expect(events.part).toHaveBeenLastCalledWith(7, 2);
  });

  it('adds workers when one is too slow, and still plays in reading order', async () => {
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (now += 1500));
    player.speak(parts(12), 0, 'luna', 1, 1);
    const first = FakeWorker.all[0];
    for (let i = 0; i < 2; i++) {
      await waitFor(() => expect(first.pending).toHaveLength(1));
      first.answer(2);
    }
    // Two sentences took longer than half their length to make: a second worker starts and takes the next one.
    await waitFor(() => expect(workers()).toHaveLength(2));
    const second = FakeWorker.all[1];
    await waitFor(() => expect(first.pending.length + second.pending.length).toBe(2));
    expect(first.pending[0].id).toBeLessThan(second.pending[0].id);
    // The later sentence is ready first, but waits for the earlier one.
    second.answer(1.5);
    await new Promise((r) => setTimeout(r, 20));
    expect(FakeAudioContext.last.started).toHaveLength(2);
    first.answer(3);
    await waitFor(() => expect(FakeAudioContext.last.started.map((s) => s.duration)).toEqual([2, 2, 3, 1.5]));
  });

  it('keeps to one worker on a phone with little memory', async () => {
    vi.stubGlobal('navigator', { hardwareConcurrency: 8, deviceMemory: 2 });
    expect(av.maxVoiceWorkers()).toBe(1);
    vi.stubGlobal('navigator', { hardwareConcurrency: 4, deviceMemory: 4 });
    expect(av.maxVoiceWorkers()).toBe(2);
    vi.stubGlobal('navigator', { hardwareConcurrency: 2 });
    expect(av.maxVoiceWorkers()).toBe(1);
    vi.stubGlobal('navigator', { hardwareConcurrency: 8, deviceMemory: 8 });
    expect(av.maxVoiceWorkers()).toBe(3);
  });

  it('skips a sentence that fails, and gives up after three failures in a row', async () => {
    player.speak(parts(6), 0, 'bruno', 1, 3);
    const [w] = FakeWorker.all;
    await waitFor(() => expect(w.pending).toHaveLength(1));
    w.answerError();
    await waitFor(() => expect(w.pending).toHaveLength(1));
    w.answer(2);
    await waitFor(() => expect(FakeAudioContext.last.started).toHaveLength(1));
    expect(events.failed).not.toHaveBeenCalled();
    for (let i = 0; i < 3; i++) {
      await waitFor(() => expect(w.pending).toHaveLength(1));
      w.answerError();
    }
    await waitFor(() => expect(events.failed).toHaveBeenCalledWith(3, 'out of memory'));
    expect(events.done).not.toHaveBeenCalled();
  });

  it('throws away what was being made when stopped', async () => {
    player.speak(parts(3), 0, 'bruno', 1, 5);
    const [w] = FakeWorker.all;
    await waitFor(() => expect(w.pending).toHaveLength(1));
    player.stop();
    w.answer(2);
    await new Promise((r) => setTimeout(r, 120));
    expect(FakeAudioContext.last.started).toHaveLength(0);
    expect(events.part).not.toHaveBeenCalled();
    // Reading again uses the loaded worker.
    player.speak(parts(1), 0, 'bruno', 1, 6);
    await waitFor(() => expect(w.pending).toHaveLength(1));
    expect(FakeWorker.all).toHaveLength(1);
  });
});
