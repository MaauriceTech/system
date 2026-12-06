import { Router } from 'express';
import type pg from 'pg';
import { createTrustController } from '../controllers/trustController.js';
import { requireAuth, requireRole, type AuthDeps } from '../middleware/auth.js';

export function createTrustRouter(pool: pg.Pool, authDeps: AuthDeps): Router {
  const router = Router();
  const ctrl = createTrustController(pool);
  const auth = requireAuth(authDeps);

  router.post('/errands/:id/rating', auth, requireRole('customer'), ctrl.submitRating);
  router.post('/errands/:id/report', auth, requireRole('customer', 'provider'), ctrl.reportErrand);
  router.get('/reports/mine', auth, requireRole('customer', 'provider'), ctrl.listMyReports);

  router.post(
    '/provider/verification-request',
    auth,
    requireRole('provider'),
    ctrl.requestVerification,
  );

  router.get('/admin/reports', auth, requireRole('admin'), ctrl.listReports);
  // Strikes: provider sees their own; admins see any provider's and can remove one.
  router.get('/provider/strikes', auth, requireRole('provider'), ctrl.myStrikes);
  router.get('/admin/providers/:id/strikes', auth, requireRole('admin'), ctrl.providerStrikes);
  router.post('/admin/strikes/:id/remove', auth, requireRole('admin'), ctrl.removeStrike);
  router.post('/admin/providers/:id/strikes/clear', auth, requireRole('admin'), ctrl.clearStrikeReview);
  router.post('/admin/reports/:id/review', auth, requireRole('admin'), ctrl.reviewReport);

  router.get(
    '/admin/verification-requests',
    auth,
    requireRole('admin'),
    ctrl.listVerificationRequests,
  );
  router.post(
    '/admin/verification-requests/:providerId/review',
    auth,
    requireRole('admin'),
    ctrl.reviewVerification,
  );

  return router;
}
