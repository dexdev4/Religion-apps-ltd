// Memory verse practice: words are hidden and you type the first letter of each hidden word.
// Learning goes Read -> a third hidden -> two thirds hidden -> all hidden. After that the
// verse is reviewed from memory at growing gaps.

import { addDays, type DayKey } from './dates';
import { hashString, rng } from './random';

export interface Token {
  /** The text as displayed, punctuation included. */
  text: string;
  /** Lowercase first letter or digit to type, or null for tokens with no letters (e.g. a dash). */
  key: string | null;
}

export function tokenize(text: string): Token[] {
  return text
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => {
      const m = t.match(/[\p{L}\p{N}]/u);
      return { text: t, key: m ? m[0].toLowerCase() : null };
    });
}

/** Indices of words to hide for a given share of the verse (0..1). Stable for the same seed. */
export function hiddenIndices(tokens: Token[], share: number, seed: string): Set<number> {
  const candidates = tokens.map((t, i) => (t.key ? i : -1)).filter((i) => i >= 0);
  if (share >= 1) return new Set(candidates);
  const count = Math.max(1, Math.round(candidates.length * share));
  const rand = rng(hashString(seed));
  const pool = candidates.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return new Set(pool.slice(0, count));
}

export function allowedMistakes(hiddenCount: number): number {
  return Math.max(1, Math.floor(hiddenCount * 0.1));
}

export const LEARN_STEPS = [0, 0.34, 0.67, 1] as const;

export interface MemoryState {
  /** 'learning' until the full-recall step is passed once. */
  status: 'learning' | 'review';
  due: DayKey;
  interval: number;
  reps: number;
  lapses: number;
  last: DayKey | null;
  startedOn: DayKey;
}

const REVIEW_GAPS = [1, 3, 7, 14, 30, 60, 120, 240];

export function startMemory(today: DayKey): MemoryState {
  return { status: 'learning', due: today, interval: 0, reps: 0, lapses: 0, last: null, startedOn: today };
}

/** Record a full-recall attempt (the last learning step, or a review). */
export function recordRecall(state: MemoryState, passed: boolean, today: DayKey): MemoryState {
  if (passed) {
    const reps = state.status === 'learning' ? 0 : state.reps + 1;
    const interval = REVIEW_GAPS[Math.min(reps, REVIEW_GAPS.length - 1)];
    return { ...state, status: 'review', reps, interval, due: addDays(today, interval), last: today };
  }
  return {
    ...state,
    reps: 0,
    lapses: state.lapses + (state.status === 'review' ? 1 : 0),
    interval: 1,
    due: addDays(today, 1),
    last: today,
  };
}

export type MemoryLevel = 'new' | 'learning' | 'learned' | 'mastered';

export function memoryLevel(state: MemoryState | undefined): MemoryLevel {
  if (!state) return 'new';
  if (state.status === 'learning') return 'learning';
  return state.interval >= 30 ? 'mastered' : 'learned';
}

export function isDue(state: MemoryState | undefined, today: DayKey): boolean {
  return !!state && state.due <= today && state.last !== today;
}
