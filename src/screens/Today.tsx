import { Link, useNavigate } from 'react-router-dom';
import { artifactForMonth, withThe } from '../content/artifacts';
import { getMonth } from '../content/months';
import { ArrowRight, CalendarIcon, ChevronRight, ClockIcon, FlameIcon, GearIcon, CheckIcon, BookmarkIcon } from '../components/Icons';
import { Ring } from '../components/ui';
import { addDays, diffDays, formatLong, formatShort, monthName, parts, type DayKey } from '../lib/dates';
import { featuredDay, focusFor } from '../lib/focus';
import { isDue } from '../lib/memory';
import {
  LAUNCH, allMemoryVerses, dayPlanFor, dayState, formatReadings, hiddenQuestionIds, isRestDay, planDays, readingsFor,
  closesOn, previousOpenMonth, reviewOpen,
} from '../lib/plan';
import { dueCards } from '../lib/srs';
import { useStore, useToday } from '../lib/store';
import { currentStreak } from '../lib/streak';

export default function Today() {
  const today = useToday();
  const navigate = useNavigate();
  const settings = useStore((s) => s.settings);
  const days = useStore((s) => s.days);
  const activity = useStore((s) => s.activity);
  const cards = useStore((s) => s.cards);
  const memory = useStore((s) => s.memory);
  const reviews = useStore((s) => s.reviews);
  const updateSettings = useStore((s) => s.updateSettings);

  const focus = focusFor(today, settings.preview);
  const streak = currentStreak(new Set(Object.keys(activity)), today, isRestDay);
  const dueQuestions = dueCards(cards, today, 99, hiddenQuestionIds(settings.canon)).length;
  const dueVerses = Object.values(memory).filter((m) => isDue(m, today)).length;

  const header = (
    <div className="row-between" style={{ marginBottom: 22 }}>
      <div>
        <div className="eyebrow" style={{ marginBottom: 2 }}>Scripture Year</div>
        <h1 className="plain small muted">{formatLong(today)}</h1>
      </div>
      <div className="row" style={{ gap: 4 }}>
        <span className="chip gold" title="Day streak" aria-label={`${streak} day streak`}>
          <FlameIcon size={15} /> {streak}
        </span>
        <Link to="/calendar" className="icon-btn" aria-label="Calendar: every day of the year">
          <CalendarIcon />
        </Link>
        <Link to="/settings" className="icon-btn" aria-label="Settings">
          <GearIcon />
        </Link>
      </div>
    </div>
  );


  const calendarCard = (
    <Link to="/calendar" className="card card-link row" style={{ gap: 14, marginBottom: 14 }}>
      <CalendarIcon className="muted" />
      <div className="grow">
        <div className="title-md">Every day of the year</div>
        <div className="small muted">Open any day's session by date, or find one by passage or subject</div>
      </div>
      <ChevronRight className="muted" />
    </Link>
  );

  if (!focus) {
    const { month } = parts(today);
    const beforeLaunch = today < LAUNCH;
    const plan = getMonth(beforeLaunch ? 1 : month);
    const daysLeft = diffDays(today, LAUNCH);
    return (
      <div className="screen">
        {header}
        <div className="card hero stack-lg">
          <div>
            <div className="eyebrow">{beforeLaunch ? 'Starting soon' : 'Coming soon'}</div>
            <h1 className="title-xl">
              {beforeLaunch ? 'The journey begins on January 1' : `${monthName(month)}: ${plan.title}`}
            </h1>
          </div>
          {beforeLaunch ? (
            <p className="muted" style={{ margin: 0 }}>
              {daysLeft === 1 ? 'Tomorrow' : `In ${daysLeft} days`}, everyone starts Genesis together. One section of the
              Bible each month, a short daily session, and the whole Bible by December.
            </p>
          ) : (
            <p className="muted" style={{ margin: 0 }}>
              This month's daily sessions are still being written. You can read {plan.title} in the Read tab, and keep up
              your reviews.
            </p>
          )}
          <button className="btn primary block" onClick={() => updateSettings({ preview: true })}>
            Preview January now <ArrowRight size={18} />
          </button>
        </div>
        <div className="mt-16">{calendarCard}</div>
        <HowItWorks />
      </div>
    );
  }

  const plan = getMonth(focus.month);
  // Only dates with a written session count: February 29 is a rest day.
  const keys = planDays(focus.year, focus.month);
  const doneCount = keys.filter((k) => days[k]).length;
  const featured = featuredDay(focus, today, days);
  const featuredPlan = featured ? dayPlanFor(featured) : undefined;
  const featuredDone = featured ? !!days[featured] : false;
  // Last month's unfinished days stay open until this month ends; they come first, since they close soonest.
  const prev = focus.early ? null : previousOpenMonth(today, settings.preview);
  const prevOpen = prev ? planDays(prev.year, prev.month).filter((k) => dayState(k, today, !!days[k], false) === 'open') : [];
  const catchUp = [
    ...prevOpen,
    ...keys.filter((k) => {
      if (k === featured) return false;
      const st = dayState(k, today, !!days[k], focus.early);
      return st === 'open' && (!focus.early || k < (featured ?? '9999'));
    }),
  ];
  const prevMonthKey = prev ? `${prev.year}-${String(prev.month).padStart(2, '0')}` : null;
  // Last month's review, until it closes, while it has not been passed.
  const showPrevReview = !!prev && !!prevMonthKey && !reviews[prevMonthKey]?.tier;
  const lastOpenDay = prev ? addDays(closesOn(prev.year, prev.month), -1) : null;
  const coming = keys.filter((k) => k > (featured ?? today) && !days[k]).slice(0, 3);
  const monthKey = `${focus.year}-${String(focus.month).padStart(2, '0')}`;
  const showReview = reviewOpen(focus.year, focus.month, today, settings.preview);
  const reviewResult = reviews[monthKey];
  const artifact = artifactForMonth(focus.month);
  const versesThisMonth = allMemoryVerses().filter((v) => v.month === focus.month);

  return (
    <div className="screen">
      {header}

      <Link to="/progress" className="card card-link row" style={{ gap: 16, marginBottom: 14 }}>
        <Ring value={doneCount / keys.length} label={`${doneCount}`} />
        <div className="grow">
          <div className="eyebrow" style={{ marginBottom: 2 }}>
            {monthName(focus.month)} {focus.early && '· preview'}
          </div>
          <div className="title-md serif" style={{ fontSize: 20 }}>{plan.title}</div>
          <div className="small muted">
            {plan.theme} · {doneCount} of {keys.length} days
          </div>
        </div>
        <ChevronRight className="muted" />
      </Link>

      {featured && featuredPlan ? (
        <div className="card hero stack" style={{ marginBottom: 14 }}>
          <div className="row-between">
            <span className="eyebrow" style={{ margin: 0 }}>
              {focus.early ? `Day ${featuredPlan.day}` : 'Today'} · {formatShort(featured)}
            </span>
            {featuredDone ? (
              <span className="chip good">
                <CheckIcon size={14} /> Done
              </span>
            ) : (
              <span className="chip">
                <ClockIcon size={14} /> ~10 min
              </span>
            )}
          </div>
          <h2 className="title-lg">{featuredPlan.title}</h2>
          <div className="muted">{formatReadings(readingsFor(featuredPlan, settings.canon))}</div>
          <button
            className={`btn block ${featuredDone ? '' : 'primary'} mt-8`}
            onClick={() => navigate(`/session/${featured}`)}
          >
            {featuredDone ? 'Go through it again' : "Start today's session"} {!featuredDone && <ArrowRight size={18} />}
          </button>
          {featuredDone && days[featured] && (
            <div className="small muted center">
              Quiz: {days[featured].correct} of {days[featured].total} correct
            </div>
          )}
        </div>
      ) : !focus.early && isRestDay(today) ? (
        <div className="card hero stack" style={{ marginBottom: 14 }}>
          <span className="eyebrow" style={{ margin: 0 }}>Today · {formatShort(today)}</span>
          <h2 className="title-lg">A day of rest</h2>
          <p className="muted" style={{ margin: 0 }}>
            {formatShort(today)} has no reading of its own, and it won't cost your streak.{' '}
            {catchUp.length > 0
              ? `You have ${catchUp.length} ${catchUp.length === 1 ? 'day' : 'days'} to catch up on.`
              : 'Spend a few minutes with your memory verses.'}
          </p>
          {catchUp.length > 0 ? (
            <button className="btn block primary mt-8" onClick={() => navigate(`/session/${catchUp[0]}`)}>
              Catch up on {formatShort(catchUp[0])} <ArrowRight size={18} />
            </button>
          ) : (
            <Link to="/memorize" className="btn block mt-8">
              Go over your memory verses
            </Link>
          )}
        </div>
      ) : (
        <div className="card stack center" style={{ marginBottom: 14 }}>
          <div className="big-check">
            <CheckIcon size={40} />
          </div>
          <h2 className="title-lg">All caught up</h2>
          <p className="muted" style={{ margin: 0 }}>Every day of {monthName(focus.month)} is done.</p>
        </div>
      )}

      {calendarCard}

      {showPrevReview && prev && (
        <Link to={`/review/${prevMonthKey}`} className="card card-link row" style={{ gap: 14, marginBottom: 14 }}>
          <div className="grow">
            <div className="eyebrow" style={{ marginBottom: 2 }}>{monthName(prev.month)} review</div>
            <div className="title-md">
              {reviews[prevMonthKey!] ? `Best so far: ${reviews[prevMonthKey!].best}%` : `Earn ${withThe(artifactForMonth(prev.month))}`}
            </div>
            <div className="small muted">Open until {formatShort(lastOpenDay!)}</div>
          </div>
          <ChevronRight className="muted" />
        </Link>
      )}

      {showReview && (
        <Link to={`/review/${monthKey}`} className="card card-link row" style={{ gap: 14, marginBottom: 14 }}>
          <div className="grow">
            <div className="eyebrow" style={{ marginBottom: 2 }}>Month review</div>
            <div className="title-md">{reviewResult ? `Best so far: ${reviewResult.best}%` : `Earn ${withThe(artifact)}`}</div>
            <div className="small muted">15 questions from the whole month</div>
          </div>
          <ChevronRight className="muted" />
        </Link>
      )}

      {(dueQuestions > 0 || dueVerses > 0) && (
        <div className="card tight row" style={{ gap: 12, marginBottom: 14 }}>
          <BookmarkIcon className="muted" />
          <div className="grow small">
            {dueVerses > 0 && (
              <div>
                <b>{dueVerses}</b> memory {dueVerses === 1 ? 'verse' : 'verses'} to review
              </div>
            )}
            {dueQuestions > 0 && (
              <div className="muted">
                {dueQuestions} earlier {dueQuestions === 1 ? 'question comes' : 'questions come'} back in your sessions
              </div>
            )}
          </div>
          {dueVerses > 0 && (
            <Link to="/memorize" className="btn small">
              Practice
            </Link>
          )}
        </div>
      )}

      {catchUp.length > 0 && (
        <section className="mt-24">
          <h3 className="tag" style={{ marginBottom: 6 }}>Catch up</h3>
          <div className="card flat tight list">
            {catchUp.slice(0, 5).map((k) => (
              <DayRow key={k} dayKey={k} showMonth={parts(k).month !== focus.month} />
            ))}
          </div>
          {catchUp.length > 5 && (
            <p className="small muted center" style={{ margin: '8px 0 0' }}>
              {catchUp.length - 5} more in <Link to="/progress">Progress</Link>
            </p>
          )}
        </section>
      )}

      {coming.length > 0 && (
        <section className="mt-24">
          <h3 className="tag" style={{ marginBottom: 6 }}>Coming up</h3>
          <div className="card flat tight list">
            {coming.map((k) => (
              <DayRow key={k} dayKey={k} dim={!focus.early} />
            ))}
          </div>
        </section>
      )}

      {versesThisMonth.length > 0 && (
        <p className="small muted center mt-24">
          {versesThisMonth.length} memory {versesThisMonth.length === 1 ? 'verse' : 'verses'} this month ·{' '}
          <Link to="/memorize">{versesThisMonth.length === 1 ? 'see it' : 'see them'}</Link>
        </p>
      )}
    </div>
  );
}

