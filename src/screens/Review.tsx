import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { artifactForMonth, withThe } from '../content/artifacts';
import { getMonth } from '../content/months';
import { ArrowRight, GemIcon, LockIcon, XIcon } from '../components/Icons';
import { QuestionCard } from '../components/QuestionCard';
import { TierBadge } from '../components/ui';
import { monthName } from '../lib/dates';
import { monthQuestions, reviewOpen, tierFor } from '../lib/plan';
import { shuffled } from '../lib/random';
import { useStore, useToday } from '../lib/store';

const COUNT = 15;

export default function Review() {
  const { ym = '' } = useParams();
  const navigate = useNavigate();
  const today = useToday();
  const preview = useStore((s) => s.settings.preview);
  const canon = useStore((s) => s.settings.canon);
  const reviews = useStore((s) => s.reviews);
  const recordReview = useStore((s) => s.recordReview);
  const answerQuestion = useStore((s) => s.answerQuestion);
  const [year, month] = ym.split('-').map(Number);
  const plan = month ? getMonth(month) : undefined;
  const artifact = month ? artifactForMonth(month) : undefined;
  const open = !!plan && reviewOpen(year, month, today, preview);
  const prev = reviews[ym];

  const [phase, setPhase] = useState<'intro' | 'quiz' | 'result'>('intro');
  const [questions, setQuestions] = useState(() => shuffled(monthQuestions(month, canon), `${ym}-${Date.now()}`).slice(0, COUNT));
  const [index, setIndex] = useState(0);
  const [correct, setCorrect] = useState(0);
  // The best result from before this attempt, kept for the result screen (the store updates when it is saved).
  const [earlier, setEarlier] = useState<typeof prev | undefined>(undefined);

  if (!plan || !artifact || !open) {
    return (
      <div className="screen no-tabs">
        <div className="topbar">
          <button className="icon-btn" aria-label="Close" onClick={() => navigate('/')}><XIcon /></button>
        </div>
        <div className="empty stack">
          <LockIcon size={36} style={{ margin: '0 auto' }} />
          <h1 className="title-lg">Review not open</h1>
          <p>Each month's review opens three days before the month ends, and stays open until the end of the next month.</p>
          <Link to="/" className="btn primary">Back to Today</Link>
        </div>
      </div>
    );
  }

  const percent = Math.round((correct / questions.length) * 100);
  const tier = tierFor(percent);

  return (
    <div className="screen no-tabs">
      <div className="topbar" style={{ gap: 14 }}>
        <button className="icon-btn" aria-label="Close" onClick={() => navigate('/')}><XIcon /></button>
        {phase === 'quiz' && (
          <div className="steps">
            {questions.map((q, i) => <i key={q.id} className={i <= index ? 'on' : ''} />)}
          </div>
        )}
        <span style={{ width: 10 }} />
      </div>

      {phase === 'intro' && (
        <div className="stack-lg">
          <div>
            <div className="eyebrow">{monthName(month)} {year} · month review</div>
            <h1 className="title-xl">{plan.title}</h1>
          </div>
          <div className="card hero row" style={{ gap: 16 }}>
            <div className="big-check" style={{ width: 64, height: 64, margin: 0 }}><GemIcon size={30} /></div>
            <div className="grow">
              <div className="title-md">{artifact.name}</div>
              <div className="small muted">Score 60% or more to add it to your collection.</div>
            </div>
          </div>
          <div className="card flat stack small">
            <div className="row-between"><span><span className="tier bronze">Bronze</span></span><span>60% or more</span></div>
            <div className="row-between"><span><span className="tier silver">Silver</span></span><span>80% or more</span></div>
            <div className="row-between"><span><span className="tier gold">Gold</span></span><span>95% or more</span></div>
            <p className="muted" style={{ margin: 0 }}>{COUNT} questions from across the month. Take it as often as you like: your best result counts.</p>
          </div>
          {prev && (
            <p className="center small muted" style={{ margin: 0 }}>
              Best so far: {prev.best}% {prev.tier && <>· <TierBadge tier={prev.tier} /></>}
            </p>
          )}
          <button className="btn primary block" onClick={() => setPhase('quiz')}>
            Begin <ArrowRight size={18} />
          </button>
        </div>
      )}

      {phase === 'quiz' && questions[index] && (
        <div className="stack-lg">
          <span className="small muted">Question {index + 1} of {questions.length}</span>
          <QuestionCard
            key={questions[index].id}
            question={questions[index]}
            onAnswered={(ok) => {
              answerQuestion(questions[index].id, ok);
              if (ok) setCorrect((c) => c + 1);
            }}
            nextLabel={index + 1 < questions.length ? 'Next question' : 'See my result'}
            onNext={() => {
              if (index + 1 < questions.length) setIndex(index + 1);
              else {
                const finalPercent = Math.round((correct / questions.length) * 100);
                setEarlier(prev);
                recordReview(ym, finalPercent, tierFor(finalPercent));
                setPhase('result');
              }
            }}
          />
        </div>
      )}

      {phase === 'result' && (
        <div className="stack-lg center" style={{ paddingTop: 16 }}>
          <div className="big-check"><GemIcon size={40} /></div>
          <div>
            <div className="eyebrow">{monthName(month)} review</div>
            <h1 className="title-xl">{percent}%</h1>
            <p className="muted" style={{ margin: '6px 0 0' }}>{correct} of {questions.length} correct</p>
          </div>
          {tier ? (
            <div className="card hero stack">
              <div><TierBadge tier={tier} /></div>
              <div className="title-md">{artifact.name}</div>
              <p className="small muted" style={{ margin: 0 }}>
                {earlier?.tier && earlier.best >= percent ? 'Your earlier, better result still stands.' : 'Added to your collection.'}
              </p>
              <Link to={`/collection/${month}`} className="btn gold block">See it in your collection</Link>
            </div>
          ) : (
            <div className="card flat">
              <p style={{ margin: 0 }}>You need 60% to earn {withThe(artifact)}. The questions you missed will come back in your daily sessions, so try again in a day or two.</p>
            </div>
          )}
          <button
            className="btn block"
            onClick={() => {
              setQuestions(shuffled(monthQuestions(month, canon), `${ym}-${Date.now()}`).slice(0, COUNT));
              setIndex(0);
              setCorrect(0);
              setPhase('intro');
            }}
          >
            Take it again
          </button>
          <Link to="/" className="link-btn small">Back to Today</Link>
        </div>
      )}
    </div>
  );
}
