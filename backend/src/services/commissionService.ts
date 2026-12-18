import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type pg from 'pg';
import {
  COMMISSION_BLOCK_THRESHOLD,
  DEFAULT_LIST_LIMIT,
  type Area,
  type ServiceType,
} from '../config/constants.js';
import { withTransaction } from '../db/pool.js';
import { clock } from '../lib/clock.js';
import { AppError, parseInput } from '../lib/errors.js';
import { logger } from '../lib/logger.js';
import type { AuthUser } from '../middleware/auth.js';
import {
  buildSyntheticCallbackBody,
  type DarajaCallbackBody,
  type DarajaService,
  type StkPushRequest,
  type StkPushResponse,
} from './darajaService.js';
import { autoConfirmDue } from './errandService.js';
import { normalizeKenyanPhone } from './validation.js';

type Queryable = Pick<pg.Pool, 'query'>;
type FailReason = 'failed' | 'cancelled' | 'expired';
const fmtKes = (n: number) => `KES ${Math.round(Number(n)).toLocaleString('en-KE')}`;
const FAIL_REASON: Record<FailReason, string> = {
  failed: 'M-Pesa could not complete it',
  cancelled: 'it was cancelled on the phone',
  expired: 'the M-Pesa prompt expired before it was answered',
};

/**
 * Tells the runner (in the app only, no email) that a commission payment did not go through,
 * so nobody walks away thinking they have paid. Message shows what is still owed.
 */
export async function notifyPaymentFailed(
  q: Queryable,
  providerId: string,
  amount: number,
  reason: FailReason,
  nowIso: string,
): Promise<void> {
  const prof = await q.query<{ commission_owed: number; commission_blocked: boolean }>(
    'select commission_owed, commission_blocked from public.provider_profiles where user_id = $1',
    [providerId],
  );
  const owed = Number(prof.rows[0]?.commission_owed ?? 0);
  const paused = Boolean(prof.rows[0]?.commission_blocked);
  const message =
    `Your M-Pesa payment of ${fmtKes(amount)} didn't go through: ${FAIL_REASON[reason]}. ` +
    `Nothing was taken. You still owe ${fmtKes(owed)}` +
    (paused ? ' and your listing stays paused until it is paid.' : '.') +
    ' Try again from Commission.';
  await q.query(
    `insert into public.notifications (user_id, kind, message, created_at)
     values ($1, 'payment_failed', $2, $3)
     on conflict on constraint notifications_unique do nothing`,
    [providerId, message, nowIso],
  );
}

/** Best effort: a missing notice must never break the payment flow (e.g. before migration 0020). */
async function tellPaymentFailed(
  q: Queryable,
  providerId: string,
  amount: number,
  reason: FailReason,
  nowIso: string,
): Promise<void> {
  try {
    await notifyPaymentFailed(q, providerId, amount, reason, nowIso);
  } catch (err) {
    logger.warn({ err, providerId }, 'Could not save the payment_failed notification');
  }
}

/** Marks this runner's unanswered STK prompts older than 2 minutes as failed and tells them. */
async function expireStalePending(pool: pg.Pool, providerId: string, nowIso: string, cutoffIso: string): Promise<void> {
  const expired = await pool.query<{ provider_id: string; amount: number }>(
    `update public.commission_payments
     set status = 'failed', completed_at = $1
     where provider_id = $2 and status = 'pending' and created_at < $3
     returning provider_id, amount`,
    [nowIso, providerId, cutoffIso],
  );
  for (const row of expired.rows) {
    await tellPaymentFailed(pool, row.provider_id, row.amount, 'expired', nowIso);
  }
}

export type PaymentStatus = 'pending' | 'success' | 'failed' | 'cancelled';

