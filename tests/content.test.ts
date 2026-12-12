import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { ARTIFACTS } from '../src/content/artifacts';
import { MONTHS } from '../src/content/months';
import type { Question } from '../src/content/types';
import { chapterCount, editionFor, getBook, getText, refExists, setBookLoader } from '../src/lib/bible';
import { allQuestions, dayQuestions, readingsFor } from '../src/lib/plan';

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

    it('daily readings cover the month\'s chapters, each book in order without gaps', () => {
      // Books may run side by side (Tobit alongside 2 Kings), so compare book by book.
      const byBook = (list: { book: string; from: number; to: number }[]) => {
        const out: Record<string, number[]> = {};
        for (const r of list) for (let c = r.from; c <= r.to; c++) (out[r.book] ??= []).push(c);
        return out;
      };
      expect(byBook(days.flatMap((d) => d.readings))).toEqual(byBook(month.readings));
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

    it('each day has a title, a 2–3 paragraph summary and 5–7 questions in either canon', () => {
      for (const d of days) {
        expect(d.title.length).toBeGreaterThan(3);
        expect(d.summary.length).toBeGreaterThanOrEqual(2);
        expect(d.summary.length).toBeLessThanOrEqual(3);
        expect(d.keyNote.length).toBeGreaterThan(20);
        for (const canon of ['catholic', 'protestant'] as const) {
          const n = dayQuestions(d, canon).length;
          expect(n, `day ${d.day}, ${canon}`).toBeGreaterThanOrEqual(5);
          expect(n, `day ${d.day}, ${canon}`).toBeLessThanOrEqual(7);
        }
      }
    });

    it('Catholic-only paragraphs and questions appear on days with a Catholic-only reading, and nowhere else', () => {
      for (const d of days) {
        const own = d.readings.some((r) => getBook(r.book)?.canon === 'catholic');
        // Catholic readers read Esther and Daniel in their longer Greek editions, so those days may (but need not)
        // add a paragraph and questions on the Greek sections.
        const greek = d.readings.some((r) => editionFor(r.book, 'catholic') !== r.book);
        const hasSummary = !!d.catholicSummary;
        if (own || !greek) expect(hasSummary, `day ${d.day} catholicSummary`).toBe(own);
        if (d.catholicSummary) expect(d.catholicSummary.length).toBe(1);
        expect(d.questions.some((q) => q.canon === 'catholic'), `day ${d.day} Catholic questions`).toBe(hasSummary);
        // Shared content must not lean on the Catholic-only book: its key passage is in both canons.
        // Esther and Daniel count, since Catholic readers read them in their longer Greek editions.
        const kp = d.keyPassage.split(' ')[0];
        const shared = getBook(kp)?.canon === 'both' || editionFor(kp, 'catholic') !== kp;
        expect(shared, `day ${d.day} key passage ${d.keyPassage}`).toBe(true);
      }
    });

    it('Protestant readers see a reading every day and nothing from the Catholic-only books', () => {
      // Names that only occur in the Catholic-only books. (Baruch, Eleazar and Azariah also appear in Jeremiah,
      // Numbers and Kings, and Susanna in Luke 8, so they are not listed.)
      const catholicNames = /\b(Tobit|Tobias|Judith|Holofernes|Maccabe\w*|Sirach|Ben Sira)\b/;
      for (const d of days) {
        expect(readingsFor(d, 'protestant').length, `day ${d.day}`).toBeGreaterThan(0);
        for (const r of readingsFor(d, 'protestant')) expect(getBook(r.book)?.canon, `day ${d.day} ${r.book}`).not.toBe('catholic');
        const shared = [d.title, d.keyNote, ...d.summary, ...dayQuestions(d, 'protestant').map((q) => JSON.stringify(q))];
        for (const t of shared) expect(t, `day ${d.day}`).not.toMatch(catholicNames);
      }
      // Memory verses are introduced to every reader, so none comes from a Catholic-only book.
      for (const v of month.memoryVerses ?? []) expect(getBook(v.ref.split(' ')[0])?.canon, v.ref).not.toBe('catholic');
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
