/** All business constants in one place. Same values as the frontend (src/data/constants.ts). */

export const COMMISSION_RATE = 0.1;
export const RATING_THRESHOLD = 4.0;
export const MIN_RATED_ERRANDS = 5;
export const EXPRESS_RESPONSE_MINUTES = 30;
export const STANDARD_RESPONSE_HOURS = 12;
export const AUTO_CONFIRM_GRACE_HOURS = 48;
export const REMINDER_HOURS = [24, 1] as const;
export const COMMISSION_BLOCK_THRESHOLD = 500; // KES
export const SCHEDULE_MIN_LEAD_HOURS = 1;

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
