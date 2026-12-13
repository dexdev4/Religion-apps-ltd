import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// A stand-in for the browser's speech synthesis: utterances queue up and the test plays them one by one.
class FakeUtterance {
  rate = 1;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  constructor(public text: string) {}
}

const synth = {
  queue: [] as FakeUtterance[],
  speaking: null as FakeUtterance | null,
  speak(u: FakeUtterance) {
    this.queue.push(u);
    if (!this.speaking) this.next();
  },
  next() {
    this.speaking = this.queue.shift() ?? null;
    this.speaking?.onstart?.();
  },
  /** The current utterance finishes and the next one starts. */
  finish() {
    const u = this.speaking;
    this.speaking = null;
    u?.onend?.();
    this.next();
  },
  fail() {
    const u = this.speaking;
    this.speaking = null;
    u?.onerror?.({ error: 'synthesis-failed' });
  },
  cancel() {
    const u = this.speaking;
    this.queue = [];
    this.speaking = null;
    u?.onerror?.({ error: 'interrupted' });
  },
};

vi.stubGlobal('window', { speechSynthesis: synth, addEventListener: () => {} });
vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);

type ReadAloud = typeof import('../src/lib/readAloud');
let ra: ReadAloud;
let useStore: typeof import('../src/lib/store').useStore;

beforeAll(async () => {
  const bible = await import('../src/lib/bible');
  bible.setBookLoader(async (id) => JSON.parse(fs.readFileSync(path.join(__dirname, '../public/bible', `${id}.json`), 'utf8')));
  ra = await import('../src/lib/readAloud');
  ({ useStore } = await import('../src/lib/store'));
});

beforeEach(() => {
  ra.stop();
  synth.queue = [];
  synth.speaking = null;
  useStore.getState().updateSettings({ listenSpeed: 1 });
});

const parts = (n: number) => Array.from({ length: n }, (_, i) => ({ text: `Verse ${i + 1}.`, book: 'GEN', chapter: 1, verse: i + 1 }));

describe('reading aloud: text', () => {
  it('says LORD and GOD as words', () => {
    expect(ra.spokenText('The LORD  is my shepherd; the Lord GOD')).toBe('The Lord is my shepherd; the Lord God');
  });

  it('steps through the speeds and back to the start', () => {
    expect(ra.nextSpeed(0.75)).toBe(1);
    expect(ra.nextSpeed(1)).toBe(1.25);
    expect(ra.nextSpeed(1.5)).toBe(0.75);
    expect(ra.formatSpeed(1.25)).toBe('1.25×');
  });

  it('reads a chapter as a heading and then each verse', async () => {
    const p = await ra.chapterParts('GEN', [1, 2]);
    expect(p[0]).toEqual({ text: 'Genesis, chapter 1.', book: 'GEN', chapter: 1 });
    expect(p[1]).toMatchObject({ chapter: 1, verse: 1 });
    expect(p[1].text).toMatch(/^In the beginning/);
    expect(p.filter((x) => x.chapter === 1 && x.verse).length).toBe(31);
    expect(p.find((x) => x.chapter === 2 && !x.verse)?.text).toBe('Genesis, chapter 2.');
  });

  it('reads a passage verse by verse with no heading', async () => {
    const p = await ra.passageParts('GEN 1:26-31');
    expect(p.map((x) => x.verse)).toEqual([26, 27, 28, 29, 30, 31]);
    expect(p.every((x) => x.book === 'GEN' && x.chapter === 1)).toBe(true);
  });
});

describe('reading aloud: the player', () => {
  it('follows the verse being read and finishes', () => {
    const onFinish = vi.fn(() => false);
    ra.listen({ key: 'k', label: 'Genesis 1', parts: parts(3), onFinish });
    expect(ra.listenState()).toMatchObject({ status: 'playing', index: 0, total: 3 });
    expect(synth.speaking?.text).toBe('Verse 1.');
    expect(synth.speaking?.rate).toBeCloseTo(0.95);
    synth.finish();
    expect(ra.listenState().index).toBe(1);
    expect(ra.verseInReading(ra.listenState(), 'GEN', 1)).toBe(2);
    expect(ra.verseInReading(ra.listenState(), 'GEN', 2)).toBeUndefined();
    synth.finish();
    synth.finish();
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(ra.listenState().status).toBe('idle');
  });

  it('pauses and resumes at the same verse', () => {
    const onFinish = vi.fn();
    ra.listen({ key: 'k', label: 'Genesis 1', parts: parts(4), onFinish });
    synth.finish();
    ra.pause();
    expect(ra.listenState()).toMatchObject({ status: 'paused', index: 1 });
    expect(synth.speaking).toBeNull();
    ra.resume();
    expect(ra.listenState()).toMatchObject({ status: 'playing', index: 1 });
    expect(synth.speaking?.text).toBe('Verse 2.');
    expect(synth.queue.map((u) => u.text)).toEqual(['Verse 3.', 'Verse 4.']);
    expect(onFinish).not.toHaveBeenCalled();
  });

  it('starts from a chosen verse and skips back and on', () => {
    ra.listen({ key: 'k', label: 'Genesis 1', parts: parts(5) }, 2);
    expect(ra.listenState().part?.verse).toBe(3);
    ra.skipTo(4);
    expect(synth.speaking?.text).toBe('Verse 5.');
    ra.skipTo(3);
    expect(ra.listenState().index).toBe(3);
    expect(synth.speaking?.text).toBe('Verse 4.');
  });

  it('changes speed and carries on from the current verse', () => {
    ra.listen({ key: 'k', label: 'Genesis 1', parts: parts(3) });
    synth.finish();
    ra.setListenSpeed(1.5);
    expect(useStore.getState().settings.listenSpeed).toBe(1.5);
    expect(synth.speaking?.text).toBe('Verse 2.');
    expect(synth.speaking?.rate).toBeCloseTo(0.95 * 1.5);
  });

  it('keeps the place when the speech engine fails', () => {
    ra.listen({ key: 'k', label: 'Genesis 1', parts: parts(3) });
    synth.finish();
    synth.fail();
    expect(ra.listenState()).toMatchObject({ status: 'paused', index: 1 });
  });

  it('leaves the player up when more reading follows', () => {
    ra.listen({ key: 'k', label: 'Genesis 1', parts: parts(1), onFinish: () => true });
    synth.finish();
    expect(ra.listenState()).toMatchObject({ status: 'loading', key: 'k' });
  });

  it('stops only for its own screen', () => {
    ra.listen({ key: 'k', label: 'Genesis 1', parts: parts(2) });
    ra.stopIf('other');
    expect(ra.listenState().status).toBe('playing');
    ra.stopIf('k');
    expect(ra.listenState().status).toBe('idle');
    expect(synth.speaking).toBeNull();
  });

  it('ignores news from a reading it has replaced', () => {
    ra.listen({ key: 'a', label: 'A', parts: parts(3) });
    const old = synth.speaking!;
    ra.listen({ key: 'b', label: 'B', parts: parts(2) });
    old.onend?.();
    old.onstart?.();
    expect(ra.listenState()).toMatchObject({ key: 'b', index: 0, status: 'playing' });
  });
});
