import { Router } from 'express';
import type pg from 'pg';
import { createProviderController } from '../controllers/providerController.js';
import { parseAvatarUpload, type AvatarStorageAdapter } from '../lib/avatar.js';
import { requireAuth, requireRole, type AuthDeps } from '../middleware/auth.js';

export function createProviderRouter(
  pool: pg.Pool,
  authDeps: AuthDeps,
  avatarStorage?: AvatarStorageAdapter,
): Router {
  const router = Router();
  const ctrl = createProviderController(pool, avatarStorage);
  const auth = requireAuth(authDeps);

  router.put('/provider/listing', auth, requireRole('provider'), ctrl.saveListing);
  router.get('/provider/profile', auth, requireRole('provider'), ctrl.getMyProfile);
  router.patch('/provider/availability', auth, requireRole('provider'), ctrl.setAvailability);
  router.patch('/provider/express', auth, requireRole('provider'), ctrl.setExpressToggle);
  router.post('/provider/avatar', auth, requireRole('provider'), parseAvatarUpload, ctrl.updateAvatar);
  router.delete('/provider/avatar', auth, requireRole('provider'), ctrl.deleteAvatar);

  router.get('/providers', auth, requireRole('customer'), ctrl.listProviders);
  router.get('/providers/:userId', auth, requireRole('customer', 'admin'), ctrl.getProvider);
  router.post('/matches', auth, requireRole('customer'), ctrl.matchProviders);

  router.get('/saved-providers', auth, requireRole('customer'), ctrl.listSavedProviders);
  router.post('/saved-providers/:providerId', auth, requireRole('customer'), ctrl.saveProvider);
  router.delete('/saved-providers/:providerId', auth, requireRole('customer'), ctrl.unsaveProvider);

  return router;
}