export interface CommissionPaymentResponse {
  id: string;
  providerId: string;
  amount: number;
  phone: string;
  status: PaymentStatus;
  mpesaReceipt: string | null;
  checkoutRequestId?: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface CommissionSummaryResponse {
  commissionOwed: number;
  commissionBlocked: boolean;
  blockThreshold: number;
  payments: CommissionPaymentResponse[];
  lastPayment: CommissionPaymentResponse | null;
}

export interface AdminCommissionPaymentItem {
  id: string;
  provider: {
    userId: string;
    name: string;
  };
  phone: string;
  amount: number;
  status: PaymentStatus;
  mpesaReceipt: string | null;
  checkoutRequestId: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface AdminProviderOwingItem {
  userId: string;
  name: string;
  phone: string | null;
  serviceType: ServiceType;
  area: Area;
  isAvailable: boolean;
  completedCount: number;
  commissionOwed: number;
  commissionBlocked: boolean;
}

export interface AdminCommissionPaymentsResponse {
  payments: AdminCommissionPaymentItem[];
  owing: AdminProviderOwingItem[];
}

interface DbCommissionPaymentRow {
  id: string;
  provider_id: string;
  amount: number;
  phone: string;
  checkout_request_id?: string | null;
  status: PaymentStatus;
  mpesa_receipt: string | null;
  created_at: Date | string;
  completed_at: Date | string | null;
}

function toIso(d: Date | string | null): string | null {
  if (!d) return null;
  return d instanceof Date ? d.toISOString() : new Date(d).toISOString();
}

function mapPaymentRow(row: DbCommissionPaymentRow): CommissionPaymentResponse {
  return {
    id: row.id,
    providerId: row.provider_id,
    amount: row.amount,
    phone: row.phone,
    checkoutRequestId: row.checkout_request_id ?? null,
    status: row.status,
    mpesaReceipt: row.mpesa_receipt,
    createdAt: toIso(row.created_at)!,
    completedAt: toIso(row.completed_at),
  };
}

/**
 * Pure helper to compute new balance and block status after a successful payment.
 * Balance never drops below 0. Unblocks when balance falls below COMMISSION_BLOCK_THRESHOLD (500).
 */
export function applyCommissionPaymentMath(
  currentCommissionOwed: number,
  paidAmount: number,
): { newCommissionOwed: number; commissionBlocked: boolean } {
  const newCommissionOwed = Math.max(0, currentCommissionOwed - paidAmount);
  return {
    newCommissionOwed,
    commissionBlocked: newCommissionOwed >= COMMISSION_BLOCK_THRESHOLD,
  };
}

const payCommissionSchema = z.object({
  amount: z
    .number({ error: 'Amount must be a whole number of shillings.' })
    .int('Amount must be a whole number of shillings.')
    .optional(),
  phone: z.string().optional().nullable(),
});

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(1000).optional(),
});

/**
 * T-7.1: GET /api/provider/commission
 * Runs autoConfirmDue() first, then returns the provider's commission summary and payment history (newest first).
 */
export async function getCommission(
  pool: pg.Pool,
  caller: AuthUser,
): Promise<CommissionSummaryResponse> {
  if (caller.role !== 'provider') {
    throw new AppError('FORBIDDEN', 'Only providers can view their commission summary.');
  }

  await autoConfirmDue(pool);

  const nowIso = clock.now().toISOString();
  const twoMinutesAgoIso = new Date(clock.now().getTime() - 120_000).toISOString();

  // Auto-expire stale pending payments older than 2 minutes (handset STK prompt timeout is 60s)
  await expireStalePending(pool, caller.id, nowIso, twoMinutesAgoIso);

  const profRes = await pool.query<{
    commission_owed: number;
    commission_blocked: boolean;
  }>(
    'select commission_owed, commission_blocked from public.provider_profiles where user_id = $1',
    [caller.id],
  );

  const profile = profRes.rows[0];
  if (!profile) {
    throw new AppError('NOT_FOUND', 'Provider listing not found.');
  }

  const payRes = await pool.query<DbCommissionPaymentRow>(
    `select id, provider_id, amount, phone, checkout_request_id, status, mpesa_receipt, created_at, completed_at
     from public.commission_payments
     where provider_id = $1
     order by created_at desc, id desc
     limit $2`,
    [caller.id, DEFAULT_LIST_LIMIT],
  );

  const payments = payRes.rows.map(mapPaymentRow);

  return {
    commissionOwed: profile.commission_owed,
    commissionBlocked: profile.commission_blocked,
    blockThreshold: COMMISSION_BLOCK_THRESHOLD,
    payments,
    lastPayment: payments[0] ?? null,
  };
}

