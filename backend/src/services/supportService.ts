import { z } from 'zod';
import type pg from 'pg';
import { DEFAULT_LIST_LIMIT } from '../config/constants.js';
import { withTransaction } from '../db/pool.js';
import { clock } from '../lib/clock.js';
import { AppError, parseInput } from '../lib/errors.js';
import type { AuthUser } from '../middleware/auth.js';
import type { Area, ServiceType } from '../config/constants.js';

export type SupportCategory =
  | 'errand_issue'
  | 'payment_commission'
  | 'verification_account'
  | 'safety_conduct'
  | 'technical_other';

export type SupportTicketStatus = 'open' | 'in_progress' | 'resolved';

export interface SupportMessageResponse {
  id: string;
  ticketId: string;
  senderId: string;
  senderName: string;
  senderRole: 'customer' | 'provider' | 'admin';
  message: string;
  createdAt: string;
}

export interface SupportTicketResponse {
  id: string;
  requesterId: string;
  requesterRole: 'customer' | 'provider';
  requesterName: string;
  requesterEmail: string;
  requesterPhone: string | null;
  errandId: string | null;
  errand?: {
    id: string;
    serviceType: ServiceType;
    area: Area;
    status: string;
  } | null;
  category: SupportCategory;
  subject: string;
  description: string;
  status: SupportTicketStatus;
  messageCount: number;
  lastMessageAt: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  messages?: SupportMessageResponse[];
}

const uuidSchema = z.string().uuid();

const createTicketSchema = z.object({
  category: z.enum([
    'errand_issue',
    'payment_commission',
    'verification_account',
    'safety_conduct',
    'technical_other',
  ]),
  subject: z
    .string({ error: 'Subject is required.' })
    .trim()
    .min(4, 'Subject must be at least 4 characters.')
    .max(120, 'Subject cannot exceed 120 characters.'),
  description: z
    .string({ error: 'Issue description is required.' })
    .trim()
    .min(10, 'Description must be at least 10 characters.')
    .max(1000, 'Description cannot exceed 1000 characters.'),
  errandId: z.string().optional().nullable(),
});

const replyTicketSchema = z.object({
  message: z
    .string({ error: 'Reply message is required.' })
    .trim()
    .min(1, 'Reply message cannot be empty.')
    .max(1000, 'Reply cannot exceed 1000 characters.'),
});

const statusTicketSchema = z.object({
  status: z.enum(['open', 'in_progress', 'resolved']),
});

const listQuerySchema = z.object({
  status: z.enum(['open', 'in_progress', 'resolved']).optional(),
  limit: z.coerce.number().int().min(1).max(1000).optional(),
});

function toIso(d: Date | string | null): string | null {
  if (!d) return null;
  return d instanceof Date ? d.toISOString() : new Date(d).toISOString();
}

interface DbSupportTicketRow {
  id: string;
  requester_id: string;
  requester_role: 'customer' | 'provider';
  requester_name: string;
  requester_email: string;
  requester_phone: string | null;
  errand_id: string | null;
  errand_service_type: ServiceType | null;
  errand_area: Area | null;
  errand_status: string | null;
  category: SupportCategory;
  subject: string;
  description: string;
  status: SupportTicketStatus;
  message_count: string | number;
  last_message_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
  resolved_at: Date | string | null;
}

const TICKET_SELECT_SQL = `
  select st.id, st.requester_id, st.requester_role,
         u.name as requester_name, u.email as requester_email, u.phone as requester_phone,
         st.errand_id, e.service_type as errand_service_type, e.area as errand_area, e.status as errand_status,
         st.category, st.subject, st.description, st.status,
         coalesce((select count(*) from public.support_messages sm where sm.ticket_id = st.id), 0) as message_count,
         (select max(sm.created_at) from public.support_messages sm where sm.ticket_id = st.id) as last_message_at,
         st.created_at, st.updated_at, st.resolved_at
  from public.support_tickets st
  join public.users u on u.id = st.requester_id
  left join public.errands e on e.id = st.errand_id
`;

