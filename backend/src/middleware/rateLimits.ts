import { createHash } from 'node:crypto';
import type { Request, RequestHandler } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

/**
 * Rate limiting.
 *
 * Signed-in traffic is counted per session (hash of the Bearer token), not per IP address, so
 * people who share one public IP (campus Wi-Fi, offices, mobile-carrier NAT) don't lock each
 * other out. Anonymous traffic is still counted per IP. Because anyone can send a made-up token
 * to get a fresh bucket, failed authentications (401s) are also counted per IP and capped.
 */

const WINDOW_MS = 15 * 60 * 1000;
const isTest = () => process.env.NODE_ENV === 'test';

/** Standard error body for every limiter (matches the API's { error: { code, message } } shape). */
export function rateLimitedBody(message: string) {
  return { error: { code: 'RATE_LIMITED' as const, message } };
}

/** The Bearer token on the request, or '' when there is none. */
export function bearerToken(req: Request): string {
  const header = req.headers.authorization;
  return header?.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

/** Never keep raw tokens in limiter memory; a short hash is enough to tell sessions apart. */
function sessionKey(token: string): string {
  return `s:${createHash('sha256').update(token).digest('hex').slice(0, 32)}`;
}

function ipKey(req: Request): string {
  return `ip:${ipKeyGenerator(req.ip ?? '')}`;
}

export interface ApiRateLimitOptions {
  /** Anonymous requests per IP per 15 minutes. */
  anonymousMax?: number;
  /** Signed-in requests per session per 15 minutes. */
  authenticatedMax?: number;
  /** Failed authentications (401 responses) per IP per 15 minutes. */
  authFailureMax?: number;
}

/** Limiters for everything under /api. Returns them in the order they should be mounted. */
export function createApiRateLimiters(options: ApiRateLimitOptions = {}): RequestHandler[] {
  const anonymousMax = options.anonymousMax ?? (isTest() ? 10_000 : 300);
  const authenticatedMax = options.authenticatedMax ?? (isTest() ? 10_000 : 1_000);
  const authFailureMax = options.authFailureMax ?? (isTest() ? 10_000 : 100);

  const general = rateLimit({
    windowMs: WINDOW_MS,
    limit: (req) => (bearerToken(req) ? authenticatedMax : anonymousMax),
    keyGenerator: (req) => {
      const token = bearerToken(req);
      return token ? sessionKey(token) : ipKey(req);
    },
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: rateLimitedBody('Too many requests. Please wait a moment and try again.'),
  });

  // Only 401 responses count, so normal signed-in use never touches this bucket.
  const authFailures = rateLimit({
    windowMs: WINDOW_MS,
    limit: authFailureMax,
    keyGenerator: ipKey,
    skipSuccessfulRequests: true,
    requestWasSuccessful: (_req, res) => res.statusCode !== 401,
    standardHeaders: false,
    legacyHeaders: false,
    message: rateLimitedBody('Too many failed sign-in attempts. Please try again later.'),
  });

  return [authFailures, general];
}

function emailFromBody(req: Request): string {
  const email = (req.body as { email?: unknown } | undefined)?.email;
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

export interface AuthRateLimitOptions {
  /** Attempts per account (email) per IP per 15 minutes. */
  attemptMax?: number;
  /** Attempts per IP across all accounts per 15 minutes. */
  ipMax?: number;
  /** Token refreshes per IP per 15 minutes. */
  refreshMax?: number;
}

/** Limiters for the public auth endpoints (login, register, password reset, refresh). */
export function createAuthRateLimiters(options: AuthRateLimitOptions = {}) {
  // Strict: 10 attempts per account (email) per IP. Stops password guessing on one account
  // without locking out everyone else behind the same IP.
  const perAccount = rateLimit({
    windowMs: WINDOW_MS,
    limit: options.attemptMax ?? (isTest() ? 10_000 : 10),
    keyGenerator: (req) => {
      const email = emailFromBody(req);
      return email ? `${ipKey(req)}|${email}` : ipKey(req);
    },
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: rateLimitedBody('Too many authentication attempts. Please try again later.'),
  });

  // Ceiling per IP across all accounts (stops one IP trying many accounts).
  const perIp = rateLimit({
    windowMs: WINDOW_MS,
    limit: options.ipMax ?? (isTest() ? 10_000 : 100),
    keyGenerator: ipKey,
    standardHeaders: false,
    legacyHeaders: false,
    message: rateLimitedBody('Too many authentication attempts. Please try again later.'),
  });

  // Token refresh is routine for signed-in users, so it gets its own, looser bucket and can
  // never be used up by failed logins.
  const refresh = rateLimit({
    windowMs: WINDOW_MS,
    limit: options.refreshMax ?? (isTest() ? 10_000 : 60),
    keyGenerator: ipKey,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: rateLimitedBody('Too many session refreshes. Please sign in again.'),
  });

  return { attempt: [perIp, perAccount], refresh };
}

/**
 * Parses TRUST_PROXY. Default 1 = one reverse proxy in front (nginx, a hosting platform or a
 * tunnel) — only then is X-Forwarded-For trustworthy. Set `false` when the backend is exposed
 * directly, otherwise clients could fake their IP and dodge the per-IP limits.
 */
export function parseTrustProxy(value: string | undefined): boolean | number | string {
  const v = value?.trim();
  if (!v) return 1;
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (/^\d+$/.test(v)) return Number(v);
  return v; // e.g. 'loopback' or a comma-separated subnet list, passed to Express as-is
}
