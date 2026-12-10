import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type pg from 'pg';
import sharp from 'sharp';
import { z } from 'zod';
import { withTransaction } from '../db/pool.js';
import { clock } from '../lib/clock.js';
import { AppError, parseInput } from '../lib/errors.js';
import type { AuthUser } from '../middleware/auth.js';

/**
 * ID check for new runners. A runner uploads their ID once after sign up; an admin approves it,
 * asks for a re-upload, or rejects it (both with a reason). Until approved the runner cannot
 * save a listing. A rejected runner cannot send again unless an admin reopens the check.
 */

export type IdCheckStatus = 'none' | 'pending' | 'approved' | 'reupload' | 'rejected';
export type IdType = 'national_id' | 'passport';
export type IdPhotoSlot = 'front' | 'back' | 'selfie';

export const ID_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const ID_PHOTO_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
/** Longest side of a stored ID photo. Big enough to read the ID, small enough to load fast. */
const ID_PHOTO_MAX_SIDE = 1600;
const SIGNED_URL_SECONDS = 600;
export const ID_BUCKET = 'id-documents';

export interface IdDocStorageAdapter {
  upload(path: string, buffer: Buffer, contentType: string): Promise<void>;
  signedUrl(path: string): Promise<string | null>;
  remove(paths: string[]): Promise<void>;
}

export function createSupabaseIdDocStorage(supabaseAdmin: SupabaseClient): IdDocStorageAdapter {
  return {
    async upload(path, buffer, contentType) {
      const { error } = await supabaseAdmin.storage.from(ID_BUCKET).upload(path, buffer, {
        contentType,
        upsert: true,
      });
      if (error) throw new Error(`Failed to upload ID photo: ${error.message}`);
    },
    async signedUrl(path) {
      const { data, error } = await supabaseAdmin.storage
        .from(ID_BUCKET)
        .createSignedUrl(path, SIGNED_URL_SECONDS);
      if (error || !data?.signedUrl) return null;
      return data.signedUrl;
    },
    async remove(paths) {
      if (!paths.length) return;
      await supabaseAdmin.storage
        .from(ID_BUCKET)
        .remove(paths)
        .catch(() => undefined);
    },
  };
}

export interface MyIdCheckResponse {
  status: IdCheckStatus;
  idType: IdType | null;
  reason: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
}

export interface AdminIdCheckResponse {
  userId: string;
  name: string;
  email: string;
  phone: string | null;
  idType: IdType;
  idNumber: string;
  submittedAt: string;
  /** True when this runner was asked to re-upload before (this is a second try or later). */
  resubmitted: boolean;
  previousReason: string | null;
  photos: { front: string | null; back: string | null; selfie: string | null };
  /** Other accounts that sent the same ID number (a warning sign for the admin). */
  sameNumberOn: { userId: string; name: string }[];
  /** Another admin opened this runner in the last 2 minutes. */
  reviewingBy?: string | null;
}

export interface UploadedIdFile {
  buffer: Buffer;
  mimetype: string;
  size: number;
}

interface DbIdCheckRow {
  user_id: string;
  status: Exclude<IdCheckStatus, 'none'>;
  legacy: boolean;
  id_type: IdType | null;
  id_number: string | null;
  front_path: string | null;
  back_path: string | null;
  selfie_path: string | null;
  reason: string | null;
  submitted_at: Date | string | null;
  reviewed_at: Date | string | null;
}

function toIso(d: Date | string | null): string | null {
  if (!d) return null;
  return d instanceof Date ? d.toISOString() : new Date(d).toISOString();
}

function mapMine(row: DbIdCheckRow | undefined): MyIdCheckResponse {
  if (!row) {
    return { status: 'none', idType: null, reason: null, submittedAt: null, reviewedAt: null };
  }
  return {
    status: row.status,
    idType: row.id_type,
    reason: row.status === 'reupload' || row.status === 'rejected' ? row.reason : null,
    submittedAt: toIso(row.submitted_at),
    reviewedAt: toIso(row.reviewed_at),
  };
}

/** The runner's ID check status ('none' when they have not sent one yet). */
export async function getIdCheckStatus(
  db: pg.Pool | pg.PoolClient,
  userId: string,
): Promise<IdCheckStatus> {
  const res = await db.query<{ status: Exclude<IdCheckStatus, 'none'> }>(
    'select status from public.provider_id_checks where user_id = $1',
    [userId],
  );
  return res.rows[0]?.status ?? 'none';
}

