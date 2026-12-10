// Streaks count consecutive days with a finished daily session.
// Up to two missed days in each calendar month are forgiven. Today does not break a
// streak until it is over. Rest days (dates with no reading, like 29 February) are
// passed over: they neither add to a streak nor use up a grace day.

import { addDays, monthKey, type DayKey } from './dates';

export const GRACE_DAYS_PER_MONTH = 2;

type IsRest = (d: DayKey) => boolean;
const noRest: IsRest = () => false;

export function currentStreak(active: Set<DayKey>, today: DayKey, isRest: IsRest = noRest): number {
  if (active.size === 0) return 0;
  const earliest = [...active].sort()[0];
  let d = active.has(today) ? today : addDays(today, -1);
  let streak = 0;
  const misses: Record<string, number> = {};
  while (d >= earliest) {
    if (active.has(d)) {
      streak++;
    } else if (!isRest(d)) {
      const m = monthKey(d);
      if ((misses[m] ?? 0) >= GRACE_DAYS_PER_MONTH) break;
      misses[m] = (misses[m] ?? 0) + 1;
    }
    d = addDays(d, -1);
  }
  return streak;
}

export function bestStreak(active: Set<DayKey>, today: DayKey, isRest: IsRest = noRest): number {
  if (active.size === 0) return 0;
  const days = [...active].sort();
  let best = 0;
  let run = 0;
  let misses: Record<string, number> = {};
  let d = days[0];
  while (d <= today) {
    if (active.has(d)) {
      run++;
      best = Math.max(best, run);
    } else if (!isRest(d)) {
      const m = monthKey(d);
      if ((misses[m] ?? 0) < GRACE_DAYS_PER_MONTH && d < today) {
        misses[m] = (misses[m] ?? 0) + 1;
      } else if (d < today) {
        run = 0;
        misses = {};
      }
    }
    d = addDays(d, 1);
  }
  return best;
}