function DayRow({ dayKey, dim, showMonth }: { dayKey: DayKey; dim?: boolean; showMonth?: boolean }) {
  const plan = dayPlanFor(dayKey);
  const canon = useStore((s) => s.settings.canon);
  if (!plan) return null;
  const inner = (
    <>
      <div className="order-num" style={{ width: 34, height: 34, fontSize: 13 }}>{parts(dayKey).day}</div>
      <div className="grow">
        <div style={{ fontWeight: 600 }}>{plan.title}</div>
        <div className="small muted">
          {showMonth && `${formatShort(dayKey)} · `}
          {formatReadings(readingsFor(plan, canon))}
        </div>
      </div>
      {!dim && <ChevronRight className="muted" size={18} />}
    </>
  );
  return dim ? (
    <div className="list-item dim">{inner}</div>
  ) : (
    <Link to={`/session/${dayKey}`} className="list-item">{inner}</Link>
  );
}

export function HowItWorks() {
  return (
    <section className="mt-24 stack">
      <h3 className="tag">How it works</h3>
      <div className="card flat stack small">
        <p style={{ margin: 0 }}>
          <b>One section a month.</b> Everyone reads the same part of the Bible each month, and the plan repeats every
          year. Join any time; you'll pick up the earlier months next year.
        </p>
        <p style={{ margin: 0 }}>
          <b>About ten minutes a day.</b> A short summary, one key passage to read in full, and a quiz. Read the whole
          day's chapters too if you have time.
        </p>
        <p style={{ margin: 0 }}>
          <b>Built to stick.</b> Questions you miss come back on later days, and a few key verses each month are
          practiced until you know them by heart.
        </p>
        <p style={{ margin: 0 }}>
          <b>A collection to build.</b> Pass each month's review to earn an artifact from that part of the story.
        </p>
      </div>
      <p className="tiny muted center">Your progress stays on this device. No account needed.</p>
    </section>
  );
}
