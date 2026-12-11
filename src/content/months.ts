import type { MonthPlan, Reading } from './types';
import { JANUARY_DAYS, JANUARY_VERSES } from './january';
import { FEBRUARY_DAYS, FEBRUARY_VERSES } from './february';
import { MARCH_DAYS, MARCH_VERSES } from './march';
import { APRIL_DAYS, APRIL_VERSES } from './april';
import { MAY_DAYS, MAY_VERSES } from './may';
import { JUNE_DAYS, JUNE_VERSES } from './june';
import { JULY_DAYS, JULY_VERSES } from './july';
import { AUGUST_DAYS, AUGUST_VERSES } from './august';
import { SEPTEMBER_DAYS, SEPTEMBER_VERSES } from './september';
import { OCTOBER_DAYS, OCTOBER_VERSES } from './october';
import { NOVEMBER_DAYS, NOVEMBER_VERSES } from './november';
import { DECEMBER_DAYS, DECEMBER_VERSES } from './december';

const r = (book: string, from: number, to: number): Reading => ({ book, from, to });

// The yearly plan. Every reader is on the same month; the plan repeats each year.
// Months are balanced by reading length rather than chapter count, and the Gospels
// fall at Easter and Christmas. Books found only in Catholic Bibles are listed where
// they fit and are skipped for Protestant readers. Esther and Daniel use the longer
// Catholic editions for Catholic readers. Daily splits for later months are worked out
// as each month is written.
export const MONTHS: MonthPlan[] = [
  {
    month: 1,
    title: 'Genesis & Exodus',
    theme: 'Beginnings and deliverance',
    readings: [r('GEN', 1, 50), r('EXO', 1, 40)],
    days: JANUARY_DAYS,
    memoryVerses: JANUARY_VERSES,
    artifactId: 'tablets',
  },
  {
    month: 2,
    title: 'Leviticus & Numbers',
    theme: 'A holy people in the wilderness',
    readings: [r('LEV', 1, 27), r('NUM', 1, 36)],
    days: FEBRUARY_DAYS,
    memoryVerses: FEBRUARY_VERSES,
    artifactId: 'lampstand',
  },
  {
    month: 3,
    title: 'Deuteronomy to Ruth',
    theme: 'Into the promised land',
    readings: [r('DEU', 1, 34), r('JOS', 1, 24), r('JDG', 1, 21), r('RUT', 1, 4)],
    days: MARCH_DAYS,
    memoryVerses: MARCH_VERSES,
    artifactId: 'shofar',
  },
  {
    month: 4,
    title: 'John, Acts & Romans',
    theme: 'The risen Lord and the early Church',
    readings: [r('JHN', 1, 21), r('ACT', 1, 28), r('ROM', 1, 16)],
    days: APRIL_DAYS,
    memoryVerses: APRIL_VERSES,
    artifactId: 'alabaster',
  },
  {
    month: 5,
    title: '1 Samuel to 1 Kings',
    theme: 'Prophets and kings',
    readings: [r('1SA', 1, 31), r('2SA', 1, 24), r('1KI', 1, 22)],
    days: MAY_DAYS,
    memoryVerses: MAY_VERSES,
    artifactId: 'harp',
  },
  {
    month: 6,
    title: '2 Kings to 2 Chronicles',
    theme: 'A kingdom divided and exiled',
    readings: [r('2KI', 1, 25), r('1CH', 1, 29), r('2CH', 1, 36), r('TOB', 1, 14), r('JDT', 1, 16)],
    days: JUNE_DAYS,
    memoryVerses: JUNE_VERSES,
    artifactId: 'crown',
  },
  {
    month: 7,
    title: 'Ezra to Job',
    theme: 'Return, rebuilding and suffering',
    readings: [
      r('EZR', 1, 10), r('NEH', 1, 13), r('EST', 1, 10), r('1MA', 1, 16), r('2MA', 1, 15),
      r('JOB', 1, 42), r('PSA', 1, 41),
    ],
    days: JULY_DAYS,
    memoryVerses: JULY_VERSES,
    artifactId: 'scroll',
  },
  {
    month: 8,
    title: 'Psalms & Proverbs',
    theme: 'Prayer and wisdom',
    readings: [r('PSA', 42, 150), r('PRO', 1, 31), r('WIS', 1, 19)],
    artifactId: 'censer',
    days: AUGUST_DAYS,
    memoryVerses: AUGUST_VERSES,
  },
  {
    month: 9,
    title: '1 Corinthians to Revelation',
    theme: 'Letters to the churches',
    readings: [
      r('1CO', 1, 16), r('2CO', 1, 13), r('GAL', 1, 6), r('EPH', 1, 6), r('PHP', 1, 4), r('COL', 1, 4),
      r('1TH', 1, 5), r('2TH', 1, 3), r('1TI', 1, 6), r('2TI', 1, 4), r('TIT', 1, 3), r('PHM', 1, 1),
      r('HEB', 1, 13), r('JAS', 1, 5), r('1PE', 1, 5), r('2PE', 1, 3), r('1JN', 1, 5), r('2JN', 1, 1),
      r('3JN', 1, 1), r('JUD', 1, 1), r('REV', 1, 22),
    ],
    artifactId: 'anchor',
    days: SEPTEMBER_DAYS,
    memoryVerses: SEPTEMBER_VERSES,
  },
  {
    month: 10,
    title: 'Ecclesiastes to Jeremiah',
    theme: 'Wisdom and the prophets',
    readings: [r('ECC', 1, 12), r('SNG', 1, 8), r('SIR', 1, 51), r('ISA', 1, 66), r('JER', 1, 52)],
    artifactId: 'vessel',
    days: OCTOBER_DAYS,
    memoryVerses: OCTOBER_VERSES,
  },
  {
    month: 11,
    title: 'Lamentations to Malachi',
    theme: 'Exile, visions and hope',
    readings: [
      r('LAM', 1, 5), r('BAR', 1, 6), r('EZK', 1, 48), r('DAN', 1, 12), r('HOS', 1, 14), r('JOL', 1, 3),
      r('AMO', 1, 9), r('OBA', 1, 1), r('JON', 1, 4), r('MIC', 1, 7), r('NAM', 1, 3), r('HAB', 1, 3),
      r('ZEP', 1, 3), r('HAG', 1, 2), r('ZEC', 1, 14), r('MAL', 1, 4),
    ],
    artifactId: 'plumbline',
    days: NOVEMBER_DAYS,
    memoryVerses: NOVEMBER_VERSES,
  },
  {
    month: 12,
    title: 'Matthew, Mark & Luke',
    theme: 'The coming of the Messiah',
    readings: [r('MAT', 1, 28), r('MRK', 1, 16), r('LUK', 1, 24)],
    days: DECEMBER_DAYS,
    memoryVerses: DECEMBER_VERSES,
    artifactId: 'magi',
  },
];

export function getMonth(month: number): MonthPlan {
  return MONTHS[month - 1];
}
