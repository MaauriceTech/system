/**
 * Admin Runners and Customers pages (5356 design). Real rows, real filters, real CSV export;
 * a runner row opens the provider profile panel (AdminProviderPanel) over this list, Suspend / Reactivate uses the real confirm.
 */
import { useState } from 'react';
import { Check, Clock, Download, X, Zap } from 'lucide-react';
import type { IdCheckStatus, User } from '../../types';
import { ArHead, Avatar, Card, Chips, Empty, SearchBox, Tag, kes } from './adminUi';

export interface RunnerRow {
  id: string; name: string; email: string; service: string; area: string; avatarUrl: string | null;
  rating: number; ratingCount: number; completed: number; online: boolean; verified: boolean; verificationPending: boolean;
  expressEligible: boolean; owedKes: number; isBlocked: boolean; strikePaused: boolean; hasListing: boolean;
  userStatus: 'active' | 'suspended'; idCheck?: IdCheckStatus;
}

export type RunnerStatus = 'Active' | 'Near limit' | 'Commission blocked' | 'Hidden · strikes' | 'Suspended';
export const runnerStatus = (p: Pick<RunnerRow, 'userStatus' | 'isBlocked' | 'strikePaused' | 'owedKes'>, warnKes: number): RunnerStatus =>
  p.userStatus === 'suspended' ? 'Suspended' : p.isBlocked ? 'Commission blocked' : p.strikePaused ? 'Hidden · strikes' : p.owedKes >= warnKes ? 'Near limit' : 'Active';
const STATUS_NOTE = (warnKes: number): Record<RunnerStatus, string> => ({
  Active: 'Good standing', 'Near limit': `Warning from ${kes(warnKes)}`, 'Commission blocked': 'Listing paused',
  'Hidden · strikes': 'Hidden from customers', Suspended: 'Cannot sign in',
});
export const RunnerStatusPill = ({ s, warnKes, note = true }: { s: RunnerStatus; warnKes: number; note?: boolean }) => (
  <span className={`ar-rs ${s === 'Active' ? 'ok' : s === 'Near limit' ? 'warn' : 'bad'}`}>
    <span className="ar-rs-pill"><i aria-hidden="true" />{s}</span>{note && <small>{STATUS_NOTE(warnKes)[s]}</small>}
  </span>
);

const IdCell = ({ s }: { s?: IdCheckStatus }) => {
  switch (s) {
    case 'approved': return <span className="ar-ok"><Check size={13} />ID approved</span>;
    case 'pending': return <span className="ar-ok" style={{ color: 'var(--amber)' }}><Clock size={13} />ID waiting for review</span>;
    case 'reupload': return <span className="ar-ok" style={{ color: 'var(--amber)' }}><Clock size={13} />Asked to re-upload ID</span>;
    case 'rejected': return <span className="ar-ok" style={{ color: 'var(--danger)' }}><X size={13} />ID rejected</span>;
    case 'none': return <span className="ar-dim">No ID sent yet</span>;
    default: return <span className="ar-dim">ID status unknown</span>;
  }
};
const expressLine = (p: RunnerRow) =>
  p.expressEligible ? (p.verified ? 'Express · approved by admin' : 'Express · earned by rating') : p.verificationPending ? 'Express · request waiting' : null;

