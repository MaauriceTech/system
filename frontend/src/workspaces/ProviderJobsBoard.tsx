/**
 * Provider Jobs page: three summary tiles, tabs below them (To do · Requests · Finished), and one
 * card per job (who | progress | fee and actions). The approved "image-7" design.
 */
import React, { useState } from 'react';
import type { Errand } from '../types';
import { EXPRESS_RESPONSE_MINUTES, STANDARD_RESPONSE_MINUTES } from '../data/constants';
import { startState } from '../services/rules/conduct';
import { AUTO_CONFIRM_HOURS, AvatarContent, Icon, MS_HOUR, MS_MIN, TIME_ZONE, fmt } from './workspaceCore';

import './providerJobs.css';

type Tab = 'open' | 'pending' | 'done';
/** Same rule as the rest of the workspace: chat stays readable after confirmation. */
const CHAT_STATUSES: string[] = ['accepted', 'in_progress', 'completed', 'confirmed'];
type DoneFilter = 'all' | 'confirmed' | 'cancelled' | 'declined';

export interface ProviderJobsBoardProps {
  errands: Errand[];
  tab: Tab;
  onTab: (t: Tab) => void;
  isAvailable: boolean;
  busyKey: string | null;
  customerNameOf: (e: Errand) => string;
  customerAvatarOf: (e: Errand) => string | null;
  effectiveStatus: (e: Errand) => string;
  isUpcomingAppointment: (e: Errand) => boolean;
  requestExpiresMs: (e: Errand) => number;
  StatusChip: React.FC<{ status: string }>;
  /** Shown under the page title, e.g. the "listing paused, you owe KES 500" banner. */
  notice?: React.ReactNode;
  onOpen: (e: Errand) => void;
  onChat: (e: Errand) => void;
  onAccept: (e: Errand) => void;
  onDecline: (e: Errand) => void;
  onStart: (e: Errand) => void;
  onComplete: (e: Errand) => void;
}

const monthKey = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  month: 'long',
  year: 'numeric',
});
const SearchIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </svg>
);

