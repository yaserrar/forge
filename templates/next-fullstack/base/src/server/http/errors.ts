import 'server-only';

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'UNPROCESSABLE'
  | 'INTERNAL';

/** Thrown by services and handlers; route() turns it into `{ message, code, details? }` with its status. */
export class HttpError extends Error {
  constructor(
    public status: number,
    public code: ErrorCode,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const notFound = (what: string) => new HttpError(404, 'NOT_FOUND', `${what} not found.`);
export const conflict = (message: string) => new HttpError(409, 'CONFLICT', message);
export const unprocessable = (message: string) => new HttpError(422, 'UNPROCESSABLE', message);
export const unauthorized = () => new HttpError(401, 'UNAUTHORIZED', 'Sign in to continue.');
export const forbidden = () => new HttpError(403, 'FORBIDDEN', 'You don’t have access to this.');
export const rateLimited = () => new HttpError(429, 'RATE_LIMITED', 'Too many requests. Wait a minute and try again.');
