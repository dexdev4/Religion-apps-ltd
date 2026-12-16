import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, BookIcon, CheckIcon, FlameIcon, LockIcon, SpeakerIcon, StopIcon, XIcon } from '../components/Icons';
import { QuestionCard } from '../components/QuestionCard';
import { Passage, ReadingSheet } from '../components/Scripture';
import { VersePractice } from '../components/VersePractice';
import type { Question } from '../content/types';
import { formatRef } from '../lib/bible';
import { addDays, formatLong, formatShort, monthName, parts } from '../lib/dates';
import { useVerseText } from '../lib/hooks';
import { ListenBar } from '../components/ListenBar';
import { canListen, listen, listenState, passageParts, preparing, stop, stopIf, useListen } from '../lib/readAloud';
import { isDue } from '../lib/memory';
import {
  allQuestions, canOpenDay, dayPlanFor, dayQuestions, daySummary, dayState, formatReading, hiddenQuestionIds, isRestDay,
  memoryVerseById, memoryVerseForDay, readingsFor,
} from '../lib/plan';
import { dueCards } from '../lib/srs';
import { useStore, useToday } from '../lib/store';
import { currentStreak } from '../lib/streak';

type Step = 'summary' | 'passage' | 'quiz' | 'verse' | 'done';

interface QuizItem {
  q: Question;
  note?: string;
  review: boolean;
}

interface VerseTask {
  id: string;
  ref: string;
  mode: 'learn' | 'review';
  label: string;
  note?: string;
}

const REVIEWS_PER_SESSION = 4;

export default function Session() {
  const { date = '' } = useParams();
  const [search] = useSearchParams();
  const fromCalendar = search.get('from') === 'calendar';
  const today = useToday();
  const navigate = useNavigate();
  const settings = useStore((s) => s.settings);
  const days = useStore((s) => s.days);
  const plan = dayPlanFor(date);
  const state = plan ? dayState(date, today, !!days[date], settings.preview) : isRestDay(date) ? 'rest' : 'unwritten';

  // A day that isn't open can still be gone through as practice, from the calendar: nothing is recorded.
  const practice = !!plan && !canOpenDay(state) && search.get('practice') === '1';
  const leave = () => (fromCalendar ? navigate(-1) : navigate('/'));

  if (!plan || (!canOpenDay(state) && !practice)) {
    return (
      <div className="screen no-tabs">
        <div className="topbar">
          <button className="icon-btn" aria-label="Close" onClick={leave}>
            <XIcon />
          </button>
        </div>
        <div className="empty stack">
          <LockIcon size={36} style={{ margin: '0 auto' }} />
          <h1 className="title-lg">
            {state === 'upcoming' ? 'Not open yet' : state === 'missed' ? 'This day has closed' : state === 'rest' ? 'A day of rest' : 'Not available'}
          </h1>
          <p>
            {state === 'upcoming'
              ? `This session opens on ${formatLong(date)}.`
              : state === 'missed'
                ? 'Days stay open until the end of the following month. It will come round again next year.'
                : state === 'rest'
                  ? 'This date has no reading of its own. Use it to catch up on a day you missed.'
                  : "There's no session for this date yet."}
          </p>
          {plan && (state === 'upcoming' || state === 'missed') && (
            <Link to={`/session/${date}?practice=1${fromCalendar ? '&from=calendar' : ''}`} replace className="btn primary">
              Go through it as practice
            </Link>
          )}
          <Link to="/" className="btn">Back to Today</Link>
        </div>
      </div>
    );
  }

  return <SessionFlow date={date} practice={practice} opens={state === 'upcoming'} onLeave={leave} fromCalendar={fromCalendar} />;
}

interface FlowProps {
  date: string;
  /** Gone through from the calendar on a day that isn't open: answers and the day aren't recorded. */
  practice: boolean;
  /** For practice: whether the day is still to come (else it has closed). */
  opens: boolean;
  onLeave: () => void;
  fromCalendar: boolean;
}

