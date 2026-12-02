import { Errand, ErrandLifecycleAction, ErrandStatus, Role } from '../../types';
import {
  AUTO_CONFIRM_GRACE_HOURS,
  EXPRESS_RESPONSE_MINUTES,
  STANDARD_RESPONSE_HOURS,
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
 * Checks if an errand is unresponsive computed at read time.
 * Status itself is not mutated until retry occurs.
 */
export function isErrandUnresponsive(
  errand: Errand,
  currentTime: Date,
): boolean {
  if (errand.status !== 'pending') return false;

  const createdTime = new Date(errand.createdAt).getTime();
  const elapsedMinutes = (currentTime.getTime() - createdTime) / (60 * 1000);

  if (errand.urgency === 'express') {
    return elapsedMinutes >= EXPRESS_RESPONSE_MINUTES;
  }
  return elapsedMinutes >= STANDARD_RESPONSE_HOURS * 60;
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

