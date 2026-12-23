/**
 * Admin redesign building blocks (ported from the 5356 admin preview, the user's PDF mockups).
 * Every colour comes from the workspace theme variables (adminRedesign.css), so the admin
 * follows whichever of the 25 themes is picked, light or dark.
 */
import { ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, Check, CheckCheck, FileText, Search, ShoppingBag, Truck, Users } from 'lucide-react';
import type { ErrandStatus } from '../../types';
import './adminRedesign.css';

export const EASE = [0.22, 1, 0.36, 1] as const;
export const kes = (n: number) => `KES ${Math.round(n || 0).toLocaleString('en-KE')}`;

/* ---------- page head: big title, optional note under a rule, eyebrow on the right ---------- */
export function ArHead({ title, note, eyebrow, children }: { title: ReactNode; note?: ReactNode; eyebrow?: ReactNode; children?: ReactNode }) {
  return (
    <header className={`ar-head${note ? '' : ' no-note'}`}>
      <div className="ar-head-row">
        <h1 tabIndex={-1} id="page-h">{title}</h1>
        {children && <div className="ar-head-r">{children}</div>}
      </div>
      {(note || eyebrow) && (
        <div className="ar-note-row">
          {note && <p className="ar-note">{note}</p>}
          {eyebrow && <span className="ar-eyebrow">{eyebrow}</span>}
        </div>
      )}
    </header>
  );
}

/* ---------- coloured figure tiles (PDF: yellow / teal / blue / coral → theme amber / ok / info / danger) ---------- */
export type TileTone = 'yellow' | 'teal' | 'blue' | 'coral';
export function Tile({ tone, icon, value, label, sub, onClick }: { tone: TileTone; icon?: ReactNode; value: ReactNode; label: string; sub?: ReactNode; onClick?: () => void }) {
  const inner = (
    <>
      {icon && <span className="ar-tile-ic" aria-hidden="true">{icon}</span>}
      <b className="ar-tile-v">{value}</b>
      <span className="ar-tile-l">{label}</span>
      {sub && <small className="ar-tile-s">{sub}</small>}
    </>
  );
  return onClick ? (
    <motion.button type="button" className={`ar-tile ${tone}`} onClick={onClick} whileHover={{ y: -3 }} transition={{ duration: 0.35, ease: EASE }}>{inner}</motion.button>
  ) : (
    <div className={`ar-tile ${tone}`}>{inner}</div>
  );
}

export function Card({ title, sub, action, className = '', id, children }: { title?: ReactNode; sub?: ReactNode; action?: ReactNode; className?: string; id?: string; children?: ReactNode }) {
  return (
    <section className={`ar-card ${className}`} aria-labelledby={id}>
      {(title || action) && (
        <div className="ar-card-h">
          {title && <h2 id={id}>{title}</h2>}
          {action && <div className="ar-card-a">{action}</div>}
        </div>
      )}
      {sub && <p className="ar-cap">{sub}</p>}
      {children}
    </section>
  );
}

export const Badge = ({ children }: { children: ReactNode }) => <span className="ar-badge">{children}</span>;

/* Pill filter chips with counts, e.g. "All 473". `id` keeps each set's sliding background separate. */
export function Chips<T extends string>({ items, value, onChange, id, label }: { items: [T, string, (number | string)?][]; value: T; onChange: (v: T) => void; id: string; label?: string }) {
  return (
    <div className="ar-chips" role="group" aria-label={label}>
      {items.map(([k, text, n]) => (
        <button key={k} type="button" className={value === k ? 'on' : ''} aria-pressed={value === k} onClick={() => onChange(k)}>
          {value === k && <motion.span layoutId={`ar-chip-${id}`} className="ar-chip-bg" transition={{ duration: 0.45, ease: EASE }} />}
          <span>{text}{n !== undefined && <em>{n}</em>}</span>
        </button>
      ))}
    </div>
  );
}

export const SearchBox = ({ value, onChange, placeholder, className = '' }: { value: string; onChange: (v: string) => void; placeholder: string; className?: string }) => (
  <label className={`ar-search ${className}`}>
    <Search size={16} aria-hidden="true" />
    <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
  </label>
);

export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="ar-empty"><Check size={20} aria-hidden="true" /><b>{title}</b>{children && <span>{children}</span>}</div>
);

