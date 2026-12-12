package com.religionapps.scriptureyear;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

import java.time.LocalDateTime;
import java.time.ZoneId;

/** Sets the one pending alarm for the next reminder, and shows the reminder when it goes off. */
final class ReminderScheduler {
    static final String CHANNEL_ID = "daily_reminder";
    static final String EXTRA_DUE = "due";
    private static final int NOTIFICATION_ID = 1;

    private ReminderScheduler() {}

    /** Replaces any pending alarm with one for the next due reminder (or none). */
    static void schedule(Context context) {
        ReminderPlan plan = ReminderSettings.load(context);
        LocalDateTime next = plan.nextFire(LocalDateTime.now());
        AlarmManager alarms = ContextCompat.getSystemService(context, AlarmManager.class);
        if (alarms == null) return;
        if (next == null) {
            alarms.cancel(alarmIntent(context, 0));
            return;
        }
        long at = next.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli();
        // Inexact on purpose: no exact-alarm permission is needed, and a few minutes either way is fine.
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, alarmIntent(context, at));
    }

    /** Called by ReminderReceiver when the alarm goes off. */
    static void onAlarm(Context context, long dueMillis) {
        ReminderPlan plan = ReminderSettings.load(context);
        LocalDateTime now = LocalDateTime.now();
        LocalDateTime due = dueMillis > 0
                ? LocalDateTime.ofInstant(java.time.Instant.ofEpochMilli(dueMillis), ZoneId.systemDefault())
                : now;
        ReminderPlan.Kind kind = plan.kindFor(due.toLocalDate());
        if (kind != ReminderPlan.Kind.NONE && plan.deliverable(due, now) && show(context, kind)) {
            ReminderSettings.markNotified(context, now.toLocalDate());
        }
        schedule(context);
    }

    static boolean canNotify(Context context) {
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(context,
                Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            return false;
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled();
    }

    /** Removes a reminder still showing, for example once today's reading is done. */
    static void dismiss(Context context) {
        NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID);
    }

    private static boolean show(Context context, ReminderPlan.Kind kind) {
        if (!canNotify(context)) return false;
        createChannel(context);
        int title;
        int text;
        switch (kind) {
            case CATCH_UP:
                title = R.string.reminder_catchup_title;
                text = R.string.reminder_catchup_text;
                break;
            case WEEKLY:
                title = R.string.reminder_weekly_title;
                text = R.string.reminder_weekly_text;
                break;
            default:
                title = R.string.reminder_daily_title;
                text = R.string.reminder_daily_text;
        }
        Intent open = new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        PendingIntent tap = PendingIntent.getActivity(context, 0, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        NotificationCompat.Builder n = new NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_notification)
                .setColor(ContextCompat.getColor(context, R.color.navy))
                .setContentTitle(context.getString(title))
                .setContentText(context.getString(text))
                .setStyle(new NotificationCompat.BigTextStyle().bigText(context.getString(text)))
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                .setContentIntent(tap)
                .setAutoCancel(true);
        try {
            NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, n.build());
            return true;
        } catch (SecurityException e) {
            return false;
        }
    }

    static void createChannel(Context context) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationChannel channel = new NotificationChannel(CHANNEL_ID,
                context.getString(R.string.reminder_channel_name), NotificationManager.IMPORTANCE_DEFAULT);
        channel.setDescription(context.getString(R.string.reminder_channel_description));
        NotificationManager manager = ContextCompat.getSystemService(context, NotificationManager.class);
        if (manager != null) manager.createNotificationChannel(channel);
    }

    private static PendingIntent alarmIntent(Context context, long dueMillis) {
        Intent intent = new Intent(context, ReminderReceiver.class).putExtra(EXTRA_DUE, dueMillis);
        return PendingIntent.getBroadcast(context, 0, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
