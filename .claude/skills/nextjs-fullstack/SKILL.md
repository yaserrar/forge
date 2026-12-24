---
name: nextjs-fullstack
description: Create or extend a full-stack Next.js 16 app where one Next.js project is both the backend and the frontend. Route Handlers + services + Prisma 7 (PostgreSQL), Better Auth, Zod schemas shared by client and server, TanStack Query, Tailwind v4 + shadcn/ui, iconsax Bulk icons, React Hook Form, nuqs, Zustand, pino, Resend, Vitest + Playwright, Docker. Use it to start a new SaaS-style web app, add a feature to one, or review one. It covers structure, layers, the route() wrapper, auth and roles, errors, data access, UI and design rules, SEO, tests and deployment.
---

# Next.js full-stack app

This skill is self-contained. **One Next.js app is the whole product.**
- Route Handlers under `src/app/api/**` are the backend, and business logic lives in server-only services.
- The React client calls those handlers through typed services and TanStack Query.
- Server Components handle auth gating, public pages and SEO.

The patterns come from several production apps (an AI mock interviewer, a spec-to-backlog planner, a ticket-to-PR runner) built this way.

## 0. How to work

1. **Ask only what you can't default:** the product name, the first resources, who signs in (email + password? Google? an admin role?), and whether there are plans or limits. Optional parts (email, AI, files, realtime, jobs, i18n) are added only when asked (§9).
2. **Build in this order:**
   1. Scaffold (§2).
   2. Core server files (§4).
   3. Auth (§5).
   4. One resource end to end (§6): Prisma model → schema → service → presenter → route → client service → hook → page, with tests.
   5. Then the other resources, following the same pattern.
3. **This Next.js has breaking changes compared with older versions.** Next 16 writes an `AGENTS.md` pointing at `node_modules/next/dist/docs/`. Read the relevant guide before using an API you're unsure of. Key changes:
   - `proxy.ts` replaces `middleware.ts`;
   - `params`, `searchParams`, `cookies()` and `headers()` are **async**;
   - Turbopack is the default;
   - `next lint` is gone.

   For Prisma 7:
   - `prisma.config.ts` holds the datasource URL;
   - the `prisma-client` generator outputs into `src/generated/prisma`;
   - a driver adapter (`@prisma/adapter-pg`) is required;
   - `migrate dev` doesn't run `generate`.
4. **Definition of done:**
   - `npm run typecheck && npm run lint && npm test && npm run build && npm run test:e2e` all pass.
   - Every screen you touched was checked in a real browser in **light and dark** at **1280, 768 and 375 px**: no sideways scroll, and dialogs fit.

## 1. Stack

| Concern | Choice | Notes |
|---|---|---|
| Framework | **Next.js 16** App Router, **React 19.2**, **TypeScript strict** | Alias `~/*` → `src/*` |
| DB | **PostgreSQL 16** + **Prisma 7** (`prisma-client` generator, `@prisma/adapter-pg`) | Import from `~/generated/prisma/client` |
| Auth | **Better Auth** (email + password, optional Google, admin plugin for roles and bans) | Mounted at `/api/auth/[...all]` |
| Validation | **Zod 4**, `schemas/<model>.ts` shared by forms and routes | |
| Server state | **TanStack Query 5** | |
| URL state / UI state | **nuqs** / **Zustand 5** (UI only) | |
| Forms | **React Hook Form** + `@hookform/resolvers/zod` + shadcn `Field` | |
| UI | **Tailwind CSS v4** + **shadcn/ui** (Radix, "vega" style) + `tw-animate-css`, **sonner**, **next-themes**, **motion** | Tokens only in `globals.css` |
| Icons | **iconsax-react**, **Bulk** variant | **Never lucide.** Needs the postinstall patch (§4.1) |
| Tables | **TanStack Table v8** (+ Virtual) | |
| Dates | **date-fns** | Never native date or time inputs |
| Logs | **pino** (`serverExternalPackages`) | |
| Email | **Resend**, logged to the console when no key is set | |
| AI (optional) | `@anthropic-ai/sdk` | The app must work without a key (built-in fallback) |
| Tests | **Vitest** (unit + services on a test DB), **Playwright** + axe | |

**Why Route Handlers + React Query, not Server Actions, for data:**
- Server Actions run sequentially per client, are POST-only and can't be cached. That's a poor fit for lists with filters, parallel mutations, optimistic updates and polling.
- Route Handlers give one transport for everything: GETs cache, dedupe and run in parallel, and the same endpoints serve SSE streams, webhooks, a public API and e2e API tests.
- Server Components still do auth gating in layouts, marketing, legal and SEO pages (they call services directly), `generateMetadata`, `sitemap`, `robots` and OG images.

## 2. Scaffold

```bash
npx create-next-app@latest app --ts --eslint --tailwind --app --src-dir --import-alias "~/*" --use-npm
cd app
npm i @prisma/client @prisma/adapter-pg pg better-auth zod @tanstack/react-query @tanstack/react-table \
      react-hook-form @hookform/resolvers nuqs zustand sonner next-themes motion date-fns iconsax-react \
      server-only pino resend dotenv
npm i -D prisma @types/pg pino-pretty tsx vitest @playwright/test @axe-core/playwright \
         @tanstack/react-query-devtools prettier prettier-plugin-tailwindcss
npx shadcn@latest init        # Radix, style "vega", base color neutral, CSS variables
npx shadcn@latest add button input textarea label field select checkbox switch radio-group dialog sheet \
  popover calendar dropdown-menu command tooltip sonner skeleton badge card table tabs separator avatar \
  scroll-area alert-dialog sidebar breadcrumb
npm uninstall lucide-react    # replace every lucide import shadcn wrote with iconsax-react
npx playwright install chromium
createdb app_dev && createdb app_test
```