/** Throws unless the runner's ID has been approved. Used before a listing can be saved. */
export async function assertIdApproved(db: pg.Pool | pg.PoolClient, userId: string): Promise<void> {
  const status = await getIdCheckStatus(db, userId);
  if (status !== 'approved') {
    throw new AppError(
      'FORBIDDEN',
      status === 'pending'
        ? 'Your ID is still being checked. You can set up your listing once it is approved.'
        : status === 'rejected'
          ? 'Your ID was not accepted, so you cannot set up a listing. Contact support if you think this is a mistake.'
          : 'Please verify your ID before setting up your listing.',
    );
  }
}

/** GET /api/provider/id-check */
export async function getMyIdCheck(pool: pg.Pool, caller: AuthUser): Promise<MyIdCheckResponse> {
  if (caller.role !== 'provider') {
    throw new AppError('FORBIDDEN', 'Only runners have an ID check.');
  }
  const res = await pool.query<DbIdCheckRow>(
    'select * from public.provider_id_checks where user_id = $1',
    [caller.id],
  );
  return mapMine(res.rows[0]);
}

const submitSchema = z
  .object({
    idType: z.enum(['national_id', 'passport'], { message: 'Choose National ID or Passport.' }),
    idNumber: z
      .string({ message: 'Enter your ID number.' })
      .transform((v) => v.replace(/[\s-]/g, '').toUpperCase()),
  })
  .superRefine((v, ctx) => {
    const ok =
      v.idType === 'passport' ? /^[A-Z]{1,2}\d{6,8}$/.test(v.idNumber) : /^\d{7,8}$/.test(v.idNumber);
    if (!ok) {
      ctx.addIssue({
        code: 'custom',
        path: ['idNumber'],
        message:
          v.idType === 'passport'
            ? 'Passport numbers look like AK1234567 (1-2 letters, then 6-8 digits).'
            : 'National ID numbers are 7 or 8 digits.',
      });
    }
  });

const SLOT_LABEL: Record<IdPhotoSlot, string> = {
  front: 'Front of ID',
  back: 'Back of ID',
  selfie: 'Selfie with ID',
};

/** Checks one photo and turns it into a JPEG (upright, at most 1600px on the long side). */
async function prepareIdPhoto(slot: IdPhotoSlot, file: UploadedIdFile | undefined): Promise<Buffer> {
  const label = SLOT_LABEL[slot];
  if (!file || !file.buffer?.length) {
    throw new AppError('VALIDATION_FAILED', `Please add the ${label.toLowerCase()} photo.`, {
      [slot]: `${label} photo is required.`,
    });
  }
  if (file.size > ID_PHOTO_MAX_BYTES) {
    throw new AppError('VALIDATION_FAILED', `${label} photo must be 5 MB or smaller.`, {
      [slot]: 'File exceeds 5 MB.',
    });
  }
  if (!ID_PHOTO_MIMES.has(file.mimetype.toLowerCase())) {
    throw new AppError('VALIDATION_FAILED', `${label} must be a JPG, PNG or WebP photo.`, {
      [slot]: 'Only JPG, PNG and WebP photos are allowed.',
    });
  }
  let format: string | undefined;
  try {
    format = (await sharp(file.buffer).metadata()).format;
  } catch {
    format = undefined;
  }
  // Check the real decoded format, not just the declared MIME type.
  if (format !== 'jpeg' && format !== 'png' && format !== 'webp') {
    throw new AppError('VALIDATION_FAILED', `${label} is not a valid photo.`, {
      [slot]: 'Invalid image file.',
    });
  }
  return sharp(file.buffer)
    .rotate()
    .resize({
      width: ID_PHOTO_MAX_SIDE,
      height: ID_PHOTO_MAX_SIDE,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 85 })
    .toBuffer();
}

/**
 * POST /api/provider/id-check (multipart: idType, idNumber, front, back, selfie).
 * Allowed when the runner has not sent an ID yet, or was asked to re-upload.
 */