/** How long an STK prompt stays open before the payment is marked failed. */
const STK_PROMPT_TTL_MS = 120_000;

/**
 * Sends the STK Push to the Safaricom sandbox. When the on-screen simulation is on and the
 * sandbox cannot be reached, the payment still starts (with a simulated CheckoutRequestID) so the
 * provider can finish the prompt on screen. With the simulation off, errors propagate as before.
 */
async function startStkPush(
  darajaService: DarajaService,
  req: StkPushRequest,
): Promise<StkPushResponse> {
  try {
    return await darajaService.initiateStkPush(req);
  } catch (err) {
    if (!darajaService.simulation) throw err;
    logger.warn({ err }, 'Safaricom sandbox unreachable; continuing with the on-screen M-Pesa simulation');
    const suffix = randomUUID().replace(/-/g, '').slice(0, 12);
    const checkoutRequestId = `ws_CO_SIM_${Date.now()}_${suffix}`;
    const merchantRequestId = `mr_SIM_${Date.now()}_${suffix.slice(0, 6)}`;
    return {
      checkoutRequestId,
      merchantRequestId,
      darajaResponse: {
        CheckoutRequestID: checkoutRequestId,
        MerchantRequestID: merchantRequestId,
        ResponseCode: '0',
        ResponseDescription: 'Simulated: Safaricom sandbox unreachable, finish the prompt on screen.',
      },
    };
  }
}

/**
 * Reference & T-7.3: POST /providers/:id/pay-commission
 * Initiates an M-PESA STK Push payment for the provider's entire commission balance.
 * Returns 201 Created with { payment, daraja_response }.
 */
export async function payCommissionById(
  pool: pg.Pool,
  caller: AuthUser,
  providerUserId: string,
  darajaService: DarajaService,
): Promise<{ payment: CommissionPaymentResponse; daraja_response: unknown }> {
  if (caller.role !== 'provider') {
    throw new AppError('FORBIDDEN', 'Only providers can pay commission.');
  }

  if (caller.id !== providerUserId) {
    throw new AppError('FORBIDDEN', 'Can only pay your own commission');
  }

  await autoConfirmDue(pool);

  // Auto-expire stale pending payments older than 2 minutes (handset STK prompt timeout is 60s)
  const nowIso = clock.now().toISOString();
  const twoMinutesAgoIso = new Date(clock.now().getTime() - 120_000).toISOString();
  await expireStalePending(pool, caller.id, nowIso, twoMinutesAgoIso);

  const profRes = await pool.query<{
    user_id: string;
    commission_owed: number;
    phone: string | null;
  }>(
    `select p.user_id, p.commission_owed, u.phone
     from public.provider_profiles p
     join public.users u on u.id = p.user_id
     where p.user_id = $1`,
    [providerUserId],
  );

  const profile = profRes.rows[0];
  if (!profile) {
    throw new AppError('NOT_FOUND', 'Provider profile not found');
  }

  if (!profile.commission_owed || Number(profile.commission_owed) <= 0) {
    throw new AppError('VALIDATION_FAILED', 'No commission owed');
  }

  const existingPending = await pool.query<{ id: string }>(
    `select id from public.commission_payments
     where provider_id = $1 and status = 'pending'`,
    [providerUserId],
  );
  if (existingPending.rows.length > 0) {
    throw new AppError('INVALID_TRANSITION', 'A payment is already pending.');
  }

  // 1. Call Daraja STK Push FIRST. If Safaricom throws, error propagates and no DB row is created.
  const stk = await startStkPush(darajaService, {
    amount: profile.commission_owed,
    accountReference: `COMMISSION-${providerUserId}`,
    transactionDesc: 'Nyeri Errands Connect commission settlement',
    providerId: providerUserId,
  });

  // 2. Insert row in commission_payments with status 'pending'
  const targetPhone = darajaService.testPhoneNumber || profile.phone || '';
  const insertRes = await pool.query<DbCommissionPaymentRow>(
    `insert into public.commission_payments (
       provider_id, amount, phone, checkout_request_id, merchant_request_id, status, created_at
     )
     values ($1, $2, $3, $4, $5, 'pending', $6)
     returning id, provider_id, amount, phone, checkout_request_id, merchant_request_id, status, mpesa_receipt, created_at, completed_at`,
    [providerUserId, profile.commission_owed, targetPhone, stk.checkoutRequestId, stk.merchantRequestId, nowIso],
  );

  return {
    payment: mapPaymentRow(insertRes.rows[0]!),
    daraja_response: stk.darajaResponse ?? { CheckoutRequestID: stk.checkoutRequestId, ResponseCode: '0' },
  };
}