/* ---------- errand status: one outline pill everywhere (words from the real Errands page) ---------- */
export const STATUS_WORD: Record<ErrandStatus, string> = {
  pending: 'Awaiting reply', accepted: 'Booked', in_progress: 'In progress', completed: 'Ready to check',
  confirmed: 'Done', rejected: 'Declined', cancelled: 'Cancelled',
};
/* The errand page words statuses the way the real detail page always has. */
export const DETAIL_WORD: Record<ErrandStatus, string> = {
  pending: 'New', accepted: 'Accepted', in_progress: 'Underway', completed: 'Awaiting confirm',
  confirmed: 'Confirmed', rejected: 'Declined', cancelled: 'Cancelled',
};
const ST_CLASS: Record<ErrandStatus, string> = {
  pending: 'open', accepted: 'book', in_progress: 'prog', completed: 'chk', confirmed: 'done', rejected: 'disp', cancelled: 'off',
};
export const Status = ({ s, label, cls }: { s: ErrandStatus; label?: string; cls?: string }) => (
  <span className={`ar-st ${cls || ST_CLASS[s] || 'off'}`}><i aria-hidden="true" />{label || STATUS_WORD[s] || s}</span>
);

/* The reply window running out IS the errand's state, so it replaces "Awaiting reply".
   Other problems (an open report, a blocked runner) sit as a short red line under the normal status. */
export const EXPIRED_FLAG = 'Reply window expired';
export const ErrandState = ({ s, flag, label }: { s: ErrandStatus; flag?: string | null; label?: string }) => {
  if (flag === EXPIRED_FLAG) return <span className="ar-es"><Status s={s} cls="late" label={EXPIRED_FLAG} /></span>;
  return (
    <span className="ar-es">
      <Status s={s} label={label} />
      {flag && <small className="ar-es-note">{flag}</small>}
    </span>
  );
};

export type Tone = 'ok' | 'warn' | 'bad' | 'info' | 'mute';
export const Tag = ({ tone, children }: { tone: Tone; children: ReactNode }) => <span className={`ar-tag ${tone}`}>{children}</span>;

/* Round initials avatar, or the person's photo when there is one. */
export const Avatar = ({ name, url, size = 34 }: { name: string; url?: string | null; size?: number }) => (
  <span className="ar-av" style={{ width: size, height: size, fontSize: size * 0.36 }} aria-hidden="true">
    {url ? <img src={url} alt="" /> : name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()}
  </span>
);

const SVC: Record<string, { ic: typeof ShoppingBag; tone: string }> = {
  Shopping: { ic: ShoppingBag, tone: 'em' }, Delivery: { ic: Truck, tone: 'pe' }, 'Document collection': { ic: FileText, tone: 'sky' }, Queueing: { ic: Users, tone: 'vi' },
};
export const SvcIcon = ({ s, size = 36 }: { s: string; size?: number }) => {
  const v = SVC[s] || SVC.Shopping;
  return <span className={`ar-ico ${v.tone}`} style={{ width: size, height: size }} title={s}><v.ic size={Math.round(size * 0.5)} strokeWidth={1.8} aria-hidden="true" /></span>;
};

/* ---------- modal (confirm sheet) ---------- */
export function Modal({ open, title, onClose, children, foot }: { open: boolean; title: string; onClose: () => void; children: ReactNode; foot: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [open, onClose]);
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="ar-modal-wrap nec-admin-portal" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }} onClick={onClose}>
          <motion.div className="ar-modal" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}
            initial={{ y: 12, scale: 0.98 }} animate={{ y: 0, scale: 1 }} exit={{ y: 8, opacity: 0 }} transition={{ duration: 0.4, ease: EASE }}>
            <h2>{title}</h2>
            <div className="ar-modal-b">{children}</div>
            <div className="ar-modal-f">{foot}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/* ---------- notifications bell (5356 design) on the admin's real alerts ----------
   `alerts` are the live things waiting for the admin (worked out from the data, so they come back
   while the problem is still there); their read state is kept on this device. `server` are the stored
   notifications, marked read on the server. The bell rings while something is unread and the list
   has not been opened yet. */
