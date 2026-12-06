import { Errand, ErrandLifecycleAction, ErrandStatus, Role } from '../../types';
import {
  AUTO_CONFIRM_GRACE_HOURS,
  EXPRESS_RESPONSE_MINUTES,
  STANDARD_RESPONSE_MINUTES,
} from '../../data/constants';

export function evaluateLifecycleTransition(
  currentStatus: ErrandStatus,
  action: ErrandLifecycleAction,
  role: Role,
): { allowed: boolean; nextStatus?: ErrandStatus; reason?: string } {
  const transitions: Record<
    ErrandLifecycleAction,
    { from: ErrandStatus[]; to: ErrandStatus; role: Role }
  > = {
    accept: { from: ['pending'], to: 'accepted', role: 'provider' },
    reject: { from: ['pending'], to: 'rejected', role: 'provider' },
    start: { from: ['accepted'], to: 'in_progress', role: 'provider' },
    complete: { from: ['in_progress'], to: 'completed', role: 'provider' },
    confirm: { from: ['completed'], to: 'confirmed', role: 'customer' },
    cancel: { from: ['pending', 'accepted'], to: 'cancelled', role: 'customer' },
    handback: { from: ['accepted'], to: 'cancelled', role: 'provider' },
  };

  const rule = transitions[action];
  if (!rule) {
    return { allowed: false, reason: 'Unknown action' };
  }

  if (role !== rule.role) {
    return {
      allowed: false,
      reason: `Action '${action}' can only be performed by a ${rule.role}.`,
    };
  }

  if (!rule.from.includes(currentStatus)) {
    return {
      allowed: false,
      reason: `Cannot transition from '${currentStatus}' with action '${action}'.`,
    };
  }

  return { allowed: true, nextStatus: rule.to };
}

/**
 * When a pending request times out (ms since epoch). Same rule as the backend:
 * Express 15 min; Standard and Scheduled 1 h 30 min (Scheduled is booked at least 4 h ahead).
 */
export function requestDueMs(errand: Pick<Errand, 'createdAt' | 'urgency'>): number {
  return (
    new Date(errand.createdAt).getTime() +
    (errand.urgency === 'express'
      ? EXPRESS_RESPONSE_MINUTES * 60_000
      : STANDARD_RESPONSE_MINUTES * 60_000)
  );
}

/** Short words for how long a runner has to reply, e.g. in the "request sent" toast. */
export function replyWindowLabel(urgency: string): string {
  if (urgency === 'express') return `${EXPRESS_RESPONSE_MINUTES} minutes`;
  return '1 hour 30 minutes';
}

/**
 * Checks if an errand is unresponsive computed at read time.
 * Status itself is not mutated until retry occurs.
 */
export function isErrandUnresponsive(
  errand: Errand,
  currentTime: Date,
): boolean {
  if (errand.status !== 'pending') return false;

  return currentTime.getTime() >= requestDueMs(errand);
}

/**
 * Checks if a completed errand should be lazily auto-confirmed.
 * Returns true if completedAt + AUTO_CONFIRM_GRACE_HOURS (48h) <= currentTime
 */
export function shouldAutoConfirm(errand: Errand, currentTime: Date): boolean {
  if (errand.status !== 'completed' || !errand.completedAt) {
    return false;
  }

  const completedTime = new Date(errand.completedAt).getTime();
  const elapsedHours = (currentTime.getTime() - completedTime) / (60 * 60 * 1000);

  return elapsedHours >= AUTO_CONFIRM_GRACE_HOURS;
}

