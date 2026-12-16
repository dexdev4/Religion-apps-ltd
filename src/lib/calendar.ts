// The year at a glance: every day's session, found by date, by Bible passage or by what it is about.

import type { Reading } from '../content/types';
import { bookOrder, editionFor, type Canon } from './bible';
import { makeKey, MONTH_NAMES, parts, type DayKey } from './dates';
import { LAUNCH, dayPlanFor, daySummary, monthDays, readingsFor } from './plan';

/** The plan year the calendar shows: this year once the plan has started, else the first year. */
export function planYear(today: DayKey): number {
  return parts(today < LAUNCH ? LAUNCH : today).year;
}

/** Every date in the year with a session, in order. */
export function yearDays(year: number): DayKey[] {
  return Array.from({ length: 12 }, (_, i) => monthDays(year, i + 1))
    .flat()
    .filter((k) => dayPlanFor(k));
}

export interface DayHit {
  key: DayKey;
  /** What matched, when it was a passage: the day's reading of that book. */
  reading?: Reading;
}

export interface BookDays {
  book: string;
  days: { key: DayKey; reading: Reading }[];
}

/** For each book of the reader's Bible that the plan reads, the days that read it, in Bible order. */
export function daysByBook(year: number, canon: Canon): BookDays[] {
  const found = new Map<string, BookDays['days']>();
  for (const key of yearDays(year)) {
    for (const reading of readingsFor(dayPlanFor(key)!, canon)) {
      const list = found.get(reading.book) ?? [];
      list.push({ key, reading });
      found.set(reading.book, list);
    }
  }
  return bookOrder(canon)
    .filter((b) => found.has(b.id))
    .map((b) => ({ book: b.id, days: found.get(b.id)! }));
}

const normal = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.,;!?]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Months whose name starts with the word (at least three letters: "mar", "sept"). */
function monthsFor(word: string): number[] {
  if (word.length < 3) return [];
  return MONTH_NAMES.map((n, i) => (n.toLowerCase().startsWith(word) ? i + 1 : 0)).filter(Boolean);
}

/** "March 5", "5 March", "mar 5th": the date in the plan year. */
function dateHits(q: string, year: number): DayHit[] {
  const m = q.match(/^([a-z]+) (\d{1,2})(?:st|nd|rd|th)?$/) ?? q.match(/^(\d{1,2})(?:st|nd|rd|th)? (?:of )?([a-z]+)$/);
  if (m) {
    const [word, day] = /^\d/.test(m[1]) ? [m[2], Number(m[1])] : [m[1], Number(m[2])];
    return monthsFor(word)
      .map((month) => makeKey(year, month, day))
      .filter((k) => dayPlanFor(k))
      .map((key) => ({ key }));
  }
  // A month on its own: all its days.
  if (/^[a-z]+$/.test(q)) return monthsFor(q).flatMap((month) => monthDays(year, month).filter((k) => dayPlanFor(k)).map((key) => ({ key })));
  return [];
}

/** Books whose name or short name starts with the words typed ("gen", "1 cor", "song", "ps"). */
export function matchBooks(q: string, canon: Canon): string[] {
  const word = normal(q).replace(/^(\d) ?/, '$1 ');
  if (word.replace(/\W/g, '').length < 2) return [];
  return bookOrder(canon)
    .filter((b) => {
      const names = [b.name, b.abbr, b.id, b.name.replace(/s$/, '')].map(normal);
      return names.some((n) => n.startsWith(word) || n.replace(/ /g, '').startsWith(word.replace(/ /g, '')));
    })
    .map((b) => b.id);
}

/** "Romans 8", "ps 23", "Exodus", "1 Cor 13:4": the days that read that book (and chapter). */
function passageHits(q: string, year: number, canon: Canon): DayHit[] {
  const m = q.match(/^(\d? ?[a-z][a-z ]*?) ?(\d+)?(?::\d+(?:-\d+)?)?$/);
  if (!m) return [];
  const books = new Set(matchBooks(m[1], canon).map((b) => editionFor(b, canon)));
  if (!books.size) return [];
  const chapter = m[2] ? Number(m[2]) : null;
  const hits: DayHit[] = [];
  for (const key of yearDays(year)) {
    for (const reading of readingsFor(dayPlanFor(key)!, canon)) {
      if (!books.has(reading.book)) continue;
      if (chapter != null && (chapter < reading.from || chapter > reading.to)) continue;
      hits.push({ key, reading });
      break;
    }
  }
  return hits;
}

/** Days whose title, summary or key passage note mention every word typed ("burning bush", "Ruth"). */
function textHits(q: string, year: number, canon: Canon): DayHit[] {
  const words = q.split(' ').filter((w) => w.length >= 2);
  if (!words.length || q.length < 3) return [];
  return yearDays(year)
    .filter((key) => {
      const plan = dayPlanFor(key)!;
      const text = normal([plan.title, ...daySummary(plan, canon), plan.keyNote].join(' '));
      return words.every((w) => new RegExp(`\\b${w.replace(/[^a-z0-9']/g, '')}`).test(text));
    })
    .map((key) => ({ key }));
}

/** Days matching a search: dates first, then passages, then words in the day's title and summary. */
export function searchDays(query: string, year: number, canon: Canon, limit = 60): DayHit[] {
  const q = normal(query);
  if (!q) return [];
  const seen = new Set<DayKey>();
  const out: DayHit[] = [];
  for (const hit of [...dateHits(q, year), ...passageHits(q, year, canon), ...textHits(q, year, canon)]) {
    if (seen.has(hit.key)) continue;
    seen.add(hit.key);
    out.push(hit);
    if (out.length >= limit) break;
  }
  return out;
}
