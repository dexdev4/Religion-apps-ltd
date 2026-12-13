import { Fragment, useEffect, type ReactNode } from 'react';
import { bookName, parseRef, formatRef, type Block, type Seg } from '../lib/bible';
import { useBook } from '../lib/hooks';
import type { Reading } from '../content/types';
import { formatReading } from '../lib/plan';
import { Sheet } from './ui';
import { SpeakerIcon } from './Icons';
import { ListenBar } from './ListenBar';
import {
  canListen,
  chapterParts,
  listen,
  listenState,
  preparing,
  stopIf,
  useListen,
  verseInReading,
  type ListenPart,
} from '../lib/readAloud';

type Pos = [number, number]; // [chapter, verse]

const before = (a: Pos, b: Pos) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
const within = (p: Pos, from?: Pos, to?: Pos) => (!from || !before(p, from)) && (!to || !before(to, p));

interface ChapterTextProps {
  book: string;
  chapter: number;
  /** Only show verses in this range (for passages). */
  from?: Pos;
  to?: Pos;
  /** Highlight verses in this range. */
  highlight?: { from: Pos; to: Pos };
  /** The verse being read aloud now, shown and followed as it goes. */
  reading?: number;
  onVerseTap?: (chapter: number, verse: number) => void;
}

/** Renders one chapter (or part of one) with its paragraphs and poetry lines. */
export function ChapterBlocks({ blocks, chapter, from, to, highlight, reading, onVerseTap }: Omit<ChapterTextProps, 'book'> & { blocks: Block[] }) {
  let current = 0;
  const out: ReactNode[] = [];
  blocks.forEach((b, bi) => {
    if (b.k === 'h') {
      if (!from) out.push(<div className="heading" key={bi}>{b.x}</div>);
      return;
    }
    if (b.k === 'b') {
      if (!from) out.push(<div className="stanza" key={bi} />);
      return;
    }
    const parts: ReactNode[] = [];
    b.s.forEach((seg: Seg, si) => {
      const [v, text] = seg;
      if (v !== 0) current = parseInt(String(v), 10);
      // A copy for the tap handler: `current` keeps changing as the loop goes on.
      const verse = current;
      const pos: Pos = [chapter, verse];
      // Psalm titles come before verse 1.
      const inRange = b.k === 'd' ? !from || (from[0] === chapter && from[1] === 1) : within(pos, from, to);
      if (!inRange) return;
      const lit = highlight && current > 0 && within(pos, highlight.from, highlight.to);
      const now = reading != null && current > 0 && current === reading && b.k !== 'd';
      const cls = [lit && 'hl', now && 'reading-now'].filter(Boolean).join(' ') || undefined;
      parts.push(
        <Fragment key={si}>
          {v !== 0 &&
            (onVerseTap ? (
              <button className="vnum" onClick={() => onVerseTap(chapter, verse)} aria-label={`Verse ${v}`}>
                {v}
              </button>
            ) : (
              <sup className="vnum">{v}</sup>
            ))}
          <span className={cls}>{text} </span>
        </Fragment>,
      );
    });
    if (!parts.length) return;
    if (b.k === 'q') out.push(<p className={`poem i${b.i}`} key={bi}>{parts}</p>);
    else if (b.k === 'd') out.push(<p className="ptitle" key={bi}>{parts}</p>);
    else out.push(<p className="para" key={bi}>{parts}</p>);
  });
  return <>{out}</>;
}

export function ChapterText(props: ChapterTextProps) {
  const { data, error } = useBook(props.book);
  if (error) return <p className="muted">Couldn't load the text. Check your connection and try again.</p>;
  if (!data) return <p className="muted">Loading…</p>;
  const blocks = data.chapters[props.chapter - 1];
  if (!blocks) return <p className="muted">Chapter not found.</p>;
  return (
    <div className="scripture">
      <ChapterBlocks blocks={blocks} {...props} />
    </div>
  );
}

/** A reference such as "GEN 39:20-40:8", laid out like the Bible text. */
export function Passage({ refStr, reading }: { refStr: string; reading?: { chapter: number; verse?: number } }) {
  const r = parseRef(refStr);
  const endC = r.endChapter ?? r.chapter;
  const chapters: number[] = [];
  for (let c = r.chapter; c <= endC; c++) chapters.push(c);
  const from: Pos | undefined = r.verse ? [r.chapter, r.verse] : undefined;
  const to: Pos | undefined = r.verse ? [endC, r.endVerse ?? (r.endChapter ? 999 : r.verse)] : undefined;
  return (
    <>
      {chapters.map((c) => (
        <ChapterText key={c} book={r.book} chapter={c} from={from} to={to} reading={reading?.chapter === c ? reading.verse : undefined} />
      ))}
    </>
  );
}

export function PassageSheet({ refStr, onClose }: { refStr: string; onClose: () => void }) {
  return (
    <Sheet title={formatRef(refStr)} onClose={onClose}>
      <Passage refStr={refStr} />
    </Sheet>
  );
}

export function ReadingSheet({ readings, onClose }: { readings: Reading[]; onClose: () => void }) {
  const key = 'day-reading';
  const listening = useListen();
  useEffect(() => () => stopIf(key), []);
  const chapters = readings.flatMap((rd) => Array.from({ length: rd.to - rd.from + 1 }, (_, i) => ({ book: rd.book, chapter: rd.from + i })));
  const label = readings.map(formatReading).join('; ');

  const start = async () => {
    preparing(key, label);
    const parts: ListenPart[] = [];
    for (const rd of readings) {
      parts.push(...(await chapterParts(rd.book, Array.from({ length: rd.to - rd.from + 1 }, (_, i) => rd.from + i))));
    }
    // Closed or stopped while the text was loading.
    if (listenState().key !== key || listenState().status !== 'loading') return;
    listen({ key, label, parts });
  };

  return (
    <Sheet title={label} onClose={onClose}>
      {canListen() && listening.key !== key && (
        <button className="btn block" style={{ marginBottom: 18 }} onClick={start}>
          <SpeakerIcon size={18} /> Listen to {chapters.length === 1 ? 'this chapter' : `all ${chapters.length} chapters`}
        </button>
      )}
      {chapters.map(({ book, chapter }) => (
        <section key={`${book}-${chapter}`}>
          <h3 className="chapter-label">
            {bookName(book)} {chapter}
          </h3>
          <ChapterText book={book} chapter={chapter} reading={verseInReading(listening, book, chapter)} />
        </section>
      ))}
      <ListenBar owner={key} placement="sheet" />
    </Sheet>
  );
}
