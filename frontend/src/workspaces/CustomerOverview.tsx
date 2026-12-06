/**
 * Customer Overview: one calm column.
 * Intro (illustrated) → Needs you → On the go → Coming up → Your runners → Spending → Recent.
 * The intro only welcomes and summarises; every task lives in "Needs you" below it.
 *
 * "Needs you" lists only errands that nobody but the customer can move forward:
 *   1. Handover to confirm (auto-confirms 48 h after the runner finishes).
 *   2. Runner declined: re-match, or dismiss with "Not needed" (auto-clears after 7 days).
 *   3. Runner did not reply in time: re-match.
 * Errands waiting on the runner stay in "On the go"; bookings stay in "Coming up".
 */
import React from 'react';
import type { Errand, ProviderCardItem, ServiceType } from '../types';
import { AvatarContent, Icon, fmt, parseErrandDescription, timeAgo } from './workspaceCore';
import { HOUR, dayFmt, dayTagFor, slotFmt } from './overviewShared';
import { OverviewHero } from './OverviewHero';
import './customerOverview.css';

export interface CustomerOverviewProps {
  userId: string;
  userName: string;
  errands: Errand[];
  providers: ProviderCardItem[];
  savedIds: string[];
  busyId: string | null;
  /** Finished (confirmed) errands per week, by completion date. */
  weekly: Array<{ label: string; value: number; count: number }>;
  /** Fees of errands finished this month. */
  monthSpent: number;
  providerName: (e: Errand) => string;
  providerAvatar: (e: Errand) => string | null;
  hasRated: (e: Errand) => number;
  replyLeftMs: (e: Errand) => number;
  onNavigate: (to: string) => void;
  onConfirmHandover: (e: Errand) => void;
  onRate: (e: Errand) => void;
  onRebook: (e: Errand, asRetry?: boolean) => void;
  onRequest: (provider: ProviderCardItem) => void;
}

/** Matches the backend AUTO_CONFIRM_GRACE_HOURS. */
const AUTO_CONFIRM_MS = 48 * HOUR;
/** A declined errand drops out of "Needs you" after this long if left alone. */
const DECLINED_SHOW_MS = 7 * 24 * HOUR;

/** Declined errands the customer marked "Not needed", remembered per customer on this device. */
const useDismissed = (userId: string) => {
  const key = `nec_needs_dismissed:${userId}`;
  const [ids, setIds] = React.useState<string[]>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : [];
    } catch {
      return [];
    }
  });
  const dismiss = (id: string) =>
    setIds((prev) => {
      const next = [...new Set([...prev, id])].slice(-200);
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* storage unavailable: dismissal lasts for this visit */
      }
      return next;
    });
  return [new Set(ids), dismiss] as const;
};
const STEPS = ['Requested', 'Accepted', 'Underway', 'Handover'];
const LIVE = ['in_progress', 'accepted', 'pending'];
const stepOf = (s: string) =>
  s === 'pending' ? 1 : s === 'accepted' ? 2 : s === 'in_progress' ? 3 : s === 'completed' ? 4 : 0;

const COMING_MAX = 4;
const RUNNERS_MAX = 3;

const SvcIcon: React.FC<{ s: ServiceType | string }> = ({ s }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="ow-svg">
    {s === 'Shopping' && (
      <>
        <path d="M5 8h14l-1.2 11.2a1.5 1.5 0 01-1.5 1.3H7.7a1.5 1.5 0 01-1.5-1.3z" />
        <path d="M9 10V7a3 3 0 016 0v3" />
      </>
    )}
    {s === 'Delivery' && (
      <>
        <path d="M3.5 7.5L12 3l8.5 4.5v9L12 21l-8.5-4.5z" />
        <path d="M3.5 7.5L12 12l8.5-4.5M12 12v9" />
      </>
    )}
    {s === 'Document collection' && (
      <>
        <path d="M7 3.5h7l4 4V19a1.5 1.5 0 01-1.5 1.5h-9A1.5 1.5 0 016 19V5a1.5 1.5 0 011-1.5z" />
        <path d="M14 3.5V8h4M9 12.5h6M9 16h4" />
      </>
    )}
    {s === 'Queueing' && (
      <>
        <circle cx="7" cy="7" r="2.3" />
        <circle cx="17" cy="7" r="2.3" />
        <path d="M3.5 19v-2.5a3.5 3.5 0 017 0V19M13.5 19v-2.5a3.5 3.5 0 017 0V19" />
      </>
    )}
  </svg>
);

