import React, { useEffect, useRef } from 'react';
import type { Strike, StrikeSummary } from '../types';
import { Icon } from './workspaceCore';
import { strikeDay } from './strikeDates';

/**
 * Provider strikes (approved "warn first, punish later"):
 * 1 strike = warning, 2 = Express off for 30 days, 3 = hidden for 7 days + admin review.
 * Each strike counts for 90 days.
 */
const LEVELS = [
  { title: 'All good', text: 'Normal listing and Express.' },
  { title: 'Warning', text: 'No penalty. A second strike turns Express off for 30 days.' },
  { title: 'Express off', text: "You're still listed for normal errands. Express comes back automatically." },
  { title: 'Listing paused', text: 'Hidden for at least 7 days, and until the Nyeri team has reviewed your account.' },
] as const;

const day = strikeDay;

export const StrikeDots: React.FC<{ count: number }> = ({ count }) => (
  <span className={`strike-dots lvl-${Math.min(count, 3)}`} aria-label={`${count} of 3 strikes`}>
    {[0, 1, 2].map((i) => (
      <i key={i} className={i < count ? 'on' : undefined} />
    ))}
  </span>
);

function adminLine(s: StrikeSummary): string {
  if (s.hidden && s.reviewPending && s.pausedUntil)
    return `${s.activeCount} active strikes: hidden. Waiting for your review; the earliest they can come back is ${day(s.pausedUntil)}.`;
  if (s.hidden && s.reviewPending) return `${s.activeCount} active strikes: the 7 days are over. Hidden until you review and clear the account.`;
  if (s.hidden && s.pausedUntil) return `Reviewed. Hidden until ${day(s.pausedUntil)}, then back automatically.`;
  if (s.level >= 2 && s.expressOffUntil) return `${s.activeCount} active strikes: Express off until ${day(s.expressOffUntil)}. Still listed for normal errands.`;
  if (s.level === 1) return '1 active strike: warning only, no penalty.';
  return 'No active strikes.';
}

function levelLine(s: StrikeSummary): string {
  if (s.hidden && s.reviewPending && s.pausedUntil)
    return `Your listing is hidden until at least ${day(s.pausedUntil)}, and then until the Nyeri team has reviewed your account. Errands you already accepted continue normally.`;
  if (s.hidden && s.reviewPending)
    return 'Your 7 days are over. Your listing comes back as soon as the Nyeri team finishes reviewing your account.';
  if (s.hidden && s.pausedUntil)
    return `The Nyeri team has reviewed your account. Your listing comes back on ${day(s.pausedUntil)}.`;
  if (s.level >= 2 && s.expressOffUntil) return `Express is off until ${day(s.expressOffUntil)}. You're still listed for normal errands.`;
  if (s.level === 1) {
    const st = s.strikes.find((x) => x.active);
    return `This is a warning only, nothing changes.${st ? ` It expires on ${day(st.expiresAt)}.` : ''}`;
  }
  return LEVELS[0].text;
}

/** Overview banner: only shown when the runner has at least one active strike. */
export const StrikeNotice: React.FC<{ summary: StrikeSummary | null; onOpen: () => void }> = ({ summary, onOpen }) => {
  if (!summary || (summary.activeCount === 0 && !summary.hidden)) return null;
  const lvl = (summary.hidden ? 3 : Math.min(summary.level, 3)) as 1 | 2 | 3;
  return (
    <section className={`card strike-notice lvl-${lvl}`} aria-labelledby="strike-notice-h" role="status">
      <StrikeDots count={summary.activeCount} />
      <div>
        <h2 id="strike-notice-h">
          {summary.activeCount} strike{summary.activeCount === 1 ? '' : 's'} ·{' '}
          {summary.hidden && summary.reviewPending && !summary.pausedUntil ? 'Waiting for review' : LEVELS[lvl].title}
        </h2>
        <p>{levelLine(summary)}</p>
      </div>
      <button type="button" className="btn btn-sm" onClick={onOpen}>
        See why <Icon name="arrow" />
      </button>
    </section>
  );
};

