import 'server-only';
import { rateLimited } from './errors';

/** In-memory fixed window: fine for one instance. Move to Redis or a Postgres table before scaling out. */
const hits = new Map<string, { count: number; resetAt: number }>();

/**
 * Throws a 429 HttpError after `limit` calls with the same key inside the window. route() calls it on every
 * API request (`api:<ip>`, RATE_LIMIT_PER_MINUTE); call it again at the top of costly handlers with a
 * tighter limit: `rateLimit(\`projects:create:${user.id}\`, 30)`.
 */
export function rateLimit(key: string, limit: number, windowMs = 60_000) {
  const now = Date.now();
  if (hits.size > 10_000) {
    for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
  }
  const entry = hits.get(key);
  if (!entry || entry.resetAt <= now) {
    hits.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  if (++entry.count > limit) throw rateLimited();
}

/**
 * The caller's IP, for per-IP limits: the LAST X-Forwarded-For hop, the one the proxy in front of the app
 * appended (nginx `$proxy_add_x_forwarded_for`, Caddy, a platform load balancer). Values a client sends
 * itself sit to its left and are ignored, so a made-up header cannot reset its budget. Without a proxy,
 * Next.js fills the header from the socket only when the request has none: in production, run the app
 * behind a proxy that sets X-Forwarded-For. Behind two proxies (a CDN, then nginx), take `.at(-2)`.
 */
export function clientIp(req: Request) {
  const hops = (req.headers.get('x-forwarded-for') ?? '')
    .split(',')
    .map((hop) => hop.trim())
    .filter(Boolean);
  return hops.at(-1) || req.headers.get('x-real-ip') || 'local';
}
