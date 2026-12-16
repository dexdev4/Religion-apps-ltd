import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { MONTHS } from '../content/months';
import type { Reading } from '../content/types';
import { ArrowRight, CheckIcon, ChevronLeft, ChevronRight } from '../components/Icons';
import { Segmented, TopBar } from '../components/ui';
import { bookName } from '../lib/bible';
import { daysByBook, planYear, searchDays } from '../lib/calendar';
import { addDays, formatLong, formatShort, fromKey, monthName, parts, type DayKey } from '../lib/dates';
import {
  canOpenDay, closesOn, dayPlanFor, dayState, formatReading, formatReadings, monthDays, readingsFor, type DayState,
} from '../lib/plan';
import { useStore, useToday } from '../lib/store';

const DOW = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

type View = 'date' | 'book';

/** Where a day opens from the calendar: its session, or the same session as practice if it isn't open. */
function sessionLink(key: DayKey, state: DayState): string {
  return canOpenDay(state) ? `/session/${key}?from=calendar` : `/session/${key}?practice=1&from=calendar`;
}

function useDayState() {
  const today = useToday();
  const days = useStore((s) => s.days);
  const preview = useStore((s) => s.settings.preview);
  return (key: DayKey) => dayState(key, today, !!days[key], preview);
}

/**
 * Every day of the plan year in one place: pick a month and a day, find a day by date, passage or subject, or
 * browse by book. Days that aren't open can be gone through as practice.
 */
export default function Calendar() {
  const today = useToday();
  const canon = useStore((s) => s.settings.canon);
  const year = planYear(today);
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const view: View = params.get('v') === 'book' ? 'book' : 'date';
  const thisMonth = parts(today).year === year ? parts(today).month : 1;
  const month = Math.min(12, Math.max(1, Number(params.get('m')) || thisMonth));
  const selected = params.get('d') ?? (parts(today).year === year && parts(today).month === month ? today : null);

  // The calendar's place is kept in the address, so coming back from a day returns to the same spot.
  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v == null || v === '') next.delete(k);
      else next.set(k, v);
    }
    setParams(next, { replace: true });
  };

  const hits = useMemo(() => searchDays(query, year, canon), [query, year, canon]);

  return (
    <div className="screen no-tabs">
      <TopBar title="Calendar" back="/" />
      <div style={{ marginBottom: 14 }}>
        <div className="eyebrow">Every day of {year}</div>
        <p className="small muted" style={{ margin: 0 }}>
          Pick any day's session by date, or find one by passage or subject.
        </p>
      </div>
      <input
        className="search"
        type="search"
        placeholder="Search: March 5, Romans 8, burning bush…"
        aria-label="Search the year's sessions"
        value={query}
        onChange={(e) => update({ q: e.target.value })}
      />

      {query.trim() ? (
        <section className="mt-16" aria-live="polite">
          <h2 className="tag" style={{ marginBottom: 6 }}>
            {hits.length ? `${hits.length === 60 ? '60+' : hits.length} ${hits.length === 1 ? 'day' : 'days'}` : 'No days found'}
          </h2>
          {hits.length > 0 ? (
            <div className="card flat tight list">
              {hits.map((h) => (
                <DayItem key={h.key} dayKey={h.key} reading={h.reading} showDate />
              ))}
            </div>
          ) : (
            <p className="small muted">Try a date such as “June 12”, a book and chapter such as “Psalm 23”, or a word such as “Moses”.</p>
          )}
        </section>
      ) : (
        <>
          <div className="mt-16">
            <Segmented<View>
              label="Find a day"
              value={view}
              onChange={(v) => update({ v: v === 'date' ? null : v })}
              options={[
                { value: 'date', label: 'By date' },
                { value: 'book', label: 'By Bible book' },
              ]}
            />
          </div>
          {view === 'date' ? (
            <ByDate year={year} month={month} selected={selected} onMonth={(m) => update({ m: String(m), d: null })} onSelect={(d) => update({ d })} />
          ) : (
            <ByBook year={year} open={params.get('b')} onOpen={(b) => update({ b })} />
          )}
        </>
      )}
    </div>
  );
}

function ByDate({ year, month, selected, onMonth, onSelect }: {
  year: number;
  month: number;
  selected: DayKey | null;
  onMonth: (m: number) => void;
  onSelect: (d: DayKey) => void;
}) {
  const stateOf = useDayState();
  const canon = useStore((s) => s.settings.canon);
  const keys = monthDays(year, month);
  const offset = (fromKey(keys[0]).getDay() + 6) % 7;
  const plan = MONTHS[month - 1];
  const chosen = selected && parts(selected).month === month && dayPlanFor(selected) ? selected : null;

  return (
    <>
      <div className="month-chips mt-16" role="tablist" aria-label="Month">
        {SHORT_MONTHS.map((m, i) => (
          <button
            key={m}
            role="tab"
            aria-selected={month === i + 1}
            aria-label={monthName(i + 1)}
            className={`chip ${month === i + 1 ? 'gold' : 'outline'}`}
            onClick={() => onMonth(i + 1)}
          >
            {m}
          </button>
        ))}
      </div>

      <section className="card mt-16">
        <div className="row-between" style={{ marginBottom: 12 }}>
          <button className="icon-btn" aria-label="Previous month" disabled={month === 1} onClick={() => onMonth(month - 1)}>
            <ChevronLeft size={20} />
          </button>
          <div className="center">
            <h2 className="plain" style={{ fontWeight: 650, fontSize: 'inherit', margin: 0 }}>{monthName(month)} {year}</h2>
            <div className="tiny muted">{plan.title}</div>
          </div>
          <button className="icon-btn" aria-label="Next month" disabled={month === 12} onClick={() => onMonth(month + 1)}>
            <ChevronRight size={20} />
          </button>
        </div>
        <div className="cal">
          {DOW.map((d, i) => <div key={i} className="dow" aria-hidden="true">{d}</div>)}
          {Array.from({ length: offset }, (_, i) => <div key={`x${i}`} />)}
          {keys.map((k) => {
            const st = stateOf(k);
            const day = parts(k).day;
            if (!dayPlanFor(k)) {
              return (
                <div key={k} className={`d ${st}`}>
                  <span aria-hidden="true">{day}</span>
                  <span className="sr-only">{`${formatLong(k)}: no session`}</span>
                </div>
              );
            }
            return (
              <button
                key={k}
                className={`d ${st} ${k === chosen ? 'selected' : ''}`}
                aria-pressed={k === chosen}
                aria-label={`${formatLong(k)}: ${dayPlanFor(k)!.title}`}
                onClick={() => onSelect(k)}
              >
                {day}
              </button>
            );
          })}
        </div>
      </section>

      {chosen && <DayCard dayKey={chosen} />}

      <section className="mt-24">
        <h2 className="tag" style={{ marginBottom: 6 }}>Every day in {monthName(month)}</h2>
        <div className="card flat tight list">
          {keys.filter((k) => dayPlanFor(k)).map((k) => (
            <DayItem key={k} dayKey={k} />
          ))}
        </div>
        <p className="tiny muted center">{plan.theme} · {formatReadings(readingsFor(plan, canon))}</p>
      </section>
    </>
  );
}