export async function submitIdCheck(
  pool: pg.Pool,
  caller: AuthUser,
  rawFields: unknown,
  files: Partial<Record<IdPhotoSlot, UploadedIdFile>>,
  storage: IdDocStorageAdapter,
): Promise<MyIdCheckResponse> {
  if (caller.role !== 'provider') {
    throw new AppError('FORBIDDEN', 'Only runners can send an ID.');
  }
  const input = parseInput(submitSchema, rawFields ?? {});

  // Fail fast (before any upload) if the runner cannot send right now.
  const before = await getIdCheckStatus(pool, caller.id);
  if (before === 'pending') {
    throw new AppError('INVALID_TRANSITION', 'Your ID is already being checked.');
  }
  if (before === 'approved') {
    throw new AppError('INVALID_TRANSITION', 'Your ID is already approved.');
  }
  if (before === 'rejected') {
    throw new AppError('INVALID_TRANSITION', 'Your ID was not accepted. Contact support if you think this is a mistake.');
  }

  const slots: IdPhotoSlot[] = input.idType === 'passport' ? ['front', 'selfie'] : ['front', 'back', 'selfie'];
  const prepared: Partial<Record<IdPhotoSlot, Buffer>> = {};
  for (const slot of slots) {
    prepared[slot] = await prepareIdPhoto(slot, files[slot]);
  }

  // A fresh folder per try, so a failed or racing try never overwrites photos under review.
  const tryId = randomUUID();
  const paths: Partial<Record<IdPhotoSlot, string>> = {};
  try {
    for (const slot of slots) {
      const path = `${caller.id}/${tryId}/${slot}.jpg`;
      await storage.upload(path, prepared[slot]!, 'image/jpeg');
      paths[slot] = path;
    }
  } catch (err) {
    await storage.remove(Object.values(paths));
    throw err;
  }

  const nowIso = clock.now().toISOString();
  let oldPaths: string[] = [];
  let saved: DbIdCheckRow;
  try {
    saved = await withTransaction(pool, async (client) => {
      const cur = await client.query<DbIdCheckRow>(
        'select * from public.provider_id_checks where user_id = $1 for update',
        [caller.id],
      );
      const row = cur.rows[0];
      if (row && row.status !== 'reupload') {
        throw new AppError(
          'INVALID_TRANSITION',
          row.status === 'pending'
            ? 'Your ID is already being checked.'
            : row.status === 'rejected'
              ? 'Your ID was not accepted. Contact support if you think this is a mistake.'
              : 'Your ID is already approved.',
        );
      }
      if (row) {
        oldPaths = [row.front_path, row.back_path, row.selfie_path].filter((p): p is string => Boolean(p));
      }
      const res = await client.query<DbIdCheckRow>(
        `insert into public.provider_id_checks (
           user_id, status, legacy, id_type, id_number, front_path, back_path, selfie_path,
           reason, submitted_at, reviewed_at, reviewed_by, created_at, updated_at
         )
         values ($1, 'pending', false, $2, $3, $4, $5, $6, null, $7, null, null, $7, $7)
         on conflict (user_id) do update
         set status = 'pending',
             id_type = excluded.id_type,
             id_number = excluded.id_number,
             front_path = excluded.front_path,
             back_path = excluded.back_path,
             selfie_path = excluded.selfie_path,
             submitted_at = excluded.submitted_at,
             reviewing_by = null,
             reviewing_at = null,
             updated_at = excluded.updated_at
         where public.provider_id_checks.status = 'reupload'
         returning *`,
        [
          caller.id,
          input.idType,
          input.idNumber,
          paths.front,
          paths.back ?? null,
          paths.selfie,
          nowIso,
        ],
      );
      if (!res.rows[0]) {
        throw new AppError('INVALID_TRANSITION', 'Your ID is already being checked.');
      }
      await client.query(
        `insert into public.notifications (user_id, kind, message, created_at)
         select id, 'id_check_submitted', $1, $2
         from public.users
         where role = 'admin' and status = 'active'`,
        [
          row
            ? `${caller.name} sent their ID again for review.`
            : `${caller.name} sent their ID for review.`,
          nowIso,
        ],
      );
      return res.rows[0];
    });
  } catch (err) {
    await storage.remove(Object.values(paths));
    throw err;
  }

  // The reason stays on the row until the next decision; keep it for the admin's history but
  // the runner no longer sees it while the new try is pending.
  await storage.remove(oldPaths);
  return mapMine(saved);
}

