// Ties the calendar to the written plan: which day is today, which days are open,
// and lookups across all written content.

import { MONTHS, getMonth } from '../content/months';
import type { DayPlan, MemoryVerse, MonthPlan, Question, Reading } from '../content/types';
import { type Canon, bookName, chapterCount, editionFor, getBook } from './bible';
import { addDays, daysInMonth, makeKey, nextMonthStart, parts, type DayKey } from './dates';

/** The first day the plan runs. Before this the app shows a preview. */
export const LAUNCH: DayKey = '2027-01-01';

export function dayPlanFor(key: DayKey): DayPlan | undefined {
  const { month, day } = parts(key);
  return getMonth(month).days?.find((d) => d.day === day);
}

export function isWritten(month: number): boolean {
  return !!getMonth(month).days?.length;
}

/**
 * A date in a written month that has no reading of its own, such as February 29.
 * It is a day to catch up or rest, and it never costs a streak.
 */
export function isRestDay(key: DayKey): boolean {
  return isWritten(parts(key).month) && !dayPlanFor(key);
}

/** The first written month from today, used for the preview before a month's content exists. */
export function previewMonth(): number {
  return MONTHS.find((m) => m.days?.length)?.month ?? 1;
}

/** The year a preview of a month runs in: the next time that month comes round. */
export function previewYear(today: DayKey, month: number): number {
  const { year, month: m } = parts(today);
  if (today < LAUNCH) return parts(LAUNCH).year;
  return month >= m ? year : year + 1;
}

export type DayState = 'done' | 'today' | 'open' | 'missed' | 'upcoming' | 'rest' | 'unwritten';

/**
 * A plan day opens on its date and stays open until the end of the following month.
 * With preview on, every written day is open.
 */
export function dayState(key: DayKey, today: DayKey, done: boolean, preview: boolean): DayState {
  if (done) return 'done';
  if (!dayPlanFor(key)) return isRestDay(key) ? 'rest' : 'unwritten';
  if (preview) return key === today ? 'today' : 'open';
  if (key > today) return 'upcoming';
  if (key === today) return 'today';
  const { year, month } = parts(key);
  return today < closesOn(year, month) ? 'open' : 'missed';
}

/** The first day after a month's days (and its review) close: the start of the month after next. */
export function closesOn(year: number, month: number): DayKey {
  const next = parts(nextMonthStart(year, month));
  return nextMonthStart(next.year, next.month);
}

export function canOpenDay(state: DayState): boolean {
  return state === 'today' || state === 'open' || state === 'done';
}

/** Every calendar date in a month. */
export function monthDays(year: number, month: number): DayKey[] {
  const n = daysInMonth(year, month);
  return Array.from({ length: n }, (_, i) => makeKey(year, month, i + 1));
}

/** The dates in a month that have a written session (so not February 29). */
export function planDays(year: number, month: number): DayKey[] {
  return monthDays(year, month).filter((k) => dayPlanFor(k));
}

/** The month review opens three days before the month ends and closes when the next month ends. */
export function reviewOpen(year: number, month: number, today: DayKey, preview: boolean): boolean {
  if (!isWritten(month)) return false;
  if (preview) return true;
  const opens = addDays(makeKey(year, month, daysInMonth(year, month)), -2);
  return today >= opens && today < closesOn(year, month);
}

/**
 * Last month, while its days and review are still open (they close when this month ends).
 * Null before the plan's first month is over, and in preview, where only the preview month is shown.
 */
export function previousOpenMonth(today: DayKey, preview: boolean): { year: number; month: number } | null {
  if (preview) return null;
  const { year, month } = parts(today);
  const prev = month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
  const firstDay = makeKey(prev.year, prev.month, 1);
  if (firstDay < LAUNCH || !isWritten(prev.month) || today >= closesOn(prev.year, prev.month)) return null;
  return prev;
}

export type Tier = 'bronze' | 'silver' | 'gold';

export function tierFor(percent: number): Tier | null {
  if (percent >= 95) return 'gold';
  if (percent >= 80) return 'silver';
  if (percent >= 60) return 'bronze';
  return null;
}

export const TIER_RANK: Record<Tier, number> = { bronze: 1, silver: 2, gold: 3 };

// ---------- Readings ----------

/** A month's readings for one reader: Catholic-only books removed for Protestants, editions swapped. */
export function readingsFor(plan: MonthPlan | DayPlan, canon: Canon): Reading[] {
  return plan.readings
    .filter((rd) => {
      const meta = getBook(rd.book);
      return !meta || meta.canon === 'both' || meta.canon === canon || rd.book === 'EST' || rd.book === 'DAN';
    })
    .map((rd) => {
      const book = editionFor(rd.book, canon);
      const to = rd.to === chapterCount(rd.book) ? chapterCount(book) : rd.to;
      return { book, from: rd.from, to };
    });
}

export function formatReading(rd: Reading): string {
  const name = bookName(rd.book);
  return rd.from === rd.to ? `${name} ${rd.from}` : `${name} ${rd.from}–${rd.to}`;
}

export function formatReadings(list: Reading[]): string {
  // "Genesis 49–50; Exodus 1"
  return list.map(formatReading).join('; ');
}

// ---------- Content lookups ----------

export interface QuestionInfo {
  question: Question;
  month: number;
  day: number;
}

let questionIndex: Map<string, QuestionInfo> | null = null;

export function allQuestions(): Map<string, QuestionInfo> {
  if (!questionIndex) {
    questionIndex = new Map();
    for (const m of MONTHS) {
      for (const d of m.days ?? []) {
        for (const q of d.questions) questionIndex.set(q.id, { question: q, month: m.month, day: d.day });
      }
    }
  }
  return questionIndex;
}

/** Whether a reader with this canon sees the question. Questions on Catholic-only books are theirs alone. */
export function questionVisible(q: Question, canon: Canon): boolean {
  return q.canon !== 'catholic' || canon === 'catholic';
}

/** A day's questions for one reader. */
export function dayQuestions(plan: DayPlan, canon: Canon): Question[] {
  return plan.questions.filter((q) => questionVisible(q, canon));
}

/** The summary paragraphs for one reader, with the Catholic-only reading's paragraph where it applies. */
export function daySummary(plan: DayPlan, canon: Canon): string[] {
  return canon === 'catholic' && plan.catholicSummary ? [...plan.summary, ...plan.catholicSummary] : plan.summary;
}

/** Ids of questions this reader never sees, to keep them out of reviews. */
export function hiddenQuestionIds(canon: Canon): Set<string> {
  return new Set([...allQuestions().values()].filter((i) => !questionVisible(i.question, canon)).map((i) => i.question.id));
}

export function monthQuestions(month: number, canon?: Canon): Question[] {
  const all = (getMonth(month).days ?? []).flatMap((d) => d.questions);
  return canon ? all.filter((q) => questionVisible(q, canon)) : all;
}

export function allMemoryVerses(): MemoryVerse[] {
  return MONTHS.flatMap((m) => m.memoryVerses ?? []);
}

export function memoryVerseById(id: string): MemoryVerse | undefined {
  return allMemoryVerses().find((v) => v.id === id);
}

/** The memory verse a plan day introduces, if any. */
export function memoryVerseForDay(key: DayKey): MemoryVerse | undefined {
  const { month, day } = parts(key);
  return getMonth(month).memoryVerses?.find((v) => v.introDay === day);
}
