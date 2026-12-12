// Daily reminders (Android app only). The schedule itself lives in the app
// (android/.../ReminderPlan.java): at most one a day at the reader's time, none on days already read,
// nothing between 9:30 PM and 7 AM unless they chose that window, a gentle catch-up nudge after 2 missed days,
// weekly after a week, and none after 30 missed days.

import { addDays, toKey, type DayKey } from './dates';
import { LAUNCH, isRestDay } from './plan';

// Open choices for Dexter. These are provisional values, not decisions.
/** The time suggested when a reader first turns reminders on. */
export const DEFAULT_REMINDER_TIME = '08:00';
/** Whether gentle catch-up nudges start on. */
export const CATCH_UP_NUDGES_DEFAULT = true;

export interface ReminderSettings {
  enabled: boolean;
  /** "HH:MM", 24-hour, local time. */
  time: string;
  catchUp: boolean;
  /** The real date reminders were last turned on; missed days are not counted before it. */
  enabledOn: DayKey | null;
}

export const defaultReminder: ReminderSettings = {
  enabled: false,
  time: DEFAULT_REMINDER_TIME,
  catchUp: CATCH_UP_NUDGES_DEFAULT,
  enabledOn: null,
};

/** Reminders use the real date, not the testing date override. */
export function realToday(): DayKey {
  return toKey(new Date());
}

/** What the app needs to schedule reminders, as sent to ScriptureYearApp.setReminder. */
export function reminderPayload(r: ReminderSettings, activity: Record<DayKey, true>, preview: boolean): string {
  const today = realToday();
  const read = Object.keys(activity).filter((d) => d <= today).sort();
  const restDays: DayKey[] = [];
  for (let i = 0; i < 400; i++) {
    const d = addDays(today, i);
    if (isRestDay(d)) restDays.push(d);
  }
  return JSON.stringify({
    enabled: r.enabled,
    time: r.time,
    catchUp: r.catchUp,
    lastRead: read.length ? read[read.length - 1] : null,
    enabledOn: r.enabledOn,
    // With preview on, every day is open, so reminders can run before the plan starts.
    startsOn: preview ? null : LAUNCH,
    restDays,
  });
}

/** "08:00" -> "8:00 AM", in the reader's locale. */
export function formatTime(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}
