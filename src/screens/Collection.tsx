import { Component, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { LockIcon } from '../components/Icons';
import { PassageSheet } from '../components/Scripture';
import { TierBadge, TopBar } from '../components/ui';
import { ARTIFACTS, artifactForMonth } from '../content/artifacts';
import { formatRef } from '../lib/bible';
import { monthName } from '../lib/dates';
import { focusFor } from '../lib/focus';
import { TIER_RANK, isWritten, previousOpenMonth, previewYear, reviewOpen, type Tier } from '../lib/plan';
import { useStore, useToday, type ReviewResult } from '../lib/store';
import { InspectScene, ShelfScene, type ShelfItem } from '../three/scenes';

/** The best tier earned for a month in any year. */
function bestTier(reviews: Record<string, ReviewResult>, month: number): Tier | null {
  const mm = String(month).padStart(2, '0');
  let best: Tier | null = null;
  for (const [key, r] of Object.entries(reviews)) {
    if (key.endsWith(`-${mm}`) && r.tier && (!best || TIER_RANK[r.tier] > TIER_RANK[best])) best = r.tier;
  }
  return best;
}

function useItems(): ShelfItem[] {
  const reviews = useStore((s) => s.reviews);
  return ARTIFACTS.map((a) => ({ month: a.month, id: a.id, tier: bestTier(reviews, a.month), modeled: a.modeled }));
}

class CanvasBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed) {
      return (
        <div className="center small" style={{ color: '#d9cdb8', padding: 24, height: '100%', display: 'grid', placeItems: 'center' }}>
          3D view isn't available on this device.
        </div>
      );
    }
    return this.props.children;
  }
}

export default function Collection() {
  const { month } = useParams();
  const m = Number(month);
  if (month && m >= 1 && m <= 12) return <Inspect month={m} />;
  return <Shelf />;
}

function Shelf() {
  const navigate = useNavigate();
  const items = useItems();
  const earned = items.filter((i) => i.tier).length;
  return (
    <div className="screen">
      <TopBar title="Collection" right={<span className="small muted" style={{ width: 44, textAlign: 'right' }}>{earned}/12</span>} />
      <p className="muted small" style={{ margin: '0 0 14px' }}>
        Pass a month's review to unveil its artifact. Your score sets the plinth: bronze, silver or gold. Tap one to look closer.
      </p>
      <div className="canvas-wrap" style={{ aspectRatio: '1 / 0.82' }}>
        <CanvasBoundary>
          <ShelfScene items={items} onSelect={(mo) => navigate(`/collection/${mo}`)} />
        </CanvasBoundary>
      </div>
      <div className="list mt-16">
        {items.map((item) => {
          const a = artifactForMonth(item.month)!;
          return (
            <Link key={item.month} to={`/collection/${item.month}`} className="list-item">
              <div className="grow">
                <div className="tiny muted">{monthName(item.month)}</div>
                <div style={{ fontWeight: 600, color: item.tier ? undefined : 'var(--ink-2)' }}>{a.name}</div>
              </div>
              {item.tier ? <TierBadge tier={item.tier} /> : <LockIcon size={18} className="muted" />}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

function Inspect({ month }: { month: number }) {
  const today = useToday();
  const preview = useStore((s) => s.settings.preview);
  const reviews = useStore((s) => s.reviews);
  const items = useItems();
  const item = items[month - 1];
  const artifact = artifactForMonth(month)!;
  const [openRef, setOpenRef] = useState<string | null>(null);

  const focus = focusFor(today, preview);
  // This month's review, last month's while it stays open, or else the next time this month comes round.
  const prev = previousOpenMonth(today, preview);
  const year = focus?.month === month ? focus.year : prev?.month === month ? prev.year : previewYear(today, month);
  const ym = `${year}-${String(month).padStart(2, '0')}`;
  const canReview = reviewOpen(year, month, today, preview);
  const result = Object.entries(reviews)
    .filter(([k]) => k.endsWith(`-${String(month).padStart(2, '0')}`))
    .sort((a, b) => b[1].best - a[1].best)[0]?.[1];

  return (
    <div className="screen no-tabs">
      <TopBar title={monthName(month)} back="/collection" />
      <div className="canvas-wrap" style={{ height: 'min(62vh, 420px)' }}>
        <CanvasBoundary>
          <InspectScene item={item} />
        </CanvasBoundary>
      </div>
      <p className="tiny muted center" style={{ margin: '8px 0 0' }}>Drag to turn · pinch to zoom</p>

      <div className="card mt-16 stack">
        <div className="row-between">
          <div className="eyebrow" style={{ margin: 0 }}>{monthName(month)}</div>
          {item.tier && <TierBadge tier={item.tier} />}
        </div>
        <h2 className="title-md" style={{ margin: 0 }}>{artifact.name}</h2>
        {item.tier ? (
          <>
            <p className="serif" style={{ margin: 0 }}>{artifact.description}</p>
            {result && <div className="small muted">Best review score: {result.best}%</div>}
          </>
        ) : (
          <p className="muted" style={{ margin: 0 }}>
            {isWritten(month)
              ? `Veiled until you pass the ${monthName(month)} review with 60% or more.`
              : `Veiled. It arrives with the ${monthName(month)} readings.`}
          </p>
        )}
        <div className="row wrap" style={{ gap: 8 }}>
          {artifact.refs.map((r) => (
            <button key={r} className="chip" onClick={() => setOpenRef(r)}>{formatRef(r)}</button>
          ))}
        </div>
        {canReview && (!item.tier || item.tier !== 'gold') && (
          <Link to={`/review/${ym}`} className="btn gold block">
            {item.tier ? 'Retake the review for a better plinth' : `Take the ${monthName(month)} review`}
          </Link>
        )}
      </div>
      {openRef && <PassageSheet refStr={openRef} onClose={() => setOpenRef(null)} />}
    </div>
  );
}
