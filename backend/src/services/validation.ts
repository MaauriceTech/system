import { z } from 'zod';
import {
  AREAS,
  COMMENT_MAX_LENGTH,
  DEFAULT_LIST_LIMIT,
  DESCRIPTION_MAX_LENGTH,
  DESCRIPTION_MIN_LENGTH,
  MAX_EXPRESS_FEE,
  MAX_PRICE,
  MESSAGE_MAX_LENGTH,
  MIN_PRICE,
  NAME_MAX_LENGTH,
  NAME_MIN_LENGTH,
  PASSWORD_MIN_LENGTH,
  REPORT_MAX_LENGTH,
  REPORT_MIN_LENGTH,
  SCHEDULE_MIN_LEAD_HOURS,
  SERVICE_TYPES,
  type Area,
  type ServiceType,
} from '../config/constants.js';
import { clock } from '../lib/clock.js';
import { AppError, parseInput } from '../lib/errors.js';

/**
 * Normalizes a Kenyan phone number to +254xxxxxxxxx format (9 digits after +254).
 * Accepts: 07xxxxxxxx, 01xxxxxxxx, +2547xxxxxxxx, +2541xxxxxxxx, 2547xxxxxxxx, 2541xxxxxxxx.
 * Matches frontend src/services/rules/validation.ts.
 */
