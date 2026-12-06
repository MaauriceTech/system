import type { Report } from '../types';
import { CUSTOMER_REPORT_CATEGORIES } from '../services/rules/conduct';

/** Every incident report should be decided within 48 hours (server: REPORT_REVIEW_HOURS). */
export const REPORT_REVIEW_HOURS = 48;

export const reportDueMs = (r: Report): number =>
  r.reviewDueAt ? Date.parse(r.reviewDueAt) : Date.parse(r.createdAt) + REPORT_REVIEW_HOURS * 3_600_000;

export const isReportLate = (r: Report, now = Date.now()): boolean => r.status === 'open' && now > reportDueMs(r);

export const categoryLabel = (id?: string | null): string | null => {
  if (!id) return null;
  const hit = CUSTOMER_REPORT_CATEGORIES.find((c) => c.id === id);
  return hit ? hit.label : id.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
};

/**
 * A short title for a row. Runner reports carry a category ("Refused to pay");
 * customer reports only have the statement, so its first sentence is used.
 */
export const reportTitle = (r: Report): string => {
  const cat = categoryLabel(r.category);
  if (cat) return cat;
  const text = (r.reason || '').trim().replace(/\s+/g, ' ');
  const first = text.split(/(?<=[.!?])\s/)[0] || text;
  return first.length > 64 ? `${first.slice(0, 61).trimEnd()}…` : first || 'Incident report';
};

/** Who the report is about: the runner (customer reports) or the customer (runner reports). */
export const reportAboutName = (r: Report): string =>
  r.againstRole === 'customer' ? r.customer?.name || 'Customer' : r.provider?.name || 'Runner';

export const firstName = (name: string): string => name.trim().split(/\s+/)[0] || name;

/** Words the person who filed the report sees. They learn the outcome, never the penalty. */
export const REPORTER_STATUS: Record<Report['status'], { label: string; tone: 'warn' | 'done' | 'off' }> = {
  open: { label: 'Being reviewed', tone: 'warn' },
  upheld: { label: 'Action taken', tone: 'done' },
  dismissed: { label: 'No action', tone: 'off' },
};

export const SEVERITY_TEXT: Record<'minor' | 'standard' | 'severe', string> = {
  minor: 'Minor: warning, no strike',
  standard: 'Standard: 1 strike',
  severe: 'Severe: suspended',
};

/** "3 h", "1 d 4 h", "25 min". */
export const spanText = (ms: number): string => {
  const mins = Math.max(1, Math.round(ms / 60_000));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  if (h < 24) return `${h} h`;
  const d = Math.floor(h / 24);
  const rh = h % 24;
  return rh ? `${d} d ${rh} h` : `${d} d`;
};
