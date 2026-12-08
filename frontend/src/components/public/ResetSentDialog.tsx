import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import './resetSentDialog.css';

/**
 * "Password Reset" confirmation window shown after a reset link is requested.
 * Theme-coloured card, tick, short message and a Close button (Esc, the Close button
 * or a click on the dimmed background all close it; focus stays inside while open).
 */
export const ResetSentDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const prevFocus = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'Tab') {
        // Only one focusable control: keep focus on Close.
        e.preventDefault();
        closeRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      prevFocus?.focus?.();
    };
  }, [onClose]);

  return createPortal(
    <div className="reset-sent-layer" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="reset-sent-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="reset-sent-title"
        aria-describedby="reset-sent-text"
      >
        <span className="reset-sent-tick" aria-hidden="true">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </span>
        <h2 id="reset-sent-title" className="reset-sent-title">
          <span>Password</span> Reset
        </h2>
        <p id="reset-sent-text" className="reset-sent-text">
          Your request for a password reset has been received. Kindly check your email for further instructions.
        </p>
        <button ref={closeRef} type="button" className="reset-sent-close" onClick={onClose}>
          Close
        </button>
      </div>
    </div>,
    document.body,
  );
};
