import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { createAuthController } from '../controllers/authController.js';
import { parseAvatarUpload, type AvatarStorageAdapter } from '../lib/avatar.js';
import { requireAuth, type AuthDeps } from '../middleware/auth.js';
import type { AuthServiceDeps } from '../services/authService.js';

export function createAuthRouter(
  serviceDeps: AuthServiceDeps,
  authDeps: AuthDeps,
  avatarStorage?: AvatarStorageAdapter,
): Router {
  const router = Router();
  const ctrl = createAuthController(serviceDeps, avatarStorage);
  const auth = requireAuth(authDeps);

  const authRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: process.env.NODE_ENV === 'test' ? 10_000 : 10,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      error: {
        code: 'VALIDATION_FAILED',
        message: 'Too many authentication attempts. Please try again later.',
      },
    },
  });

  router.post('/auth/register', authRateLimiter, ctrl.register);
  router.post('/auth/resend-confirmation', authRateLimiter, ctrl.resendConfirmation);
  router.post('/auth/forgot-password', authRateLimiter, ctrl.forgotPassword);
  router.post('/auth/reset-password', authRateLimiter, ctrl.resetPassword);
  router.post('/auth/login', authRateLimiter, ctrl.login);
  router.post('/auth/logout', auth, ctrl.logout);
  router.get('/auth/session', auth, ctrl.getSession);
  router.post('/auth/refresh', authRateLimiter, ctrl.refresh);
  router.post('/auth/avatar', auth, parseAvatarUpload, ctrl.updateAvatar);
  router.delete('/auth/avatar', auth, ctrl.deleteAvatar);

  return router;
}