function SessionFlow({ date, practice, opens, onLeave, fromCalendar }: FlowProps) {
  const today = useToday();
  const plan = dayPlanFor(date)!;
  const canon = useStore((s) => s.settings.canon);
  const answerQuestion = useStore((s) => s.answerQuestion);
  const completeDay = useStore((s) => s.completeDay);
  const startVerse = useStore((s) => s.startVerse);
  const recordVerse = useStore((s) => s.recordVerse);
  const activity = useStore((s) => s.activity);

  // Fix the session's contents when it opens, so they don't shift as answers are saved.
  const [quiz] = useState<QuizItem[]>(() => {
    const { cards } = useStore.getState();
    const own = dayQuestions(plan, canon).map((q) => ({ q, review: false }));
    if (practice) return own;
    const exclude = new Set([...plan.questions.map((q) => q.id), ...hiddenQuestionIds(canon)]);
    const reviews = dueCards(cards, today, REVIEWS_PER_SESSION, exclude)
      .map((id) => allQuestions().get(id))
      .filter((x): x is NonNullable<typeof x> => !!x)
      .map((info) => ({ q: info.question, review: true, note: `Review · from ${monthName(info.month)} ${info.day}` }));
    return [...own, ...reviews];
  });

  const [verseTask] = useState<VerseTask | null>(() => {
    if (practice) return null;
    const { memory, customVerses } = useStore.getState();
    const intro = memoryVerseForDay(date);
    if (intro && (!memory[intro.id] || memory[intro.id].status === 'learning')) {
      return { id: intro.id, ref: intro.ref, mode: 'learn', label: 'New memory verse', note: intro.note };
    }
    const due = Object.entries(memory)
      .filter(([, m]) => isDue(m, today))
      .sort(([, a], [, b]) => (a.due < b.due ? -1 : 1))[0];
    if (!due) return null;
    const [id, m] = due;
    const ref = memoryVerseById(id)?.ref ?? customVerses.find((c) => c.id === id)?.ref;
    if (!ref) return null;
    return { id, ref, mode: m.status === 'learning' ? 'learn' : 'review', label: 'Memory verse review', note: memoryVerseById(id)?.note };
  });

  const steps: Step[] = ['summary', 'passage', 'quiz', ...(verseTask ? (['verse'] as Step[]) : []), 'done'];
  const [step, setStep] = useState<Step>('summary');
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState({ correct: 0, total: 0 });
  const [sheet, setSheet] = useState(false);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [step, index]);

  const go = (s: Step) => setStep(s);

  const finishQuiz = () => {
    if (practice) return go('done');
    completeDay(date, score.correct, score.total);
    if (verseTask) {
      if (verseTask.mode === 'learn') startVerse(verseTask.id);
      go('verse');
    } else go('done');
  };

  const readings = readingsFor(plan, canon);
  const stepIndex = steps.indexOf(step);

  return (
    <div className="screen no-tabs">
      <div className="topbar" style={{ gap: 14 }}>
        <button className="icon-btn" aria-label="Close session" onClick={onLeave}>
          <XIcon />
        </button>
        <div
          className="steps"
          role="progressbar"
          aria-label="Session progress"
          aria-valuemin={1}
          aria-valuemax={steps.length}
          aria-valuenow={stepIndex + 1}
          aria-valuetext={`Step ${stepIndex + 1} of ${steps.length}`}
        >
          {steps.slice(0, -1).map((s, i) => (
            <i key={s} className={i < stepIndex || step === 'done' ? 'on' : i === stepIndex ? 'on' : ''} style={i === stepIndex && step !== 'done' ? { opacity: 0.55 } : undefined} />
          ))}
        </div>
        <span style={{ width: 10 }} />
      </div>

      {step === 'summary' && (
        <div className="stack-lg">
          <div>
            <div className="eyebrow">Day {plan.day} · {formatLong(date)}</div>
            <h1 className="title-xl">{plan.title}</h1>
          </div>
          {practice && (
            <p className="card flat tight small" style={{ margin: 0 }}>
              <b>Practice.</b> {opens ? `This day opens on ${formatLong(date)}` : 'This day has closed'}, so going through
              it now won't count toward your streak, progress or reviews.
            </p>
          )}
          <div className="row wrap">
            {readings.map((r) => (
              <span key={r.book} className="chip">{formatReading(r)}</span>
            ))}
          </div>
          <div className="reading">
            {daySummary(plan, canon).map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
          <button className="btn block" onClick={() => setSheet(true)}>
            <BookIcon size={18} /> {canListen() ? 'Read or listen to the full chapters' : 'Read the full chapters'}
          </button>
          <button className="btn primary block" onClick={() => go('passage')}>
            Continue <ArrowRight size={18} />
          </button>
          {sheet && <ReadingSheet readings={readings} onClose={() => setSheet(false)} />}
        </div>
      )}

      {step === 'passage' && <PassageStep refStr={plan.keyPassage} note={plan.keyNote} onNext={() => go('quiz')} />}

      {step === 'quiz' && quiz[index] && (
        <div className="stack-lg">
          <div className="row-between">
            <span className="small muted">
              Question {index + 1} of {quiz.length}
            </span>
            {quiz[index].review && <span className="chip gold tiny">Review</span>}
          </div>
          <QuestionCard
            key={quiz[index].q.id}
            question={quiz[index].q}
            note={quiz[index].note}
            onAnswered={(correct) => {
              if (!practice) answerQuestion(quiz[index].q.id, correct);
              if (!quiz[index].review) setScore((s) => ({ correct: s.correct + (correct ? 1 : 0), total: s.total + 1 }));
            }}
            nextLabel={index + 1 < quiz.length ? 'Next question' : verseTask ? 'On to the memory verse' : 'Finish'}
            onNext={() => (index + 1 < quiz.length ? setIndex(index + 1) : finishQuiz())}
          />
        </div>
      )}

      {step === 'verse' && verseTask && (
        <VerseStep
          task={verseTask}
          onDone={(passed) => {
            recordVerse(verseTask.id, passed);
            go('done');
          }}
          onSkip={() => go('done')}
        />
      )}

      {step === 'done' && (
        <DoneStep
          date={date}
          day={plan.day}
          score={score}
          streak={currentStreak(new Set(Object.keys(activity)), today, isRestDay)}
          practice={practice}
          onLeave={onLeave}
          fromCalendar={fromCalendar}
        />
      )}
    </div>
  );
}

