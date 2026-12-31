/**
 * Admin Errands list (image-51 design) and errand page (5356 design: rows open the errand,
 * actions live on the errand page). Real data and the real admin cancel.
 */
import { useState } from 'react';
import { AlertTriangle, Check, ChevronLeft, ChevronRight, Clock, FileText, Search, Star, Users, Zap } from 'lucide-react';
import { AREAS } from '../../data/constants';
import type { Errand, ErrandStatus } from '../../types';
import { csvCell, downloadTextFile, fmt, fullErrandTitle, parseErrandDescription, REPLY_WINDOW_MIN, AUTO_CONFIRM_HOURS, MS_HOUR, timeAgo } from '../workspaceCore';
import { ArHead, Avatar, Card, DETAIL_WORD, EXPIRED_FLAG, ErrandState, Modal, STATUS_WORD, SvcIcon, Tag, kes } from './adminUi';

const GROUP: Record<'live' | 'done' | 'off', ErrandStatus[]> = {
  live: ['pending', 'accepted', 'in_progress', 'completed'],
  done: ['confirmed'],
  off: ['rejected', 'cancelled'],
};
/* The real system lets admins cancel only accepted or in-progress errands. */
const CANCELLABLE: ErrandStatus[] = ['accepted', 'in_progress'];
const PAGE = 10;
type ListFilter = 'all' | 'live' | 'look' | 'done' | 'off';

/** Short list title: cut at a whole word (never mid-word), drop a dangling comma or joining word, then "…". */
const SMALL_WORDS = new Set(['a', 'an', 'and', 'the', 'of', 'to', 'from', 'for', 'at', 'in', 'on', 'with', '&']);
function listTitle(t: string, max = 72): string {
  const clean = t.replace(/\s+/g, ' ').replace(/[\u2026.]+$/, '').trim();
  if (clean.length <= max) return clean;
  const words = clean.slice(0, max + 1).split(' ');
  words.pop();
  while (words.length > 3 && SMALL_WORDS.has(words[words.length - 1].toLowerCase().replace(/[,;:]+$/, ''))) words.pop();
  return `${words.join(' ').replace(/[,;:\-\s]+$/, '')}…`;
}

