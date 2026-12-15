// Reading aloud, verse by verse, with the app's own natural voice (a small voice model that runs on the device,
// see appVoice.ts) or the phone's own speech engine (Android) or the browser's (Web Speech).
// Nothing leaves the device: nothing is downloaded and no text is sent anywhere.
//
// One controller for the whole app: a screen hands it a list of parts (a chapter heading, then one part per
// verse), and every screen can see which part is being read, so the verse can be highlighted and followed.

import { useEffect, useSyncExternalStore } from 'react';
import { bookName, getPassage, parseRef } from './bible';
import { AppVoicePlayer, appVoiceSupported } from './appVoice';
import { nativeApp, SPEECH_EVENT } from './native';
import { useStore, type ListenVoice } from './store';

export interface ListenPart {
  text: string;
  book?: string;
  chapter?: number;
  /** Absent for a spoken heading such as "Genesis, chapter 1". */
  verse?: number;
}

export interface ListenSource {
  /** Which screen's reading this is, e.g. "read:GEN". Screens show the player only for their own key. */
  key: string;
  /** Shown in the player, e.g. "Genesis 1". */
  label: string;
  parts: ListenPart[];
  /** Runs when the last part finishes (not when stopped). Return true if more reading is on its way. */
  onFinish?: () => boolean | void;
}

export type ListenStatus = 'idle' | 'loading' | 'playing' | 'paused';

export interface ListenState {
  status: ListenStatus;
  key: string | null;
  label: string;
  index: number;
  total: number;
  part: ListenPart | null;
}

/** Speeds offered, as multiples of the normal pace. */
export const LISTEN_SPEEDS = [0.75, 1, 1.25, 1.5] as const;
/** Engines read a little fast for Scripture at their normal rate. */
const BASE_RATE = 0.95;

export function nextSpeed(speed: number): number {
  const i = LISTEN_SPEEDS.findIndex((s) => s === speed);
  return LISTEN_SPEEDS[(i + 1) % LISTEN_SPEEDS.length];
}

export function formatSpeed(speed: number): string {
  return `${speed}×`;
}

/** Small capitals in print; some speech engines would spell the capitals out. */
export function spokenText(raw: string): string {
  return raw.replace(/\bLORD\b/g, 'Lord').replace(/\bGOD\b/g, 'God').replace(/\s+/g, ' ').trim();
}

/** Parts for whole chapters: a spoken heading, then each verse. */
export async function chapterParts(book: string, chapters: number[]): Promise<ListenPart[]> {
  const out: ListenPart[] = [];
  for (const chapter of chapters) {
    out.push({ text: `${bookName(book)}, chapter ${chapter}.`, book, chapter });
    for (const v of await getPassage(`${book} ${chapter}`)) {
      if (v.text) out.push({ text: v.text, book, chapter: v.chapter, verse: v.verse });
    }
  }
  return out;
}

/** Parts for a passage such as "GEN 1:26-31", one per verse, with no heading. */
export async function passageParts(refStr: string): Promise<ListenPart[]> {
  const r = parseRef(refStr);
  return (await getPassage(r))
    .filter((v) => v.text)
    .map((v) => ({ text: v.text, book: r.book, chapter: v.chapter, verse: v.verse }));
}

/** The verse being read in this chapter of this book, if any. */
export function verseInReading(state: ListenState, book: string, chapter: number): number | undefined {
  if (state.status === 'idle' || !state.part || state.part.book !== book || state.part.chapter !== chapter) return undefined;
  return state.part.verse;
}

// ---------- Engines ----------

interface Engine {
  speak(texts: string[], rate: number, token: number): void;
  stop(): void;
}

interface EngineEvents {
  part(token: number, index: number): void;
  done(token: number): void;
  stopped(token: number): void;
}

function nativeEngine(events: EngineEvents): Engine {
  window.addEventListener(SPEECH_EVENT, (e) => {
    const [kind, t, i] = String((e as CustomEvent).detail).split(':');
    const token = Number(t);
    if (kind === 'part') events.part(token, Number(i));
    else if (kind === 'done') events.done(token);
    else if (kind === 'stopped') events.stopped(token);
  });
  return {
    speak: (texts, rate, token) => nativeApp!.speak(JSON.stringify(texts), rate, token),
    stop: () => nativeApp!.stopSpeaking(),
  };
}

