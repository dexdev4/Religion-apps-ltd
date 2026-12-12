package com.religionapps.scriptureyear;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** The reminder alarm went off. */
public class ReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        ReminderScheduler.onAlarm(context, intent.getLongExtra(ReminderScheduler.EXTRA_DUE, 0));
    }
}