export const ProviderJobsBoard: React.FC<ProviderJobsBoardProps> = (p) => {
  const now = Date.now();
  const [query, setQuery] = useState('');
  const [doneFilter, setDoneFilter] = useState<DoneFilter>('all');
  const [shown, setShown] = useState(10);

  const eff = p.effectiveStatus;
  const requests = p.errands
    .filter((e) => eff(e) === 'pending')
    .sort((a, b) => p.requestExpiresMs(a) - p.requestExpiresMs(b));
  // In hand, in working order: underway first, then ready, then scheduled, then handed over.
  const rank = (e: Errand) =>
    e.status === 'in_progress' ? 0 : e.status === 'accepted' && !p.isUpcomingAppointment(e) ? 1 : e.status === 'accepted' ? 2 : 3;
  const inHand = p.errands
    .filter((e) => ['accepted', 'in_progress', 'completed'].includes(e.status))
    .sort((a, b) => rank(a) - rank(b));
  const finished = p.errands
    .filter((e) => ['confirmed', 'expired', 'rejected', 'cancelled'].includes(eff(e)))
    .sort((a, b) => Date.parse(b.completedAt || b.createdAt) - Date.parse(a.completedAt || a.createdAt));
  const todo = [...requests, ...inHand];

  // ---- Summary tiles (In hand · Express · Next scheduled) ----
  const inHandKes = inHand.reduce((s, e) => s + e.serviceFee, 0);
  const express = todo.filter((e) => e.urgency === 'express');
  const nextSched = p.errands
    .filter((e) => p.isUpcomingAppointment(e))
    .sort((a, b) => Date.parse(a.scheduledFor!) - Date.parse(b.scheduledFor!))[0];
  const place = (e: Errand) => `${e.serviceType.toLowerCase()}, ${e.area}`;
  const tiles = [
    {
      label: 'In hand',
      value: fmt.kes(inHandKes),
      note: `across ${inHand.length} job${inHand.length === 1 ? '' : 's'}`,
    },
    {
      label: 'Express',
      value: `${express.length} job${express.length === 1 ? '' : 's'}`,
      note: express[0] ? `${p.customerNameOf(express[0])} · ${place(express[0])}` : 'No Express errands right now',
    },
    {
      label: 'Next scheduled',
      value: nextSched ? fmt.when(nextSched.scheduledFor) : 'Nothing booked',
      note: nextSched ? `${p.customerNameOf(nextSched)} · ${nextSched.area} pickup` : 'Booked errands show here',
    },
  ];

  // ---- Finished tab tiles (Earned this month · Jobs completed · Cancelled) ----
  const doneAt = (e: Errand) => new Date(e.completedAt || e.createdAt);
  const thisMonth = monthKey.format(new Date(now));
  const lastMonth = monthKey.format(new Date(new Date(now).getFullYear(), new Date(now).getMonth() - 1, 15));
  const confirmed = finished.filter((e) => eff(e) === 'confirmed');
  const cancelled = finished.filter((e) => eff(e) === 'cancelled');
  const declined = finished.filter((e) => ['rejected', 'expired'].includes(eff(e)));
  const inMonth = (list: Errand[], m: string) => list.filter((e) => monthKey.format(doneAt(e)) === m);
  const earnedThis = inMonth(confirmed, thisMonth).reduce((s, e) => s + e.serviceFee, 0);
  const earnedLast = inMonth(confirmed, lastMonth).reduce((s, e) => s + e.serviceFee, 0);
  const doneTiles = [
    {
      label: 'Earned this month',
      value: fmt.kes(earnedThis),
      note: `${inMonth(confirmed, thisMonth).length} confirmed so far · ${fmt.kes(earnedLast)} last month`,
    },
    {
      label: 'Jobs completed',
      value: String(confirmed.length),
      note: `All time · ${inMonth(confirmed, thisMonth).length} this month`,
    },
    {
      label: 'Cancelled or declined',
      value: String(cancelled.length + declined.length),
      note: `${cancelled.length} by customers · ${declined.length} declined or expired`,
    },
  ];
  const shownTiles = p.tab === 'done' ? doneTiles : tiles;

  // ---- Finished: search + filter + month groups ----
  const q = query.trim().toLowerCase();
  const doneRows = finished.filter((e) => {
    const st = eff(e);
    if (doneFilter === 'confirmed' && st !== 'confirmed') return false;
    if (doneFilter === 'cancelled' && st !== 'cancelled') return false;
    if (doneFilter === 'declined' && !['rejected', 'expired'].includes(st)) return false;
    if (!q) return true;
    return [p.customerNameOf(e), e.description, e.serviceType, e.area].join(' ').toLowerCase().includes(q);
  });
  const visible = doneRows.slice(0, shown);
  const filterCount: Record<DoneFilter, number> = {
    all: finished.length,
    confirmed: confirmed.length,
    cancelled: cancelled.length,
    declined: declined.length,
  };
  const filterLabel: Record<DoneFilter, string> = {
    all: 'All',
    confirmed: 'Confirmed',
    cancelled: 'Cancelled',
    declined: 'Declined',
  };
  const filtered = doneFilter !== 'all' || q !== '';
  const clearDone = () => {
    setQuery('');
    setDoneFilter('all');
    setShown(10);
  };
  const groups: { month: string; rows: Errand[]; earned: number; count: number }[] = [];
  for (const e of visible) {
    const m = monthKey.format(new Date(e.completedAt || e.createdAt));
    let g = groups.find((x) => x.month === m);
    if (!g) {
      const all = doneRows.filter((x) => monthKey.format(new Date(x.completedAt || x.createdAt)) === m);
      g = {
        month: m,
        rows: [],
        count: all.length,
        earned: all.filter((x) => x.status === 'confirmed').reduce((s, x) => s + x.serviceFee, 0),
      };
      groups.push(g);
    }
    g.rows.push(e);
  }

  // ---- One card for every job: who | progress | fee + actions ----
  const STAGES = ['Head to pickup', 'Errand underway', 'Hand over'];
  const jobCard = (e: Errand) => {
    const st = eff(e);
    const upcoming = p.isUpcomingAppointment(e);
    const isReq = st === 'pending';
    const isDone = ['confirmed', 'expired', 'rejected', 'cancelled'].includes(st);
    const stage = e.status === 'accepted' ? 1 : e.status === 'in_progress' ? 2 : e.status === 'completed' ? 3 : 0;

    let middle: React.ReactNode;
    if (isReq) {
      const left = p.requestExpiresMs(e) - now;
      const total = (e.urgency === 'express' ? EXPRESS_RESPONSE_MINUTES : STANDARD_RESPONSE_MINUTES) * MS_MIN;
      const pct = Math.max(4, Math.min(100, (left / total) * 100));
      const soon = left <= 10 * MS_MIN;
      middle = (
        <>
          <div className={`jc-timer${soon ? ' soon' : ''}`}>
            <b style={{ width: `${pct}%` }} />
          </div>
          <span className="jc-when">
            <Icon name="clock" />
            {fmt.dur(left)} left to accept
          </span>
        </>
      );
    } else if (isDone) {
      middle = (
        <span className="jc-when">
          <Icon name="cal" />
          {st === 'confirmed' ? 'Completed' : 'Closed'} {fmt.when(e.completedAt || e.createdAt)}
        </span>
      );
    } else {
      let when = 'No scheduled time';
      let icon: 'cal' | 'clock' | 'alert' = 'cal';
      let late = false;
      const start = startState(e, now);
      if (e.status === 'completed') {
        if (e.completedAt) {
          const left = Date.parse(e.completedAt) + AUTO_CONFIRM_HOURS * MS_HOUR - now;
          when = left > 0 ? `Auto-confirms in ${fmt.dur(left)}` : 'Confirming now';
        } else {
          when = 'Waiting for the customer to confirm';
        }
        icon = 'clock';
      } else if (upcoming && e.scheduledFor) {
        when = `Scheduled ${fmt.when(e.scheduledFor)}`;
      } else if (e.status === 'accepted' && start.due) {
        late = start.overdue;
        when = late
          ? `Late to start. ${p.customerNameOf(e).split(' ')[0]} has been told`
          : `Start by ${fmt.when(start.due.toISOString())}`;
        icon = late ? 'alert' : 'clock';
      } else if (e.status === 'in_progress') {
        when = e.startedAt ? `Started ${fmt.when(e.startedAt)}` : 'Underway';
        icon = 'clock';
      } else if (e.scheduledFor) {
        when = `Scheduled ${fmt.when(e.scheduledFor)}`;
      }
      middle = (
        <>
          <ol className="jc-stages" aria-label={`Stage ${stage} of 3`}>
            {STAGES.map((label, i) => (
              <li key={label} className={i + 1 < stage ? 'done' : i + 1 === stage ? 'now' : ''}>
                <i aria-hidden="true" />
                <span>{label}</span>
              </li>
            ))}
          </ol>
          <span className={`jc-when${late ? ' is-late' : ''}`}>
            <Icon name={icon} />
            {when}
          </span>
        </>
      );
    }

    return (
      <li key={e.id} className={`jc${isDone ? ' is-done' : ''}${isReq && e.urgency === 'express' ? ' is-express' : ''}`}>
        <div className="jc-who">
          <span className="jc-ava" aria-hidden="true">
            <AvatarContent name={p.customerNameOf(e)} avatarUrl={p.customerAvatarOf(e)} />
          </span>
          <div className="jc-text">
            <button type="button" className="jc-name" onClick={() => p.onOpen(e)}>
              {p.customerNameOf(e)}
            </button>
            <p className="jc-desc">{e.description}</p>
            <div className="jc-chips">
              <p.StatusChip status={upcoming ? 'accepted' : st} />
              {e.urgency === 'express' && (
                <span className="chip c-express">
                  <Icon name="bolt" />
                  Express
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="jc-mid">{middle}</div>
        <div className="jc-side">
          <div className="jc-fee">
            <small>Your fee</small>
            <b className={`num${isDone && st !== 'confirmed' ? ' off' : ''}`}>{fmt.kes(e.serviceFee)}</b>
          </div>
          <div className="jc-actions">
            <button type="button" className="btn btn-sm" onClick={() => p.onOpen(e)}>
              <Icon name="eye" />
              {isReq ? 'Full brief' : 'Details'}
            </button>
            {isReq ? (
              <>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost-danger"
                  disabled={p.busyKey === `reject-${e.id}`}
                  aria-busy={p.busyKey === `reject-${e.id}` || undefined}
                  onClick={() => p.onDecline(e)}
                >
                  Decline
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={p.busyKey === `accept-${e.id}`}
                  aria-busy={p.busyKey === `accept-${e.id}` || undefined}
                  onClick={() => p.onAccept(e)}
                >
                  Accept
                </button>
              </>
            ) : (
              <>
                {CHAT_STATUSES.includes(e.status) && (
                  <button type="button" className="btn btn-sm" onClick={() => p.onChat(e)}>
                    <Icon name="chat" />
                    Chat
                  </button>
                )}
                {e.status === 'accepted' && !upcoming && (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={p.busyKey === `start-${e.id}`}
                  aria-busy={p.busyKey === `start-${e.id}` || undefined}
                    onClick={() => p.onStart(e)}
                  >
                    Start errand
                  </button>
                )}
                {e.status === 'in_progress' && (
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => p.onComplete(e)}>
                    Mark completed
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </li>
    );
  };

  const Empty: React.FC<{ title: string; text: string; actions?: React.ReactNode }> = ({ title, text, actions }) => (
    <div className="card jb-empty">
      <span className="jb-empty-icon" aria-hidden="true">
        <Icon name="inbox" />
      </span>
      <div>
        <strong>{title}</strong>
        <p>{text}</p>
        {actions && <div className="jb-empty-actions">{actions}</div>}
      </div>
    </div>
  );

  const availText = p.isAvailable
    ? 'You’re Available, so new requests will appear here and you’ll get a notification.'
    : 'You’re set to Unavailable. Switch on Available at the top to receive requests.';

  const bookHead = (title: string, sub: string) => (
    <div className="jc-book-head">
      <h2>{title}</h2>
      <span>{sub}</span>
    </div>
  );

  return (
    <div className="jb-page">
      <div className="jc-head">
        <div>
          <div className="eyebrow">Errand book</div>
          <h1 className="page-title" tabIndex={-1} id="page-h">
            Jobs
          </h1>
          <p className="masthead-sub">Every request, handover and finished errand in one quiet place.</p>
        </div>
      </div>

      {p.notice}

      <div className="jc-tiles" role="group" aria-label="Your jobs at a glance">
        {shownTiles.map((t) => (
          <section key={t.label} className="card jc-tile">
            <span className="jc-tile-label">{t.label}</span>
            <b className="jc-tile-value">{t.value}</b>
            <span className="jc-tile-note">{t.note}</span>
          </section>
        ))}
      </div>

      <div className="jc-tabs" role="tablist" aria-label="Show jobs">
        {(
          [
            ['open', 'To do', todo.length, 'Requests and jobs in hand'],
            ['pending', 'Requests', requests.length, requests.length ? 'Waiting for your answer' : 'No one waiting'],
            ['done', 'Finished', finished.length, 'Your history and earnings'],
          ] as const
        ).map(([k, label, n, hint]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={p.tab === k}
            className={`jc-tab${p.tab === k ? ' is-on' : ''}${k === 'pending' && n > 0 ? ' is-alert' : ''}`}
            onClick={() => p.onTab(k)}
          >
            <span className="jc-tab-top">
              {label}
              <span className="jc-tab-count">{n}</span>
            </span>
            <span className="jc-tab-hint">{hint}</span>
          </button>
        ))}
      </div>

      {p.tab === 'open' && (
        <section className="jc-book">
          {bookHead('The book', 'New business first, then everything in hand')}
          {todo.length === 0 ? (
            <Empty
              title="Nothing to do right now"
              text={availText}
              actions={
                finished.length > 0 && (
                  <button type="button" className="btn btn-sm" onClick={() => p.onTab('done')}>
                    See finished jobs ({finished.length})
                  </button>
                )
              }
            />
          ) : (
            <ul className="jc-list">
              {todo.map(jobCard)}
            </ul>
          )}
        </section>
      )}

      {p.tab === 'pending' && (
        <section className="jc-book">
          {bookHead('New requests', 'Soonest deadline first')}
          {requests.length === 0 ? (
            <Empty title="No requests waiting" text={availText} />
          ) : (
            <ul className="jc-list">
              {requests.map(jobCard)}
            </ul>
          )}
        </section>
      )}

      {p.tab === 'done' && (
        <section className="jc-book">
          <div className="jc-toolbar" role="search" aria-label="Find finished jobs">
            <label className="jb-search">
              <SearchIcon />
              <span className="sr-only">Search finished jobs</span>
              <input
                className="input"
                type="search"
                placeholder="Search customer, errand or area…"
                value={query}
                onChange={(ev) => {
                  setQuery(ev.target.value);
                  setShown(10);
                }}
              />
            </label>
            <div className="seg jb-seg-sm" role="group" aria-label="Filter finished jobs">
              {(['all', 'confirmed', 'cancelled', 'declined'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={doneFilter === k}
                  onClick={() => {
                    setDoneFilter(k);
                    setShown(10);
                  }}
                >
                  {filterLabel[k]}
                  <span className="seg-count">{filterCount[k]}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="jc-result" aria-live="polite">
            <span>
              Showing <b>{Math.min(shown, doneRows.length)}</b> of <b>{doneRows.length}</b>
              {filtered ? ` ${doneRows.length === 1 ? 'match' : 'matches'}` : ' finished jobs'}
              {doneFilter !== 'all' && <> · {filterLabel[doneFilter]}</>}
              {q && <> · “{query.trim()}”</>}
              {!filtered && <span className="jc-result-sub"> · newest first</span>}
            </span>
            {filtered && (
              <button type="button" className="jc-clear" onClick={clearDone}>
                Clear
              </button>
            )}
          </div>
          {doneRows.length === 0 ? (
            <Empty
              title={finished.length ? 'No finished jobs match' : 'Nothing finished yet'}
              text={finished.length ? 'Try a different search or filter.' : 'Errands confirmed by customers will collect here.'}
              actions={
                filtered && (
                  <button type="button" className="btn btn-sm" onClick={clearDone}>
                    Clear filters
                  </button>
                )
              }
            />
          ) : (
            <>
              {groups.map((g) => (
                <div key={g.month} className="jc-month">
                  <div className="jc-month-head">
                    <span>{g.month}</span>
                    <span>
                      {g.count} job{g.count === 1 ? '' : 's'} · <b>{fmt.kes(g.earned)}</b> earned
                    </span>
                  </div>
                  <ul className="jc-list">
                    {g.rows.map(jobCard)}
                  </ul>
                </div>
              ))}
              {doneRows.length > shown && (
                <div className="jb-more">
                  <button type="button" className="btn btn-sm" onClick={() => setShown((n) => n + 10)}>
                    Show more ({doneRows.length - shown} left)
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
};
