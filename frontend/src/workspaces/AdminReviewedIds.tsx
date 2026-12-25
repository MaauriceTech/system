/*
 * "Reviewed" view of the ID checks tab: every decided ID (approved, asked to re-upload, rejected),
 * newest decision first, 20 per page from the server. Opening one shows the photos read-only
 * (no "reviewing" claim). A rejected ID can be reopened so the runner may send it again.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { AdminIdCheckRecord, AdminReviewedIdPage, AdminReviewedIdRow, AppError, ReviewedIdFilter } from '../types';
import { mockApi } from '../services/mockApi';
import { AvatarContent, Icon, fmt, timeAgo } from './workspaceCore';
import { EmptyState, Pager, SearchBox, VF_PAGE_SIZE, idTypeLabel } from './verificationParts';

const SEARCH_DEBOUNCE_MS = 300;

const FILTERS: Array<[ReviewedIdFilter, string]> = [
  ['all', 'All'],
  ['approved', 'Approved'],
  ['reupload', 'Asked to re-upload'],
  ['rejected', 'Rejected'],
];

const STATUS_LABEL: Record<AdminReviewedIdRow['status'], string> = {
  approved: 'Approved',
  reupload: 'Asked to re-upload',
  rejected: 'Rejected',
};

export const DecisionTag: React.FC<{ row: Pick<AdminReviewedIdRow, 'status' | 'legacy'> }> = ({ row }) => (
  <span className={`vf-tag vf-dec vf-dec-${row.status}`}>{row.legacy ? 'Approved (existing runner)' : STATUS_LABEL[row.status]}</span>
);

export const ReviewedIds: React.FC<{
  refreshKey: number;
  /** A rejected ID was reopened: the page refreshes counts. */
  onChanged: () => void;
  onError: (message: string) => void;
}> = ({ refreshKey, onChanged, onError }) => {
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<ReviewedIdFilter>('all');
  const [sort, setSort] = useState<'new' | 'old'>('new');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AdminReviewedIdPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const lastFocus = useRef<HTMLElement | null>(null);
  const reqSeq = useRef(0);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const onChangedRef = useRef(onChanged);
  onChangedRef.current = onChanged;

  useEffect(() => {
    const t = window.setTimeout(() => setQ(qInput.trim()), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [qInput]);
  useEffect(() => setPage(1), [q, filter, sort]);

  useEffect(() => {
    const seq = ++reqSeq.current;
    setLoading(true);
    mockApi
      .listReviewedIdChecks({ page, pageSize: VF_PAGE_SIZE, q, filter, sort })
      .then((res) => {
        if (seq !== reqSeq.current) return;
        if (res.items.length === 0 && res.total > 0 && page > 1) {
          setPage(Math.max(1, Math.ceil(res.total / VF_PAGE_SIZE)));
          return;
        }
        setData(res);
        setLoadError(null);
      })
      .catch((err: AppError) => {
        if (seq === reqSeq.current) setLoadError(err?.message || 'Reviewed IDs could not load.');
      })
      .finally(() => {
        if (seq === reqSeq.current) setLoading(false);
      });
  }, [page, q, filter, sort, refreshKey, tick]);

  const rows = data?.items || [];
  const counts = data?.counts || { all: 0, approved: 0, reupload: 0, rejected: 0 };
  const idx = openId ? rows.findIndex((r) => r.userId === openId) : -1;
  const current = idx >= 0 ? rows[idx] : null;

  const open = (userId: string) => {
    if (!openId) lastFocus.current = document.activeElement as HTMLElement | null;
    setOpenId(userId);
  };
  const close = useCallback(() => {
    setOpenId(null);
    const el = lastFocus.current;
    window.setTimeout(() => {
      if (el && document.contains(el)) el.focus();
    }, 0);
  }, []);

  return (
    <section className="card vf-card" aria-labelledby="h-idrev">
      <h2 id="h-idrev" className="sr-only">
        Reviewed IDs
      </h2>
      <div className="vf-toolbar">
        <SearchBox value={qInput} onChange={setQInput} placeholder="Search name, phone or ID number" />
        <label className="vf-sort">
          <span>Sort</span>
          <select value={sort} onChange={(e) => setSort(e.target.value as 'new' | 'old')} aria-label="Sort reviewed IDs">
            <option value="new">Latest decision first</option>
            <option value="old">Oldest decision first</option>
          </select>
        </label>
      </div>
      <div className="vf-chips" role="group" aria-label="Filter reviewed IDs">
        {FILTERS.map(([k, label]) => (
          <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>
            {label} <span>{counts[k]}</span>
          </button>
        ))}
      </div>

      {loadError && !data ? (
        <EmptyState title="Reviewed IDs could not load">
          {loadError}{' '}
          <button type="button" className="vf-link" onClick={() => setTick((n) => n + 1)}>
            Try again
          </button>
        </EmptyState>
      ) : rows.length ? (
        <div className="vf-list vf-rlist" role="table" aria-label="Reviewed IDs" aria-busy={loading}>
          <div className="vf-row vf-head" role="row">
            <span role="columnheader">Runner</span>
            <span role="columnheader">ID</span>
            <span role="columnheader">Decision</span>
            <span role="columnheader">When</span>
            <span role="columnheader" className="vf-right">
              Action
            </span>
          </div>
          {rows.map((r) => (
            <div
              key={r.userId}
              className="vf-row vf-click"
              role="row"
              aria-label={`Reviewed ID for ${r.name}`}
              onClick={() => open(r.userId)}
            >
              <span role="cell" className="desk-person vf-person">
                <span className="request-avatar" aria-hidden="true">
                  <AvatarContent name={r.name} avatarUrl={null} />
                </span>
                <span>
                  <strong>{r.name}</strong>
                  <small className="num">{r.phone || r.email}</small>
                </span>
              </span>
              <span role="cell" className="vf-id">
                {r.idType ? (
                  <>
                    <b>{idTypeLabel(r.idType)}</b>
                    <small className="num">•••• {r.idLast4}</small>
                  </>
                ) : (
                  <span className="vf-none">No ID on file</span>
                )}
              </span>
              <span role="cell" className="vf-notes vf-dec-cell">
                <DecisionTag row={r} />
                {r.reviewedBy && <small>by {r.reviewedBy}</small>}
              </span>
              <span role="cell" className="vf-wait">
                {r.reviewedAt ? timeAgo(r.reviewedAt) : '-'}
              </span>
              <span role="cell" className="vf-right">
                <button
                  type="button"
                  className="btn vf-sm"
                  aria-label={`View ${r.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    open(r.userId);
                  }}
                >
                  View
                </button>
              </span>
            </div>
          ))}
        </div>
      ) : loading && !data ? (
        <EmptyState title="Loading" loading>Getting reviewed IDs.</EmptyState>
      ) : counts.all ? (
        <EmptyState title="No matches">
          Nothing matches this search or filter.{' '}
          <button
            type="button"
            className="vf-link"
            onClick={() => {
              setQInput('');
              setQ('');
              setFilter('all');
            }}
          >
            Show all
          </button>
        </EmptyState>
      ) : (
        <EmptyState title="Nothing reviewed yet">IDs you approve, send back or reject appear here.</EmptyState>
      )}
      <Pager page={page} pageSize={VF_PAGE_SIZE} total={data?.total || 0} setPage={setPage} noun="IDs" />

      {current && (
        <IdRecordPanel
          key={current.userId}
          row={current}
          pos={(page - 1) * VF_PAGE_SIZE + idx + 1}
          total={data?.total || 0}
          onClose={close}
          onPrev={idx > 0 ? () => setOpenId(rows[idx - 1].userId) : undefined}
          onNext={idx < rows.length - 1 ? () => setOpenId(rows[idx + 1].userId) : undefined}
          onReopened={() => {
            close();
            setTick((n) => n + 1);
            onChangedRef.current();
          }}
          onError={(m) => onErrorRef.current(m)}
        />
      )}
    </section>
  );
};

/* ---------- one decided ID, read-only ---------- */
const IdRecordPanel: React.FC<{
  row: AdminReviewedIdRow;
  pos: number;
  total: number;
  onClose: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onReopened: () => void;
  onError: (message: string) => void;
}> = ({ row, pos, total, onClose, onPrev, onNext, onReopened, onError }) => {
  const [rec, setRec] = useState<AdminIdCheckRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState<{ url: string; label: string } | null>(null);
  const [reopening, setReopening] = useState(false);
  const [note, setNote] = useState('Please send a clear photo of your own ID and a selfie holding it.');
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLElement>(null);

  const load = useCallback(async () => {
    try {
      setRec(await mockApi.getIdCheckRecord(row.userId));
      setError(null);
    } catch (err) {
      setError((err as AppError)?.message || 'This ID could not load.');
    }
  }, [row.userId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    ref.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      const typing = !!el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
      if (e.key === 'Escape') {
        e.preventDefault();
        if (zoom) setZoom(null);
        else if (reopening) setReopening(false);
        else onClose();
        return;
      }
      if (typing || zoom) return;
      if (e.key === 'ArrowRight' && onNext) onNext();
      else if (e.key === 'ArrowLeft' && onPrev) onPrev();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoom, reopening, onNext, onPrev, onClose]);

  const reopen = async () => {
    const why = note.trim();
    if (why.length < 5 || busy) return;
    setBusy(true);
    try {
      await mockApi.reviewIdCheck(row.userId, 'reopen', why);
      onReopened();
    } catch (err) {
      onError((err as AppError)?.message || `Could not reopen ${row.name}'s ID.`);
      setBusy(false);
    }
  };

  const idType = rec?.idType || row.idType;
  const photos = [
    { key: 'front', label: idType === 'passport' ? 'Passport photo page' : 'Front of ID', url: rec?.photos.front },
    { key: 'selfie', label: 'Selfie with ID', url: rec?.photos.selfie },
    ...(idType !== 'passport' ? [{ key: 'back', label: 'Back of ID', url: rec?.photos.back }] : []),
  ];
  const sameOn = rec?.sameNumberOn || [];
  const decidedOn = row.reviewedAt ? fmt.when(row.reviewedAt) : null;

  return (
    <>
      <div className="vf-scrim" onClick={onClose} />
      <aside className="vf-panel" role="dialog" aria-modal="true" aria-label={`ID record for ${row.name}`} tabIndex={-1} ref={ref}>
        <header className="vf-ph">
          <div className="desk-person">
            <span className="request-avatar" aria-hidden="true">
              <AvatarContent name={row.name} avatarUrl={null} />
            </span>
            <div style={{ minWidth: 0 }}>
              <strong>{row.name}</strong>
              <p className="num">
                <span className="vf-hide-sm">{row.email}</span>
                {row.email && row.phone ? <span className="vf-hide-sm"> · </span> : null}
                {row.phone}
              </p>
            </div>
          </div>
          <div className="vf-ph-nav">
            <span className="vf-pos">
              {pos} of {total}
            </span>
            <button type="button" className="vf-icon" disabled={!onPrev} onClick={onPrev} aria-label="Previous ID">
              <span className="vf-rot-l">
                <Icon name="chevron" />
              </span>
            </button>
            <button type="button" className="vf-icon" disabled={!onNext} onClick={onNext} aria-label="Next ID">
              <span className="vf-rot-r">
                <Icon name="chevron" />
              </span>
            </button>
            <button type="button" className="vf-icon" onClick={onClose} aria-label="Close">
              <Icon name="x" />
            </button>
          </div>
        </header>

        <div className="vf-pb">
          <div className={`vf-verdict vf-verdict-${row.status}`}>
            <DecisionTag row={row} />
            <span>
              {row.legacy
                ? 'Approved automatically: this runner joined before ID checks.'
                : [row.reviewedBy ? `by ${row.reviewedBy}` : null, decidedOn ? `on ${decidedOn}` : null]
                    .filter(Boolean)
                    .join(' ')}
            </span>
            {row.reason && (
              <p>
                <b>Reason given:</b> {row.reason}
              </p>
            )}
          </div>
          {sameOn.length > 0 && (
            <p className="idq-warn" role="note">
              <Icon name="alert" />
              Same ID number on another account: {sameOn.map((o) => o.name).join(', ')}
            </p>
          )}

          {error ? (
            <div className="vf-panel-error" role="alert">
              <span>{error}</span>
              <button type="button" className="btn vf-sm" onClick={() => void load()}>
                Try again
              </button>
            </div>
          ) : row.legacy ? (
            <p className="vf-none-box">No ID photos on file for this runner.</p>
          ) : (
            <div className="vf-photos">
              {photos.map((ph) => (
                <figure key={ph.key} className={ph.key === 'back' ? 'vf-photo vf-photo-wide' : 'vf-photo'}>
                  {!rec ? (
                    <span className="vf-photo-skel" aria-hidden="true" />
                  ) : ph.url ? (
                    <button type="button" onClick={() => setZoom({ url: ph.url!, label: ph.label })} aria-label={`Enlarge ${ph.label}`}>
                      <img src={ph.url} alt={`${ph.label} of ${row.name}`} />
                      <span className="vf-zoomhint">Tap to enlarge</span>
                    </button>
                  ) : (
                    <span className="vf-photo-missing">No photo</span>
                  )}
                  <figcaption>{ph.label}</figcaption>
                </figure>
              ))}
            </div>
          )}

          {!row.legacy && (
            <div className="idq-facts">
              <div>
                <span className="idq-k">Name on account</span>
                <b>{row.name}</b>
              </div>
              <div>
                <span className="idq-k">{idTypeLabel(idType || 'national_id')} number</span>
                <b className="num">{rec?.idNumber ?? (row.idLast4 ? `•••• ${row.idLast4}` : '-')}</b>
              </div>
              {row.submittedAt && (
                <div>
                  <span className="idq-k">Sent</span>
                  <b>{fmt.when(row.submittedAt)}</b>
                </div>
              )}
            </div>
          )}

          {reopening && (
            <fieldset className="vf-checks vf-reasons">
              <legend>Let them send their ID again. What should they fix?</legend>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={200}
                rows={3}
                aria-label="What should they fix"
              />
            </fieldset>
          )}
        </div>

        <footer className="vf-pf">
          {row.status === 'rejected' && !reopening ? (
            <>
              <span className="vf-keys vf-keys-say">Rejected by mistake? Let them send their ID again.</span>
              <div className="vf-pf-btns">
                <button type="button" className="btn" onClick={onClose}>
                  Close
                </button>
                <button type="button" className="btn btn-primary" onClick={() => setReopening(true)}>
                  Let them send again
                </button>
              </div>
            </>
          ) : reopening ? (
            <>
              <span className="vf-keys vf-keys-say">They get a message and can send new photos.</span>
              <div className="vf-pf-btns">
                <button type="button" className="btn" onClick={() => setReopening(false)} disabled={busy}>
                  Back
                </button>
                <button type="button" className="btn btn-primary" disabled={note.trim().length < 5 || busy} onClick={reopen}>
                  {busy ? 'Sending…' : 'Reopen ID check'}
                </button>
              </div>
            </>
          ) : (
            <>
              <span className="vf-keys vf-keys-say">
                {row.status === 'reupload' ? 'Waiting for them to send new photos.' : 'Read-only record.'}
              </span>
              <div className="vf-pf-btns">
                <button type="button" className="btn" onClick={onClose}>
                  Close
                </button>
              </div>
            </>
          )}
        </footer>
      </aside>
      {zoom && (
        <div className="vf-zoom" role="dialog" aria-label={zoom.label} onClick={() => setZoom(null)}>
          <img src={zoom.url} alt={zoom.label} />
          <span>{zoom.label} · click anywhere or press Esc to close</span>
        </div>
      )}
    </>
  );
};
