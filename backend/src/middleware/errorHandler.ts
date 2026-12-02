import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError, zodFields } from '../lib/errors.js';
import { logger } from '../lib/logger.js';

/** Any path no route handled. */
export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Not found.' } });
};

/** One place that turns errors into the standard { error: { code, message, fields? } } shape. */
export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  if (err instanceof AppError) {
    res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.fields ? { fields: err.fields } : {}),
      },
    });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_FAILED',
        message: 'Please check the highlighted fields.',
        fields: zodFields(err),
      },
    });
    return;
  }
  // Malformed JSON body from the client.
  if (
    typeof err === 'object' &&
    err !== null &&
    (err as { type?: string }).type === 'entity.parse.failed'
  ) {
    res.status(400).json({
      error: { code: 'VALIDATION_FAILED', message: 'The request body is not valid JSON.' },
    });
    return;
  }
  // Unexpected: log details on the server only, send a generic message.
  logger.error(
    { reqId: req.id, err: err instanceof Error ? err.message : 'unknown' },
    'Unhandled error',
  );
  res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' },
  });
};
