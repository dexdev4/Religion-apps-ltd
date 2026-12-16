import { describe, expect, it } from 'vitest';
import { daysByBook, matchBooks, planYear, searchDays, yearDays } from '../src/lib/calendar';
import { dayPlanFor, readingsFor } from '../src/lib/plan';

describe('the year calendar', () => {
  it('shows the first plan year before launch, then the current year', () => {
    expect(planYear('2026-12-16')).toBe(2027);
    expect(planYear('2027-05-01')).toBe(2027);
    expect(planYear('2028-02-29')).toBe(2028);
  });

  it('lists a session for every day of the year', () => {
    expect(yearDays(2027)).toHaveLength(365);
    // February 29 is a rest day with no session.
    expect(yearDays(2028)).toHaveLength(365);
  });

  it('finds a day by date in several spellings', () => {
    for (const q of ['March 5', 'mar 5th', '5 March', '5th of march']) {
      expect(searchDays(q, 2027, 'catholic')[0]?.key).toBe('2027-03-05');
    }
    expect(searchDays('February 30', 2027, 'catholic')).toEqual([]);
    expect(searchDays('june', 2027, 'catholic').filter((h) => h.key.startsWith('2027-06'))).toHaveLength(30);
  });

  it('finds the days that read a book or chapter', () => {
    const psalm = searchDays('Psalm 23', 2027, 'protestant');
    expect(psalm.length).toBeGreaterThan(0);
    const r = psalm[0].reading!;
    expect(r.book).toBe('PSA');
    expect(r.from).toBeLessThanOrEqual(23);
    expect(r.to).toBeGreaterThanOrEqual(23);
    const cor = searchDays('1 cor 13:4', 2027, 'protestant')[0];
    expect(cor.reading).toMatchObject({ book: '1CO' });
    const exodus = searchDays('Exodus', 2027, 'catholic').filter((h) => h.reading);
    expect(exodus.length).toBeGreaterThan(5);
    expect(exodus.every((h) => h.reading!.book === 'EXO')).toBe(true);
  });

  it("keeps to the reader's Bible: Tobit is found only in the Catholic one", () => {
    expect(matchBooks('tob', 'catholic')).toEqual(['TOB']);
    expect(matchBooks('tob', 'protestant')).toEqual([]);
    expect(searchDays('Tobit 1', 2027, 'catholic').length).toBeGreaterThan(0);
    expect(searchDays('Tobit 1', 2027, 'protestant').filter((h) => h.reading)).toEqual([]);
  });

  it('matches short book names', () => {
    expect(matchBooks('gen', 'catholic')).toEqual(['GEN']);
    expect(matchBooks('1 cor', 'catholic')).toEqual(['1CO']);
    expect(matchBooks('1cor', 'catholic')).toEqual(['1CO']);
    expect(matchBooks('psalm', 'catholic')).toEqual(['PSA']);
  });

  it('finds days by what they are about', () => {
    const hits = searchDays('burning bush', 2027, 'catholic');
    expect(hits.length).toBeGreaterThan(0);
    const plan = dayPlanFor(hits[0].key)!;
    expect(readingsFor(plan, 'catholic')[0].book).toBe('EXO');
    expect(searchDays('', 2027, 'catholic')).toEqual([]);
    expect(searchDays('zzqx', 2027, 'catholic')).toEqual([]);
  });

  it('groups the days by book in Bible order, covering every reading', () => {
    const books = daysByBook(2027, 'protestant');
    expect(books[0].book).toBe('GEN');
    expect(books.at(-1)!.book).toBe('REV');
    const total = books.reduce((n, b) => n + b.days.length, 0);
    const expected = yearDays(2027).reduce((n, k) => n + readingsFor(dayPlanFor(k)!, 'protestant').length, 0);
    expect(total).toBe(expected);
  });
});
