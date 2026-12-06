import { Area, ServiceType } from '../types';

export const COMMISSION_RATE = 0.1;
export const RATING_THRESHOLD = 4.0;
export const MIN_RATED_ERRANDS = 5;
// Time a provider has to accept a request before it times out (same as the backend).
export const EXPRESS_RESPONSE_MINUTES = 15;
export const STANDARD_RESPONSE_MINUTES = 90; // 1 h 30 min
// Scheduled errands must be booked at least this many hours ahead (anything sooner is Express).
export const SCHEDULE_MIN_LEAD_HOURS = 4;
export const AUTO_CONFIRM_GRACE_HOURS = 48;
export const REMINDER_HOURS: [number, number] = [24, 1];
export const COMMISSION_BLOCK_THRESHOLD = 500; // KES

export const SERVICE_TYPES: readonly ServiceType[] = [
  'Shopping',
  'Delivery',
  'Document collection',
  'Queueing',
] as const;

export const AREAS: readonly Area[] = [
  'Nyeri CBD',
  'Karatina',
  'Ruringu',
  'Kamakwa',
  'Mukurweini',
  'Othaya',
] as const;

// Price & fee bounds
export const MIN_PRICE = 50;
export const MAX_PRICE = 5000;
export const MAX_EXPRESS_FEE = 10000;

// Validation boundaries
export const NAME_MIN_LENGTH = 2;
export const NAME_MAX_LENGTH = 60;
export const PASSWORD_MIN_LENGTH = 8;
export const DESCRIPTION_MIN_LENGTH = 10;
export const DESCRIPTION_MAX_LENGTH = 500;
export const REPORT_MIN_LENGTH = 10;
export const REPORT_MAX_LENGTH = 500;
export const COMMENT_MAX_LENGTH = 300;
export const MESSAGE_MAX_LENGTH = 1000;
export const MAX_PROOF_BYTES = 2 * 1024 * 1024; // 2MB
export const MAX_PROOF_WIDTH = 1000; // px

// State & System
export const LOCAL_STORAGE_KEY = 'nec_state_v1';
export const TIMEZONE = 'Africa/Nairobi';
export const CURRENCY = 'KES';

