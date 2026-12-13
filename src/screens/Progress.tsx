import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MONTHS } from '../content/months';
import { artifactForMonth } from '../content/artifacts';
import { ChevronLeft, ChevronRight, FlameIcon } from '../components/Icons';
import { Bar, TierBadge } from '../components/ui';
import { formatLong, fromKey, monthName, parts } from '../lib/dates';
import { focusFor } from '../lib/focus';
import { dayState, isRestDay, isWritten, monthDays, planDays, type DayState } from '../lib/plan';
import { useStore, useToday } from '../lib/store';
import { bestStreak, currentStreak, GRACE_DAYS_PER_MONTH } from '../lib/streak';

const DOW = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** What a screen reader hears for each calendar day. */
const STATE_LABEL: Record<DayState, string> = {
  done: 'done',
  today: 'today',
  open: 'open to catch up',
  missed: 'closed',
  upcoming: 'not open yet',
  rest: 'rest day',
  unwritten: 'no session',
};

export default function Progress() {
  const today = useToday();
  const days = useStore((s) => s.days);
  const activity = useStore((s) => s.activity);
  const memory = useStore((s) => s.memory);
  const reviews = useStore((s) => s.reviews);
  const preview = useStore((s) => s.settings.preview);
  const focus = focusFor(today, preview);
  const [view, setView] = useState(() => focus ?? { year: parts(today).year, month: parts(today).month });

  const active = new Set(Object.keys(activity));
  const streak = currentStreak(active, today, isRestDay);
  const best = bestStreak(active, today, isRestDay);
  const results = Object.values(days);
  const answered = results.reduce((n, r) => n + r.total, 0);
  const correct = results.reduce((n, r) => n + r.correct, 0);
  const learned = Object.values(memory).filter((m) => m.status === 'review').length;
  // One per month, however many years it has been earned.
  const artifacts = new Set(Object.entries(reviews).filter(([, r]) => r.tier).map(([ym]) => ym.slice(5))).size;

  const keys = monthDays(view.year, view.month);
  const offset = (fromKey(keys[0]).getDay() + 6) % 7;
  const step = (delta: number) => {
    let m = view.month + delta;
    let y = view.year;
    if (m < 1) { m = 12; y--; }
    if (m > 12) { m = 1; y++; }
    setView({ year: y, month: m });
  };

  return (
    <div className="screen">
      <div style={{ marginBottom: 18 }}>
        <div className="eyebrow">Your year</div>
        <h1 className="title-xl">Progress</h1>
      </div>

      <div className="card hero row" style={{ gap: 16 }}>
        <div className="big-check" style={{ width: 64, height: 64, margin: 0 }}>
          <FlameIcon size={30} />
        </div>
        <div className="grow">
          <div className="title-lg">{streak} {streak === 1 ? 'day' : 'days'}</div>
          <div className="small muted">
            Current streak · best {best}.{' '}
            {GRACE_DAYS_PER_MONTH === 1 ? 'One missed day' : `Up to ${GRACE_DAYS_PER_MONTH} missed days`} a month won't break it.
          </div>
        </div>
      </div>

      <div className="grid-2 mt-16">
        <div className="stat"><b>{results.length}</b><span>Days completed</span></div>
        <div className="stat"><b>{answered ? Math.round((correct / answered) * 100) : 0}%</b><span>Quiz accuracy</span></div>
        <div className="stat"><b>{learned}</b><span>Verses learned</span></div>
        <div className="stat"><b>{artifacts}</b><span>Artifacts earned</span></div>
      </div>

      <section className="card mt-16">
        <div className="row-between" style={{ marginBottom: 12 }}>
          <button className="icon-btn" aria-label="Previous month" onClick={() => step(-1)}><ChevronLeft size={20} /></button>
          <div className="center">
            <div style={{ fontWeight: 650 }}>{monthName(view.month)} {view.year}</div>
            <div className="tiny muted">{MONTHS[view.month - 1].title}</div>
          </div>
          <button className="icon-btn" aria-label="Next month" onClick={() => step(1)}><ChevronRight size={20} /></button>
        </div>
        <div className="cal">
          {DOW.map((d, i) => <div key={i} className="dow">{d}</div>)}
          {Array.from({ length: offset }, (_, i) => <div key={`x${i}`} />)}
          {keys.map((k) => {
            const st = dayState(k, today, !!days[k], preview);
            const label = parts(k).day;
            const cls = `d ${st}`;
            return st === 'done' || st === 'today' || st === 'open' ? (
              <Link key={k} to={`/session/${k}`} className={cls} aria-label={`${formatLong(k)}: ${STATE_LABEL[st]}`}>{label}</Link>
            ) : (
              <div key={k} className={cls}>
                <span aria-hidden="true">{label}</span>
                <span className="sr-only">{`${formatLong(k)}: ${STATE_LABEL[st]}`}</span>
              </div>
            );
          })}
        </div>
        {!isWritten(view.month) && <p className="small muted center" style={{ marginBottom: 0 }}>This month's sessions are still being written.</p>}
      </section>

      <section className="mt-24 stack">
        <h2 className="tag">The year</h2>
        <div className="card flat tight list">
          {MONTHS.map((m) => {
            const year = focus?.year ?? parts(today).year;
            const mk = planDays(year, m.month);
            const done = mk.filter((k) => days[k]).length;
            const review = reviews[`${year}-${String(m.month).padStart(2, '0')}`];
            return (
              <div key={m.month} className="list-item" style={{ alignItems: 'flex-start' }}>
                <div className="order-num" style={{ width: 30, height: 30, marginTop: 2 }}>{m.month}</div>
                <div className="grow stack" style={{ gap: 6 }}>
                  <div className="row-between">
                    <span style={{ fontWeight: 600 }}>{monthName(m.month)} · {m.title}</span>
                    {review?.tier && <TierBadge tier={review.tier} />}
                  </div>
                  {isWritten(m.month) ? (
                    <>
                      <Bar value={done / mk.length} label={`${monthName(m.month)} progress`} />
                      <span className="tiny muted">{done} of {mk.length} days · {artifactForMonth(m.month).name}</span>
                    </>
                  ) : (
                    <span className="tiny muted">{m.theme} · coming soon</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
