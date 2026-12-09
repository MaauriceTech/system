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
 * ID check for new runners. A runner uploads their ID once after sign up; an admin approves it
 * or asks for a re-upload with a reason. Until approved the runner cannot save a listing.
 */

export type IdCheckStatus = 'none' | 'pending' | 'approved' | 'reupload';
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
    reason: row.status === 'reupload' ? row.reason : null,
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
          row.status === 'pending' ? 'Your ID is already being checked.' : 'Your ID is already approved.',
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

/** GET /api/admin/id-checks: IDs waiting for review, oldest first, with short-lived photo links. */
export async function listPendingIdChecks(
  pool: pg.Pool,
  caller: AuthUser,
  storage: IdDocStorageAdapter,
): Promise<AdminIdCheckResponse[]> {
  if (caller.role !== 'admin') {
    throw new AppError('FORBIDDEN', 'Only admins can review IDs.');
  }
  const res = await pool.query<
    DbIdCheckRow & { name: string; email: string; phone: string | null; same_on: { userId: string; name: string }[] | null }
  >(
    `select c.*, u.name, u.email, u.phone,
            (select json_agg(json_build_object('userId', o.user_id, 'name', ou.name) order by ou.name)
               from public.provider_id_checks o
               join public.users ou on ou.id = o.user_id
              where o.user_id <> c.user_id and o.legacy = false
                and o.id_type = c.id_type and o.id_number = c.id_number) as same_on
     from public.provider_id_checks c
     join public.users u on u.id = c.user_id
     where c.status = 'pending'
     order by c.submitted_at asc
     limit 200`,
  );
  return Promise.all(
    res.rows.map(async (row) => {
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
      };
    }),
  );
}

const reviewSchema = z
  .object({
    decision: z.enum(['approve', 'reupload'], { message: 'Choose approve or ask to re-upload.' }),
    reason: z
      .string()
      .trim()
      .max(300, 'Keep the reason under 300 characters.')
      .optional()
      .nullable(),
  })
  .superRefine((v, ctx) => {
    if (v.decision === 'reupload' && (!v.reason || v.reason.length < 5)) {
      ctx.addIssue({
        code: 'custom',
        path: ['reason'],
        message: 'Tell the runner what to fix (at least 5 characters).',
      });
    }
  });

const uuidSchema = z.string().uuid();

/** POST /api/admin/id-checks/:userId/review { decision: 'approve' | 'reupload', reason? } */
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
    if (existing.status !== 'pending') {
      throw new AppError(
        'INVALID_TRANSITION',
        existing.status === 'approved'
          ? 'This ID was already approved.'
          : 'This runner was already asked to re-upload.',
      );
    }
    const approve = input.decision === 'approve';
    const res = await client.query<DbIdCheckRow>(
      `update public.provider_id_checks
          set status = $2, reason = $3, reviewed_at = $4, reviewed_by = $5, updated_at = $4
        where user_id = $1
        returning *`,
      [userId, approve ? 'approved' : 'reupload', approve ? existing.reason : input.reason, nowIso, caller.id],
    );
    await client.query(
      `insert into public.notifications (user_id, kind, message, created_at)
       values ($1, $2, $3, $4)`,
      [
        userId,
        approve ? 'id_check_approved' : 'id_check_reupload',
        approve
          ? 'Your ID is approved. Set up your listing to start taking errands.'
          : `Please send your ID again: ${input.reason}`,
        nowIso,
      ],
    );
    return res.rows[0]!;
  });

  return { userId, ...mapMine(row) };
}