function PassageStep({ refStr, note, onNext }: { refStr: string; note: string; onNext: () => void }) {
  const key = `passage:${refStr}`;
  const listening = useListen();
  const here = listening.key === key && listening.status !== 'idle';
  useEffect(() => () => stopIf(key), [key]);
  const start = async () => {
    preparing(key, formatRef(refStr));
    const parts = await passageParts(refStr);
    if (listenState().key !== key || listenState().status !== 'loading') return;
    listen({ key, label: formatRef(refStr), parts });
  };
  return (
    <div className="stack-lg">
      <div>
        <div className="eyebrow">Key passage</div>
        <div className="row-between">
          <h1 className="title-lg">{formatRef(refStr)}</h1>
          {canListen() && (
            <button className="btn small" onClick={() => (here ? stop() : start())}>
              {here ? <StopIcon size={16} /> : <SpeakerIcon size={16} />} {here ? 'Stop' : 'Listen'}
            </button>
          )}
        </div>
        <p className="muted" style={{ margin: '8px 0 0' }}>{note}</p>
      </div>
      <div className="card">
        <Passage refStr={refStr} reading={here && listening.part?.chapter ? { chapter: listening.part.chapter, verse: listening.part.verse } : undefined} />
      </div>
      <button className="btn primary block" onClick={onNext}>
        Start the quiz <ArrowRight size={18} />
      </button>
      <ListenBar owner={key} />
    </div>
  );
}

function VerseStep({ task, onDone, onSkip }: { task: VerseTask; onDone: (passed: boolean) => void; onSkip: () => void }) {
  const { data: text } = useVerseText(task.ref);
  return (
    <div className="stack-lg">
      <div>
        <div className="eyebrow">{task.label}</div>
        <h1 className="title-lg">{formatRef(task.ref)}</h1>
        {task.note && <p className="muted" style={{ margin: '8px 0 0' }}>{task.note}</p>}
      </div>
      {text ? (
        <VersePractice text={text} refLabel={formatRef(task.ref)} seed={task.id} mode={task.mode} onDone={onDone} />
      ) : (
        <p className="muted">Loading…</p>
      )}
      <button className="btn ghost block small" onClick={onSkip}>
        Skip for today
      </button>
    </div>
  );
}

function DoneStep({ date, day, score, streak, practice, onLeave, fromCalendar }: {
  date: string;
  day: number;
  score: { correct: number; total: number };
  streak: number;
  practice: boolean;
  onLeave: () => void;
  fromCalendar: boolean;
}) {
  const { year, month } = parts(date);
  // The next session, stepping over a rest day such as February 29.
  const next = isRestDay(addDays(date, 1)) ? addDays(date, 2) : addDays(date, 1);
  const nextPlan = dayPlanFor(next);
  const canon = useStore((s) => s.settings.canon);
  const first = readingsFor(dayPlanFor(date)!, canon)[0];
  const perfect = score.total > 0 && score.correct === score.total;
  return (
    <div className="stack-lg center" style={{ paddingTop: 24 }}>
      <div className="big-check">
        <CheckIcon size={44} />
      </div>
      <div>
        <div className="eyebrow">{monthName(month)} {year}</div>
        <h1 className="title-xl">{practice ? `Day ${day} practised` : `Day ${day} complete`}</h1>
      </div>
      {practice ? (
        <div className="stat" style={{ textAlign: 'left' }}>
          <b>
            {score.correct}/{score.total}
          </b>
          <span>{perfect ? 'Perfect quiz' : 'Quiz score'} · practice, not recorded</span>
        </div>
      ) : (
      <div className="grid-2" style={{ textAlign: 'left' }}>
        <div className="stat">
          <b>
            {score.correct}/{score.total}
          </b>
          <span>{perfect ? 'Perfect quiz' : 'Quiz score'}</span>
        </div>
        <div className="stat">
          <b className="row" style={{ gap: 6 }}>
            <FlameIcon size={22} style={{ color: 'var(--gold)' }} /> {streak}
          </b>
          <span>Day streak</span>
        </div>
      </div>
      )}
      {nextPlan && !practice && (
        <div className="card flat tight" style={{ textAlign: 'left' }}>
          <div className="tag">Next · {formatShort(next)}</div>
          <div style={{ fontWeight: 650 }}>{nextPlan.title}</div>
          <div className="small muted">{readingsFor(nextPlan, canon).map(formatReading).join('; ')}</div>
        </div>
      )}
      <button className="btn primary block" onClick={onLeave}>
        {fromCalendar ? 'Back to the calendar' : 'Back to Today'}
      </button>
      <Link to={`/read/${first.book}/${first.from}`} className="link-btn small">
        Read the day's chapters in full
      </Link>
    </div>
  );
}