/**
 * T-7.3: POST /api/provider/commission/pay
 * Compatible endpoint supporting optional amount validation and returning 202.
 */
export async function payCommission(
  pool: pg.Pool,
  caller: AuthUser,
  rawBody: unknown,
  darajaService: DarajaService,
): Promise<{ payment: CommissionPaymentResponse }> {
  if (caller.role !== 'provider') {
    throw new AppError('FORBIDDEN', 'Only providers can pay commission.');
  }

  const parsedInput = parseInput(payCommissionSchema, rawBody ?? {});

  await autoConfirmDue(pool);
  const nowIso = clock.now().toISOString();
  const twoMinutesAgoIso = new Date(clock.now().getTime() - 120_000).toISOString();

  // Auto-expire stale pending payments older than 2 minutes (handset STK prompt timeout is 60s)
  await expireStalePending(pool, caller.id, nowIso, twoMinutesAgoIso);

  const profRes = await pool.query<{
    user_id: string;
    commission_owed: number;
    phone: string | null;
  }>(
    `select p.user_id, p.commission_owed, u.phone
     from public.provider_profiles p
     join public.users u on u.id = p.user_id
     where p.user_id = $1`,
    [caller.id],
  );

  const prof = profRes.rows[0];
  if (!prof) {
    throw new AppError('NOT_FOUND', 'Provider listing not found.');
  }

  if (parsedInput.phone) {
    const normalized = normalizeKenyanPhone(parsedInput.phone);
    if (!normalized) {
      throw new AppError('VALIDATION_FAILED', 'Invalid Kenyan phone number format.', {
        phone: 'Phone must be a valid Kenyan mobile number (e.g. 0712345678, +254712345678).',
      });
    }
  }

  const existingPending = await pool.query<{ id: string }>(
    `select id from public.commission_payments
     where provider_id = $1 and status = 'pending'`,
    [caller.id],
  );
  if (existingPending.rows.length > 0) {
    throw new AppError('INVALID_TRANSITION', 'A payment is already pending.');
  }

  const amount = parsedInput.amount ?? prof.commission_owed;
  if (amount <= 0 || amount > prof.commission_owed) {
    throw new AppError(
      'PAYMENT_EXCEEDS_BALANCE',
      'Payment amount must be greater than 0 and cannot exceed your outstanding balance.',
    );
  }

  const normalizedInputPhone = parsedInput.phone
    ? normalizeKenyanPhone(parsedInput.phone)
    : null;

  const stk = await startStkPush(darajaService, {
    amount,
    accountReference: `COMMISSION-${caller.id}`,
    transactionDesc: 'Nyeri Errands Connect commission settlement',
    providerId: caller.id,
    phone: normalizedInputPhone || undefined,
  });

  const targetPhone = darajaService.testPhoneNumber || normalizedInputPhone || prof.phone || '';
  const insertRes = await pool.query<DbCommissionPaymentRow>(
    `insert into public.commission_payments (
       provider_id, amount, phone, checkout_request_id, merchant_request_id, status, created_at
     )
     values ($1, $2, $3, $4, $5, 'pending', $6)
     returning id, provider_id, amount, phone, checkout_request_id, merchant_request_id, status, mpesa_receipt, created_at, completed_at`,
    [caller.id, amount, targetPhone, stk.checkoutRequestId, stk.merchantRequestId, nowIso],
  );

  return {
    payment: mapPaymentRow(insertRes.rows[0]!),
  };
}