export function normalizeKenyanPhone(phone: string): string | null {
  const cleaned = phone.replace(/[\s\-()]/g, '');
  if (/^0[71]\d{8}$/.test(cleaned)) {
    return `+254${cleaned.substring(1)}`;
  }
  if (/^254[71]\d{8}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  if (/^\+254[71]\d{8}$/.test(cleaned)) {
    return cleaned;
  }
  return null;
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

const rawRegisterSchema = z.object({
  name: z.string({ error: 'Name is required.' }),
  email: z.string({ error: 'Email is required.' }),
  phone: z.string().optional().nullable(),
  password: z.string({ error: 'Password is required.' }),
  role: z.enum(['customer', 'provider'], {
    error: 'Role must be customer or provider.',
  }),
});

export interface ValidatedRegisterInput {
  name: string;
  email: string;
  phone: string | null;
  password: string;
  role: 'customer' | 'provider';
}

/**
 * Validates and normalizes registration input, collecting all field errors at once
 * to match the frontend's validateRegistration behavior.
 */
export function validateRegisterInput(raw: unknown): ValidatedRegisterInput {
  const parsed = rawRegisterSchema.safeParse(raw);
  const fields: Record<string, string> = {};

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = issue.path.join('.') || 'body';
      if (!(key in fields)) fields[key] = issue.message;
    }
    throw new AppError('VALIDATION_FAILED', 'Registration validation failed.', fields);
  }

  const { name, email, phone, password, role } = parsed.data;
  const trimmedName = name.trim();
  if (trimmedName.length < NAME_MIN_LENGTH || trimmedName.length > NAME_MAX_LENGTH) {
    fields.name = `Name must be between ${NAME_MIN_LENGTH} and ${NAME_MAX_LENGTH} characters.`;
  }

  const trimmedEmail = email.trim().toLowerCase();
  if (!trimmedEmail || !isValidEmail(trimmedEmail)) {
    fields.email = 'Please provide a valid email address.';
  }

  if (password.length < PASSWORD_MIN_LENGTH) {
    fields.password = `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
  }

  let normalizedPhone: string | null = null;
  const rawPhone = phone?.trim() ?? '';

  if (role === 'provider') {
    if (!rawPhone) {
      fields.phone = 'Kenyan phone number is required for providers.';
    } else {
      normalizedPhone = normalizeKenyanPhone(rawPhone);
      if (!normalizedPhone) {
        fields.phone = 'Must be a valid Kenyan mobile number (e.g. 0712345678 or +254712345678).';
      }
    }
  } else if (rawPhone) {
    normalizedPhone = normalizeKenyanPhone(rawPhone);
    if (!normalizedPhone) {
      fields.phone = 'Must be a valid Kenyan mobile number if provided.';
    }
  }

  if (Object.keys(fields).length > 0) {
    throw new AppError('VALIDATION_FAILED', 'Registration validation failed.', fields);
  }

  return {
    name: trimmedName,
    email: trimmedEmail,
    phone: normalizedPhone,
    password,
    role,
  };
}

export const loginSchema = z.object({
  email: z
    .string({ error: 'Email is required.' })
    .trim()
    .min(1, 'Email is required.')
    .transform((v) => v.toLowerCase()),
  password: z.string({ error: 'Password is required.' }).min(1, 'Password is required.'),
});

export const refreshSchema = z.object({
  refreshToken: z
    .string({ error: 'Refresh token is required.' })
    .trim()
    .min(1, 'Refresh token is required.'),
});

export const emailOnlySchema = z.object({
  email: z
    .string({ error: 'Please provide a valid email address.' })
    .trim()
    .toLowerCase()
    .refine(isValidEmail, 'Please provide a valid email address.'),
});

export interface ValidatedResetPasswordInput {
  password: string;
  accessToken?: string;
  tokenHash?: string;
}

export function validateEmailOnlyInput(raw: unknown): { email: string } {
  return parseInput(emailOnlySchema, raw);
}

export function validateResetPasswordInput(raw: unknown): ValidatedResetPasswordInput {
  const fields: Record<string, string> = {};
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const password = typeof obj.password === 'string' ? obj.password : '';
  const accessToken =
    typeof obj.accessToken === 'string' && obj.accessToken.trim() ? obj.accessToken.trim() : undefined;
  const tokenHash =
    typeof obj.tokenHash === 'string' && obj.tokenHash.trim() ? obj.tokenHash.trim() : undefined;

  if (password.length < PASSWORD_MIN_LENGTH) {
    fields.password = `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  if (!accessToken && !tokenHash) {
    fields.token = 'Invalid or missing password reset token.';
  }

  if (Object.keys(fields).length > 0) {
    const firstMsg = fields.token || fields.password || 'Invalid password reset request.';
    throw new AppError('VALIDATION_FAILED', firstMsg, fields);
  }

  return { password, accessToken, tokenHash };
}

export const setUserStatusSchema = z.object({
  status: z.enum(['active', 'suspended'], {
    error: 'Status must be active or suspended.',
  }),
});

export function validateLoginInput(raw: unknown): z.infer<typeof loginSchema> {
  return parseInput(loginSchema, raw);
}

export function validateRefreshInput(raw: unknown): z.infer<typeof refreshSchema> {
  return parseInput(refreshSchema, raw);
}

export function validateSetUserStatusInput(raw: unknown): z.infer<typeof setUserStatusSchema> {
  return parseInput(setUserStatusSchema, raw);
}

const rawListingSchema = z.object({
  serviceType: z.enum(SERVICE_TYPES, {
    error: 'Please select a valid service type.',
  }),
  area: z.enum(AREAS, {
    error: 'Please select a valid operating area.',
  }),
  price: z.number({ error: 'Price must be a whole number.' }).int('Price must be a whole number.'),
  expressFee: z
    .number({ error: 'Express fee must be a valid whole number.' })
    .int('Express fee must be a whole number.')
    .nullable()
    .optional(),
  isAvailable: z.boolean({ error: 'isAvailable must be a boolean.' }).optional().default(true),
});

export interface ValidatedListingInput {
  serviceType: ServiceType;
  area: Area;
  price: number;
  expressFee: number | null;
  isAvailable: boolean;
}

/**
 * Validates provider listing input.
 * Price: whole shillings 50..5000.
 * Express fee: null or whole shillings >= price and <= 10000.
 * Unknown fields (such as expressEligible or adminVerified) are stripped.
 */
export function validateListingInput(raw: unknown): ValidatedListingInput {
  const parsed = rawListingSchema.safeParse(raw);
  const fields: Record<string, string> = {};

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = issue.path.join('.') || 'body';
      if (!(key in fields)) fields[key] = issue.message;
    }
    throw new AppError('VALIDATION_FAILED', 'Listing validation failed.', fields);
  }

  const { serviceType, area, price, expressFee, isAvailable } = parsed.data;

  if (price < MIN_PRICE || price > MAX_PRICE) {
    fields.price = `Price must be between KES ${MIN_PRICE} and KES ${MAX_PRICE}.`;
  }

  const normalizedExpressFee = expressFee ?? null;
  if (normalizedExpressFee !== null) {
    if (normalizedExpressFee < price) {
      fields.expressFee = 'Express fee cannot be lower than standard price.';
    } else if (normalizedExpressFee > MAX_EXPRESS_FEE) {
      fields.expressFee = `Express fee cannot exceed KES ${MAX_EXPRESS_FEE}.`;
    }
  }

  if (Object.keys(fields).length > 0) {
    throw new AppError('VALIDATION_FAILED', 'Listing validation failed.', fields);
  }

  return {
    serviceType,
    area,
    price,
    expressFee: normalizedExpressFee,
    isAvailable,
  };
}

