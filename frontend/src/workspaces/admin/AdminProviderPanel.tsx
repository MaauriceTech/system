/**
 * Provider profile, ported from the 5356 preview (ProviderPanel): a wide panel that slides in from
 * the right over the Runners page. Real data and real actions only:
 *   - Suspend / Reactivate account → the real confirm (handleToggleUserStatus)
 *   - Approve / Decline Express    → the real confirm (handleReviewVerification)
 *   - Strikes                      → the real strike record with Remove / Cleared after review
 *   - Commission                   → the real balance, limit and M-Pesa settlement attempts
 *   - Recent errands               → open the real errand page, or search all of the runner's errands
 * Theme variables only, so it blends with every theme.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, Banknote, Check, ChevronRight, Star, X, Zap } from 'lucide-react';
import type { CommissionPayment, Errand, IdCheckStatus, Strike, StrikeSummary } from '../../types';
import { fmt, parseErrandDescription, timeAgo } from '../workspaceCore';
import { AdminStrikeCard } from '../StrikePanels';
import { Avatar, EASE, ErrandState, Tag, kes } from './adminUi';
import { RunnerStatusPill, runnerStatus } from './AdminPeoplePages';

export interface PanelProvider {
  id: string; name: string; email: string; phone: string; userStatus: 'active' | 'suspended'; joined: string;
  service: string; area: string; price: number; avatarUrl: string | null; rating: number; ratingCount: number;
  completed: number; online: boolean; verified: boolean; verificationPending: boolean; verificationSubmittedAt: string | null;
  expressEligible: boolean; owedKes: number; isBlocked: boolean; strikePaused: boolean; hasListing: boolean;
  idCheck?: IdCheckStatus; lastPaymentAt: string | null; lastPaymentKes: number;
}

type Tab = 'profile' | 'commission' | 'errands';

/* ------------------------------------------------------------------ drawer (5356 Drawer, wide) */
function Drawer({ open, onClose, title, top, children }: { open: boolean; onClose: () => void; title: ReactNode; top?: ReactNode; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => {
      /* Leave Esc to a confirm dialog that is open on top of the panel. */
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) onClose();
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [open, onClose]);
  const host = typeof document !== 'undefined' ? document.querySelector('.nec-workspace.nec-admin') || document.body : null;
  if (!host) return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <>
          <motion.div key="scrim" className="ar-pp-scrim" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }} />
          <motion.aside key="panel" className="ar-pp-drawer" role="dialog" aria-modal="true" aria-label="Provider profile"
            initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 40, opacity: 0 }} transition={{ duration: 0.5, ease: EASE }}>
            <header className="ar-pp-dh">
              <div className="ar-pp-dh-t">{title}</div>
              <div className="ar-pp-dh-r">{top}<button type="button" className="ar-pp-x" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
            </header>
            <div className="ar-pp-db">{children}</div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>,
    host,
  );
}

const ID_WORD: Record<string, [string, 'ok' | 'warn' | 'bad' | '']> = {
  approved: ['ID approved', 'ok'],
  pending: ['ID waiting for review', 'warn'],
  reupload: ['Asked to re-upload ID', 'warn'],
  rejected: ['ID rejected', 'bad'],
  none: ['No ID sent yet', ''],
};
const PAY_WORD: Record<CommissionPayment['status'], [string, 'ok' | 'warn' | 'bad' | 'mute']> = {
  success: ['Paid', 'ok'],
  pending: ['Waiting', 'warn'],
  failed: ['Failed', 'bad'],
  cancelled: ['Cancelled', 'mute'],
};
const strikeLine = (s: StrikeSummary | null) =>
  !s ? 'Loading…'
    : s.activeCount === 0 ? 'No active strikes · Standard reports add one, they last 90 days'
      : `${s.activeCount} active strike${s.activeCount === 1 ? '' : 's'}${s.reviewPending ? ' · waiting for your review' : s.hidden ? ' · hidden from customers' : s.expressOffUntil ? ' · Express off' : ''}`;