/**
 * T-7.3 & T-7.4: Handles an incoming Safaricom Daraja STK Push callback.
 * Idempotently updates payment status and provider profile.
 * Always returns { ResultCode: 0, ResultDesc: 'Accepted' }.
 */
export async function processDarajaCallback(
  pool: pg.Pool,
  rawBody: unknown,
  darajaService?: DarajaService,
): Promise<{ ResultCode: number; ResultDesc: string }> {
  const body = rawBody as DarajaCallbackBody | undefined;
  const stkCallback = body?.Body?.stkCallback;
  if (!stkCallback || !stkCallback.CheckoutRequestID) {
    return { ResultCode: 0, ResultDesc: 'Accepted' };
  }

  const checkoutRequestId = String(stkCallback.CheckoutRequestID).trim();
  const resultCode = typeof stkCallback.ResultCode === 'number' ? stkCallback.ResultCode : -1;
  const resultDesc = typeof stkCallback.ResultDesc === 'string' ? stkCallback.ResultDesc : '';

  let mpesaReceipt: string | null = null;
  const items = stkCallback.CallbackMetadata?.Item;
  if (Array.isArray(items)) {
    for (const item of items) {
      if (item?.Name === 'MpesaReceiptNumber' && item.Value !== undefined) {
        mpesaReceipt = String(item.Value);
      }
    }
  }

  if (darajaService && rawBody && typeof rawBody === 'object') {
    darajaService.setLastCallbackBody(rawBody as DarajaCallbackBody);
  }

  logger.info(
    {
      checkoutRequestId,
      resultCode,
    },
    'Processing Daraja STK callback',
  );

  const nowIso = clock.now().toISOString();

  let failedNotice: { providerId: string; amount: number; reason: FailReason } | null = null;
  await withTransaction(pool, async (client) => {
    const payRes = await client.query<{
      id: string;
      provider_id: string;
      amount: number;
      status: PaymentStatus;
    }>(
      `select id, provider_id, amount, status
       from public.commission_payments
       where checkout_request_id = $1
       for update`,
      [checkoutRequestId],
    );

    const payment = payRes.rows[0];
    if (!payment) {
      logger.info({ checkoutRequestId }, 'Accepted - no matching record');
      return;
    }

    // Hardening: only act on a payment whose status is still 'pending'
    if (payment.status !== 'pending') {
      logger.info({ checkoutRequestId, status: payment.status }, 'Payment already finalized, skipping');
      return;
    }

    if (resultCode === 0) {
      await client.query(
        `update public.commission_payments
         set status = 'success',
             mpesa_receipt = coalesce($1, mpesa_receipt),
             result_code = $2,
             result_desc = $3,
             completed_at = $4
         where id = $5`,
        [mpesaReceipt, resultCode, resultDesc, nowIso, payment.id],
      );

      // Lock provider profile and reduce commission_owed
      const profRes = await client.query<{ commission_owed: number }>(
        'select commission_owed from public.provider_profiles where user_id = $1 for update',
        [payment.provider_id],
      );
      const currentOwed = profRes.rows[0]?.commission_owed ?? 0;
      const { newCommissionOwed, commissionBlocked } = applyCommissionPaymentMath(
        currentOwed,
        payment.amount,
      );

      await client.query(
        `update public.provider_profiles
         set commission_owed = $1,
             commission_blocked = $2,
             is_available = true,
             updated_at = $3
         where user_id = $4`,
        [newCommissionOwed, commissionBlocked, nowIso, payment.provider_id],
      );

      // create notification for provider: kind 'payment_settled'
      await client.query(
        `insert into public.notifications (user_id, kind, message, created_at)
         values ($1, 'payment_settled', $2, $3)
         on conflict on constraint notifications_unique do nothing`,
        [
          payment.provider_id,
          `Your commission payment of KES ${payment.amount} was successful. Your account is now active.`,
          nowIso,
        ],
      );
    } else {
      const finalStatus = resultCode === 1032 ? 'cancelled' : 'failed';
      await client.query(
        `update public.commission_payments
         set status = $1,
             result_code = $2,
             result_desc = $3,
             completed_at = $4
         where id = $5`,
        [finalStatus, resultCode, resultDesc, nowIso, payment.id],
      );
      failedNotice = { providerId: payment.provider_id, amount: Number(payment.amount), reason: finalStatus };
    }
  });

  // After the payment status is saved, so the notice can never undo it.
  const notice = failedNotice as { providerId: string; amount: number; reason: FailReason } | null;
  if (notice) await tellPaymentFailed(pool, notice.providerId, notice.amount, notice.reason, nowIso);

  return { ResultCode: 0, ResultDesc: 'Accepted' };
}