export const availabilitySchema = z.object({
  isAvailable: z.boolean({ error: 'isAvailable must be a boolean.' }),
});

export const expressToggleSchema = z.object({
  acceptsExpress: z.boolean({ error: 'acceptsExpress must be a boolean.' }),
});

export function validateAvailabilityInput(raw: unknown): z.infer<typeof availabilitySchema> {
  return parseInput(availabilitySchema, raw);
}

export function validateExpressToggleInput(raw: unknown): z.infer<typeof expressToggleSchema> {
  return parseInput(expressToggleSchema, raw);
}

const providerFiltersSchema = z.object({
  serviceType: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() !== '' ? v.trim() : undefined))
    .pipe(z.enum(SERVICE_TYPES, { error: 'Invalid service type filter.' }).optional()),
  area: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() !== '' ? v.trim() : undefined))
    .pipe(z.enum(AREAS, { error: 'Invalid area filter.' }).optional()),
  limit: z.coerce.number().int().min(1).max(1000).optional(),
});

export interface ValidatedProviderFilters {
  serviceType?: ServiceType;
  area?: Area;
  limit: number;
}

export function validateProviderFilters(raw: unknown): ValidatedProviderFilters {
  const parsed = parseInput(providerFiltersSchema, raw ?? {});
  return {
    serviceType: parsed.serviceType,
    area: parsed.area,
    limit: parsed.limit ?? DEFAULT_LIST_LIMIT,
  };
}

const rawMatchProvidersSchema = z.object({
  serviceType: z.enum(SERVICE_TYPES, { error: 'Please select a valid service type.' }),
  area: z.enum(AREAS, { error: 'Please select a valid operating area.' }),
  urgency: z.enum(['standard', 'scheduled', 'express'], {
    error: 'Urgency must be standard, scheduled or express.',
  }),
  scheduledFor: z.string().nullable().optional(),
  retryOf: z.string().uuid('retryOf must be a valid UUID.').nullable().optional(),
});

export interface ValidatedMatchInput {
  serviceType: ServiceType;
  area: Area;
  urgency: 'standard' | 'scheduled' | 'express';
  scheduledFor: string | null;
  retryOf: string | null;
}

