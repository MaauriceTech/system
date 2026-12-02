import { Router } from 'express';
import type pg from 'pg';
import { createAdminUserController } from '../controllers/adminUserController.js';
import { requireAuth, requireRole, type AuthDeps } from '../middleware/auth.js';

export function createAdminUserRouter(pool: pg.Pool, authDeps: AuthDeps): Router {
  const router = Router();
  const ctrl = createAdminUserController(pool);
  const auth = requireAuth(authDeps);
  const onlyAdmin = requireRole('admin');

  router.get('/admin/users', auth, onlyAdmin, ctrl.listUsers);
  router.patch('/admin/users/:id/status', auth, onlyAdmin, ctrl.setUserStatus);

  return router;
}