/** The chosen day: what it reads, whether it counts, and the button to go through it. */
function DayCard({ dayKey }: { dayKey: DayKey }) {
  const canon = useStore((s) => s.settings.canon);
  const result = useStore((s) => s.days[dayKey]);
  const st = useDayState()(dayKey);
  const plan = dayPlanFor(dayKey)!;
  const { year, month } = parts(dayKey);
  const note: Record<DayState, string> = {
    done: result ? `Done · quiz ${result.correct} of ${result.total} correct. You can go through it again.` : 'Done.',
    today: "Today's session.",
    open: `Open to catch up until ${formatShort(addDays(closesOn(year, month), -1))}.`,
    upcoming: `Opens on ${formatLong(dayKey)}. You can go through it now as practice; it won't count toward your streak or progress.`,
    missed: "This day has closed. You can still go through it as practice; it won't count toward your streak or progress.",
    rest: '',
    unwritten: '',
  };
  const counts = canOpenDay(st);
  return (
    <div className="card hero stack mt-16">
      <div className="row-between">
        <span className="eyebrow" style={{ margin: 0 }}>Day {plan.day} · {formatShort(dayKey)}</span>
        {st === 'done' && <span className="chip good"><CheckIcon size={14} /> Done</span>}
        {!counts && <span className="chip outline">Practice</span>}
      </div>
      <h2 className="title-lg">{plan.title}</h2>
      <div className="muted">{formatReadings(readingsFor(plan, canon))}</div>
      <p className="small muted" style={{ margin: 0 }}>{note[st]}</p>
      <Link to={sessionLink(dayKey, st)} className={`btn block ${st === 'done' ? '' : 'primary'}`}>
        {st === 'done' ? 'Go through it again' : counts ? 'Start this session' : 'Go through it as practice'}
        {st !== 'done' && <ArrowRight size={18} />}
      </Link>
    </div>
  );
}

function DayItem({ dayKey, reading, showDate }: { dayKey: DayKey; reading?: Reading; showDate?: boolean }) {
  const canon = useStore((s) => s.settings.canon);
  const st = useDayState()(dayKey);
  const plan = dayPlanFor(dayKey);
  if (!plan) return null;
  const what = reading ? formatReading(reading) : formatReadings(readingsFor(plan, canon));
  return (
    <Link to={sessionLink(dayKey, st)} className="list-item">
      <div className="order-num" style={{ width: 34, height: 34, fontSize: 13 }}>
        {st === 'done' ? <CheckIcon size={16} /> : parts(dayKey).day}
      </div>
      <div className="grow">
        <div style={{ fontWeight: 600 }}>{plan.title}</div>
        <div className="small muted">
          {showDate && `${formatShort(dayKey)} · `}
          {what}
          {st === 'today' && ' · today'}
          {!canOpenDay(st) && ' · practice'}
        </div>
      </div>
      <ChevronRight className="muted" size={18} />
    </Link>
  );
}

function ByBook({ year, open, onOpen }: { year: number; open: string | null; onOpen: (b: string | null) => void }) {
  const canon = useStore((s) => s.settings.canon);
  const books = useMemo(() => daysByBook(year, canon), [year, canon]);
  return (
    <section className="mt-16">
      <div className="card flat tight list">
        {books.map(({ book, days }) => {
          const expanded = open === book;
          const first = days[0].key;
          return (
            <div key={book}>
              <button
                className="list-item"
                style={{ width: '100%', textAlign: 'left' }}
                aria-expanded={expanded}
                onClick={() => onOpen(expanded ? null : book)}
              >
                <span className="grow" style={{ fontWeight: 600 }}>{bookName(book)}</span>
                <span className="small muted">
                  {monthName(parts(first).month)} · {days.length} {days.length === 1 ? 'day' : 'days'}
                </span>
                <ChevronRight size={18} className="muted" style={{ transform: expanded ? 'rotate(90deg)' : undefined }} />
              </button>
              {expanded && (
                <div className="list" style={{ paddingLeft: 8 }}>
                  {days.map(({ key, reading }) => (
                    <DayItem key={key} dayKey={key} reading={reading} showDate />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

