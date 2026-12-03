import express from 'express';
import type { Express } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { requestLogger } from './lib/logger.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { healthRouter } from './routes/health.js';
import { createApiRateLimiters } from './middleware/rateLimits.js';

export interface AppOptions {
  /** Browser origin allowed by CORS (CLIENT_ORIGIN). */
  clientOrigin?: string;
  /** Trust proxy setting for rate-limiting behind reverse proxies/tunnels (TRUST_PROXY). */
  trustProxy?: boolean | number | string;
  /** Override: anonymous requests per IP per 15-min window. */
  rateLimitMax?: number;
  /** Override: signed-in requests per session per 15-min window. */
  rateLimitAuthenticatedMax?: number;
  /** Override: failed authentications (401) per IP per 15-min window. */
  rateLimitAuthFailureMax?: number;
  /** Called to add routes before the 404 and error handlers. */
  mountRoutes?: (app: Express) => void;
}

/** Builds the Express app. Kept separate from server.ts so tests can import it. */
export function createApp(options: AppOptions = {}): Express {
  const app = express();
  if (options.trustProxy !== undefined) {
    app.set('trust proxy', options.trustProxy);
  }
  app.use(requestLogger);
  app.use(helmet());
  app.use(cors({ origin: options.clientOrigin ? [options.clientOrigin] : false }));

  app.use(
    '/api',
    ...createApiRateLimiters({
      anonymousMax: options.rateLimitMax,
      authenticatedMax: options.rateLimitAuthenticatedMax,
      authFailureMax: options.rateLimitAuthFailureMax,
    }),
  );

  app.use(express.json({ limit: '100kb' }));
  app.use('/api', healthRouter);
  options.mountRoutes?.(app);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
