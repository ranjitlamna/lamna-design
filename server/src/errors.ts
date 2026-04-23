export class HttpError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
    this.name = 'HttpError';
  }
}

export const BadRequest = (msg = 'Bad request', details?: unknown) =>
  new HttpError(400, 'BAD_REQUEST', msg, details);
export const Unauthorized = (msg = 'Unauthorized') => new HttpError(401, 'UNAUTHORIZED', msg);
export const Forbidden = (msg = 'Forbidden') => new HttpError(403, 'FORBIDDEN', msg);
export const NotFound = (msg = 'Not found') => new HttpError(404, 'NOT_FOUND', msg);
export const Conflict = (msg = 'Conflict', details?: unknown) =>
  new HttpError(409, 'CONFLICT', msg, details);
export const PreconditionFailed = (msg = 'Precondition failed') =>
  new HttpError(412, 'PRECONDITION_FAILED', msg);
export const PayloadTooLarge = (msg = 'Payload too large') =>
  new HttpError(413, 'PAYLOAD_TOO_LARGE', msg);
export const UnprocessableEntity = (msg = 'Unprocessable entity', details?: unknown) =>
  new HttpError(422, 'UNPROCESSABLE_ENTITY', msg, details);
export const TooManyRequests = (msg = 'Too many requests') =>
  new HttpError(429, 'TOO_MANY_REQUESTS', msg);
export const NotImplemented = (msg = 'Not implemented', details?: unknown) =>
  new HttpError(501, 'NOT_IMPLEMENTED', msg, details);
export const Internal = (msg = 'Internal error') => new HttpError(500, 'INTERNAL', msg);
