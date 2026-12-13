import { useEffect, useRef, useState } from 'react';
import { getPassage, getText, loadBook, type BookData, type VerseText } from './bible';
import { nativeApp, SPEECH_EVENT } from './native';

type Async<T> = { data: T | null; error: string | null };

function useAsync<T>(key: string | null, fn: () => Promise<T>): Async<T> {
  const [state, setState] = useState<Async<T> & { key: string | null }>({ data: null, error: null, key: null });
  useEffect(() => {
    if (!key) return;
    let live = true;
    fn().then(
      (data) => live && setState({ data, error: null, key }),
      (err) => live && setState({ data: null, error: String(err?.message ?? err), key }),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state.key === key ? state : { data: null, error: null };
}

export function useBook(id: string | null): Async<BookData> {
  return useAsync(id, () => loadBook(id!));
}

export function usePassage(ref: string | null): Async<VerseText[]> {
  return useAsync(ref, () => getPassage(ref!));
}

export function useVerseText(ref: string | null): Async<string> {
  return useAsync(ref, () => getText(ref!));
}

/** Reads text aloud with the device's speech engine (in the Android app, the phone's text-to-speech). */
export function useSpeech() {
  const [speaking, setSpeaking] = useState(false);
  const native = nativeApp;
  const web = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const [supported] = useState(() => (native ? native.canSpeak() : web));
  const utter = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => {
    if (!native) return;
    const onEnd = () => setSpeaking(false);
    window.addEventListener(SPEECH_EVENT, onEnd);
    return () => window.removeEventListener(SPEECH_EVENT, onEnd);
  }, [native]);

  // Stop reading when the screen that started it goes away.
  useEffect(
    () => () => {
      if (native) native.stopSpeaking();
      else if (web) window.speechSynthesis.cancel();
    },
    [native, web],
  );

  const speak = (raw: string) => {
    if (!supported) return;
    // Small capitals in print; some speech engines would spell the capitals out.
    const text = raw.replace(/\bLORD\b/g, 'Lord').replace(/\bGOD\b/g, 'God');
    setSpeaking(true);
    if (native) {
      native.speak(text);
      return;
    }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.95;
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    utter.current = u;
    window.speechSynthesis.speak(u);
  };
  const stop = () => {
    if (native) native.stopSpeaking();
    else if (web) window.speechSynthesis.cancel();
    setSpeaking(false);
  };
  return { supported, speaking, speak, stop };
}