`package.json` scripts:
```json
{
  "dev": "next dev --port 3000",
  "build": "next build",
  "start": "next start --port 3000",
  "lint": "eslint --max-warnings 0",
  "typecheck": "next typegen && tsc --noEmit",
  "format": "prettier --write \"src/**/*.{ts,tsx}\"",
  "test": "vitest run",
  "test:e2e": "playwright test",
  "db:migrate": "prisma migrate dev",
  "db:generate": "prisma generate",
  "db:deploy": "prisma migrate deploy",
  "db:seed": "tsx prisma/seed.ts",
  "db:studio": "prisma studio",
  "postinstall": "node scripts/patch-iconsax.mjs && prisma generate"
}
```
Add `src/generated/` to `.gitignore`.

`.env.example`:
```bash
DATABASE_URL=postgresql://user@localhost:5432/app_dev
APP_URL=http://localhost:3000
# 32+ random characters: openssl rand -base64 32
BETTER_AUTH_SECRET=
# Comma-separated emails that become admins when they sign up
ADMIN_EMAILS=
# Optional
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
RESEND_API_KEY=
EMAIL_FROM=Acme <onboarding@resend.dev>
ANTHROPIC_API_KEY=
LOG_LEVEL=debug
```

## 3. Structure

```
app/
├── next.config.ts · prisma.config.ts · tsconfig.json · eslint.config.mjs · components.json
├── vitest.config.mts · playwright.config.ts · Dockerfile · docker-compose.yml
├── prisma/  schema.prisma · migrations/ · seed.ts
├── scripts/ patch-iconsax.mjs
├── e2e/     <feature>.spec.ts · helpers/
└── src/
    ├── proxy.ts                         # optimistic cookie gate for /app, /account, /admin
    ├── app/
    │   ├── layout.tsx · globals.css · icon.svg · robots.ts · sitemap.ts · opengraph-image.tsx · not-found.tsx
    │   ├── (marketing)/                 # landing, pricing… Server Components
    │   ├── (auth)/sign-in · sign-up · forgot-password · reset-password
    │   ├── (app)/app/…                  # signed-in product (layout: requireUser() + AppShell)
    │   ├── (app)/account/…  (app)/admin/…
    │   └── api/
    │       ├── auth/[...all]/route.ts   # Better Auth
    │       ├── health/route.ts
    │       ├── me/route.ts
    │       ├── projects/route.ts · projects/[id]/route.ts
    │       └── admin/…
    ├── server/                          # server-only: every file starts with `import 'server-only'`
    │   ├── config/   env.ts · prisma.ts · logger.ts · mail.ts
    │   ├── http/     route.ts (wrapper) · errors.ts · rate-limit.ts
    │   ├── auth/     auth.ts (Better Auth) · session.ts (getCurrentUser, requireUser, requireAdmin)
    │   ├── presenters/<model>.presenter.ts   # Prisma row → DTO
    │   └── modules/<models>/<models>.service.ts   # business rules + Prisma, one folder per feature
    ├── schemas/<model>.ts               # Zod: bodies, queries, params, forms (client + server)
    ├── types/<model>.ts                 # DTOs the API returns (what presenters produce)
    ├── services/api/client.ts · <models>.ts   # browser → /api calls
    ├── hooks/<models>.ts                # React Query hooks
    ├── store/<name>.store.ts            # Zustand, UI state only
    ├── components/ ui/ · layout/ · shared/ · marketing/ · <feature>/
    ├── lib/                             # cn, query-client, query-keys, form-errors, format, auth-client
    ├── constants/                       # routes, nav, brand, plans copy
    └── generated/prisma/                # generated, gitignored
```

**One model = one file per layer, same name everywhere.** For `Project`:

`prisma` model → `schemas/project.ts` → `server/modules/projects/projects.service.ts` → `server/presenters/project.presenter.ts` → `types/project.ts` → `app/api/projects/route.ts` (+ `[id]/route.ts`) → `services/api/projects.ts` → `hooks/projects.ts` → `components/projects/*`

- Plural names for services, routes, hooks and API files; singular for schemas, types and presenters.
- File names are kebab-case.

**Layer rules**
- **Route handlers are thin:** auth → parse → call one service → return. They go through `route()` (§4.5).
- **Services hold every business rule and every Prisma call.** They always scope by owner or tenant, and they throw `HttpError` helpers. Multi-writes go in `prisma.$transaction`. They return DTOs through presenters, never raw rows (rows can carry secrets and Dates).
- **Client code never imports `server/`.** The `server-only` import makes that a build error.
- **Components** use hooks only. Hooks call `services/api/*`, and those call `client.ts`.

## 4. Core files

### 4.1 `scripts/patch-iconsax.mjs` (keep it; runs on every install)
iconsax-react sets its defaults through `defaultProps`, which React 19 ignores, so icons render invisible. This patch makes **Bulk + currentColor + 24** the real defaults.
```js
// Make iconsax-react default to the Bulk variant in currentColor. Idempotent.
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = join(process.cwd(), 'node_modules', 'iconsax-react', 'dist');
let patched = 0;
for (const dir of ['esm', 'cjs']) {
  const path = join(root, dir);
  if (!existsSync(path)) continue;
  for (const file of readdirSync(path)) {
    if (!file.endsWith('.js') || file.startsWith('index') || file.startsWith('_')) continue;
    const full = join(path, file);
    const src = readFileSync(full, 'utf8');
    if (src.includes('/* iconsax-bulk-patched */')) continue;
    const out = src
      .replace(/variant = (_ref\d+)\.variant,/, "variant = $1.variant === void 0 ? 'Bulk' : $1.variant,")
      .replace(/color = (_ref\d+)\.color,(\s+size)/, "color = $1.color === void 0 ? 'currentColor' : $1.color,$2")
      .replace(/size = (_ref\d+)\.size,/, "size = $1.size === void 0 ? '24' : $1.size,");
    if (out !== src) {
      writeFileSync(full, '/* iconsax-bulk-patched */\n' + out);
      patched++;
    }
  }
}
console.log(`patch-iconsax: ${patched} files patched`);
```
Use `import { Add, Trash } from 'iconsax-react'`, sized with `className="size-4"` (`size-5` in nav). Find names at https://iconsax-react.pages.dev/. Icon-only buttons get an `aria-label`.

