// Spaced repetition for quiz questions.
// A question answered correctly comes back after about a week, then about two weeks,
// then at growing gaps. A wrong answer brings it back the next day.

import { addDays, type DayKey } from './dates';

export interface CardState {
  due: DayKey;
  interval: number;
  ease: number;
  reps: number;
  lapses: number;
  last: DayKey;
  lastCorrect: boolean;
}

export function reviewCard(card: CardState | undefined, correct: boolean, today: DayKey): CardState {
  const prev = card ?? { due: today, interval: 0, ease: 2.5, reps: 0, lapses: 0, last: today, lastCorrect: true };
  let { interval, ease, reps, lapses } = prev;
  if (correct) {
    reps += 1;
    if (reps === 1) interval = 6;
    else if (reps === 2) interval = 16;
    else interval = Math.round(interval * ease);
    ease = Math.min(3, ease + 0.05);
  } else {
    lapses += 1;
    reps = 0;
    interval = 1;
    ease = Math.max(1.3, ease - 0.2);
  }
  return { due: addDays(today, interval), interval, ease, reps, lapses, last: today, lastCorrect: correct };
}

/**
 * Questions due for review today, most important first: ones you got wrong,
 * then the most overdue. Questions already answered today are skipped.
 */
export function dueCards(
  cards: Record<string, CardState>,
  today: DayKey,
  limit: number,
  exclude: Set<string> = new Set(),
): string[] {
  return Object.entries(cards)
    .filter(([id, c]) => c.due <= today && c.last !== today && !exclude.has(id))
    .sort(([, a], [, b]) => {
      if (a.lastCorrect !== b.lastCorrect) return a.lastCorrect ? 1 : -1;
      return a.due < b.due ? -1 : a.due > b.due ? 1 : 0;
    })
    .slice(0, limit)
    .map(([id]) => id);
}