export type BellTone = 'coral' | 'yellow' | 'blue';
export interface BellItem { id: string; tone: BellTone; icon: ReactNode; kind: string; title: string; sub: string; when?: string; read: boolean; onOpen: () => void; onRead: () => void }

const READ_KEY = 'nyeri-admin-read-alerts';
export function useReadAlerts() {
  const [ids, setIds] = useState<Set<string>>(() => {
    try { return new Set(JSON.parse(localStorage.getItem(READ_KEY) || '[]')); } catch { return new Set(); }
  });
  const save = (next: Set<string>) => {
    setIds(next);
    try { localStorage.setItem(READ_KEY, JSON.stringify([...next].slice(-300))); } catch { /* storage full or blocked */ }
  };
  return {
    isRead: (id: string) => ids.has(id),
    mark: (id: string) => { if (!ids.has(id)) save(new Set([...ids, id])); },
    markMany: (list: string[]) => save(new Set([...ids, ...list])),
  };
}

export function AdminBell({ items, onMarkAll }: { items: BellItem[]; onMarkAll: () => void }) {
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  const [view, setView] = useState<'all' | 'unread'>('all');
  const box = useRef<HTMLDivElement>(null);
  const unread = items.filter((n) => !n.read).length;
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    addEventListener('mousedown', close);
    addEventListener('keydown', key);
    return () => { removeEventListener('mousedown', close); removeEventListener('keydown', key); };
  }, [open]);
  const list = items.filter((n) => view === 'all' || !n.read);
  return (
    <div className="ar-pop-wrap" ref={box}>
      <button type="button" className={`ar-bell${open ? ' on' : ''}${unread && !opened ? ' ring' : ''}`}
        aria-label={`Notifications${unread ? ` (${unread} unread)` : ''}`} title="Notifications" aria-expanded={open}
        onClick={() => { setOpen(!open); setOpened(true); }}>
        <Bell size={19} strokeWidth={2} />
        <AnimatePresence>{unread > 0 && <motion.span key={unread} className="ar-bell-n" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.4, opacity: 0 }} transition={{ duration: 0.3, ease: EASE }}>{unread}</motion.span>}</AnimatePresence>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div className="ar-nt" role="dialog" aria-label="Notifications" initial={{ opacity: 0, y: -8, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.98 }} transition={{ duration: 0.3, ease: EASE }}>
            <header className="ar-nt-h">
              <div className="ar-nt-t"><b>Notifications</b>{unread > 0 && <span className="ar-nt-new">{unread} new</span>}</div>
              <button type="button" className="ar-nt-all" onClick={onMarkAll} disabled={!unread}><CheckCheck size={15} />Mark all as read</button>
            </header>
            <div className="ar-nt-tabs" role="tablist">
              {(['all', 'unread'] as const).map((v) => (
                <button key={v} type="button" role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>
                  {view === v && <motion.span layoutId="ar-nt-tab" className="ar-nt-tab-bg" transition={{ duration: 0.35, ease: EASE }} />}
                  <span>{v === 'all' ? 'All' : 'Unread'}{v === 'unread' && unread > 0 ? ` · ${unread}` : ''}</span>
                </button>
              ))}
            </div>
            <ul className="ar-nt-list">
              {list.map((n) => (
                <li key={n.id} className={n.read ? '' : 'new'}>
                  <button type="button" className="ar-nt-item" onClick={() => { n.onRead(); setOpen(false); n.onOpen(); }}>
                    <span className={`ar-nt-ic ${n.tone}`}>{n.icon}</span>
                    <span className="ar-nt-m">
                      <small className="ar-nt-k">{n.kind}{n.when ? ` · ${n.when}` : ''}</small>
                      <b>{n.title}</b>
                      {n.sub && <small>{n.sub}</small>}
                    </span>
                  </button>
                  {n.read
                    ? <span className="ar-nt-done" title="Read"><Check size={13} /></span>
                    : <button type="button" className="ar-nt-read" onClick={n.onRead} title="Mark as read" aria-label={`Mark "${n.title}" as read`}><span><Check size={15} strokeWidth={2.4} /></span></button>}
                </li>
              ))}
              {!list.length && (
                <li className="ar-nt-empty"><span className="ar-nt-empty-ic"><CheckCheck size={20} /></span><b>You're all caught up</b><small>New alerts will show here.</small></li>
              )}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
