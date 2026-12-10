// Which month the app is centred on right now.

import { daysInMonth, makeKey, parts, type DayKey } from './dates';
import { LAUNCH, dayPlanFor, isWritten, previewMonth, previewYear } from './plan';

export interface Focus {
  year: number;
  month: number;
  /** True when showing a month early (before launch, or before its content date). */
  early: boolean;
}

export function focusFor(today: DayKey, preview: boolean): Focus | null {
  const { year, month } = parts(today);
  if (today >= LAUNCH && isWritten(month)) return { year, month, early: false };
  if (preview) {
    const m = previewMonth();
    return { year: previewYear(today, m), month: m, early: true };
  }
  return null;
}

/** The plan day to put front and centre: today, or in an early preview the first unfinished day. */
export function featuredDay(focus: Focus, today: DayKey, done: Record<string, unknown>): DayKey | null {
  if (!focus.early) return dayPlanFor(today) ? today : null;
  const n = daysInMonth(focus.year, focus.month);
  for (let d = 1; d <= n; d++) {
    const key = makeKey(focus.year, focus.month, d);
    if (!done[key] && dayPlanFor(key)) return key;
  }
  return null;
}
