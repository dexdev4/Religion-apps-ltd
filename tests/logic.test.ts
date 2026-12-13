import { describe, expect, it } from 'vitest';
import { expandRef, formatRef, parseRef, refExists } from '../src/lib/bible';
import { addDays, diffDays } from '../src/lib/dates';
import { allowedMistakes, hiddenIndices, memoryLevel, recordRecall, startMemory, tokenize } from '../src/lib/memory';
import { dayQuestions, daySummary, dayState, hiddenQuestionIds, isRestDay, planDays, previousOpenMonth, readingsFor, reviewOpen, tierFor } from '../src/lib/plan';
import { dueCards, reviewCard } from '../src/lib/srs';
import { bestStreak, currentStreak } from '../src/lib/streak';
import { getMonth } from '../src/content/months';

describe('references', () => {
  it('parses and formats', () => {
    expect(parseRef('GEN 1:1-3')).toEqual({ book: 'GEN', chapter: 1, verse: 1, endVerse: 3 });
    expect(formatRef('GEN 1:1-3')).toBe('Genesis 1:1–3');
    expect(formatRef('1SA 16:23')).toBe('1 Samuel 16:23');
    expect(formatRef('GEN 39:20-40:8')).toBe('Genesis 39:20–40:8');
    expect(expandRef('GEN 39:22-40:2')).toEqual([[39, 22], [39, 23], [40, 1], [40, 2]]);
  });
  it('checks existence', () => {
    expect(refExists('GEN 50:26')).toBe(true);
    expect(refExists('GEN 50:27')).toBe(false);
    expect(refExists('GEN 51:1')).toBe(false);
    expect(refExists('XYZ 1:1')).toBe(false);
  });
});

describe('dates', () => {
  it('adds days across months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(diffDays('2027-01-01', '2027-02-01')).toBe(31);
  });
});

describe('spaced repetition', () => {
  it('spaces correct answers out and brings wrong ones back tomorrow', () => {
    const a = reviewCard(undefined, true, '2027-01-01');
    expect(a.due).toBe('2027-01-07');
    const b = reviewCard(a, true, '2027-01-07');
    expect(b.interval).toBe(16);
    const c = reviewCard(b, false, '2027-01-23');
    expect(c.due).toBe('2027-01-24');
    expect(c.lapses).toBe(1);
  });
  it('puts missed questions first and skips ones answered today', () => {
    const cards = {
      a: { ...reviewCard(undefined, true, '2027-01-01'), due: '2027-01-05' },
      b: reviewCard(undefined, false, '2027-01-08'),
      c: reviewCard(undefined, false, '2027-01-10'),
    };
    expect(dueCards(cards, '2027-01-10', 5)).toEqual(['b', 'a']);
  });
});

describe('memory practice', () => {
  it('tokenizes with first letters', () => {
    const t = tokenize('“Don’t be afraid. Stand still—');
    expect(t.map((x) => x.key)).toEqual(['d', 'b', 'a', 's', 's']);
  });
  it('hides a stable share of words', () => {
    const t = tokenize('In the beginning, God created the heavens and the earth.');
    const h1 = hiddenIndices(t, 0.34, 'x');
    expect(h1.size).toBe(Math.round(10 * 0.34));
    expect([...hiddenIndices(t, 0.34, 'x')]).toEqual([...h1]);
    expect(hiddenIndices(t, 1, 'x').size).toBe(10);
    expect(allowedMistakes(10)).toBe(1);
    expect(allowedMistakes(40)).toBe(4);
  });
  it('moves from learning to review and grows the gap', () => {
    let s = startMemory('2027-01-01');
    expect(memoryLevel(s)).toBe('learning');
    s = recordRecall(s, true, '2027-01-01');
    expect(s.due).toBe('2027-01-02');
    s = recordRecall(s, true, '2027-01-02');
    expect(s.due).toBe('2027-01-05');
    s = recordRecall(s, false, '2027-01-05');
    expect(s.due).toBe('2027-01-06');
    expect(s.lapses).toBe(1);
  });
});

describe('streaks', () => {
  const set = (...days: string[]) => new Set(days);
  it('counts consecutive days and forgives one miss a month', () => {
    expect(currentStreak(set('2027-01-01', '2027-01-02', '2027-01-03'), '2027-01-03')).toBe(3);
    expect(currentStreak(set('2027-01-01', '2027-01-02'), '2027-01-03')).toBe(2); // today not done yet
    expect(currentStreak(set('2027-01-01', '2027-01-02', '2027-01-04', '2027-01-05'), '2027-01-05')).toBe(4);
    // A second miss in the same month ends the streak.
    expect(currentStreak(set('2027-01-01', '2027-01-03', '2027-01-05'), '2027-01-05')).toBe(2);
    // Each month has its own grace day.
    expect(currentStreak(set('2027-01-30', '2027-02-01', '2027-02-03'), '2027-02-03')).toBe(3);
    expect(currentStreak(set('2027-01-01', '2027-01-05'), '2027-01-05')).toBe(1);
    expect(currentStreak(set('2027-01-01'), '2027-01-10')).toBe(0);
  });
  it('tracks the best streak', () => {
    expect(bestStreak(set('2027-01-01', '2027-01-02', '2027-01-03', '2027-01-10'), '2027-01-10')).toBe(3);
    expect(bestStreak(set('2027-01-01', '2027-01-03', '2027-01-04', '2027-01-06'), '2027-01-06')).toBe(3);
  });
  it('passes over rest days without using a grace day', () => {
    // February 2028 has a 29th with no reading. One other February day, the 25th, is missed.
    const active = set('2028-02-20', '2028-02-21', '2028-02-22', '2028-02-23', '2028-02-24', '2028-02-26', '2028-02-27', '2028-02-28', '2028-03-01');
    expect(currentStreak(active, '2028-03-01', isRestDay)).toBe(9);
    expect(currentStreak(active, '2028-03-01')).toBe(4); // counted as a miss, the 29th uses up February's grace day
    expect(bestStreak(active, '2028-03-01', isRestDay)).toBe(9);
  });
});

