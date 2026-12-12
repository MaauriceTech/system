import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import type pg from 'pg';
import sharp from 'sharp';
import {
  AUTO_CONFIRM_GRACE_HOURS,
  COMMISSION_BLOCK_THRESHOLD,
  DEFAULT_LIST_LIMIT,
  EXPRESS_RESPONSE_MINUTES,
  HELP_AFTER_HOURS,
  REPORT_WINDOW_DAYS,
  MAX_PROOF_BYTES,
  MAX_PROOF_WIDTH,
  STANDARD_RESPONSE_MINUTES,
  type Area,
  type ServiceType,
} from '../config/constants.js';
import { withTransaction } from '../db/pool.js';
import { STRIKE_HIDDEN_SQL, fmtDate, isStrikeHidden } from './strikeService.js';
import { clock } from '../lib/clock.js';
import { AppError, parseInput } from '../lib/errors.js';
import type { AuthUser, Role } from '../middleware/auth.js';
import {
  computeApplicableFee,
  getRetryExcludedProviders,
  isCandidateVisible,
  type ProviderCandidate,
} from './providerService.js';
import {
  applyCustomerLadder,
  isFreeCancel,
  isFreeHandback,
  notify,
  notifyCommissionCrossing,
  recordConduct,
  runConductSweeps,
  startDueAt,
} from './conductService.js';
import {
  validateCreateErrandInput,
  validateUpdateErrandStatusInput,
  type ErrandAction,
} from './validation.js';
import { newRequestMessage } from './emailService.js';

export type ErrandStatus =
  'pending' | 'accepted' | 'rejected' | 'in_progress' | 'completed' | 'confirmed' | 'cancelled';

export type Urgency = 'standard' | 'scheduled' | 'express';

export interface ErrandResponse {
  id: string;
  customerId: string;
  providerId: string;
  retryOf: string | null;
  serviceType: ServiceType;
  area: Area;
  urgency: Urgency;
  scheduledFor: string | null;
  description: string;
  status: ErrandStatus;
  serviceFee: number;
  commissionAmount: number | null;
  completedAt: string | null;
  autoConfirmed: boolean;
  proofUrl: string | null;
  createdAt: string;
  customer: { id: string; name: string; avatarUrl?: string | null; phone?: string };
  provider: { id: string; name: string; avatarUrl?: string | null; phone?: string };
  providerProfile: {
    userId: string;
    serviceType: ServiceType;
    area: Area;
    price: number;
    expressFee: number | null;
    avatarUrl?: string | null;
    isAvailable: boolean;
    expressEligible: boolean;
    adminVerified: boolean;
    acceptsExpress: boolean;
    rating: number;
    ratingCount: number;
    completedCount: number;
  } | null;
  isUnresponsive: boolean;
  providerPaused: boolean;
  /** Confirmed errands only: last moment the customer can report a problem. */
  reportOpenUntil: string | null;
  /** A: when the runner accepted, and the time they must tap Start by. */
  acceptedAt: string | null;
  startDueAt: string | null;
  /** A: accepted but not started after the deadline. The customer can cancel for free. */
  startOverdue: boolean;
  /** G (customer) / C (provider): cancelling or handing back now is free and not recorded. */
  cancelIsFree: boolean;
  handbackIsFree: boolean;
  /** C/D/G: who ended the errand and why (e.g. provider + emergency, admin + suspended). */
  endedBy: 'customer' | 'provider' | 'admin' | 'system' | null;
  endedReason: string | null;
  /** B (small): when the runner tapped Start, and when the customer's Get help button opens. */
  startedAt: string | null;
  helpAvailableAt: string | null;
  canGetHelp: boolean;
  responseDueAt: string;
  chatOpen: boolean;
  canRate: boolean;
  rating: { score: number; comment: string | null } | null;
  allowedActions: ErrandAction[];
}

export interface ProofStorageAdapter {
  uploadProof(path: string, buffer: Buffer, contentType: string): Promise<void>;
  createSignedProofUrl(path: string): Promise<string | null>;
}

export function createSupabaseProofStorage(supabaseAdmin: SupabaseClient): ProofStorageAdapter {
  return {
    async uploadProof(path, buffer, contentType) {
      const { error } = await supabaseAdmin.storage.from('proofs').upload(path, buffer, {
        contentType,
        upsert: true,
      });
      if (error) {
        throw new Error(`Failed to upload proof photo: ${error.message}`);
      }
    },
    async createSignedProofUrl(path) {
      const { data, error } = await supabaseAdmin.storage
        .from('proofs')
        .createSignedUrl(path, 3600);
      if (error || !data?.signedUrl) return null;
      return data.signedUrl;
    },
  };
}

/**
 * Computes 10% commission rounded half up to a whole shilling using pure integer arithmetic.
 * Examples:
 * - KES 350 -> commission 35, providerEarnings 315
 * - KES 225 -> commission 23, providerEarnings 202
 * - KES 155 -> commission 16, providerEarnings 139
 * - KES 175 -> commission 18, providerEarnings 157
 */
export function calculateCommission(serviceFee: number): {
  commissionAmount: number;
  providerEarnings: number;
} {
  const commissionAmount = Math.floor((serviceFee + 5) / 10);
  const providerEarnings = serviceFee - commissionAmount;
  return { commissionAmount, providerEarnings };
}

export function computeResponseWindow(
  createdAt: Date | string,
  status: ErrandStatus,
  urgency: Urgency,
  now: Date,
): { responseDueAt: string; isUnresponsive: boolean } {
  const createdMs = createdAt instanceof Date ? createdAt.getTime() : new Date(createdAt).getTime();
  // Express 15 min; Standard and Scheduled 1 h 30 min (Scheduled is booked at least 4 h ahead).
  const dueMs =
    createdMs +
    (urgency === 'express' ? EXPRESS_RESPONSE_MINUTES * 60_000 : STANDARD_RESPONSE_MINUTES * 60_000);
  return {
    responseDueAt: new Date(dueMs).toISOString(),
    isUnresponsive: status === 'pending' && now.getTime() >= dueMs,
  };
}

