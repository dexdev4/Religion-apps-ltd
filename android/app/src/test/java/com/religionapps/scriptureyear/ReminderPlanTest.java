package com.religionapps.scriptureyear;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import com.religionapps.scriptureyear.ReminderPlan.Kind;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;

import org.junit.Test;

public class ReminderPlanTest {
    private static final LocalDate START = LocalDate.of(2027, 1, 1);
    private static final LocalTime EIGHT = LocalTime.of(8, 0);

    private static ReminderPlan plan(LocalDate lastRead, boolean catchUp) {
        return new ReminderPlan(true, EIGHT, catchUp, lastRead, START, START, null, Collections.emptySet());
    }

    private static LocalDate day(int n) {
        return START.plusDays(n - 1);
    }

    @Test
    public void offMeansNoReminder() {
        ReminderPlan p = new ReminderPlan(false, EIGHT, true, null, START, START, null, null);
        assertEquals(Kind.NONE, p.kindFor(START));
        assertNull(p.nextFire(START.atStartOfDay()));
    }

    @Test
    public void dailyUntilRead() {
        ReminderPlan p = plan(day(3), true);
        assertEquals(Kind.DAILY, p.kindFor(day(4)));
        assertEquals(Kind.NONE, p.kindFor(day(3)));
    }

    @Test
    public void skippedOnceAlreadyNotifiedToday() {
        ReminderPlan p = new ReminderPlan(true, EIGHT, true, day(3), START, START, day(4), null);
        assertEquals(Kind.NONE, p.kindFor(day(4)));
        assertEquals(Kind.DAILY, p.kindFor(day(5)));
    }

    @Test
    public void nothingBeforeThePlanStartsUnlessPreview() {
        ReminderPlan launch = new ReminderPlan(true, EIGHT, true, null, START.minusDays(10), START, null, null);
        assertEquals(Kind.NONE, launch.kindFor(START.minusDays(1)));
        assertEquals(Kind.DAILY, launch.kindFor(START));
        ReminderPlan preview = new ReminderPlan(true, EIGHT, true, null, START.minusDays(10), null, null, null);
        assertEquals(Kind.DAILY, preview.kindFor(START.minusDays(9)));
    }

    @Test
    public void catchUpAfterTwoMissedDaysThenWeeklyThenStop() {
        ReminderPlan p = plan(day(10), true);
        assertEquals(Kind.DAILY, p.kindFor(day(11)));     // read yesterday
        assertEquals(Kind.DAILY, p.kindFor(day(12)));     // 1 missed day
        assertEquals(Kind.CATCH_UP, p.kindFor(day(13)));  // 2 missed days
        assertEquals(Kind.CATCH_UP, p.kindFor(day(17)));  // 6 missed days
        assertEquals(Kind.WEEKLY, p.kindFor(day(18)));    // 7 missed days
        for (int d = 19; d <= 24; d++) assertEquals(Kind.NONE, p.kindFor(day(d)));
        assertEquals(Kind.WEEKLY, p.kindFor(day(25)));    // 14
        assertEquals(Kind.WEEKLY, p.kindFor(day(32)));    // 21
        assertEquals(Kind.WEEKLY, p.kindFor(day(39)));    // 28
        for (int d = 40; d <= 80; d++) assertEquals(Kind.NONE, p.kindFor(day(d)));  // 30+ missed: stopped
        assertNull(p.nextFire(day(40).atStartOfDay()));
    }

    @Test
    public void catchUpOffKeepsTheDailyWording() {
        ReminderPlan p = plan(day(10), false);
        assertEquals(Kind.DAILY, p.kindFor(day(13)));
        assertEquals(Kind.WEEKLY, p.kindFor(day(18)));
    }

    @Test
    public void missedDaysCountFromWhenRemindersWereTurnedOn() {
        // Read long ago, turned reminders on today: today is an ordinary daily reminder.
        ReminderPlan p = new ReminderPlan(true, EIGHT, true, day(1), day(50), START, null, null);
        assertEquals(Kind.DAILY, p.kindFor(day(50)));
    }

    @Test
    public void restDaysGetNoReminderAndDoNotCountAsMissed() {
        Set<LocalDate> rest = new HashSet<>();
        rest.add(day(12));
        ReminderPlan p = new ReminderPlan(true, EIGHT, true, day(10), START, START, null, rest);
        assertEquals(Kind.NONE, p.kindFor(day(12)));
        assertEquals(Kind.DAILY, p.kindFor(day(13)));     // only day 11 was missed
    }

    @Test
    public void nextFireIsTodayIfStillAheadOtherwiseTomorrow() {
        ReminderPlan p = plan(day(3), true);
        assertEquals(day(4).atTime(EIGHT), p.nextFire(day(4).atTime(7, 0)));
        assertEquals(day(5).atTime(EIGHT), p.nextFire(day(4).atTime(9, 0)));
        // Already read today: tomorrow.
        assertEquals(day(5).atTime(EIGHT), plan(day(4), true).nextFire(day(4).atTime(7, 0)));
    }

    @Test
    public void quietHoursUnlessTheReaderChoseThem() {
        assertTrue(ReminderPlan.inQuietHours(LocalTime.of(21, 30)));
        assertTrue(ReminderPlan.inQuietHours(LocalTime.of(6, 59)));
        assertFalse(ReminderPlan.inQuietHours(LocalTime.of(7, 0)));
        assertFalse(ReminderPlan.inQuietHours(LocalTime.of(21, 29)));

        ReminderPlan evening = new ReminderPlan(true, LocalTime.of(21, 0), true, null, START, START, null, null);
        LocalDateTime due = START.atTime(21, 0);
        assertTrue(evening.deliverable(due, START.atTime(21, 10)));
        assertFalse(evening.deliverable(due, START.atTime(21, 40)));  // delayed into quiet hours: dropped

        ReminderPlan late = new ReminderPlan(true, LocalTime.of(22, 15), true, null, START, START, null, null);
        assertTrue(late.deliverable(START.atTime(22, 15), START.atTime(22, 20)));  // chosen inside the window
    }

    @Test
    public void staleRemindersAreDropped() {
        ReminderPlan p = plan(null, true);
        LocalDateTime due = START.atTime(EIGHT);
        assertTrue(p.deliverable(due, due.plusMinutes(90)));
        assertFalse(p.deliverable(due, due.plusHours(3)));
    }
}