/** One row of the admin queue (no photos and only the last 4 ID digits, to keep the list light and private). */
export interface AdminIdCheckRow {
  userId: string;
  name: string;
  email: string;
  phone: string | null;
  idType: IdType;
  idLast4: string;
  submittedAt: string;
  resubmitted: boolean;
  previousReason: string | null;
  /** Another account sent the same ID number. */
  sameNumber: boolean;
  /** Another admin has this runner open right now. */
  reviewingBy: string | null;
}

export interface AdminIdCheckPage {
  items: AdminIdCheckRow[];
  /** Rows matching the current filter and search. */
  total: number;
  page: number;
  pageSize: number;
  /** Whole queue, ignoring filter and search. */
  counts: { all: number; old: number; again: number; flag: number };
  reviewedToday: number;
  oldestSubmittedAt: string | null;
}

export const ID_QUEUE_PAGE_MAX = 50;
/** An admin's "I'm looking at this" claim lasts this long unless refreshed. */
export const ID_REVIEW_CLAIM_MS = 2 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(ID_QUEUE_PAGE_MAX).default(20),
  q: z.string().trim().max(80, 'Keep the search under 80 characters.').default(''),
  filter: z.enum(['all', 'old', 'again', 'flag']).default('all'),
  sort: z.enum(['old', 'new']).default('old'),
});

const likeEscape = (v: string) => v.replace(/[\\%_]/g, (m) => `\\${m}`);

function activeClaimBy(
  row: { reviewing_by: string | null; reviewing_at: Date | string | null; reviewing_name: string | null },
  callerId: string,
  now: Date,
): string | null {
  if (!row.reviewing_by || row.reviewing_by === callerId || !row.reviewing_at) return null;
  const at = new Date(row.reviewing_at).getTime();
  return now.getTime() - at < ID_REVIEW_CLAIM_MS ? row.reviewing_name || 'Another admin' : null;
}

/** Pending checks with the runner and a "same ID number elsewhere" flag. */
const QUEUE_BASE = `
  select c.user_id, c.id_type, c.id_number, c.reason, c.submitted_at, u.name, u.email, u.phone,
         c.reviewing_by, c.reviewing_at, ru.name as reviewing_name,
         exists (
           select 1 from public.provider_id_checks o
            where o.user_id <> c.user_id and o.legacy = false
              and o.id_type = c.id_type and o.id_number = c.id_number
         ) as same_number
    from public.provider_id_checks c
    join public.users u on u.id = c.user_id
    left join public.users ru on ru.id = c.reviewing_by
   where c.status = 'pending'`;

/**
 * GET /api/admin/id-checks?page&pageSize&q&filter&sort
 * One page of the ID queue (oldest first by default), plus counts for the filter chips and summary boxes.
 */
