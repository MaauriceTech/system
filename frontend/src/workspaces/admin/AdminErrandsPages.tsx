/**
 * Admin Errands list and errand page (5356 design: image-46/47 layout, rows open the errand,
 * actions live on the errand page). Real data and the real admin cancel.
 */
import { useState } from 'react';
import { AlertTriangle, Check, ChevronLeft, ChevronRight, Clock, FileText, Star, Users, Zap } from 'lucide-react';
import { AREAS } from '../../data/constants';
import type { Errand, ErrandStatus } from '../../types';
import { fmt, fullErrandTitle, parseErrandDescription, REPLY_WINDOW_MIN, AUTO_CONFIRM_HOURS, MS_HOUR, timeAgo } from '../workspaceCore';
import { ArHead, Card, Chips, DETAIL_WORD, EXPIRED_FLAG, ErrandState, Modal, SearchBox, SvcIcon, Tag, kes } from './adminUi';

const GROUP: Record<'live' | 'done' | 'off', ErrandStatus[]> = {
  live: ['pending', 'accepted', 'in_progress', 'completed'],
  done: ['confirmed'],
  off: ['rejected', 'cancelled'],
};
/* The real system lets admins cancel only accepted or in-progress errands. */
const CANCELLABLE: ErrandStatus[] = ['accepted', 'in_progress'];
const PAGE = 60;

export function AdminErrandsList({ errands, customerName, providerName, flagOf, onOpen, initialQuery = '' }: {
  /** Pre-filled search, e.g. "Search all errands for …" from the provider profile. */
  initialQuery?: string;
  errands: Errand[];
  customerName: (e: Errand) => string;
  providerName: (e: Errand) => string;
  flagOf: (e: Errand) => string | null;
  onOpen: (id: string) => void;
}) {
  const [f, setF] = useState<'all' | 'live' | 'done' | 'off'>('all');
  const [area, setArea] = useState('');
  const [q, setQ] = useState(initialQuery);
  const [shown, setShown] = useState(PAGE);
  const all = errands.slice().sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const count = (k: 'live' | 'done' | 'off') => all.filter((e) => GROUP[k].includes(e.status)).length;
  const ql = q.trim().toLowerCase();
  const list = all.filter((e) =>
    (f === 'all' || GROUP[f].includes(e.status)) &&
    (!area || e.area === area) &&
    (!ql || [e.description, customerName(e), providerName(e), e.id.slice(0, 8)].join(' ').toLowerCase().includes(ql)));
  const title = f === 'all' ? 'All errands' : f === 'live' ? 'Live errands' : f === 'done' ? 'Done' : 'Stopped';
  return (
    <div className="ar-page">
      <header className="ar-ex-head">
        <h1 tabIndex={-1} id="page-h">Errands</h1>
        <SearchBox className="ar-ex-search" value={q} onChange={(v) => { setQ(v); setShown(PAGE); }} placeholder="Search errand, customer, runner" />
      </header>
      <div className="ar-ex-filters">
        <Chips id="ex" label="Filter errands" value={f} onChange={(v) => { setF(v); setShown(PAGE); }}
          items={[['all', 'All', all.length], ['live', 'Live', count('live')], ['done', 'Done', count('done')], ['off', 'Stopped', count('off')]]} />
        <div className="ar-ex-areas" role="group" aria-label="Filter by area">
          {['', ...AREAS].map((a) => (
            <button key={a || 'all'} type="button" className={area === a ? 'on' : ''} aria-pressed={area === a} onClick={() => { setArea(a); setShown(PAGE); }}>{a || 'All areas'}</button>
          ))}
        </div>
      </div>
      <section className="ar-ex-card" aria-label={title}>
        <div className="ar-ex-bar">
          <b>{title}{area ? ` · ${area}` : ''}</b>
          <span>{list.length.toLocaleString('en-KE')} {list.length === 1 ? 'errand' : 'errands'} · newest first · click an errand to open it</span>
        </div>
        <div className="ar-tw">
        <table className="ar-ex-table ar-stack">
          <colgroup><col style={{ width: '31%' }} /><col style={{ width: '15%' }} /><col style={{ width: '15%' }} /><col style={{ width: '10%' }} /><col style={{ width: '10%' }} /><col /></colgroup>
          <thead><tr><th>Errand</th><th>Customer</th><th>Runner</th><th>Posted</th><th className="r">Fee</th><th>Status</th></tr></thead>
          <tbody>
            {list.slice(0, shown).map((e) => {
              const flag = flagOf(e);
              return (
                <tr key={e.id} tabIndex={0} onClick={() => onOpen(e.id)} onKeyDown={(ev) => { if (ev.key === 'Enter') onOpen(e.id); }}>
                  <td className="ar-cell-main">
                    <span className="ar-ex-errand">
                      <SvcIcon s={e.serviceType} size={38} />
                      <span>
                        <b>{parseErrandDescription(e).title || e.description}</b>
                        <small>{e.area}{e.urgency === 'express' && <span className="ar-xp"><Zap size={10} />Express</span>}</small>
                      </span>
                    </span>
                  </td>
                  <td data-label="Customer"><span className="ar-ex-two"><b>{customerName(e)}</b></span></td>
                  <td data-label="Runner"><span className="ar-ex-two"><b>{providerName(e)}</b></span></td>
                  <td className="ar-ex-dim" data-label="Posted">{timeAgo(e.createdAt)}</td>
                  <td className="r" data-label="Fee">{kes(e.serviceFee)}</td>
                  <td className="ar-cell-wide" data-label="Status">
                    <span className="ar-ex-st">
                      <ErrandState s={e.status} flag={flag} />
                      <ChevronRight size={16} className="ar-ex-go" aria-hidden="true" />
                    </span>
                  </td>
                </tr>
              );
            })}
            {!list.length && <tr><td colSpan={6} className="ar-ex-empty">No errands match.</td></tr>}
          </tbody>
        </table>
        </div>
        {list.length > shown && (
          <p className="ar-ex-foot">
            Showing {shown} of {list.length.toLocaleString('en-KE')}.{' '}
            <button type="button" className="ar-link" onClick={() => setShown(shown + PAGE)}>Show {Math.min(PAGE, list.length - shown)} more</button>
          </p>
        )}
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
