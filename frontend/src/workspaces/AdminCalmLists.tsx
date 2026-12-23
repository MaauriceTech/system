/**
 * Calm admin lists for Providers and Errands.
 * One line per row, no filled badges: a small dot + plain text for state, colour only where
 * something is wrong. The whole row opens the record (no repeated "View" buttons).
 */
import React from 'react';
import type { CommissionPayment, Errand, IdCheckStatus, User } from '../types';
import { AvatarContent, Icon, fmt, parseErrandDescription, timeAgo } from './workspaceCore';
import './adminCalm.css';

export interface CalmProviderRow {
  id: string;
  name: string;
  service: string;
  area: string;
  avatarUrl: string | null;
  userStatus: 'active' | 'suspended';
  online: boolean;
  isBlocked: boolean;
  /** Admin approved this runner for Express (old "verified" badge). */
  verified: boolean;
  /** The runner asked for Express approval and is waiting. */
  verificationPending: boolean;
  /** Can take Express errands right now (earned by rating, or admin approved, and not switched off by strikes). */
  expressEligible: boolean;
  /** Where the runner's ID check stands. Undefined when the server did not say. */
  idCheck?: IdCheckStatus;
  hasListing?: boolean;
  /** Hidden from customers by strikes. */
  strikePaused?: boolean;
  rating: number;
  ratingCount: number;
  owedKes: number;
  completed: number;
}

type Tone = 'on' | 'soft' | 'off' | 'warn' | 'bad';

const Dot: React.FC<{ tone: Tone; children: React.ReactNode }> = ({ tone, children }) => (
  <span className={`ac-state is-${tone}`}>
    <i aria-hidden="true" />
    {children}
  </span>
);

const go = (ev: React.MouseEvent | React.KeyboardEvent, open: () => void) => {
  if ((ev.target as HTMLElement).closest('a,button')) return;
  open();
};

/**
 * Verification column: the ID check is what lets a runner list and take errands,
 * so it is the main line. Express approval is a separate thing and sits underneath.
 */
const IdCheckCell: React.FC<{ status?: IdCheckStatus }> = ({ status }) => {
  switch (status) {
    case 'approved':
      return (
        <span className="ac-ver is-ok">
          <Icon name="shield" /> ID approved
        </span>
      );
    case 'pending':
      return (
        <span className="ac-ver is-warn">
          <Icon name="clock" /> ID waiting for review
        </span>
      );
    case 'reupload':
      return (
        <span className="ac-ver is-warn">
          <Icon name="clock" /> Asked to re-upload ID
        </span>
      );
    case 'rejected':
      return <span className="ac-ver is-bad">ID rejected</span>;
    case 'none':
      return <span className="ac-ver is-muted">No ID sent yet</span>;
    default:
      return <span className="ac-ver is-muted">ID status unknown</span>;
  }
};

const ExpressLine: React.FC<{ row: CalmProviderRow }> = ({ row }) => {
  const text = row.expressEligible
    ? row.verified
      ? 'Express · approved by admin'
      : 'Express · earned by rating'
    : row.verificationPending
      ? 'Express · request waiting'
      : null;
  return text ? <small className="ac-subline">{text}</small> : null;
};