export function isChatOpen(status: ErrandStatus): boolean {
  return (
    status === 'accepted' ||
    status === 'in_progress' ||
    status === 'completed'
  );
}

const TRANSITION_RULES: Record<
  ErrandAction,
  { from: ErrandStatus[]; to: ErrandStatus; role: 'customer' | 'provider' }
> = {
  accept: { from: ['pending'], to: 'accepted', role: 'provider' },
  handback: { from: ['accepted'], to: 'cancelled', role: 'provider' },
  reject: { from: ['pending'], to: 'rejected', role: 'provider' },
  cancel: { from: ['pending', 'accepted'], to: 'cancelled', role: 'customer' },
  start: { from: ['accepted'], to: 'in_progress', role: 'provider' },
  complete: { from: ['in_progress'], to: 'completed', role: 'provider' },
  confirm: { from: ['completed'], to: 'confirmed', role: 'customer' },
};

export function getAllowedActions(
  status: ErrandStatus,
  customerId: string,
  providerId: string,
  caller: { id: string; role: Role },
): ErrandAction[] {
  const actions: ErrandAction[] = [];
  for (const [action, rule] of Object.entries(TRANSITION_RULES) as [
    ErrandAction,
    (typeof TRANSITION_RULES)[ErrandAction],
  ][]) {
    if (!rule.from.includes(status)) continue;
    if (rule.role === 'customer' && caller.role === 'customer' && caller.id === customerId) {
      actions.push(action);
    } else if (rule.role === 'provider' && caller.role === 'provider' && caller.id === providerId) {
      actions.push(action);
    }
  }
  return actions;
}

export function shouldAutoConfirmAt(
  status: ErrandStatus,
  completedAt: Date | string | null,
  now: Date,
): boolean {
  if (status !== 'completed' || !completedAt) return false;
  const completedMs =
    completedAt instanceof Date ? completedAt.getTime() : new Date(completedAt).getTime();
  return now.getTime() - completedMs >= AUTO_CONFIRM_GRACE_HOURS * 3_600_000;
}

interface DbErrandJoinedRow {
  id: string;
  customer_id: string;
  provider_id: string;
  retry_of: string | null;
  service_type: ServiceType;
  area: Area;
  urgency: Urgency;
  scheduled_for: Date | string | null;
  description: string;
  status: ErrandStatus;
  service_fee: number;
  commission_amount: number | null;
  completed_at: Date | string | null;
  auto_confirmed: boolean;
  proof_path: string | null;
  created_at: Date | string;
  accepted_at: Date | string | null;
  started_at: Date | string | null;
  provider_status: string | null;
  ended_by: 'customer' | 'provider' | 'admin' | 'system' | null;
  ended_reason: string | null;
  customer_name: string;
  customer_phone: string | null;
  customer_avatar_url: string | null;
  provider_name: string;
  provider_phone: string | null;
  provider_avatar_url: string | null;
  pp_service_type: ServiceType | null;
  pp_area: Area | null;
  pp_price: number | null;
  pp_express_fee: number | null;
  pp_avatar_url: string | null;
  pp_is_available: boolean | null;
  pp_express_eligible: boolean | null;
  pp_admin_verified: boolean | null;
  pp_accepts_express: boolean | null;
  pp_commission_blocked: boolean | null;
  pp_strike_paused_until: Date | string | null;
  pp_strike_review_required: boolean | null;
  updated_at: Date | string;
  pp_rating: string | number | null;
  pp_rating_count: number | null;
  pp_completed_count: number | null;
  rating_score: number | null;
  rating_comment: string | null;
}

function toIso(d: Date | string | null): string | null {
  if (!d) return null;
  return d instanceof Date ? d.toISOString() : new Date(d).toISOString();
}

