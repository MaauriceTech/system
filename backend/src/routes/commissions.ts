import { Router } from 'express';
import type pg from 'pg';
import { createCommissionController } from '../controllers/commissionController.js';
import { requireAuth, requireRole, type AuthDeps } from '../middleware/auth.js';
import type { DarajaService } from '../services/darajaService.js';

export function createCommissionRouter(
  pool: pg.Pool,
  authDeps: AuthDeps,
  darajaService: DarajaService,
  darajaCallbackToken: string,
): Router {
  const router = Router();
  const ctrl = createCommissionController(pool, darajaService, darajaCallbackToken);
  const auth = requireAuth(authDeps);

  router.get('/provider/commission', auth, requireRole('provider'), ctrl.getCommission);
  router.post(
    '/providers/:id/pay-commission',
    auth,
    requireRole('provider'),
    ctrl.payCommissionById,
  );
  router.post('/provider/commission/pay', auth, requireRole('provider'), ctrl.payCommission);
  router.post(
    '/provider/commission/payments/:id/simulate',
    auth,
    requireRole('provider'),
    ctrl.simulateStk,
  );
  router.post('/daraja/callback', ctrl.darajaCallback);
  router.post('/daraja/callback/:token', ctrl.darajaCallback);
  router.get('/admin/commission-payments', auth, requireRole('admin'), ctrl.listCommissionPayments);

  return router;
}

/**
 * Root-level (no /api prefix) router with ONLY the Daraja callback. The callback URL builder
 * produces `<base>/daraja/callback` when no token is configured, so this address must keep
 * working. The rest of the commission API is served under /api only (behind the rate limiter).
 */
export function createDarajaCallbackRootRouter(
  pool: pg.Pool,
  darajaService: DarajaService,
  darajaCallbackToken: string,
): Router {
  const router = Router();
  const ctrl = createCommissionController(pool, darajaService, darajaCallbackToken);
  router.post('/daraja/callback', ctrl.darajaCallback);
  router.post('/daraja/callback/:token', ctrl.darajaCallback);
  return router;
}
