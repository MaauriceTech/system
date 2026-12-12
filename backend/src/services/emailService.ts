import type pg from 'pg';
import { logger } from '../lib/logger.js';

/** Notification kinds that are also sent by email (see migration 0019). */
export type EmailKind =
  | 'new_request'
  | 'scheduled_reminder_24h'
  | 'scheduled_reminder_1h'
  | 'commission_reminder'
  | 'id_check_approved'
  | 'id_check_reupload'
  | 'id_check_rejected';

/** Email subject per kind. Matches the in-app bell titles where one exists. */
export const EMAIL_SUBJECTS: Record<EmailKind, string> = {
  new_request: 'New errand request: reply in time',
  scheduled_reminder_24h: 'Scheduled errand tomorrow',
  scheduled_reminder_1h: 'Scheduled errand in 1 hour',
  commission_reminder: 'Commission reminder',
  id_check_approved: 'Your ID check is approved',
  id_check_reupload: 'Please re-upload your ID photos',
  id_check_rejected: 'Your ID check was not approved',
};

/** How many times a failing email is tried before it is marked failed. */
export const MAX_EMAIL_ATTEMPTS = 5;
/** Emails older than this are skipped instead of sent (e.g. after the key was missing for days). */
export const EMAIL_MAX_AGE_HOURS = 48;
/** A row stuck in 'sending' this long (crash mid-send) is picked up again. */
const STUCK_SENDING_MINUTES = 5;
/** Emails per run. Resend's free plan allows 2 requests a second, so one run stays short. */
export const EMAIL_BATCH_SIZE = 8;
/** Pause between two sends, to stay under Resend's 2 requests a second. */
const SEND_GAP_MS = 600;

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Same key for the same outbox row, so Resend never delivers it twice. */
  idempotencyKey: string;
}

export type SendResult =
  | { ok: true; id: string | null }
  | { ok: false; retry: boolean; error: string };

export type EmailSender = (msg: EmailMessage) => Promise<SendResult>;