export function AdminRunnersPage({ rows, customersCount, warnKes, blockKes, onOpen, onExport }: {
  rows: RunnerRow[]; customersCount: number; warnKes: number; blockKes: number;
  onOpen: (id: string) => void; onExport: (rows: RunnerRow[]) => void;
}) {
  const [tab, setTab] = useState<'all' | 'online' | 'pending' | 'risk'>('all');
  const [q, setQ] = useState('');
  const counts = {
    all: rows.length,
    online: rows.filter((p) => p.online && !p.isBlocked).length,
    pending: rows.filter((p) => p.idCheck === 'pending').length,
    risk: rows.filter((p) => p.owedKes >= warnKes || p.isBlocked).length,
  };
  const ql = q.trim().toLowerCase();
  const list = rows
    .filter((p) => (tab === 'online' ? p.online && !p.isBlocked : tab === 'pending' ? p.idCheck === 'pending' : tab === 'risk' ? p.owedKes >= warnKes || p.isBlocked : true))
    .filter((p) => !ql || [p.name, p.service, p.area, p.email].join(' ').toLowerCase().includes(ql));
  return (
    <div className="ar-page">
      <ArHead title="Runners" note="Availability, verification, account standing and commission across the book."
        eyebrow={`Users · ${rows.length} runners · ${customersCount} customers`}>
        <button type="button" className="ar-btn" onClick={() => onExport(list)}><Download size={16} aria-hidden="true" />Export CSV</button>
      </ArHead>
      <Card>
        <div className="ar-bar">
          <Chips id="rn" label="Filter runners" value={tab} onChange={setTab}
            items={[['all', 'All', counts.all], ['online', 'Online', counts.online], ['pending', 'Verifying', counts.pending], ['risk', 'At risk', counts.risk]]} />
          <SearchBox value={q} onChange={setQ} placeholder="Search names, services, areas, emails…" />
        </div>
        <p className="ar-cap">{list.length} of {rows.length} runners</p>
        {list.length ? (
          <div className="ar-tw">
            <table className="ar-table ar-stack">
              <thead><tr><th>Provider</th><th>Verification</th><th>Availability</th><th>Rating</th><th className="r">Commission</th><th className="r">Errands</th><th>Status</th></tr></thead>
              <tbody>
                {list.map((p) => {
                  const xp = expressLine(p);
                  const paused = p.isBlocked || p.strikePaused;
                  return (
                    <tr key={p.id} className="click" tabIndex={0} onClick={() => onOpen(p.id)} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(p.id); }}>
                      <td className="ar-cell-main"><span className="ar-person"><Avatar name={p.name} url={p.avatarUrl} /><span><b className="ar-strong">{p.name}</b><small className="ar-sub">{p.hasListing ? `${p.service} · ${p.area}` : 'No listing yet'}</small></span></span></td>
                      <td data-label="Verification"><IdCell s={p.idCheck} />{xp && <small className="ar-sub"><Zap size={11} /> {xp}</small>}</td>
                      <td data-label="Availability">
                        {p.userStatus === 'suspended' ? <span className="ar-avail"><i />Offline</span>
                          : paused ? <span className="ar-avail pause"><i />Paused</span>
                          : <span className={`ar-avail${p.online ? ' on' : ''}`}><i />{p.online ? 'Online' : 'Offline'}</span>}
                      </td>
                      <td data-label="Rating">{p.ratingCount ? <>{p.rating.toFixed(1)} ★ <span className="ar-dim">({p.ratingCount})</span></> : <span className="ar-dim">No ratings</span>}</td>
                      <td className="r" data-label="Commission"><b className={`ar-strong${p.owedKes >= blockKes ? ' ar-bad-t' : ''}`}>{kes(p.owedKes)}</b></td>
                      <td className="r" data-label="Errands">{p.completed}</td>
                      <td data-label="Status"><RunnerStatusPill s={runnerStatus(p, warnKes)} warnKes={warnKes} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title={tab === 'pending' ? 'No runners verifying' : 'No runners match'}>{tab === 'pending' ? 'Nobody is waiting for an ID check.' : 'Try another filter or search.'}</Empty>
        )}
      </Card>
    </div>
  );
}

export function AdminCustomersPage({ users, runnersCount, busyKey, joinedLabel, onToggleStatus, onExport }: {
  users: User[]; runnersCount: number; busyKey: string | null; joinedLabel: (iso: string) => string;
  onToggleStatus: (u: User) => void; onExport: (rows: User[]) => void;
}) {
  const [q, setQ] = useState('');
  const ql = q.trim().toLowerCase();
  const list = users.filter((c) => !ql || [c.name, c.email, c.phone].join(' ').toLowerCase().includes(ql));
  return (
    <div className="ar-page">
      <ArHead title="Customers" note="Every customer account: contact details, date joined and account standing."
        eyebrow={`Users · ${users.length} registered customers · ${runnersCount} runners`}>
        <button type="button" className="ar-btn" onClick={() => onExport(list)}><Download size={16} aria-hidden="true" />Export CSV</button>
      </ArHead>
      <Card>
        <div className="ar-bar">
          <SearchBox value={q} onChange={setQ} placeholder="Search name, email or phone" />
          <span className="ar-cap" style={{ margin: 0 }}>{list.length} of {users.length} customers</span>
        </div>
        <div className="ar-tw">
          <table className="ar-table ar-stack">
            <thead><tr><th>Customer</th><th>Phone</th><th>Status</th><th>Joined</th><th className="r"><span className="sr-only">Action</span></th></tr></thead>
            <tbody>
              {list.map((c) => {
                const sus = c.status === 'suspended';
                return (
                  <tr key={c.id}>
                    <td className="ar-cell-main"><span className="ar-person"><Avatar name={c.name} url={c.avatarUrl} /><span><b className="ar-strong">{c.name}</b><small className="ar-sub">{c.email}</small></span></span></td>
                    <td data-label="Phone">{c.phone || <span className="ar-dim">-</span>}</td>
                    <td data-label="Status"><Tag tone={sus ? 'bad' : 'ok'}>{sus ? 'Suspended' : 'Active'}</Tag></td>
                    <td data-label="Joined">{joinedLabel(c.createdAt)}</td>
                    <td className="r ar-cell-wide ar-cell-act">
                      <button type="button" className={`ar-btn sm${sus ? '' : ' danger'}`} disabled={busyKey === `usr-${c.id}`} onClick={() => onToggleStatus(c)}>
                        {sus ? 'Reactivate' : 'Suspend'}
                      </button>
                    </td>
                  </tr>
                );
              })}
              {!list.length && <tr><td colSpan={5} className="ar-empty-c">No customers match.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
