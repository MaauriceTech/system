import express from 'express';
import type { Express } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { requestLogger } from './lib/logger.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { healthRouter } from './routes/health.js';

export interface AppOptions {
  /** Browser origin allowed by CORS (CLIENT_ORIGIN). */
  clientOrigin?: string;
  /** Trust proxy setting for rate-limiting behind reverse proxies/tunnels. */
  trustProxy?: boolean | number;
  /** Optional override for global rate limit max requests per 15-min window. */
  rateLimitMax?: number;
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

  const globalRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: options.rateLimitMax ?? (process.env.NODE_ENV === 'test' ? 10_000 : 100),
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      error: {
        code: 'VALIDATION_FAILED',
        message: 'Too many requests. Please try again later.',
      },
    },
  });
  app.use('/api', globalRateLimiter);

  app.use(express.json({ limit: '100kb' }));
  app.use('/api', healthRouter);
  options.mountRoutes?.(app);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
