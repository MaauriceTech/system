/*
 * "ID checks" tab on /admin/verification#ids.
 * - The server sends 20 runners at a time (search, filters and sort run on the server). Rows carry
 *   no photos and only the last 4 ID digits.
 * - Opening a runner loads the full number and short-lived photo links, and tells other admins
 *   "<name> is reviewing this" for 2 minutes.
 * - Approve unlocks after the 3 checks. Reject and "Ask to re-upload" need a reason. A decision is
 *   sent after 6 seconds so "Undo" can cancel it (no confirm pop-up). Leaving the page sends any
 *   decision that is still waiting.
 * - "Reviewed" shows decided IDs (read-only, with photos); a rejection can be reopened there.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AdminIdCheck, AdminIdCheckPage, AdminIdCheckRow, AppError, IdQueueFilter } from '../types';
import { mockApi } from '../services/mockApi';
import { AvatarContent, Icon, timeAgo } from './workspaceCore';
import { ReviewedIds } from './AdminReviewedIds';
import {
  EmptyState,
  Kpi,
  Pager,
  SearchBox,
  VF_PAGE_SIZE,
  idTypeLabel,
  isOverADay,
  waitLabel,
} from './verificationParts';

export const ID_REUPLOAD_REASONS = [
  { id: 'blurry', label: 'A photo is blurry or too dark.' },
  { id: 'cut', label: 'Part of the ID is cut off.' },
  { id: 'selfie', label: "The selfie doesn't clearly show your face and the ID." },
  { id: 'number', label: "The ID number doesn't match the photo." },
  { id: 'name', label: "The name on the ID doesn't match your account." },
  { id: 'other', label: 'Something else (explain in the note).' },
] as const;

/** Reasons for a final "no". The runner sees the reason and cannot send again. */
export const ID_REJECT_REASONS = [
  { id: 'fake', label: 'The ID looks fake or edited.' },
  { id: 'someone', label: 'The ID belongs to someone else.' },
  { id: 'face', label: 'The person in the selfie is not the person on the ID.' },
  { id: 'dupe', label: 'This ID is already used on another account.' },
  { id: 'other', label: 'Something else (explain in the note).' },
] as const;

/** How long "Undo" stays on screen before the decision is sent. */
export const ID_UNDO_MS = 6000;
const SEARCH_DEBOUNCE_MS = 300;
/** Re-claim the open runner before the server's 2-minute claim runs out. */
const CLAIM_REFRESH_MS = 75_000;

type Decision = 'approve' | 'reupload' | 'reject';
interface PendingDecision {
  row: AdminIdCheckRow;
  decision: Decision;
  reason?: string;
  timer: number;
}

const FILTERS: Array<[IdQueueFilter, string]> = [
  ['all', 'All'],
  ['old', 'Waiting over 24 h'],
  ['again', 'Sent again'],
  ['flag', 'Same ID number'],
];

