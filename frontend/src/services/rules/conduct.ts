import type { Errand, Urgency } from '../../types';

/**
 * Conduct rules shared with the backend (backend/src/services/conductService.ts).
 * The server sends startDueAt / startOverdue / cancelIsFree / handbackIsFree; these helpers are
 * the fallback for the in-browser test mode and for older rows.
 */
export const START_DEADLINE_MINUTES = { express: 20, standard: 30, scheduledAfterStart: 30 } as const;
export const FREE_HANDBACK_MINUTES = 10;
export const FREE_CANCEL_MINUTES = { express: 5, standard: 10 } as const;
export const SCHEDULED_FREE_BEFORE_START_HOURS = 2;
export const REPORT_REVIEW_HOURS = 48;
/** B: the customer's Get help button opens this long after the runner taps Start. */
export const HELP_AFTER_HOURS = 3;

/** B: when Get help opens for an in-progress errand, and whether it is open now. */
export function helpState(e: Errand, now = Date.now()): { at: Date | null; open: boolean } {
  if (e.status !== 'in_progress') return { at: null, open: false };
  const iso = e.helpAvailableAt ?? null;
  const from = e.startedAt ?? e.acceptedAt ?? null;
  const at = iso ? new Date(iso) : from ? new Date(new Date(from).getTime() + HELP_AFTER_HOURS * 3_600_000) : null;
  return { at, open: e.canGetHelp ?? (at !== null && now >= at.getTime()) };
}

const MIN = 60_000;
const HOUR = 3_600_000;

const t = (iso?: string | null) => (iso ? new Date(iso).getTime() : null);

export function startDueAt(urgency: Urgency, acceptedAt?: string | null, scheduledFor?: string | null): Date | null {
  const acc = t(acceptedAt);
  if (acc === null) return null;
  const start = t(scheduledFor);
  if (urgency === 'scheduled' && start !== null) {
    return new Date(start + START_DEADLINE_MINUTES.scheduledAfterStart * MIN);
  }
  return new Date(acc + (urgency === 'express' ? START_DEADLINE_MINUTES.express : START_DEADLINE_MINUTES.standard) * MIN);
}

export function isFreeHandback(e: Pick<Errand, 'urgency' | 'acceptedAt' | 'scheduledFor'>, now = Date.now()): boolean {
  const acc = t(e.acceptedAt);
  if (acc === null) return true;
  if (now <= acc + FREE_HANDBACK_MINUTES * MIN) return true;
  const start = t(e.scheduledFor);
  return e.urgency === 'scheduled' && start !== null && now <= start - SCHEDULED_FREE_BEFORE_START_HOURS * HOUR;
}

export function isFreeCancel(e: Pick<Errand, 'urgency' | 'acceptedAt' | 'scheduledFor'>, now = Date.now()): boolean {
  const acc = t(e.acceptedAt);
  if (acc === null) return true;
  if (e.urgency === 'scheduled') {
    const start = t(e.scheduledFor);
    return start === null || now <= start - SCHEDULED_FREE_BEFORE_START_HOURS * HOUR;
  }
  return now <= acc + (e.urgency === 'express' ? FREE_CANCEL_MINUTES.express : FREE_CANCEL_MINUTES.standard) * MIN;
}

/** Start deadline + whether it has passed, preferring what the server sent. */
export function startState(e: Errand, now = Date.now()): { due: Date | null; overdue: boolean } {
  if (e.status !== 'accepted') return { due: null, overdue: false };
  const due = e.startDueAt ? new Date(e.startDueAt) : startDueAt(e.urgency, e.acceptedAt, e.scheduledFor);
  return { due, overdue: e.startOverdue ?? (due !== null && now >= due.getTime()) };
}

export function cancelIsFree(e: Errand, now = Date.now()): boolean {
  if (e.status === 'pending') return true;
  if (typeof e.cancelIsFree === 'boolean') return e.cancelIsFree;
  return startState(e, now).overdue || isFreeCancel(e, now);
}

export function handbackIsFree(e: Errand, now = Date.now()): boolean {
  if (typeof e.handbackIsFree === 'boolean') return e.handbackIsFree;
  return isFreeHandback(e, now);
}

export const HANDBACK_REASONS = [
  { id: 'emergency', label: 'Emergency' },
  { id: 'cant_reach_customer', label: "Can't reach the customer" },
  { id: 'item_unavailable', label: 'Item not available' },
  { id: 'other', label: 'Other' },
] as const;

export const CANCEL_REASONS = [
  { id: 'changed_mind', label: "I don't need it anymore" },
  { id: 'found_another_way', label: 'I sorted it another way' },
  { id: 'wrong_details', label: 'I entered the wrong details' },
  { id: 'runner_unresponsive', label: "The runner isn't responding" },
  { id: 'other', label: 'Other' },
] as const;

export const CUSTOMER_REPORT_CATEGORIES = [
  { id: 'no_show', label: 'No-show' },
  { id: 'abusive', label: 'Abusive' },
  { id: 'unsafe_location', label: 'Unsafe location' },
  { id: 'refused_to_pay', label: 'Refused to pay' },
  { id: 'other', label: 'Other' },
] as const;

export type HandbackReason = (typeof HANDBACK_REASONS)[number]['id'];
export type CustomerReportCategory = (typeof CUSTOMER_REPORT_CATEGORIES)[number]['id'];

const ENDED_LABELS: Record<string, string> = {
  emergency: 'had an emergency',
  cant_reach_customer: "couldn't reach you",
  item_unavailable: 'found the item was not available',
  other: "can't do it",
  suspended: 'is no longer available',
};

/** Customer-facing line for an errand the runner or the team ended. */
export function endedLine(e: Errand): string | null {
  if (e.status !== 'cancelled' && e.status !== 'rejected') return null;
  const name = e.provider?.name?.split(' ')[0] ?? 'Your runner';
  if (e.endedBy === 'provider') return `${name} ${ENDED_LABELS[e.endedReason ?? 'other'] ?? "can't do it"} and handed this errand back.`;
  if (e.endedBy === 'admin' && e.endedReason === 'suspended') return `${name} is no longer available, so this errand was closed.`;
  if (e.endedReason === 'runner_late') return `You cancelled because ${name} hadn't started in time.`;
  if (e.endedReason === 'timed_out') return `${name} didn't reply in time.`;
  return null;
}

/** Friendly titles for bell notifications. */
export const NOTIFICATION_TITLES: Record<string, string> = {
  scheduled_reminder_24h: 'Scheduled errand tomorrow',
  scheduled_reminder_1h: 'Scheduled errand in 1 hour',
  request_rejected: 'Request declined',
  payment_settled: 'Payment received',
  payment_failed: "Payment didn't go through",
  verification_requested: 'Express verification request',
  errand_reported: 'New report',
  support_ticket_created: 'New support ticket',
  support_ticket_reply: 'Support reply',
  start_reminder: 'Time to start',
  start_overdue: "Runner hasn't started",
  errand_handed_back: 'Errand handed back',
  errand_cancelled: 'Errand cancelled',
  runner_unavailable: 'Runner unavailable',
  auto_offline: 'You are offline',
  commission_reminder: 'Commission reminder',
  conduct_warning: 'Account notice',
  conduct_review: 'Account to review',
  errand_help_requested: 'Customer asked for help',
  strike_added: 'Strike on your account',
  strike_removed: 'Strike removed',
  report_decided: 'Report decided',
};
