import { Router } from 'express';
import type pg from 'pg';
import { createSupportController } from '../controllers/supportController.js';
import { requireAuth, requireRole, type AuthDeps } from '../middleware/auth.js';

export function createSupportRouter(pool: pg.Pool, authDeps: AuthDeps): Router {
  const router = Router();
  const ctrl = createSupportController(pool);
  const auth = requireAuth(authDeps);

  router.get(
    '/support/tickets',
    auth,
    requireRole('customer', 'provider', 'admin'),
    ctrl.listTickets,
  );
  router.post(
    '/support/tickets',
    auth,
    requireRole('customer', 'provider'),
    ctrl.createTicket,
  );
  router.get(
    '/support/tickets/:id',
    auth,
    requireRole('customer', 'provider', 'admin'),
    ctrl.getTicket,
  );
  router.post(
    '/support/tickets/:id/messages',
    auth,
    requireRole('customer', 'provider', 'admin'),
    ctrl.replyTicket,
  );
  router.patch(
    '/support/tickets/:id/status',
    auth,
    requireRole('customer', 'provider', 'admin'),
    ctrl.updateStatus,
  );

  return router;
}
