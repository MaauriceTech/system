/*
 * /admin/verification: two pages in one.
 *   #ids      ID checks for new runners (server paged, one-runner review panel, Undo)
 *   #express  Express requests (search, sort, filters, 20 per page)
 * Each tab has its own link so the bell and the overview cards open the right one.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { IdChecksTab } from './AdminIdChecks';
import { AvatarContent, Icon } from './workspaceCore';
import { EmptyState, Kpi, Pager, SearchBox, VF_PAGE_SIZE, ageMs, isOverADay, waitLabel } from './verificationParts';
import './adminVerification.css';

export type VerificationTab = 'ids' | 'express';
export const verificationTabFromHash = (hash: string): VerificationTab => (hash === '#express' ? 'express' : 'ids');

/** What the Express tab needs from a provider row. */
export interface ExpressRequestRow {
  id: string;
  name: string;
  email: string;
  phone: string;
  avatarUrl: string | null;
  service: string;
  area: string;
  rating: number;
  ratingCount: number;
  completed: number;
  verificationSubmittedAt: string | null;
}

const EXPRESS_POLICY =
  'Approve only when the provider listing, Kenyan phone number, and track record are reliable for urgent Express dispatch (15-minute reply). Runners with 2 or more active strikes stay without Express until the date shown, even if approved.';

export const AdminVerification: React.FC<{
  /** IDs waiting, from the page's summary (the tab badge). */
  idWaiting: number;
  expressPending: ExpressRequestRow[];
  /** True while the Express list is being fetched. */
  expressLoading?: boolean;
  expressEligibleCount: number;
  openReportsCount: number;
  busyKey: string | null;
  refreshKey: number;
  onReviewExpress: (row: ExpressRequestRow, outcome: 'approve' | 'decline') => void;
  onShowPolicy: (title: string, body: string) => void;
  onIdQueueChanged: () => void;
  onError: (message: string) => void;
}> = ({
  idWaiting,
  expressPending,
  expressLoading = false,
  expressEligibleCount,
  openReportsCount,
  busyKey,
  refreshKey,
  onReviewExpress,
  onShowPolicy,
  onIdQueueChanged,
  onError,
}) => {
  const location = useLocation();
  const navigate = useNavigate();
  const tab = verificationTabFromHash(location.hash);
  const [idPending, setIdPending] = useState(0);
  const setTab = (next: VerificationTab) => {
    if (next !== tab) navigate({ pathname: location.pathname, hash: `#${next}` }, { replace: true });
  };
  const onTabKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const next = tab === 'ids' ? 'express' : 'ids';
      setTab(next);
      document.getElementById(`vf-tab-${next}`)?.focus();
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">Trust &amp; safety</div>
          <h1 className="page-title" tabIndex={-1} id="page-h">
            {tab === 'ids' ? 'ID checks' : 'Express requests'}
          </h1>
          <p className="masthead-sub">
            {tab === 'ids'
              ? "New runners' IDs. Open one, compare the photos, then decide."
              : 'Runners asking for Express dispatch. Approve to grant it manually.'}
          </p>
        </div>
        {tab === 'express' && (
          <button type="button" className="btn" onClick={() => onShowPolicy('Express approval checklist', EXPRESS_POLICY)}>
            <Icon name="shield" />
            Review policy
          </button>
        )}
      </div>

      <div className="vf-tabs ar-hide" role="tablist" aria-label="Verification pages">
        <button
          type="button"
          role="tab"
          id="vf-tab-ids"
          aria-selected={tab === 'ids'}
          aria-controls="vf-panel-ids"
          tabIndex={tab === 'ids' ? 0 : -1}
          className="vf-tab"
          onClick={() => setTab('ids')}
          onKeyDown={onTabKey}
        >
          <Icon name="shield" /> ID checks <span className="vf-badge">{Math.max(0, idWaiting - idPending)}</span>
        </button>
        <button
          type="button"
          role="tab"
          id="vf-tab-express"
          aria-selected={tab === 'express'}
          aria-controls="vf-panel-express"
          tabIndex={tab === 'express' ? 0 : -1}
          className="vf-tab"
          onClick={() => setTab('express')}
          onKeyDown={onTabKey}
        >
          <Icon name="bolt" /> Express requests <span className="vf-badge">{expressPending.length}</span>
        </button>
      </div>

      {/* The ID tab stays mounted while hidden so a decision waiting for Undo is not lost. */}
      <div role="tabpanel" id="vf-panel-ids" aria-labelledby="vf-tab-ids" hidden={tab !== 'ids'}>
        <IdChecksTab
          active={tab === 'ids'}
          refreshKey={refreshKey}
          onQueueChanged={onIdQueueChanged}
          onPendingCount={setIdPending}
          onError={onError}
        />
      </div>
      {tab === 'express' && (
        <div role="tabpanel" id="vf-panel-express" aria-labelledby="vf-tab-express">
          <ExpressTab
            pending={expressPending}
            loading={expressLoading}
            eligibleCount={expressEligibleCount}
            openReportsCount={openReportsCount}
            busyKey={busyKey}
            onReview={onReviewExpress}
          />
        </div>
      )}
    </>
  );
};