function mapTicketRow(row: DbSupportTicketRow): SupportTicketResponse {
  return {
    id: row.id,
    requesterId: row.requester_id,
    requesterRole: row.requester_role,
    requesterName: row.requester_name,
    requesterEmail: row.requester_email,
    requesterPhone: row.requester_phone,
    errandId: row.errand_id,
    errand: row.errand_id
      ? {
          id: row.errand_id,
          serviceType: row.errand_service_type!,
          area: row.errand_area!,
          status: row.errand_status || 'pending',
        }
      : null,
    category: row.category,
    subject: row.subject,
    description: row.description,
    status: row.status,
    messageCount: Number(row.message_count ?? 0),
    lastMessageAt: toIso(row.last_message_at),
    createdAt: toIso(row.created_at)!,
    updatedAt: toIso(row.updated_at)!,
    resolvedAt: toIso(row.resolved_at),
  };
}

/**
 * POST /api/support/tickets
 * Customers and providers can open a support ticket (optionally linked to an errand they participate in).
 */
export async function createSupportTicket(
  pool: pg.Pool,
  caller: AuthUser,
  rawBody: unknown,
): Promise<SupportTicketResponse> {
  if (caller.role !== 'customer' && caller.role !== 'provider') {
    throw new AppError('FORBIDDEN', 'Only customers and providers can open support tickets.');
  }

  const input = parseInput(createTicketSchema, rawBody);
  const rawErrandId = input.errandId?.trim() || null;

  if (rawErrandId) {
    if (!uuidSchema.safeParse(rawErrandId).success) {
      throw new AppError('NOT_FOUND', 'Linked errand not found.');
    }
    const errandRes = await pool.query<{
      id: string;
      customer_id: string;
      provider_id: string;
    }>('select id, customer_id, provider_id from public.errands where id = $1', [rawErrandId]);
    const errand = errandRes.rows[0];
    if (!errand) {
      throw new AppError('NOT_FOUND', 'Linked errand not found.');
    }
    if (errand.customer_id !== caller.id && errand.provider_id !== caller.id) {
      throw new AppError('FORBIDDEN', 'You can only link errands you are involved in.');
    }
  }

  const nowIso = clock.now().toISOString();

  const inserted = await withTransaction(pool, async (client) => {
    const res = await client.query<{ id: string }>(
      `insert into public.support_tickets (
         requester_id, requester_role, errand_id, category, subject, description,
         status, created_at, updated_at
       )
       values ($1, $2, $3, $4, $5, $6, 'open', $7, $7)
       returning id`,
      [caller.id, caller.role, rawErrandId, input.category, input.subject, input.description, nowIso],
    );

    const createdId = res.rows[0]!.id;

    await client.query(
      `insert into public.notifications (user_id, errand_id, kind, message, created_at)
       select id, $1, 'support_ticket_created', $2, $3
       from public.users
       where role = 'admin'
       on conflict on constraint notifications_unique do update
         set message = excluded.message,
             read_at = null,
             created_at = excluded.created_at`,
      [
        rawErrandId,
        `New ${caller.role} support ticket from ${caller.name}: ${input.subject.slice(0, 70)}`,
        nowIso,
      ],
    );

    return createdId;
  });

  const ticketRes = await pool.query<DbSupportTicketRow>(`${TICKET_SELECT_SQL} where st.id = $1`, [
    inserted,
  ]);
  const ticket = ticketRes.rows[0];
  if (!ticket) {
    throw new Error('Created support ticket could not be loaded.');
  }
  return { ...mapTicketRow(ticket), messages: [] };
}

/**
 * GET /api/support/tickets
 * Customers/providers list their own tickets; admins list all tickets.
 */