async function mapErrandRow(
  row: DbErrandJoinedRow,
  caller: AuthUser,
  storage?: ProofStorageAdapter,
): Promise<ErrandResponse> {
  const now = clock.now();
  const window = computeResponseWindow(row.created_at, row.status, row.urgency, now);
  const responseDueAt = window.responseDueAt;
  // A pending request to a provider whose listing is paused for unpaid commission can never be
  // accepted while the pause lasts, so the customer is free to pick another runner straight away.
  // The reason (commission) is not shown to the customer.
  // Same for an Express request whose provider has since lost Express (e.g. an upheld report).
  const providerPaused =
    row.status === 'pending' &&
    (Boolean(row.pp_commission_blocked) ||
      isStrikeHidden(row.pp_strike_paused_until, row.pp_strike_review_required, now) ||
      (row.urgency === 'express' && !row.pp_express_eligible));
  // Problem reports: open while the errand is live, and for 7 days after it is confirmed.
  const reportOpenUntil =
    row.status === 'confirmed'
      ? new Date(new Date(row.updated_at).getTime() + REPORT_WINDOW_DAYS * 86_400_000).toISOString()
      : null;
  const isUnresponsive = window.isUnresponsive || providerPaused;
  const due = row.status === 'accepted' ? startDueAt(row.urgency, row.accepted_at, row.scheduled_for) : null;
  const startOverdue = due !== null && now.getTime() >= due.getTime();
  const helpFrom = row.started_at ?? row.accepted_at ?? row.updated_at;
  const helpAvailableAt =
    row.status === 'in_progress'
      ? row.provider_status === 'suspended'
        ? toIso(row.updated_at)
        : new Date(new Date(helpFrom).getTime() + HELP_AFTER_HOURS * 3_600_000).toISOString()
      : null;
  const canGetHelp =
    caller.role === 'customer' &&
    caller.id === row.customer_id &&
    helpAvailableAt !== null &&
    now.getTime() >= new Date(helpAvailableAt).getTime();
  const rating =
    row.rating_score !== null ? { score: row.rating_score, comment: row.rating_comment } : null;
  const canRate =
    caller.role === 'customer' &&
    caller.id === row.customer_id &&
    row.status === 'confirmed' &&
    rating === null;

  let proofUrl: string | null = null;
  if (row.proof_path && storage) {
    proofUrl = await storage.createSignedProofUrl(row.proof_path);
  }

  // Phone numbers are shared only while the errand is live (accepted -> awaiting
  // confirmation). Once it is confirmed, cancelled or declined they are hidden again
  // (Data Protection Act 2019: keep personal data no longer than needed). Admins keep access.
  const canSharePhones =
    caller.role === 'admin' ||
    row.status === 'accepted' ||
    row.status === 'in_progress' ||
    row.status === 'completed';

  return {
    id: row.id,
    customerId: row.customer_id,
    providerId: row.provider_id,
    retryOf: row.retry_of,
    serviceType: row.service_type,
    area: row.area,
    urgency: row.urgency,
    scheduledFor: toIso(row.scheduled_for),
    description: row.description,
    status: row.status,
    serviceFee: row.service_fee,
    commissionAmount: row.commission_amount,
    completedAt: toIso(row.completed_at),
    autoConfirmed: row.auto_confirmed,
    proofUrl,
    createdAt: toIso(row.created_at)!,
    customer: {
      id: row.customer_id,
      name: row.customer_name,
      avatarUrl: row.customer_avatar_url ?? null,
      ...(canSharePhones && row.customer_phone ? { phone: row.customer_phone } : {}),
    },
    provider: {
      id: row.provider_id,
      name: row.provider_name,
      avatarUrl: row.pp_avatar_url ?? row.provider_avatar_url ?? null,
      ...(canSharePhones && row.provider_phone ? { phone: row.provider_phone } : {}),
    },
    providerProfile: row.pp_service_type
      ? {
          userId: row.provider_id,
          serviceType: row.pp_service_type,
          area: row.pp_area!,
          price: row.pp_price!,
          expressFee: row.pp_express_fee,
          avatarUrl: row.pp_avatar_url ?? row.provider_avatar_url ?? null,
          isAvailable: Boolean(row.pp_is_available),
          expressEligible: Boolean(row.pp_express_eligible),
          adminVerified: Boolean(row.pp_admin_verified),
          acceptsExpress: Boolean(row.pp_accepts_express),
          rating: Number(row.pp_rating ?? 0),
          ratingCount: row.pp_rating_count ?? 0,
          completedCount: row.pp_completed_count ?? 0,
        }
      : null,
    isUnresponsive,
    providerPaused,
    reportOpenUntil,
    acceptedAt: toIso(row.accepted_at),
    startDueAt: due ? due.toISOString() : null,
    startOverdue,
    cancelIsFree:
      row.status === 'pending' ||
      (row.status === 'accepted' &&
        (startOverdue || isFreeCancel(row.urgency, row.accepted_at, row.scheduled_for, now))),
    handbackIsFree:
      row.status === 'accepted' && isFreeHandback(row.urgency, row.accepted_at, row.scheduled_for, now),
    endedBy: row.ended_by ?? null,
    endedReason: row.ended_reason ?? null,
    startedAt: toIso(row.started_at),
    helpAvailableAt,
    canGetHelp,
    responseDueAt,
    chatOpen: isChatOpen(row.status),
    canRate,
    rating,
    allowedActions: getAllowedActions(row.status, row.customer_id, row.provider_id, caller),
  };
}

const ERRAND_SELECT_SQL = `
  select e.id, e.customer_id, e.provider_id, e.retry_of, e.service_type, e.area,
         e.urgency, e.scheduled_for, e.description, e.status, e.service_fee,
         e.commission_amount, e.completed_at, e.auto_confirmed, e.proof_path, e.created_at,
         e.accepted_at, e.started_at, e.ended_by, e.ended_reason, p.status as provider_status,
         c.name as customer_name,
         c.phone as customer_phone,
         c.avatar_url as customer_avatar_url,
         p.name as provider_name,
         p.phone as provider_phone,
         p.avatar_url as provider_avatar_url,
         pp.service_type as pp_service_type,
         pp.area as pp_area,
         pp.price as pp_price,
         pp.express_fee as pp_express_fee,
         pp.avatar_url as pp_avatar_url,
         pp.is_available as pp_is_available,
         pp.express_eligible as pp_express_eligible,
         pp.admin_verified as pp_admin_verified,
         pp.accepts_express as pp_accepts_express,
         pp.commission_blocked as pp_commission_blocked,
         pp.strike_paused_until as pp_strike_paused_until,
         pp.strike_review_required as pp_strike_review_required,
         e.updated_at,
         pp.rating as pp_rating,
         pp.rating_count as pp_rating_count,
         pp.completed_count as pp_completed_count,
         r.score as rating_score,
         r.comment as rating_comment
  from public.errands e
  join public.users c on c.id = e.customer_id
  join public.users p on p.id = e.provider_id
  left join public.provider_profiles pp on pp.user_id = e.provider_id
  left join public.ratings r on r.errand_id = e.id
`;

/**
 * Executes confirmation inside an open transaction with a row lock on the errand.
 * Idempotent: if the errand is already confirmed or the transaction row exists, does nothing.
 */
