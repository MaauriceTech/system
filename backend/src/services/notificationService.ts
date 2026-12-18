import { z } from 'zod';
import type pg from 'pg';
import { DEFAULT_LIST_LIMIT } from '../config/constants.js';
import { clock } from '../lib/clock.js';
import { AppError, parseInput } from '../lib/errors.js';
import type { AuthUser } from '../middleware/auth.js';

export type NotificationKind =
  | 'scheduled_reminder_24h'
  | 'scheduled_reminder_1h'
  | 'request_rejected'
  | 'payment_settled'
  | 'payment_failed'
  | 'verification_requested'
  | 'errand_reported'
  | 'support_ticket_created'
  | 'support_ticket_reply'
  | 'id_check_submitted'
  | 'id_check_approved'
  | 'id_check_reupload'
  | 'id_check_rejected';

export interface NotificationResponse {
  id: string;
  userId: string;
  errandId: string | null;
  kind: NotificationKind;
  message: string;
  readAt: string | null;
  createdAt: string;
}

interface DbNotificationRow {
  id: string;
  user_id: string;
  errand_id: string | null;
  kind: NotificationKind;
  message: string;
  read_at: Date | string | null;
  created_at: Date | string;
}

function toIso(d: Date | string | null): string | null {
  if (!d) return null;
  return d instanceof Date ? d.toISOString() : new Date(d).toISOString();
}

function mapNotificationRow(row: DbNotificationRow): NotificationResponse {
  return {
    id: row.id,
    userId: row.user_id,
    errandId: row.errand_id,
    kind: row.kind,
    message: row.message,
    readAt: toIso(row.read_at),
    createdAt: toIso(row.created_at)!,
  };
}

const uuidSchema = z.string().uuid();
const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(1000).optional(),
});

/**
 * GET /api/notifications: returns caller's own notifications, newest first.
 * Caller must be customer or provider.
 */
export async function listNotifications(
  pool: pg.Pool,
  caller: AuthUser,
  rawQuery: unknown = {},
): Promise<NotificationResponse[]> {
  if (caller.role !== 'customer' && caller.role !== 'provider' && caller.role !== 'admin') {
    throw new AppError('FORBIDDEN', 'Access denied.');
  }

  const { limit } = parseInput(listQuerySchema, rawQuery ?? {});
  const maxRows = limit ?? DEFAULT_LIST_LIMIT;

  const res = await pool.query<DbNotificationRow>(
    `select id, user_id, errand_id, kind, message, read_at, created_at
     from public.notifications
     where user_id = $1
     order by created_at desc, id desc
     limit $2`,
    [caller.id, maxRows],
  );

  return res.rows.map(mapNotificationRow);
}

/**
 * POST /api/notifications/:id/read: marks caller's notification as read and returns it.
 * If the notification does not exist or belongs to another user, returns 404 NOT_FOUND.
 */
export async function markNotificationRead(
  pool: pg.Pool,
  caller: AuthUser,
  notificationId: string,
): Promise<NotificationResponse> {
  if (caller.role !== 'customer' && caller.role !== 'provider' && caller.role !== 'admin') {
    throw new AppError('FORBIDDEN', 'Access denied.');
  }

  if (!uuidSchema.safeParse(notificationId).success) {
    throw new AppError('NOT_FOUND', 'Notification not found.');
  }

  const nowIso = clock.now().toISOString();
  const res = await pool.query<DbNotificationRow>(
    `update public.notifications
     set read_at = coalesce(read_at, $1)
     where id = $2 and user_id = $3
     returning id, user_id, errand_id, kind, message, read_at, created_at`,
    [nowIso, notificationId, caller.id],
  );

  const row = res.rows[0];
  if (!row) {
    throw new AppError('NOT_FOUND', 'Notification not found.');
  }

  return mapNotificationRow(row);
}

/**
 * Invokes the PostgreSQL function public.run_reminders(p_now timestamptz).
 * Returns the number of reminder notifications inserted.
 */
export async function runReminders(pool: pg.Pool, now: Date = clock.now()): Promise<number> {
  const res = await pool.query<{ count: number }>(
    'select public.run_reminders($1::timestamptz) as count',
    [now.toISOString()],
  );
  return Number(res.rows[0]?.count ?? 0);
}