export function validateMatchProvidersInput(raw: unknown): ValidatedMatchInput {
  const data = parseInput(rawMatchProvidersSchema, raw);
  const fields: Record<string, string> = {};

  const scheduledFor =
    data.scheduledFor && data.scheduledFor.trim() !== '' ? data.scheduledFor.trim() : null;

  if (data.urgency === 'scheduled' && scheduledFor !== null) {
    const targetTime = new Date(scheduledFor).getTime();
    const minFutureTime = clock.now().getTime() + SCHEDULE_MIN_LEAD_HOURS * 60 * 60 * 1000;
    if (Number.isNaN(targetTime) || targetTime < minFutureTime) {
      fields.scheduledFor = 'Scheduled errands must be booked at least 4 hours ahead. Need it sooner? Choose Express.';
    }
  } else if (data.urgency !== 'scheduled' && scheduledFor !== null) {
    fields.scheduledFor = 'scheduledFor is only allowed for scheduled errands.';
  }

  if (Object.keys(fields).length > 0) {
    throw new AppError('VALIDATION_FAILED', 'Match validation failed.', fields);
  }

  return {
    serviceType: data.serviceType,
    area: data.area,
    urgency: data.urgency,
    scheduledFor,
    retryOf: data.retryOf ?? null,
  };
}

const rawCreateErrandSchema = z.object({
  providerId: z
    .string({ error: 'providerId is required.' })
    .uuid('providerId must be a valid UUID.'),
  serviceType: z.enum(SERVICE_TYPES, { error: 'Please select a valid service type.' }),
  area: z.enum(AREAS, { error: 'Please select a valid operating area.' }),
  urgency: z.enum(['standard', 'scheduled', 'express'], {
    error: 'Urgency must be standard, scheduled or express.',
  }),
  scheduledFor: z.string().nullable().optional(),
  description: z.string({ error: 'Description is required.' }),
  retryOf: z.string().uuid('retryOf must be a valid UUID.').nullable().optional(),
});

export interface ValidatedCreateErrandInput {
  providerId: string;
  serviceType: ServiceType;
  area: Area;
  urgency: 'standard' | 'scheduled' | 'express';
  scheduledFor: string | null;
  description: string;
  retryOf: string | null;
}

export function validateCreateErrandInput(raw: unknown): ValidatedCreateErrandInput {
  const parsed = rawCreateErrandSchema.safeParse(raw);
  const fields: Record<string, string> = {};

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = issue.path.join('.') || 'body';
      if (!(key in fields)) fields[key] = issue.message;
    }
    throw new AppError('VALIDATION_FAILED', 'Errand validation failed.', fields);
  }

  const data = parsed.data;
  const trimmedDesc = data.description.trim();
  if (trimmedDesc.length < DESCRIPTION_MIN_LENGTH || trimmedDesc.length > DESCRIPTION_MAX_LENGTH) {
    fields.description = `Description must be between ${DESCRIPTION_MIN_LENGTH} and ${DESCRIPTION_MAX_LENGTH} characters.`;
  }

  const rawScheduled =
    data.scheduledFor && data.scheduledFor.trim() !== '' ? data.scheduledFor.trim() : null;
  let normalizedScheduledFor: string | null = null;

  if (data.urgency === 'scheduled') {
    if (!rawScheduled) {
      fields.scheduledFor = 'Scheduled errand requires a future date and time.';
    } else {
      const targetTime = new Date(rawScheduled).getTime();
      const minFutureTime = clock.now().getTime() + SCHEDULE_MIN_LEAD_HOURS * 60 * 60 * 1000;
      if (Number.isNaN(targetTime) || targetTime < minFutureTime) {
        fields.scheduledFor = 'Scheduled errands must be booked at least 4 hours ahead. Need it sooner? Choose Express.';
      } else {
        normalizedScheduledFor = new Date(targetTime).toISOString();
      }
    }
  } else if (rawScheduled !== null) {
    fields.scheduledFor = 'scheduledFor must be null for non-scheduled errands.';
  }

  if (Object.keys(fields).length > 0) {
    throw new AppError('VALIDATION_FAILED', 'Errand validation failed.', fields);
  }

  return {
    providerId: data.providerId,
    serviceType: data.serviceType,
    area: data.area,
    urgency: data.urgency,
    scheduledFor: normalizedScheduledFor,
    description: trimmedDesc,
    retryOf: data.retryOf ?? null,
  };
}

export const ERRAND_ACTIONS = [
  'accept',
  'reject',
  'start',
  'complete',
  'confirm',
  'cancel',
  'handback',
] as const;