export async function listIdCheckQueue(
  pool: pg.Pool,
  caller: AuthUser,
  rawQuery: unknown,
): Promise<AdminIdCheckPage> {
  if (caller.role !== 'admin') {
    throw new AppError('FORBIDDEN', 'Only admins can review IDs.');
  }
  const query = parseInput(listQuerySchema, rawQuery ?? {});
  const now = clock.now();
  const oldBefore = new Date(now.getTime() - DAY_MS).toISOString();

  // Search: name, email, phone (0712... also finds +254712...) or ID number.
  const q = query.q;
  const text = q ? `%${likeEscape(q)}%` : '';
  const idNum = q ? `%${likeEscape(q.replace(/[\s-]/g, '').toUpperCase())}%` : '';
  // Phone search only when the text looks like a phone number (digits, spaces, +, -, brackets).
  const digits = /^[+\d\s()-]+$/.test(q) ? q.replace(/\D/g, '') : '';
  const phone = digits.length >= 4 ? `%${digits.startsWith('0') ? `254${digits.slice(1)}` : digits}%` : '';

  const where = `
    where ($1 = 'all'
           or ($1 = 'old' and b.submitted_at < $2::timestamptz)
           or ($1 = 'again' and coalesce(b.reason, '') <> '')
           or ($1 = 'flag' and b.same_number))
      and ($3 = '' or b.name ilike $3 or b.email ilike $3
           or b.id_number like $4
           or ($5 <> '' and regexp_replace(coalesce(b.phone, ''), '\\D', '', 'g') like $5))`;
  const params = [query.filter, oldBefore, text, idNum || '', phone];

  const [countsRes, totalRes, itemsRes] = await Promise.all([
    pool.query<{ all: number; old: number; again: number; flag: number; oldest: Date | string | null; reviewed_today: number }>(
      `with b as (${QUEUE_BASE})
       select count(*)::int as all,
              count(*) filter (where b.submitted_at < $1::timestamptz)::int as old,
              count(*) filter (where coalesce(b.reason, '') <> '')::int as again,
              count(*) filter (where b.same_number)::int as flag,
              min(b.submitted_at) as oldest,
              (select count(*)::int from public.provider_id_checks r
                where r.legacy = false and r.status <> 'pending'
                  and r.reviewed_at >= (date_trunc('day', $2::timestamptz at time zone 'Africa/Nairobi')
                                        at time zone 'Africa/Nairobi')) as reviewed_today
         from b`,
      [oldBefore, now.toISOString()],
    ),
    pool.query<{ n: number }>(`with b as (${QUEUE_BASE}) select count(*)::int as n from b ${where}`, params),
    pool.query<{
      user_id: string;
      id_type: IdType;
      id_number: string;
      reason: string | null;
      submitted_at: Date | string;
      name: string;
      email: string;
      phone: string | null;
      same_number: boolean;
      reviewing_by: string | null;
      reviewing_at: Date | string | null;
      reviewing_name: string | null;
    }>(
      `with b as (${QUEUE_BASE})
       select b.* from b ${where}
        order by case when $6 = 'new' then -extract(epoch from b.submitted_at)
                      else extract(epoch from b.submitted_at) end,
                 b.user_id
        limit $7 offset $8`,
      [...params, query.sort, query.pageSize, (query.page - 1) * query.pageSize],
    ),
  ]);

  const c = countsRes.rows[0]!;
  return {
    items: itemsRes.rows.map((row) => ({
      userId: row.user_id,
      name: row.name,
      email: row.email,
      phone: row.phone,
      idType: row.id_type,
      idLast4: (row.id_number || '').slice(-4),
      submittedAt: toIso(row.submitted_at) as string,
      resubmitted: Boolean(row.reason),
      previousReason: row.reason,
      sameNumber: row.same_number,
      reviewingBy: activeClaimBy(row, caller.id, now),
    })),
    total: totalRes.rows[0]?.n ?? 0,
    page: query.page,
    pageSize: query.pageSize,
    counts: { all: c.all, old: c.old, again: c.again, flag: c.flag },
    reviewedToday: c.reviewed_today,
    oldestSubmittedAt: toIso(c.oldest),
  };
}

/**
 * GET /api/admin/id-checks/:userId: one ID waiting for review, with the full number and
 * short-lived photo links (made only when the admin opens it).
 */
export async function getIdCheckForReview(
  pool: pg.Pool,
  caller: AuthUser,
  userId: string,
  storage: IdDocStorageAdapter,
): Promise<AdminIdCheckResponse> {
  if (caller.role !== 'admin') {
    throw new AppError('FORBIDDEN', 'Only admins can review IDs.');
  }
  if (!uuidSchema.safeParse(userId).success) {
    throw new AppError('NOT_FOUND', 'ID check not found.');
  }
  // Claim it for a short time, unless another admin already has a fresh claim.
  const now = clock.now();
  await pool.query(
    `update public.provider_id_checks
        set reviewing_by = $2, reviewing_at = $3
      where user_id = $1 and status = 'pending'
        and (reviewing_by is null or reviewing_by = $2 or reviewing_at < $4::timestamptz)`,
    [userId, caller.id, now.toISOString(), new Date(now.getTime() - ID_REVIEW_CLAIM_MS).toISOString()],
  );
  const res = await pool.query<
    DbIdCheckRow & {
      name: string;
      email: string;
      phone: string | null;
      same_on: { userId: string; name: string }[] | null;
      reviewing_by: string | null;
      reviewing_at: Date | string | null;
      reviewing_name: string | null;
    }
  >(
    `select c.*, u.name, u.email, u.phone, ru.name as reviewing_name,
            (select json_agg(json_build_object('userId', o.user_id, 'name', ou.name) order by ou.name)
               from public.provider_id_checks o
               join public.users ou on ou.id = o.user_id
              where o.user_id <> c.user_id and o.legacy = false
                and o.id_type = c.id_type and o.id_number = c.id_number) as same_on
       from public.provider_id_checks c
       join public.users u on u.id = c.user_id
       left join public.users ru on ru.id = c.reviewing_by
      where c.user_id = $1`,
    [userId],
  );
  const row = res.rows[0];
  if (!row) throw new AppError('NOT_FOUND', 'ID check not found.');
  if (row.status !== 'pending') {
    throw new AppError('INVALID_TRANSITION', 'This ID is no longer waiting for review.');
  }
  const [front, back, selfie] = await Promise.all([
    row.front_path ? storage.signedUrl(row.front_path) : Promise.resolve(null),
    row.back_path ? storage.signedUrl(row.back_path) : Promise.resolve(null),
    row.selfie_path ? storage.signedUrl(row.selfie_path) : Promise.resolve(null),
  ]);
  return {
    userId: row.user_id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    idType: row.id_type as IdType,
    idNumber: row.id_number as string,
    submittedAt: toIso(row.submitted_at) as string,
    resubmitted: Boolean(row.reason),
    previousReason: row.reason,
    photos: { front, back, selfie },
    sameNumberOn: row.same_on ?? [],
    reviewingBy: activeClaimBy(row, caller.id, now),
  };
}

