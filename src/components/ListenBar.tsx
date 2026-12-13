import { useEffect } from 'react';
import { bookName } from '../lib/bible';
import {
  formatSpeed,
  nextSpeed,
  pause,
  resume,
  setListenSpeed,
  skipTo,
  stop,
  useListen,
  type ListenState,
} from '../lib/readAloud';
import { useStore } from '../lib/store';
import { BackVerseIcon, NextVerseIcon, PauseIcon, PlayIcon, XIcon } from './Icons';

// Following the verse being read stops for a while after the reader scrolls by hand, so it never fights them.
let lastHandScroll = 0;
let watching = false;
function watchHandScrolling() {
  if (watching) return;
  watching = true;
  const mark = () => (lastHandScroll = Date.now());
  window.addEventListener('touchmove', mark, { passive: true });
  window.addEventListener('wheel', mark, { passive: true });
}

function useFollowAlong(s: ListenState, mine: boolean) {
  useEffect(watchHandScrolling, []);
  useEffect(() => {
    if (!mine || s.status !== 'playing' || !s.part?.verse) return;
    if (Date.now() - lastHandScroll < 6000) return;
    const el = document.querySelector('.reading-now');
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.top < 90 || r.bottom > window.innerHeight - 180) {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [mine, s.status, s.index, s.part]);
}

/**
 * The player for reading aloud: pause and resume, step a verse back or on, speed, and stop.
 * Shown only while this screen's reading (its owner key) is playing, paused or loading.
 */
export function ListenBar({ owner, placement = 'screen' }: { owner: string; placement?: 'screen' | 'tabs' | 'sheet' }) {
  const s = useListen();
  const speed = useStore((st) => st.settings.listenSpeed) ?? 1;
  const mine = s.key === owner && s.status !== 'idle';
  useFollowAlong(s, mine);
  if (!mine) return null;

  const { status, part } = s;
  const title = part?.book && part.chapter ? `${bookName(part.book)} ${part.chapter}` : s.label;
  const detail =
    status === 'loading'
      ? 'Getting ready…'
      : status === 'paused'
        ? part?.verse
          ? `Paused at verse ${part.verse}`
          : 'Paused'
        : part?.verse
          ? `Verse ${part.verse}`
          : 'Reading aloud';
  const progress = s.total ? (s.index + 1) / s.total : 0;

  const bar = (
    <div className={`listen-bar listen-${placement}`} role="region" aria-label="Reading aloud">
      <div className="listen-progress" aria-hidden="true">
        <i style={{ width: `${progress * 100}%` }} />
      </div>
      <button className="icon-btn" aria-label="Previous verse" disabled={status === 'loading' || s.index === 0} onClick={() => skipTo(s.index - 1)}>
        <BackVerseIcon size={20} />
      </button>
      <button
        className="listen-play"
        aria-label={status === 'playing' ? 'Pause' : 'Resume'}
        disabled={status === 'loading'}
        onClick={() => (status === 'playing' ? pause() : resume())}
      >
        {status === 'playing' || status === 'loading' ? <PauseIcon size={22} /> : <PlayIcon size={22} />}
      </button>
      <button className="icon-btn" aria-label="Next verse" disabled={status === 'loading' || s.index >= s.total - 1} onClick={() => skipTo(s.index + 1)}>
        <NextVerseIcon size={20} />
      </button>
      <div className="grow listen-text">
        <div className="listen-title">{title}</div>
        <div className="tiny muted">{detail}</div>
      </div>
      <button
        className="chip listen-speed"
        aria-label={`Speed ${formatSpeed(speed)}. Change speed`}
        onClick={() => setListenSpeed(nextSpeed(speed))}
      >
        {formatSpeed(speed)}
      </button>
      <button className="icon-btn" aria-label="Stop reading aloud" onClick={stop}>
        <XIcon size={20} />
      </button>
    </div>
  );
  // On a screen, a spacer keeps the last lines of text clear of the floating player.
  return placement === 'sheet' ? bar : <><div className="listen-spacer" />{bar}</>;
}