### 4.2 `next.config.ts` and `prisma.config.ts`
```ts
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Node-only packages stay out of the server bundle
  serverExternalPackages: ['pino', 'pino-pretty'],
  experimental: { optimizePackageImports: ['iconsax-react', 'date-fns'] },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
    ];
  },
};

export default nextConfig;
```
```ts
import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'tsx prisma/seed.ts' },
  datasource: { url: process.env['DATABASE_URL'] },
});
```

### 4.3 `src/server/config/env.ts`, `prisma.ts`, `logger.ts`
```ts
import 'server-only';
import { z } from 'zod';

const optional = z.string().optional().transform((v) => (v && v.trim() ? v.trim() : undefined));

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    APP_URL: z.url().default('http://localhost:3000'),
    BETTER_AUTH_SECRET: optional,
    ADMIN_EMAILS: z
      .string()
      .optional()
      .transform((v) => (v ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)),
    GOOGLE_CLIENT_ID: optional,
    GOOGLE_CLIENT_SECRET: optional,
    RESEND_API_KEY: optional,
    EMAIL_FROM: z.string().default('Acme <onboarding@resend.dev>'),
    ANTHROPIC_API_KEY: optional,
    LOG_LEVEL: z.string().optional(),
  })
  .superRefine((v, ctx) => {
    // Checked when the server starts, not during `next build` (the image is built without secrets)
    const building = process.env.NEXT_PHASE === 'phase-production-build';
    if (v.NODE_ENV === 'production' && !building && (v.BETTER_AUTH_SECRET?.length ?? 0) < 32) {
      ctx.addIssue({ code: 'custom', path: ['BETTER_AUTH_SECRET'], message: 'Set a BETTER_AUTH_SECRET of 32+ characters' });
    }
  });

export const env = envSchema.parse(process.env);
export const googleAuthEnabled = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
```
```ts
import 'server-only';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '~/generated/prisma/client';
import { env } from './env';

// One client per process (dev hot reload would otherwise open a new pool on every change)
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ?? new PrismaClient({ adapter: new PrismaPg({ connectionString: env.DATABASE_URL }) });

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;
```
```ts
import 'server-only';
import pino from 'pino';

/** JSON lines in production. Never log secrets, tokens, cookies or request bodies: pass ids. */
export const logger = pino({
  level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === 'production' ? 'info' : 'debug'),
  redact: { paths: ['password', '*.password', 'token', '*.token', 'authorization', '*.authorization'], censor: '[redacted]' },
  timestamp: pino.stdTimeFunctions.isoTime,
});
```

### 4.4 `src/server/http/errors.ts`
```ts
import 'server-only';

export type ErrorCode =
  | 'VALIDATION_ERROR' | 'UNAUTHORIZED' | 'FORBIDDEN' | 'NOT_FOUND'
  | 'CONFLICT' | 'PLAN_LIMIT' | 'RATE_LIMITED' | 'UNPROCESSABLE' | 'INTERNAL';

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
export const planLimit = (limit: number, used: number) =>
  new HttpError(402, 'PLAN_LIMIT', `Your plan allows ${limit}.`, { limit, used });
```
**Error contract** (the client relies on it): `{ message, code, details?, issues? }`.
- `issues` is `[{ path, message }]`, sent with 400 `VALIDATION_ERROR`.
- The QueryClient handles 401 globally (to sign-in), and `PLAN_LIMIT` too if plans exist.
- Mutations toast their error unless `meta: { silent: true }`.

