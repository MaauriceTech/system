/**
 * Provider Overview: one calm column, same look as the customer Overview.
 * Intro (illustrated) → Needs you → On the go → Coming up → Earnings → Commission → Recent.
 *
 * "Needs you" lists only what nobody but the runner can move forward:
 *   1. Commission at or near the limit (listing paused / about to pause): pay with M-Pesa.
 *   2. New requests waiting for a reply, soonest to expire first: accept or decline.
 *   3. Accepted errands that are ready to start (not a future booking): start.
 * Work in progress and handovers waiting on the customer stay in "On the go".
 */
import { strikeDay } from './strikeDates';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Errand } from '../types';
import { AvatarContent, Icon, fmt, parseErrandDescription, timeAgo } from './workspaceCore';
import { HOUR, dayFmt, dayTagFor, slotFmt, ymdFmt } from './overviewShared';
import { OverviewHero } from './OverviewHero';
import './customerOverview.css';

export interface ProviderOverviewProps {
  userName: string;
  serviceType?: string;
  area?: string;
  rating: number;
  ratingCount: number;
  /** All-time 1–5 star counts from the stats API (drives the 5-star share in "All reviews"). */
  ratingDistribution?: { score: number; count: number }[];
  completedCount: number;
  errands: Errand[];
  /** Open requests, soonest to expire first. */
  requests: Errand[];
  requestLeftMs: (e: Errand) => number;
  isUpcoming: (e: Errand) => boolean;
  owedKes: number;
  commLevel: 'over' | 'warn' | 'ok';
  /** Owes KES 250–399: gentle "halfway" reminder. */
  commRemind?: boolean;
  /** Strike banner (1 = warning, 2 = Express off, 3 = paused); hidden with no strikes. */
  strikeNotice?: React.ReactNode;
  blockLimitKes: number;
  busyKey: string | null;
  customerName: (e: Errand) => string;
  customerAvatar: (e: Errand) => string | null;
  /** The approved "Your earnings" card, rendered as-is. */
  earnings: React.ReactNode;
  onNavigate: (to: string) => void;
  onAccept: (e: Errand) => void;
  onDecline: (e: Errand) => void;
  onStart: (e: Errand) => void;
  onComplete: (e: Errand) => void;
  onPay: () => void;
  /* Ideas round */
  isAvailable: boolean;
  availabilityBusy?: boolean;
  onGoOnline: () => void;
  expressEligible: boolean;
  acceptsExpress: boolean;
  verificationRequested: boolean;
  /** Set while 2+ strikes keep Express off (ISO date it comes back). */
  expressOffUntil?: string | null;
  expressBusy?: boolean;
  onRequestExpress: () => void;
  onToggleExpress: () => void;
}

const AUTO_CONFIRM_MS = 48 * HOUR;
const SOON_MS = 10 * 60 * 1000;
const COMING_MAX = 4;
const RECENT_MAX = 4;
/** Match backend RATING_THRESHOLD / MIN_RATED_ERRANDS (Express unlock without admin approval). */
const EXPRESS_RATING = 4.0;
const EXPRESS_MIN_RATED = 5;
const NUDGE_AFTER_MS = 24 * HOUR;
const WEEK_MS = 7 * 24 * HOUR;
const Stars: React.FC<{ score: number }> = ({ score }) => (
  <span className="ow-stars" aria-label={`${score} out of 5 stars`}>
    {[1, 2, 3, 4, 5].map((i) => (
      <i key={i} className={i <= score ? 'is-on' : ''} aria-hidden="true">
        ★
      </i>
    ))}
  </span>
);

const REVIEWS_PAGE = 10;

/**
 * "All reviews" side panel over the Overview: every written review, newest first.
 * Esc, the scrim and Close all shut it; focus goes to Close on open and back to the trigger after.
 */
