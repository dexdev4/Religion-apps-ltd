import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { ARTIFACTS } from '../src/content/artifacts';
import { MONTHS } from '../src/content/months';
import type { Question } from '../src/content/types';
import { chapterCount, getBook, getText, refExists, setBookLoader } from '../src/lib/bible';
import { allQuestions } from '../src/lib/plan';

beforeAll(() => {
  setBookLoader(async (id) => JSON.parse(fs.readFileSync(path.join(__dirname, '../public/bible', `${id}.json`), 'utf8')));
});

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordCount = (text: string, word: string) =>
  (text.match(new RegExp(`(?<![\\p{L}’'])${escape(word)}(?![\\p{L}’'])`, 'giu')) ?? []).length;

const written = MONTHS.filter((m) => m.days?.length);

describe('yearly plan', () => {
  it('has twelve months, each with a known artifact', () => {
    expect(MONTHS.map((m) => m.month)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    for (const m of MONTHS) expect(ARTIFACTS.find((a) => a.id === m.artifactId)?.month).toBe(m.month);
  });

  it('covers every chapter of all 73 books exactly once across the year', () => {
    const seen = new Map<string, number>();
    for (const m of MONTHS) {
      for (const r of m.readings) {
        expect(getBook(r.book), r.book).toBeTruthy();
        expect(r.from).toBeGreaterThanOrEqual(1);
        expect(r.to).toBeLessThanOrEqual(chapterCount(r.book));
        for (let c = r.from; c <= r.to; c++) seen.set(`${r.book} ${c}`, (seen.get(`${r.book} ${c}`) ?? 0) + 1);
      }
    }
    const expected = new Set<string>();
    for (const id of Object.keys(JSON.parse(fs.readFileSync(path.join(__dirname, '../src/data/verseCounts.json'), 'utf8')))) {
      if (id === 'ESG' || id === 'DAG') continue; // listed as EST / DAN in the plan
      for (let c = 1; c <= chapterCount(id); c++) expected.add(`${id} ${c}`);
    }
    expect([...expected].filter((k) => !seen.has(k))).toEqual([]);
    expect([...seen.entries()].filter(([, n]) => n > 1)).toEqual([]);
  });
});

for (const month of written) {
  describe(`${month.title} content`, () => {
    const days = month.days!;

    it('has one entry per day, numbered from 1', () => {
      expect(days.map((d) => d.day)).toEqual(days.map((_, i) => i + 1));
      expect(days.length).toBeGreaterThanOrEqual(28);
    });

    it('daily readings cover the month\'s chapters in order without gaps', () => {
      const flat = (list: { book: string; from: number; to: number }[]) =>
        list.flatMap((r) => Array.from({ length: r.to - r.from + 1 }, (_, i) => `${r.book} ${r.from + i}`));
      expect(flat(days.flatMap((d) => d.readings))).toEqual(flat(month.readings));
    });

    it('every reference exists', () => {
      for (const d of days) {
        expect(refExists(d.keyPassage), `day ${d.day} key passage ${d.keyPassage}`).toBe(true);
        for (const q of d.questions) {
          if (q.ref) expect(refExists(q.ref), `${q.id} ref ${q.ref}`).toBe(true);
          if (q.type === 'where') for (const r of q.distractors) expect(refExists(r), `${q.id} distractor ${r}`).toBe(true);
        }
      }
    });

    it('each day has a title, a 2–3 paragraph summary and 5–7 questions', () => {
      for (const d of days) {
        expect(d.title.length).toBeGreaterThan(3);
        expect(d.summary.length).toBeGreaterThanOrEqual(2);
        expect(d.summary.length).toBeLessThanOrEqual(3);
        expect(d.keyNote.length).toBeGreaterThan(20);
        expect(d.questions.length).toBeGreaterThanOrEqual(5);
        expect(d.questions.length).toBeLessThanOrEqual(7);
      }
    });

    it('questions are well formed', async () => {
      const check = async (q: Question) => {
        expect(q.explain.length, q.id).toBeGreaterThan(20);
        switch (q.type) {
          case 'mc':
            expect(q.options.length, q.id).toBeGreaterThanOrEqual(3);
            expect(new Set(q.options).size, `${q.id} duplicate options`).toBe(q.options.length);
            expect(q.answer).toBeGreaterThanOrEqual(0);
            expect(q.answer).toBeLessThan(q.options.length);
            break;
          case 'order':
            expect(q.items.length, q.id).toBeGreaterThanOrEqual(3);
            expect(q.items.length, q.id).toBeLessThanOrEqual(6);
            expect(new Set(q.items).size, q.id).toBe(q.items.length);
            break;
          case 'cloze': {
            const text = await getText(q.ref);
            expect(wordCount(text, q.blank), `${q.id}: "${q.blank}" must appear once in ${q.ref}: ${text}`).toBe(1);
            expect(q.distractors.length).toBeGreaterThanOrEqual(3);
            for (const w of q.distractors) expect(w.toLowerCase(), q.id).not.toBe(q.blank.toLowerCase());
            break;
          }
          case 'where':
            expect(refExists(q.ref), q.id).toBe(true);
            expect((await getText(q.ref)).length).toBeGreaterThan(10);
            expect(new Set([q.ref, ...q.distractors]).size, q.id).toBe(q.distractors.length + 1);
            break;
        }
      };
      for (const d of days) for (const q of d.questions) await check(q);
    });

    it('question ids are unique across the year', () => {
      const ids = days.flatMap((d) => d.questions.map((q) => q.id));
      expect(new Set(ids).size).toBe(ids.length);
      for (const id of ids) expect(allQuestions().get(id)?.month).toBe(month.month);
    });

    it('memory verses exist, fall on written days and have text', async () => {
      const verses = month.memoryVerses ?? [];
      expect(verses.length).toBeGreaterThanOrEqual(3);
      expect(verses.length).toBeLessThanOrEqual(6);
      for (const v of verses) {
        expect(refExists(v.ref), v.ref).toBe(true);
        expect(v.introDay).toBeGreaterThanOrEqual(1);
        expect(v.introDay).toBeLessThanOrEqual(days.length);
        expect((await getText(v.ref)).length).toBeGreaterThan(10);
      }
    });
  });
}