### 4.5 `src/server/http/route.ts`
```ts
import 'server-only';
import type { NextRequest } from 'next/server';
import { z, ZodError } from 'zod';
import { Prisma } from '~/generated/prisma/client';
import { getUserFromHeaders, type SessionUser } from '~/server/auth/session';
import { logger } from '~/server/config/logger';
import { HttpError, forbidden, unauthorized } from './errors';

type Infer<T> = T extends z.ZodType ? z.output<T> : undefined;
type AuthLevel = 'public' | 'user' | 'admin';
type RouteOptions<P, Q, B, A extends AuthLevel> = { auth?: A; params?: P; query?: Q; body?: B; status?: number };
type HandlerContext<P, Q, B, A extends AuthLevel> = {
  req: NextRequest;
  /** The signed-in user (always set unless `auth: 'public'`). */
  user: A extends 'public' ? SessionUser | null : SessionUser;
  params: Infer<P>;
  query: Infer<Q>;
  body: Infer<B>;
};

/**
 * Thin route-handler wrapper: authenticate (signed-in user by default, `auth: 'admin'`, `auth: 'public'`)
 * → parse params/query/body with Zod → call the handler → serialise. Errors map to the client contract.
 * Returning undefined → 204; returning a Response (SSE, file, redirect) passes it through.
 */
export function route<
  P extends z.ZodType | undefined = undefined,
  Q extends z.ZodType | undefined = undefined,
  B extends z.ZodType | undefined = undefined,
  A extends AuthLevel = 'user',
>(opts: RouteOptions<P, Q, B, A>, handler: (ctx: HandlerContext<P, Q, B, A>) => unknown) {
  return async (req: NextRequest, ctx: { params: Promise<unknown> }) => {
    try {
      const level: AuthLevel = opts.auth ?? 'user';
      const user = await getUserFromHeaders(req.headers, { fresh: level === 'admin' });
      if (level !== 'public' && !user) throw unauthorized();
      if (level === 'admin' && user?.role !== 'admin') throw forbidden();

      const params = opts.params ? opts.params.parse((await ctx?.params) ?? {}) : undefined;
      const query = opts.query ? opts.query.parse(Object.fromEntries(req.nextUrl.searchParams)) : undefined;
      const body = opts.body ? opts.body.parse(await req.json().catch(() => ({}))) : undefined;

      const result = await handler({ req, user, params, query, body } as HandlerContext<P, Q, B, A>);
      if (result instanceof Response) return result;
      if (result === undefined) return new Response(null, { status: 204 });
      return Response.json(result, { status: opts.status ?? 200 });
    } catch (err) {
      return toErrorResponse(err);
    }
  };
}

function toErrorResponse(err: unknown): Response {
  if (err instanceof HttpError) {
    return Response.json({ message: err.message, code: err.code, details: err.details }, { status: err.status });
  }
  if (err instanceof ZodError) {
    const issues = err.issues.map((i) => ({
      path: i.path.filter((p): p is string | number => typeof p !== 'symbol'),
      message: i.message,
    }));
    return Response.json({ message: issues[0]?.message ?? 'Check the highlighted fields.', code: 'VALIDATION_ERROR', issues }, { status: 400 });
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2025') return Response.json({ message: 'Not found.', code: 'NOT_FOUND' }, { status: 404 });
    if (err.code === 'P2002') return Response.json({ message: 'This already exists.', code: 'CONFLICT' }, { status: 409 });
  }
  logger.error({ err }, 'Unhandled route error');
  return Response.json({ message: 'Something went wrong. Try again.', code: 'INTERNAL' }, { status: 500 });
}
```

### 4.6 `src/server/http/rate-limit.ts`
```ts
import 'server-only';
import { rateLimited } from './errors';

/** In-memory fixed window: fine for one instance. Move to Redis or a Postgres table before scaling out. */
const hits = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(key: string, limit: number, windowMs = 60_000) {
  const now = Date.now();
  const entry = hits.get(key);
  if (!entry || entry.resetAt <= now) {
    hits.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  if (++entry.count > limit) throw rateLimited();
}
```
Call it at the top of costly handlers (AI calls, uploads, invites) with `rateLimit(\`ai:${user.id}\`, 10)`. Better Auth rate-limits its own endpoints (§5).

## 5. Auth (Better Auth)

```ts
// src/server/auth/auth.ts
import 'server-only';
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { nextCookies } from 'better-auth/next-js';
import { admin } from 'better-auth/plugins';
import { env, googleAuthEnabled } from '~/server/config/env';
import { prisma } from '~/server/config/prisma';
import { sendMail } from '~/server/config/mail';

export const auth = betterAuth({
  appName: 'Acme',
  baseURL: env.APP_URL,
  secret: env.BETTER_AUTH_SECRET ?? 'dev-only-secret-change-me-dev-only-secret',
  trustedOrigins: [env.APP_URL],
  database: prismaAdapter(prisma, { provider: 'postgresql' }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await sendMail({ to: user.email, subject: 'Reset your password', text: `Reset your password: ${url}` });
    },
  },
  socialProviders: googleAuthEnabled
    ? { google: { clientId: env.GOOGLE_CLIENT_ID!, clientSecret: env.GOOGLE_CLIENT_SECRET!, prompt: 'select_account' } }
    : {},
  session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24, cookieCache: { enabled: true, maxAge: 60 } },
  rateLimit: {
    enabled: env.NODE_ENV === 'production',
    window: 60,
    max: 100,
    customRules: { '/sign-in/email': { window: 60, max: 10 }, '/sign-up/email': { window: 60, max: 5 } },
  },
  databaseHooks: {
    user: {
      create: {
        // Bootstrap admins from ADMIN_EMAILS
        before: async (user) =>
          ({ data: env.ADMIN_EMAILS.includes(user.email.toLowerCase()) ? { ...user, role: 'admin' } : user }),
      },
    },
  },
  plugins: [admin(), nextCookies()], // nextCookies must be last
});
```
```ts
// src/app/api/auth/[...all]/route.ts
import { toNextJsHandler } from 'better-auth/next-js';
import { auth } from '~/server/auth/auth';

export const { GET, POST } = toNextJsHandler(auth);
```
```ts
// src/server/auth/session.ts
import 'server-only';
import { cache } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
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
```
```ts
// src/proxy.ts: optimistic gate only (cookie present). Real checks run in layouts and route handlers.
import { NextResponse, type NextRequest } from 'next/server';
import { getSessionCookie } from 'better-auth/cookies';

const PRIVATE = ['/app', '/account', '/admin'];

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isPrivate = PRIVATE.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (isPrivate && !getSessionCookie(request)) {
    const url = new URL('/sign-in', request.url);
    url.searchParams.set('next', `${pathname}${search}`);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ['/((?!api|_next|.*\\.[a-zA-Z0-9]+$).*)'] };
```
```ts
// src/lib/auth-client.ts: browser side. Components use hooks/auth.ts wrappers (useSession, useSignIn…).
import { createAuthClient } from 'better-auth/react';
import { adminClient } from 'better-auth/client/plugins';

export const authClient = createAuthClient({ plugins: [adminClient()] });
```
**Database tables:** run `npx @better-auth/cli@latest generate`. It adds the `User`, `Session`, `Account` and `Verification` models, with the admin plugin's `role` and `banned` fields, to `schema.prisma`. Then run `npx prisma migrate dev --name auth && npx prisma generate`.