/** Sends one email through the Resend HTTP API. */
export function createResendSender(
  apiKey: string,
  from: string,
  fetchImpl: typeof fetch = fetch,
): EmailSender {
  return async (msg) => {
    try {
      const res = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': msg.idempotencyKey,
        },
        body: JSON.stringify({
          from,
          to: [msg.to],
          subject: msg.subject,
          text: msg.text,
          html: msg.html,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      const raw = await res.text();
      if (res.ok) {
        let id: string | null = null;
        try {
          id = (JSON.parse(raw) as { id?: string }).id ?? null;
        } catch {
          id = null;
        }
        return { ok: true, id };
      }
      // 429 (too many) and 5xx are worth trying again; other 4xx (bad address, test-sender limit) are not.
      const retry = res.status === 429 || res.status >= 500;
      return { ok: false, retry, error: `Resend ${res.status}: ${raw.slice(0, 300)}` };
    } catch (err) {
      return { ok: false, retry: true, error: `Network: ${(err as Error).message}`.slice(0, 300) };
    }
  };
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface BuildEmailInput {
  kind: EmailKind;
  message: string;
  name: string;
  email: string;
  appUrl?: string;
  /** Demo mode: deliver to this address instead, and say who it was for. */
  redirectTo?: string;
  outboxId: string;
}

/** Builds the subject, plain text and HTML body for one outbox row. */
export function buildEmail(input: BuildEmailInput): EmailMessage {
  const baseSubject = EMAIL_SUBJECTS[input.kind];
  const redirected = Boolean(input.redirectTo);
  const subject = redirected ? `${baseSubject} (for ${input.name})` : baseSubject;
  const firstName = input.name.split(/\s+/)[0] || input.name;
  const link = input.appUrl?.replace(/\/+$/, '');

  const lines = [`Hi ${firstName},`, '', input.message];
  if (link) lines.push('', `Open Nyeri Errands Connect: ${link}`);
  lines.push('', 'You get this email because of your Nyeri Errands Connect account.');
  if (redirected) {
    lines.push('', `Demo mode: this email was meant for ${input.name} <${input.email}>.`);
  }

  const html = [
    '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1f2937;max-width:520px">',
    `<p>Hi ${escapeHtml(firstName)},</p>`,
    `<p>${escapeHtml(input.message)}</p>`,
    link
      ? `<p><a href="${escapeHtml(link)}" style="display:inline-block;background:#15803d;color:#ffffff;padding:10px 18px;border-radius:6px;text-decoration:none">Open Nyeri Errands Connect</a></p>`
      : '',
    '<p style="color:#6b7280;font-size:13px">You get this email because of your Nyeri Errands Connect account.</p>',
    redirected
      ? `<p style="color:#6b7280;font-size:13px">Demo mode: this email was meant for ${escapeHtml(input.name)} &lt;${escapeHtml(input.email)}&gt;.</p>`
      : '',
    '</div>',
  ].join('');

  return {
    to: input.redirectTo ?? input.email,
    subject,
    text: lines.join('\n'),
    html,
    idempotencyKey: `email-outbox-${input.outboxId}`,
  };
}

export interface SendEmailsOptions {
  /** Null when RESEND_API_KEY is not set: nothing is sent and the queue is kept. */
  sender: EmailSender | null;
  appUrl?: string;
  redirectTo?: string;
  batchSize?: number;
  gapMs?: number;
  /** Limits a run to these users' emails (used by tests so other data is never touched). */
  onlyUserIds?: string[];
}

export interface SendEmailsSummary {
  configured: boolean;
  sent: number;
  failed: number;
  retrying: number;
  skipped: number;
}

interface ClaimedRow {
  id: string;
  kind: EmailKind;
  message: string;
  attempts: number;
  email: string;
  name: string;
}

/**
 * Sends waiting emails from public.email_outbox. Each row is claimed with
 * FOR UPDATE SKIP LOCKED, so two runs at once never send the same email.
 */
export async function sendPendingEmails(
  pool: pg.Pool,
  options: SendEmailsOptions,
): Promise<SendEmailsSummary> {
  const summary: SendEmailsSummary = {
    configured: Boolean(options.sender),
    sent: 0,
    failed: 0,
    retrying: 0,
    skipped: 0,
  };
  if (!options.sender) return summary;

  // Skip emails that no longer make sense: too old, the request was already answered or timed
  // out, or the Scheduled errand is no longer happening.
  const skippedRes = await pool.query(
    `update public.email_outbox o
     set status = 'skipped', updated_at = now(), last_error = 'Out of date'
     where o.status in ('pending', 'sending')
       and (
         o.created_at < now() - make_interval(hours => $1::int)
         or (o.kind = 'new_request' and exists (
               select 1 from public.errands e where e.id = o.errand_id and e.status <> 'pending'))
         or (o.kind like 'scheduled_reminder%' and exists (
               select 1 from public.errands e where e.id = o.errand_id
               and (e.status not in ('pending', 'accepted') or e.scheduled_for < now())))
       )
       and ($2::uuid[] is null or o.user_id = any($2::uuid[]))`,
    [EMAIL_MAX_AGE_HOURS, options.onlyUserIds ?? null],
  );
  summary.skipped = skippedRes.rowCount ?? 0;

  const claimed = await pool.query<ClaimedRow>(
    `with picked as (
       select o.id from public.email_outbox o
       where (o.status = 'pending'
              or (o.status = 'sending' and o.updated_at < now() - make_interval(mins => $2::int)))
         and o.attempts < $3
         and ($4::uuid[] is null or o.user_id = any($4::uuid[]))
       order by o.created_at
       limit $1
       for update skip locked
     )
     update public.email_outbox o
     set status = 'sending', attempts = o.attempts + 1, updated_at = now()
     from picked, public.users u
     where o.id = picked.id and u.id = o.user_id
     returning o.id, o.kind, o.message, o.attempts, u.email, u.name`,
    [
      options.batchSize ?? EMAIL_BATCH_SIZE,
      STUCK_SENDING_MINUTES,
      MAX_EMAIL_ATTEMPTS,
      options.onlyUserIds ?? null,
    ],
  );

  const gap = options.gapMs ?? SEND_GAP_MS;
  for (const [i, row] of claimed.rows.entries()) {
    if (i > 0 && gap > 0) await new Promise((r) => setTimeout(r, gap));
    const msg = buildEmail({
      kind: row.kind,
      message: row.message,
      name: row.name,
      email: row.email,
      appUrl: options.appUrl,
      redirectTo: options.redirectTo,
      outboxId: row.id,
    });
    const result = await options.sender(msg);
    if (result.ok) {
      summary.sent += 1;
      await pool.query(
        `update public.email_outbox
         set status = 'sent', sent_at = now(), updated_at = now(), last_error = null, provider_message_id = $2
         where id = $1`,
        [row.id, result.id],
      );
    } else if (result.retry && row.attempts < MAX_EMAIL_ATTEMPTS) {
      summary.retrying += 1;
      await pool.query(
        `update public.email_outbox set status = 'pending', updated_at = now(), last_error = $2 where id = $1`,
        [row.id, result.error],
      );
    } else {
      summary.failed += 1;
      await pool.query(
        `update public.email_outbox set status = 'failed', updated_at = now(), last_error = $2 where id = $1`,
        [row.id, result.error],
      );
      logger.warn({ outboxId: row.id, kind: row.kind, error: result.error }, 'email reminder failed');
    }
  }

  return summary;
}

/** Message for the runner's "new request" email. */
export function newRequestMessage(input: {
  urgency: string;
  serviceType: string;
  area: string;
  replyMinutes: number;
}): string {
  const label =
    input.urgency === 'express' ? 'Express' : input.urgency === 'scheduled' ? 'Scheduled' : 'Standard';
  return `You have a new ${label} request: ${input.serviceType} in ${input.area}. Accept or decline it within ${input.replyMinutes} minutes, or it will expire.`;
}