/** Errands list (image-51): five filter cards, search + area, one table, page buttons. */
export function AdminErrandsList({ errands, customerName, providerName, flagOf, onOpen, initialQuery = '' }: {
  /** Pre-filled search, e.g. "Search all errands for …" from the provider profile. */
  initialQuery?: string;
  errands: Errand[];
  customerName: (e: Errand) => string;
  providerName: (e: Errand) => string;
  flagOf: (e: Errand) => string | null;
  onOpen: (id: string) => void;
}) {
  const [f, setF] = useState<ListFilter>('all');
  const [area, setArea] = useState('');
  const [q, setQ] = useState(initialQuery);
  const [page, setPage] = useState(0);
  const all = errands.slice().sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const late = (e: Errand) => flagOf(e) === EXPIRED_FLAG;
  /* Every errand sits in exactly one card: an expired reply window counts under "Needs a look", not "Live". */
  const inGroup = (e: Errand, k: ListFilter) =>
    k === 'all' ? true : k === 'look' ? late(e) : k === 'live' ? GROUP.live.includes(e.status) && !late(e) : GROUP[k].includes(e.status) && !late(e);
  const count = (k: ListFilter) => all.filter((e) => inGroup(e, k)).length;
  const ql = q.trim().toLowerCase();
  const list = all.filter((e) =>
    inGroup(e, f) &&
    (!area || e.area === area) &&
    (!ql || [e.description, customerName(e), providerName(e), e.id, e.serviceType, e.area].join(' ').toLowerCase().includes(ql)));
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const pg = Math.min(page, pages - 1);
  const rows = list.slice(pg * PAGE, pg * PAGE + PAGE);
  const doneN = count('done');
  const cards: { k: ListFilter; label: string; sub: string; tone: string }[] = [
    { k: 'all', label: 'All errands', sub: 'Every status', tone: '' },
    { k: 'live', label: 'Live', sub: 'Open or in progress', tone: 'info' },
    { k: 'look', label: 'Needs a look', sub: 'Reply window expired', tone: 'bad' },
    { k: 'done', label: 'Done', sub: all.length ? `${Math.round((doneN / all.length) * 100)}% of all errands` : 'None yet', tone: 'ok' },
    { k: 'off', label: 'Stopped', sub: 'Did not finish', tone: 'warn' },
  ];
  const title = cards.find((c) => c.k === f)!.label;
  const reset = () => setPage(0);

  const exportCsv = () => {
    const head = ['Errand ID', 'Errand', 'Category', 'Area', 'Customer', 'Runner', 'Status', 'Posted', 'Fee (KES)'];
    const body = list.map((e) => [
      e.id, fullErrandTitle(e), e.serviceType, e.area, customerName(e), providerName(e),
      late(e) ? EXPIRED_FLAG : STATUS_WORD[e.status] || e.status, new Date(e.createdAt).toISOString().slice(0, 16).replace('T', ' '), e.serviceFee,
    ].map(csvCell).join(','));
    downloadTextFile('nyeri-errands.csv', [head.map(csvCell).join(','), ...body].join('\n'), 'text/csv;charset=utf-8');
  };

  return (
    <div className="ar-page ar-el">
      <header className="ar-el-head">
        <h1 tabIndex={-1} id="page-h">Errands</h1>
        <button type="button" className="ar-el-btn" onClick={exportCsv} disabled={!list.length}>Export CSV</button>
      </header>

      <div className="ar-el-cards" role="group" aria-label="Filter errands">
        {cards.map((c) => (
          <button key={c.k} type="button" className={`ar-el-card${f === c.k ? ' on' : ''}`} aria-pressed={f === c.k} onClick={() => { setF(c.k); reset(); }}>
            <span className="ar-el-card-l">{c.label}</span>
            <b className={`ar-el-card-n ${c.tone}`}>{count(c.k).toLocaleString('en-KE')}</b>
            <small>{c.sub}</small>
          </button>
        ))}
      </div>

      <div className="ar-el-tools">
        <label className="ar-el-search">
          <span className="sr-only">Search errands</span>
          <Search size={16} aria-hidden="true" />
          <input type="search" value={q} onChange={(ev) => { setQ(ev.target.value); reset(); }} placeholder="Search errand, customer, runner or ID" />
        </label>
        <label className="ar-el-area">
          <span className="sr-only">Area</span>
          <select value={area} onChange={(ev) => { setArea(ev.target.value); reset(); }}>
            <option value="">All areas</option>
            {AREAS.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
      </div>

      <section className="ar-el-table" aria-label={`${title}${area ? ` · ${area}` : ''}`}>
        <div className="ar-el-tw">
          <table>
            <colgroup><col className="c-err" /><col className="c-ppl" /><col className="c-ppl" /><col className="c-st" /><col className="c-fee" /><col className="c-go" /></colgroup>
            <thead>
              <tr><th>Errand</th><th>Customer</th><th>Runner</th><th>Status</th><th className="r">Fee</th><th><span className="sr-only">Open</span></th></tr>
            </thead>
            <tbody>
              {rows.map((e) => {
                const flag = flagOf(e);
                const runner = providerName(e);
                return (
                  <tr key={e.id} tabIndex={0} className={flag === EXPIRED_FLAG ? 'late' : undefined}
                    onClick={() => onOpen(e.id)} onKeyDown={(ev) => { if (ev.key === 'Enter') onOpen(e.id); }}>
                    <td className="ar-el-err">
                      <span className="ar-el-errand">
                        <SvcIcon s={e.serviceType} size={34} />
                        <span>
                          <b title={fullErrandTitle(e)}>{listTitle(fullErrandTitle(e))}</b>
                          <small>{e.serviceType} · {e.area} · {timeAgo(e.createdAt)}{e.urgency === 'express' && <span className="ar-xp"><Zap size={10} />Express</span>}</small>
                        </span>
                      </span>
                    </td>
                    <td data-label="Customer"><span className="ar-el-who"><Avatar name={customerName(e)} size={26} /><span>{customerName(e)}</span></span></td>
                    <td data-label="Runner">
                      {runner === 'Unassigned'
                        ? <span className="ar-el-dim">Unassigned</span>
                        : <span className="ar-el-who"><Avatar name={runner} size={26} /><span>{runner}</span></span>}
                    </td>
                    <td data-label="Status"><ErrandState s={e.status} flag={flag} /></td>
                    <td data-label="Fee" className="r ar-el-fee">{kes(e.serviceFee)}</td>
                    <td className="ar-el-go" aria-hidden="true"><ChevronRight size={17} /></td>
                  </tr>
                );
              })}
              {!rows.length && <tr className="ar-el-none"><td colSpan={6}>No errands match.</td></tr>}
            </tbody>
          </table>
        </div>
        <footer className="ar-el-foot">
          <span>
            {list.length
              ? `Showing ${(pg * PAGE + 1).toLocaleString('en-KE')}–${(pg * PAGE + rows.length).toLocaleString('en-KE')} of ${list.length.toLocaleString('en-KE')}, newest first`
              : 'Showing 0 errands'}
          </span>
          <span className="ar-el-pager">
            <button type="button" className="ar-el-btn" onClick={() => setPage(pg - 1)} disabled={pg === 0}>Previous</button>
            <button type="button" className="ar-el-btn" onClick={() => setPage(pg + 1)} disabled={pg >= pages - 1}>Next</button>
          </span>
        </footer>
      </section>
    </div>
  );
}

/* ---------------------------------------------------------------- errand page */
type Step = { t: string; at?: string; sub?: string; state: 'done' | 'now' | 'next' | 'bad' };
const when = (iso?: string | null) => (iso ? fmt.when(iso) : undefined);

/** Every stage the errands table records, plus the stages still to come in grey. */
function errandSteps(e: Errand, runner: string, customer: string, comm: number): Step[] {
  const win = e.urgency === 'express' ? `${REPLY_WINDOW_MIN.express} min` : '1 h 30 min';
  const first = runner.split(' ')[0] || 'the runner';
  const out: Step[] = [{ t: 'Request created', at: when(e.createdAt), sub: `${e.urgency === 'express' ? 'Express' : 'Standard'} · ${win} to reply`, state: 'done' }];
  const done = (t: string, at?: string, sub?: string) => out.push({ t, at, sub, state: 'done' });
  const next = (...ts: string[]) => ts.forEach((t) => out.push({ t, state: 'next' }));
  const endedBy = e.endedBy === 'admin' ? 'Cancelled by admin' : e.endedBy === 'customer' ? 'Cancelled by customer' : e.endedBy === 'provider' ? 'Handed back by runner' : e.endedBy === 'system' ? 'Closed by the system' : 'Cancelled';
  switch (e.status) {
    case 'rejected':
      out.push({ t: e.endedBy === 'system' ? 'Reply window expired' : 'Declined by runner', sub: e.endedReason || `${runner} turned the request down`, state: 'bad' });
      break;
    case 'cancelled':
      if (e.acceptedAt) done('Accepted by runner', when(e.acceptedAt), runner);
      if (e.startedAt) done('Errand started', when(e.startedAt));
      out.push({ t: endedBy, sub: e.endedReason || 'Both people were told · no commission charged', state: 'bad' });
      break;
    case 'pending':
      if (e.isUnresponsive) {
        out.push({ t: 'Reply window expired', sub: `${runner} did not reply within ${win}`, state: 'bad' });
        break;
      }
      out.push({ t: 'Runner replies', sub: `Waiting for ${runner} to reply`, state: 'now' });
      next('Errand starts', 'Handover', 'Customer confirms');
      break;
    case 'accepted':
      done('Accepted by runner', when(e.acceptedAt), runner);
      out.push({ t: 'Errand starts', sub: e.scheduledFor ? `Scheduled for ${fmt.when(e.scheduledFor)}` : `Waiting for ${runner} to start`, state: 'now' });
      next('Handover', 'Customer confirms');
      break;
    case 'in_progress':
      done('Accepted by runner', when(e.acceptedAt), runner);
      done('Errand started', when(e.startedAt));
      out.push({ t: 'Handover', sub: `${runner} is on the errand`, state: 'now' });
      next('Customer confirms');
      break;
    case 'completed': {
      done('Accepted by runner', when(e.acceptedAt), runner);
      done('Errand started', when(e.startedAt));
      done('Handover completed', when(e.completedAt), 'Proof sent to the customer');
      const autoBy = e.completedAt ? fmt.when(new Date(Date.parse(e.completedAt) + AUTO_CONFIRM_HOURS * MS_HOUR).toISOString()) : null;
      out.push({ t: 'Customer confirms', sub: autoBy ? `Auto-confirms ${autoBy} if the customer does nothing (48h rule)` : 'Waiting for the customer (48h rule)', state: 'now' });
      break;
    }
    case 'confirmed':
      done('Accepted by runner', when(e.acceptedAt), runner);
      done('Errand started', when(e.startedAt));
      done('Handover completed', when(e.completedAt), 'Proof sent to the customer');
      done(e.autoConfirmed ? 'Auto-confirmed (48h rule)' : 'Confirmed by customer', undefined, `${kes(comm)} commission added to what ${first} owes`);
      if (e.rating) done(`Rated ${e.rating.score}★`, undefined, `by ${customer}`);
      break;
  }
  return out;
}

export function AdminErrandPage({ e, customer, customerPhone, runner, flag, linkedReportId, rating, onBack, onOpenRunner, onOpenReport, onCancel }: {
  e: Errand;
  customer: string;
  customerPhone: string;
  runner: string;
  flag: string | null;
  linkedReportId: string | null;
  rating: { score: number; comment: string | null } | null;
  onBack: () => void;
  onOpenRunner: (() => void) | null;
  onOpenReport: (() => void) | null;
  onCancel: (note?: string) => Promise<boolean>;
}) {
  const [stop, setStop] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const brief = parseErrandDescription(e);
  const title = fullErrandTitle(e, brief) || 'Errand brief';
  const comm = e.commissionAmount ?? Math.floor((e.serviceFee + 5) / 10);
  const ended = e.status === 'cancelled' || e.status === 'rejected';
  const canCancel = CANCELLABLE.includes(e.status);
  const steps = errandSteps(e, runner, customer, comm);
  const code = e.id.slice(0, 8).toUpperCase();
  return (
    <div className="ar-page">
      <ArHead
        title={<span className="ar-dtl-h"><span className="ar-kicker">Errand detail</span>{e.serviceType} · {e.area}<p>{customer} · {runner} · {code}</p></span>}
      >
        <button type="button" className="ar-btn" onClick={onBack}><ChevronLeft size={16} aria-hidden="true" /> Back to errands</button>
      </ArHead>
      <div className="ar-grid g-detail">
        <div className="ar-col">
          <Card>
            <div className="ar-brief">
              <SvcIcon s={e.serviceType} size={48} />
              <div className="m">
                <h2>{title}</h2>
                {brief.summary && brief.summary !== title && <p>{brief.summary}</p>}
              </div>
              <div className="ar-brief-tags">
                <ErrandState s={e.status} flag={flag === EXPIRED_FLAG ? flag : null} label={DETAIL_WORD[e.status]} />
                {e.urgency === 'express' && <span className="ar-xp big"><Zap size={12} />Express</span>}
              </div>
            </div>
            {flag && (
              <div className="ar-warn" role="note"><AlertTriangle size={18} aria-hidden="true" /><div><b>{flag}</b><span>{
                flag === EXPIRED_FLAG
                  ? `${runner} did not reply within ${e.urgency === 'express' ? '15 min' : '1 h 30 min'}. The customer can choose another runner.`
                  : flag === 'Open incident report'
                    ? 'A report about this errand is waiting for a decision.'
                    : flag === 'Provider commission blocked'
                      ? 'The runner owes KES 500 or more in commission, so their listing is paused until they pay.'
                      : 'Check the runner and any linked report below.'
              }</span></div></div>
            )}
            <div className="ar-kv">
              <div><span>Customer</span><b>{customer} · {customerPhone}</b></div>
              <div><span>Provider</span>{e.providerId && onOpenRunner ? <button type="button" className="ar-link" onClick={onOpenRunner}>{runner} →</button> : <b>Unassigned</b>}</div>
              <div><span>Service &amp; zone</span><b>{e.serviceType} · {e.area}</b></div>
              <div><span>Appointment</span><b>{e.scheduledFor ? fmt.when(e.scheduledFor) : 'Immediate'}</b></div>
              <div><span>Auto-confirmed</span><b>{e.autoConfirmed ? 'Yes (48h rule)' : 'No'}</b></div>
              <div><span>Request received</span><b>{fmt.when(e.createdAt)}</b></div>
            </div>
          </Card>
          {brief.hasStructuredItems && (
            <Card title="Items &amp; stops">
              <ul className="ar-items">
                {brief.items.map(([name, qty, n], i) => (
                  <li key={i}><div><b>{name}</b>{n && <small>{n}</small>}</div><em>{qty}</em></li>
                ))}
              </ul>
            </Card>
          )}
          <div className="ar-grid g-2">
            <Card title="Fee split">
              <div className={`ar-fees${ended ? ' void' : ''}`}>
                <div><span>Errand fee</span><b>{kes(e.serviceFee)}</b></div>
                <div><span>Commission (10%)</span><b>{kes(comm)}</b></div>
                <div className="tot"><span>Provider receives</span><b>{kes(e.serviceFee - comm)}</b></div>
                {brief.budgetKes != null && <div><span>Purchase budget</span><b>{kes(brief.budgetKes)}</b></div>}
              </div>
              <p className={`ar-feenote${ended ? ' bad' : ''}`}>
                {ended ? 'Not paid and no commission charged: the errand did not finish.'
                  : e.status === 'confirmed' ? 'Commission charged when the errand was confirmed.'
                  : 'Commission is only charged once the customer confirms (or after 48 h).'}
              </p>
            </Card>
            {rating ? (
              <Card title="Customer rating" action={<Tag tone="ok">{rating.score}★ / 5</Tag>} sub="Submitted after handover confirmation">
                <div className="ar-stars" aria-label={`${rating.score} out of 5`}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} size={20} className={n <= rating.score ? 'on' : ''} />)}</div>
                <p className={rating.comment ? 'ar-p' : 'ar-mute'}>{rating.comment || 'No written review comment attached.'}</p>
              </Card>
            ) : (
              <Card title="Customer rating" sub="Submitted after handover confirmation">
                <p className="ar-mute">{e.status === 'confirmed' ? 'The customer did not leave a rating.' : 'The customer can rate once the errand is confirmed.'}</p>
              </Card>
            )}
          </div>
          {e.proofUrl && (
            <Card title="Handover proof"><img className="ar-proof" src={e.proofUrl} alt="Handover proof" /></Card>
          )}
        </div>
        <div className="ar-col">
          <Card title="Actions">
            {linkedReportId && onOpenReport && (
              <button type="button" className="ar-act" onClick={onOpenReport}><FileText size={17} /><span><b>Open incident report</b><small>See the linked report in Support</small></span><ChevronRight size={16} /></button>
            )}
            {e.providerId && onOpenRunner && (
              <button type="button" className="ar-act" onClick={onOpenRunner}><Users size={17} /><span><b>View runner</b><small>{runner}'s profile and history</small></span><ChevronRight size={16} /></button>
            )}
            {canCancel ? (
              <button type="button" className="ar-act danger" onClick={() => { setNote(''); setStop(true); }}><AlertTriangle size={17} /><span><b>Cancel errand…</b><small>Both people are told. No commission is charged.</small></span><ChevronRight size={16} /></button>
            ) : (
              <p className="ar-none">
                {e.status === 'cancelled' ? (e.endedBy === 'admin' ? `Cancelled by admin.${e.endedReason ? ` Note: ${e.endedReason}` : ''}` : 'This errand is already cancelled.')
                  : e.status === 'rejected' ? 'The runner declined this errand, so there is nothing to cancel.'
                  : 'Only booked or in-progress errands can be cancelled.'}
              </p>
            )}
          </Card>
          <Card title="Timeline">
            <ol className="ar-steps">
              {steps.map((s, k) => (
                <li key={k} className={s.state}>
                  <i aria-hidden="true">{s.state === 'bad' ? '!' : s.state === 'done' ? <Check size={13} strokeWidth={3} /> : null}</i>
                  <div><b>{s.t}</b>{(s.at || s.sub) && <small>{[s.at, s.sub].filter(Boolean).join(' · ')}</small>}</div>
                </li>
              ))}
            </ol>
            <div className="ar-now"><Clock size={15} aria-hidden="true" /><span>Current status: <b>{DETAIL_WORD[e.status]}</b></span></div>
          </Card>
        </div>
      </div>
      <Modal open={stop} title="Cancel this errand?" onClose={() => setStop(false)}
        foot={<>
          <button type="button" className="ar-btn" onClick={() => setStop(false)}>Keep errand</button>
          <button type="button" className="ar-primary danger" disabled={busy} onClick={async () => {
            setBusy(true);
            const ok = await onCancel(note.trim() || undefined);
            setBusy(false);
            if (ok) setStop(false);
          }}>Cancel errand</button>
        </>}>
        <p style={{ color: 'var(--muted)' }}>{title} · {customer} → {runner}</p>
        <p>Both people are told. Use this when something has gone wrong.</p>
        <label className="ar-field"><span>Note for the record</span><textarea rows={3} value={note} onChange={(ev) => setNote(ev.target.value)} placeholder="Why are you stepping in?" /></label>
      </Modal>
    </div>
  );
}
