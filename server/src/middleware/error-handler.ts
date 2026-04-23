import type { ErrorRequestHandler, Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { HttpError } from '../errors.js';
import { logger } from '../logger.js';
import { env } from '../config/env.js';

export const notFoundHandler = (_req: Request, res: Response) => {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: 'Route not found' },
  });
};

export const errorHandler: ErrorRequestHandler = (
  err: unknown,
  req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction
) => {
  // Always set request id from pino-http if available
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const requestId = (req as any).id as string | undefined;

  if (err instanceof ZodError) {
    res.status(422).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request payload failed validation',
        details: err.flatten(),
        requestId,
      },
    });
    return;
  }

  if (err instanceof HttpError) {
    if (err.status >= 500) logger.error({ err, requestId }, err.message);
    res.status(err.status).json({
      error: { code: err.code, message: err.message, details: err.details, requestId },
    });
    return;
  }

  // body-parser surfaces PayloadTooLargeError / parse failures as plain
  // Error subclasses with a numeric `status` and a `type` discriminator. Map
  // them to proper 4xx responses instead of leaking a 500.
  if (err && typeof err === 'object') {
    const e = err as { status?: number; statusCode?: number; type?: string; message?: string };
    const status = e.status ?? e.statusCode;
    if (
      typeof status === 'number' &&
      status >= 400 &&
      status < 500 &&
      typeof e.type === 'string' &&
      e.type.startsWith('entity.')
    ) {
      const code =
        e.type === 'entity.too.large'
          ? 'PAYLOAD_TOO_LARGE'
          : e.type === 'entity.parse.failed'
            ? 'INVALID_JSON'
            : 'BAD_REQUEST';
      res.status(status).json({
        error: { code, message: e.message ?? 'Request rejected', requestId },
      });
      return;
    }
  }

  // Unknown error: never leak internals to the client.
  logger.error({ err, requestId }, 'Unhandled error');
  res.status(500).json({
    error: {
      code: 'INTERNAL',
      message: env.isProd ? 'An unexpected error occurred' : String(err instanceof Error ? err.message : err),
      requestId,
    },
  });
};

/** Wrap an async route handler so thrown errors hit the error middleware. */
export function asyncHandler<TReq extends Request = Request>(
  fn: (req: TReq, res: Response, next: NextFunction) => Promise<unknown>
) {
  return (req: TReq, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