export async function listSupportTickets(
  pool: pg.Pool,
  caller: AuthUser,
  rawQuery: unknown = {},
): Promise<SupportTicketResponse[]> {
  const { status, limit } = parseInput(listQuerySchema, rawQuery ?? {});
  const maxRows = limit ?? DEFAULT_LIST_LIMIT;

  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (caller.role !== 'admin') {
    params.push(caller.id);
    conditions.push(`st.requester_id = $${params.length}`);
  }
  if (status) {
    params.push(status);
    conditions.push(`st.status = $${params.length}`);
  }

  const whereSql = conditions.length > 0 ? `where ${conditions.join(' and ')}` : '';
  params.push(maxRows);

  const res = await pool.query<DbSupportTicketRow>(
    `${TICKET_SELECT_SQL}
     ${whereSql}
     order by
       case when st.status = 'open' then 0 when st.status = 'in_progress' then 1 else 2 end,
       st.updated_at desc,
       st.id desc
     limit $${params.length}`,
    params,
  );

  return res.rows.map(mapTicketRow);
}

/**
 * GET /api/support/tickets/:id
 * Returns full ticket with ordered messages for requester or admin.
 */
export async function getSupportTicket(
  pool: pg.Pool,
  caller: AuthUser,
  ticketId: string,
): Promise<SupportTicketResponse> {
  if (!uuidSchema.safeParse(ticketId).success) {
    throw new AppError('NOT_FOUND', 'Support ticket not found.');
  }

  const ticketRes = await pool.query<DbSupportTicketRow>(`${TICKET_SELECT_SQL} where st.id = $1`, [
    ticketId,
  ]);
  const row = ticketRes.rows[0];
  if (!row) {
    throw new AppError('NOT_FOUND', 'Support ticket not found.');
  }

  if (caller.role !== 'admin' && row.requester_id !== caller.id) {
    throw new AppError('FORBIDDEN', 'You do not have access to this support ticket.');
  }

  const msgRes = await pool.query<{
    id: string;
    ticket_id: string;
    sender_id: string;
    sender_name: string;
    sender_role: 'customer' | 'provider' | 'admin';
    message: string;
    created_at: Date | string;
  }>(
    `select sm.id, sm.ticket_id, sm.sender_id, u.name as sender_name, sm.sender_role, sm.message, sm.created_at
     from public.support_messages sm
     join public.users u on u.id = sm.sender_id
     where sm.ticket_id = $1
     order by sm.created_at asc, sm.id asc`,
    [ticketId],
  );

  return {
    ...mapTicketRow(row),
    messages: msgRes.rows.map((m) => ({
      id: m.id,
      ticketId: m.ticket_id,
      senderId: m.sender_id,
      senderName: m.sender_name,
      senderRole: m.sender_role,
      message: m.message,
      createdAt: toIso(m.created_at)!,
    })),
  };
}

/**
 * POST /api/support/tickets/:id/messages
 * Requester or admin replies to a ticket thread.
 */