describe('last month while it stays open', () => {
  it('is last month until this month ends, never before the plan starts or in preview', () => {
    expect(previousOpenMonth('2027-02-10', false)).toEqual({ year: 2027, month: 1 });
    expect(previousOpenMonth('2027-02-28', false)).toEqual({ year: 2027, month: 1 });
    expect(previousOpenMonth('2028-01-15', false)).toEqual({ year: 2027, month: 12 });
    expect(previousOpenMonth('2027-01-20', false)).toBeNull(); // December 2026 is before the plan
    expect(previousOpenMonth('2027-02-10', true)).toBeNull();
    // Its days and review are open until the end of this month.
    expect(dayState('2027-01-05', '2027-02-28', false, false)).toBe('open');
    expect(dayState('2027-01-05', '2027-03-01', false, false)).toBe('missed');
    expect(reviewOpen(2027, 1, '2027-02-28', false)).toBe(true);
    expect(reviewOpen(2027, 1, '2027-03-01', false)).toBe(false);
  });
});

describe('plan', () => {
  it('opens days on their date and keeps them open through the next month', () => {
    expect(dayState('2027-01-05', '2027-01-04', false, false)).toBe('upcoming');
    expect(dayState('2027-01-05', '2027-01-05', false, false)).toBe('today');
    expect(dayState('2027-01-05', '2027-02-20', false, false)).toBe('open');
    expect(dayState('2027-01-05', '2027-03-01', false, false)).toBe('missed');
    expect(dayState('2027-01-05', '2026-12-10', false, true)).toBe('open');
  });
  it('marks a day unwritten if its month has no content, and does not treat it as a rest day', () => {
    // Every month is written now, so empty one for the test.
    const dec = getMonth(12);
    const saved = dec.days;
    dec.days = undefined;
    try {
      expect(dayState('2027-12-05', '2027-12-05', false, false)).toBe('unwritten');
      expect(isRestDay('2027-12-05')).toBe(false);
    } finally {
      dec.days = saved;
    }
    expect(dayState('2027-12-05', '2027-12-05', false, false)).toBe('today');
  });
  it('treats February 29 as a rest day and counts only written days', () => {
    expect(dayState('2028-02-29', '2028-02-29', false, false)).toBe('rest');
    expect(isRestDay('2028-02-29')).toBe(true);
    expect(isRestDay('2028-02-28')).toBe(false);
    expect(planDays(2028, 2)).toHaveLength(28);
    expect(planDays(2027, 1)).toHaveLength(31);
  });
  it('opens the month review at the end of the month', () => {
    expect(reviewOpen(2027, 1, '2027-01-28', false)).toBe(false);
    expect(reviewOpen(2027, 1, '2027-01-29', false)).toBe(true);
    expect(reviewOpen(2027, 1, '2027-02-28', false)).toBe(true);
    expect(reviewOpen(2027, 1, '2027-03-01', false)).toBe(false);
  });
  it('awards tiers', () => {
    expect(tierFor(100)).toBe('gold');
    expect(tierFor(85)).toBe('silver');
    expect(tierFor(60)).toBe('bronze');
    expect(tierFor(59)).toBe(null);
  });
  it('filters Catholic-only books and swaps editions', () => {
    const june = getMonth(6);
    expect(readingsFor(june, 'protestant').map((r) => r.book)).toEqual(['2KI', '1CH', '2CH']);
    expect(readingsFor(june, 'catholic').map((r) => r.book)).toContain('TOB');
    const nov = getMonth(11);
    const dag = readingsFor(nov, 'catholic').find((r) => r.book === 'DAG')!;
    expect(dag.to).toBe(14);
    expect(readingsFor(nov, 'protestant').find((r) => r.book === 'DAN')!.to).toBe(12);
  });
  it('shows a Tobit day\'s extra reading, paragraph and questions to Catholic readers only', () => {
    const d = getMonth(6).days!.find((x) => x.day === 8)!;
    expect(readingsFor(d, 'protestant').map((r) => r.book)).toEqual(['2KI']);
    expect(readingsFor(d, 'catholic').map((r) => r.book)).toEqual(['2KI', 'TOB']);
    expect(dayQuestions(d, 'protestant')).toHaveLength(5);
    expect(dayQuestions(d, 'catholic')).toHaveLength(7);
    expect(daySummary(d, 'protestant')).toHaveLength(d.summary.length);
    expect(daySummary(d, 'catholic')).toHaveLength(d.summary.length + 1);
    const hidden = hiddenQuestionIds('protestant');
    expect(hidden.has(d.questions[6].id)).toBe(true);
    expect(hidden.has(d.questions[0].id)).toBe(false);
    expect(hiddenQuestionIds('catholic').size).toBe(0);
  });
});