/* ===================== Express tab ===================== */
type ExpressFilter = 'all' | 'rated' | 'new';
type ExpressSort = 'old' | 'rating' | 'done';
const isRated = (r: ExpressRequestRow) => r.ratingCount > 0 && r.rating >= 4;

const ExpressTab: React.FC<{
  pending: ExpressRequestRow[];
  loading: boolean;
  eligibleCount: number;
  openReportsCount: number;
  busyKey: string | null;
  onReview: (row: ExpressRequestRow, outcome: 'approve' | 'decline') => void;
}> = ({ pending, loading, eligibleCount, openReportsCount, busyKey, onReview }) => {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<ExpressFilter>('all');
  const [sort, setSort] = useState<ExpressSort>('old');
  const [page, setPage] = useState(1);
  const counts = {
    all: pending.length,
    rated: pending.filter(isRated).length,
    new: pending.filter((r) => r.completed < 5).length,
  };
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const digits = needle.replace(/\D/g, '');
    return pending
      .filter((r) => (filter === 'rated' ? isRated(r) : filter === 'new' ? r.completed < 5 : true))
      .filter(
        (r) =>
          !needle ||
          [r.name, r.email, r.service, r.area].some((x) => (x || '').toLowerCase().includes(needle)) ||
          (digits.length >= 4 && (r.phone || '').replace(/\D/g, '').replace(/^254/, '0').includes(digits.replace(/^254/, '0'))),
      )
      .sort((a, b) =>
        sort === 'rating'
          ? (b.ratingCount ? b.rating : 0) - (a.ratingCount ? a.rating : 0)
          : sort === 'done'
            ? b.completed - a.completed
            : ageMs(b.verificationSubmittedAt) - ageMs(a.verificationSubmittedAt),
      );
  }, [pending, q, filter, sort]);
  useEffect(() => setPage(1), [q, filter, sort]);
  const pages = Math.max(1, Math.ceil(list.length / VF_PAGE_SIZE));
  useEffect(() => {
    if (page > pages) setPage(pages);
  }, [page, pages]);
  const rows = list.slice((page - 1) * VF_PAGE_SIZE, page * VF_PAGE_SIZE);
  const oldest = pending
    .map((r) => r.verificationSubmittedAt)
    .filter((x): x is string => Boolean(x))
    .sort((a, b) => Date.parse(a) - Date.parse(b))[0];

  return (
    <>
      <div className="kpi-strip vf-kpis" style={{ marginBottom: 16 }} role="group" aria-label="Express summary">
        <Kpi label="Requests waiting" icon="clock" value={pending.length} note={oldest ? `Oldest waiting ${waitLabel(oldest)}` : loading ? 'Checking…' : 'Queue clear'} />
        <Kpi label="Rated 4.0★ or more" icon="star" value={counts.rated} note="Of the requests waiting" />
        <Kpi label="Express eligible" icon="bolt" value={eligibleCount} note="4.0★+ merit or admin approved" />
        <Kpi label="Open reports" icon="alert" value={openReportsCount} note="2+ strikes turn Express off" />
      </div>

      <section className="card vf-card" aria-labelledby="h-queue">
        <h2 id="h-queue" className="sr-only">
          Express requests
        </h2>
        <div className="vf-toolbar">
          <SearchBox value={q} onChange={setQ} placeholder="Search name, phone, service or area" />
          <label className="vf-sort">
            <span>Sort</span>
            <select value={sort} onChange={(e) => setSort(e.target.value as ExpressSort)} aria-label="Sort Express requests">
              <option value="old">Oldest first</option>
              <option value="rating">Highest rating</option>
              <option value="done">Most errands</option>
            </select>
          </label>
        </div>
        <div className="vf-chips" role="group" aria-label="Filter Express requests">
          {(
            [
              ['all', 'All'],
              ['rated', 'Rated 4.0★+'],
              ['new', 'Under 5 errands'],
            ] as const
          ).map(([k, label]) => (
            <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>
              {label} <span>{counts[k]}</span>
            </button>
          ))}
        </div>

        {rows.length ? (
          <div className="vf-list vf-xlist" role="table" aria-label="Express requests waiting">
            <div className="vf-row vf-head" role="row">
              <span role="columnheader">Runner</span>
              <span role="columnheader">Service</span>
              <span role="columnheader">Track record</span>
              <span role="columnheader">Waiting</span>
              <span role="columnheader" className="vf-right">
                Decision
              </span>
            </div>
            {rows.map((r) => (
              <div key={r.id} className="vf-row" role="row" aria-label={`Express request from ${r.name}`}>
                <span role="cell" className="desk-person vf-person">
                  <span className="request-avatar" aria-hidden="true">
                    <AvatarContent name={r.name} avatarUrl={r.avatarUrl} />
                  </span>
                  <span>
                    <strong>{r.name}</strong>
                    <small className="num">{r.phone || r.email}</small>
                  </span>
                </span>
                <span role="cell" className="vf-id">
                  <b>{r.service}</b>
                  <small>{r.area}</small>
                </span>
                <span role="cell" className="vf-id">
                  <b>{r.ratingCount ? `${r.rating.toFixed(1)}★ (${r.ratingCount})` : 'Unrated'}</b>
                  <small>{r.completed} errands done</small>
                </span>
                <span role="cell">
                  <span className={isOverADay(r.verificationSubmittedAt) ? 'vf-wait vf-wait-old' : 'vf-wait'}>
                    {waitLabel(r.verificationSubmittedAt)}
                  </span>
                </span>
                <span role="cell" className="vf-right vf-acts">
                  <button type="button" className="btn vf-sm" onClick={() => navigate(`/admin/providers/${r.id}`)}>
                    Profile
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost-danger vf-sm"
                    disabled={busyKey === `ver-${r.id}`}
                    onClick={() => onReview(r, 'decline')}
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary vf-sm"
                    disabled={busyKey === `ver-${r.id}`}
                    onClick={() => onReview(r, 'approve')}
                  >
                    Approve
                  </button>
                </span>
              </div>
            ))}
          </div>
        ) : loading && !pending.length ? (
          <EmptyState title="Loading" loading>Getting the runners asking for Express.</EmptyState>
        ) : pending.length ? (
          <EmptyState title="No matches">
            Nothing matches this search or filter.{' '}
            <button
              type="button"
              className="vf-link"
              onClick={() => {
                setQ('');
                setFilter('all');
              }}
            >
              Show all
            </button>
          </EmptyState>
        ) : (
          <EmptyState title="All caught up">New Express requests will appear here.</EmptyState>
        )}
        <Pager page={page} pageSize={VF_PAGE_SIZE} total={list.length} setPage={setPage} noun="requests" />
      </section>

      <div className="info-card" style={{ marginTop: 16 }}>
        <h3>
          <Icon name="info" />
          Review standard
        </h3>
        <p>
          Approve to grant Express dispatch manually. Providers also earn Express automatically once they reach a 4.0★+ average across 5+ rated
          errands, as long as they have fewer than 2 active strikes.
        </p>
      </div>
    </>
  );
};
