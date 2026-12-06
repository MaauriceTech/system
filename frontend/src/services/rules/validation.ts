import {
  SCHEDULE_MIN_LEAD_HOURS,
  NAME_MIN_LENGTH,
  NAME_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  DESCRIPTION_MIN_LENGTH,
  DESCRIPTION_MAX_LENGTH,
  MIN_PRICE,
  MAX_PRICE,
  MAX_EXPRESS_FEE,
  REPORT_MIN_LENGTH,
  REPORT_MAX_LENGTH,
  COMMENT_MAX_LENGTH,
  MESSAGE_MAX_LENGTH,
} from '../../data/constants';
import { clock } from '../clock';

/**
 * Normalizes a Kenyan phone number to +254xxxxxxxxx format
 * Accepts: 07xxxxxxxx, 01xxxxxxxx, +2547xxxxxxxx, +2541xxxxxxxx, 2547xxxxxxxx, 2541xxxxxxxx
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

export function validateRegistration(input: {
  name: string;
  email: string;
  phone?: string;
  password?: string;
  role: 'customer' | 'provider';
}): Record<string, string> {
  const errors: Record<string, string> = {};

  if (!input.name || input.name.trim().length < NAME_MIN_LENGTH || input.name.trim().length > NAME_MAX_LENGTH) {
    errors.name = `Name must be between ${NAME_MIN_LENGTH} and ${NAME_MAX_LENGTH} characters.`;
  }

  if (!input.email || !isValidEmail(input.email)) {
    errors.email = 'Please provide a valid email address.';
  }

  if (input.password !== undefined && input.password.length < PASSWORD_MIN_LENGTH) {
    errors.password = `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
  }

  if (input.role === 'provider') {
    if (!input.phone) {
      errors.phone = 'Kenyan phone number is required for providers.';
    } else if (!normalizeKenyanPhone(input.phone)) {
      errors.phone = 'Must be a valid Kenyan mobile number (e.g. 0712345678 or +254712345678).';
    }
  } else if (input.phone && !normalizeKenyanPhone(input.phone)) {
    errors.phone = 'Must be a valid Kenyan mobile number if provided.';
  }

  return errors;
}

export function validateListing(input: {
  price: number;
  expressFee: number | null;
}): Record<string, string> {
  const errors: Record<string, string> = {};

  if (isNaN(input.price) || input.price < MIN_PRICE || input.price > MAX_PRICE) {
    errors.price = `Price must be between KES ${MIN_PRICE} and KES ${MAX_PRICE}.`;
  }

  if (input.expressFee !== null) {
    if (isNaN(input.expressFee)) {
      errors.expressFee = 'Express fee must be a valid number.';
    } else if (input.expressFee < input.price) {
      errors.expressFee = 'Express fee cannot be lower than standard price.';
    } else if (input.expressFee > MAX_EXPRESS_FEE) {
      errors.expressFee = `Express fee cannot exceed KES ${MAX_EXPRESS_FEE}.`;
    }
  }

  return errors;
}

export function validateErrandForm(input: {
  description: string;
  urgency: 'standard' | 'scheduled' | 'express';
  scheduledFor?: string | null;
}): Record<string, string> {
  const errors: Record<string, string> = {};

  const descTrimmed = input.description ? input.description.trim() : '';
  if (descTrimmed.length < DESCRIPTION_MIN_LENGTH || descTrimmed.length > DESCRIPTION_MAX_LENGTH) {
    errors.description = `Description must be between ${DESCRIPTION_MIN_LENGTH} and ${DESCRIPTION_MAX_LENGTH} characters.`;
  }

  if (input.urgency === 'scheduled') {
    if (!input.scheduledFor) {
      errors.scheduledFor = 'Scheduled errand requires a future date and time.';
    } else {
      const targetTime = new Date(input.scheduledFor).getTime();
      const nowTime = clock.now().getTime();
      const minFutureTime = nowTime + SCHEDULE_MIN_LEAD_HOURS * 60 * 60 * 1000; // at least 4 hours ahead
      if (isNaN(targetTime) || targetTime < minFutureTime) {
        errors.scheduledFor = 'Scheduled errands must be booked at least 4 hours ahead. Need it sooner? Choose Express.';
      }
    }
  }

  return errors;
}

export function validateRating(score: number, comment?: string | null): Record<string, string> {
  const errors: Record<string, string> = {};
  if (![1, 2, 3, 4, 5].includes(score)) {
    errors.score = 'Rating score must be an integer from 1 to 5.';
  }
  if (comment && comment.trim().length > COMMENT_MAX_LENGTH) {
    errors.comment = `Comment cannot exceed ${COMMENT_MAX_LENGTH} characters.`;
  }
  return errors;
}

export function validateReport(reason: string): Record<string, string> {
  const errors: Record<string, string> = {};
  const trimmed = reason ? reason.trim() : '';
  if (trimmed.length < REPORT_MIN_LENGTH || trimmed.length > REPORT_MAX_LENGTH) {
    errors.reason = `Report reason must be between ${REPORT_MIN_LENGTH} and ${REPORT_MAX_LENGTH} characters.`;
  }
  return errors;
}

export function validateChatMessage(text: string): Record<string, string> {
  const errors: Record<string, string> = {};
  const trimmed = text ? text.trim() : '';
  if (trimmed.length < 1 || trimmed.length > MESSAGE_MAX_LENGTH) {
    errors.text = `Message must be between 1 and ${MESSAGE_MAX_LENGTH} characters.`;
  }
  return errors;
}