const ReviewsPanel: React.FC<{
  reviews: Errand[];
  rating: number;
  ratingCount: number;
  /** Share of rated errands that got 5 stars (null with no ratings). */
  fiveStarPct: number | null;
  who: (e: Errand) => string;
  avatar: (e: Errand) => string | null;
  onClose: () => void;
}> = ({ reviews, rating, ratingCount, fiveStarPct, who, avatar, onClose }) => {
  const [shown, setShown] = useState(REVIEWS_PAGE);
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  // Latest onClose without re-running the open/close effect on every parent render.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (ev.key !== 'Tab' || !panelRef.current) return;
      // Keep Tab inside the panel while it is open.
      const f = panelRef.current.querySelectorAll<HTMLElement>('button:not([disabled])');
      if (!f.length) return;
      const first = f[0]!;
      const last = f[f.length - 1]!;
      if (ev.shiftKey && document.activeElement === first) {
        ev.preventDefault();
        last.focus();
      } else if (!ev.shiftKey && document.activeElement === last) {
        ev.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = prevOverflow;
      back?.focus?.();
    };
  }, []);

  return createPortal(
    <div className="ow-reviews-layer">
      <div className="ow-reviews-scrim" onClick={onClose} aria-hidden="true" />
      <aside
        ref={panelRef}
        className="ow-reviews-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ow-reviews-h"
      >
        <div className="ow-reviews-head">
          <h2 id="ow-reviews-h">What customers say</h2>
          <button ref={closeRef} type="button" className="ow-reviews-x" aria-label="Close" onClick={onClose}>
            <span aria-hidden="true">✕</span>
          </button>
        </div>
        <div className="ow-reviews-body">
          <div className="ow-reviews-tiles">
            <div className="ow-reviews-tile">
              <small>Average</small>
              <span className="ow-reviews-tile-v">
                <b>{ratingCount > 0 ? rating.toFixed(1) : '–'}</b>
                {ratingCount > 0 && <Stars score={Math.round(rating)} />}
              </span>
            </div>
            <div className="ow-reviews-tile">
              <small>Ratings</small>
              <b>{ratingCount}</b>
            </div>
            <div className="ow-reviews-tile">
              <small>5-star</small>
              <b>{fiveStarPct === null ? '–' : `${fiveStarPct}%`}</b>
            </div>
          </div>
          {reviews.length === 0 ? (
            <p className="ow-reviews-empty">No written reviews yet.</p>
          ) : (
            <ul className="ow-reviews-list">
              {reviews.slice(0, shown).map((e) => (
                <li key={e.id} className="ow-reviews-card">
                  <Stars score={e.rating!.score} />
                  <p className="ow-reviews-text">“{e.rating!.comment!.trim()}”</p>
                  <div className="ow-reviews-foot">
                    <span className="request-avatar ow-ava" aria-hidden="true">
                      <AvatarContent name={who(e)} avatarUrl={avatar(e)} />
                    </span>
                    <b>{who(e)}</b>
                    <span>
                      · {e.serviceType} · {timeAgo(e.completedAt || e.createdAt)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {shown < reviews.length && (
            <button
              type="button"
              className="btn btn-sm ow-reviews-more"
              onClick={() => setShown((n) => n + REVIEWS_PAGE)}
            >
              Show more ({reviews.length - shown} left)
            </button>
          )}
        </div>
      </aside>
    </div>,
    document.body,
  );
};

export const ProviderOverview: React.FC<ProviderOverviewProps> = (p) => {
  const now = new Date();
  const title = (e: Errand) => parseErrandDescription(e).title;
  /** Untruncated title for the roomier "Needs you" cards. */
  const fullTitle = (e: Errand) => {
    const t = title(e);
    return t.endsWith('…') ? e.description.split('\n')[0]!.trim() : t;
  };
  const who = (e: Errand) => p.customerName(e);

  const ready = p.errands
    .filter((e) => e.status === 'accepted' && !p.isUpcoming(e))
    .sort(
      (a, b) =>
        Date.parse(a.scheduledFor || a.createdAt) - Date.parse(b.scheduledFor || b.createdAt),
    );
  const commNeeds = p.commLevel !== 'ok' || Boolean(p.commRemind);
  const needs = p.requests.length + ready.length + (commNeeds ? 1 : 0);

  const onTheGo = [
    ...p.errands.filter((e) => e.status === 'in_progress'),
    ...p.errands
      .filter((e) => e.status === 'completed')
      .sort(
        (a, b) =>
          Date.parse(a.completedAt || a.createdAt) - Date.parse(b.completedAt || b.createdAt),
      ),
  ];
  const coming = p.errands
    .filter((e) => p.isUpcoming(e))
    .sort((a, b) => Date.parse(a.scheduledFor!) - Date.parse(b.scheduledFor!));
  const recent = p.errands
    .filter(
      (e) =>
        ['confirmed', 'rejected', 'cancelled'].includes(e.status) ||
        (e.status === 'pending' && p.requestLeftMs(e) <= 0),
    )
    .sort(
      (a, b) => Date.parse(b.completedAt || b.createdAt) - Date.parse(a.completedAt || a.createdAt),
    )
    .slice(0, RECENT_MAX);

  const moving = onTheGo.length + ready.length;

  // Idea 5: today's confirmed work, after the 10% commission.
  const todayYmd = ymdFmt.format(now);
  const doneToday = p.errands.filter(
    (e) =>
      e.status === 'confirmed' &&
      e.completedAt &&
      ymdFmt.format(new Date(e.completedAt)) === todayYmd,
  );
  const keptToday = doneToday.reduce(
    (sum, e) => sum + e.serviceFee - (e.commissionAmount ?? Math.round(e.serviceFee * 0.1)),
    0,
  );
  // Idea 7: requests that ran out this week without a reply.
  const missedWeek = p.errands.filter(
    (e) =>
      e.status === 'pending' &&
      p.requestLeftMs(e) <= 0 &&
      now.getTime() - Date.parse(e.createdAt) < WEEK_MS,
  ).length;
  // Idea 3: written reviews, newest first (the Overview shows the newest; "All reviews" opens the rest).
  const reviewAt = (e: Errand) => Date.parse(e.completedAt || e.createdAt);
  const reviews = p.errands.filter((e) => e.rating?.comment?.trim()).sort((a, b) => reviewAt(b) - reviewAt(a));
  const review = reviews[0];
  // 5-star share from the all-time distribution (same source as the rating); errands only as a fallback.
  const dist = p.ratingDistribution?.length
    ? p.ratingDistribution
    : [1, 2, 3, 4, 5].map((score) => ({ score, count: p.errands.filter((e) => e.rating?.score === score).length }));
  const distTotal = dist.reduce((sum, d) => sum + d.count, 0);
  const fiveStarPct = distTotal
    ? Math.round(((dist.find((d) => d.score === 5)?.count ?? 0) / distTotal) * 100)
    : null;
  const [reviewsOpen, setReviewsOpen] = useState(false);
  // Idea 2: Express state.
  const expressState = p.expressOffUntil
    ? 'strike'
    : p.expressEligible
    ? p.acceptsExpress
      ? 'on'
      : 'off'
    : p.verificationRequested
      ? 'review'
      : 'progress';
  const ratedLeft = Math.max(0, EXPRESS_MIN_RATED - p.ratingCount);
  const ratingOk = p.ratingCount === 0 || p.rating >= EXPRESS_RATING;
  const parts = [
    p.requests.length > 0 &&
      `${p.requests.length} new request${p.requests.length === 1 ? '' : 's'} waiting on you`,
    moving > 0 && `${moving} errand${moving === 1 ? '' : 's'} on the go`,
  ].filter(Boolean);
  const summary =
    p.commLevel === 'over'
      ? "Your listing is paused and you can't accept new errands until your commission is paid."
      : !p.isAvailable
        ? "You're offline. Customers can't find you or send new requests."
        : parts.length
          ? `${parts.join(' · ')}.`
          : 'All quiet. Stay available and new requests will show up here.';
  const metaRest = [
    p.ratingCount > 0 ? `★ ${p.rating.toFixed(1)} from ${p.ratingCount} reviews` : 'No reviews yet',
    `${p.completedCount} errands all-time`,
    [p.serviceType, p.area].filter(Boolean).join(' · '),
  ]
    .filter(Boolean)
    .join(' · ');
  const meta = (
    <>
      {doneToday.length > 0 && (
        <span className="ow-today">
          <b>Today</b> {doneToday.length} done · <b className="num">{fmt.kes(keptToday)}</b> kept
        </span>
      )}
      <span>{metaRest}</span>
    </>
  );

  const autoLeft = (e: Errand) =>
    Date.parse(e.completedAt || e.createdAt) + AUTO_CONFIRM_MS - now.getTime();
  const recentLabel = (e: Errand) =>
    e.status === 'confirmed'
      ? 'Confirmed'
      : e.status === 'rejected'
        ? 'Declined'
        : e.status === 'cancelled'
          ? 'Cancelled by customer'
          : 'Expired';

  return (
    <div className="provider-desk ow">
      <OverviewHero
        name={p.userName || 'Runner'}
        summary={summary}
        meta={meta}
        tone={!p.isAvailable && p.commLevel !== 'over' ? 'offline' : undefined}
      >
        {!p.isAvailable && p.commLevel !== 'over' && (
          <button
            type="button"
            className="btn btn-primary"
            disabled={p.availabilityBusy}
            onClick={p.onGoOnline}
          >
            <span className="ow-live-dot" aria-hidden="true" /> Go online
          </button>
        )}
        <button
          type="button"
          className={`btn${p.isAvailable || p.commLevel === 'over' ? ' btn-primary' : ''}`}
          onClick={() => p.onNavigate('/provider/requests')}
        >
          View jobs <Icon name="arrow" />
        </button>
        <button type="button" className="btn" onClick={() => p.onNavigate('/provider/listing')}>
          My listing
        </button>
      </OverviewHero>

      {p.strikeNotice}

      {/* Needs you */}
      <section className="ow-sec" aria-labelledby="ow-needs">
        <h2 className="ow-label" id="ow-needs">
          Needs you {needs > 0 && <span>· {needs}</span>}
        </h2>
        {needs === 0 ? (
          <div className="ow-panel ow-caught">
            <span className="ow-ico is-ok" aria-hidden="true">
              <Icon name="check" />
            </span>
            You're all caught up. No requests are waiting for a reply.
          </div>
        ) : (
          <div className="ow-needs">
            {commNeeds && (
              <div className={`ow-panel ow-need${p.commLevel === 'over' ? ' is-alert' : ''}`}>
                <span
                  className={`ow-ico ${p.commLevel === 'over' ? 'is-red' : p.commLevel === 'warn' ? 'is-amber' : 'is-ok'}`}
                  aria-hidden="true"
                >
                  <Icon name="alert" />
                </span>
                <p>
                  {p.commLevel === 'over' ? (
                    <>
                      <b>Your listing is paused.</b> You owe{' '}
                      <b className="num">{fmt.kes(p.owedKes)}</b> in commission.
                      <small>
                        Customers can&rsquo;t find you and you can&rsquo;t accept new errands. Finish the ones
                        you already accepted; everything opens again as soon as it is paid.
                      </small>
                    </>
                  ) : p.commLevel === 'warn' ? (
                    <>
                      <b className="num">{fmt.kes(Math.max(0, p.blockLimitKes - p.owedKes))} to go</b> before
                      your listing pauses. Clear it now.
                      <small>You owe {fmt.kes(p.owedKes)} in commission.</small>
                    </>
                  ) : (
                    <>
                      <b>Halfway there:</b> <b className="num">{fmt.kes(p.owedKes)}</b> owed. Clear it
                      anytime.
                      <small>Your listing pauses at {fmt.kes(p.blockLimitKes)}.</small>
                    </>
                  )}
                </p>
                <div className="ow-need-acts">
                  <button type="button" className="btn btn-primary btn-sm" onClick={p.onPay}>
                    Pay {fmt.kes(p.owedKes)} with M-Pesa
                  </button>
                </div>
              </div>
            )}
            {(p.requests.length > 0 || ready.length > 0) && (
              <div className="ow-panel ow-stack">
                {p.requests.map((e) => {
                  const left = p.requestLeftMs(e);
                  return (
                    <div
                      key={e.id}
                      className={`ow-hand ow-req${e.urgency === 'express' ? ' is-express' : ''}`}
                    >
                      <span className="request-avatar ow-ava" aria-hidden="true">
                        <AvatarContent name={who(e)} avatarUrl={p.customerAvatar(e)} />
                      </span>
                      <p>
                        <b>{who(e)}</b> asked you to <b>{fullTitle(e)}</b>
                        <small className="ow-req-meta">
                          <span className="num">{fmt.kes(e.serviceFee)}</span>
                          {e.urgency === 'express' && (
                            <em className="ow-express">
                              <Icon name="bolt" /> Express
                            </em>
                          )}
                          <span className={`ow-count${left <= SOON_MS ? ' is-soon' : ''}`}>
                            <Icon name="clock" /> {fmt.dur(Math.max(0, left))} to accept
                          </span>
                        </small>
                      </p>
                      <div className="ow-req-acts">
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={p.busyKey === `accept-${e.id}`}
                          onClick={() => p.onAccept(e)}
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          className="btn ow-decline"
                          disabled={p.busyKey === `reject-${e.id}`}
                          onClick={() => p.onDecline(e)}
                        >
                          Decline
                        </button>
                        <button
                          type="button"
                          className="link"
                          onClick={() => p.onNavigate(`/errands/${e.id}`)}
                        >
                          Brief <Icon name="chevron" />
                        </button>
                      </div>
                    </div>
                  );
                })}
                {ready.map((e) => (
                  <div key={e.id} className="ow-need ow-ready">
                    <span className="ow-ico" aria-hidden="true">
                      <Icon name="bolt" />
                    </span>
                    <p>
                      <b>{fullTitle(e)}</b> for <b>{who(e)}</b> is ready to start
                      <small>
                        {e.scheduledFor
                          ? `Booked for ${fmt.when(e.scheduledFor)}`
                          : `Accepted ${timeAgo(e.createdAt)}`}{' '}
                        · <span className="num">{fmt.kes(e.serviceFee)}</span>
                      </small>
                    </p>
                    <div className="ow-need-acts">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={p.busyKey === `start-${e.id}`}
                        onClick={() => p.onStart(e)}
                      >
                        Start errand
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => p.onNavigate(`/messages/${e.id}`)}
                      >
                        Chat
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* On the go */}
      <section className="ow-sec" aria-labelledby="ow-go">
        <div className="ow-label-row">
          <h2 className="ow-label" id="ow-go">
            On the go {onTheGo.length > 0 && <span>· {onTheGo.length}</span>}
          </h2>
          <button type="button" className="link" onClick={() => p.onNavigate('/provider/requests')}>
            All jobs <Icon name="arrow" />
          </button>
        </div>
        {onTheGo.length === 0 ? (
          <div className="ow-panel ow-empty">
            <span>
              <b>Nothing on the go</b>
              <small>Accept a request to get started.</small>
            </span>
          </div>
        ) : (
          <ul className="ow-panel ow-list">
            {onTheGo.map((e) => {
              const handover = e.status === 'completed';
              const left = autoLeft(e);
              return (
                <li
                  key={e.id}
                  className={`ow-go${!handover || AUTO_CONFIRM_MS - left >= NUDGE_AFTER_MS ? ' has-act' : ''}`}
                >
                  <button
                    type="button"
                    className="ow-go-main"
                    onClick={() => p.onNavigate(`/errands/${e.id}`)}
                  >
                    <span className="request-avatar ow-ava" aria-hidden="true">
                      <AvatarContent name={who(e)} avatarUrl={p.customerAvatar(e)} />
                    </span>
                    <span className="ow-copy">
                      <b>
                        {title(e)}
                        {e.urgency === 'express' && (
                          <em className="ow-express">
                            <Icon name="bolt" /> Express
                          </em>
                        )}
                      </b>
                      <small>
                        {handover
                          ? `${who(e)} to confirm · ${left > 0 ? `auto-confirms in ${fmt.dur(left)}` : 'confirming now'}`
                          : who(e)}
                      </small>
                    </span>
                    <span
                      className="ow-prog"
                      aria-label={handover ? 'Handover, step 4 of 4' : 'Underway, step 3 of 4'}
                    >
                      <span className={`ow-bar s${handover ? 4 : 3}`}>
                        <i style={{ width: handover ? '100%' : '75%' }} />
                      </span>
                      <small>{handover ? 'Handover · 4 of 4' : 'Underway · 3 of 4'}</small>
                    </span>
                    <b className="ow-fee num">{fmt.kes(e.serviceFee)}</b>
                  </button>
                  {handover && AUTO_CONFIRM_MS - left >= NUDGE_AFTER_MS ? (
                    <button
                      type="button"
                      className="btn btn-sm ow-go-act"
                      onClick={() => p.onNavigate(`/messages/${e.id}`)}
                    >
                      <Icon name="chat" /> Remind in chat
                    </button>
                  ) : handover ? (
                    <button
                      type="button"
                      className="ow-chat"
                      aria-label={`Chat with ${who(e)}`}
                      onClick={() => p.onNavigate(`/messages/${e.id}`)}
                    >
                      <Icon name="chat" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm ow-go-act"
                      onClick={() => p.onComplete(e)}
                    >
                      Mark complete
                    </button>
                  )}
                  <span className="ow-chev" aria-hidden="true">
                    <Icon name="chevron" />
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Coming up */}
      {coming.length > 0 && (
        <section className="ow-sec" aria-labelledby="ow-coming">
          <div className="ow-label-row">
            <h2 className="ow-label" id="ow-coming">
              Coming up {coming.length > 1 && <span>· {coming.length}</span>}
            </h2>
            {coming.length > COMING_MAX && (
              <button
                type="button"
                className="link"
                onClick={() => p.onNavigate('/provider/requests')}
              >
                All {coming.length} <Icon name="arrow" />
              </button>
            )}
          </div>
          <ul className="ow-panel ow-list">
            {coming.slice(0, COMING_MAX).map((e, i) => {
              const tag = dayTagFor(e.scheduledFor!, now);
              return (
                <li key={e.id}>
                  <button
                    type="button"
                    className="ow-coming"
                    onClick={() => p.onNavigate(`/errands/${e.id}`)}
                  >
                    <span className="ow-ico" aria-hidden="true">
                      <Icon name="cal" />
                    </span>
                    <span className="ow-copy">
                      <b>
                        {slotFmt.format(new Date(e.scheduledFor!))} · {title(e)}
                      </b>
                      <small>
                        for {who(e)} · <span className="num">{fmt.kes(e.serviceFee)}</span>
                      </small>
                    </span>
                    {(tag || i === 0) && (
                      <span className={`ow-tag${tag ? ' is-soon' : ''}`}>{tag || 'Next'}</span>
                    )}
                    <span className="ow-chev" aria-hidden="true">
                      <Icon name="chevron" />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Earnings: the approved card, unchanged */}
      <section className="ow-sec ow-earn" aria-label="Your earnings">
        {p.earnings}
      </section>

      {/* Your account: Express progress + commission in one calm panel */}
      {(expressState !== 'on' || !commNeeds) && (
        <section className="ow-sec" aria-labelledby="ow-acct">
          <h2 className="ow-label" id="ow-acct">
            Your account
          </h2>
          <ul className="ow-panel ow-list ow-acct">
            {!commNeeds && (
              <li className="ow-xp">
                <span className="ow-ico" aria-hidden="true">
                  <Icon name="money" />
                </span>
                <p>
                  <b className="num">
                    {p.owedKes > 0 ? `${fmt.kes(p.owedKes)} commission owed` : 'No commission owed'}
                  </b>
                  <span
                    className="ow-meter"
                    role="img"
                    aria-label={`${fmt.kes(p.owedKes)} of the ${fmt.kes(p.blockLimitKes)} limit`}
                  >
                    <i
                      style={{ width: `${Math.min(100, (p.owedKes / p.blockLimitKes) * 100)}%` }}
                    />
                  </span>
                  <small>
                    {p.owedKes > 0
                      ? `${fmt.kes(Math.max(0, p.blockLimitKes - p.owedKes))} left before your listing is paused at ${fmt.kes(p.blockLimitKes)}`
                      : 'You keep 90% of every fee.'}
                  </small>
                </p>
                <div className="ow-need-acts">
                  {p.owedKes > 0 ? (
                    <button type="button" className="btn btn-sm" onClick={p.onPay}>
                      Pay with M-Pesa
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="link"
                      onClick={() => p.onNavigate('/provider/commission')}
                    >
                      History <Icon name="arrow" />
                    </button>
                  )}
                </div>
              </li>
            )}
            {expressState !== 'on' && (
              <li className="ow-xp">
                <span className="ow-ico" aria-hidden="true">
                  <Icon name="bolt" />
                </span>
                {expressState === 'strike' ? (
                  <p>
                    <b>Express is off until {strikeDay(p.expressOffUntil as string)}</b>
                    <small>Because of your strikes. It comes back by itself on that date; there is nothing to request.</small>
                  </p>
                ) : expressState === 'off' ? (
                  <p>
                    <b>You can take Express requests</b>
                    <small>Switch Express on to get urgent errands at your Express fee.</small>
                  </p>
                ) : (
                  <p>
                    <b>
                      {expressState === 'review'
                        ? 'Express request in review'
                        : ratedLeft > 0
                          ? `${p.ratingCount} of ${EXPRESS_MIN_RATED} rated errands to unlock Express`
                          : `Keep your rating at ${EXPRESS_RATING.toFixed(1)}★ to unlock Express`}
                    </b>
                    <span className="ow-xp-bar" aria-hidden="true">
                      <i
                        style={{
                          width: `${Math.min(100, (p.ratingCount / EXPRESS_MIN_RATED) * 100)}%`,
                        }}
                      />
                    </span>
                    <small>
                      {expressState === 'review' ? 'An admin is checking your details. ' : ''}
                      Unlocks after {EXPRESS_MIN_RATED} rated errands averaging{' '}
                      {EXPRESS_RATING.toFixed(1)}★ or more
                      {p.ratingCount > 0 && (
                        <>
                          {' '}
                          · you're at {p.rating.toFixed(1)}★{ratingOk ? '' : ' (below the bar)'}
                        </>
                      )}
                    </small>
                  </p>
                )}
                <div className="ow-need-acts">
                  {expressState === 'strike' ? (
                    <button
                      type="button"
                      className="link"
                      onClick={() => p.onNavigate('/provider/performance#strikes')}
                    >
                      Why <Icon name="arrow" />
                    </button>
                  ) : expressState === 'off' ? (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={p.expressBusy || !p.isAvailable}
                      onClick={p.onToggleExpress}
                    >
                      Switch Express on
                    </button>
                  ) : expressState === 'review' ? (
                    <span className="ow-tag">In review</span>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={p.expressBusy}
                      onClick={p.onRequestExpress}
                    >
                      Ask admin
                    </button>
                  )}
                </div>
              </li>
            )}
          </ul>
        </section>
      )}

      {/* Latest written review */}
      {review && (
        <section className="ow-sec" aria-labelledby="ow-review">
          <div className="ow-label-row">
            <h2 className="ow-label" id="ow-review">
              Latest review
            </h2>
            <button type="button" className="link" aria-haspopup="dialog" onClick={() => setReviewsOpen(true)}>
              All reviews <Icon name="arrow" />
            </button>
          </div>
          <figure className="ow-panel ow-review">
            <span className="request-avatar ow-ava" aria-hidden="true">
              <AvatarContent name={who(review)} avatarUrl={p.customerAvatar(review)} />
            </span>
            <div>
              <blockquote>“{review.rating!.comment}”</blockquote>
              <figcaption>
                <Stars score={review.rating!.score} /> <b>{who(review)}</b> · {title(review)} ·{' '}
                {timeAgo(review.completedAt || review.createdAt)}
              </figcaption>
            </div>
          </figure>
          {reviewsOpen && (
            <ReviewsPanel
              reviews={reviews}
              rating={p.rating}
              ratingCount={p.ratingCount}
              fiveStarPct={fiveStarPct}
              who={who}
              avatar={p.customerAvatar}
              onClose={() => setReviewsOpen(false)}
            />
          )}
        </section>
      )}

      {/* Recent */}
      <section className="ow-sec" aria-labelledby="ow-recent">
        <div className="ow-label-row">
          <h2 className="ow-label" id="ow-recent">
            Recent
            {missedWeek > 0 && (
              <span className="ow-missed">
                · {missedWeek} request{missedWeek === 1 ? '' : 's'} expired this week
              </span>
            )}
          </h2>
          <button type="button" className="link" onClick={() => p.onNavigate('/provider/requests')}>
            History <Icon name="arrow" />
          </button>
        </div>
        {recent.length === 0 ? (
          <div className="ow-panel ow-empty">
            <span>
              <b>No finished errands yet</b>
              <small>Confirmed, declined and cancelled errands show up here.</small>
            </span>
          </div>
        ) : (
          <ul className="ow-panel ow-list">
            {recent.map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  className="ow-rec ow-rec-row"
                  onClick={() => p.onNavigate(`/errands/${e.id}`)}
                >
                  <span className="request-avatar ow-ava" aria-hidden="true">
                    <AvatarContent name={who(e)} avatarUrl={p.customerAvatar(e)} />
                  </span>
                  <span className="ow-copy">
                    <b>{title(e)}</b>
                    <small>
                      <span
                        className={`ow-sdot${e.status === 'confirmed' ? ' is-ok' : ''}`}
                        aria-hidden="true"
                      />
                      {recentLabel(e)} · {who(e)}
                    </small>
                  </span>
                  <span className="ow-date">
                    {dayFmt.format(new Date(e.completedAt || e.createdAt))}
                  </span>
                  <b className={`ow-fee num${e.status === 'confirmed' ? '' : ' is-void'}`}>
                    {fmt.kes(e.serviceFee)}
                  </b>
                  <Icon name="chevron" className="ow-rec-chev" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