function webEngine(events: EngineEvents): Engine {
  const synth = window.speechSynthesis;
  let current = -1;
  return {
    speak(texts, rate, token) {
      current = token;
      synth.cancel();
      texts.forEach((text, i) => {
        const u = new SpeechSynthesisUtterance(text);
        u.rate = rate;
        u.onstart = () => token === current && events.part(token, i);
        u.onend = () => token === current && i === texts.length - 1 && events.done(token);
        u.onerror = (e) => {
          if (token !== current || e.error === 'interrupted' || e.error === 'canceled') return;
          current = -1;
          synth.cancel();
          events.stopped(token);
        };
        synth.speak(u);
      });
    },
    stop() {
      current = -1;
      synth.cancel();
    },
  };
}

let phoneSupported: boolean | null = null;

/** Whether the phone (or browser) has a text-to-speech voice. On Android, asking starts the speech engine. */
export function canUsePhoneVoice(): boolean {
  if (phoneSupported == null) {
    phoneSupported = nativeApp ? nativeApp.canSpeak() : typeof window !== 'undefined' && 'speechSynthesis' in window;
  }
  return phoneSupported;
}

/** Set when the app's voice failed to start on this device: the phone's voice takes over until the app restarts. */
let appVoiceBroken = false;

export function appVoiceAvailable(): boolean {
  return appVoiceSupported() && !appVoiceBroken;
}

/** Whether this device can read aloud, with either voice. */
export function canListen(): boolean {
  return appVoiceAvailable() || canUsePhoneVoice();
}

/** The voice that reads: the reader's choice where the device has it, else whichever it has. */
export function currentVoice(): ListenVoice {
  const app = appVoiceAvailable();
  if (useStore.getState().settings.listenVoice !== 'phone' && app) return 'app';
  if (canUsePhoneVoice()) return 'phone';
  return app ? 'app' : 'phone';
}

// ---------- Controller ----------

const IDLE: ListenState = { status: 'idle', key: null, label: '', index: 0, total: 0, part: null };
let state: ListenState = IDLE;
let source: ListenSource | null = null;
/** Index of the part the engine was started from; phone-voice indexes count from there. */
let offset = 0;
let token = 0;
/** The voice reading the current source. */
let mode: ListenVoice = 'phone';
let engine: Engine | null = null;
let player: AppVoicePlayer | null = null;
const listeners = new Set<() => void>();

function set(next: ListenState) {
  state = next;
  listeners.forEach((l) => l());
}

function finished(t: number) {
  if (t !== token || !source) return;
  const done = source;
  source = null;
  token++;
  set({ ...IDLE });
  // Leave the player up while the next chapter loads.
  if (done.onFinish?.()) set({ ...IDLE, status: 'loading', key: done.key, label: done.label });
}

function partStarted(index: number) {
  if (!source || (state.status !== 'playing' && state.status !== 'loading')) return;
  set({ ...state, status: 'playing', index, part: source.parts[index] ?? null });
}

function getEngine(): Engine {
  if (!engine) {
    const events: EngineEvents = {
      part(t, i) {
        if (t === token && state.status === 'playing') partStarted(offset + i);
      },
      done: finished,
      stopped(t) {
        // Cut off by something else (a call, another app, an engine error): keep the place to resume from.
        if (t !== token || state.status !== 'playing') return;
        token++;
        set({ ...state, status: 'paused' });
      },
    };
    engine = nativeApp ? nativeEngine(events) : webEngine(events);
  }
  return engine;
}

function getPlayer(): AppVoicePlayer {
  if (!player) {
    player = new AppVoicePlayer({
      part(t, i) {
        if (t === token) partStarted(i);
      },
      done: finished,
      failed(t, message) {
        if (t !== token) return;
        console.warn('The app voice could not read aloud; using the phone voice.', message);
        appVoiceBroken = true;
        if (source && canUsePhoneVoice()) startAt(state.index);
        else stop();
      },
    });
    // The app's voice plays in the app: it pauses when the app is hidden, and can be resumed on return.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && mode === 'app' && source && (state.status === 'playing' || state.status === 'loading')) pause();
    });
  }
  return player;
}

