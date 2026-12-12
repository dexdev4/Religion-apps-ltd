package com.religionapps.scriptureyear;

import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.Collections;
import java.util.Set;

/**
 * When the daily reminder goes off, and what kind it is. Pure logic, no Android calls, so it can be unit-tested.
 *
 * <ul>
 *   <li>At most one reminder a day, at the time the reader chose, and none on a day they have already read.</li>
 *   <li>None on rest days (dates with no reading) and none before the plan starts.</li>
 *   <li>Nothing between 9:30 PM and 7 AM, unless the reader chose a time in that window.</li>
 *   <li>After 2 missed days it becomes a gentle catch-up nudge (if those are on), after a week it drops to
 *       weekly, and after 30 missed days it stops until the reader reads again.</li>
 * </ul>
 */
public final class ReminderPlan {
    public enum Kind { NONE, DAILY, CATCH_UP, WEEKLY }

    static final LocalTime QUIET_START = LocalTime.of(21, 30);
    static final LocalTime QUIET_END = LocalTime.of(7, 0);
    /** A reminder delivered later than this (phone off, deep sleep) is dropped rather than shown late. */
    static final Duration LATE_LIMIT = Duration.ofHours(2);
    static final int CATCH_UP_AFTER = 2;
    static final int WEEKLY_AFTER = 7;
    static final int STOP_AFTER = 30;

    final boolean enabled;
    final LocalTime time;
    final boolean catchUp;
    /** The last date the reader finished a session, or null. */
    final LocalDate lastRead;
    /** When reminders were turned on; missed days are not counted from before this. */
    final LocalDate enabledOn;
    /** The first day of the plan, or null when every day is open (preview). */
    final LocalDate startsOn;
    final LocalDate lastNotified;
    final Set<LocalDate> restDays;

    public ReminderPlan(boolean enabled, LocalTime time, boolean catchUp, LocalDate lastRead, LocalDate enabledOn,
            LocalDate startsOn, LocalDate lastNotified, Set<LocalDate> restDays) {
        this.enabled = enabled;
        this.time = time;
        this.catchUp = catchUp;
        this.lastRead = lastRead;
        this.enabledOn = enabledOn;
        this.startsOn = startsOn;
        this.lastNotified = lastNotified;
        this.restDays = restDays == null ? Collections.<LocalDate>emptySet() : restDays;
    }

    public static boolean inQuietHours(LocalTime t) {
        return !t.isBefore(QUIET_START) || t.isBefore(QUIET_END);
    }

    /** Days without a finished session before {@code date}, not counting rest days or days before reminders began. */
    int missedDays(LocalDate date) {
        LocalDate anchor = lastRead;
        LocalDate floor = enabledOn == null ? null : enabledOn.minusDays(1);
        if (startsOn != null && (floor == null || startsOn.minusDays(1).isAfter(floor))) floor = startsOn.minusDays(1);
        if (anchor == null || (floor != null && floor.isAfter(anchor))) anchor = floor;
        if (anchor == null) return 0;
        int missed = 0;
        for (LocalDate d = anchor.plusDays(1); d.isBefore(date); d = d.plusDays(1)) {
            if (!restDays.contains(d)) missed++;
        }
        return missed;
    }

    public Kind kindFor(LocalDate date) {
        if (!enabled || time == null) return Kind.NONE;
        if (startsOn != null && date.isBefore(startsOn)) return Kind.NONE;
        if (restDays.contains(date)) return Kind.NONE;
        if (lastRead != null && !lastRead.isBefore(date)) return Kind.NONE;
        if (date.equals(lastNotified)) return Kind.NONE;
        int missed = missedDays(date);
        if (missed >= STOP_AFTER) return Kind.NONE;
        if (missed >= WEEKLY_AFTER) return (missed - WEEKLY_AFTER) % 7 == 0 ? Kind.WEEKLY : Kind.NONE;
        if (missed >= CATCH_UP_AFTER) return catchUp ? Kind.CATCH_UP : Kind.DAILY;
        return Kind.DAILY;
    }

    /** The next time after {@code now} a reminder is due, or null if none is (reminders off or stopped). */
    public LocalDateTime nextFire(LocalDateTime now) {
        if (!enabled || time == null) return null;
        LocalDate today = now.toLocalDate();
        for (int i = 0; i <= STOP_AFTER + 7; i++) {
            LocalDate d = today.plusDays(i);
            LocalDateTime at = d.atTime(time);
            if (at.isAfter(now) && kindFor(d) != Kind.NONE) return at;
        }
        return null;
    }

    /** Whether a reminder due at {@code due} may still be shown at {@code now}. */
    public boolean deliverable(LocalDateTime due, LocalDateTime now) {
        if (Duration.between(due, now).compareTo(LATE_LIMIT) > 0) return false;
        return inQuietHours(time) || !inQuietHours(now.toLocalTime());
    }
}
