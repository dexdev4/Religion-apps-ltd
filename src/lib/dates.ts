// Calendar helpers. Days are identified by local-date keys: "YYYY-MM-DD".

export type DayKey = string;

const pad = (n: number) => String(n).padStart(2, '0');

export function toKey(d: Date): DayKey {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromKey(key: DayKey): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function makeKey(year: number, month: number, day: number): DayKey {
  return `${year}-${pad(month)}-${pad(day)}`;
}

export function parts(key: DayKey): { year: number; month: number; day: number } {
  const [year, month, day] = key.split('-').map(Number);
  return { year, month, day };
}

export function addDays(key: DayKey, n: number): DayKey {
  const d = fromKey(key);
  d.setDate(d.getDate() + n);
  return toKey(d);
}

/** Whole days from a to b (positive when b is later). */
export function diffDays(a: DayKey, b: DayKey): number {
  const ms = fromKey(b).getTime() - fromKey(a).getTime();
  return Math.round(ms / 86_400_000);
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function monthKey(key: DayKey): string {
  return key.slice(0, 7);
}

/** First day of the month after the given one. */
export function nextMonthStart(year: number, month: number): DayKey {
  return month === 12 ? makeKey(year + 1, 1, 1) : makeKey(year, month + 1, 1);
}

export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function monthName(month: number): string {
  return MONTH_NAMES[month - 1];
}

export function formatLong(key: DayKey): string {
  const d = fromKey(key);
  return d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}

export function formatShort(key: DayKey): string {
  const d = fromKey(key);
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

// "Today" can be simulated from Settings (for previewing) or with ?date=YYYY-MM-DD.
let override: DayKey | null = null;

export function setDateOverride(key: DayKey | null) {
  override = key && /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : null;
}

export function todayKey(): DayKey {
  return override ?? toKey(new Date());
}