function speed(): number {
  const s = useStore.getState().settings.listenSpeed;
  return LISTEN_SPEEDS.includes(s as (typeof LISTEN_SPEEDS)[number]) ? s : 1;
}

function startAt(index: number) {
  if (!source) return;
  const i = Math.max(0, Math.min(index, source.parts.length - 1));
  offset = i;
  token++;
  const next = currentVoice();
  // Whichever voice was reading stops before the other starts.
  if (next !== mode) {
    if (mode === 'app') player?.stop();
    else engine?.stop();
  }
  mode = next;
  const base = { key: source.key, label: source.label, index: i, total: source.parts.length, part: source.parts[i] ?? null };
  if (mode === 'app') {
    // "Getting ready" until the first sentence sounds (the model may still be loading).
    set({ ...base, status: 'loading' });
    getPlayer().speak(source.parts, i, useStore.getState().settings.appVoice, speed(), token);
  } else {
    set({ ...base, status: 'playing' });
    getEngine().speak(source.parts.slice(i).map((p) => spokenText(p.text)), BASE_RATE * speed(), token);
  }
}

/** Starts reading, from a given part if wanted. */
export function listen(src: ListenSource, from = 0) {
  if (!canListen() || !src.parts.length) return;
  source = src;
  startAt(from);
}

/** Shows the player for a reading that is still being prepared. */
export function preparing(key: string, label: string) {
  if (state.status === 'playing') stop();
  set({ ...IDLE, status: 'loading', key, label });
}

export function pause() {
  if (!source || (state.status !== 'playing' && !(mode === 'app' && state.status === 'loading'))) return;
  if (mode === 'app') {
    player?.pause();
  } else {
    token++;
    engine?.stop();
  }
  set({ ...state, status: 'paused' });
}

export function resume() {
  if (state.status !== 'paused' || !source) return;
  // The app's voice picks up mid-sentence; the phone's starts the verse again.
  if (mode === 'app' && currentVoice() === 'app') {
    player?.resume();
    set({ ...state, status: 'playing' });
  } else startAt(state.index);
}

export function stop() {
  token++;
  source = null;
  engine?.stop();
  player?.stop();
  if (state.status !== 'idle') set({ ...IDLE });
}

/** Stops only if this key's reading is the one playing (for screens that are closing). */
export function stopIf(key: string) {
  if (state.key === key) stop();
}

/** Moves the reading to another part, e.g. the next or previous verse. */
export function skipTo(index: number) {
  if (!source || state.status === 'idle') return;
  if (state.status === 'loading' && mode !== 'app') return;
  startAt(index);
}

/** Changes the speed and picks up again at the current verse. */
export function setListenSpeed(s: number) {
  useStore.getState().updateSettings({ listenSpeed: s });
  if (state.status === 'playing') startAt(state.index);
}

/** Changes who reads aloud, picking up again at the current verse. */
export function setListenVoice(voice: ListenVoice, appVoice?: string) {
  useStore.getState().updateSettings(appVoice ? { listenVoice: voice, appVoice } : { listenVoice: voice });
  if (source && (state.status === 'playing' || state.status === 'loading')) startAt(state.index);
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useListen(): ListenState {
  return useSyncExternalStore(subscribe, () => state);
}

/**
 * A Listen button for one short text, such as a memory verse: reads it as one part, and stops when the
 * screen closes.
 */
export function useSpeakText(key: string) {
  const s = useListen();
  useEffect(() => () => stopIf(key), [key]);
  const speaking = s.key === key && s.status !== 'idle';
  return {
    supported: canListen(),
    speaking,
    toggle: (text: string) => (speaking ? stop() : listen({ key, label: '', parts: [{ text }] })),
  };
}

/** For tests. */
export function listenState(): ListenState {
  return state;
}
