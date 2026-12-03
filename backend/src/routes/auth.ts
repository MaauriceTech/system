import { Router } from 'express';
import { createAuthController } from '../controllers/authController.js';
import { parseAvatarUpload, type AvatarStorageAdapter } from '../lib/avatar.js';
import { requireAuth, type AuthDeps } from '../middleware/auth.js';
import { createAuthRateLimiters } from '../middleware/rateLimits.js';
import type { AuthServiceDeps } from '../services/authService.js';

export function createAuthRouter(
  serviceDeps: AuthServiceDeps,
  authDeps: AuthDeps,
  avatarStorage?: AvatarStorageAdapter,
): Router {
  const router = Router();
  const ctrl = createAuthController(serviceDeps, avatarStorage);
  const auth = requireAuth(authDeps);

  const authLimits = createAuthRateLimiters();

  router.post('/auth/register', ...authLimits.attempt, ctrl.register);
  router.post('/auth/resend-confirmation', ...authLimits.attempt, ctrl.resendConfirmation);
  router.post('/auth/forgot-password', ...authLimits.attempt, ctrl.forgotPassword);
  router.post('/auth/reset-password', ...authLimits.attempt, ctrl.resetPassword);
  router.post('/auth/login', ...authLimits.attempt, ctrl.login);
  router.post('/auth/logout', auth, ctrl.logout);
  router.get('/auth/session', auth, ctrl.getSession);
  router.post('/auth/refresh', authLimits.refresh, ctrl.refresh);
  router.post('/auth/avatar', auth, parseAvatarUpload, ctrl.updateAvatar);
  router.delete('/auth/avatar', auth, ctrl.deleteAvatar);

  return router;
}
