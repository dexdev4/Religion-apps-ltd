import { useMemo, useState } from 'react';
import type { Question, QuestionKind } from '../content/types';
import { formatRef } from '../lib/bible';
import { useVerseText } from '../lib/hooks';
import { shuffled } from '../lib/random';
import { CheckIcon, XIcon, ArrowRight, BookIcon } from './Icons';
import { PassageSheet } from './Scripture';

const KIND_LABEL: Record<QuestionKind, string> = {
  story: 'Story',
  lesson: 'Lesson',
  scripture: 'Scripture',
  connection: 'Connection',
};

const LETTERS = 'ABCDEFG';
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Splits verse text around the first whole-word match of `word`. */
export function splitAround(text: string, word: string): [string, string, string] | null {
  const m = new RegExp(`(?<![\\p{L}’'])${escape(word)}(?![\\p{L}’'])`, 'iu').exec(text);
  if (!m) return null;
  return [text.slice(0, m.index), m[0], text.slice(m.index + m[0].length)];
}

interface Props {
  question: Question;
  /** Shown above the question, e.g. "Review · from January 3". */
  note?: string;
  onAnswered: (correct: boolean) => void;
  onNext: () => void;
  nextLabel?: string;
}

export function QuestionCard({ question, note, onAnswered, onNext, nextLabel = 'Next' }: Props) {
  const [result, setResult] = useState<boolean | null>(null);
  // A fresh order each time the question is shown, so a returning question is answered by its content,
  // not by remembering which position held the answer.
  const [seed] = useState(() => `${question.id}-${Date.now()}-${Math.random()}`);
  const [showRef, setShowRef] = useState(false);

  const answer = (correct: boolean) => {
    if (result !== null) return;
    setResult(correct);
    onAnswered(correct);
  };

  return (
    <div className="stack-lg">
      <div className="row wrap">
        <span className="tag">{KIND_LABEL[question.kind]}</span>
        {note && <span className="chip outline tiny">{note}</span>}
      </div>

      {question.type === 'mc' && <Mc q={question} seed={seed} result={result} onAnswer={answer} />}
      {question.type === 'where' && <Where q={question} seed={seed} result={result} onAnswer={answer} />}
      {question.type === 'cloze' && <Cloze q={question} seed={seed} result={result} onAnswer={answer} />}
      {question.type === 'order' && <Order q={question} seed={seed} result={result} onAnswer={answer} />}

      {result !== null && (
        <div className={`feedback ${result ? 'good' : 'bad'}`} aria-live="polite">
          <h3>{result ? 'Correct' : 'Not quite'}</h3>
          <p>{question.explain}</p>
          {question.ref && (
            <button className="link-btn small mt-8 row" style={{ gap: 6 }} onClick={() => setShowRef(true)}>
              <BookIcon size={16} /> Read {formatRef(question.ref)}
            </button>
          )}
        </div>
      )}

      {result !== null && (
        <button className="btn primary block" onClick={onNext} autoFocus>
          {nextLabel} <ArrowRight size={18} />
        </button>
      )}

      {showRef && question.ref && <PassageSheet refStr={question.ref} onClose={() => setShowRef(false)} />}
    </div>
  );
}

type Sub<T> = { q: T; seed: string; result: boolean | null; onAnswer: (correct: boolean) => void };

function Options({
  options,
  correct,
  result,
  onPick,
}: {
  options: string[];
  correct: string;
  result: boolean | null;
  onPick: (o: string) => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <div className="stack" role="list">
      {options.map((o, i) => {
        let cls = 'option';
        if (result !== null) {
          if (o === correct) cls += ' correct';
          else if (o === picked) cls += ' wrong';
          else cls += ' dim';
        }
        return (
          <button
            key={o}
            className={cls}
            disabled={result !== null}
            onClick={() => {
              setPicked(o);
              onPick(o);
            }}
          >
            <span className="badge">
              {result !== null && o === correct ? <CheckIcon size={15} /> : result !== null && o === picked ? <XIcon size={15} /> : LETTERS[i]}
            </span>
            <span>{o}</span>
          </button>
        );
      })}
    </div>
  );
}