Auth rules:
- `(app)/layout.tsx` calls `requireUser()`, and admin layouts call `requireAdmin()`.
- Every route is `auth: 'user'` by default. `auth: 'public'` must be chosen explicitly.
- Hide UI for roles a user doesn't have, but **enforce on the server**.
- If the product has workspaces or teams, add a `workspace` option to `route()` that loads the membership and checks a minimum role, and scope every query by `workspaceId`.

## 6. A resource end to end (the pattern to copy)

### Prisma model (`prisma/schema.prisma`)
```prisma
generator client {
  provider = "prisma-client"
  output   = "../src/generated/prisma"
}

datasource db {
  provider = "postgresql"
}

model Project {
  id          String   @id @default(uuid()) @db.Uuid
  ownerId     String
  owner       User     @relation(fields: [ownerId], references: [id], onDelete: Cascade)
  name        String   @db.VarChar(120)
  description String?
  createdAt   DateTime @default(now()) @db.Timestamptz(3)
  updatedAt   DateTime @updatedAt @db.Timestamptz(3)

  @@unique([ownerId, name])
  @@index([ownerId, createdAt])
  @@map("projects")
}
// add `projects Project[]` to the User model generated by Better Auth
```
Then run `npx prisma migrate dev --name projects && npx prisma generate`. Read the generated SQL before committing it.

### Schemas (`src/schemas/project.ts`, shared by client and server)
```ts
import { z } from 'zod';

export const projectBody = z.object({
  name: z.string().trim().min(1, 'Give the project a name.').max(120, 'Keep the name under 120 characters.'),
  description: z.string().trim().max(2000, 'Keep the description under 2,000 characters.').nullish().transform((v) => v || null),
});
export const projectPatch = projectBody.partial();
export const projectParams = z.object({ id: z.uuid() });
export const listProjectsQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(200).optional(),
});

export type ProjectBody = z.output<typeof projectBody>;
export type ProjectPatch = z.output<typeof projectPatch>;
export type ListProjectsQuery = z.output<typeof listProjectsQuery>;
/** What the client sends (z.input of a coerced number is `unknown`, so it's written out). */
export type ListProjectsInput = { page?: number; pageSize?: number; q?: string };

/** The form edits strings; toProjectBody turns '' into null. */
export const projectFormSchema = z.object({ name: projectBody.shape.name, description: z.string().trim().max(2000) });
export type ProjectFormValues = z.output<typeof projectFormSchema>;
export const toProjectBody = (v: ProjectFormValues) => ({ name: v.name, description: v.description || null });
```

### DTO, presenter, service
```ts
// src/types/project.ts: what the API returns (shared with the client)
export type ProjectDto = { id: string; name: string; description: string | null; createdAt: string; updatedAt: string };
export type Paginated<T> = { items: T[]; total: number; page: number; pageSize: number; pageCount: number };
```
```ts
// src/server/presenters/project.presenter.ts
import 'server-only';
import type { Project } from '~/generated/prisma/client';
import type { ProjectDto } from '~/types/project';

export const presentProject = (row: Project): ProjectDto => ({
  id: row.id,
  name: row.name,
  description: row.description,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});
```
```ts
// src/server/modules/projects/projects.service.ts
import 'server-only';
import { Prisma } from '~/generated/prisma/client';
import { prisma } from '~/server/config/prisma';
import { conflict, notFound } from '~/server/http/errors';
import { presentProject } from '~/server/presenters/project.presenter';
import type { ListProjectsQuery, ProjectBody, ProjectPatch } from '~/schemas/project';
import type { Paginated, ProjectDto } from '~/types/project';

const isUniqueViolation = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

async function findOwned(userId: string, id: string) {
  const row = await prisma.project.findFirst({ where: { id, ownerId: userId } }); // ALWAYS scope by owner
  if (!row) throw notFound('Project'); // 404, not 403: don't reveal that it exists
  return row;
}

export const projectsService = {
  async list(userId: string, q: ListProjectsQuery): Promise<Paginated<ProjectDto>> {
    const where: Prisma.ProjectWhereInput = {
      ownerId: userId,
      ...(q.q ? { name: { contains: q.q, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.project.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], // unique tiebreaker: stable pages
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      prisma.project.count({ where }),
    ]);
    return { items: rows.map(presentProject), total, page: q.page, pageSize: q.pageSize, pageCount: Math.ceil(total / q.pageSize) };
  },

  async get(userId: string, id: string) {
    return presentProject(await findOwned(userId, id));
  },

  async create(userId: string, body: ProjectBody) {
    try {
      return presentProject(await prisma.project.create({ data: { ...body, ownerId: userId } }));
    } catch (e) {
      if (isUniqueViolation(e)) throw conflict('A project with this name already exists.');
      throw e;
    }
  },

  async update(userId: string, id: string, patch: ProjectPatch) {
    await findOwned(userId, id);
    try {
      return presentProject(await prisma.project.update({ where: { id }, data: patch }));
    } catch (e) {
      if (isUniqueViolation(e)) throw conflict('A project with this name already exists.');
      throw e;
    }
  },

  async remove(userId: string, id: string) {
    await findOwned(userId, id);
    await prisma.project.delete({ where: { id } });
  },
};
```

