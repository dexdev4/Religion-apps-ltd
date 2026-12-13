package com.religionapps.scriptureyear;

import android.content.Context;
import android.media.AudioAttributes;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Reads Bible text aloud with the phone's text-to-speech engine. Android's WebView has no speech synthesis of
 * its own, so the page's Listen buttons come here (see useSpeech in src/lib/hooks.ts).
 */
final class Speech {
    interface Listener {
        /** Called on a background thread when reading stops: finished, stopped or failed. */
        void onStopped();
    }

    private final Listener listener;
    /** Counts speak() calls, so an utterance cut off by a newer one does not report the newer one as stopped. */
    private volatile int generation;
    private TextToSpeech tts;
    private boolean ready;
    private boolean failed;
    private String pending;

    Speech(Context context, Listener listener) {
        this.listener = listener;
        tts = new TextToSpeech(context.getApplicationContext(), status -> {
            synchronized (this) {
                if (status != TextToSpeech.SUCCESS || tts == null) {
                    failed = true;
                    pending = null;
                    listener.onStopped();
                    return;
                }
                ready = true;
                Locale locale = Locale.getDefault();
                if (!"en".equals(locale.getLanguage())
                        || tts.isLanguageAvailable(locale) < TextToSpeech.LANG_AVAILABLE) {
                    locale = Locale.US;
                }
                tts.setLanguage(locale);
                tts.setSpeechRate(0.95f);
                tts.setAudioAttributes(new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build());
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override
                    public void onStart(String id) {
                    }

                    @Override
                    public void onDone(String id) {
                        if (current(id) && id.endsWith(":last")) listener.onStopped();
                    }

                    @Override
                    public void onStop(String id, boolean interrupted) {
                        if (current(id)) listener.onStopped();
                    }

                    @Override
                    @SuppressWarnings("deprecation")
                    public void onError(String id) {
                        if (current(id)) listener.onStopped();
                    }

                    @Override
                    public void onError(String id, int errorCode) {
                        if (current(id)) listener.onStopped();
                    }
                });
                if (pending != null) {
                    say(pending);
                    pending = null;
                }
            }
        });
    }

    /** False only when no speech engine could be started. */
    synchronized boolean available() {
        return !failed;
    }

    synchronized void speak(String text) {
        if (failed || tts == null) {
            listener.onStopped();
        } else if (ready) {
            say(text);
        } else {
            pending = text;
        }
    }

    synchronized void stop() {
        pending = null;
        if (ready && tts != null) tts.stop();
    }

    synchronized void shutdown() {
        pending = null;
        if (tts != null) {
            tts.stop();
            tts.shutdown();
            tts = null;
        }
        ready = false;
    }

    private boolean current(String id) {
        return id != null && id.startsWith(generation + ":");
    }

    private void say(String text) {
        int gen = ++generation;
        List<String> parts = split(text, Math.min(TextToSpeech.getMaxSpeechInputLength(), 3000));
        for (int i = 0; i < parts.size(); i++) {
            String id = gen + ":" + (i == parts.size() - 1 ? "last" : String.valueOf(i));
            tts.speak(parts.get(i), i == 0 ? TextToSpeech.QUEUE_FLUSH : TextToSpeech.QUEUE_ADD, new Bundle(), id);
        }
    }

    /** Splits long text at sentence or word boundaries into pieces the engine accepts. */
    static List<String> split(String text, int max) {
        List<String> out = new ArrayList<>();
        String rest = text.trim();
        while (rest.length() > max) {
            int cut = -1;
            for (String mark : new String[] {". ", "; ", ", ", " "}) {
                int at = rest.lastIndexOf(mark, max - 1);
                if (at > max / 2) {
                    cut = at + 1;
                    break;
                }
            }
            if (cut <= 0) cut = max;
            out.add(rest.substring(0, cut).trim());
            rest = rest.substring(cut).trim();
        }
        if (!rest.isEmpty()) out.add(rest);
        return out;
    }
}
