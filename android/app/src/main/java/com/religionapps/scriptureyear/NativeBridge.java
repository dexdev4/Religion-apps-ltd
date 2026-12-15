package com.religionapps.scriptureyear;

import android.webkit.JavascriptInterface;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/**
 * Exposed to the page as {@code window.ScriptureYearApp} (see src/lib/native.ts).
 * Methods run on a background thread; anything touching views goes through the activity.
 */
final class NativeBridge {
    private final MainActivity activity;
    private volatile String insetsJson = "{\"top\":0,\"right\":0,\"bottom\":0,\"left\":0}";

    NativeBridge(MainActivity activity) {
        this.activity = activity;
    }

    void setInsets(float top, float right, float bottom, float left) {
        try {
            insetsJson = new JSONObject().put("top", top).put("right", right).put("bottom", bottom)
                    .put("left", left).toString();
        } catch (JSONException ignored) {
            // put() only throws for NaN or infinite numbers.
        }
    }

    /** System bar and cutout insets in CSS pixels, as JSON: {top, right, bottom, left}. */
    @JavascriptInterface
    public String insets() {
        return insetsJson;
    }

    /** Light or dark status-bar and navigation-bar icons, following the app's theme. */
    @JavascriptInterface
    public void setDarkTheme(boolean dark) {
        activity.runOnUiThread(() -> activity.applyTheme(dark));
    }

    /**
     * Reminder settings and reading state, as JSON:
     * {enabled, time: "HH:MM", catchUp, lastRead, enabledOn, startsOn, restDays: [...]}. Dates are YYYY-MM-DD or null.
     */
    @JavascriptInterface
    public boolean setReminder(String json) {
        boolean ok = ReminderSettings.saveFromJson(activity, json);
        if (ok) {
            ReminderPlan plan = ReminderSettings.load(activity);
            if (!plan.enabled || java.time.LocalDate.now().equals(plan.lastRead)) {
                ReminderScheduler.dismiss(activity);
            }
            ReminderScheduler.schedule(activity);
        }
        return ok;
    }

    /** "granted", "prompt" (Android can ask) or "denied" (only the system settings can turn them on). */
    @JavascriptInterface
    public String notificationStatus() {
        return activity.notificationStatus();
    }

    /** Asks for notification permission if needed; answers with a "scriptureyear-notifications" event. */
    @JavascriptInterface
    public void requestNotificationPermission() {
        activity.runOnUiThread(activity::requestNotificationPermission);
    }

    @JavascriptInterface
    public void openNotificationSettings() {
        activity.runOnUiThread(activity::openNotificationSettings);
    }

    /** Whether text can be read aloud (false only when the phone has no working speech engine). */
    @JavascriptInterface
    public boolean canSpeak() {
        return activity.speech().available();
    }

    /**
     * Reads a JSON array of strings aloud, one after another, at the given rate (1 is normal). The page hears
     * "scriptureyear-speech" events: "part:TOKEN:INDEX" as each part starts, then "done:TOKEN" or "stopped:TOKEN".
     */
    @JavascriptInterface
    public void speak(String partsJson, float rate, int token) {
        List<String> parts = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(partsJson);
            for (int i = 0; i < a.length(); i++) parts.add(a.getString(i));
        } catch (JSONException e) {
            parts.clear();
        }
        activity.speech().speak(parts, rate, token);
    }

    @JavascriptInterface
    public void openSpeechSettings() {
        activity.runOnUiThread(activity::openSpeechSettings);
    }

    @JavascriptInterface
    public void keepScreenOn(boolean on) {
        activity.runOnUiThread(() -> activity.keepScreenOn(on));
    }

    @JavascriptInterface
    public void stopSpeaking() {
        activity.speech().stop();
    }

    /** Saves text to a file the reader picks; answers with a "scriptureyear-file-saved" event. */
    @JavascriptInterface
    public void saveFile(String name, String text) {
        activity.runOnUiThread(() -> activity.saveFile(name, text));
    }

    /** Opens the system share sheet with plain text. */
    @JavascriptInterface
    public void share(String text) {
        activity.runOnUiThread(() -> activity.share(text));
    }
}