### Route handlers
```ts
// src/app/api/projects/route.ts
import { listProjectsQuery, projectBody } from '~/schemas/project';
import { projectsService } from '~/server/modules/projects/projects.service';
import { route } from '~/server/http/route';

export const GET = route({ query: listProjectsQuery }, ({ user, query }) => projectsService.list(user.id, query));
export const POST = route({ body: projectBody, status: 201 }, ({ user, body }) => projectsService.create(user.id, body));
```
```ts
// src/app/api/projects/[id]/route.ts
import { projectParams, projectPatch } from '~/schemas/project';
import { projectsService } from '~/server/modules/projects/projects.service';
import { route } from '~/server/http/route';

export const GET = route({ params: projectParams }, ({ user, params }) => projectsService.get(user.id, params.id));
export const PATCH = route({ params: projectParams, body: projectPatch }, ({ user, params, body }) =>
  projectsService.update(user.id, params.id, body),
);
export const DELETE = route({ params: projectParams }, async ({ user, params }) => {
  await projectsService.remove(user.id, params.id);
});
```
```ts
// src/app/api/health/route.ts
import { prisma } from '~/server/config/prisma';
import { route } from '~/server/http/route';

export const GET = route({ auth: 'public' }, async () => {
  await prisma.$queryRaw`SELECT 1`;
  return { ok: true };
});
```

### Client: API client, keys, query client, service, hooks
```ts
// src/services/api/client.ts: the only place the browser calls fetch()
export type ApiIssue = { path: (string | number)[]; message: string };

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
    readonly issues: ApiIssue[] = [],
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type ErrorBody = { message?: string; code?: string; issues?: ApiIssue[]; details?: unknown };
type Query = Record<string, string | number | boolean | null | undefined>;

function buildPath(path: string, query?: Query) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== null && v !== '') params.set(k, String(v));
  const search = params.toString();
  return `/api${path}${search ? `?${search}` : ''}`;
}

async function request<T>(method: string, path: string, opts: { query?: Query; body?: unknown } = {}): Promise<T> {
  const isForm = opts.body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(buildPath(path, opts.query), {
      method,
      headers: { Accept: 'application/json', ...(opts.body !== undefined && !isForm ? { 'Content-Type': 'application/json' } : {}) },
      body: opts.body === undefined ? undefined : isForm ? (opts.body as FormData) : JSON.stringify(opts.body),
    });
  } catch {
    throw new ApiError(0, 'Could not reach the server. Check your connection and try again.');
  }
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => null)) as unknown;
  if (!res.ok) {
    const body = (data ?? {}) as ErrorBody;
    throw new ApiError(res.status, body.message ?? 'Something went wrong. Try again.', body.code, body.issues ?? [], body.details);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string, query?: Query) => request<T>('GET', path, { query }),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, { body: body ?? {} }),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, { body }),
  put: <T>(path: string, body: unknown) => request<T>('PUT', path, { body }),
  delete: <T = void>(path: string) => request<T>('DELETE', path),
  upload: <T>(path: string, form: FormData) => request<T>('POST', path, { body: form }),
};

export const errorMessage = (e: unknown, fallback = 'Something went wrong. Try again.') =>
  e instanceof Error && e.message ? e.message : fallback;
```
```ts
// src/lib/query-keys.ts: every model has an `all` prefix, so one invalidate refreshes a family
export const qk = {
  projects: {
    all: ['projects'] as const,
    list: (q: object = {}) => ['projects', 'list', q] as const,
    detail: (id: string) => ['projects', 'detail', id] as const,
  },
};
```
```ts
// src/lib/query-client.ts
import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ApiError, errorMessage } from '~/services/api/client';

declare module '@tanstack/react-query' {
  interface Register {
    /** silent: no toast (the UI shows the error inline); silentCodes: no toast for these codes. */
    mutationMeta: { silent?: boolean; silentCodes?: string[] };
  }
}

export function makeQueryClient({ onUnauthorized }: { onUnauthorized?: () => void } = {}) {
  const is401 = (e: unknown) => e instanceof ApiError && e.status === 401;
  return new QueryClient({
    queryCache: new QueryCache({ onError: (e) => { if (is401(e)) onUnauthorized?.(); } }),
    mutationCache: new MutationCache({
      onError: (error, _v, _c, mutation) => {
        if (is401(error)) return onUnauthorized?.();
        if (mutation.meta?.silent) return;
        if (error instanceof ApiError && error.code && mutation.meta?.silentCodes?.includes(error.code)) return;
        toast.error(errorMessage(error));
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 15_000,
        refetchOnWindowFocus: false,
        retry: (n, e) => !(e instanceof ApiError && e.status >= 400 && e.status < 500) && n < 2,
      },
      mutations: { retry: false },
    },
  });
}
```
```ts
// src/services/api/projects.ts
import type { ListProjectsInput, ProjectBody, ProjectPatch } from '~/schemas/project';
import type { Paginated, ProjectDto } from '~/types/project';
import { api } from './client';

export const projectsApi = {
  list: (q: ListProjectsInput) => api.get<Paginated<ProjectDto>>('/projects', q),
  get: (id: string) => api.get<ProjectDto>(`/projects/${id}`),
  create: (body: ProjectBody) => api.post<ProjectDto>('/projects', body),
  update: (id: string, body: ProjectPatch) => api.patch<ProjectDto>(`/projects/${id}`, body),
  remove: (id: string) => api.delete(`/projects/${id}`),
};
```
```ts
// src/hooks/projects.ts
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { qk } from '~/lib/query-keys';
import type { ListProjectsInput, ProjectBody, ProjectPatch } from '~/schemas/project';
import { projectsApi } from '~/services/api/projects';

export const useProjects = (q: ListProjectsInput) =>
  useQuery({ queryKey: qk.projects.list(q), queryFn: () => projectsApi.list(q), placeholderData: keepPreviousData });

export const useProject = (id: string) => useQuery({ queryKey: qk.projects.detail(id), queryFn: () => projectsApi.get(id) });

export function useCreateProject({ silent = false } = {}) {
  const qc = useQueryClient();
  return useMutation({
    meta: { silent },
    mutationFn: (body: ProjectBody) => projectsApi.create(body),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.projects.all }),
  });
}

export function useUpdateProject(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ProjectPatch) => projectsApi.update(id, body),
    onSuccess: (project) => {
      qc.setQueryData(qk.projects.detail(id), project);
      return qc.invalidateQueries({ queryKey: qk.projects.all });
    },
  });
}
```
For optimistic updates, use three callbacks:
- `onMutate`: cancel queries, snapshot the cache, write the new value, return the snapshot;
- `onError`: roll back and toast the reason;
- `onSettled`: invalidate.