/** DELETE /api/admin/id-checks/:userId/claim: the admin closed the panel; let others take it. */
export async function releaseIdCheckClaim(pool: pg.Pool, caller: AuthUser, userId: string): Promise<void> {
  if (caller.role !== 'admin') {
    throw new AppError('FORBIDDEN', 'Only admins can review IDs.');
  }
  if (!uuidSchema.safeParse(userId).success) return;
  await pool.query(
    `update public.provider_id_checks set reviewing_by = null, reviewing_at = null
      where user_id = $1 and reviewing_by = $2`,
    [userId, caller.id],
  );
}

export type IdReviewDecision = 'approve' | 'reupload' | 'reject' | 'reopen';

const reviewSchema = z
  .object({
    decision: z.enum(['approve', 'reupload', 'reject', 'reopen'], {
      message: 'Choose approve, ask to re-upload, or reject.',
    }),
    reason: z
      .string()
      .trim()
      .max(300, 'Keep the reason under 300 characters.')
      .optional()
      .nullable(),
  })
  .superRefine((v, ctx) => {
    if (v.decision !== 'approve' && (!v.reason || v.reason.length < 5)) {
      ctx.addIssue({
        code: 'custom',
        path: ['reason'],
        message:
          v.decision === 'reject'
            ? 'Tell the runner why their ID was not accepted (at least 5 characters).'
            : 'Tell the runner what to fix (at least 5 characters).',
      });
    }
  });

const uuidSchema = z.string().uuid();

const ALREADY: Record<Exclude<IdCheckStatus, 'none' | 'pending'>, string> = {
  approved: 'This ID was already approved.',
  reupload: 'This runner was already asked to re-upload.',
  rejected: 'This ID was already rejected.',
};

/**
 * POST /api/admin/id-checks/:userId/review { decision, reason? }
 * - approve / reupload / reject: only while the ID is waiting (pending).
 * - reopen: only after a rejection; the runner may send their ID again (reason = what to fix).
 */