const simulateSchema = z.object({
  outcome: z.enum(['success', 'cancelled']),
});

/**
 * POST /api/provider/commission/payments/:id/simulate
 * Finishes a pending STK prompt from the on-screen M-Pesa simulation (project demo only).
 * Builds the same stkCallback body Safaricom sends and runs it through processDarajaCallback,
 * so the balance, unblock and notification follow exactly the real path. Idempotent: if the
 * payment was already finalised (e.g. the real sandbox callback arrived first), it is returned
 * unchanged.
 */
export async function simulateStkResult(
  pool: pg.Pool,
  caller: AuthUser,
  paymentId: string,
  rawBody: unknown,
  darajaService: DarajaService,
): Promise<{ payment: CommissionPaymentResponse }> {
  if (caller.role !== 'provider') {
    throw new AppError('FORBIDDEN', 'Only providers can pay commission.');
  }
  if (!darajaService.simulation) {
    throw new AppError('NOT_FOUND', 'Not found.');
  }
  const { outcome } = parseInput(simulateSchema, rawBody ?? {});

  const selectSql = `select id, provider_id, amount, phone, checkout_request_id, merchant_request_id,
            status, mpesa_receipt, created_at, completed_at
     from public.commission_payments
     where id::text = $1 and provider_id = $2`;
  const found = await pool.query<DbCommissionPaymentRow & { merchant_request_id: string | null }>(
    selectSql,
    [paymentId, caller.id],
  );
  const row = found.rows[0];
  if (!row) {
    throw new AppError('NOT_FOUND', 'Payment not found.');
  }
  if (row.status !== 'pending') {
    return { payment: mapPaymentRow(row) };
  }
  if (!row.checkout_request_id) {
    throw new AppError('INVALID_TRANSITION', 'This payment has no M-Pesa prompt to finish.');
  }

  const createdMs = new Date(row.created_at).getTime();
  if (clock.now().getTime() - createdMs > STK_PROMPT_TTL_MS) {
    const nowIso = clock.now().toISOString();
    const expired = await pool.query(
      `update public.commission_payments
       set status = 'failed', completed_at = $1
       where id = $2 and status = 'pending'`,
      [nowIso, row.id],
    );
    if (expired.rowCount) await tellPaymentFailed(pool, row.provider_id, Number(row.amount), 'expired', nowIso);
    throw new AppError('INVALID_TRANSITION', 'This M-Pesa prompt has expired. Please try again.');
  }

  const body = buildSyntheticCallbackBody({
    checkoutRequestId: row.checkout_request_id,
    merchantRequestId: row.merchant_request_id ?? `mr_SIM_${Date.now()}`,
    amount: Number(row.amount),
    phone: row.phone || '254700000000',
    outcome,
  });
  // Mark it in the audit trail; the rest is identical to Safaricom's payload.
  const cb = body.Body?.stkCallback;
  if (cb) cb.ResultDesc = `${cb.ResultDesc ?? ''} (sandbox simulation)`;
  await processDarajaCallback(pool, body, darajaService);

  const after = await pool.query<DbCommissionPaymentRow>(selectSql, [paymentId, caller.id]);
  return { payment: mapPaymentRow(after.rows[0]!) };
}

