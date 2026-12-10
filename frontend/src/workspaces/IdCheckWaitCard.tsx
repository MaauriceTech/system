import React from 'react';
import type { IdCheckStatus } from '../types';
import { Icon, fmt } from './workspaceCore';

/** "8 Dec at 10:42 AM" */
function sentOn(iso: string | null): string | null {
  if (!iso) return null;
  const s = fmt.when(iso);
  return s === '-' ? null : s.replace(', ', ' at ');
}

/**
 * The only thing on a runner's dashboard until an admin approves their ID.
 * - pending: "Awaiting verification" with when it was sent.
 * - reupload: the admin's reason and a button to send the ID again.
 * - rejected: the admin's reason; only Support (an admin can reopen the check).
 */
export const IdCheckWaitCard: React.FC<{
  status: IdCheckStatus;
  submittedAt: string | null;
  reason: string | null;
  onSupport: () => void;
  onSendAgain: () => void;
}> = ({ status, submittedAt, reason, onSupport, onSendAgain }) => {
  if (status === 'reupload') {
    return (
      <div className="idwait">
        <section className="idwait-card" aria-labelledby="idwait-title">
          <div className="idwait-icon idwait-icon--warn" aria-hidden="true">
            <Icon name="alert" />
          </div>
          <h1 id="idwait-title">Please send your ID again</h1>
          {reason && <p className="idwait-reason">{reason}</p>}
          <p className="idwait-text">Fix this and send it again. Everything here unlocks once you're approved.</p>
          <div className="idwait-actions">
            <button type="button" className="btn btn-primary" onClick={onSendAgain}>
              Send ID again
            </button>
            <button type="button" className="btn" onClick={onSupport}>
              Contact support
            </button>
          </div>
        </section>
      </div>
    );
  }

  if (status === 'rejected') {
    return (
      <div className="idwait">
        <section className="idwait-card" aria-labelledby="idwait-title">
          <div className="idwait-icon idwait-icon--warn" aria-hidden="true">
            <Icon name="x" />
          </div>
          <h1 id="idwait-title">We couldn't accept your ID</h1>
          {reason && <p className="idwait-reason">{reason}</p>}
          <p className="idwait-text">
            You can't take errands with this account. If you think this is a mistake, contact support and we'll look at it
            again.
          </p>
          <div className="idwait-actions">
            <button type="button" className="btn btn-primary" onClick={onSupport}>
              Contact support
            </button>
          </div>
        </section>
      </div>
    );
  }

  if (status === 'none') {
    return (
      <div className="idwait">
        <section className="idwait-card" aria-labelledby="idwait-title">
          <div className="idwait-icon" aria-hidden="true">
            <Icon name="lock" />
          </div>
          <h1 id="idwait-title">Verify your ID</h1>
          <p className="idwait-text">Send your ID to start. Everything here unlocks once you're approved.</p>
          <div className="idwait-actions">
            <button type="button" className="btn btn-primary" onClick={onSendAgain}>
              Send my ID
            </button>
          </div>
        </section>
      </div>
    );
  }

  const when = sentOn(submittedAt);
  return (
    <div className="idwait">
      <section className="idwait-card" aria-labelledby="idwait-title">
        <div className="idwait-icon" aria-hidden="true">
          <Icon name="clock" />
        </div>
        <h1 id="idwait-title">Awaiting verification</h1>
        <p className="idwait-text">
          {when ? (
            <>
              Your ID was sent on <b>{when}</b>.{' '}
            </>
          ) : (
            'Your ID was sent. '
          )}
          Our team usually checks it within <b>24 hours</b>. Everything here unlocks as soon as you're approved, and
          we'll let you know.
        </p>
        <div className="idwait-actions">
          <button type="button" className="btn" onClick={onSupport}>
            Contact support
          </button>
        </div>
      </section>
    </div>
  );
};