export async function confirmErrandInTx(
  client: pg.PoolClient,
  errandId: string,
  isAutoConfirm: boolean,
  nowIso: string,
): Promise<boolean> {
  const locked = await client.query<{
    id: string;
    provider_id: string;
    status: ErrandStatus;
    service_fee: number;
  }>('select id, provider_id, status, service_fee from public.errands where id = $1 for update', [
    errandId,
  ]);
  const errand = locked.rows[0];
  if (!errand || errand.status !== 'completed') {
    return false;
  }

  const { commissionAmount, providerEarnings } = calculateCommission(errand.service_fee);
  const owedBeforeRes = await client.query<{ commission_owed: number }>(
    'select commission_owed from public.provider_profiles where user_id = $1',
    [errand.provider_id],
  );
  const owedBefore = owedBeforeRes.rows[0]?.commission_owed ?? 0;

  const txInsert = await client.query<{ id: string }>(
    `insert into public.transactions (errand_id, service_fee, commission_amount, provider_earnings, created_at)
     values ($1, $2, $3, $4, $5)
     on conflict (errand_id) do nothing
     returning id`,
    [errand.id, errand.service_fee, commissionAmount, providerEarnings, nowIso],
  );
  if (txInsert.rowCount === 0) {
    return false;
  }

  await client.query(
    `update public.errands
     set status = 'confirmed',
         commission_amount = $1,
         auto_confirmed = $2,
         updated_at = $3
     where id = $4`,
    [commissionAmount, isAutoConfirm, nowIso, errand.id],
  );

  await client.query(
    `update public.provider_profiles
     set commission_owed = commission_owed + $1,
         completed_count = completed_count + 1,
         commission_blocked = (commission_owed + $1) >= $2,
         updated_at = $3
     where user_id = $4`,
    [commissionAmount, COMMISSION_BLOCK_THRESHOLD, nowIso, errand.provider_id],
  );

  // J: save a reminder in the bell when this errand takes the balance past 250, 400 or 500.
  await notifyCommissionCrossing(
    client,
    errand.provider_id,
    owedBefore,
    owedBefore + commissionAmount,
    nowIso,
  );

  return true;
}

/**
 * Lazy auto-confirmation: finds completed errands where AUTO_CONFIRM_GRACE_HOURS (48h)
 * have elapsed since completed_at and confirms each one idempotently.
 */
export async function autoConfirmDue(pool: pg.Pool): Promise<number> {
  const now = clock.now();
  const cutoffIso = new Date(now.getTime() - AUTO_CONFIRM_GRACE_HOURS * 3_600_000).toISOString();

  const dueRes = await pool.query<{ id: string }>(
    `select id from public.errands
     where status = 'completed'
       and completed_at is not null
       and completed_at <= $1`,
    [cutoffIso],
  );

  let confirmedCount = 0;
  for (const row of dueRes.rows) {
    const didConfirm = await withTransaction(pool, (client) =>
      confirmErrandInTx(client, row.id, true, now.toISOString()),
    );
    if (didConfirm) confirmedCount += 1;
  }
  // A, F, J: start deadlines, automatic offline and repeated commission reminders.
  await runConductSweeps(pool);
  return confirmedCount;
}

async function fetchErrandById(
  queryable: Pick<pg.Pool, 'query'>,
  errandId: string,
): Promise<DbErrandJoinedRow | null> {
  const res = await queryable.query<DbErrandJoinedRow>(`${ERRAND_SELECT_SQL} where e.id = $1`, [
    errandId,
  ]);
  return res.rows[0] ?? null;
}

const uuidSchema = z.string().uuid();
const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(1000).optional(),
});

/**
 * POST /api/errands: creates a new errand inside a transaction:
 * 1. Validates input.
 * 2. If retryOf is given, verifies it belongs to caller and is either rejected or pending+unresponsive.
 * 3. Locks the provider's profile row and re-runs the full compatibility check.
 * 4. Checks for a duplicate pending request.
 * 5. Inserts the errand with status 'pending' and cancels the earlier unresponsive pending errand if applicable.
 */
