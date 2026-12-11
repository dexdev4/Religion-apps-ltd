// Shorthand for writing a month's days and questions.
// Verse text is never copied into content: cloze, "where" and passage questions read the
// Bible text at run time, so quotations always match the translation.
// In multiple choice, the first option written is the right one; options are shuffled on screen.

import type { DayPlan, Question, QuestionKind, Reading } from './types';

export type Draft = (
  | { type: 'mc'; kind: QuestionKind; prompt: string; options: string[]; explain: string; ref?: string }
  | { type: 'order'; kind: QuestionKind; prompt: string; items: string[]; explain: string; ref?: string }
  | { type: 'cloze'; kind: QuestionKind; ref: string; blank: string; distractors: string[]; explain: string }
  | { type: 'where'; kind: QuestionKind; ref: string; distractors: string[]; explain: string }
) & { canon?: 'catholic' };

export const mc = (kind: QuestionKind, prompt: string, options: string[], explain: string, ref?: string): Draft => ({
  type: 'mc', kind, prompt, options, explain, ref,
});
export const order = (prompt: string, items: string[], explain: string, ref?: string): Draft => ({
  type: 'order', kind: 'story', prompt, items, explain, ref,
});
export const cloze = (ref: string, blank: string, distractors: string[], explain: string): Draft => ({
  type: 'cloze', kind: 'scripture', ref, blank, distractors, explain,
});
export const where = (ref: string, distractors: string[], explain: string): Draft => ({
  type: 'where', kind: 'scripture', ref, distractors, explain,
});

/** Marks questions about a book found only in Catholic Bibles; only those readers see them. */
export const catholic = (...drafts: Draft[]): Draft[] => drafts.map((d) => ({ ...d, canon: 'catholic' as const }));

/** A chapter range of one book, for a day's readings. */
export const chapters = (book: string) => (from: number, to: number = from): Reading => ({ book, from, to });

/** Returns a day builder whose question ids start with `prefix` (e.g. "jan" gives "jan-01-1"). */
export function dayBuilder(prefix: string) {
  return function day(
    n: number,
    title: string,
    readings: Reading[],
    summary: string[],
    keyPassage: string,
    keyNote: string,
    drafts: Draft[],
    /** For days with a Catholic-only reading: a paragraph about it. */
    catholicSummary?: string[],
  ): DayPlan {
    const questions: Question[] = drafts.map((d, i) => {
      const id = `${prefix}-${String(n).padStart(2, '0')}-${i + 1}`;
      if (d.type === 'mc') return { ...d, id, answer: 0 };
      return { ...d, id } as Question;
    });
    return { day: n, title, readings, summary, keyPassage, keyNote, questions, ...(catholicSummary ? { catholicSummary } : {}) };
  };
}