export const IdChecksTab: React.FC<{
  /** False while the Express tab is showing (the tab stays mounted so Undo keeps working). */
  active: boolean;
  /** Bumped by the page when something changed elsewhere (realtime, another tab). */
  refreshKey: number;
  /** A decision reached the server: the page refreshes the bell, nav count and badge. */
  onQueueChanged: () => void;
  /** Runners hidden while their decision waits for Undo (the tab badge subtracts them). */
  onPendingCount: (n: number) => void;
  onError: (message: string) => void;
}> = ({ active, refreshKey, onQueueChanged, onPendingCount, onError }) => {
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<IdQueueFilter>('all');
  const [sort, setSort] = useState<'old' | 'new'>('old');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AdminIdCheckPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [view, setView] = useState<'waiting' | 'reviewed'>('waiting');
  const [reviewedKey, setReviewedKey] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const [openFirstOnLoad, setOpenFirstOnLoad] = useState(false);
  const [pending, setPending] = useState<Record<string, PendingDecision>>({});
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  const [toast, setToast] = useState<{ text: string; undoId?: string } | null>(null);
  const toastTimer = useRef<number>();
  const lastFocus = useRef<HTMLElement | null>(null);
  const reqSeq = useRef(0);

  // Callbacks from the page can change every render; read them through refs so effects stay put.
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const onQueueChangedRef = useRef(onQueueChanged);
  onQueueChangedRef.current = onQueueChanged;
  const onPendingCountRef = useRef(onPendingCount);
  onPendingCountRef.current = onPendingCount;

  const reload = useCallback(() => setReloadTick((n) => n + 1), []);

  // Search waits until typing pauses.
  useEffect(() => {
    const t = window.setTimeout(() => setQ(qInput.trim()), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [qInput]);
  useEffect(() => setPage(1), [q, filter, sort]);

  useEffect(() => {
    const seq = ++reqSeq.current;
    setLoading(true);
    mockApi
      .listIdChecks({ page, pageSize: VF_PAGE_SIZE, q, filter, sort })
      .then((res) => {
        if (seq !== reqSeq.current) return;
        // The page emptied (e.g. after decisions): step back to the last page that has rows.
        if (res.items.length === 0 && res.total > 0 && page > 1) {
          setPage(Math.max(1, Math.ceil(res.total / VF_PAGE_SIZE)));
          return;
        }
        setData(res);
        setLoadError(null);
      })
      .catch((err: AppError) => {
        if (seq !== reqSeq.current) return;
        setLoadError(err?.message || 'The ID queue could not load.');
      })
      .finally(() => {
        if (seq === reqSeq.current) setLoading(false);
      });
  }, [page, q, filter, sort, refreshKey, reloadTick]);

  const pendingRows = useMemo(() => Object.values(pending).map((p) => p.row), [pending]);
  useEffect(() => onPendingCountRef.current(pendingRows.length), [pendingRows.length]);

  const rows = useMemo(() => (data?.items || []).filter((r) => !pending[r.userId]), [data, pending]);
  const hiddenHere = (data?.items.length || 0) - rows.length;
  const total = Math.max(0, (data?.total || 0) - hiddenHere);
  const counts = useMemo(() => {
    const c = data?.counts || { all: 0, old: 0, again: 0, flag: 0 };
    return {
      all: Math.max(0, c.all - pendingRows.length),
      old: Math.max(0, c.old - pendingRows.filter((r) => isOverADay(r.submittedAt)).length),
      again: Math.max(0, c.again - pendingRows.filter((r) => r.resubmitted).length),
      flag: Math.max(0, c.flag - pendingRows.filter((r) => r.sameNumber).length),
    };
  }, [data, pendingRows]);

  // "Next" from the last row of a page opens the first row of the next page.
  useEffect(() => {
    if (openFirstOnLoad && !loading && rows.length) {
      setOpenFirstOnLoad(false);
      setOpenId(rows[0].userId);
    }
  }, [openFirstOnLoad, loading, rows]);

  const idx = openId ? rows.findIndex((r) => r.userId === openId) : -1;
  const current = idx >= 0 ? rows[idx] : null;
  const hasNextPage = page * VF_PAGE_SIZE < (data?.total || 0);

  // Panel closed because its row went away (decided elsewhere, filtered out): put focus back.
  useEffect(() => {
    if (openId && !current && !loading && !openFirstOnLoad) setOpenId(null);
  }, [openId, current, loading, openFirstOnLoad]);
  useEffect(() => {
    if (!active || view !== 'waiting') setOpenId(null);
  }, [active, view]);

  const openRow = (userId: string) => {
    if (!openId) lastFocus.current = document.activeElement as HTMLElement | null;
    setOpenId(userId);
  };
  const closePanel = useCallback(() => {
    setOpenId(null);
    const el = lastFocus.current;
    window.setTimeout(() => {
      if (el && document.contains(el)) el.focus();
    }, 0);
  }, []);

  const showToast = useCallback((t: { text: string; undoId?: string }) => {
    window.clearTimeout(toastTimer.current);
    setToast(t);
    toastTimer.current = window.setTimeout(() => setToast(null), ID_UNDO_MS);
  }, []);
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  const send = useCallback(
    async (p: PendingDecision, keepalive = false) => {
      try {
        await mockApi.reviewIdCheck(p.row.userId, p.decision, p.reason, { keepalive });
      } catch (err) {
        onErrorRef.current(
          (err as AppError)?.code === 'INVALID_TRANSITION'
            ? `${p.row.name} was already reviewed by another admin.`
            : (err as AppError)?.message || `Could not save the decision for ${p.row.name}.`,
        );
      }
    },
    [],
  );

  const commit = useCallback(
    async (userId: string) => {
      const p = pendingRef.current[userId];
      if (!p) return;
      window.clearTimeout(p.timer);
      await send(p);
      setPending((all) => {
        const next = { ...all };
        delete next[userId];
        return next;
      });
      reload();
      setReviewedKey((n) => n + 1);
      onQueueChangedRef.current();
    },
    [send, reload],
  );

  // Leaving the page or closing the tab: send what is still waiting.
  useEffect(() => {
    const flush = () => {
      Object.values(pendingRef.current).forEach((p) => {
        window.clearTimeout(p.timer);
        void send(p, true);
      });
      pendingRef.current = {};
    };
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      const left = Object.values(pendingRef.current);
      if (left.length) {
        flush();
        onQueueChangedRef.current();
      }
    };
  }, [send]);

  const decide = (row: AdminIdCheckRow, decision: Decision, reason?: string) => {
    const at = rows.findIndex((r) => r.userId === row.userId);
    const after = rows.slice(at + 1);
    const before = rows.slice(0, at).reverse();
    const pick = after.find((r) => !r.reviewingBy) || before.find((r) => !r.reviewingBy) || after[0] || before[0];
    const timer = window.setTimeout(() => void commit(row.userId), ID_UNDO_MS);
    setPending((all) => ({ ...all, [row.userId]: { row, decision, reason, timer } }));
    if (pick) setOpenId(pick.userId);
    else if (hasNextPage) setOpenFirstOnLoad(true);
    else closePanel();
    showToast({
      text:
        decision === 'approve'
          ? `${row.name} approved.`
          : decision === 'reject'
            ? `${row.name}'s ID was rejected.`
            : `${row.name} was asked to send their ID again.`,
      undoId: row.userId,
    });
  };

  const undo = (userId: string) => {
    const p = pendingRef.current[userId];
    if (!p) return;
    window.clearTimeout(p.timer);
    setPending((all) => {
      const next = { ...all };
      delete next[userId];
      return next;
    });
    setOpenFirstOnLoad(false);
    setOpenId(userId);
    showToast({ text: `Undone. ${p.row.name} is back in the queue.` });
  };

  const goNext = () => {
    if (idx < rows.length - 1) setOpenId(rows[idx + 1].userId);
    else if (hasNextPage) {
      setOpenFirstOnLoad(true);
      setPage(page + 1);
    }
  };
  const goPrev = idx > 0 ? () => setOpenId(rows[idx - 1].userId) : undefined;

  const reviewedToday = (data?.reviewedToday || 0) + pendingRows.length;
  const pos = (page - 1) * VF_PAGE_SIZE + idx + 1;

  return (
    <>
      <div className="kpi-strip vf-kpis" style={{ marginBottom: 16 }} role="group" aria-label="ID check summary">
        <Kpi
          label="IDs waiting"
          icon="clock"
          value={counts.all}
          note={data?.oldestSubmittedAt && counts.all ? `Oldest waiting ${waitLabel(data.oldestSubmittedAt)}` : 'Queue clear'}
        />
        <Kpi label="Waiting over 24 h" icon="alert" value={counts.old} note="Review these first" warn={counts.old > 0} />
        <Kpi label="Reviewed today" icon="check" value={reviewedToday} note="Approved, sent back or rejected" />
        <Kpi label="Same ID number" icon="shield" value={counts.flag} note="Used on another account" warn={counts.flag > 0} />
      </div>

      <div className="vf-views" role="group" aria-label="Show">
        <button type="button" aria-pressed={view === 'waiting'} onClick={() => setView('waiting')}>
          Waiting <span>{counts.all}</span>
        </button>
        <button type="button" aria-pressed={view === 'reviewed'} onClick={() => setView('reviewed')}>
          Reviewed
        </button>
      </div>

      {view === 'reviewed' ? (
        <ReviewedIds
          refreshKey={refreshKey + reviewedKey}
          onChanged={() => {
            reload();
            onQueueChangedRef.current();
          }}
          onError={(m) => onErrorRef.current(m)}
        />
      ) : (
      <section className="card vf-card" aria-labelledby="h-idq">
        <h2 id="h-idq" className="sr-only">
          ID checks waiting
        </h2>
        <div className="vf-toolbar">
          <SearchBox value={qInput} onChange={setQInput} placeholder="Search name, phone or ID number" />
          <label className="vf-sort">
            <span>Sort</span>
            <select value={sort} onChange={(e) => setSort(e.target.value as 'old' | 'new')} aria-label="Sort ID checks">
              <option value="old">Oldest first</option>
              <option value="new">Newest first</option>
            </select>
          </label>
        </div>
        <div className="vf-chips" role="group" aria-label="Filter ID checks">
          {FILTERS.map(([k, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={filter === k}
              onClick={() => setFilter(k)}
              className={k === 'flag' && counts.flag ? 'vf-chip-flag' : undefined}
            >
              {label} <span>{counts[k]}</span>
            </button>
          ))}
        </div>

        {loadError && !data ? (
          <div className="page-empty">
            <div className="state">
              <span className="state-icon">
                <Icon name="alert" />
              </span>
              <div>
                <strong>The ID queue could not load</strong>
                <p>
                  {loadError}{' '}
                  <button type="button" className="vf-link" onClick={reload}>
                    Try again
                  </button>
                </p>
              </div>
            </div>
          </div>
        ) : rows.length ? (
          <div className="vf-list" role="table" aria-label="Runners waiting for an ID check" aria-busy={loading}>
            <div className="vf-row vf-head" role="row">
              <span role="columnheader">Runner</span>
              <span role="columnheader">ID</span>
              <span role="columnheader">Waiting</span>
              <span role="columnheader">Notes</span>
              <span role="columnheader" className="vf-right">
                Action
              </span>
            </div>
            {rows.map((r) => (
              <div
                key={r.userId}
                className="vf-row vf-click"
                role="row"
                aria-label={`ID check for ${r.name}`}
                onClick={() => openRow(r.userId)}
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
                  <b>{idTypeLabel(r.idType)}</b>
                  <small className="num">•••• {r.idLast4}</small>
                </span>
                <span role="cell">
                  <span className={isOverADay(r.submittedAt) ? 'vf-wait vf-wait-old' : 'vf-wait'}>{waitLabel(r.submittedAt)}</span>
                </span>
                <span role="cell" className="vf-notes">
                  {r.reviewingBy && <span className="vf-tag vf-tag-claim">{r.reviewingBy} is reviewing</span>}
                  {r.sameNumber && <span className="vf-tag vf-tag-flag">Same ID number</span>}
                  {r.resubmitted && <span className="vf-tag">Sent again</span>}
                  {!r.sameNumber && !r.resubmitted && !r.reviewingBy && <span className="vf-none">-</span>}
                </span>
                <span role="cell" className="vf-right">
                  <button
                    type="button"
                    className="btn vf-sm"
                    aria-label={`Review ${r.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      openRow(r.userId);
                    }}
                  >
                    Review
                  </button>
                </span>
              </div>
            ))}
          </div>
        ) : loading && !data ? (
          <EmptyState title="Loading">Getting the runners waiting for an ID check.</EmptyState>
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
          <EmptyState title="All caught up">New runners appear here after they send their ID.</EmptyState>
        )}
        <Pager page={page} pageSize={VF_PAGE_SIZE} total={total} setPage={setPage} noun="runners" />
      </section>
      )}

      {current && active && view === 'waiting' && (
        <IdReviewPanel
          key={current.userId}
          row={current}
          pos={pos}
          total={total}
          onClose={closePanel}
          onPrev={goPrev}
          onNext={idx < rows.length - 1 || hasNextPage ? goNext : undefined}
          onDecide={(decision, reason) => decide(current, decision, reason)}
          onGone={(message) => {
            onErrorRef.current(message);
            reload();
            onQueueChangedRef.current();
          }}
        />
      )}
      {toast && (
        <div className={current && active && view === 'waiting' ? 'vf-toast vf-toast-panel' : 'vf-toast'} role="status">
          <span>{toast.text}</span>
          {toast.undoId && pending[toast.undoId] && (
            <button type="button" onClick={() => undo(toast.undoId!)}>
              Undo
            </button>
          )}
        </div>
      )}
    </>
  );
};

/* ---------- one runner at a time ---------- */
export const ID_CHECKS = ['The name matches the account', 'The face matches the selfie', 'The ID number is readable'];

const IdReviewPanel: React.FC<{
  row: AdminIdCheckRow;
  pos: number;
  total: number;
  onClose: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onDecide: (decision: Decision, reason?: string) => void;
  /** The ID is no longer waiting (another admin decided it). */
  onGone: (message: string) => void;
}> = ({ row, pos, total, onClose, onPrev, onNext, onDecide, onGone }) => {
  const [detail, setDetail] = useState<AdminIdCheck | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ticks, setTicks] = useState([false, false, false]);
  const [mode, setMode] = useState<'view' | 'reupload' | 'reject'>('view');
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [zoom, setZoom] = useState<{ url: string; label: string } | null>(null);
  const lastPhotoRefresh = useRef(0);
  const ref = useRef<HTMLElement>(null);
  const onGoneRef = useRef(onGone);
  onGoneRef.current = onGone;
  const allTicked = ticks.every(Boolean);
  const canApprove = allTicked && Boolean(detail);
  const noteNeeded = reason === 'other' && !note.trim();

  const load = useCallback(
    async (keepPhotos: boolean) => {
      try {
        const d = await mockApi.getIdCheck(row.userId);
        setDetail((old) => (keepPhotos && old ? { ...old, reviewingBy: d.reviewingBy ?? null } : d));
        setError(null);
      } catch (err) {
        const e = err as AppError;
        if (e?.code === 'INVALID_TRANSITION' || e?.code === 'NOT_FOUND') {
          onGoneRef.current(`${row.name} was already reviewed by another admin.`);
        } else if (!keepPhotos) {
          setError(e?.message || 'This ID could not load.');
        }
      }
    },
    [row.userId, row.name],
  );

  // Open: load photos and claim it. Keep the claim fresh while open; let it go on close.
  useEffect(() => {
    void load(false);
    const t = window.setInterval(() => void load(true), CLAIM_REFRESH_MS);
    return () => {
      window.clearInterval(t);
      void mockApi.releaseIdCheck(row.userId).catch(() => undefined);
    };
  }, [load, row.userId]);

  // Photo links last 10 minutes; if one has run out, get fresh links (at most every 30 s).
  const onPhotoError = () => {
    if (Date.now() - lastPhotoRefresh.current < 30_000) return;
    lastPhotoRefresh.current = Date.now();
    void load(false);
  };

  useEffect(() => {
    ref.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const switchMode = (next: 'view' | 'reupload' | 'reject') => {
    setMode(next);
    setReason('');
    setNote('');
  };

  const sendWithReason = () => {
    if (mode === 'view' || !reason || noteNeeded) return;
    const list = mode === 'reject' ? ID_REJECT_REASONS : ID_REUPLOAD_REASONS;
    const picked = list.find((r) => r.id === reason);
    const text = reason === 'other' ? note.trim() : [picked?.label, note.trim()].filter(Boolean).join(' ');
    onDecide(mode, text.slice(0, 300));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      const typing =
        !!el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && (el as HTMLInputElement).type !== 'checkbox' && (el as HTMLInputElement).type !== 'radio';
      if (e.key === 'Escape') {
        e.preventDefault();
        if (zoom) setZoom(null);
        else if (mode !== 'view') switchMode('view');
        else onClose();
        return;
      }
      if (typing || zoom) return;
      if (e.key === 'ArrowRight' && onNext) onNext();
      else if (e.key === 'ArrowLeft' && onPrev) onPrev();
      else if (mode === 'view' && (e.key === '1' || e.key === '2' || e.key === '3')) {
        setTicks((t) => t.map((v, i) => (i === Number(e.key) - 1 ? !v : v)));
      } else if ((e.key === 'a' || e.key === 'A') && canApprove && mode === 'view') onDecide('approve');
      else if ((e.key === 'r' || e.key === 'R') && mode === 'view') switchMode('reupload');
      else if ((e.key === 'x' || e.key === 'X') && mode === 'view') switchMode('reject');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoom, mode, canApprove, onNext, onPrev, onClose, onDecide]);

  const idType = detail?.idType || row.idType;
  const photos = [
    { key: 'front', label: idType === 'passport' ? 'Passport photo page' : 'Front of ID', url: detail?.photos.front },
    { key: 'selfie', label: 'Selfie with ID', url: detail?.photos.selfie },
    ...(idType === 'national_id' ? [{ key: 'back', label: 'Back of ID', url: detail?.photos.back }] : []),
  ];
  const sameOn = detail?.sameNumberOn || [];
  const claimedBy = detail?.reviewingBy || row.reviewingBy;

  return (
    <>
      <div className="vf-scrim" onClick={onClose} />
      <aside
        className="vf-panel"
        role="dialog"
        aria-modal="true"
        aria-label={`Review ID for ${row.name}`}
        tabIndex={-1}
        ref={ref}
      >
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
            <button type="button" className="vf-icon" disabled={!onPrev} onClick={onPrev} aria-label="Previous runner">
              <span className="vf-rot-l">
                <Icon name="chevron" />
              </span>
            </button>
            <button type="button" className="vf-icon" disabled={!onNext} onClick={onNext} aria-label="Next runner">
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
          <div className="vf-meta">
            <span className={isOverADay(row.submittedAt) ? 'vf-wait vf-wait-old' : 'vf-wait'}>Waiting {waitLabel(row.submittedAt)}</span>
            <span>Sent {timeAgo(row.submittedAt)}</span>
          </div>
          {claimedBy && (
            <p className="vf-claim" role="note">
              <Icon name="info" />
              <span>
                <b>{claimedBy}</b> is reviewing this runner right now. Pick another one unless you agreed to take it.
              </span>
            </p>
          )}
          {(sameOn.length > 0 || (!detail && row.sameNumber)) && (
            <p className="idq-warn" role="note">
              <Icon name="alert" />
              Same ID number on another account{sameOn.length ? `: ${sameOn.map((o) => o.name).join(', ')}` : ''}
            </p>
          )}
          {row.resubmitted && row.previousReason && (
            <p className="idq-prev">
              <b>Last time you asked:</b> {row.previousReason}
            </p>
          )}

          {error ? (
            <div className="vf-panel-error" role="alert">
              <span>{error}</span>
              <button type="button" className="btn vf-sm" onClick={() => void load(false)}>
                Try again
              </button>
            </div>
          ) : (
            <div className="vf-photos">
              {photos.map((ph) => (
                <figure key={ph.key} className={ph.key === 'back' ? 'vf-photo vf-photo-wide' : 'vf-photo'}>
                  {!detail ? (
                    <span className="vf-photo-skel" aria-hidden="true" />
                  ) : ph.url ? (
                    <button type="button" onClick={() => setZoom({ url: ph.url!, label: ph.label })} aria-label={`Enlarge ${ph.label}`}>
                      <img src={ph.url} alt={`${ph.label} of ${row.name}`} onError={onPhotoError} />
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

          <div className="idq-facts">
            <div>
              <span className="idq-k">Name on account</span>
              <b>{row.name}</b>
            </div>
            <div>
              <span className="idq-k">{idTypeLabel(idType)} number</span>
              <b className="num">{detail ? detail.idNumber : `•••• ${row.idLast4}`}</b>
            </div>
          </div>

          {mode === 'view' ? (
            <fieldset className="vf-checks">
              <legend>Before you approve, check:</legend>
              {ID_CHECKS.map((label, i) => (
                <label key={label}>
                  <input
                    type="checkbox"
                    checked={ticks[i]}
                    onChange={() => setTicks((t) => t.map((v, j) => (j === i ? !v : v)))}
                  />
                  <span>{label}</span>
                  <kbd aria-hidden="true">{i + 1}</kbd>
                </label>
              ))}
            </fieldset>
          ) : (
            <fieldset className={mode === 'reject' ? 'vf-checks vf-reasons vf-reasons-reject' : 'vf-checks vf-reasons'}>
              <legend>{mode === 'reject' ? 'Why are you rejecting this ID?' : 'Why do they need to send it again?'}</legend>
              {(mode === 'reject' ? ID_REJECT_REASONS : ID_REUPLOAD_REASONS).map((r) => (
                <label key={r.id}>
                  <input type="radio" name="vf-reason" checked={reason === r.id} onChange={() => setReason(r.id)} />
                  <span>{r.label}</span>
                </label>
              ))}
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={200}
                aria-label={reason === 'other' ? (mode === 'reject' ? 'Explain why' : 'Explain what to fix') : 'Add a note (optional)'}
                placeholder={
                  reason === 'other'
                    ? mode === 'reject'
                      ? 'Explain why (needed)'
                      : 'Explain what to fix (needed)'
                    : mode === 'reject'
                      ? 'Add a note (optional)'
                      : 'Add a note (optional), e.g. Retake the back photo in good light.'
                }
                rows={2}
              />
            </fieldset>
          )}
        </div>

        <footer className="vf-pf">
          {mode === 'view' ? (
            <>
              <span
                className="vf-keys"
                title="Keyboard shortcuts: Left/Right arrow = previous/next runner, 1-3 = tick a check, A = approve, R = ask to re-upload, X = reject, Esc = close"
              >
                <span className="vf-keys-lab">Keys:</span>
                <kbd aria-hidden="true">←</kbd>
                <kbd aria-hidden="true">→</kbd>
                <span>next runner</span>
                <kbd aria-hidden="true">A</kbd>
                <span>approve</span>
                <kbd aria-hidden="true">R</kbd>
                <span>re-upload</span>
                <kbd aria-hidden="true">X</kbd>
                <span>reject</span>
              </span>
              <div className="vf-pf-btns">
                <button type="button" className="btn btn-ghost-danger" onClick={() => switchMode('reject')}>
                  Reject
                </button>
                <button type="button" className="btn" onClick={() => switchMode('reupload')}>
                  Ask to re-upload
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!canApprove}
                  onClick={() => onDecide('approve')}
                  aria-describedby={canApprove ? undefined : 'vf-gate'}
                >
                  Approve
                </button>
              </div>
            </>
          ) : (
            <>
              <span className="vf-keys vf-keys-say">
                {mode === 'reject'
                  ? "They see this reason and can't send their ID again. You can reopen it later under Reviewed."
                  : 'They see this reason and send all the photos again.'}
              </span>
              <div className="vf-pf-btns">
                <button type="button" className="btn" onClick={() => switchMode('view')}>
                  Back
                </button>
                <button
                  type="button"
                  className={mode === 'reject' ? 'btn btn-danger' : 'btn btn-primary'}
                  disabled={!reason || noteNeeded}
                  onClick={sendWithReason}
                >
                  {mode === 'reject' ? 'Reject ID' : 'Send request'}
                </button>
              </div>
            </>
          )}
        </footer>
        {!canApprove && mode === 'view' && (
          <p className="vf-gate" id="vf-gate">
            {detail ? 'Tick all three checks to approve.' : 'Loading the photos…'}
          </p>
        )}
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
