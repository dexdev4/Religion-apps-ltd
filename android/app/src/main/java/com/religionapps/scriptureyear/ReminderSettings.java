package com.religionapps.scriptureyear;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.HashSet;
import java.util.Set;

/** The reminder settings and reading state the web app sends over, kept in SharedPreferences. */
final class ReminderSettings {
    private static final String PREFS = "reminders";

    private ReminderSettings() {}

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** Saves the JSON from {@code ScriptureYearApp.setReminder}. Returns false if it could not be read. */
    static boolean saveFromJson(Context context, String json) {
        try {
            JSONObject o = new JSONObject(json);
            JSONArray rest = o.optJSONArray("restDays");
            StringBuilder restCsv = new StringBuilder();
            if (rest != null) {
                for (int i = 0; i < rest.length(); i++) {
                    if (i > 0) restCsv.append(',');
                    restCsv.append(LocalDate.parse(rest.getString(i)));
                }
            }
            LocalTime time = LocalTime.parse(o.getString("time"));
            prefs(context).edit()
                    .putBoolean("enabled", o.optBoolean("enabled", false))
                    .putString("time", time.toString())
                    .putBoolean("catchUp", o.optBoolean("catchUp", true))
                    .putString("lastRead", dateOrNull(o, "lastRead"))
                    .putString("enabledOn", dateOrNull(o, "enabledOn"))
                    .putString("startsOn", dateOrNull(o, "startsOn"))
                    .putString("restDays", restCsv.toString())
                    .apply();
            return true;
        } catch (JSONException | RuntimeException e) {
            return false;
        }
    }

    static void markNotified(Context context, LocalDate date) {
        prefs(context).edit().putString("lastNotified", date.toString()).apply();
    }

    static ReminderPlan load(Context context) {
        SharedPreferences p = prefs(context);
        Set<LocalDate> rest = new HashSet<>();
        String csv = p.getString("restDays", "");
        if (csv != null && !csv.isEmpty()) {
            for (String s : csv.split(",")) rest.add(LocalDate.parse(s));
        }
        String time = p.getString("time", null);
        return new ReminderPlan(
                p.getBoolean("enabled", false),
                time == null ? null : LocalTime.parse(time),
                p.getBoolean("catchUp", true),
                date(p.getString("lastRead", null)),
                date(p.getString("enabledOn", null)),
                date(p.getString("startsOn", null)),
                date(p.getString("lastNotified", null)),
                rest);
    }

    private static String dateOrNull(JSONObject o, String key) {
        if (o.isNull(key) || !o.has(key)) return null;
        return LocalDate.parse(o.optString(key)).toString();
    }

    private static LocalDate date(String s) {
        return s == null || s.isEmpty() ? null : LocalDate.parse(s);
    }
}
