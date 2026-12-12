import { Router } from 'express';
import { timingSafeEqual } from 'node:crypto';
import type pg from 'pg';
import { AppError } from '../lib/errors.js';
import { sendPendingEmails, type SendEmailsOptions } from '../services/emailService.js';

function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * POST /api/internal/send-emails: sends waiting email reminders.
 * Called once a minute by Supabase Cron (migration 0019) with the x-cron-secret header.
 * Turned off (404) when EMAIL_CRON_SECRET is not set.
 */
export function createEmailRouter(
  pool: pg.Pool,
  cronSecret: string | undefined,
  options: SendEmailsOptions,
): Router {
  const router = Router();

  router.post('/internal/send-emails', async (req, res) => {
    if (!cronSecret) throw new AppError('NOT_FOUND', 'Not found.');
    const given = req.get('x-cron-secret') ?? '';
    if (!given || !sameSecret(given, cronSecret)) {
      throw new AppError('FORBIDDEN', 'Access denied.');
    }
    const summary = await sendPendingEmails(pool, options);
    res.status(200).json(summary);
  });

  return router;
}
