import pino from 'pino';
import { pinoHttp } from 'pino-http';
import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';

/** Logger that never prints tokens, passwords or keys. */
export const logger = pino({
  level: process.env.NODE_ENV === 'test' ? 'silent' : 'info',
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      "req.headers['x-cron-secret']",
      'req.body.password',
      'req.body.refreshToken',
      'req.body.phone',
      'phone',
      'darajaTestPhone',
      'DARAJA_TEST_PHONE',
    ],
    censor: '[hidden]',
  },
});

/** Sanitizes a request URL path so callback tokens and query strings are never logged. */
export function sanitizeLoggedUrl(rawUrl: string | undefined): string | undefined {
  if (!rawUrl) return rawUrl;
  const pathOnly = rawUrl.split('?')[0] ?? rawUrl;
  return pathOnly.replace(/\/api\/daraja\/callback\/[^/]+/, '/api/daraja/callback/[hidden]');
}

/** Gives every request an id and logs it. Only method, url and status are logged. */
export const requestLogger: RequestHandler = pinoHttp({
  logger,
  genReqId: () => randomUUID(),
  serializers: {
    req: (req: { id: string; method: string; url: string }) => ({
      id: req.id,
      method: req.method,
      url: sanitizeLoggedUrl(req.url),
    }),
    res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
  },
});