export async function createErrand(
  pool: pg.Pool,
  caller: AuthUser,
  rawInput: unknown,
  storage?: ProofStorageAdapter,
): Promise<ErrandResponse> {
  if (caller.role !== 'customer') {
    throw new AppError('FORBIDDEN', 'Only customers can create errands.');
  }

  const input = validateCreateErrandInput(rawInput);
  const now = clock.now();
  const nowIso = now.toISOString();

  const newErrandId = await withTransaction(pool, async (client) => {
    let excludedProviderIds = new Set<string>();
    let cancelRetryErrandId: string | null = null;
    let retryTimedOut = false;

    // G: customers with 3 late cancels in 30 days cannot send Express requests for 14 days.
    if (input.urgency === 'express') {
      const blk = await client.query<{ express_blocked_until: Date | null }>(
        'select express_blocked_until from public.users where id = $1',
        [caller.id],
      );
      const until = blk.rows[0]?.express_blocked_until;
      if (until && new Date(until).getTime() > now.getTime()) {
        throw new AppError(
          'EXPRESS_BLOCKED',
          `Express is paused on your account until ${fmtDate(new Date(until))} because of late cancellations. Standard and Scheduled requests still work.`,
        );
      }
    }

    if (input.retryOf) {
      const retryInfo = await getRetryExcludedProviders(client, caller.id, input.retryOf);
      const head = retryInfo.headErrand;
      const { isUnresponsive } = computeResponseWindow(
        head.created_at,
        head.status as ErrandStatus,
        head.urgency,
        now,
      );

      const headProv = await client.query<{ commission_blocked: boolean; express_eligible: boolean }>(
        `select (commission_blocked or ${STRIKE_HIDDEN_SQL('provider_profiles')}) as commission_blocked,
                express_eligible
         from public.provider_profiles where user_id = $1`,
        [head.provider_id],
      );
      const hp = headProv.rows[0];
      const headPaused =
        head.status === 'pending' &&
        (Boolean(hp?.commission_blocked) || (head.urgency === 'express' && !hp?.express_eligible));
      const canRetryPending = head.status === 'pending' && (isUnresponsive || headPaused);

      if (head.status !== 'rejected' && head.status !== 'cancelled' && !canRetryPending) {
        throw new AppError(
          'VALIDATION_FAILED',
          'Retry is only allowed for a rejected or unresponsive pending errand.',
          {
            retryOf: 'Errand must be rejected or pending and unresponsive.',
          },
        );
      }

      excludedProviderIds = retryInfo.excludedProviderIds;
      if (canRetryPending) {
        cancelRetryErrandId = head.id;
        retryTimedOut = isUnresponsive && !headPaused;
      }
    }

    // Lock the provider's profile row and load their user status
    const provRes = await client.query<{
      user_id: string;
      name: string;
      user_status: 'active' | 'suspended';
      service_type: ServiceType;
      area: Area;
      price: number;
      express_fee: number | null;
      is_available: boolean;
      express_eligible: boolean;
      accepts_express: boolean;
      commission_blocked: boolean;
      rating: string | number;
      rating_count: number;
      completed_count: number;
      admin_verified: boolean;
      strike_paused_until: Date | null;
      strike_review_required: boolean;
    }>(
      `select p.user_id, u.name, u.status as user_status,
              p.service_type, p.area, p.price, p.express_fee,
              p.is_available, p.express_eligible, p.accepts_express,
              p.commission_blocked, p.rating, p.rating_count, p.completed_count, p.admin_verified,
              p.strike_paused_until, p.strike_review_required
       from public.provider_profiles p
       join public.users u on u.id = p.user_id
       where p.user_id = $1 and u.role = 'provider'
       for update of p`,
      [input.providerId],
    );

    const provRow = provRes.rows[0];
    if (!provRow) {
      throw new AppError(
        'PROVIDER_NO_LONGER_AVAILABLE',
        'This provider is no longer available for the requested errand.',
      );
    }

    const candidate: ProviderCandidate = {
      userId: provRow.user_id,
      name: provRow.name,
      userStatus: provRow.user_status,
      serviceType: provRow.service_type,
      area: provRow.area,
      price: provRow.price,
      expressFee: provRow.express_fee,
      isAvailable: provRow.is_available,
      expressEligible: provRow.express_eligible,
      acceptsExpress: provRow.accepts_express,
      commissionBlocked: provRow.commission_blocked,
      rating: Number(provRow.rating),
      ratingCount: provRow.rating_count,
      completedCount: provRow.completed_count,
      adminVerified: provRow.admin_verified,
      // Strikes: a hidden runner can't be requested directly either.
      strikePaused: isStrikeHidden(provRow.strike_paused_until, provRow.strike_review_required),
    };

    const compatible =
      !excludedProviderIds.has(candidate.userId) &&
      isCandidateVisible(candidate) &&
      candidate.serviceType === input.serviceType &&
      candidate.area === input.area &&
      (input.urgency !== 'express' || (candidate.expressEligible && candidate.acceptsExpress));

    if (!compatible) {
      throw new AppError(
        'PROVIDER_NO_LONGER_AVAILABLE',
        'This provider is no longer available for the requested errand.',
      );
    }

    // Check duplicate pending request before insert (partial unique index also guards this at DB level)
    const dupRes = await client.query<{ id: string }>(
      `select id from public.errands
       where customer_id = $1
         and provider_id = $2
         and service_type = $3
         and area = $4
         and md5(description) = md5($5)
         and status = 'pending'`,
      [caller.id, input.providerId, input.serviceType, input.area, input.description],
    );
    if (dupRes.rows.length > 0) {
      throw new AppError(
        'DUPLICATE_REQUEST',
        'You already have an identical pending errand request with this provider.',
      );
    }

    const serviceFee = computeApplicableFee(candidate.price, candidate.expressFee, input.urgency);

    if (cancelRetryErrandId) {
      await client.query(
        `update public.errands
         set status = 'cancelled', updated_at = $1, ended_by = $3, ended_reason = $4
         where id = $2 and status = 'pending'`,
        [
          nowIso,
          cancelRetryErrandId,
          retryTimedOut ? 'system' : 'customer',
          retryTimedOut ? 'timed_out' : 'runner_unavailable',
        ],
      );
    }

    try {
      const insertRes = await client.query<{ id: string }>(
        `insert into public.errands (
           customer_id, provider_id, retry_of, service_type, area, urgency,
           scheduled_for, description, status, service_fee, created_at, updated_at
         )
         values ($1, $2, $3, $4, $5, $6, $7, $8, 'pending', $9, $10, $10)
         returning id`,
        [
          caller.id,
          input.providerId,
          input.retryOf,
          input.serviceType,
          input.area,
          input.urgency,
          input.scheduledFor,
          input.description,
          serviceFee,
          nowIso,
        ],
      );
      const createdId = insertRes.rows[0]!.id;
      // Email the runner so they can reply before the request expires (sent by the email outbox).
      await client.query(
        `insert into public.email_outbox (user_id, errand_id, kind, message, created_at, updated_at)
         values ($1, $2, 'new_request', $3, $4, $4)`,
        [
          input.providerId,
          createdId,
          newRequestMessage({
            urgency: input.urgency,
            serviceType: input.serviceType,
            area: input.area,
            replyMinutes:
              input.urgency === 'express' ? EXPRESS_RESPONSE_MINUTES : STANDARD_RESPONSE_MINUTES,
          }),
          nowIso,
        ],
      );
      return createdId;
    } catch (err) {
      if ((err as { code?: string }).code === '23505') {
        throw new AppError(
          'DUPLICATE_REQUEST',
          'You already have an identical pending errand request with this provider.',
        );
      }
      throw err;
    }
  });

  const joined = await fetchErrandById(pool, newErrandId);
  if (!joined) {
    throw new Error('Created errand could not be loaded.');
  }
  return mapErrandRow(joined, caller, storage);
}