### Providers, layout, page, form
- `components/layout/providers.tsx` (client) wraps the app, outermost first: `ThemeProvider` (attribute="class", system default) → `QueryClientProvider` (`useState(() => makeQueryClient({ onUnauthorized: () => router.replace('/sign-in') }))`) → `NuqsAdapter` (`nuqs/adapters/next/app`) → `TooltipProvider` → children + `<Toaster />`. React Query Devtools only render in dev.
- `app/layout.tsx` sets:
  - `next/font` Inter (`--font-sans`) and Geist Mono (`--font-mono`);
  - `suppressHydrationWarning` on `<html>`;
  - a "Skip to content" link targeting `#main`;
  - `metadataBase`, a title template, the description, Open Graph and Twitter cards;
  - `viewport.themeColor` for light and dark.
- A page is a Server Component shell (`export const metadata = { title: 'Projects' }`) that renders a client view. Read params with `const { id } = await params` (`PageProps<'/app/projects/[id]'>`).
- Client views read URL state with nuqs (`useQueryStates({ q: parseAsString.withDefault(''), page: parseAsInteger.withDefault(1) })`). They render skeletons while pending, `ErrorState` with Retry on error, `EmptyState` when empty, then the list and `Pagination`.
- Forms use `useForm<z.input<S>, unknown, z.output<S>>({ resolver: zodResolver(S) })` with shadcn `Controller` + `Field` / `FieldLabel` / `FieldError`, `aria-invalid` on inputs, and `noValidate`. On a server error, `applyServerErrors(error, form.setError, fields)` puts `issues` on their fields and returns a message for the form-level `role="alert"` paragraph:
```ts
// src/lib/form-errors.ts
import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { ApiError, errorMessage } from '~/services/api/client';

export function applyServerErrors<T extends FieldValues>(error: unknown, setError: UseFormSetError<T>, fields: readonly Path<T>[]) {
  if (error instanceof ApiError && error.issues.length) {
    const unplaced = error.issues.filter((issue) => {
      const name = issue.path.join('.') as Path<T>;
      if (!fields.includes(name)) return true;
      setError(name, { type: 'server', message: issue.message }, { shouldFocus: true });
      return false;
    });
    return unplaced.length ? (unplaced[0]?.message ?? error.message) : null;
  }
  return errorMessage(error);
}
```

## 7. UI and design rules

- **Tokens only.** Colors come from CSS variables in `src/app/globals.css` (`bg-background`, `text-muted-foreground`, `border-border`, `bg-primary`, `bg-brand`, status tokens). No hex in components. Both themes on every screen. Add these after `shadcn init` (in `:root` and `.dark`, mapped in `@theme inline` as `--color-brand: var(--brand);` and so on):
  ```css
  --brand: #5e6ad2; --brand-foreground: #ffffff; --brand-soft: rgb(94 106 210 / 0.1);
  --success: #1f8a3a; --success-soft: rgb(39 166 68 / 0.12);
  --warning: #b07d00; --warning-soft: rgb(240 191 0 / 0.16);
  --danger: #d93f3f;  --danger-soft: rgb(235 87 87 / 0.12);
  ```
  Pick one accent per product. Neutrals carry the layout, and the accent marks the primary action and focus.
- **Look:** calm and dense, in the spirit of Linear and Vercel.
  - Inter for text, Geist Mono for code and figures (`tabular-nums`).
  - Hairline borders, ~10 px radius, shadows only on overlays.
  - Clear hierarchy: one `h1` per page, then a `PageHeader` (title, description, actions).
- **States:**
  - Skeletons shaped like the content; spinners only inside buttons.
  - Every list has an empty state, and every query an error state with Retry.
  - Pending buttons are disabled and relabelled ("Saving…").
  - Destructive actions go through a `ConfirmDialog` that says what's lost.
- **Overlays fit** at 1280, 768 and 375 px with no sideways scroll:
  - `max-h-[calc(100dvh-2rem)] overflow-y-auto` on the content;
  - wide dialogs become a Sheet on mobile;
  - `min-w-0` and `break-words` on flex text.
- **Dates:** never `<input type="date">` or `type="time"`. Use Popover + Calendar (shadcn `calendar`) for dates and a select or combobox for times.
- **Responsive from 375 px:**
  - the app shell's sidebar becomes a Sheet;
  - tables scroll inside their container;
  - touch targets ≥ 40 px.
- **Accessibility (WCAG 2.2 AA):**
  - every input labelled;
  - `aria-label` on icon buttons;
  - visible focus;
  - full keyboard paths (Esc closes overlays);
  - `aria-live` for async results;
  - contrast ≥ 4.5:1;
  - `prefers-reduced-motion` honoured.
- **Microcopy:** precise and calm, no exclamation marks. Errors say what happened and what to do. Buttons name their action.
- **Data tables:** a shared `components/data-table/*` built on TanStack Table:
  - toolbar with search and faceted filters;
  - column visibility;
  - pagination;
  - filters synced to the URL with nuqs.

## 8. SEO, tests, Docker

