import { Router } from 'express';
import type pg from 'pg';
import { createNotificationController } from '../controllers/notificationController.js';
import { requireAuth, requireRole, type AuthDeps } from '../middleware/auth.js';

export function createNotificationRouter(pool: pg.Pool, authDeps: AuthDeps): Router {
  const router = Router();
  const ctrl = createNotificationController(pool);
  const auth = requireAuth(authDeps);

  router.get('/notifications', auth, requireRole('customer', 'provider', 'admin'), ctrl.listNotifications);
  router.post(
    '/notifications/:id/read',
    auth,
    requireRole('customer', 'provider', 'admin'),
    ctrl.markNotificationRead,
  );

  return router;
}
