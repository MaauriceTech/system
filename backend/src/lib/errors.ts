import { ZodError, type ZodType } from 'zod';

/** Every error code the API can return, with its HTTP status (SPEC Section 4). */
export const ERROR_STATUS = {
  UNAUTHENTICATED: 401,
  INVALID_CREDENTIALS: 401,
  FORBIDDEN: 403,
  ACCOUNT_SUSPENDED: 403,
  NOT_FOUND: 404,
  VALIDATION_FAILED: 400,
  PAYLOAD_TOO_LARGE: 413,
  PAYMENT_EXCEEDS_BALANCE: 400,
  ALREADY_REGISTERED: 409,
  INVALID_TRANSITION: 409,
  DUPLICATE_REQUEST: 409,
  PROVIDER_NO_LONGER_AVAILABLE: 409,
  NOT_ELIGIBLE_FOR_EXPRESS: 409,
  COMMISSION_LIMIT_REACHED: 409,
  REQUEST_EXPIRED: 409,
  REPORT_WINDOW_CLOSED: 409,
  EXPRESS_BLOCKED: 409,
  LISTING_PAUSED: 409,
  RATE_LIMITED: 429,
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS;

/** An expected failure. The message is shown to users, so keep it short and plain. */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly fields?: Record<string, string>;

  constructor(code: ErrorCode, message: string, fields?: Record<string, string>) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = ERROR_STATUS[code];
    this.fields = fields;
  }
}

/** Turns a zod error into a { field: message } map (first message per field). */
export function zodFields(error: ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.') || 'body';
    if (!(key in fields)) fields[key] = issue.message;
  }
  return fields;
}

/** Validates input with a zod schema (unknown fields are stripped). Throws VALIDATION_FAILED. */
export function parseInput<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new AppError(
      'VALIDATION_FAILED',
      'Please check the highlighted fields.',
      zodFields(result.error),
    );
  }
  return result.data;
}
