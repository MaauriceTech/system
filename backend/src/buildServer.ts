import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { createPool } from './db/pool.js';
import { parseTrustProxy } from './middleware/rateLimits.js';
import { createSupabaseAdmin, createSupabaseAnon } from './lib/supabase.js';
import { createAdminUserRouter } from './routes/adminUsers.js';
import { createAuthRouter } from './routes/auth.js';
import { createCommissionRouter, createDarajaCallbackRootRouter } from './routes/commissions.js';
import { createErrandRouter } from './routes/errands.js';
import { createEmailRouter } from './routes/emails.js';
import { createIdCheckRouter } from './routes/idChecks.js';
import { createNotificationRouter } from './routes/notifications.js';
import { createProviderRouter } from './routes/providers.js';
import { createStatsRouter } from './routes/stats.js';
import { createSupportRouter } from './routes/support.js';
import { createTrustRouter } from './routes/trust.js';
import { buildAuthDeps } from './services/authService.js';
import { processDarajaCallback } from './services/commissionService.js';
import { createDarajaService } from './services/darajaService.js';
import { createResendSender } from './services/emailService.js';
import { createSupabaseProofStorage } from './services/errandService.js';
import { createSupabaseAvatarStorage } from './lib/avatar.js';
import { createSupabaseIdDocStorage } from './services/idCheckService.js';

import type { Express } from 'express';
import type pg from 'pg';
import type { Env } from './config/env.js';

/** Builds the fully wired API (routes, DB pool, storage, Daraja). Used by server.ts locally and api/index.js on Vercel. */
export function buildServer(): { app: Express; pool: pg.Pool; env: Env } {
  const env = loadEnv(process.env);
  const pool = createPool(env.DATABASE_URL);
  const supabaseAdmin = createSupabaseAdmin(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  const supabaseAnon = createSupabaseAnon(env.SUPABASE_URL, env.SUPABASE_ANON_KEY);
  const authDeps = buildAuthDeps(pool, supabaseAdmin);
  const authServiceDeps = { pool, supabaseAdmin, supabaseAnon, clientOrigin: env.CLIENT_ORIGIN };
  const proofStorage = createSupabaseProofStorage(supabaseAdmin);
  const avatarStorage = createSupabaseAvatarStorage(supabaseAdmin);
  const idDocStorage = createSupabaseIdDocStorage(supabaseAdmin);

  const darajaService = createDarajaService({
    mode: env.DARAJA_MODE,
    simulation: env.darajaSimulation,
    pool,
    sandboxConfig:
      env.DARAJA_MODE === 'sandbox'
        ? {
            consumerKey: env.DARAJA_CONSUMER_KEY!,
            consumerSecret: env.DARAJA_CONSUMER_SECRET!,
            shortcode: env.DARAJA_SHORTCODE!,
            passkey: env.DARAJA_PASSKEY!,
            callbackUrl: env.DARAJA_CALLBACK_URL!,
            callbackToken: env.DARAJA_CALLBACK_TOKEN,
            testPhone: env.DARAJA_TEST_PHONE,
            testPhoneNumber: env.DARAJA_TEST_PHONE_NUMBER || env.DARAJA_TEST_PHONE,
            env: env.DARAJA_ENV,
          }
        : undefined,
    onCallback: async (body) => {
      await processDarajaCallback(pool, body, darajaService);
    },
  });

  const app = createApp({
    clientOrigin: env.CLIENT_ORIGIN,
    trustProxy: parseTrustProxy(env.TRUST_PROXY),
    mountRoutes(a) {
      a.use('/api', createAuthRouter(authServiceDeps, authDeps, avatarStorage));
      a.use('/api', createAdminUserRouter(pool, authDeps));
      a.use('/api', createProviderRouter(pool, authDeps, avatarStorage));
      a.use('/api', createErrandRouter(pool, authDeps, proofStorage));
      a.use('/api', createIdCheckRouter(pool, authDeps, idDocStorage));
      a.use('/api', createNotificationRouter(pool, authDeps));
      a.use('/api', createSupportRouter(pool, authDeps));
      a.use('/api', createTrustRouter(pool, authDeps));
      a.use(
        '/api',
        createCommissionRouter(pool, authDeps, darajaService, env.DARAJA_CALLBACK_TOKEN),
      );
      // Root mount serves only the Daraja callback (see createDarajaCallbackRootRouter).
      a.use('/', createDarajaCallbackRootRouter(pool, darajaService, env.DARAJA_CALLBACK_TOKEN));
      a.use('/api', createStatsRouter(pool, authDeps, proofStorage));
      a.use(
        '/api',
        createEmailRouter(pool, env.EMAIL_CRON_SECRET, {
          sender:
            env.RESEND_API_KEY && env.NODE_ENV !== 'test'
              ? createResendSender(env.RESEND_API_KEY, env.EMAIL_FROM)
              : null,
          appUrl: env.CLIENT_ORIGIN,
          redirectTo: env.EMAIL_REDIRECT_TO,
        }),
      );
    },
  });
  return { app, pool, env };
}
