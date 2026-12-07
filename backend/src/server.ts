import 'dotenv/config';
import { buildServer } from './buildServer.js';
import { logger } from './lib/logger.js';

const { app, pool, env } = buildServer();

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, nodeEnv: env.NODE_ENV }, 'Server started');
});

function shutdown(): void {
  logger.info('Shutting down gracefully...');
  server.close(() => {
    void pool.end().then(() => {
      logger.info('Pool closed, exiting.');
      process.exit(0);
    });
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
