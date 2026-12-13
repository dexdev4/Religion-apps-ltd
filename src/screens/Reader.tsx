import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, CopyIcon, PlusIcon, ShareIcon, SpeakerIcon, StopIcon } from '../components/Icons';
import { ListenBar } from '../components/ListenBar';
import {
  canListen,
  chapterParts,
  listen,
  listenState,
  preparing,
  stop,
  stopIf,
  useListen,
  verseInReading,
} from '../lib/readAloud';
import { nativeApp } from '../lib/native';
import { ChapterText } from '../components/Scripture';
import { Sheet, TopBar, useToast } from '../components/ui';
import { bookName, bookOrder, chapterCount, editionFor, getBook, getText, parseRef, TRANSLATION } from '../lib/bible';
import { useStore } from '../lib/store';

export function BookList() {
  const canon = useStore((s) => s.settings.canon);
  const [q, setQ] = useState('');
  const books = bookOrder(canon).filter((b) => b.name.toLowerCase().includes(q.trim().toLowerCase()));
  const ot = books.filter((b) => b.testament === 'OT');
  const nt = books.filter((b) => b.testament === 'NT');
  return (
    <div className="screen">
      <div style={{ marginBottom: 18 }}>
        <div className="eyebrow">The Bible</div>
        <h1 className="title-xl">Read</h1>
        <p className="small muted" style={{ margin: '6px 0 0' }}>
          {TRANSLATION.name} · {canon === 'catholic' ? '73 books' : '66 books'}
        </p>
      </div>
      <input className="search" placeholder="Find a book" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a book" />
      {[['Old Testament', ot], ['New Testament', nt]].map(([label, list]) =>
        (list as typeof books).length ? (
          <section key={label as string} className="mt-24">
            <h2 className="tag" style={{ marginBottom: 6 }}>{label as string}</h2>
            <div className="card flat tight list">
              {(list as typeof books).map((b) => (
                <Link key={b.id} to={`/read/${b.id}`} className="list-item">
                  <span className="grow" style={{ fontWeight: 600 }}>{b.name}</span>
                  <span className="small muted">{chapterCount(b.id)}</span>
                  <ChevronRight size={18} className="muted" />
                </Link>
              ))}
            </div>
          </section>
        ) : null,
      )}
    </div>
  );
}

export function ChapterGrid() {
  const { book = 'GEN' } = useParams();
  const canon = useStore((s) => s.settings.canon);
  const id = editionFor(book, canon);
  const n = chapterCount(id);
  return (
    <div className="screen">
      <TopBar title={bookName(id)} back="/read" />
      <div className="book-grid">
        {Array.from({ length: n }, (_, i) => (
          <Link key={i} to={`/read/${id}/${i + 1}`}>{i + 1}</Link>
        ))}
      </div>
    </div>
  );
}

// Set when one chapter has been read to the end, so the next chapter starts reading once it opens.
let continueTo: { key: string; chapter: number } | null = null;

// The Android app shares through the system sheet; browsers that can share use the Web Share API.
const canShare = !!nativeApp || (typeof navigator !== 'undefined' && 'share' in navigator);

