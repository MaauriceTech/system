import { Router } from 'express';
import type pg from 'pg';
import { createStatsController } from '../controllers/statsController.js';
import { requireAuth, requireRole, type AuthDeps } from '../middleware/auth.js';
import type { ProofStorageAdapter } from '../services/errandService.js';

export function createStatsRouter(
  pool: pg.Pool,
  authDeps: AuthDeps,
  storage?: ProofStorageAdapter,
): Router {
  const router = Router();
  const ctrl = createStatsController(pool, storage);
  const auth = requireAuth(authDeps);

  router.get('/provider/stats', auth, requireRole('provider'), ctrl.getProviderStats);
  router.get('/admin/stats', auth, requireRole('admin'), ctrl.getAdminStats);
  router.get('/admin/errands', auth, requireRole('admin'), ctrl.listAllErrands);

  return router;
}
