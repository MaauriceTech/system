import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import type pg from 'pg';
import { MAX_PROOF_BYTES } from '../config/constants.js';
import { createErrandController } from '../controllers/errandController.js';
import { AppError } from '../lib/errors.js';
import { requireAuth, requireRole, type AuthDeps } from '../middleware/auth.js';
import type { ProofStorageAdapter } from '../services/errandService.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PROOF_BYTES },
});

const parseProofUpload: RequestHandler = (req, res, next) => {
  upload.single('file')(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        next(
          new AppError('VALIDATION_FAILED', 'Proof photo exceeds the 2 MB size limit.', {
            file: 'Proof photo must not exceed 2 MB.',
          }),
        );
        return;
      }
      next(
        new AppError('VALIDATION_FAILED', 'Invalid file upload.', {
          file: err.message,
        }),
      );
      return;
    }
    next(err);
  });
};

export function createErrandRouter(
  pool: pg.Pool,
  authDeps: AuthDeps,
  storage: ProofStorageAdapter,
): Router {
  const router = Router();
  const ctrl = createErrandController(pool, storage);
  const auth = requireAuth(authDeps);

  router.post('/errands', auth, requireRole('customer'), ctrl.createErrand);
  router.get('/errands', auth, requireRole('customer', 'provider'), ctrl.listMyErrands);
  router.get('/errands/:id', auth, ctrl.getErrand);
  router.post('/errands/:id/status', auth, ctrl.updateErrandStatus);
  router.post('/errands/:id/proof', auth, parseProofUpload, ctrl.attachProof);
  router.get('/errands/:id/messages', auth, ctrl.listMessages);
  router.post('/errands/:id/messages', auth, ctrl.sendMessage);

  return router;
}
