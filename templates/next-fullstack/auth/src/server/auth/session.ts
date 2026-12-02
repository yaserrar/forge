import 'server-only';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { auth } from './auth';

export type SessionUser = { id: string; name: string; email: string; image: string | null; role: string };

/** For Route Handlers. `fresh` skips the 60 s cookie cache (admin checks: a removed role applies at once). */
export async function getUserFromHeaders(h: Headers, { fresh = false } = {}): Promise<SessionUser | null> {
  const session = await auth.api.getSession({ headers: h, query: fresh ? { disableCookieCache: true } : undefined });
  if (!session?.user) return null;
  const u = session.user;
  return { id: u.id, name: u.name, email: u.email, image: u.image ?? null, role: u.role ?? 'user' };
}

/** For Server Components and layouts (deduplicated per request). */
export const getCurrentUser = cache(async () => getUserFromHeaders(await headers()));

export async function requireUser(next = '/app') {
  const user = await getCurrentUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(next)}`);
  return user;
}

export async function requireAdmin() {
  const user = await requireUser('/admin');
  if (user.role !== 'admin') redirect('/app');
  return user;
}
