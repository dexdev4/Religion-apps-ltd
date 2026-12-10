import { useEffect, useRef, useState } from 'react';
import { getPassage, getText, loadBook, type BookData, type VerseText } from './bible';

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

/** Reads text aloud with the device's speech engine. */
export function useSpeech() {
  const [speaking, setSpeaking] = useState(false);
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const utter = useRef<SpeechSynthesisUtterance | null>(null);
  useEffect(() => () => {
    if (supported) window.speechSynthesis.cancel();
  }, [supported]);
  const speak = (text: string) => {
    if (!supported) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.95;
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    utter.current = u;
    setSpeaking(true);
    window.speechSynthesis.speak(u);
  };
  const stop = () => {
    if (!supported) return;
    window.speechSynthesis.cancel();
    setSpeaking(false);
  };
  return { supported, speaking, speak, stop };
}
