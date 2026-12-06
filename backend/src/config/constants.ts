/** All business constants in one place. Same values as the frontend (src/data/constants.ts). */

export const COMMISSION_RATE = 0.1;
export const RATING_THRESHOLD = 4.0;
export const MIN_RATED_ERRANDS = 5;
// Time a provider has to accept a request before it times out.
export const EXPRESS_RESPONSE_MINUTES = 15;
export const STANDARD_RESPONSE_MINUTES = 90; // 1 h 30 min
export const AUTO_CONFIRM_GRACE_HOURS = 48;
export const REMINDER_HOURS = [24, 1] as const;
export const COMMISSION_BLOCK_THRESHOLD = 500; // KES
// Customers can report a problem until this many days after the errand is confirmed.
export const REPORT_WINDOW_DAYS = 7;
// H: admins aim to review every report within 48 hours; older open reports are shown in red.
export const REPORT_REVIEW_HOURS = 48;

// ---- Conduct rules (fixes A, C, F, G, J) ----
// A: after accepting, the provider must tap Start within these limits.
export const START_DEADLINE_MINUTES = { express: 20, standard: 30, scheduledAfterStart: 30 } as const;
// C: a provider can hand an accepted errand back for free within 10 minutes of accepting,
// or until 2 hours before a Scheduled start. Later hand-backs are recorded.
export const FREE_HANDBACK_MINUTES = 10;
// C and G: Scheduled errands can be handed back / cancelled for free until this long before the start.
export const SCHEDULED_FREE_BEFORE_START_HOURS = 2;
// G: customers can cancel an accepted errand for free within these minutes of the runner accepting.
export const FREE_CANCEL_MINUTES = { express: 5, standard: 10 } as const;
// G: late cancels + upheld reports against a customer in the last 30 days.
export const CUSTOMER_LADDER = { windowDays: 30, warnAt: 2, expressBlockAt: 3, expressBlockDays: 14, reviewAt: 5 } as const;
// F: this many requests in a row timing out sets the provider offline (or 2 Express in a row).
export const MISSED_IN_A_ROW = 3;
export const MISSED_EXPRESS_IN_A_ROW = 2;
// J: commission reminder levels and how often the 400+ reminder repeats while unpaid.
export const COMMISSION_REMINDER_LEVELS = [250, 400, 500] as const;
export const COMMISSION_REMINDER_REPEAT_DAYS = 3;
// B (small): the customer can tap "Get help" this long after the runner taps Start.
export const HELP_AFTER_HOURS = 3;
// Scheduled errands must start at least 4 hours after booking: the provider gets the full 1 h 30 min
// to reply and the customer still has 2 h 30 min to find someone else. Anything sooner is Express.
export const SCHEDULE_MIN_LEAD_HOURS = 4;

export const SERVICE_TYPES = ['Shopping', 'Delivery', 'Document collection', 'Queueing'] as const;
export const AREAS = [
  'Nyeri CBD',
  'Karatina',
  'Ruringu',
  'Kamakwa',
  'Mukurweini',
  'Othaya',
] as const;

export type ServiceType = (typeof SERVICE_TYPES)[number];
export type Area = (typeof AREAS)[number];

// Price and fee bounds (whole KES)
export const MIN_PRICE = 50;
export const MAX_PRICE = 5000;
export const MAX_EXPRESS_FEE = 10000;

// Validation limits
export const NAME_MIN_LENGTH = 2;
export const NAME_MAX_LENGTH = 60;
export const PASSWORD_MIN_LENGTH = 8;
export const DESCRIPTION_MIN_LENGTH = 10;
export const DESCRIPTION_MAX_LENGTH = 500;
export const REPORT_MIN_LENGTH = 10;
export const REPORT_MAX_LENGTH = 500;
export const COMMENT_MAX_LENGTH = 300;
export const MESSAGE_MAX_LENGTH = 1000;
export const MAX_PROOF_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_PROOF_WIDTH = 1000; // pixels

export const TIMEZONE = 'Africa/Nairobi';
export const DEFAULT_LIST_LIMIT = 200;

// ---- Provider strikes (approved "warn first, punish later") ----
export const STRIKE_DAYS = 90; // a strike counts for 90 days
export const STRIKE_EXPRESS_OFF_AT = 2; // 2 active strikes: Express off
export const STRIKE_EXPRESS_OFF_DAYS = 30;
export const STRIKE_PAUSE_AT = 3; // 3 active strikes: hidden for 7 days + admin review
export const STRIKE_PAUSE_DAYS = 7;