/**
 * GET /api/errands: lists the caller's errands (customer or provider), newest first.
 * Runs autoConfirmDue() first.
 */
export async function listMyErrands(
  pool: pg.Pool,
  caller: AuthUser,
  rawQuery: unknown = {},
  storage?: ProofStorageAdapter,
): Promise<ErrandResponse[]> {
  if (caller.role !== 'customer' && caller.role !== 'provider') {
    throw new AppError('FORBIDDEN', 'Only customers and providers can list their errands.');
  }

  const { limit } = parseInput(listQuerySchema, rawQuery ?? {});
  const maxRows = limit ?? DEFAULT_LIST_LIMIT;

  await autoConfirmDue(pool);

  const filterCol = caller.role === 'customer' ? 'e.customer_id' : 'e.provider_id';
  const res = await pool.query<DbErrandJoinedRow>(
    `${ERRAND_SELECT_SQL}
     where ${filterCol} = $1
     order by e.created_at desc, e.id desc
     limit $2`,
    [caller.id, maxRows],
  );

  return Promise.all(res.rows.map((row) => mapErrandRow(row, caller, storage)));
}

/**
 * GET /api/admin/errands: lists all errands for admin oversight, newest first.
 * Runs autoConfirmDue() first.
 */
export async function listAllErrands(
  pool: pg.Pool,
  caller: AuthUser,
  rawQuery: unknown = {},
  storage?: ProofStorageAdapter,
): Promise<ErrandResponse[]> {
  if (caller.role !== 'admin') {
    throw new AppError('FORBIDDEN', 'Only admins can list all errands.');
  }

  const { limit } = parseInput(listQuerySchema, rawQuery ?? {});
  const maxRows = limit ?? DEFAULT_LIST_LIMIT;

  await autoConfirmDue(pool);

  const res = await pool.query<DbErrandJoinedRow>(
    `${ERRAND_SELECT_SQL}
     order by e.created_at desc, e.id desc
     limit $1`,
    [maxRows],
  );

  return Promise.all(res.rows.map((row) => mapErrandRow(row, caller, storage)));
}

/**
 * GET /api/errands/:id: returns a single errand.
 * Runs autoConfirmDue() first.
 * A non-party (except admin) receives 404 NOT_FOUND so the errand's existence is never revealed.
 */
export async function getErrand(
  pool: pg.Pool,
  caller: AuthUser,
  errandId: string,
  storage?: ProofStorageAdapter,
): Promise<ErrandResponse> {
  if (!uuidSchema.safeParse(errandId).success) {
    throw new AppError('NOT_FOUND', 'Errand not found.');
  }

  await autoConfirmDue(pool);

  const row = await fetchErrandById(pool, errandId);
  if (!row) {
    throw new AppError('NOT_FOUND', 'Errand not found.');
  }

  const isParty = row.customer_id === caller.id || row.provider_id === caller.id;
  if (!isParty && caller.role !== 'admin') {
    throw new AppError('NOT_FOUND', 'Errand not found.');
  }

  return mapErrandRow(row, caller, storage);
}

/**
 * POST /api/errands/:id/status: executes a manual lifecycle transition inside a transaction
 * with a row lock on the errand.
 */
