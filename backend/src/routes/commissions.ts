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
  router.post('/providers/:id/pay-commission', auth, requireRole('provider'), ctrl.payCommissionById);
  router.post('/provider/commission/pay', auth, requireRole('provider'), ctrl.payCommission);
  router.post('/daraja/callback', ctrl.darajaCallback);
  router.post('/daraja/callback/:token', ctrl.darajaCallback);
  router.get('/admin/commission-payments', auth, requireRole('admin'), ctrl.listCommissionPayments);

  return router;
}