export type ErrandAction = (typeof ERRAND_ACTIONS)[number];

export const HANDBACK_REASONS = ['emergency', 'cant_reach_customer', 'item_unavailable', 'other'] as const;

export const updateErrandStatusSchema = z.object({
  action: z.enum(ERRAND_ACTIONS, {
    error: 'Action must be accept, reject, start, complete, confirm, cancel or handback.',
  }),
  // handback: why the provider is giving the errand back. cancel: why a late cancel happens.
  reason: z.string().trim().min(2, 'Please choose a reason.').max(60).optional(),
  note: z.string().trim().max(200, 'Keep the note under 200 characters.').optional(),
});

export function validateUpdateErrandStatusInput(
  raw: unknown,
): z.infer<typeof updateErrandStatusSchema> {
  return parseInput(updateErrandStatusSchema, raw);
}

export const sendMessageSchema = z.object({
  text: z
    .string({ error: 'Message text is required.' })
    .trim()
    .min(1, 'Message cannot be empty.')
    .max(MESSAGE_MAX_LENGTH, `Message cannot exceed ${MESSAGE_MAX_LENGTH} characters.`),
});

export function validateSendMessageInput(raw: unknown): z.infer<typeof sendMessageSchema> {
  return parseInput(sendMessageSchema, raw);
}

const rawRatingSchema = z.object({
  score: z
    .number({ error: 'Score must be a whole number from 1 to 5.' })
    .int('Score must be a whole number from 1 to 5.')
    .min(1, 'Score must be between 1 and 5.')
    .max(5, 'Score must be between 1 and 5.'),
  comment: z
    .string({ error: 'Comment must be a string.' })
    .trim()
    .max(COMMENT_MAX_LENGTH, `Comment cannot exceed ${COMMENT_MAX_LENGTH} characters.`)
    .nullable()
    .optional(),
});

export interface ValidatedRatingInput {
  score: 1 | 2 | 3 | 4 | 5;
  comment: string | null;
}

export function validateSubmitRatingInput(raw: unknown): ValidatedRatingInput {
  const data = parseInput(rawRatingSchema, raw);
  return {
    score: data.score as 1 | 2 | 3 | 4 | 5,
    comment: data.comment && data.comment.length > 0 ? data.comment : null,
  };
}

export const CUSTOMER_REPORT_CATEGORIES = [
  'no_show',
  'abusive',
  'unsafe_location',
  'refused_to_pay',
  'other',
] as const;

export const reportErrandSchema = z.object({
  // Required when a provider reports a customer (fix H).
  category: z.enum(CUSTOMER_REPORT_CATEGORIES).optional(),
  reason: z
    .string({ error: 'Report reason is required.' })
    .trim()
    .min(REPORT_MIN_LENGTH, `Report reason must be at least ${REPORT_MIN_LENGTH} characters.`)
    .max(REPORT_MAX_LENGTH, `Report reason cannot exceed ${REPORT_MAX_LENGTH} characters.`),
});

export function validateReportErrandInput(raw: unknown): z.infer<typeof reportErrandSchema> {
  return parseInput(reportErrandSchema, raw);
}

export const reviewReportSchema = z.object({
  decision: z.enum(['uphold', 'dismiss'], {
    error: 'Decision must be uphold or dismiss.',
  }),
  // Upholding a report about a provider: minor = warning, standard = 1 strike, severe = suspend.
  severity: z.enum(['minor', 'standard', 'severe']).optional(),
});

export function validateReviewReportInput(raw: unknown): z.infer<typeof reviewReportSchema> {
  return parseInput(reviewReportSchema, raw);
}

export const reviewVerificationSchema = z.object({
  decision: z.enum(['approve', 'decline'], {
    error: 'Decision must be approve or decline.',
  }),
});

export function validateReviewVerificationInput(
  raw: unknown,
): z.infer<typeof reviewVerificationSchema> {
  return parseInput(reviewVerificationSchema, raw);
}