export async function updateErrandStatus(
  pool: pg.Pool,
  caller: AuthUser,
  errandId: string,
  rawBody: unknown,
  storage?: ProofStorageAdapter,
): Promise<ErrandResponse> {
  const { action, reason, note } = validateUpdateErrandStatusInput(rawBody);

  if (!uuidSchema.safeParse(errandId).success) {
    throw new AppError('NOT_FOUND', 'Errand not found.');
  }

  await autoConfirmDue(pool);
  const nowIso = clock.now().toISOString();

  await withTransaction(pool, async (client) => {
    const lockedRes = await client.query<{
      id: string;
      customer_id: string;
      provider_id: string;
      status: ErrandStatus;
      service_fee: number;
      created_at: Date;
      urgency: Urgency;
      scheduled_for: Date | null;
      accepted_at: Date | null;
    }>(
      'select id, customer_id, provider_id, status, service_fee, created_at, urgency, scheduled_for, accepted_at from public.errands where id = $1 for update',
      [errandId],
    );

    const errand = lockedRes.rows[0];
    if (!errand) {
      throw new AppError('NOT_FOUND', 'Errand not found.');
    }

    const isCustomerParty = caller.role === 'customer' && errand.customer_id === caller.id;
    const isProviderParty = caller.role === 'provider' && errand.provider_id === caller.id;
    if (!isCustomerParty && !isProviderParty) {
      throw new AppError('NOT_FOUND', 'Errand not found.');
    }

    const rule = TRANSITION_RULES[action];
    if (caller.role !== rule.role) {
      throw new AppError(
        'FORBIDDEN',
        `Action '${action}' can only be performed by the ${rule.role}.`,
      );
    }

    if (!rule.from.includes(errand.status)) {
      throw new AppError(
        'INVALID_TRANSITION',
        `Cannot perform '${action}' when errand status is '${errand.status}'.`,
      );
    }

    // Requests time out (Express 15 min, Standard and Scheduled 1 h 30 min). After that the provider can
    // no longer accept and the customer is offered another runner.
    if (action === 'accept') {
      const { isUnresponsive: timedOut } = computeResponseWindow(
        errand.created_at,
        errand.status,
        errand.urgency,
        clock.now(),
      );
      if (timedOut) {
        throw new AppError(
          'REQUEST_EXPIRED',
          'This request timed out before it was accepted. The customer can now choose another runner.',
        );
      }
    }

    // Express is re-checked on accept: a provider who lost Express after the request was sent
    // (e.g. an upheld report) cannot accept it. The Express switch itself only stops NEW requests.
    if (action === 'accept' && errand.urgency === 'express') {
      const exRes = await client.query<{ express_eligible: boolean }>(
        'select express_eligible from public.provider_profiles where user_id = $1',
        [errand.provider_id],
      );
      if (!exRes.rows[0]?.express_eligible) {
        throw new AppError(
          'NOT_ELIGIBLE_FOR_EXPRESS',
          "You no longer have Express, so you can't accept Express requests. The customer can choose another runner.",
        );
      }
    }

    // Strikes: a provider with 3 active strikes is hidden for 7 days and cannot take new errands.
    // Errands they already accepted continue normally.
    if (action === 'accept') {
      const sp = await client.query<{ strike_paused_until: Date | null; strike_review_required: boolean }>(
        'select strike_paused_until, strike_review_required from public.provider_profiles where user_id = $1',
        [caller.id],
      );
      const until = sp.rows[0]?.strike_paused_until;
      const review = Boolean(sp.rows[0]?.strike_review_required);
      if (isStrikeHidden(until, review)) {
        const stillPaused = until && new Date(until).getTime() > clock.now().getTime();
        throw new AppError(
          'LISTING_PAUSED',
          stillPaused
            ? `Your listing is paused until ${fmtDate(new Date(until))} because of 3 strikes${review ? ', and then until the Nyeri team has reviewed your account' : ''}. Errands you already accepted can still be finished.`
            : 'Your listing is hidden until the Nyeri team finishes reviewing your account (3 strikes). Errands you already accepted can still be finished.',
        );
      }
    }

    // A provider who owes the commission limit (KES 500) cannot take on any new errand,
    // including requests sent before they reached it. Errands already accepted or in
    // progress continue as normal (start / complete are not blocked).
    if (action === 'accept') {
      const profRes = await client.query<{ commission_owed: number; commission_blocked: boolean }>(
        'select commission_owed, commission_blocked from public.provider_profiles where user_id = $1',
        [caller.id],
      );
      const prof = profRes.rows[0];
      if (prof && (prof.commission_blocked || prof.commission_owed >= COMMISSION_BLOCK_THRESHOLD)) {
        throw new AppError(
          'COMMISSION_LIMIT_REACHED',
          `You owe KES ${prof.commission_owed} in commission. Settle it to accept new errands. Errands you already accepted can still be finished.`,
        );
      }
    }

    if (action === 'confirm') {
      await confirmErrandInTx(client, errand.id, false, nowIso);
      return;
    }

    if (action === 'handback' || (action === 'cancel' && errand.status === 'accepted')) {
      await endAcceptedErrand(client, caller, errand, action, reason, note, nowIso);
      return;
    }

    if (action === 'accept' || action === 'start') {
      const col = action === 'accept' ? 'accepted_at' : 'started_at';
      await client.query(
        `update public.errands set status = $1, ${col} = $2, updated_at = $2 where id = $3`,
        [rule.to, nowIso, errand.id],
      );
      return;
    }

    if (action === 'cancel') {
      await client.query(
        `update public.errands
         set status = 'cancelled', ended_by = 'customer', ended_reason = 'cancelled_request', updated_at = $1
         where id = $2`,
        [nowIso, errand.id],
      );
      return;
    }

    if (action === 'complete') {
      await client.query(
        `update public.errands
         set status = 'completed', completed_at = $1, updated_at = $1
         where id = $2`,
        [nowIso, errand.id],
      );
      return;
    }

    await client.query(`update public.errands set status = $1, updated_at = $2 where id = $3`, [
      rule.to,
      nowIso,
      errand.id,
    ]);

    if (action === 'reject') {
      await client.query(
        `insert into public.notifications (user_id, errand_id, kind, message, created_at)
         values ($1, $2, 'request_rejected', $3, $4)
         on conflict on constraint notifications_unique do nothing`,
        [
          errand.customer_id,
          errand.id,
          `Your errand request was not accepted by ${caller.name}.`,
          nowIso,
        ],
      );
    }
  });

  const updated = await fetchErrandById(pool, errandId);
  if (!updated) {
    throw new Error('Updated errand could not be loaded.');
  }
  return mapErrandRow(updated, caller, storage);
}

const HANDBACK_LABELS: Record<string, string> = {
  emergency: 'an emergency',
  cant_reach_customer: "they couldn't reach you",
  item_unavailable: 'the item is not available',
  other: 'another reason',
};

/**
 * C: provider hands an accepted errand back. G: customer cancels an accepted errand.
 * Free within the free window (or when the runner is late to start); otherwise a reason is
 * required and the late hand-back / cancel is recorded. No money changes hands either way.
 */
