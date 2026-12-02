import { z } from 'zod';
import type pg from 'pg';
import { DEFAULT_LIST_LIMIT } from '../config/constants.js';
import { clock } from '../lib/clock.js';
import { AppError, parseInput } from '../lib/errors.js';
import type { AuthUser } from '../middleware/auth.js';
import { isChatOpen, type ErrandStatus } from './errandService.js';
import { validateSendMessageInput } from './validation.js';

export interface MessageResponse {
  id: string;
  errandId: string;
  senderId: string;
  senderName: string;
  text: string;
  sentAt: string;
}

interface DbMessageRow {
  id: string;
  errand_id: string;
  sender_id: string;
  sender_name: string;
  text: string;
  sent_at: Date | string;
}

function mapMessageRow(row: DbMessageRow): MessageResponse {
  return {
    id: row.id,
    errandId: row.errand_id,
    senderId: row.sender_id,
    senderName: row.sender_name,
    text: row.text,
    sentAt:
      row.sent_at instanceof Date ? row.sent_at.toISOString() : new Date(row.sent_at).toISOString(),
  };
}

const uuidSchema = z.string().uuid();
const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(1000).optional(),
});

async function loadErrandForChat(
  pool: pg.Pool,
  caller: AuthUser,
  errandId: string,
): Promise<{ id: string; customer_id: string; provider_id: string; status: ErrandStatus }> {
  if (caller.role !== 'customer' && caller.role !== 'provider') {
    throw new AppError('FORBIDDEN', 'Only the errand customer and provider can access chat.');
  }

  if (!uuidSchema.safeParse(errandId).success) {
    throw new AppError('NOT_FOUND', 'Errand not found.');
  }

  const res = await pool.query<{
    id: string;
    customer_id: string;
    provider_id: string;
    status: ErrandStatus;
  }>('select id, customer_id, provider_id, status from public.errands where id = $1', [errandId]);

  const errand = res.rows[0];
  if (!errand) {
    throw new AppError('NOT_FOUND', 'Errand not found.');
  }

  if (errand.customer_id !== caller.id && errand.provider_id !== caller.id) {
    throw new AppError('FORBIDDEN', 'Only the errand customer and provider can access chat.');
  }

  return errand;
}

/**
 * GET /api/errands/:id/messages: returns messages for the errand, oldest first.
 * Only the customer and provider of the errand may read; anyone else (including admins) gets FORBIDDEN.
 */
export async function listMessages(
  pool: pg.Pool,
  caller: AuthUser,
  errandId: string,
  rawQuery: unknown = {},
): Promise<MessageResponse[]> {
  await loadErrandForChat(pool, caller, errandId);

  const { limit } = parseInput(listQuerySchema, rawQuery ?? {});
  const maxRows = limit ?? DEFAULT_LIST_LIMIT;

  const res = await pool.query<DbMessageRow>(
    `select m.id, m.errand_id, m.sender_id, u.name as sender_name, m.text, m.sent_at
     from public.messages m
     join public.users u on u.id = m.sender_id
     where m.errand_id = $1
     order by m.sent_at asc, m.id asc
     limit $2`,
    [errandId, maxRows],
  );

  return res.rows.map(mapMessageRow);
}

/**
 * POST /api/errands/:id/messages: sends a message (1..1000 chars, trimmed) on an open chat.
 * Only the customer and provider of the errand may write; anyone else gets FORBIDDEN.
 * Sending to a closed chat (pending, confirmed, rejected or cancelled) returns FORBIDDEN with "This chat is closed."
 */
export async function sendMessage(
  pool: pg.Pool,
  caller: AuthUser,
  errandId: string,
  rawBody: unknown,
): Promise<MessageResponse> {
  const errand = await loadErrandForChat(pool, caller, errandId);
  const { text } = validateSendMessageInput(rawBody);

  if (!isChatOpen(errand.status)) {
    throw new AppError('FORBIDDEN', 'This chat is closed.');
  }

  const nowIso = clock.now().toISOString();
  const insertRes = await pool.query<{ id: string; sent_at: Date | string }>(
    `insert into public.messages (errand_id, sender_id, text, sent_at)
     values ($1, $2, $3, $4)
     returning id, sent_at`,
    [errandId, caller.id, text, nowIso],
  );
  const inserted = insertRes.rows[0]!;

  return {
    id: inserted.id,
    errandId,
    senderId: caller.id,
    senderName: caller.name,
    text,
    sentAt:
      inserted.sent_at instanceof Date
        ? inserted.sent_at.toISOString()
        : new Date(inserted.sent_at).toISOString(),
  };
}