export function AdminProviderPanel({
  open, loading, p, warnKes, blockKes, payments, errands, strikes, strikeBusy, busyKey,
  customerName, flagOf, onClose, onToggleStatus, onExpress, onRemoveStrike, onClearReview, onOpenErrand, onSearchErrands, onFinance,
}: {
  open: boolean; loading: boolean; p: PanelProvider | null; warnKes: number; blockKes: number;
  payments: CommissionPayment[]; errands: Errand[]; strikes: StrikeSummary | null; strikeBusy: string | null; busyKey: string | null;
  customerName: (e: Errand) => string; flagOf: (e: Errand) => string | null;
  onClose: () => void; onToggleStatus: () => void; onExpress: (o: 'approve' | 'decline') => void;
  onRemoveStrike: (s: Strike) => void; onClearReview: () => void;
  onOpenErrand: (id: string) => void; onSearchErrands: (name: string) => void; onFinance: () => void;
}) {
  const [tab, setTab] = useState<Tab>('profile');
  useEffect(() => setTab('profile'), [p?.id]);
  /* Keep the last runner on screen while the panel slides out. */
  const last = useRef<PanelProvider | null>(null);
  if (p) last.current = p;
  const r = p || (open ? null : last.current);

  if (!r) {
    return (
      <Drawer open={open} onClose={onClose} title={<div className="ar-pp-id"><span className="ar-pp-id-t"><h2>{loading ? 'Loading runner…' : 'Runner not found'}</h2></span></div>}>
        {loading ? <div className="ar-pp-skel" aria-hidden="true"><i /><i /><i /></div> : <p className="ar-dim">This runner could not be found. They may have been removed.</p>}
      </Drawer>
    );
  }

  const suspended = r.userStatus === 'suspended';
  const st = runnerStatus(r, warnKes);
  const blocked = r.isBlocked;
  const first = r.name.split(' ')[0];
  const tier = r.verified ? 'Admin approved' : r.verificationPending ? 'Review pending' : r.expressEligible ? 'Express merit' : 'Standard tier';
  const approval = r.verified ? 'Approved by admin' : r.verificationPending ? 'Awaiting review' : 'Not requested';
  const avail = suspended ? 'Offline' : r.isBlocked || r.strikePaused ? 'Paused' : r.online ? 'Online' : 'Offline';
  const pct = Math.min(100, (r.owedKes / blockKes) * 100);
  const settle = payments
    .filter((s) => s.providerId === r.id)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 8);
  const paidCount = settle.filter((s) => s.status === 'success').length;
  const mine = errands
    .filter((e) => e.providerId === r.id)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 6);
  const [idWord, idTone] = ID_WORD[r.idCheck ?? ''] ?? ['ID status unknown', ''];
  const strikeTone = !strikes ? '' : strikes.activeCount === 0 ? 'ok' : strikes.activeCount >= 3 || strikes.reviewPending ? 'bad' : 'warn';
  const showStrikeRecord = Boolean(strikes && (strikes.strikes.length > 0 || strikes.reviewPending));
  const verBusy = busyKey === `ver-${r.id}`;

  return (
    <Drawer open={open} onClose={onClose}
      title={
        <div className="ar-pp-id">
          <span className={`ar-pp-av rs-${st === 'Active' ? 'ok' : st === 'Near limit' ? 'warn' : 'bad'}`}>
            <Avatar name={r.name} url={r.avatarUrl} size={56} />
            <i className={`ar-pp-av-dot ${avail === 'Online' ? 'on' : avail === 'Paused' ? 'pause' : ''}`} title={avail} />
          </span>
          <span className="ar-pp-id-t">
            <h2 id="ar-pp-title">{r.name}</h2>
            <p>{r.hasListing ? `${r.service} · ${r.area}` : 'No listing yet'}</p>
            <span className="ar-pp-chips">
              <RunnerStatusPill s={st} warnKes={warnKes} note={false} />
              <span className={`ar-pp-chip ${tier === 'Admin approved' ? 'info' : tier === 'Review pending' ? 'warn' : ''}`}>{tier === 'Admin approved' ? <Zap size={12} /> : null}{tier}</span>
              <span className="ar-pp-chip"><i className={`ar-pp-dot ${avail === 'Online' ? 'on' : avail === 'Paused' ? 'pause' : ''}`} />{avail}</span>
            </span>
          </span>
        </div>
      }
      top={
        <button type="button" className={`ar-btn${suspended ? '' : ' danger'}`} disabled={busyKey === `usr-${r.id}`} onClick={onToggleStatus}>
          {suspended ? 'Reactivate account' : 'Suspend account'}
        </button>
      }>
      {(blocked || suspended) && (
        <div className="ar-pp-banner" role="status">
          <AlertTriangle size={18} aria-hidden="true" />
          <div>
            <b>{suspended ? 'Account suspended' : 'Listing paused for unpaid commission'}</b>
            <span>{suspended ? `${first} cannot sign in or receive new errands until reactivated.` : `${kes(r.owedKes)} owed. The listing comes back once the balance is paid below ${kes(blockKes)}.`}</span>
          </div>
          {!suspended && <button type="button" className="ar-pp-banner-a" onClick={onFinance}>Finance <ChevronRight size={15} /></button>}
        </div>
      )}
      <div className="ar-pp-stats">
        <div><span className="ar-pp-si y"><Star size={16} /></span><b>{r.ratingCount ? r.rating.toFixed(1) : '–'}<small>/5</small></b><em>{r.ratingCount} rating{r.ratingCount === 1 ? '' : 's'}</em></div>
        <div><span className="ar-pp-si t"><Check size={16} /></span><b>{r.completed}</b><em>errands done</em></div>
        <div><span className="ar-pp-si b"><Banknote size={16} /></span><b>{r.hasListing ? kes(r.price) : '–'}</b><em>standard fee</em></div>
        <div><span className="ar-pp-si v"><Zap size={16} /></span><b>{r.expressEligible ? 'Yes' : 'No'}</b><em>{r.expressEligible ? `Express · ${r.verified ? 'by admin' : 'by rating'}` : 'Express eligible'}</em></div>
      </div>
      <div className="ar-pp-tabs" role="tablist" aria-label="Profile sections">
        {([['profile', 'Profile'], ['commission', `Commission · ${kes(r.owedKes)}`], ['errands', `Recent errands · ${mine.length}`]] as const).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            {tab === k && <motion.span layoutId="ar-pp-tab" className="ar-pp-tab-bg" transition={{ duration: 0.4, ease: EASE }} />}
            <span>{label}</span>
          </button>
        ))}
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={tab} role="tabpanel" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.3, ease: EASE }}>
          {tab === 'profile' && (
            <>
              <section className="ar-pp-sec">
                <h3>Verification &amp; compliance</h3>
                <ul className="ar-pp-checks">
                  <li>
                    <span className={`ar-pp-ck ${idTone}`}>{idTone === 'ok' ? <Check size={13} strokeWidth={3} /> : idTone === 'bad' ? <X size={13} strokeWidth={3} /> : '!'}</span>
                    <span><b>ID check</b><small>{idWord}</small></span>
                  </li>
                  <li>
                    <span className={`ar-pp-ck ${r.verified ? 'ok' : r.verificationPending ? 'warn' : ''}`}>{r.verified ? <Check size={13} strokeWidth={3} /> : <Zap size={12} />}</span>
                    <span><b>Express approval</b><small>{approval}{r.verificationPending && r.verificationSubmittedAt ? ` · sent ${timeAgo(r.verificationSubmittedAt)}` : ''}</small></span>
                  </li>
                  <li>
                    <span className={`ar-pp-ck ${strikeTone}`}>{strikeTone === 'ok' ? <Check size={13} strokeWidth={3} /> : '!'}</span>
                    <span><b>Strikes</b><small>{strikeLine(strikes)}</small></span>
                  </li>
                </ul>
                {r.verificationPending && (
                  <div className="ar-pp-xp">
                    <span><b>Express request waiting</b><small>{r.ratingCount ? `${r.rating.toFixed(1)}★ from ${r.ratingCount} rating${r.ratingCount === 1 ? '' : 's'}` : 'No ratings yet'} · needs 4.0+ over 5+ ratings, or your approval</small></span>
                    <span className="ar-pp-btns">
                      <button type="button" className="ar-btn danger" disabled={verBusy} onClick={() => onExpress('decline')}>Decline</button>
                      <button type="button" className="ar-primary" disabled={verBusy} onClick={() => onExpress('approve')}>Approve Express</button>
                    </span>
                  </div>
                )}
                {showStrikeRecord && (
                  <div className="ar-pp-strikes">
                    <AdminStrikeCard summary={strikes} busyId={strikeBusy} onRemove={onRemoveStrike} onClearReview={onClearReview} />
                  </div>
                )}
              </section>
              <section className="ar-pp-sec">
                <h3>Contact &amp; account</h3>
                <div className="ar-pp-kv">
                  <div><span>Email</span><b title={r.email}>{r.email || '–'}</b></div>
                  <div><span>Phone</span><b>{r.phone || '–'}</b></div>
                  <div><span>Service &amp; area</span><b>{r.hasListing ? `${r.service} · ${r.area}` : 'No listing yet'}</b></div>
                  <div><span>Joined</span><b>{r.joined}</b></div>
                </div>
              </section>
            </>
          )}
          {tab === 'commission' && (
            <section className="ar-pp-sec">
              <div className={`ar-pp-owed ${blocked ? 'bad' : r.owedKes >= warnKes ? 'warn' : ''}`}>
                <div className="ar-pp-owed-top"><span>Outstanding commission</span><em>Limit {kes(blockKes)}</em></div>
                <b>{kes(r.owedKes)}</b>
                <div className="ar-pp-meter">
                  <motion.i initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.9, ease: EASE }} />
                  <span className="ar-pp-mark" style={{ left: `${(warnKes / blockKes) * 100}%` }} title={`Warning at ${kes(warnKes)}`} />
                </div>
                <div className="ar-pp-owed-foot">
                  <span>{r.owedKes >= blockKes ? `${kes(r.owedKes - blockKes)} over the limit` : blocked ? 'Listing paused until paid' : `${kes(blockKes - r.owedKes)} left before the listing pauses`}</span>
                  <span>Warning at {kes(warnKes)}</span>
                </div>
              </div>
              <div className="ar-pp-kv">
                <div><span>Last payment</span><b>{r.lastPaymentAt ? `${kes(r.lastPaymentKes)} · ${timeAgo(r.lastPaymentAt)}` : 'None'}</b></div>
                <div><span>Last settled</span><b>{r.lastPaymentAt ? fmt.when(r.lastPaymentAt) : '–'}</b></div>
              </div>
              <h3 className="ar-pp-sub">M-Pesa settlements <small>{paidCount} of {settle.length} paid</small></h3>
              {settle.length ? (
                <ul className="ar-pp-pay">
                  {settle.map((s) => {
                    const [word, tone] = PAY_WORD[s.status] ?? [s.status, 'mute'];
                    return (
                      <li key={s.id}>
                        <span className={`ar-pp-pay-ic ${s.status === 'success' ? 'ok' : 'bad'}`}>{s.status === 'success' ? <Check size={13} strokeWidth={3} /> : '!'}</span>
                        <span className="m"><b>{kes(s.amount)}</b><small>{fmt.when(s.createdAt)} · {s.mpesaReceipt || s.checkoutRequestId || 'STK Push'}</small></span>
                        <Tag tone={tone}>{word}</Tag>
                      </li>
                    );
                  })}
                </ul>
              ) : <p className="ar-dim">No settlement attempts yet.</p>}
            </section>
          )}
          {tab === 'errands' && (
            <section className="ar-pp-sec">
              {mine.length ? (
                <ul className="ar-pp-err">
                  {mine.map((e) => (
                    <li key={e.id}>
                      <button type="button" onClick={() => onOpenErrand(e.id)}>
                        <span className="m"><b>{parseErrandDescription(e).title || e.description}</b><small>{customerName(e)} · {e.area} · {timeAgo(e.createdAt)}</small></span>
                        <span className="ar-pp-err-r"><b>{kes(e.serviceFee)}</b><ErrandState s={e.status} flag={flagOf(e)} /></span>
                        <ChevronRight size={16} className="ar-pp-go" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <p className="ar-dim">No errands assigned to {first} yet.</p>}
              <button type="button" className="ar-pp-more" onClick={() => onSearchErrands(r.name)}>Search all errands for {first} <ChevronRight size={15} /></button>
            </section>
          )}
        </motion.div>
      </AnimatePresence>
    </Drawer>
  );
}