export async function replySupportTicket(
  pool: pg.Pool,
  caller: AuthUser,
  ticketId: string,
  rawBody: unknown,
): Promise<SupportTicketResponse> {
  if (!uuidSchema.safeParse(ticketId).success) {
    throw new AppError('NOT_FOUND', 'Support ticket not found.');
  }

  const { message } = parseInput(replyTicketSchema, rawBody);
  const nowIso = clock.now().toISOString();

  await withTransaction(pool, async (client) => {
    const lockedRes = await client.query<{
      id: string;
      requester_id: string;
      errand_id: string | null;
      subject: string;
      status: SupportTicketStatus;
    }>(
      'select id, requester_id, errand_id, subject, status from public.support_tickets where id = $1 for update',
      [ticketId],
    );
    const ticket = lockedRes.rows[0];
    if (!ticket) {
      throw new AppError('NOT_FOUND', 'Support ticket not found.');
    }
    if (caller.role !== 'admin' && ticket.requester_id !== caller.id) {
      throw new AppError('FORBIDDEN', 'You do not have access to reply to this ticket.');
    }
    if (ticket.status === 'resolved') {
      throw new AppError(
        'INVALID_TRANSITION',
        'Resolved tickets cannot accept replies unless reopened.',
      );
    }

    await client.query(
      `insert into public.support_messages (ticket_id, sender_id, sender_role, message, created_at)
       values ($1, $2, $3, $4, $5)`,
      [ticketId, caller.id, caller.role, message, nowIso],
    );

    const nextStatus: SupportTicketStatus =
      caller.role === 'admin' && ticket.status === 'open' ? 'in_progress' : ticket.status;

    await client.query(
      `update public.support_tickets
       set status = $1,
           updated_at = $2
       where id = $3`,
      [nextStatus, nowIso, ticketId],
    );

    if (caller.role === 'admin') {
      await client.query(
        `insert into public.notifications (user_id, errand_id, kind, message, created_at)
         values ($1, $2, 'support_ticket_reply', $3, $4)
         on conflict on constraint notifications_unique do update
           set message = excluded.message,
               read_at = null,
               created_at = excluded.created_at`,
        [
          ticket.requester_id,
          ticket.errand_id,
          `Nyeri operations replied to "${ticket.subject.slice(0, 60)}": ${message.slice(0, 80)}`,
          nowIso,
        ],
      );
    } else {
      await client.query(
        `insert into public.notifications (user_id, errand_id, kind, message, created_at)
         select id, $1, 'support_ticket_created', $2, $3
         from public.users
         where role = 'admin'
         on conflict on constraint notifications_unique do update
           set message = excluded.message,
               read_at = null,
               created_at = excluded.created_at`,
        [
          ticket.errand_id,
          `Follow-up from ${caller.name} on "${ticket.subject.slice(0, 60)}"`,
          nowIso,
        ],
      );
    }
  });

  return getSupportTicket(pool, caller, ticketId);
}

/**
 * PATCH /api/support/tickets/:id/status
 * Updates ticket status (admin: open/in_progress/resolved; requester: open/resolved).
 */
export async function updateSupportTicketStatus(
  pool: pg.Pool,
  caller: AuthUser,
  ticketId: string,
  rawBody: unknown,
): Promise<SupportTicketResponse> {
  if (!uuidSchema.safeParse(ticketId).success) {
    throw new AppError('NOT_FOUND', 'Support ticket not found.');
  }

  const { status } = parseInput(statusTicketSchema, rawBody);
  const nowIso = clock.now().toISOString();

  await withTransaction(pool, async (client) => {
    const lockedRes = await client.query<{
      id: string;
      requester_id: string;
      errand_id: string | null;
      subject: string;
      status: SupportTicketStatus;
    }>(
      'select id, requester_id, errand_id, subject, status from public.support_tickets where id = $1 for update',
      [ticketId],
    );
    const ticket = lockedRes.rows[0];
    if (!ticket) {
      throw new AppError('NOT_FOUND', 'Support ticket not found.');
    }
    if (caller.role !== 'admin' && ticket.requester_id !== caller.id) {
      throw new AppError('FORBIDDEN', 'You cannot update another user’s ticket.');
    }
    if (caller.role !== 'admin' && status === 'in_progress') {
      throw new AppError('FORBIDDEN', 'Only administrators can set a ticket to in review.');
    }

    await client.query(
      `update public.support_tickets
       set status = $1,
           resolved_at = $2,
           resolved_by = $3,
           updated_at = $4
       where id = $5`,
      [
        status,
        status === 'resolved' ? nowIso : null,
        status === 'resolved' ? caller.id : null,
        nowIso,
        ticketId,
      ],
    );

    if (caller.role === 'admin' && status === 'resolved' && ticket.status !== 'resolved') {
      await client.query(
        `insert into public.notifications (user_id, errand_id, kind, message, created_at)
         values ($1, $2, 'support_ticket_reply', $3, $4)
         on conflict on constraint notifications_unique do update
           set message = excluded.message,
               read_at = null,
               created_at = excluded.created_at`,
        [
          ticket.requester_id,
          ticket.errand_id,
          `Your support ticket "${ticket.subject.slice(0, 60)}" was marked resolved.`,
          nowIso,
        ],
      );
    }
  });

  return getSupportTicket(pool, caller, ticketId);
}