export function ChapterView() {
  const { book = 'GEN', chapter = '1' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const canon = useStore((s) => s.settings.canon);
  const addCustomVerse = useStore((s) => s.addCustomVerse);
  const [toast, showToast] = useToast();
  const [picked, setPicked] = useState<number | null>(null);
  const [pickedText, setPickedText] = useState('');
  const listening = useListen();

  const id = editionFor(book, canon);
  const c = Number(chapter);
  const total = chapterCount(id);
  const meta = getBook(id);
  const listenKey = `read:${id}`;
  const listeningHere = listening.key === listenKey && listening.status !== 'idle';

  /** Reads this chapter aloud, from a verse if given, and carries on into the next chapter at the end. */
  const startListening = async (fromVerse?: number) => {
    if (!meta) return;
    const label = `${meta.name} ${c}`;
    preparing(listenKey, label);
    const parts = await chapterParts(id, [c]);
    // Left the chapter, or stopped, while the text was loading.
    if (listenState().key !== listenKey || listenState().status !== 'loading') return;
    const from = fromVerse ? Math.max(0, parts.findIndex((p) => p.verse === fromVerse)) : 0;
    listen(
      {
        key: listenKey,
        label,
        parts,
        onFinish: () => {
          if (c >= total) return false;
          continueTo = { key: listenKey, chapter: c + 1 };
          navigate(`/read/${id}/${c + 1}`);
          return true;
        },
      },
      from,
    );
  };

  useEffect(() => {
    window.scrollTo(0, 0);
    if (continueTo && continueTo.key === listenKey && continueTo.chapter === c) {
      continueTo = null;
      startListening();
    }
    // Moving to another chapter by hand, or leaving the reader, stops reading aloud.
    return () => {
      if (!continueTo || continueTo.key !== listenKey) stopIf(listenKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, c]);

  const highlight = useMemo(() => {
    const hl = params.get('hl');
    if (!hl) return undefined;
    try {
      const r = parseRef(`${id} ${c}:${hl}`);
      return { from: [c, r.verse!] as [number, number], to: [c, r.endVerse ?? r.verse!] as [number, number] };
    } catch {
      return undefined;
    }
  }, [params, id, c]);

  useEffect(() => {
    if (picked == null) return;
    getText(`${id} ${c}:${picked}`).then(setPickedText);
  }, [picked, id, c]);

  if (!meta || c < 1 || c > total) {
    return (
      <div className="screen">
        <TopBar back="/read" />
        <p className="empty">Chapter not found.</p>
      </div>
    );
  }

  const ref = picked != null ? `${id} ${c}:${picked}` : '';

  return (
    <div className="screen">
      <TopBar
        title={`${meta.name} ${c}`}
        back={`/read/${id}`}
        right={
          canListen() ? (
            <button
              className="icon-btn"
              aria-label={listeningHere ? 'Stop reading aloud' : 'Listen to this chapter'}
              onClick={() => (listeningHere ? stop() : startListening())}
            >
              {listeningHere ? <StopIcon /> : <SpeakerIcon />}
            </button>
          ) : undefined
        }
      />
      <ChapterText
        book={id}
        chapter={c}
        highlight={highlight}
        reading={verseInReading(listening, id, c)}
        onVerseTap={(_, v) => setPicked(v)}
      />
      <div className="row-between mt-24">
        <button className="btn" disabled={c <= 1} onClick={() => navigate(`/read/${id}/${c - 1}`)} aria-label={c > 1 ? `Previous chapter, ${c - 1}` : 'Previous chapter'}>
          <ChevronLeft size={18} /> {c > 1 ? c - 1 : ''}
        </button>
        <span className="small muted center">Tap a verse number to save, share or listen</span>
        <button className="btn" disabled={c >= total} onClick={() => navigate(`/read/${id}/${c + 1}`)} aria-label={c < total ? `Next chapter, ${c + 1}` : 'Next chapter'}>
          {c < total ? c + 1 : ''} <ChevronRight size={18} />
        </button>
      </div>

      {picked != null && (
        <Sheet title={`${meta.name} ${c}:${picked}`} onClose={() => setPicked(null)}>
          <p className="reading" style={{ marginTop: 0 }}>{pickedText}</p>
          <div className="stack">
            <button
              className="btn primary block"
              onClick={() => {
                addCustomVerse(ref);
                setPicked(null);
                showToast('Added to your memory verses');
              }}
            >
              <PlusIcon size={18} /> Add to my memory verses
            </button>
            {canListen() && (
              <button
                className="btn block"
                onClick={() => {
                  const v = picked;
                  setPicked(null);
                  startListening(v);
                }}
              >
                <SpeakerIcon size={18} /> Listen from here
              </button>
            )}
            <div className="grid-2">
              {canShare && (
                <button
                  className="btn block"
                  onClick={() => {
                    const text = `${pickedText} (${meta.name} ${c}:${picked}, ${TRANSLATION.short})`;
                    if (nativeApp) nativeApp.share(text);
                    else navigator.share({ text }).catch(() => {});
                    setPicked(null);
                  }}
                >
                  <ShareIcon size={18} /> Share
                </button>
              )}
              <button
                className="btn block"
                style={canShare ? undefined : { gridColumn: '1 / -1' }}
                onClick={() => {
                  navigator.clipboard?.writeText(`${pickedText} (${meta.name} ${c}:${picked}, ${TRANSLATION.short})`).then(
                    () => showToast('Copied'),
                    () => showToast("Couldn't copy"),
                  );
                  setPicked(null);
                }}
              >
                <CopyIcon size={18} /> Copy
              </button>
            </div>
          </div>
        </Sheet>
      )}
      <ListenBar owner={listenKey} placement="tabs" />
      {toast}
    </div>
  );
}