async function endAcceptedErrand(
  client: pg.PoolClient,
  caller: AuthUser,
  errand: {
    id: string;
    customer_id: string;
    provider_id: string;
    urgency: Urgency;
    scheduled_for: Date | null;
    accepted_at: Date | null;
  },
  action: 'handback' | 'cancel',
  reason: string | undefined,
  note: string | undefined,
  nowIso: string,
): Promise<void> {
  const now = new Date(nowIso);
  const names = await client.query<{ customer: string; provider: string }>(
    `select (select name from public.users where id = $1) as customer,
            (select name from public.users where id = $2) as provider`,
    [errand.customer_id, errand.provider_id],
  );
  const customerName = names.rows[0]?.customer ?? 'The customer';
  const providerName = names.rows[0]?.provider ?? 'Your runner';

  if (action === 'handback') {
    if (!reason) {
      throw new AppError('VALIDATION_FAILED', 'Please choose a reason for handing this errand back.', {
        reason: 'Choose a reason.',
      });
    }
    const free = isFreeHandback(errand.urgency, errand.accepted_at, errand.scheduled_for, now);
    await client.query(
      `update public.errands
       set status = 'cancelled', ended_by = 'provider', ended_reason = $1, updated_at = $2
       where id = $3`,
      [reason, nowIso, errand.id],
    );
    if (!free) {
      await recordConduct(client, caller.id, errand.id, 'late_handback', note ?? reason, nowIso);
    }
    await notify(
      client,
      errand.customer_id,
      errand.id,
      'errand_handed_back',
      `${providerName} can't do this errand (${HANDBACK_LABELS[reason] ?? 'another reason'}). Choose another runner, it's free.`,
      nowIso,
    );
    return;
  }

  const due = startDueAt(errand.urgency, errand.accepted_at, errand.scheduled_for);
  const runnerLate = due !== null && now.getTime() >= due.getTime();
  const free = runnerLate || isFreeCancel(errand.urgency, errand.accepted_at, errand.scheduled_for, now);
  if (!free && !reason) {
    throw new AppError(
      'VALIDATION_FAILED',
      'Your runner has already set off for this errand. Please tell them why you are cancelling.',
      { reason: 'Choose a reason.' },
    );
  }
  await client.query(
    `update public.errands
     set status = 'cancelled', ended_by = 'customer', ended_reason = $1, updated_at = $2
     where id = $3`,
    [runnerLate ? 'runner_late' : (reason ?? 'changed_mind'), nowIso, errand.id],
  );
  await notify(
    client,
    errand.provider_id,
    errand.id,
    'errand_cancelled',
    runnerLate
      ? `${customerName} cancelled because the errand wasn't started in time.`
      : `${customerName} cancelled this errand. You do not need to do it.`,
    nowIso,
  );
  if (!free) {
    await recordConduct(client, caller.id, errand.id, 'late_cancel', note ?? reason ?? null, nowIso);
    await applyCustomerLadder(client, caller.id, nowIso);
  }
}

export interface UploadedProofFile {
  buffer: Buffer;
  mimetype: string;
  size: number;
}

/**
 * POST /api/errands/:id/proof: validates, resizes (<= 1000px wide), uploads proof photo
 * to private proofs bucket, updates proof_path, and returns the Errand with a signed proofUrl.
 */
export async function attachProof(
  pool: pg.Pool,
  caller: AuthUser,
  errandId: string,
  file: UploadedProofFile | undefined,
  storage: ProofStorageAdapter,
): Promise<ErrandResponse> {
  if (!uuidSchema.safeParse(errandId).success) {
    throw new AppError('NOT_FOUND', 'Errand not found.');
  }

  const existing = await fetchErrandById(pool, errandId);
  if (!existing) {
    throw new AppError('NOT_FOUND', 'Errand not found.');
  }

  const isParty = existing.customer_id === caller.id || existing.provider_id === caller.id;
  if (!isParty) {
    throw new AppError('NOT_FOUND', 'Errand not found.');
  }

  if (caller.role !== 'provider' || existing.provider_id !== caller.id) {
    throw new AppError('FORBIDDEN', 'Only the errand provider can upload a proof photo.');
  }

  if (existing.status !== 'in_progress' && existing.status !== 'completed') {
    throw new AppError(
      'INVALID_TRANSITION',
      'Proof photo can only be attached when the errand is in_progress or completed.',
    );
  }

  if (!file || !file.buffer || file.size === 0) {
    throw new AppError('VALIDATION_FAILED', 'Please provide a valid proof photo.', {
      file: 'Proof photo file is required.',
    });
  }

  if (file.size > MAX_PROOF_BYTES) {
    throw new AppError('VALIDATION_FAILED', 'Proof photo exceeds the 2 MB size limit.', {
      file: 'Proof photo must not exceed 2 MB.',
    });
  }

  // Same formats as profile photos. WebP is accepted and stored as JPEG (below), so the proofs
  // bucket and every proof viewer keep dealing with JPG/PNG only.
  const allowedMime = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  if (!allowedMime.includes(file.mimetype.toLowerCase())) {
    throw new AppError('VALIDATION_FAILED', 'Proof photo must be a JPG, PNG or WebP image.', {
      file: 'Only JPG, PNG and WebP images are allowed.',
    });
  }

  let metadata: Awaited<ReturnType<ReturnType<typeof sharp>['metadata']>>;
  try {
    metadata = await sharp(file.buffer).metadata();
  } catch {
    throw new AppError('VALIDATION_FAILED', 'Proof photo is not a valid image.', {
      file: 'Invalid image file.',
    });
  }

  // Check the real decoded format, not just the declared MIME type.
  if (metadata.format !== 'jpeg' && metadata.format !== 'png' && metadata.format !== 'webp') {
    throw new AppError('VALIDATION_FAILED', 'Proof photo must be a JPG, PNG or WebP image.', {
      file: 'Only JPG, PNG and WebP images are allowed.',
    });
  }

  const isPng = metadata.format === 'png';
  const ext = isPng ? 'png' : 'jpg';
  const contentType = isPng ? 'image/png' : 'image/jpeg';

  const resized = sharp(file.buffer).resize({ width: MAX_PROOF_WIDTH, withoutEnlargement: true });
  const resizedBuffer =
    metadata.format === 'webp'
      ? await resized.flatten({ background: '#ffffff' }).jpeg({ quality: 85 }).toBuffer()
      : await resized.toBuffer();

  const proofPath = `${errandId}/proof.${ext}`;
  await storage.uploadProof(proofPath, resizedBuffer, contentType);

  const nowIso = clock.now().toISOString();
  await pool.query('update public.errands set proof_path = $1, updated_at = $2 where id = $3', [
    proofPath,
    nowIso,
    errandId,
  ]);

  const updated = await fetchErrandById(pool, errandId);
  if (!updated) {
    throw new Error('Errand missing after proof upload.');
  }
  return mapErrandRow(updated, caller, storage);
}