/* --------------------------------- Providers --------------------------------- */
export const AdminProvidersList: React.FC<{
  rows: CalmProviderRow[];
  warnKes: number;
  blockKes: number;
  onOpen: (id: string) => void;
}> = ({ rows, warnKes, blockKes, onOpen }) => (
  <div className="table-wrap ac-wrap">
    <table className="ac-table">
      <thead>
        <tr>
          <th scope="col">Provider</th>
          <th scope="col">Verification</th>
          <th scope="col">Availability</th>
          <th scope="col" className="is-num">
            Rating
          </th>
          <th scope="col" className="is-num">
            Commission
          </th>
          <th scope="col" className="is-num">
            Errands
          </th>
          <th scope="col" aria-label="Open" />
        </tr>
      </thead>
      <tbody>
        {rows.map((p) => {
          const blocked = p.isBlocked || p.owedKes >= blockKes;
          const near = !blocked && p.owedKes >= warnKes;
          return (
            <tr key={p.id} onClick={(ev) => go(ev, () => onOpen(p.id))}>
              <td>
                <div className="ac-who">
                  <span className="avatar ac-ava" aria-hidden="true">
                    <AvatarContent name={p.name} avatarUrl={p.avatarUrl} />
                  </span>
                  <span className="ac-two">
                    <a
                      href={`/admin/providers/${p.id}`}
                      onClick={(ev) => {
                        ev.preventDefault();
                        onOpen(p.id);
                      }}
                    >
                      {p.name}
                    </a>
                    <small>{p.hasListing === false ? 'No listing yet' : `${p.service} · ${p.area}`}</small>
                  </span>
                </div>
              </td>
              <td>
                <IdCheckCell status={p.idCheck} />
                <ExpressLine row={p} />
              </td>
              <td>
                {p.userStatus === 'suspended' ? (
                  <Dot tone="bad">Suspended</Dot>
                ) : p.hasListing === false ? (
                  <Dot tone="off">No listing</Dot>
                ) : blocked ? (
                  <Dot tone="bad">Paused · commission</Dot>
                ) : p.strikePaused ? (
                  <Dot tone="bad">Paused · strikes</Dot>
                ) : p.online ? (
                  <Dot tone="on">Online</Dot>
                ) : (
                  <Dot tone="off">Offline</Dot>
                )}
              </td>
              <td className="is-num">
                {p.ratingCount ? (
                  <>
                    {p.rating.toFixed(1)} <span className="ac-star">★</span>{' '}
                    <span className="ac-mute">({p.ratingCount})</span>
                  </>
                ) : (
                  <span className="ac-mute">New</span>
                )}
              </td>
              <td className="is-num">
                <span className={`num${blocked ? ' ac-bad' : p.owedKes ? '' : ' ac-mute'}`}>
                  {fmt.kes(p.owedKes)}
                </span>
                {(blocked || near) && (
                  <small className={`ac-flag ${blocked ? 'is-bad' : 'is-warn'}`}>
                    {blocked ? 'Blocked' : 'Near limit'}
                  </small>
                )}
              </td>
              <td className="is-num">{p.completed}</td>
              <td className="ac-go" aria-hidden="true">
                <Icon name="chevron" />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);

/* ---------------------------------- Errands ---------------------------------- */
const ERRAND_STATE: Record<string, [Tone, string]> = {
  pending: ['soft', 'New'],
  accepted: ['on', 'Accepted'],
  in_progress: ['on', 'Underway'],
  completed: ['warn', 'Awaiting confirm'],
  confirmed: ['off', 'Confirmed'],
  rejected: ['off', 'Declined'],
  cancelled: ['off', 'Cancelled'],
  expired: ['off', 'Expired'],
};

/** "9m", "5h", "3d": short enough to never wrap. */
const shortAge = (ms: number) => {
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
};

export const AdminErrandsList: React.FC<{
  errands: Errand[];
  customerName: (e: Errand) => string;
  providerName: (e: Errand) => string;
  flagOf: (e: Errand) => string | null;
  ageMs: (e: Errand) => number;
  onOpen: (id: string) => void;
  onOpenProvider: (id: string) => void;
}> = ({ errands, customerName, providerName, flagOf, ageMs, onOpen, onOpenProvider }) => (
  <div className="table-wrap ac-wrap">
    <table className="ac-table is-errands">
      <thead>
        <tr>
          <th scope="col">Errand</th>
          <th scope="col">Customer</th>
          <th scope="col">Provider</th>
          <th scope="col">Status</th>
          <th scope="col" className="is-num">
            Age
          </th>
          <th scope="col" className="is-num">
            Fee
          </th>
          <th scope="col" aria-label="Open" />
        </tr>
      </thead>
      <tbody>
        {errands.map((e) => {
          const flag = flagOf(e);
          const [tone, label] = ERRAND_STATE[e.status] || ['off', e.status];
          const age = ageMs(e);
          return (
            <tr
              key={e.id}
              className={flag ? 'is-flagged' : undefined}
              onClick={(ev) => go(ev, () => onOpen(e.id))}
            >
              <td>
                <span className="ac-two">
                  <a
                    href={`/admin/errands/${e.id}`}
                    title={e.description}
                    onClick={(ev) => {
                      ev.preventDefault();
                      onOpen(e.id);
                    }}
                  >
                    {parseErrandDescription(e).title}
                  </a>
                  <small>
                    {e.id.slice(0, 8).toUpperCase()} · {e.serviceType} · {e.area}
                    {e.urgency === 'express' && (
                      <span className="ac-express">
                        <Icon name="bolt" /> Express
                      </span>
                    )}
                  </small>
                </span>
              </td>
              <td className="ac-one">{customerName(e)}</td>
              <td className="ac-one">
                {e.providerId ? (
                  <a
                    className="ac-plain"
                    href={`/admin/providers/${e.providerId}`}
                    onClick={(ev) => {
                      ev.preventDefault();
                      onOpenProvider(e.providerId);
                    }}
                  >
                    {providerName(e)}
                  </a>
                ) : (
                  <span className="ac-mute">Unassigned</span>
                )}
              </td>
              <td>
                <span className="ac-two">
                  <Dot tone={tone}>{label}</Dot>
                  {flag && (
                    <small className="ac-flag is-warn">
                      <Icon name="alert" /> {flag}
                    </small>
                  )}
                </span>
              </td>
              <td className="is-num ac-mute" title={fmt.dur(age)}>
                {shortAge(age)}
              </td>
              <td className="is-num num">{fmt.kes(e.serviceFee)}</td>
              <td className="ac-go" aria-hidden="true">
                <Icon name="chevron" />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);

/* --------------------------------- Customers --------------------------------- */
export const AdminCustomersList: React.FC<{
  users: User[];
  busyKey: string | null;
  joinedLabel: (iso: string) => string;
  onToggleStatus: (u: User) => void;
}> = ({ users, busyKey, joinedLabel, onToggleStatus }) => (
  <div className="table-wrap ac-wrap">
    <table className="ac-table is-static">
      <thead>
        <tr>
          <th scope="col">Customer</th>
          <th scope="col">Phone</th>
          <th scope="col">Status</th>
          <th scope="col">Joined</th>
          <th scope="col" aria-label="Actions" />
        </tr>
      </thead>
      <tbody>
        {users.map((u) => {
          const active = u.status === 'active';
          return (
            <tr key={u.id}>
              <td>
                <div className="ac-who">
                  <span className="avatar ac-ava" aria-hidden="true">
                    <AvatarContent name={u.name} avatarUrl={u.avatarUrl} />
                  </span>
                  <span className="ac-two">
                    <b>{u.name}</b>
                    <small>{u.email}</small>
                  </span>
                </div>
              </td>
              <td className="num ac-mute">{u.phone || '–'}</td>
              <td>{active ? <Dot tone="on">Active</Dot> : <Dot tone="bad">Suspended</Dot>}</td>
              <td className="ac-mute">{joinedLabel(u.createdAt)}</td>
              <td className="is-num">
                <button
                  type="button"
                  className={`btn btn-sm${active ? ' btn-ghost-danger' : ''}`}
                  disabled={busyKey === `usr-${u.id}`}
                  onClick={() => onToggleStatus(u)}
                >
                  {active ? 'Suspend' : 'Reactivate'}
                </button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);

/* ------------------------------ Finance: balances ----------------------------- */
export interface CalmBalanceRow {
  id: string;
  name: string;
  service: string;
  area: string;
  avatarUrl: string | null;
  owedKes: number;
  isBlocked: boolean;
  lastPaymentAt: string | null;
  lastPaymentKes: number;
}

export const AdminBalancesList: React.FC<{
  rows: CalmBalanceRow[];
  warnKes: number;
  blockKes: number;
  onOpen: (id: string) => void;
}> = ({ rows, warnKes, blockKes, onOpen }) => (
  <div className="table-wrap ac-wrap">
    <table className="ac-table ar-stack">
      <thead>
        <tr>
          <th scope="col">Provider</th>
          <th scope="col">Standing</th>
          <th scope="col" className="is-num">
            Outstanding
          </th>
          <th scope="col" className="is-num">
            Last payment
          </th>
          <th scope="col" aria-label="Open" />
        </tr>
      </thead>
      <tbody>
        {rows.map((p) => {
          const blocked = p.isBlocked || p.owedKes >= blockKes;
          const near = !blocked && p.owedKes >= warnKes;
          return (
            <tr key={p.id} onClick={(ev) => go(ev, () => onOpen(p.id))}>
              <td className="ar-cell-main">
                <div className="ac-who">
                  <span className="avatar ac-ava" aria-hidden="true">
                    <AvatarContent name={p.name} avatarUrl={p.avatarUrl} />
                  </span>
                  <span className="ac-two">
                    <a
                      href={`/admin/providers/${p.id}`}
                      onClick={(ev) => {
                        ev.preventDefault();
                        onOpen(p.id);
                      }}
                    >
                      {p.name}
                    </a>
                    <small>
                      {p.service} · {p.area}
                    </small>
                  </span>
                </div>
              </td>
              <td data-label="Standing">
                {blocked ? (
                  <Dot tone="bad">Blocked</Dot>
                ) : near ? (
                  <Dot tone="warn">Near limit</Dot>
                ) : p.owedKes > 0 ? (
                  <Dot tone="on">Within limit</Dot>
                ) : (
                  <Dot tone="off">Clear</Dot>
                )}
              </td>
              <td className="is-num" data-label="Outstanding">
                <span className={`num${blocked ? ' ac-bad' : p.owedKes ? '' : ' ac-mute'}`}>
                  {fmt.kes(p.owedKes)}
                </span>
              </td>
              <td className="is-num ar-cell-wide" data-label="Last payment">
                {p.lastPaymentAt ? (
                  <>
                    <span className="num">{fmt.kes(p.lastPaymentKes)}</span>{' '}
                    <span className="ac-mute">· {timeAgo(p.lastPaymentAt)}</span>
                  </>
                ) : (
                  <span className="ac-mute">None yet</span>
                )}
              </td>
              <td className="ac-go ar-cell-hide" aria-hidden="true">
                <Icon name="chevron" />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);

/* ---------------------------- Finance: settlements ---------------------------- */
const SETTLE_STATE: Record<string, [Tone, string]> = {
  success: ['on', 'Paid'],
  pending: ['warn', 'Pending'],
  failed: ['bad', 'Failed'],
  cancelled: ['off', 'Cancelled'],
};
const SETTLE_PAGE = 15;
const settleDate = new Intl.DateTimeFormat('en-KE', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: 'Africa/Nairobi',
});

export const AdminSettlementsList: React.FC<{
  payments: CommissionPayment[];
  providerName: (s: CommissionPayment) => string;
  onOpenProvider: (id: string) => void;
}> = ({ payments, providerName, onOpenProvider }) => {
  const [shown, setShown] = React.useState(SETTLE_PAGE);
  const sorted = React.useMemo(
    () => payments.slice().sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
    [payments],
  );
  const rest = sorted.length - shown;
  return (
    <>
      <div className="table-wrap ac-wrap">
        <table className="ac-table is-static ar-stack">
          <thead>
            <tr>
              <th scope="col">Provider</th>
              <th scope="col">Result</th>
              <th scope="col">Reference</th>
              <th scope="col">Date</th>
              <th scope="col" className="is-num">
                Amount
              </th>
            </tr>
          </thead>
          <tbody>
            {sorted.slice(0, shown).map((s) => {
              const [tone, label] = SETTLE_STATE[s.status] || ['off', s.status];
              return (
                <tr key={s.id} className={s.status === 'failed' ? 'is-failed' : undefined}>
                  <td className="ac-one ar-cell-main">
                    <a
                      className="ac-plain"
                      href={`/admin/providers/${s.providerId}`}
                      onClick={(ev) => {
                        ev.preventDefault();
                        onOpenProvider(s.providerId);
                      }}
                    >
                      {providerName(s)}
                    </a>
                  </td>
                  <td data-label="Result">
                    <Dot tone={tone}>{label}</Dot>
                  </td>
                  <td className="ac-ref" data-label="Reference">{s.mpesaReceipt || s.checkoutRequestId || '–'}</td>
                  <td className="ac-mute" data-label="Date">{settleDate.format(new Date(s.createdAt))}</td>
                  <td className={`is-num num${s.status === 'success' ? '' : ' ac-mute'}`} data-label="Amount">
                    {fmt.kes(s.amount)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rest > 0 && (
        <div className="ac-more">
          <span className="ac-mute">
            Showing {shown} of {sorted.length}
          </span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShown((n) => n + SETTLE_PAGE * 2)}
          >
            Show {Math.min(rest, SETTLE_PAGE * 2)} more
          </button>
          <button type="button" className="link" onClick={() => setShown(sorted.length)}>
            Show all
          </button>
        </div>
      )}
    </>
  );
};