const StrikeRow: React.FC<{ s: Strike; action?: React.ReactNode }> = ({ s, action }) => (
  <li className={`strike-row${s.active ? '' : ' is-old'}`}>
    <span>
      <b>{s.reason}</b>
      <small>
        Given {day(s.createdAt)} ·{' '}
        {s.removedAt ? `Removed ${day(s.removedAt)}` : s.active ? `Expires ${day(s.expiresAt)}` : `Expired ${day(s.expiresAt)}`}
      </small>
    </span>
    {action}
  </li>
);

/** Performance page: the full record with the ladder, reasons and expiry dates. */
export const StrikeRecord: React.FC<{ summary: StrikeSummary | null }> = ({ summary }) => {
  const n = summary?.activeCount ?? 0;
  // Current rung: a paused listing stays on "Paused" even if a strike has since expired.
  const lvl = summary ? (summary.hidden ? 3 : Math.min(summary.level, 3)) : 0;
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.hash === '#strikes') {
      ref.current?.scrollIntoView?.({ block: 'start' });
    }
  }, []);
  return (
    <section ref={ref} className="card strike-record" id="strikes" aria-labelledby="strike-record-h">
      <div className="card-head">
        <div>
          <h2 id="strike-record-h">Your record</h2>
          <p className="sub">Strikes come from customer reports that an admin upholds. Each one disappears after 90 days.</p>
        </div>
        <StrikeDots count={n} />
      </div>
      {summary ? (
        <div className="strike-status">
          <div className="strike-status-big">
            You have {n} strike{n === 1 ? '' : 's'}
            <span className={`strike-badge lvl-${lvl}`}>{LEVELS[lvl].title}</span>
          </div>
          <p className="note">{levelLine(summary)}</p>
        </div>
      ) : (
        <p className="note">Loading…</p>
      )}
      <details className="strike-howto">
        <summary>How strikes work</summary>
        <ol className="strike-ladder">
          {LEVELS.map((l, i) => (
            <li key={l.title} className={`${summary && i === lvl ? 'is-now' : ''} lvl-${i}`}>
              <span className="num">{i === 0 ? '0' : i} strike{i === 1 ? '' : 's'}</span>
              <b>{i === 2 ? 'Express off · 30 days' : i === 3 ? 'Paused · 7 days' : l.title}</b>
              {summary && i === lvl ? <em className="strike-here">You are here</em> : null}
            </li>
          ))}
        </ol>
      </details>
      {summary && summary.strikes.length > 0 && (
        <ul className="strike-list">
          {summary.strikes.map((s) => (
            <StrikeRow key={s.id} s={s} />
          ))}
        </ul>
      )}
    </section>
  );
};

/** Admin provider page: strikes with a Remove button for mistakes. */
export const AdminStrikeCard: React.FC<{
  summary: StrikeSummary | null;
  busyId: string | null;
  onRemove: (s: Strike) => void;
  onClearReview?: () => void;
}> = ({ summary, busyId, onRemove, onClearReview }) => (
  <section className="card strike-record is-admin" aria-labelledby="admin-strikes-h">
    <div className="card-head">
      <div>
        <h2 id="admin-strikes-h">Strikes</h2>
        <p className="sub">{summary ? adminLine(summary) : 'Loading…'}</p>
      </div>
      <StrikeDots count={summary?.activeCount ?? 0} />
    </div>
    {summary?.reviewPending && (
      <div className="strike-review">
        <p>
          <b>Waiting for your review.</b> Check the reports below. If the runner can keep working, clear them:
          {summary.pausedUntil
            ? ` they come back on ${day(summary.pausedUntil)} when the 7-day pause ends.`
            : ' they come back straight away.'}{' '}
          If not, suspend the account instead.
        </p>
        <button type="button" className="btn btn-sm btn-primary" disabled={busyId === 'review'} onClick={onClearReview}>
          Cleared after review
        </button>
      </div>
    )}
    {summary && summary.strikes.length > 0 ? (
      <ul className="strike-list">
        {summary.strikes.map((s) => (
          <StrikeRow
            key={s.id}
            s={s}
            action={
              s.active ? (
                <button type="button" className="btn btn-sm btn-ghost-danger" disabled={busyId === s.id} onClick={() => onRemove(s)}>
                  Remove
                </button>
              ) : null
            }
          />
        ))}
      </ul>
    ) : (
      <p className="note">No strikes. Strikes are added when you uphold a report as Standard.</p>
    )}
  </section>
);