/* ------------------------- Glowing weekly spend chart ------------------------- */
/** Monotone cubic path: smooth, and never overshoots below zero. */
const smoothPath = (pts: Array<[number, number]>) => {
  const n = pts.length;
  if (n < 2) return '';
  const dx = pts.slice(1).map((q, i) => q[0] - pts[i]![0]);
  const sl = pts.slice(1).map((q, i) => (q[1] - pts[i]![1]) / dx[i]!);
  const m = pts.map((_, i) => {
    if (i === 0) return sl[0]!;
    if (i === n - 1) return sl[n - 2]!;
    const a = sl[i - 1]!;
    const b = sl[i]!;
    return a * b <= 0
      ? 0
      : (3 * (dx[i - 1]! + dx[i]!)) /
          ((2 * dx[i]! + dx[i - 1]!) / a + (dx[i]! + 2 * dx[i - 1]!) / b);
  });
  let d = `M${pts[0]![0]},${pts[0]![1]}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i]! / 3;
    d += ` C${pts[i]![0] + h},${pts[i]![1] + m[i]! * h} ${pts[i + 1]![0] - h},${pts[i + 1]![1] - m[i + 1]! * h} ${pts[i + 1]![0]},${pts[i + 1]![1]}`;
  }
  return d;
};

const SpendChart: React.FC<{ data: Array<{ label: string; value: number }> }> = ({ data }) => {
  const ref = React.useRef<HTMLDivElement>(null);
  const [w, setW] = React.useState(640);
  const [hover, setHover] = React.useState<number | null>(null);
  React.useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([entry]) => {
      if (entry) setW(Math.max(260, Math.round(entry.contentRect.width)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (data.length < 2) return null;
  const H = 210;
  const pad = { l: 44, r: 22, t: 22, b: 30 };
  const raw = Math.max(1, ...data.map((d) => d.value));
  const step = raw <= 500 ? 100 : raw <= 1000 ? 250 : raw <= 2500 ? 500 : 1000;
  const top = Math.ceil((raw * 1.15) / step) * step;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).filter(
    (_, i, a) => a.length <= 6 || i % 2 === 0,
  );
  const span = (w - pad.l - pad.r) / (data.length - 1);
  const x = (i: number) => pad.l + i * span;
  const y = (v: number) => pad.t + (1 - v / top) * (H - pad.t - pad.b);
  const pts = data.map((d, i) => [x(i), y(d.value)] as [number, number]);
  const line = smoothPath(pts);
  const area = `${line} L${x(data.length - 1)},${H - pad.b} L${x(0)},${H - pad.b} Z`;
  const last = data.length - 1;
  const active = hover ?? last;
  const ap = pts[active]!;

  return (
    <div className="ow-chart" ref={ref}>
      <svg
        width={w}
        height={H}
        viewBox={`0 0 ${w} ${H}`}
        role="img"
        aria-label={`Weekly spend, last ${data.length} weeks: ${data
          .map((d) => `${d.label} ${fmt.kes(d.value)}`)
          .join(', ')}`}
        onMouseLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id="ow-line" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" stopColor="var(--chart-2)" />
            <stop offset="100%" stopColor="var(--chart)" />
          </linearGradient>
          <linearGradient id="ow-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--chart)" stopOpacity="0.32" />
            <stop offset="100%" stopColor="var(--chart)" stopOpacity="0" />
          </linearGradient>
          <filter id="ow-glow" x="-10%" y="-40%" width="120%" height="180%">
            <feGaussianBlur stdDeviation="7" />
          </filter>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={w - pad.r} y1={y(t)} y2={y(t)} className="ow-grid" />
            <text x={pad.l - 10} y={y(t) + 4} textAnchor="end" className="ow-axis">
              {t >= 1000 ? `${(t / 1000).toFixed(t % 1000 ? 1 : 0)}k` : t}
            </text>
          </g>
        ))}
        <path d={area} fill="url(#ow-fill)" />
        <path
          d={line}
          fill="none"
          stroke="var(--chart)"
          strokeWidth="9"
          opacity="0.28"
          filter="url(#ow-glow)"
        />
        <path
          d={line}
          fill="none"
          stroke="url(#ow-line)"
          strokeWidth="2.75"
          strokeLinecap="round"
        />
        <line x1={ap[0]} x2={ap[0]} y1={ap[1]} y2={H - pad.b} className="ow-guide" />
        <circle cx={ap[0]} cy={ap[1]} r="11" fill="var(--chart)" opacity="0.18" />
        <circle
          cx={ap[0]}
          cy={ap[1]}
          r="5.5"
          fill="var(--chart)"
          stroke="var(--surface-raised)"
          strokeWidth="2.5"
        />
        {data.map((d, i) => (
          <text
            key={d.label}
            x={x(i)}
            y={H - 8}
            textAnchor="middle"
            className={`ow-axis${i === active ? ' is-on' : ''}`}
          >
            {i === last ? 'This wk' : w < 520 && (last - i) % 2 ? '' : d.label}
          </text>
        ))}
        {data.map((d, i) => (
          <rect
            key={`hit-${d.label}`}
            x={x(i) - span / 2}
            y={0}
            width={span}
            height={H}
            fill="transparent"
            onMouseEnter={() => setHover(i)}
          />
        ))}
      </svg>
      <div
        className="ow-tip"
        aria-hidden="true"
        style={{ left: Math.min(Math.max(ap[0], 70), w - 70), top: Math.max(ap[1] - 14, 4) }}
      >
        <small>{active === last ? 'This week' : `Week of ${data[active]!.label}`}</small>
        <b className="num">{fmt.kes(data[active]!.value)}</b>
      </div>
    </div>
  );
};

/* ----------------------------------- Page ----------------------------------- */
export const CustomerOverview: React.FC<CustomerOverviewProps> = (p) => {
  const [dismissed, dismiss] = useDismissed(p.userId);
  const now = new Date();
  const who = (e: Errand) => p.providerName(e);
  const firstName = (e: Errand) => who(e).split(' ')[0];
  const title = (e: Errand) => parseErrandDescription(e).title;

  const handovers = p.errands
    .filter((e) => e.status === 'completed')
    .sort(
      (a, b) => Date.parse(a.completedAt || a.createdAt) - Date.parse(b.completedAt || b.createdAt),
    );
  const retried = new Set(p.errands.map((e) => e.retryOf).filter(Boolean));
  const declined = p.errands
    .filter(
      (e) =>
        e.status === 'rejected' &&
        !retried.has(e.id) &&
        !dismissed.has(e.id) &&
        now.getTime() - Date.parse(e.createdAt) < DECLINED_SHOW_MS,
    )
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const noReply = p.errands
    .filter((e) => e.status === 'pending' && p.replyLeftMs(e) <= 0 && !retried.has(e.id))
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  const needs = handovers.length + declined.length + noReply.length;
  const inNeeds = new Set([...declined, ...noReply].map((e) => e.id));
  const autoConfirmLeft = (e: Errand) =>
    Date.parse(e.completedAt || e.createdAt) + AUTO_CONFIRM_MS - now.getTime();

  const onTheGo = p.errands
    .filter((e) => LIVE.includes(e.status) && !inNeeds.has(e.id))
    .sort((a, b) => LIVE.indexOf(a.status) - LIVE.indexOf(b.status));
  const liveCount = onTheGo.length + handovers.length + noReply.length;

  const coming = p.errands
    .filter(
      (e) =>
        e.status === 'accepted' && e.scheduledFor && Date.parse(e.scheduledFor) > now.getTime(),
    )
    .sort((a, b) => Date.parse(a.scheduledFor!) - Date.parse(b.scheduledFor!));
  const dayTag = (iso: string) => dayTagFor(iso, now);

  const runners = p.savedIds
    .map((id) => p.providers.find((x) => x.userId === id))
    .filter((x): x is ProviderCardItem => Boolean(x))
    .sort((a, b) => Number(b.isAvailable) - Number(a.isAvailable));
  const runnersOnline = runners.filter((r) => r.isAvailable).length;

  const recent = p.errands
    .filter((e) => ['confirmed', 'cancelled', 'rejected'].includes(e.status) && !inNeeds.has(e.id))
    .sort(
      (a, b) => Date.parse(b.completedAt || b.createdAt) - Date.parse(a.completedAt || a.createdAt),
    )
    .slice(0, 3);

  const total8 = p.weekly.reduce((s, w) => s + w.value, 0);
  const count8 = p.weekly.reduce((s, w) => s + w.count, 0);
  const avg = count8 ? Math.round(total8 / count8) : 0;
  const paidTotal = p.errands.filter((e) => e.status === 'confirmed').length;

  const summary =
    liveCount === 0
      ? 'All quiet today. What can we help with?'
      : needs > 0
        ? `${liveCount > 2 ? 'A busy day — ' : ''}${liveCount} errand${liveCount === 1 ? '' : 's'} moving, ${needs} waiting on you.`
        : `${liveCount} errand${liveCount === 1 ? '' : 's'} moving. Nothing needs you right now.`;

  const rowNote = (e: Errand) => {
    if (e.status === 'pending') {
      return `Waiting for ${firstName(e)} to accept · ${fmt.dur(Math.max(0, p.replyLeftMs(e)))} left`;
    }
    if (e.status === 'accepted' && e.scheduledFor) return `${who(e)} · ${fmt.when(e.scheduledFor)}`;
    return who(e);
  };

  return (
    <div className="cust-desk ow">
      {/* Intro: welcome + summary only */}
      <OverviewHero name={p.userName || 'Customer'} summary={summary}>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => p.onNavigate('/errands/new')}
        >
          New errand <Icon name="arrow" />
        </button>
        <button type="button" className="btn" onClick={() => p.onNavigate('/providers')}>
          Find a runner
        </button>
      </OverviewHero>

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
            You're all caught up. Nothing is waiting on you.
          </div>
        ) : (
          <div className="ow-needs">
            {handovers.map((e) => {
              const left = autoConfirmLeft(e);
              return (
                <div key={e.id} className="ow-hand">
                  <span className="ow-ico" aria-hidden="true">
                    <Icon name="check" />
                  </span>
                  <p>
                    <b>{who(e)}</b> finished <b>{title(e)}</b>{' '}
                    {timeAgo(e.completedAt || e.createdAt)}. Confirm the handover to release the
                    fee.
                    <small className="ow-due">
                      {left > 0
                        ? `Confirms automatically in ${fmt.dur(left)}`
                        : 'Confirming automatically'}
                    </small>
                  </p>
                  <div className="ow-hand-acts">
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={p.busyId === e.id}
                      onClick={() => p.onConfirmHandover(e)}
                    >
                      Confirm handover
                    </button>
                    <button
                      type="button"
                      className="link"
                      onClick={() => p.onNavigate(`/errands/${e.id}`)}
                    >
                      View errand <Icon name="chevron" />
                    </button>
                  </div>
                </div>
              );
            })}
            {declined.map((e) => (
              <div key={e.id} className="ow-panel ow-need is-declined">
                <span className="ow-ico is-red" aria-hidden="true">
                  <Icon name="x" />
                </span>
                <p>
                  <b>{who(e)}</b> declined <b>{title(e)}</b>
                  <small>Send it to another runner, or let it go.</small>
                </p>
                <div className="ow-need-acts">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => p.onRebook(e, true)}
                  >
                    Find another runner
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => dismiss(e.id)}>
                    Not needed
                  </button>
                </div>
              </div>
            ))}
            {noReply.map((e) => (
              <div key={e.id} className="ow-panel ow-need">
                <span className="ow-ico is-amber" aria-hidden="true">
                  <Icon name="clock" />
                </span>
                <p>
                  <b>{who(e)}</b> didn't reply in time to <b>{title(e)}</b>
                  <small>Re-match to send it to someone else.</small>
                </p>
                <div className="ow-need-acts">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => p.onRebook(e, true)}
                  >
                    Re-match
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => p.onNavigate(`/errands/${e.id}`)}
                  >
                    View errand
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* On the go */}
      <section className="ow-sec" aria-labelledby="ow-go">
        <div className="ow-label-row">
          <h2 className="ow-label" id="ow-go">
            On the go {onTheGo.length > 0 && <span>· {onTheGo.length}</span>}
          </h2>
          <button type="button" className="link" onClick={() => p.onNavigate('/errands')}>
            All errands <Icon name="arrow" />
          </button>
        </div>
        {onTheGo.length === 0 ? (
          <div className="ow-panel ow-empty">
            <span>
              <b>No errands on the go</b>
              <small>Post an errand and an available Nyeri runner will reply.</small>
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => p.onNavigate('/errands/new')}
            >
              New errand
            </button>
          </div>
        ) : (
          <ul className="ow-panel ow-list">
            {onTheGo.map((e) => {
              const st = stepOf(e.status);
              return (
                <li key={e.id} className="ow-go">
                  <button
                    type="button"
                    className="ow-go-main"
                    onClick={() => p.onNavigate(`/errands/${e.id}`)}
                  >
                    <span className="request-avatar ow-ava" aria-hidden="true">
                      <AvatarContent name={who(e)} avatarUrl={p.providerAvatar(e)} />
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
                      <small>{rowNote(e)}</small>
                    </span>
                    <span className="ow-prog" aria-label={`${STEPS[st - 1]}, step ${st} of 4`}>
                      <span className={`ow-bar s${st}`}>
                        <i style={{ width: `${(st / 4) * 100}%` }} />
                      </span>
                      <small>
                        {STEPS[st - 1]} · {st} of 4
                      </small>
                    </span>
                    <b className="ow-fee num">{fmt.kes(e.serviceFee)}</b>
                  </button>
                  {e.status !== 'pending' ? (
                    <button
                      type="button"
                      className="ow-chat"
                      aria-label={`Chat with ${who(e)}`}
                      onClick={() => p.onNavigate(`/messages/${e.id}`)}
                    >
                      <Icon name="chat" />
                    </button>
                  ) : (
                    <span className="ow-chat is-blank" aria-hidden="true" />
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
              <button type="button" className="link" onClick={() => p.onNavigate('/errands')}>
                All {coming.length} <Icon name="arrow" />
              </button>
            )}
          </div>
          <ul className="ow-panel ow-list">
            {coming.slice(0, COMING_MAX).map((e, i) => {
              const tag = dayTag(e.scheduledFor!);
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
                      <small>with {who(e)}</small>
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

      {/* Your runners (saved providers) */}
      <section className="ow-sec" aria-labelledby="ow-runners">
        <div className="ow-label-row">
          <h2 className="ow-label" id="ow-runners">
            Your runners{' '}
            {runners.length > 0 && (
              <span>
                · {runners.length} saved · {runnersOnline} online
              </span>
            )}
          </h2>
          <button type="button" className="link" onClick={() => p.onNavigate('/providers')}>
            {runners.length > 0 ? 'All providers' : 'Browse providers'} <Icon name="arrow" />
          </button>
        </div>
        {runners.length === 0 ? (
          <div className="ow-panel ow-empty">
            <span>
              <b>No saved runners yet</b>
              <small>
                Save runners you like on the Providers page to request them in one tap.
                {p.providers.length > 0 && ` ${p.providers.length} available nearby.`}
              </small>
            </span>
          </div>
        ) : (
          <ul className="ow-panel ow-list">
            {runners.slice(0, RUNNERS_MAX).map((r) => (
              <li key={r.userId} className="ow-runner">
                <button
                  type="button"
                  className="ow-runner-main"
                  onClick={() => p.onNavigate(`/providers/${r.userId}`)}
                >
                  <span className="request-avatar ow-ava" aria-hidden="true">
                    <AvatarContent name={r.name} avatarUrl={r.avatarUrl ?? null} />
                    <i className={`ow-dot${r.isAvailable ? ' is-on' : ''}`} />
                  </span>
                  <span className="ow-copy">
                    <b>
                      {r.name}
                      {r.expressEligible && r.acceptsExpress && (
                        <em className="ow-express">
                          <Icon name="bolt" /> Express
                        </em>
                      )}
                    </b>
                    <small>
                      {r.serviceType} · {r.area} ·{' '}
                      {r.ratingCount > 0 ? `★ ${r.rating.toFixed(1)}` : 'New runner'} ·{' '}
                      {r.isAvailable ? 'Online' : 'Offline'}
                    </small>
                  </span>
                  <b className="ow-fee num">{fmt.kes(r.applicableFee)}</b>
                </button>
                <button
                  type="button"
                  className="btn btn-sm ow-act"
                  disabled={!r.isAvailable}
                  aria-label={`Request ${r.name}`}
                  onClick={() => p.onRequest(r)}
                >
                  Request
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Spending */}
      <section className="ow-sec" aria-labelledby="ow-spend">
        <h2 className="ow-label" id="ow-spend">
          Spending
        </h2>
        <p className="ow-spend">
          <b className="num">{fmt.kes(p.monthSpent)}</b> spent this month
          <small>
            Finished errands only · {paidTotal} paid for in total
          </small>
        </p>
        <div className="ow-panel ow-chart-card">
          <SpendChart data={p.weekly} />
          <div className="ow-stats">
            <div>
              <small>8-week total</small>
              <b className="num">{fmt.kes(total8)}</b>
            </div>
            <div>
              <small>Average per errand</small>
              <b className="num">{fmt.kes(avg)}</b>
            </div>
          </div>
        </div>
      </section>

      {/* Recent */}
      <section className="ow-sec" aria-labelledby="ow-recent">
        <div className="ow-label-row">
          <h2 className="ow-label" id="ow-recent">
            Recent
          </h2>
          <button type="button" className="link" onClick={() => p.onNavigate('/errands')}>
            History <Icon name="arrow" />
          </button>
        </div>
        {recent.length === 0 ? (
          <div className="ow-panel ow-empty">
            <span>
              <b>No finished errands yet</b>
              <small>Finished, cancelled and declined errands show up here.</small>
            </span>
          </div>
        ) : (
          <ul className="ow-panel ow-list">
            {recent.map((e) => {
              const canRate = e.status === 'confirmed' && !p.hasRated(e) && e.canRate !== false;
              return (
                <li key={e.id} className="ow-rec">
                  <span
                    className={`ow-svc svc-${e.serviceType.split(' ')[0]!.toLowerCase()}`}
                    aria-hidden="true"
                  >
                    <SvcIcon s={e.serviceType} />
                  </span>
                  <button
                    type="button"
                    className="ow-copy ow-rec-copy"
                    onClick={() => p.onNavigate(`/errands/${e.id}`)}
                  >
                    <b>{title(e)}</b>
                    <small>
                      {who(e)}
                      {e.status === 'cancelled' && ' · Cancelled'}
                      {e.status === 'rejected' && ' · Declined'}
                    </small>
                  </button>
                  <span className="ow-date">
                    {dayFmt.format(new Date(e.completedAt || e.createdAt))}
                  </span>
                  <b className="ow-fee num">{fmt.kes(e.serviceFee)}</b>
                  {canRate ? (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm ow-act"
                      onClick={() => p.onRate(e)}
                    >
                      Rate provider
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-sm ow-act"
                      onClick={() => p.onRebook(e, false)}
                    >
                      Book again
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};
