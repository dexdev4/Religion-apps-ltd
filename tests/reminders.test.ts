import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultReminder, reminderPayload } from '../src/lib/reminders';

describe('reminder payload', () => {
  afterEach(() => vi.useRealTimers());

  it('starts off, and sends the last real reading day', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 2, 10, 12, 0));
    expect(defaultReminder.enabled).toBe(false);
    const p = JSON.parse(
      reminderPayload(
        { ...defaultReminder, enabled: true, enabledOn: '2027-03-01' },
        { '2027-03-08': true, '2027-03-09': true, '2027-03-12': true },
        false,
      ),
    );
    expect(p.enabled).toBe(true);
    // A day after today (from a testing date override) is not counted as read.
    expect(p.lastRead).toBe('2027-03-09');
    expect(p.enabledOn).toBe('2027-03-01');
    expect(p.startsOn).toBe('2027-01-01');
  });

  it('allows preview before the start', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 12, 9, 0));
    const p = JSON.parse(reminderPayload(defaultReminder, {}, true));
    expect(p.lastRead).toBeNull();
    expect(p.startsOn).toBeNull();
  });

  it('lists the rest days ahead', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2028, 0, 20, 9, 0));
    const p = JSON.parse(reminderPayload(defaultReminder, {}, false));
    expect(p.restDays).toEqual(['2028-02-29']);
  });
});
