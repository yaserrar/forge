import { rateLimit } from 'express-rate-limit';

/**
 * `perMinute` requests per minute and per client IP (429 above it, with Retry-After). The counters live in
 * memory: one API process. With several, give express-rate-limit a shared store (Redis…).
 */
export function rateLimiter(perMinute: number) {
  return rateLimit({
    windowMs: 60_000,
    limit: perMinute,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { statusCode: 429, message: 'Too many requests. Wait a minute and try again.' },
  });
}
