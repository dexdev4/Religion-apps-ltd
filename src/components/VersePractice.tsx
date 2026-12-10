import { useMemo, useRef, useState } from 'react';
import { allowedMistakes, hiddenIndices, LEARN_STEPS, tokenize } from '../lib/memory';
import { useSpeech } from '../lib/hooks';
import { EyeIcon, SpeakerIcon, StopIcon, CheckIcon, RepeatIcon } from './Icons';

interface Props {
  text: string;
  refLabel: string;
  seed: string;
  /** learn: read, then a third hidden, two thirds, then all. review: all hidden from the start. */
  mode: 'learn' | 'review';
  onDone: (passed: boolean) => void;
}

const STEP_LABELS = ['Read it through', 'A third of the words hidden', 'Two thirds hidden', 'From memory'];

export function VersePractice({ text, refLabel, seed, mode, onDone }: Props) {
  const tokens = useMemo(() => tokenize(text), [text]);
  const [step, setStep] = useState(mode === 'learn' ? 0 : 3);
  const [attempt, setAttempt] = useState(0);
  const share = LEARN_STEPS[step];
  const hidden = useMemo(
    () => [...hiddenIndices(tokens, share, `${seed}-${step}-${attempt}`)].sort((a, b) => a - b),
    [tokens, share, seed, step, attempt],
  );
  const [cursor, setCursor] = useState(0);
  const [missed, setMissed] = useState<Set<number>>(new Set());
  const [mistakes, setMistakes] = useState(0);
  const [tries, setTries] = useState(0);
  const [shake, setShake] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const speech = useSpeech();

  const complete = step > 0 && cursor >= hidden.length;
  const current = hidden[cursor];
  const allowed = allowedMistakes(hidden.length);
  const passed = complete && mistakes <= allowed;

  const reset = (nextStep: number, nextAttempt = attempt) => {
    setStep(nextStep);
    setAttempt(nextAttempt);
    setCursor(0);
    setMissed(new Set());
    setMistakes(0);
    setTries(0);
    setTimeout(() => input.current?.focus(), 50);
  };

  const reveal = (asMissed: boolean) => {
    if (asMissed) setMissed((m) => new Set(m).add(current));
    setCursor((c) => c + 1);
    setTries(0);
  };

  const press = (ch: string) => {
    if (complete || current == null) return;
    const key = ch.toLowerCase();
    if (!/[\p{L}\p{N}]/u.test(key)) return;
    if (key === tokens[current].key) {
      reveal(false);
    } else {
      setMistakes((m) => m + 1);
      setShake(true);
      setTimeout(() => setShake(false), 300);
      if (tries + 1 >= 3) reveal(true);
      else setTries((t) => t + 1);
    }
  };

  const hint = () => {
    if (complete || current == null) return;
    setMistakes((m) => m + 1);
    reveal(true);
    input.current?.focus();
  };

  const hiddenSet = new Set(hidden);

  return (
    <div className="stack-lg">
      <div className="row-between">
        <div>
          <div className="eyebrow">{mode === 'learn' ? `Step ${step + 1} of 4` : 'Review'}</div>
          <div className="title-md">{STEP_LABELS[step]}</div>
        </div>
        {speech.supported && (
          <button
            className="btn small"
            onClick={() => (speech.speaking ? speech.stop() : speech.speak(`${text} ${refLabel}`))}
            aria-label={speech.speaking ? 'Stop reading' : 'Listen'}
          >
            {speech.speaking ? <StopIcon size={16} /> : <SpeakerIcon size={16} />} {speech.speaking ? 'Stop' : 'Listen'}
          </button>
        )}
      </div>

      {mode === 'learn' && (
        <div className="steps" aria-hidden="true">
          {LEARN_STEPS.map((_, i) => (
            <i key={i} className={i <= step ? 'on' : ''} />
          ))}
        </div>
      )}

      <div className="card" onClick={() => input.current?.focus()}>
        <div className="verse-practice">
          {tokens.map((t, i) => {
            const isHidden = step > 0 && hiddenSet.has(i);
            const pos = hidden.indexOf(i);
            const shown = !isHidden || pos < cursor;
            let cls = 'word';
            if (isHidden && !shown) cls += ' hidden';
            if (isHidden && shown) cls += missed.has(i) ? ' missed' : ' revealed';
            if (i === current && !complete) cls += ' current' + (shake ? ' shake' : '');
            return (
              <span key={i}>
                <span className={cls}>{t.text}</span>{' '}
              </span>
            );
          })}
        </div>
        <div className="small muted mt-8">{refLabel}</div>
      </div>

      {step === 0 ? (
        <>
          <p className="small muted" style={{ margin: 0 }}>
            Read the verse slowly, out loud if you can. Next, words will start to disappear: type the first letter of each missing word.
          </p>
          <button className="btn primary block" onClick={() => reset(1)}>
            I've read it
          </button>
        </>
      ) : !complete ? (
        <>
          <input
            ref={input}
            className="type-input"
            autoFocus
            value=""
            onChange={(e) => {
              const v = e.target.value;
              if (v) press(v[v.length - 1]);
            }}
            onKeyDown={(e) => {
              if (e.key.length === 1 && !e.metaKey && !e.ctrlKey) {
                e.preventDefault();
                press(e.key);
              }
            }}
            placeholder="Type the first letter of each word"
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            aria-label="Type the first letter of the next hidden word"
            enterKeyHint="next"
          />
          <div className="row-between">
            <span className="small muted">
              {cursor} of {hidden.length} · {mistakes} {mistakes === 1 ? 'slip' : 'slips'}
            </span>
            <button className="btn small ghost" onClick={hint}>
              <EyeIcon size={16} /> Show word
            </button>
          </div>
        </>
      ) : step < 3 ? (
        <>
          <div className="feedback good">
            <h3>{mistakes === 0 ? 'Perfect' : 'Well done'}</h3>
            <p>{mistakes === 0 ? 'No slips at all.' : `${mistakes} ${mistakes === 1 ? 'slip' : 'slips'}.`} Now more of the words will be hidden.</p>
          </div>
          <button className="btn primary block" onClick={() => reset(step + 1)}>
            Next step
          </button>
        </>
      ) : (
        <>
          <div className={`feedback ${passed ? 'good' : 'bad'}`}>
            <h3>{passed ? 'You know it' : 'Nearly there'}</h3>
            <p>
              {passed
                ? mistakes === 0
                  ? 'Recited from memory without a slip. It will come back for review at growing intervals so it stays with you.'
                  : `From memory with ${mistakes} ${mistakes === 1 ? 'slip' : 'slips'}. It will come back for review at growing intervals.`
                : `${mistakes} slips this time (up to ${allowed} is a pass). Try again now, or come back tomorrow.`}
            </p>
          </div>
          {passed ? (
            <button className="btn primary block" onClick={() => onDone(true)}>
              <CheckIcon size={18} /> Done
            </button>
          ) : (
            <div className="stack">
              <button className="btn primary block" onClick={() => reset(3, attempt + 1)}>
                <RepeatIcon size={18} /> Try again
              </button>
              <button className="btn block" onClick={() => onDone(false)}>
                Finish for now
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
