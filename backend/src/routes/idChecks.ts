import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import type pg from 'pg';
import { AppError } from '../lib/errors.js';
import { requireAuth, requireRole, type AuthDeps } from '../middleware/auth.js';
import {
  ID_PHOTO_MAX_BYTES,
  getMyIdCheck,
  getIdCheckForReview,
  getIdCheckRecord,
  listReviewedIdChecks,
  releaseIdCheckClaim,
  listIdCheckQueue,
  reviewIdCheck,
  submitIdCheck,
  type IdDocStorageAdapter,
  type IdPhotoSlot,
  type UploadedIdFile,
} from '../services/idCheckService.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: ID_PHOTO_MAX_BYTES, files: 3, fields: 6, fieldSize: 200 },
});

/** Parses the three ID photos (front, back, selfie) plus the idType / idNumber text fields. */
const parseIdUpload: RequestHandler = (req, res, next) => {
  upload.fields([
    { name: 'front', maxCount: 1 },
    { name: 'back', maxCount: 1 },
    { name: 'selfie', maxCount: 1 },
  ])(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        const slot = err.field || 'file';
        next(new AppError('VALIDATION_FAILED', 'Each photo must be 5 MB or smaller.', { [slot]: 'File exceeds 5 MB.' }));
        return;
      }
      next(new AppError('VALIDATION_FAILED', 'Invalid photo upload.', { file: err.message }));
      return;
    }
    next(err);
  });
};

export function createIdCheckRouter(pool: pg.Pool, authDeps: AuthDeps, storage: IdDocStorageAdapter): Router {
  const router = Router();
  const auth = requireAuth(authDeps);

  router.get('/provider/id-check', auth, requireRole('provider'), async (req, res) => {
    if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
    res.status(200).json(await getMyIdCheck(pool, req.user));
  });

  router.post('/provider/id-check', auth, requireRole('provider'), parseIdUpload, async (req, res) => {
    if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
    const raw = (req.files ?? {}) as Partial<Record<IdPhotoSlot, UploadedIdFile[]>>;
    const files: Partial<Record<IdPhotoSlot, UploadedIdFile>> = {
      front: raw.front?.[0],
      back: raw.back?.[0],
      selfie: raw.selfie?.[0],
    };
    res.status(201).json(await submitIdCheck(pool, req.user, req.body, files, storage));
  });

  router.get('/admin/id-checks', auth, requireRole('admin'), async (req, res) => {
    if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
    res.status(200).json(await listIdCheckQueue(pool, req.user, req.query));
  });

  // Registered before '/admin/id-checks/:userId' so "reviewed" is not read as a user id.
  router.get('/admin/id-checks/reviewed', auth, requireRole('admin'), async (req, res) => {
    if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
    res.status(200).json(await listReviewedIdChecks(pool, req.user, req.query));
  });

  router.get('/admin/id-checks/:userId/record', auth, requireRole('admin'), async (req, res) => {
    if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
    res.status(200).json(await getIdCheckRecord(pool, req.user, String(req.params.userId), storage));
  });

  router.get('/admin/id-checks/:userId', auth, requireRole('admin'), async (req, res) => {
    if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
    res.status(200).json(await getIdCheckForReview(pool, req.user, String(req.params.userId), storage));
  });

  router.delete('/admin/id-checks/:userId/claim', auth, requireRole('admin'), async (req, res) => {
    if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
    await releaseIdCheckClaim(pool, req.user, String(req.params.userId));
    res.status(204).end();
  });

  router.post('/admin/id-checks/:userId/review', auth, requireRole('admin'), async (req, res) => {
    if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
    res.status(200).json(await reviewIdCheck(pool, req.user, String(req.params.userId), req.body));
  });

  return router;
}
