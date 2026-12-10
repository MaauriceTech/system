import { useEffect, useRef, useState } from 'react';
import type { CommissionPayment } from '../types';
import { displayPhone } from '../utils/mpesaDisplay';
import './mpesaSim.css';

/** Shown on the prompt and the receipt so nobody mistakes the demo for a real charge. */
const SIM_BADGE = 'Sandbox simulation · no real money';

const PAYEE = 'NYERI ERRANDS CONNECT';
const ACCOUNT = 'COMMISSION';

function ksh(amount: number): string {
  return `Ksh${amount.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** M-Pesa SMS style date: 2/12/26 at 9:41 PM */
function smsWhen(iso: string | null): string {
  const d = iso ? new Date(iso) : new Date();
  const date = `${d.getDate()}/${d.getMonth() + 1}/${String(d.getFullYear()).slice(2)}`;
  const time = d.toLocaleTimeString('en-KE', { hour: 'numeric', minute: '2-digit', hour12: true });
  return `${date} at ${time.toUpperCase()}`;
}

/**
 * Imitates the Safaricom STK Push pop-up a phone shows. The PIN never leaves the browser:
 * any 4 digits work, and the provider is told not to use a real PIN.
 */
export function MpesaSimPrompt({
  amount,
  phone,
  safaricomNote,
  onSend,
  onCancel,
}: {
  amount: number;
  phone: string;
  /** Extra line under the phone, e.g. that the real sandbox prompt may also arrive. */
  safaricomNote?: string;
  onSend: () => Promise<void>;
  onCancel: () => Promise<void>;
}) {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState<'send' | 'cancel' | null>(null);
  const pinRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    pinRef.current?.focus();
  }, []);

  const ready = /^\d{4}$/.test(pin);

  const run = async (kind: 'send' | 'cancel') => {
    if (busy) return;
    setBusy(kind);
    try {
      await (kind === 'send' ? onSend() : onCancel());
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="mps" aria-label="M-Pesa prompt simulation">
      <p className="mps-badge">{SIM_BADGE}</p>
      <div className="mps-phone">
        <div className="mps-bar" aria-hidden="true">
          <span>Safaricom</span>
          <span>{phone ? displayPhone(phone) : ''}</span>
        </div>
        <form
          className="mps-pop"
          onSubmit={(ev) => {
            ev.preventDefault();
            if (ready) void run('send');
          }}
        >
          <p className="mps-head">
            <span className="mps-logo">M-PESA</span>
          </p>
          <p className="mps-msg">
            Do you want to pay <b>{ksh(amount)}</b> to <b>{PAYEE}</b>? Account no. {ACCOUNT}.
          </p>
          <label className="mps-pin-lab" htmlFor="mps-pin">
            Enter M-PESA PIN:
          </label>
          <input
            ref={pinRef}
            id="mps-pin"
            className="mps-pin"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            value={pin}
            disabled={busy !== null}
            aria-describedby="mps-pin-help"
            onChange={(ev) => setPin(ev.target.value.replace(/\D/g, '').slice(0, 4))}
          />
          <div className="mps-btns">
            <button
              type="button"
              className="mps-btn"
              disabled={busy !== null}
              onClick={() => void run('cancel')}
            >
              {busy === 'cancel' ? 'Cancelling…' : 'Cancel'}
            </button>
            <button type="submit" className="mps-btn mps-btn-ok" disabled={!ready || busy !== null}>
              {busy === 'send' ? 'Sending…' : 'Send'}
            </button>
          </div>
        </form>
      </div>
      <p id="mps-pin-help" className="mps-help">
        This is a simulation: type any 4 digits. <b>Never enter your real M-Pesa PIN here.</b>
      </p>
      {safaricomNote && <p className="mps-help">{safaricomNote}</p>}
    </section>
  );
}

/** Success screen with the M-Pesa confirmation SMS. */
export function MpesaReceipt({
  payment,
  balanceAfter,
  simulated,
  onDone,
}: {
  payment: CommissionPayment;
  balanceAfter: number;
  simulated: boolean;
  onDone: () => void;
}) {
  const doneRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    doneRef.current?.focus();
  }, []);
  const receipt = payment.mpesaReceipt || 'M-PESA';
  return (
    <section className="mpr" aria-labelledby="mpr-title" role="status">
      <div className="mpr-tick" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="28" height="28">
          <path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <h3 id="mpr-title">Payment successful</h3>
      <p className="mpr-amt num">KES {payment.amount.toLocaleString('en-KE')}</p>
      <dl className="mpr-rows">
        <div>
          <dt>M-Pesa receipt</dt>
          <dd className="num">{receipt}</dd>
        </div>
        <div>
          <dt>Paid to</dt>
          <dd>Nyeri Errands Connect</dd>
        </div>
        <div>
          <dt>Balance now</dt>
          <dd className="num">KES {Math.max(0, balanceAfter).toLocaleString('en-KE')}</dd>
        </div>
      </dl>
      <div className="mpr-sms" aria-label="M-Pesa confirmation message">
        <span className="mpr-sms-from">MPESA</span>
        <p>
          {receipt} Confirmed. {ksh(payment.amount)} sent to {PAYEE} for account {ACCOUNT} on{' '}
          {smsWhen(payment.completedAt)}.
        </p>
      </div>
      <p className="mpr-note">
        {balanceAfter <= 0
          ? 'Your balance is clear. You can go online and accept errands again.'
          : 'Payment recorded. Pay the rest to stay below the KES 500 limit.'}
      </p>
      {simulated && <p className="mps-badge">{SIM_BADGE}</p>}
      <div className="dlg-actions">
        <button ref={doneRef} type="button" className="btn btn-primary" onClick={onDone}>
          Done
        </button>
      </div>
    </section>
  );
}
