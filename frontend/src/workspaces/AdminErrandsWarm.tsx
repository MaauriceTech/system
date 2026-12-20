/**
 * the admin "Tasks" page from the Warm preview (port 5341,
 * mockups/bento-ui/src/admin.tsx → AdminErrands), copied markup-for-markup and wired to the
 * real system's errands and admin cancel. Named "Errands" (not "Tasks") as asked.
 * Same pieces: mask-reveal title + round search, sliding All / Live / Done / Stopped tabs with
 * counts, draggable area pills, the table (service icon, title, area · Express, people, fee,
 * outline status pill, and a ⋮ menu per row holding any problem note, Open errand and Cancel)
 * and the "Cancel this errand?" sheet with a note.
 */
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { AREAS } from '../data/constants';
import type { Errand, ErrandStatus, ServiceType } from '../types';
import { parseErrandDescription } from './workspaceCore';
import { MaskText, Rubber, Seg } from './RunnersWarm';
import './runnersWarm.css';
import './adminErrandsWarm.css';

const EASE = [0.22, 1, 0.36, 1] as const;

/* words + tones, same as Warm lib.tsx */
const STATUS: Record<ErrandStatus, { name: string; tone: string }> = {
  pending: { name: 'Awaiting reply', tone: 'gold' },
  accepted: { name: 'Booked', tone: 'sky' },
  in_progress: { name: 'In progress', tone: 'vi' },
  completed: { name: 'Ready to check', tone: 'em' },
  confirmed: { name: 'Done', tone: 'ink' },
  rejected: { name: 'Declined', tone: 'red' },
  cancelled: { name: 'Cancelled', tone: 'red' },
};
/* the real system lets admins cancel only accepted or in-progress errands */
const CANCELLABLE: ErrandStatus[] = ['accepted', 'in_progress'];
const SVC_TONE: Record<string, string> = { Shopping: 'em', Delivery: 'pe', 'Document collection': 'sky', Queueing: 'vi' };
const GROUP: Record<'live' | 'done' | 'off', ErrandStatus[]> = {
  live: ['pending', 'accepted', 'in_progress', 'completed'],
  done: ['confirmed'],
  off: ['rejected', 'cancelled'],
};

function ago(iso?: string | null) {
  if (!iso) return '';
  const s = (Date.now() - Date.parse(iso)) / 1000; const a = Math.abs(s);
  const v = a < 60 ? '' : a < 3600 ? `${Math.round(a / 60)}m` : a < 86400 ? `${Math.round(a / 3600)}h` : `${Math.round(a / 86400)}d`;
  if (!v) return 'now';
  return s < 0 ? `in ${v}` : `${v} ago`;
}
const ksh = (n: number) => `KES ${Math.round(n || 0).toLocaleString('en-KE')}`;

const Ico = ({ d, size = 20 }: { d: React.ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{d}</svg>
);
const SVC_ICON: Record<string, React.ReactNode> = {
  Shopping: <><path d="M5 8h14l-1.4 10.2a2 2 0 0 1-2 1.8H8.4a2 2 0 0 1-2-1.8z" /><path d="M9 8V6.5a3 3 0 0 1 6 0V8" /></>,
  Delivery: <><path d="M3 7.5h10.5v8.5H3zM13.5 10.5h4l3 3v2.5h-7" /><circle cx="7" cy="17.5" r="1.7" /><circle cx="17" cy="17.5" r="1.7" /></>,
  'Document collection': <><path d="M7 3h7l4 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" /><path d="M14 3v4h4M9.5 12h5M9.5 16h5" /></>,
  Queueing: <><circle cx="7" cy="7" r="2.2" /><circle cx="17" cy="7" r="2.2" /><path d="M3.5 19a3.5 3.5 0 0 1 7 0M13.5 19a3.5 3.5 0 0 1 7 0" /></>,
};
function SvcIcon({ s, size = 34 }: { s: ServiceType; size?: number }) {
  return (
    <span className={`wz-task-ico ${SVC_TONE[s] || 'em'}`} style={{ width: size, height: size, borderRadius: size / 2.6 }}>
      <Ico size={Math.round(size * 0.46)} d={SVC_ICON[s] || SVC_ICON.Shopping} />
    </span>
  );
}
const SearchIco = () => <Ico size={18} d={<><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>} />;
const CloseIco = () => <Ico size={18} d={<path d="M6 6l12 12M18 6 6 18" />} />;
/* three standing (vertical) dots for the row menu */
const MoreIco = () => <Ico size={18} d={<><circle cx="12" cy="5" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="12" cy="19" r="1.4" /></>} />;

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return createPortal(
    <div className="wz">
      <motion.div className="wz-scrim" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
        <motion.div className="wz-sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}
          initial={{ y: 40, opacity: 0, scale: 0.98 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: 30, opacity: 0 }} transition={{ duration: 0.35, ease: EASE }}>
          <div className="wz-sheet-grab"><i /></div>
          <div className="wz-sheet-head"><span className="wz-t2">{title}</span><button type="button" className="wz-btn sm icon" onClick={onClose} aria-label="Close"><CloseIco /></button></div>
          <div className="wz-sheet-body">{children}</div>
        </motion.div>
      </motion.div>
    </div>,
    document.body,
  );
}

