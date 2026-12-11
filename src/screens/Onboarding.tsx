import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, BookIcon, BookmarkIcon, GemIcon, RepeatIcon } from '../components/Icons';
import type { Canon } from '../lib/bible';
import { useStore } from '../lib/store';

export default function Onboarding() {
  const navigate = useNavigate();
  const update = useStore((s) => s.updateSettings);
  const [step, setStep] = useState(0);
  const [canon, setCanon] = useState<Canon | null>(null);

  const finish = () => {
    update({ canon: canon ?? 'catholic', onboarded: true });
    navigate('/', { replace: true });
  };

  return (
    <div className="screen no-tabs" style={{ minHeight: '100%', display: 'flex', flexDirection: 'column' }}>
      <div className="steps" style={{ marginBottom: 32, flex: 'none' }}>
        {[0, 1, 2].map((i) => <i key={i} className={i <= step ? 'on' : ''} />)}
      </div>

      {step === 0 && (
        <div className="stack-lg grow">
          <div>
            <div className="eyebrow">Welcome</div>
            <h1 className="title-xl">The whole Bible in a year, one month at a time.</h1>
          </div>
          <div className="stack">
            <Feature icon={<BookIcon />} title="About ten minutes a day" text="A short summary, a key passage and a quiz on the day's reading." />
            <Feature icon={<RepeatIcon />} title="Made to stick" text="Questions you miss come back on later days, until you've got them." />
            <Feature icon={<BookmarkIcon />} title="The verses that matter" text="A few key verses each month, practiced until you know them by heart." />
            <Feature icon={<GemIcon />} title="A collection to build" text="Pass each month's review to earn an artifact from that part of the story." />
          </div>
          <div className="grow" />
          <button className="btn primary block" onClick={() => setStep(1)}>
            Get started <ArrowRight size={18} />
          </button>
        </div>
      )}

      {step === 1 && (
        <div className="stack-lg grow">
          <div>
            <div className="eyebrow">Your Bible</div>
            <h1 className="title-xl">Which Bible do you read?</h1>
            <p className="muted" style={{ margin: '8px 0 0' }}>
              The reading plan and the lessons are the same for everyone. This only decides which books are included.
            </p>
          </div>
          <div className="stack">
            <Choice
              selected={canon === 'catholic'}
              onClick={() => setCanon('catholic')}
              title="Catholic"
              text="73 books, including Tobit, Judith, 1–2 Maccabees, Wisdom, Sirach and Baruch."
            />
            <Choice
              selected={canon === 'protestant'}
              onClick={() => setCanon('protestant')}
              title="Protestant"
              text="66 books."
            />
          </div>
          <p className="small muted" style={{ margin: 0 }}>You can change this at any time in Settings.</p>
          <div className="grow" />
          <button className="btn primary block" disabled={!canon} onClick={() => setStep(2)}>
            Continue <ArrowRight size={18} />
          </button>
        </div>
      )}

      {step === 2 && (
        <div className="stack-lg grow">
          <div>
            <div className="eyebrow">How it works</div>
            <h1 className="title-xl">Everyone on the same page.</h1>
          </div>
          <div className="card flat stack">
            <p style={{ margin: 0 }}>
              Each month the whole community reads the same section: Genesis and Exodus in January, the Gospels at Easter
              and Christmas, and the whole Bible by December. Then it starts again.
            </p>
            <p style={{ margin: 0 }}>
              Joining part-way through? Start with this month. The months you missed come round again next year.
            </p>
            <p className="muted small" style={{ margin: 0 }}>
              Missed a day? Each day stays open until the end of the following month.
            </p>
          </div>
          <div className="grow" />
          <button className="btn primary block" onClick={finish}>
            Begin <ArrowRight size={18} />
          </button>
        </div>
      )}
    </div>
  );
}

function Feature({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <div className="row" style={{ alignItems: 'flex-start', gap: 14 }}>
      <div className="big-check" style={{ width: 44, height: 44, margin: 0, flex: 'none', animation: 'none' }}>{icon}</div>
      <div>
        <div style={{ fontWeight: 650 }}>{title}</div>
        <div className="small muted">{text}</div>
      </div>
    </div>
  );
}

function Choice({ selected, onClick, title, text }: { selected: boolean; onClick: () => void; title: string; text: string }) {
  return (
    <button className={`option ${selected ? 'correct' : ''}`} onClick={onClick} aria-pressed={selected} style={{ alignItems: 'flex-start' }}>
      <span className="badge" style={{ marginTop: 2 }}>{selected ? '✓' : ''}</span>
      <span>
        <span style={{ display: 'block', fontWeight: 650 }}>{title}</span>
        <span className="small muted">{text}</span>
      </span>
    </button>
  );
}