/**
 * T-7.4: GET /api/admin/commission-payments
 * Returns { payments, owing } where owing lists providers with a balance or a block.
 */
export async function listCommissionPayments(
  pool: pg.Pool,
  caller: AuthUser,
  rawQuery: unknown = {},
): Promise<AdminCommissionPaymentsResponse> {
  if (caller.role !== 'admin') {
    throw new AppError('FORBIDDEN', 'Only admins can view commission payments.');
  }

  const { limit } = parseInput(listQuerySchema, rawQuery ?? {});
  const maxRows = limit ?? DEFAULT_LIST_LIMIT;

  await autoConfirmDue(pool);

  const payRes = await pool.query<{
    id: string;
    provider_id: string;
    provider_name: string;
    phone: string;
    amount: number;
    status: PaymentStatus;
    mpesa_receipt: string | null;
    checkout_request_id: string | null;
    created_at: Date | string;
    completed_at: Date | string | null;
  }>(
    `select cp.id, cp.provider_id, u.name as provider_name,
            cp.phone, cp.amount, cp.status, cp.mpesa_receipt, cp.checkout_request_id, cp.created_at, cp.completed_at
     from public.commission_payments cp
     join public.users u on u.id = cp.provider_id
     order by cp.created_at desc, cp.id desc
     limit $1`,
    [maxRows],
  );

  const owingRes = await pool.query<{
    user_id: string;
    name: string;
    phone: string | null;
    service_type: ServiceType;
    area: Area;
    is_available: boolean;
    completed_count: number;
    commission_owed: number;
    commission_blocked: boolean;
  }>(
    `select p.user_id, u.name, u.phone, p.service_type, p.area, p.is_available,
            p.completed_count, p.commission_owed, p.commission_blocked
     from public.provider_profiles p
     join public.users u on u.id = p.user_id
     where p.commission_owed > 0 or p.commission_blocked = true
     order by p.commission_owed desc, p.user_id asc`,
  );

  return {
    payments: payRes.rows.map((row) => ({
      id: row.id,
      provider: {
        userId: row.provider_id,
        name: row.provider_name,
      },
      phone: row.phone,
      amount: row.amount,
      status: row.status,
      mpesaReceipt: row.mpesa_receipt,
      checkoutRequestId: row.checkout_request_id,
      createdAt: toIso(row.created_at)!,
      completedAt: toIso(row.completed_at),
    })),
    owing: owingRes.rows.map((row) => ({
      userId: row.user_id,
      name: row.name,
      phone: row.phone,
      serviceType: row.service_type,
      area: row.area,
      isAvailable: row.is_available,
      completedCount: row.completed_count,
      commissionOwed: row.commission_owed,
      commissionBlocked: row.commission_blocked,
    })),
  };
}