export async function reviewIdCheck(
  pool: pg.Pool,
  caller: AuthUser,
  userId: string,
  rawInput: unknown,
): Promise<MyIdCheckResponse & { userId: string }> {
  if (caller.role !== 'admin') {
    throw new AppError('FORBIDDEN', 'Only admins can review IDs.');
  }
  if (!uuidSchema.safeParse(userId).success) {
    throw new AppError('NOT_FOUND', 'ID check not found.');
  }
  const input = parseInput(reviewSchema, rawInput ?? {});
  const nowIso = clock.now().toISOString();

  const row = await withTransaction(pool, async (client) => {
    const cur = await client.query<DbIdCheckRow>(
      'select * from public.provider_id_checks where user_id = $1 for update',
      [userId],
    );
    const existing = cur.rows[0];
    if (!existing) throw new AppError('NOT_FOUND', 'ID check not found.');
    if (input.decision === 'reopen') {
      if (existing.status !== 'rejected') {
        throw new AppError(
          'INVALID_TRANSITION',
          existing.status === 'pending' ? 'This ID is waiting for review.' : 'Only a rejected ID can be reopened.',
        );
      }
    } else if (existing.status !== 'pending') {
      throw new AppError('INVALID_TRANSITION', ALREADY[existing.status]);
    }

    const status =
      input.decision === 'approve' ? 'approved' : input.decision === 'reject' ? 'rejected' : 'reupload';
    const reason = input.decision === 'approve' ? existing.reason : input.reason;
    const res = await client.query<DbIdCheckRow>(
      `update public.provider_id_checks
          set status = $2, reason = $3, reviewed_at = $4, reviewed_by = $5, updated_at = $4,
              reviewing_by = null, reviewing_at = null
        where user_id = $1
        returning *`,
      [userId, status, reason, nowIso, caller.id],
    );
    const note =
      status === 'approved'
        ? { kind: 'id_check_approved', message: 'Your ID is approved. Set up your listing to start taking errands.' }
        : status === 'rejected'
          ? { kind: 'id_check_rejected', message: `Your ID was not accepted: ${input.reason}` }
          : { kind: 'id_check_reupload', message: `Please send your ID again: ${input.reason}` };
    await client.query(
      `insert into public.notifications (user_id, kind, message, created_at)
       values ($1, $2, $3, $4)`,
      [userId, note.kind, note.message, nowIso],
    );
    return res.rows[0]!;
  });

  return { userId, ...mapMine(row) };
}

/* ---------- Reviewed IDs (read-only history for admins) ---------- */

export type ReviewedIdFilter = 'all' | 'approved' | 'reupload' | 'rejected';

export interface AdminReviewedIdRow {
  userId: string;
  name: string;
  email: string;
  phone: string | null;
  status: Exclude<IdCheckStatus, 'none' | 'pending'>;
  /** Runner who existed before ID checks: approved automatically, no photos. */
  legacy: boolean;
  idType: IdType | null;
  idLast4: string | null;
  reason: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
}

export interface AdminReviewedIdPage {
  items: AdminReviewedIdRow[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<ReviewedIdFilter, number>;
}

export interface AdminIdCheckRecord extends AdminReviewedIdRow {
  idNumber: string | null;
  photos: { front: string | null; back: string | null; selfie: string | null };
  sameNumberOn: { userId: string; name: string }[];
}

const reviewedQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(ID_QUEUE_PAGE_MAX).default(20),
  q: z.string().trim().max(80, 'Keep the search under 80 characters.').default(''),
  filter: z.enum(['all', 'approved', 'reupload', 'rejected']).default('all'),
  sort: z.enum(['old', 'new']).default('new'),
});

const REVIEWED_BASE = `
  select c.user_id, c.status, c.legacy, c.id_type, c.id_number, c.reason, c.submitted_at,
         c.reviewed_at, u.name, u.email, u.phone, rb.name as reviewed_by_name
    from public.provider_id_checks c
    join public.users u on u.id = c.user_id
    left join public.users rb on rb.id = c.reviewed_by
   where c.status <> 'pending'`;

interface DbReviewedRow {
  user_id: string;
  status: Exclude<IdCheckStatus, 'none' | 'pending'>;
  legacy: boolean;
  id_type: IdType | null;
  id_number: string | null;
  reason: string | null;
  submitted_at: Date | string | null;
  reviewed_at: Date | string | null;
  name: string;
  email: string;
  phone: string | null;
  reviewed_by_name: string | null;
}

function mapReviewed(row: DbReviewedRow): AdminReviewedIdRow {
  return {
    userId: row.user_id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    status: row.status,
    legacy: row.legacy,
    idType: row.id_type,
    idLast4: row.id_number ? row.id_number.slice(-4) : null,
    reason: row.status === 'approved' ? null : row.reason,
    submittedAt: toIso(row.submitted_at),
    reviewedAt: toIso(row.reviewed_at),
    reviewedBy: row.legacy ? null : row.reviewed_by_name,
  };
}

