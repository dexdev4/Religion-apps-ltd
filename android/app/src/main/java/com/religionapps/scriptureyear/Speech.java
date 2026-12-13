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
 * its own, so the page's read-aloud controller comes here (see src/lib/readAloud.ts).
 *
 * The page sends a list of parts (usually one per verse) and a token. As each part starts, the listener hears
 * its index, so the page can highlight the verse being read; then it hears once that the list finished or stopped.
 * Events carry the token, so the page can ignore news about a list it has already replaced.
 */
final class Speech {
    interface Listener {
        /** Each is called on a background thread. */
        void onPart(int token, int index);

        /** The last part finished. */
        void onDone(int token);

        /** Reading stopped early: stopped by the page, cut off, or failed. */
        void onStopped(int token);
    }

    private final Listener listener;
    /** The token of the list being read; utterances from an older list are ignored. */
    private volatile int token = Integer.MIN_VALUE;
    private TextToSpeech tts;
    private boolean ready;
    private boolean failed;
    private List<String> pending;
    private float pendingRate;
    private int pendingToken;

    Speech(Context context, Listener listener) {
        this.listener = listener;
        tts = new TextToSpeech(context.getApplicationContext(), status -> {
            synchronized (this) {
                if (status != TextToSpeech.SUCCESS || tts == null) {
                    failed = true;
                    if (pending != null) listener.onStopped(pendingToken);
                    pending = null;
                    return;
                }
                ready = true;
                Locale locale = Locale.getDefault();
                if (!"en".equals(locale.getLanguage())
                        || tts.isLanguageAvailable(locale) < TextToSpeech.LANG_AVAILABLE) {
                    locale = Locale.US;
                }
                tts.setLanguage(locale);
                tts.setAudioAttributes(new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build());
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override
                    public void onStart(String id) {
                        Id u = Id.parse(id);
                        if (u != null && u.token == token && u.piece == 0) listener.onPart(u.token, u.index);
                    }

                    @Override
                    public void onDone(String id) {
                        Id u = Id.parse(id);
                        if (u != null && u.token == token && u.last) listener.onDone(u.token);
                    }

                    @Override
                    public void onStop(String id, boolean interrupted) {
                        stopped(id);
                    }

                    @Override
                    @SuppressWarnings("deprecation")
                    public void onError(String id) {
                        stopped(id);
                    }

                    @Override
                    public void onError(String id, int errorCode) {
                        stopped(id);
                    }

                    private void stopped(String id) {
                        Id u = Id.parse(id);
                        if (u != null && u.token == token) listener.onStopped(u.token);
                    }
                });
                if (pending != null) {
                    say(pending, pendingRate, pendingToken);
                    pending = null;
                }
            }
        });
    }

    /** False only when no speech engine could be started. */
    synchronized boolean available() {
        return !failed;
    }

    /** Reads the parts in order at the given rate (1 is the engine's normal speed), replacing anything playing. */
    synchronized void speak(List<String> parts, float rate, int newToken) {
        if (failed || tts == null || parts.isEmpty()) {
            listener.onStopped(newToken);
        } else if (ready) {
            say(parts, rate, newToken);
        } else {
            if (pending != null) listener.onStopped(pendingToken);
            pending = parts;
            pendingRate = rate;
            pendingToken = newToken;
        }
    }

    synchronized void stop() {
        if (pending != null) listener.onStopped(pendingToken);
        pending = null;
        if (ready && tts != null) tts.stop();
    }

    synchronized void shutdown() {
        pending = null;
        token = Integer.MIN_VALUE;
        if (tts != null) {
            tts.stop();
            tts.shutdown();
            tts = null;
        }
        ready = false;
    }

    private void say(List<String> parts, float rate, int newToken) {
        token = newToken;
        tts.setSpeechRate(Math.max(0.3f, Math.min(rate, 3f)));
        int max = Math.min(TextToSpeech.getMaxSpeechInputLength(), 3000);
        boolean first = true;
        for (int i = 0; i < parts.size(); i++) {
            List<String> pieces = split(parts.get(i), max);
            if (pieces.isEmpty()) pieces.add(" ");
            for (int j = 0; j < pieces.size(); j++) {
                boolean last = i == parts.size() - 1 && j == pieces.size() - 1;
                String id = new Id(newToken, i, j, last).toString();
                tts.speak(pieces.get(j), first ? TextToSpeech.QUEUE_FLUSH : TextToSpeech.QUEUE_ADD, new Bundle(), id);
                first = false;
            }
        }
    }

    /** An utterance id: token, part index, piece of that part, and whether it is the very last piece. */
    static final class Id {
        final int token;
        final int index;
        final int piece;
        final boolean last;

        Id(int token, int index, int piece, boolean last) {
            this.token = token;
            this.index = index;
            this.piece = piece;
            this.last = last;
        }

        @Override
        public String toString() {
            return token + ":" + index + ":" + piece + (last ? ":last" : "");
        }

        static Id parse(String id) {
            if (id == null) return null;
            String[] f = id.split(":");
            if (f.length < 3) return null;
            try {
                return new Id(Integer.parseInt(f[0]), Integer.parseInt(f[1]), Integer.parseInt(f[2]),
                        f.length > 3 && "last".equals(f[3]));
            } catch (NumberFormatException e) {
                return null;
            }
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