export const AdminErrandsWarm: React.FC<{
  errands: Errand[];
  customerName: (e: Errand) => string;
  providerName: (e: Errand) => string;
  onOpen: (id: string) => void;
  onCancel: (id: string, note?: string) => Promise<boolean>;
  /** Warning to show under the status, e.g. "Reply window expired" or "Open incident report". */
  flagOf?: (e: Errand) => string | null;
}> = ({ errands, customerName, providerName, onOpen, onCancel, flagOf }) => {
  const [st, setSt] = useState<'all' | 'live' | 'done' | 'off'>('all');
  const [area, setArea] = useState('');
  const [q, setQ] = useState('');
  const [stop, setStop] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  /* the row whose ⋮ menu is open; `up` opens it above the button when the row is near the bottom */
  const [menu, setMenu] = useState<{ id: string; up: boolean } | null>(null);
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape') setMenu(null); };
    document.addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('click', close); document.removeEventListener('keydown', onKey); };
  }, [menu]);
  const toggleMenu = (ev: React.MouseEvent<HTMLButtonElement>, id: string) => {
    ev.stopPropagation();
    if (menu?.id === id) { setMenu(null); return; }
    const btn = ev.currentTarget.getBoundingClientRect();
    const box = ev.currentTarget.closest('.wz-scroll-x')?.getBoundingClientRect();
    const room = Math.min(box ? box.bottom : window.innerHeight, window.innerHeight) - btn.bottom;
    setMenu({ id, up: room < 170 });
  };

  const all = errands.slice().sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const ql = q.toLowerCase();
  const list = all.filter((e) => (st === 'all' || GROUP[st].includes(e.status)) && (!area || e.area === area) && (e.description + customerName(e) + providerName(e)).toLowerCase().includes(ql));
  const count = (k: 'live' | 'done' | 'off') => all.filter((e) => GROUP[k].includes(e.status)).length;
  const lab = (t: string, n: number) => <>{t}<span className="wz-n">{n}</span></>;

  return (
    <div className="wz wz-page wz-errands">
      <div className="wz-bento">
        <div className="wz-s12 wz-col" style={{ gap: 16 }}>
          <div className="wz-spread">
            <MaskText className="wz-t1" text="Errands" id="page-h" />
            <div className="wz-ask wz-ask-wide"><SearchIco /><input placeholder="Search errand, customer, runner" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search errands" /></div>
          </div>
          <div className="wz-et-filters">
            <Seg value={st} onChange={setSt} options={[
              { v: 'all', label: lab('All', all.length) },
              { v: 'live', label: lab('Live', count('live')) },
              { v: 'done', label: lab('Done', count('done')) },
              { v: 'off', label: lab('Stopped', count('off')) },
            ]} />
            <div className="wz-et-areas"><Rubber gap={6}>{['', ...AREAS].map((a) => <button key={a || 'all'} type="button" className={`wz-pill sm ${area === a ? 'on' : ''}`} onClick={() => setArea(a)}>{a || 'All areas'}</button>)}</Rubber></div>
          </div>
        </div>
        <div className="wz-tile wz-s12 wz-et-tile">
          <div className="wz-et-bar">
            <span className="wz-t3">{st === 'all' ? 'All errands' : st === 'live' ? 'Live errands' : st === 'done' ? 'Done' : 'Stopped'}{area ? ` · ${area}` : ''}</span>
            <span className="wz-sub">{list.length.toLocaleString('en-KE')} {list.length === 1 ? 'errand' : 'errands'} · newest first</span>
          </div>
          <div className="wz-scroll-x"><table className="wz-table wz-et-table">
            <colgroup><col className="c-task" /><col className="c-people" /><col className="c-when" /><col className="c-fee" /><col className="c-status" /><col className="c-act" /></colgroup>
            <thead><tr><th>Errand</th><th>Customer → Runner</th><th>Posted</th><th className="r">Fee</th><th>Status</th><th /></tr></thead><tbody>
            {list.slice(0, 60).map((e) => {
              const flag = flagOf?.(e) || null;
              const st8 = STATUS[e.status] || { name: e.status, tone: '' };
              return (
              <tr key={e.id} onClick={() => onOpen(e.id)} style={{ cursor: 'pointer' }}>
                <td><div className="wz-row" style={{ gap: 12 }}><SvcIcon s={e.serviceType} size={34} /><div style={{ minWidth: 0 }}><div className="wz-et">{parseErrandDescription(e).title}</div><div className="wz-et-meta">{e.area}{e.urgency === 'express' && <span className="wz-et-exp">⚡ Express</span>}</div></div></div></td>
                <td><div className="wz-et-p">{customerName(e)}</div><div className="wz-et-meta">→ {providerName(e)}</div></td>
                <td className="wz-et-when">{ago(e.createdAt)}</td>
                <td className="r wz-et-fee">{ksh(e.serviceFee)}</td>
                <td><span className={`wz-tag wz-tag-line ${st8.tone}`}>{st8.name}</span></td>
                <td className="r wz-menu-cell">
                  <button type="button" className={`wz-et-more${flag ? ' has-flag' : ''}`} aria-label={flag ? `More actions (problem: ${flag})` : 'More actions'} title={flag || undefined}
                    aria-haspopup="menu" aria-expanded={menu?.id === e.id} onClick={(ev) => toggleMenu(ev, e.id)}><MoreIco /></button>
                  {menu?.id === e.id && (
                    <div className={`wz-menu${menu.up ? ' is-up' : ''}`} role="menu" onClick={(ev) => ev.stopPropagation()}>
                      {flag && <div className="wz-menu-flag">⚠ {flag}</div>}
                      <button type="button" role="menuitem" onClick={() => { setMenu(null); onOpen(e.id); }}>Open errand</button>
                      {CANCELLABLE.includes(e.status)
                        ? <button type="button" role="menuitem" className="is-danger" onClick={() => { setMenu(null); setStop(e.id); }}>Cancel errand…</button>
                        : <span className="wz-menu-note">Only booked or in-progress errands can be cancelled</span>}
                    </div>
                  )}
                </td>
              </tr>);
            })}
          </tbody></table></div>
          {!list.length && <div className="wz-empty"><span style={{ fontSize: 28 }}>☀️</span><span className="wz-sub">No errands match.</span></div>}
          {list.length > 60 && <span className="wz-sub" style={{ textAlign: 'center' }}>Showing 60 of {list.length} — narrow the filters to see more.</span>}
        </div>
      </div>
      <AnimatePresence>
        {stop && (
          <Sheet title="Cancel this errand?" onClose={() => setStop(null)}>
            <span className="wz-sub">Both people are told. Use this when something has gone wrong.</span>
            <label className="wz-field"><span>Note for the record</span><textarea className="wz-in" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why are you stepping in?" /></label>
            <button type="button" className="wz-btn ink lg block" disabled={busy} onClick={async () => {
              setBusy(true);
              const ok = await onCancel(stop, note.trim() || undefined);
              setBusy(false);
              if (ok) { setStop(null); setNote(''); }
            }}>Cancel errand</button>
          </Sheet>
        )}
      </AnimatePresence>
    </div>
  );
};