/** GET /api/admin/id-checks/reviewed?page&pageSize&q&filter&sort: decided IDs, newest first. */
export async function listReviewedIdChecks(
  pool: pg.Pool,
  caller: AuthUser,
  rawQuery: unknown,
): Promise<AdminReviewedIdPage> {
  if (caller.role !== 'admin') {
    throw new AppError('FORBIDDEN', 'Only admins can review IDs.');
  }
  const query = parseInput(reviewedQuerySchema, rawQuery ?? {});
  const q = query.q;
  const text = q ? `%${likeEscape(q)}%` : '';
  const idNum = q ? `%${likeEscape(q.replace(/[\s-]/g, '').toUpperCase())}%` : '';
  const digits = /^[+\d\s()-]+$/.test(q) ? q.replace(/\D/g, '') : '';
  const phone = digits.length >= 4 ? `%${digits.startsWith('0') ? `254${digits.slice(1)}` : digits}%` : '';
  const where = `
    where ($1 = 'all' or b.status = $1)
      and ($2 = '' or b.name ilike $2 or b.email ilike $2
           or coalesce(b.id_number, '') like $3
           or ($4 <> '' and regexp_replace(coalesce(b.phone, ''), '\\D', '', 'g') like $4))`;
  const params = [query.filter, text, idNum, phone];

  const [countsRes, totalRes, itemsRes] = await Promise.all([
    pool.query<Record<ReviewedIdFilter, number>>(
      `with b as (${REVIEWED_BASE})
       select count(*)::int as all,
              count(*) filter (where b.status = 'approved')::int as approved,
              count(*) filter (where b.status = 'reupload')::int as reupload,
              count(*) filter (where b.status = 'rejected')::int as rejected
         from b`,
    ),
    pool.query<{ n: number }>(`with b as (${REVIEWED_BASE}) select count(*)::int as n from b ${where}`, params),
    pool.query<DbReviewedRow>(
      `with b as (${REVIEWED_BASE})
       select b.* from b ${where}
        order by case when $5 = 'old' then extract(epoch from b.reviewed_at)
                      else -extract(epoch from b.reviewed_at) end nulls last,
                 b.user_id
        limit $6 offset $7`,
      [...params, query.sort, query.pageSize, (query.page - 1) * query.pageSize],
    ),
  ]);
  const c = countsRes.rows[0]!;
  return {
    items: itemsRes.rows.map(mapReviewed),
    total: totalRes.rows[0]?.n ?? 0,
    page: query.page,
    pageSize: query.pageSize,
    counts: { all: c.all, approved: c.approved, reupload: c.reupload, rejected: c.rejected },
  };
}

/**
 * GET /api/admin/id-checks/:userId/record: a decided ID, read-only (no claim), with the full
 * number and short-lived photo links. Photos are gone once a runner sends a new try.
 */
export async function getIdCheckRecord(
  pool: pg.Pool,
  caller: AuthUser,
  userId: string,
  storage: IdDocStorageAdapter,
): Promise<AdminIdCheckRecord> {
  if (caller.role !== 'admin') {
    throw new AppError('FORBIDDEN', 'Only admins can review IDs.');
  }
  if (!uuidSchema.safeParse(userId).success) {
    throw new AppError('NOT_FOUND', 'ID check not found.');
  }
  const res = await pool.query<
    DbReviewedRow & {
      front_path: string | null;
      back_path: string | null;
      selfie_path: string | null;
      same_on: { userId: string; name: string }[] | null;
    }
  >(
    `select b.*, c.front_path, c.back_path, c.selfie_path,
            (select json_agg(json_build_object('userId', o.user_id, 'name', ou.name) order by ou.name)
               from public.provider_id_checks o
               join public.users ou on ou.id = o.user_id
              where o.user_id <> c.user_id and o.legacy = false and c.id_number is not null
                and o.id_type = c.id_type and o.id_number = c.id_number) as same_on
       from (${REVIEWED_BASE}) b
       join public.provider_id_checks c on c.user_id = b.user_id
      where b.user_id = $1`,
    [userId],
  );
  const row = res.rows[0];
  if (!row) {
    const waiting = await getIdCheckStatus(pool, userId);
    throw waiting === 'pending'
      ? new AppError('INVALID_TRANSITION', 'This ID is waiting for review.')
      : new AppError('NOT_FOUND', 'ID check not found.');
  }
  const [front, back, selfie] = await Promise.all([
    row.front_path ? storage.signedUrl(row.front_path) : Promise.resolve(null),
    row.back_path ? storage.signedUrl(row.back_path) : Promise.resolve(null),
    row.selfie_path ? storage.signedUrl(row.selfie_path) : Promise.resolve(null),
  ]);
  return {
    ...mapReviewed(row),
    idNumber: row.id_number,
    photos: { front, back, selfie },
    sameNumberOn: row.same_on ?? [],
  };
}