function Mc({ q, seed, result, onAnswer }: Sub<Extract<Question, { type: 'mc' }>>) {
  const correct = q.options[q.answer];
  const options = useMemo(() => shuffled(q.options, seed), [q, seed]);
  return (
    <>
      <h2 className="title-md" style={{ fontSize: 20, lineHeight: 1.35 }}>{q.prompt}</h2>
      <Options options={options} correct={correct} result={result} onPick={(o) => onAnswer(o === correct)} />
    </>
  );
}

function Where({ q, seed, result, onAnswer }: Sub<Extract<Question, { type: 'where' }>>) {
  const { data: text } = useVerseText(q.ref);
  const correct = formatRef(q.ref);
  const options = useMemo(() => shuffled([q.ref, ...q.distractors].map((r) => formatRef(r)), seed), [q, seed]);
  return (
    <>
      <h2 className="title-md" style={{ fontSize: 20 }}>Where is this verse found?</h2>
      <blockquote className="quote" style={{ margin: 0 }}>{text ?? '…'}</blockquote>
      <Options options={options} correct={correct} result={result} onPick={(o) => onAnswer(o === correct)} />
    </>
  );
}

function Cloze({ q, seed, result, onAnswer }: Sub<Extract<Question, { type: 'cloze' }>>) {
  const { data: text } = useVerseText(q.ref);
  const parts = text ? splitAround(text, q.blank) : null;
  const word = parts?.[1] ?? q.blank;
  const options = useMemo(() => shuffled([q.blank, ...q.distractors], seed), [q, seed]);
  return (
    <>
      <h2 className="title-md" style={{ fontSize: 20 }}>Fill in the missing word</h2>
      <blockquote className="quote" style={{ margin: 0 }}>
        {parts ? (
          <>
            {parts[0]}
            <span className="blank" style={result !== null ? { color: result ? 'var(--good)' : 'var(--bad)' } : undefined}>
              {result !== null ? word : ' '}
            </span>
            {parts[2]}
          </>
        ) : (
          '…'
        )}
        <div className="tiny muted mt-8" style={{ fontFamily: 'var(--ui)' }}>{formatRef(q.ref)}</div>
      </blockquote>
      <Options options={options} correct={q.blank} result={result} onPick={(o) => onAnswer(o === q.blank)} />
    </>
  );
}

function Order({ q, seed, result, onAnswer }: Sub<Extract<Question, { type: 'order' }>>) {
  const pool = useMemo(() => {
    let s = shuffled(q.items, seed);
    if (s.every((x, i) => x === q.items[i])) s = [...s.slice(1), s[0]];
    return s;
  }, [q, seed]);
  const [picked, setPicked] = useState<string[]>([]);
  const remaining = pool.filter((x) => !picked.includes(x));

  const pick = (item: string) => {
    if (result !== null) return;
    const next = [...picked, item];
    setPicked(next);
    if (next.length === q.items.length) onAnswer(next.every((x, i) => x === q.items[i]));
  };
  const unpick = (item: string) => {
    if (result !== null) return;
    setPicked(picked.filter((x) => x !== item));
  };

  return (
    <>
      <h2 className="title-md" style={{ fontSize: 20 }}>{q.prompt}</h2>
      <p className="small muted" style={{ margin: '-8px 0 0' }}>Tap the items in the right order. Tap a placed item to remove it.</p>
      <div className="stack" style={{ gap: 8 }}>
        {q.items.map((_, i) => {
          const item = picked[i];
          let cls = 'order-slot';
          if (item) cls += ' filled';
          if (result !== null && item) cls += item === q.items[i] ? ' correct' : ' wrong';
          return (
            <button
              key={i}
              className={cls}
              style={{ textAlign: 'left', font: 'inherit' }}
              disabled={!item || result !== null}
              onClick={() => item && unpick(item)}
            >
              <span className="order-num">{i + 1}</span>
              <span>{item ?? ''}</span>
            </button>
          );
        })}
      </div>
      {remaining.length > 0 && (
        <div className="stack" style={{ gap: 8 }}>
          {remaining.map((item) => (
            <button key={item} className="option" onClick={() => pick(item)}>
              {item}
            </button>
          ))}
        </div>
      )}
      {result === false && (
        <div className="card flat tight">
          <div className="tag" style={{ marginBottom: 6 }}>Correct order</div>
          <ol style={{ margin: 0, paddingLeft: 20 }}>
            {q.items.map((x) => (
              <li key={x} className="small">{x}</li>
            ))}
          </ol>
        </div>
      )}
    </>
  );
}
