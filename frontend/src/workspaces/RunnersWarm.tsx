/**
 * the runners pages copied from the Warm preview (port 5341,
 * mockups/bento-ui/src/customer.tsx: RunnersPage, MiniCard, RunnerProfile, the "Your runners" tile)
 * and wired to the real system's data and actions. Same markup, sizes, type and motion
 * (mask reveals, sliding tab pill, rubber-band scroller, card that expands in place, icon crossfade).
 * Classes are prefixed `wz-` so they can't clash with the system's own `.btn`, `.tile`, `.tag`...
 */
import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, type HTMLMotionProps } from 'framer-motion';
import { useNavigate } from 'react-router';
import { AREAS } from '../data/constants';
import type { ProviderCardItem } from '../types';
import { fmt } from './workspaceCore';
import './runnersWarm.css';

/* ------------------------------------------------------------------ motion kit (from Warm motion.tsx) */
const EASE = [0.22, 1, 0.36, 1] as const;
const SPRING = { type: 'spring', stiffness: 420, damping: 36 } as const;

function Tile({ i = 0, className = '', children, ...rest }: HTMLMotionProps<'div'> & { i?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <motion.div
      ref={ref}
      onAnimationComplete={() => { if (ref.current) ref.current.style.clipPath = 'none'; }}
      className={className}
      initial={{ opacity: 0, y: 18, clipPath: 'inset(0% 0% 100% 0% round 28px)' }}
      animate={{ opacity: 1, y: 0, clipPath: 'inset(-40px -40px -40px -40px round 28px)' }}
      transition={{ duration: 0.6, ease: EASE, delay: Math.min(i, 8) * 0.055 }}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

export function MaskText({ text, className, as = 'h1', id }: { text: string; className?: string; as?: 'h1' | 'h2' | 'div'; id?: string }) {
  const Tag = as as React.ElementType;
  const words = text.split(' ');
  return (
    <Tag className={className} aria-label={text} id={id} tabIndex={id ? -1 : undefined}>
      {words.map((w, k) => (
        <span key={k} aria-hidden style={{ display: 'inline-block', overflow: 'hidden', verticalAlign: 'top', paddingBottom: '0.08em', marginBottom: '-0.08em' }}>
          <motion.span style={{ display: 'inline-block' }} initial={{ y: '105%' }} animate={{ y: 0 }} transition={{ duration: 0.6, ease: EASE, delay: k * 0.045 }}>
            {w}{k < words.length - 1 ? '\u00a0' : ''}
          </motion.span>
        </span>
      ))}
    </Tag>
  );
}

function IconSwap({ k, children }: { k: string | number | boolean; children: React.ReactNode }) {
  return (
    <span style={{ display: 'inline-grid', placeItems: 'center' }}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={String(k)} style={{ display: 'inline-grid', placeItems: 'center' }}
          initial={{ opacity: 0, scale: 0.4, filter: 'blur(6px)' }} animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }} exit={{ opacity: 0, scale: 0.4, filter: 'blur(6px)' }}
          transition={{ duration: 0.24, ease: EASE }}>
          {children}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

export function Rubber({ children, gap = 12 }: { children: React.ReactNode; gap?: number }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [max, setMax] = useState(0);
  const dragged = useRef(false);
  useLayoutEffect(() => {
    const m = () => setMax(Math.max(0, (inner.current?.scrollWidth || 0) - (outer.current?.clientWidth || 0)));
    m(); window.addEventListener('resize', m); return () => window.removeEventListener('resize', m);
  }, [children]);
  return (
    <div ref={outer} style={{ overflow: 'hidden', margin: '0 -4px', padding: '4px 4px 10px' }}>
      <motion.div ref={inner} drag="x" dragConstraints={{ left: -max, right: 0 }} dragElastic={0.2} dragTransition={{ bounceStiffness: 320, bounceDamping: 24 }}
        onDragStart={() => { dragged.current = true; }} onDragEnd={() => { setTimeout(() => { dragged.current = false; }, 50); }}
        onClickCapture={(e) => { if (dragged.current) { e.stopPropagation(); e.preventDefault(); } }}
        style={{ display: 'flex', gap, width: 'max-content', cursor: max ? 'grab' : 'default', touchAction: 'pan-y' }}>
        {children}
      </motion.div>
    </div>
  );
}

export function Seg<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { v: T; label: React.ReactNode }[] }) {
  const id = useId();
  return (
    <div className="wz-seg" role="tablist">
      {options.map((o) => (
        <button key={o.v} type="button" role="tab" aria-selected={value === o.v} className={value === o.v ? 'on' : ''} onClick={() => onChange(o.v)}>
          {value === o.v && <motion.span layoutId={`seg-${id}`} className="wz-seg-pill" transition={SPRING} />}
          <span className="wz-seg-label">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ small pieces (from Warm lib.tsx) */
const AV = ['#f3d9b1', '#cfe3d3', '#f6cdbf', '#d8d0ee', '#cfe0ec', '#f2e2a8'];
const initials = (n?: string | null) => (n || '?').split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
function Av({ name, url, size = '' }: { name?: string | null; url?: string | null; size?: '' | 'lg' | 'xl' }) {
  const h = (name || '').split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  return (
    <span className={`wz-av ${size}`} style={url ? { backgroundImage: `url(${url})`, backgroundPosition: 'center 20%', backgroundSize: 'cover' } : { background: AV[h % AV.length] }}>
      {url ? '' : initials(name)}
    </span>
  );
}
function Rating({ v, n }: { v: number; n?: number }) {
  return (
    <span className="wz-rating">
      <span className="wz-gold">★</span>{v ? v.toFixed(1) : 'New'}{n !== undefined && <span className="wz-sub">({n})</span>}
    </span>
  );
}
const HeartLine = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
  </svg>
);
const HeartFull = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" /></svg>
);
const Ico = ({ d, size = 16 }: { d: React.ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{d}</svg>
);
const SearchIco = () => <Ico size={18} d={<><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>} />;
const BackIco = () => <Ico d={<path d="M19 12H5M11 6l-6 6 6 6" />} />;
const ArrowIco = () => <Ico size={14} d={<path d="M5 12h14M13 6l6 6-6 6" />} />;

function SaveHeart({ on, onClick }: { on: boolean; onClick: () => void }) {
  return (
    <motion.button type="button" className={`wz-btn sm icon${on ? ' saved' : ''}`} whileTap={{ scale: 0.8 }}
      onClick={(e) => { e.stopPropagation(); onClick(); }} aria-label={on ? 'Unsave runner' : 'Save runner'} aria-pressed={on}>
      <IconSwap k={on}>{on ? <HeartFull /> : <HeartLine />}</IconSwap>
    </motion.button>
  );
}

const SVC_NAME = (s: string) => (s === 'Document collection' ? 'Documents' : s);
const first = (n?: string | null) => (n || '').split(' ')[0];
const ago = (iso: string) => {
  const m = Math.max(0, (Date.now() - Date.parse(iso)) / 60000);
  if (m < 60) return `${Math.round(m)}m ago`;
  if (m < 1440) return `${Math.round(m / 60)}h ago`;
  return `${Math.round(m / 1440)}d ago`;
};
const expressOn = (r: ProviderCardItem) => Boolean(r.expressEligible && r.acceptsExpress);

/* ===================================================================== RUNNERS PAGE (Warm RunnersPage + MiniCard) */
type Svc = 'all' | 'Shopping' | 'Delivery' | 'Document collection' | 'Queueing';
type PageProps = {
  providers: ProviderCardItem[];
  savedIds: string[];
  onToggleSave: (providerId: string, name: string) => void | Promise<void>;
  onRequest: (p: ProviderCardItem) => void;
};

function MiniCard({ r, onOpen, saved, onSave }: { r: ProviderCardItem; onOpen: () => void; saved: boolean; onSave: () => void }) {
  return (
    <motion.div layoutId={`rc-${r.userId}`} className="wz-tile wz-rcard" onClick={onOpen} whileHover={{ y: -3 }} transition={SPRING}
      role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen()} aria-label={`${r.name}, ${SVC_NAME(r.serviceType)} in ${r.area}`}>
      <div className="wz-row" style={{ alignItems: 'flex-start' }}>
        <motion.div layoutId={`rca-${r.userId}`} style={{ position: 'relative' }}>
          <Av name={r.name} url={r.avatarUrl} size="lg" />{r.isAvailable && <span className="wz-online-dot" />}
        </motion.div>
        <div className="wz-grow">
          <motion.div layoutId={`rcn-${r.userId}`} className="wz-t3">{r.name}</motion.div>
          <div className="wz-quiet">{SVC_NAME(r.serviceType)} · {r.area}</div>
        </div>
        <SaveHeart on={saved} onClick={onSave} />
      </div>
      <div className="wz-spread"><Rating v={r.rating} n={r.ratingCount} /><b>{fmt.kes(r.price)}</b></div>
    </motion.div>
  );
}

export const RunnersPage: React.FC<PageProps> = ({ providers, savedIds, onToggleSave, onRequest }) => {
  const navigate = useNavigate();
  const [svc, setSvc] = useState<Svc>('all');
  const [area, setArea] = useState<string>('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const list = providers
    .filter((r) => svc === 'all' || r.serviceType === svc)
    .filter((r) => !area || r.area === area)
    .filter((r) => r.name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => Number(b.isAvailable) - Number(a.isAvailable) || b.rating - a.rating);
  const sel = list.find((r) => r.userId === open);

  return (
    <div className="wz wz-page">
      <div className="wz-col" style={{ gap: 16, marginBottom: 22 }}>
        <div className="wz-spread">
          <MaskText className="wz-t1" text="Find a runner" id="page-h" />
          <label className="wz-ask">
            <SearchIco />
            <input placeholder="Search by name" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search runners by name" />
          </label>
        </div>
        <Seg value={svc} onChange={setSvc} options={[
          { v: 'all', label: 'All' }, { v: 'Shopping', label: 'Shopping' }, { v: 'Delivery', label: 'Delivery' },
          { v: 'Document collection', label: 'Documents' }, { v: 'Queueing', label: 'Queueing' },
        ]} />
        <Rubber gap={8}>
          {['', ...AREAS].map((a) => (
            <button key={a || 'all'} type="button" className={`wz-pill ${area === a ? 'on' : ''}`} onClick={() => setArea(a)}>{a || 'Everywhere'}</button>
          ))}
        </Rubber>
      </div>

      <div className="wz-bento">
        {list.map((r, i) => (
          <Tile key={r.userId} i={i} className="wz-s4" style={{ display: 'grid' }}>
            <MiniCard r={r} onOpen={() => setOpen(r.userId)} saved={savedIds.includes(r.userId)} onSave={() => onToggleSave(r.userId, r.name)} />
          </Tile>
        ))}
        {!list.length && (
          <div className="wz-tile wz-s12"><div className="wz-empty"><span style={{ fontSize: 28 }}>☀️</span><span className="wz-sub">No runners match.</span></div></div>
        )}
      </div>

      <AnimatePresence>
        {sel && (
          <>
            <motion.div key="scrim" className="wz-expand-scrim" onClick={() => setOpen(null)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
            <div className="wz-expand-wrap" key="wrap">
              <motion.div layoutId={`rc-${sel.userId}`} className="wz-tile pad-l wz-expand-card" transition={SPRING} style={{ gap: 16 }} role="dialog" aria-label={sel.name}>
                <div className="wz-row" style={{ alignItems: 'flex-start' }}>
                  <motion.div layoutId={`rca-${sel.userId}`} style={{ position: 'relative' }}>
                    <Av name={sel.name} url={sel.avatarUrl} size="xl" />{sel.isAvailable && <span className="wz-online-dot" />}
                  </motion.div>
                  <div className="wz-grow">
                    <motion.div layoutId={`rcn-${sel.userId}`} className="wz-t2">{sel.name}</motion.div>
                    <div className="wz-quiet">{SVC_NAME(sel.serviceType)} · {sel.area} · {sel.isAvailable ? 'Online now' : 'Away'}</div>
                    <div className="wz-row" style={{ marginTop: 8, gap: 6, flexWrap: 'wrap' }}>
                      {sel.adminVerified && <span className="wz-tag em">✓ Verified by admin</span>}
                      {expressOn(sel) && <span className="wz-tag gold">⚡ Express{sel.expressFee != null ? ` ${fmt.kes(sel.expressFee)}` : ''}</span>}
                    </div>
                  </div>
                  <button type="button" className="wz-btn sm icon" onClick={() => setOpen(null)} aria-label="Close">✕</button>
                </div>
                <motion.div className="wz-bento" style={{ gap: 10 }} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12, ease: EASE }}>
                  {[['Rating', sel.ratingCount ? sel.rating.toFixed(1) + '★' : 'New'], ['Done', String(sel.completedCount)], ['Fee', fmt.kes(sel.price)]].map(([k, v]) => (
                    <div key={k} className="wz-s4 wz-stat"><div className="wz-cap">{k}</div><div className="wz-t3">{v}</div></div>
                  ))}
                </motion.div>
                <div className="wz-row">
                  <button type="button" className="wz-btn lg wz-grow" onClick={() => navigate(`/providers/${sel.userId}`)}>Full profile</button>
                  <button type="button" className="wz-btn go lg wz-grow" disabled={!sel.isAvailable} onClick={() => { setOpen(null); onRequest(sel); }}>Book {first(sel.name)}</button>
                </div>
              </motion.div>
            </div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
};

/* ===================================================================== RUNNER PROFILE (Warm RunnerProfile) */
type Review = { customerName: string; rating: number; comment?: string | null; createdAt: string };
export const RunnerProfileWarm: React.FC<{
  name: string;
  avatarUrl?: string | null;
  service: string;
  area: string;
  price: number;
  expressFee: number | null;
  expressOn: boolean;
  verified: boolean;
  online: boolean;
  rating: number;
  ratingCount: number;
  completed: number;
  saved: boolean;
  reviews: Review[];
  onBack: () => void;
  onSave: () => void;
  onRequest: () => void;
}> = (p) => {
  const [shown, setShown] = useState(4);
  const dist = [5, 4, 3, 2, 1].map((s) => ({ s, n: p.reviews.filter((r) => Math.round(r.rating) === s).length }));
  const max = Math.max(1, ...dist.map((d) => d.n));
  const written = p.reviews.filter((r) => r.comment && r.comment.trim());
  return (
    <div className="wz wz-page">
      <button type="button" className="wz-btn sm" onClick={p.onBack}><BackIco /> Back</button>
      <div className="wz-bento" style={{ marginTop: 16 }}>
        <Tile i={0} className="wz-tile pad-l wz-s8 wz-prof-head">
          <Av name={p.name} url={p.avatarUrl} size="xl" />
          <div className="wz-grow wz-col" style={{ gap: 6 }}>
            <MaskText className="wz-t1" text={p.name} id="page-h" />
            <span className="wz-quiet">
              {SVC_NAME(p.service)} · {p.area} · {p.online ? 'Online now' : 'Away'}{p.verified ? ' · ✓ Verified' : ''}
            </span>
            {p.expressOn && <span><span className="wz-tag gold">⚡ Express {p.expressFee != null ? fmt.kes(p.expressFee) : ''}</span></span>}
          </div>
          <div className="wz-row">
            <SaveHeart on={p.saved} onClick={p.onSave} />
            <button type="button" className="wz-btn go lg" disabled={!p.online} onClick={p.onRequest}>Book {first(p.name)}</button>
          </div>
        </Tile>
        <Tile i={1} className="wz-tile dark wz-s4">
          <span className="wz-cap">Rating</span>
          <div className="wz-big">{p.ratingCount ? p.rating.toFixed(1) : 'New'}<span className="wz-gold">★</span></div>
          <span className="wz-sub" style={{ marginTop: 'auto' }}>{p.ratingCount} ratings · {p.completed} done · from {fmt.kes(p.price)}</span>
        </Tile>
        <Tile i={2} className="wz-tile wz-s4">
          <span className="wz-cap">Rating breakdown</span>
          {dist.map((d) => (
            <div key={d.s} className="wz-row" style={{ gap: 10 }}>
              <span style={{ width: 24, fontWeight: 700, fontSize: 13 }}>{d.s}★</span>
              <div className="wz-bar wz-grow">
                <motion.span initial={{ width: 0 }} animate={{ width: `${(d.n / max) * 100}%` }} transition={{ duration: 0.7, ease: EASE, delay: 0.2 }} />
              </div>
              <span className="wz-quiet" style={{ width: 24, textAlign: 'right' }}>{d.n}</span>
            </div>
          ))}
        </Tile>
        <Tile i={3} className="wz-tile wz-s8">
          <span className="wz-t2">What customers say</span>
          {written.slice(0, shown).map((r, i) => (
            <div key={i} style={{ padding: '10px 0', borderTop: i ? '1px solid var(--w-hair)' : 0 }}>
              <span className="wz-gold">{'★'.repeat(Math.round(r.rating))}</span>
              <p style={{ margin: '4px 0' }}>“{r.comment}”</p>
              <span className="wz-quiet" style={{ fontSize: 12 }}>{r.customerName} · {ago(r.createdAt)}</span>
            </div>
          ))}
          {shown < written.length && (
            <button type="button" className="wz-textlink" style={{ alignSelf: 'flex-start' }} onClick={() => setShown(shown + 4)}>
              Show more ({written.length - shown}) <ArrowIco />
            </button>
          )}
          {!written.length && <div className="wz-empty"><span style={{ fontSize: 28 }}>☀️</span><span className="wz-sub">No written reviews yet.</span></div>}
        </Tile>
      </div>
    </div>
  );
};
