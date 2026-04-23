import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { ZodError, type ZodTypeAny, type infer as ZInfer } from 'zod';

type Source = 'body' | 'query' | 'params';

interface ValidatedRequest<TBody = unknown, TQuery = unknown, TParams = unknown> extends Request {
  validated: { body: TBody; query: TQuery; params: TParams };
}

function ensureBag(req: Request) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const r = req as any;
  if (!r.validated) r.validated = { body: undefined, query: undefined, params: undefined };
  return r.validated as { body: unknown; query: unknown; params: unknown };
}

function check(schema: ZodTypeAny, source: Source): RequestHandler {
  return (req, _res, next) => {
    try {
      const data = schema.parse(req[source]);
      ensureBag(req)[source] = data;
      next();
    } catch (err) {
      if (err instanceof ZodError) return next(err);
      next(err);
    }
  };
}

export const validateBody = <T extends ZodTypeAny>(schema: T): RequestHandler => check(schema, 'body');
export const validateQuery = <T extends ZodTypeAny>(schema: T): RequestHandler => check(schema, 'query');
export const validateParams = <T extends ZodTypeAny>(schema: T): RequestHandler => check(schema, 'params');

export type Validated<TBody extends ZodTypeAny = ZodTypeAny, TQuery extends ZodTypeAny = ZodTypeAny, TParams extends ZodTypeAny = ZodTypeAny> = ValidatedRequest<
  ZInfer<TBody>,
  ZInfer<TQuery>,
  ZInfer<TParams>
>;
