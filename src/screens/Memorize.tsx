import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChevronRight, LockIcon, TrashIcon } from '../components/Icons';
import { TopBar } from '../components/ui';
import { VersePractice } from '../components/VersePractice';
import { formatRef } from '../lib/bible';
import { formatShort, makeKey, monthName, parts } from '../lib/dates';
import { focusFor } from '../lib/focus';
import { useVerseText } from '../lib/hooks';
import { isDue, memoryLevel, type MemoryLevel, type MemoryState } from '../lib/memory';
import { allMemoryVerses, memoryVerseById } from '../lib/plan';
import { useStore, useToday } from '../lib/store';

const LEVEL_LABEL: Record<MemoryLevel, string> = {
  new: 'New',
  learning: 'Learning',
  learned: 'Learned',
  mastered: 'Mastered',
};

function LevelChip({ state, today }: { state?: MemoryState; today: string }) {
  const level = memoryLevel(state);
  if (isDue(state, today)) return <span className="chip gold tiny">Due</span>;
  const cls = level === 'mastered' ? 'good' : level === 'learned' ? 'good' : level === 'learning' ? 'gold' : '';
  return <span className={`chip tiny ${cls}`}>{LEVEL_LABEL[level]}</span>;
}

export function MemorizeList() {
  const today = useToday();
  const memory = useStore((s) => s.memory);
  const customVerses = useStore((s) => s.customVerses);
  const preview = useStore((s) => s.settings.preview);
  const removeCustomVerse = useStore((s) => s.removeCustomVerse);
  const focus = focusFor(today, preview);

  // A plan verse unlocks on the day it is introduced (or any time in preview).
  const unlockDate = (month: number, introDay: number) => {
    const year = focus && focus.month === month ? focus.year : parts(today).year;
    return makeKey(year, month, introDay);
  };
  const planVerses = allMemoryVerses().map((v) => {
    const opens = unlockDate(v.month, v.introDay);
    return { ...v, opens, locked: !preview && !memory[v.id] && opens > today };
  });

  const dueIds = Object.keys(memory).filter((id) => isDue(memory[id], today));
  const learned = Object.values(memory).filter((m) => m.status === 'review').length;

  return (
    <div className="screen">
      <div style={{ marginBottom: 18 }}>
        <div className="eyebrow">By heart</div>
        <h1 className="title-xl">Memorize</h1>
        <p className="small muted" style={{ margin: '6px 0 0' }}>
          {learned} {learned === 1 ? 'verse' : 'verses'} learned · {dueIds.length} due today
        </p>
      </div>

      {dueIds.length > 0 && (
        <section className="stack">
          <h2 className="tag">Due for review</h2>
          <div className="card flat tight list">
            {dueIds.map((id) => {
              const ref = memoryVerseById(id)?.ref ?? customVerses.find((c) => c.id === id)?.ref;
              if (!ref) return null;
              return (
                <Link key={id} to={`/memorize/${id}`} className="list-item">
                  <span className="grow" style={{ fontWeight: 600 }}>{formatRef(ref)}</span>
                  <span className="chip gold tiny">Due</span>
                  <ChevronRight size={18} className="muted" />
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {[...new Set(planVerses.map((v) => v.month))].map((month) => (
        <section key={month} className="stack mt-24">
          <h2 className="tag">{monthName(month)}</h2>
          <div className="card flat tight list">
            {planVerses
              .filter((v) => v.month === month)
              .map((v) =>
                v.locked ? (
                  <div key={v.id} className="list-item" style={{ opacity: 0.6 }}>
                    <LockIcon size={18} className="muted" />
                    <span className="grow">{formatRef(v.ref)}</span>
                    <span className="small muted">Opens {formatShort(v.opens)}</span>
                  </div>
                ) : (
                  <Link key={v.id} to={`/memorize/${v.id}`} className="list-item">
                    <span className="grow" style={{ fontWeight: 600 }}>{formatRef(v.ref)}</span>
                    <LevelChip state={memory[v.id]} today={today} />
                    <ChevronRight size={18} className="muted" />
                  </Link>
                ),
              )}
          </div>
        </section>
      ))}

      <section className="stack mt-24">
        <h2 className="tag">My verses</h2>
        {customVerses.length ? (
          <div className="card flat tight list">
            {customVerses.map((v) => (
              <div key={v.id} className="list-item">
                <Link to={`/memorize/${v.id}`} className="grow row" style={{ textDecoration: 'none' }}>
                  <span className="grow" style={{ fontWeight: 600 }}>{formatRef(v.ref)}</span>
                  <LevelChip state={memory[v.id]} today={today} />
                </Link>
                <button className="icon-btn" aria-label={`Remove ${formatRef(v.ref)}`} onClick={() => removeCustomVerse(v.id)}>
                  <TrashIcon size={18} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="card flat small muted">
            Add any verse you want to learn: open it in <Link to="/read">Read</Link> and tap its verse number.
          </div>
        )}
      </section>
    </div>
  );
}

export function MemorizeVerse() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const today = useToday();
  const memory = useStore((s) => s.memory);
  const customVerses = useStore((s) => s.customVerses);
  const startVerse = useStore((s) => s.startVerse);
  const recordVerse = useStore((s) => s.recordVerse);
  const planVerse = memoryVerseById(id);
  const ref = planVerse?.ref ?? customVerses.find((c) => c.id === id)?.ref ?? null;
  const { data: text } = useVerseText(ref);
  const state = memory[id];
  const [mode, setMode] = useState<'learn' | 'review' | null>(null);
  const [finished, setFinished] = useState<boolean | null>(null);

  if (!ref) {
    return (
      <div className="screen">
        <TopBar back="/memorize" />
        <p className="empty">Verse not found.</p>
      </div>
    );
  }

  const level = memoryLevel(state);

  return (
    <div className="screen">
      <TopBar back="/memorize" title={formatRef(ref)} />
      {mode && text ? (
        finished === null ? (
          <VersePractice
            key={mode}
            text={text}
            refLabel={formatRef(ref)}
            seed={`${id}-${today}`}
            mode={mode}
            onDone={(passed) => {
              recordVerse(id, passed);
              setFinished(passed);
            }}
          />
        ) : (
          <div className="stack-lg center">
            <h2 className="title-lg">{finished ? 'Saved' : 'Keep at it'}</h2>
            <p className="muted" style={{ margin: 0 }}>
              {finished
                ? `Next review: ${formatShort(useStore.getState().memory[id]?.due ?? today)}.`
                : 'It will come back tomorrow.'}
            </p>
            <button className="btn primary block" onClick={() => navigate('/memorize')}>
              Back to my verses
            </button>
          </div>
        )
      ) : (
        <div className="stack-lg">
          <div className="card">
            <p className="reading" style={{ margin: 0 }}>{text ?? '…'}</p>
            <div className="small muted mt-8">{formatRef(ref)}</div>
          </div>
          {planVerse && <p className="muted" style={{ margin: 0 }}>{planVerse.note}</p>}
          <div className="row wrap">
            <span className="chip">{LEVEL_LABEL[level]}</span>
            {state?.status === 'review' && <span className="chip outline">Next review {formatShort(state.due)}</span>}
          </div>
          {state?.status === 'review' ? (
            <>
              <button className="btn primary block" onClick={() => setMode('review')}>
                Recite from memory
              </button>
              <button className="btn block" onClick={() => setMode('learn')}>
                Practise step by step
              </button>
            </>
          ) : (
            <button
              className="btn primary block"
              onClick={() => {
                startVerse(id);
                setMode('learn');
              }}
            >
              {state ? 'Keep learning' : 'Start learning'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