**SEO:**
- `metadataBase`, a title template and Open Graph in the root layout; per-page `metadata` or `generateMetadata`.
- `robots.ts` disallows `/app`, `/account`, `/admin` and `/api`; `sitemap.ts` lists public pages.
- `icon.svg` and `opengraph-image.tsx` (`next/og`); `noindex` on private pages.
- Semantic HTML.

**Unit and service tests (Vitest)**, `vitest.config.mts`:
```ts
import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '~': path.resolve(import.meta.dirname, 'src'),
      // server-only throws outside a React Server environment
      'server-only': path.resolve(import.meta.dirname, 'src/test/server-only-stub.ts'),
    },
  },
  test: { include: ['src/**/*.test.ts'], environment: 'node', env: { LOG_LEVEL: 'silent' }, fileParallelism: false },
});
```
- `src/test/server-only-stub.ts` is an empty `export {};`.
- Pure logic (schemas, presenters, limits, formatters) is tested without a database.
- **Service tests use a real test database**: `DATABASE_URL=postgresql://…/app_test` in the test env.
  - A `beforeAll` runs `prisma migrate deploy`.
  - A `beforeEach` truncates the tables: `TRUNCATE ... RESTART IDENTITY CASCADE`, listing tables from `pg_tables` and skipping `_prisma_migrations`.
  - Test the happy path, scoping (another user's id → `NOT_FOUND`), conflicts and limits.
- External services (email, AI, storage) are modules with plain functions: mock them with `vi.mock('~/server/config/mail')`.

**E2E (Playwright)**, against a production build on its own port with the test database:
- `webServer: { command: 'npm run build && npx next start -p 3001', env: { DATABASE_URL: <test db> } }`;
- one spec per feature, with role and label locators;
- a `newTestUser()` helper that signs up through the UI or API;
- an axe check on every page;
- overlay-fit checks at 1280, 768 and 375.

**Docker** (one image for the web container and a one-off migrate container):
```dockerfile
# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl && rm -rf /var/lib/apt/lists/*

FROM base AS deps
# postinstall patches iconsax and runs prisma generate: they need these files before npm ci
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
COPY scripts/patch-iconsax.mjs ./scripts/patch-iconsax.mjs
RUN npm ci --no-audit --no-fund

FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
COPY --from=deps /app/src/generated ./src/generated
# Nothing connects during the build; real values come at runtime. NEXT_PUBLIC_* would be baked in here.
ENV DATABASE_URL=postgresql://build:build@localhost:5432/build
RUN NODE_ENV=production npm run build

FROM base AS runtime
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Run Next directly (not through npm) so SIGTERM reaches the server
CMD ["node", "node_modules/next/dist/bin/next", "start", "-p", "3000"]
```
- `docker-compose.yml` has:
  - `db` (postgres:16 with a volume);
  - `migrate` (same image, `command: npx prisma migrate deploy`);
  - `web` (`depends_on: migrate: condition: service_completed_successfully`, `env_file: .env.prod`).
- CI runs `npm ci`, `typecheck`, `lint`, `test` (with a Postgres service), `build`, then Playwright, then builds and pushes the image (GHCR), and finally deploys by SSH with `docker compose pull && docker compose up -d`.

## 9. Optional modules (add when asked)

- **Email:** `server/config/mail.ts` with `sendMail({ to, subject, text, html? })`. It uses Resend when `RESEND_API_KEY` is set (`resend.emails.send` returns `{ data, error }`, so check `error`). Otherwise it logs the email instead of sending it. Templates go in `server/emails/<feature>.ts`. Store each email in an `EmailLog` table if e2e tests need to read links.
- **AI:** `server/ai/<feature>.ts` wraps `@anthropic-ai/sdk`.
  - Model id in env.
  - Stream with `client.messages.stream(...)` and return an SSE `Response` from `route()`.
  - Map `Anthropic.APIError` to a 502 `AI_ERROR`.
  - The feature keeps working without a key (a deterministic fallback), so demos and tests never need one.
- **Files:** `POST /api/uploads` (multipart): validate type and size, put the object in a private S3 or MinIO bucket under a generated key, then save a row. `GET /api/files/[id]`: authorise, then 302 to a short-lived presigned URL.
- **Realtime:** SSE from a route (`new Response(readableStream, { headers: { 'Content-Type': 'text/event-stream' } })`). Fan out across processes with Postgres `LISTEN/NOTIFY`. The client patches the React Query cache from events.
- **Jobs:** an interval scheduler started from `instrumentation.ts` (or a separate `npm run worker`), with a Postgres advisory lock so one instance runs each job.
- **Plans and limits:** the plan table lives as data in `server/billing/plans.ts`. Services call `assertWithinLimit(user, 'projects')`, which throws `planLimit()`. The UI shows an upgrade prompt on `PLAN_LIMIT`.
- **i18n:** `next-intl` with `messages/{locale}.json`. Error messages become message keys translated in `route()`.

## 10. Add a feature: checklist

1. Prisma model, then `npx prisma migrate dev --name <feature>`, then `npx prisma generate`. Read the SQL.
2. `schemas/<model>.ts`: body, patch, params, list query, form schema.
3. `types/<model>.ts` (DTO) and `server/presenters/<model>.presenter.ts`.
4. `server/modules/<models>/<models>.service.ts`: scoped queries, rules, transactions, `HttpError`s.
5. `app/api/<models>/route.ts` (+ `[id]/route.ts`) through `route()`.
6. `services/api/<models>.ts`, then keys in `lib/query-keys.ts`, then `hooks/<models>.ts`.
7. Components in `components/<feature>/`, a page under `app/(app)/app/…`, and a nav entry.
8. Vitest (service + logic), `e2e/<feature>.spec.ts` with axe, and a browser check in both themes at 1280, 768 and 375.
9. Definition of done (§0.4).
