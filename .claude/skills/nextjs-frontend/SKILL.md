---
name: nextjs-frontend
description: Create or extend a Next.js 16 frontend that talks to a separate backend (FastAPI, NestJS or any REST API). React 19, TypeScript strict, Tailwind v4 + shadcn/ui, iconsax Bulk icons, TanStack Query, React Hook Form + Zod, nuqs, Zustand, Vitest + Playwright. Use it to start a web app on top of an existing API, add screens to one, or review one. It covers structure, the API layer (same-origin proxy, typed client, error mapping, SSE), auth gating, forms, UI and design rules, accessibility, tests and Docker.
---

# Next.js frontend (backend elsewhere)

This skill is self-contained. Next.js is the **frontend only**: it owns pages, UI state and the user experience. A separate backend owns data, auth and business rules. The patterns come from production apps built on a FastAPI and a NestJS backend.

## 0. How to work

1. **Find the backend contract first.** Get the base URL, the OpenAPI file (`/api/openapi.json` for FastAPI, `/api/docs-json` or similar for Nest), how auth works (an httpOnly session cookie set by the API is the default assumed here) and the error shape. Ask only for what you can't find.
2. **Build in this order:**
   1. Scaffold (§2).
   2. Core files (§4).
   3. One screen end to end (§5): types → service → hook → page → form, with loading, empty and error states.
   4. Then the other screens.
3. **This Next.js has breaking changes compared with older versions.** Next 16 writes an `AGENTS.md` pointing at `node_modules/next/dist/docs/`. Read the relevant guide before using an API you're unsure of, and heed deprecation notices. Key changes:
   - `proxy.ts` replaces `middleware.ts`;
   - `params`, `searchParams`, `cookies()` and `headers()` are **async**;
   - Turbopack is the default;
   - `next lint` is gone (use `eslint`).
4. **Definition of done:**
   - `npm run typecheck && npm run lint && npm test && npm run build && npm run test:e2e` all pass.
   - Every screen you touched was checked in a real browser in **light and dark**, at **1280, 768 and 375 px**: no sideways scroll, and dialogs fit. Check it yourself with Playwright, not by assumption.

## 1. Stack

| Concern | Choice | Notes |
|---|---|---|
| Framework | **Next.js 16** App Router, **React 19.2**, **TypeScript strict** | Import alias `~/*` → `src/*` |
| Styling | **Tailwind CSS v4** + **shadcn/ui** (Radix primitives, "vega" style) + `tw-animate-css` | Tokens live only in `src/app/globals.css` |
| Icons | **iconsax-react**, **Bulk** variant everywhere | **Never lucide.** A postinstall patch is needed (§4.1) |
| Server state | **TanStack Query 5** | All API data lives here |
| URL state | **nuqs** | Filters, tabs, pagination, selected item: shareable URLs |
| UI state | **Zustand 5** | UI-only state (panels, drafts), never server data |
| Forms | **React Hook Form** + `@hookform/resolvers/zod` + shadcn `Field` | |
| Validation | **Zod 4** | Form schemas mirror the backend's limits |
| Tables | **TanStack Table v8** (+ TanStack Virtual for long lists) | |
| Toasts / theme / motion | **sonner**, **next-themes**, **motion** (`motion/react`) | Respect `prefers-reduced-motion` |
| Dates | **date-fns** (+ `@date-fns/tz` for time zones) | Never `<input type="date">`: use Popover + Calendar |
| API types | **openapi-typescript** (generated from the backend's OpenAPI) | Hand-written DTOs only if there's no OpenAPI |
| Tests | **Vitest** (pure logic), **Playwright** + `@axe-core/playwright` (e2e + a11y) | |
| Format | **Prettier** + `prettier-plugin-tailwindcss` | |

## 2. Scaffold

```bash
npx create-next-app@latest web --ts --eslint --tailwind --app --src-dir --import-alias "~/*" --use-npm
cd web
npm i @tanstack/react-query @tanstack/react-table react-hook-form @hookform/resolvers zod nuqs zustand \
      sonner next-themes motion date-fns iconsax-react server-only
npm i -D @tanstack/react-query-devtools vitest @playwright/test @axe-core/playwright \
         prettier prettier-plugin-tailwindcss openapi-typescript
npx shadcn@latest init        # Radix, style "vega", base color neutral, CSS variables
npx shadcn@latest add button input textarea label field select checkbox switch radio-group dialog sheet \
  popover calendar dropdown-menu command tooltip sonner skeleton badge card table tabs separator avatar \
  scroll-area alert-dialog sidebar breadcrumb
npm uninstall lucide-react    # then replace every lucide import shadcn wrote (grep -rn lucide src)
npx playwright install chromium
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
  "api:types": "openapi-typescript http://localhost:8000/api/openapi.json -o src/types/api.gen.ts",
  "postinstall": "node scripts/patch-iconsax.mjs"
}
```

`.env.example`:
```bash
# Where the backend runs. The browser never calls it directly: /api/* is proxied to it (next.config.ts).
API_URL=http://localhost:8000
# Name of the backend's session cookie (proxy.ts only checks that it exists)
SESSION_COOKIE=session
```
`NEXT_PUBLIC_*` variables are inlined into the browser bundle at build time, so never put a secret in one.

## 3. Structure

```
web/
├── next.config.ts · tsconfig.json · eslint.config.mjs · components.json · vitest.config.mts · playwright.config.ts
├── scripts/patch-iconsax.mjs
├── e2e/<feature>.spec.ts · e2e/helpers/
└── src/
    ├── proxy.ts                     # optimistic gate: no session cookie on a private page → /sign-in?next=…
    ├── app/
    │   ├── layout.tsx               # <html>, fonts, Providers, metadata, skip link
    │   ├── globals.css              # ALL design tokens (light + dark)
    │   ├── icon.svg · robots.ts · sitemap.ts · not-found.tsx
    │   ├── (marketing)/page.tsx     # public pages: Server Components
    │   ├── (auth)/sign-in/page.tsx · sign-up/page.tsx
    │   └── (app)/                   # private: layout.tsx calls requireUser() then renders <AppShell>
    │       ├── layout.tsx
    │       └── projects/page.tsx · projects/[projectId]/page.tsx
    ├── components/
    │   ├── ui/                      # shadcn primitives (restyle through tokens, not ad hoc classes)
    │   ├── layout/                  # providers, app-shell, app-sidebar, page-header, user-menu, theme-toggle
    │   ├── shared/                  # empty-state, error-state, confirm-dialog, pagination, search-input,
    │   │                            # date-picker, status-pill, form-section
    │   └── <feature>/               # projects/projects-view.tsx, projects/project-form-dialog.tsx …
    ├── hooks/<model>.ts             # React Query hooks: useProjects, useCreateProject … (+ use-media-query.ts)
    ├── services/api/client.ts       # the only place that calls fetch()
    ├── services/api/<model>.ts      # raw calls: projectsApi.list(q) …
    ├── lib/                         # utils (cn), query-client, query-keys, form-errors, format, server-session
    ├── schemas/<model>.ts           # Zod form schemas (mirror the backend's limits)
    ├── types/<model>.ts             # DTOs (or re-exports from api.gen.ts)
    ├── store/<name>.store.ts        # Zustand, UI state only
    └── constants/                   # routes, nav, site copy
```

**Data flow (never skip a layer):**
```
component → hook (hooks/projects.ts) → service (services/api/projects.ts) → client (services/api/client.ts) → /api/* → backend
```
- Components never call `fetch` or the services directly.
- One model = one file per layer, same name: `types/project.ts`, `schemas/project.ts`, `services/api/projects.ts`, `hooks/projects.ts`, `components/projects/*`.
- File names are kebab-case, components PascalCase, functions camelCase.

## 4. Core files

### 4.1 `scripts/patch-iconsax.mjs` (keep it; runs on every install)
iconsax-react sets its defaults through `defaultProps`, which React 19 ignores on function components, so icons render with no variant and no color. This patch makes **Bulk + currentColor + 24** the real defaults.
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
Usage:
- `import { Add, Trash, SearchNormal1 } from 'iconsax-react'`, sized with classes (`className="size-4"` in dense UI, `size-5` in nav).
- Find icon names at https://iconsax-react.pages.dev/ or with `grep "export const" node_modules/iconsax-react/dist/index.d.ts`.
- Use Bulk for utility glyphs too (chevrons, close, search). Icon-only buttons need an `aria-label`.

### 4.2 `next.config.ts`
```ts
import type { NextConfig } from 'next';

const API_URL = process.env.API_URL ?? 'http://localhost:8000';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  output: 'standalone', // small Docker image (§8)
  experimental: { optimizePackageImports: ['iconsax-react', 'date-fns'] },
  // The browser only talks to this origin: the backend's session cookie is first-party and there is no CORS.
  // Rewrites are resolved when the app is built: set API_URL at build time. In production, prefer routing
  // /api/* to the backend in the reverse proxy (Traefik/nginx) on the same domain.
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${API_URL}/api/:path*` }];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        ],
      },
    ];
  },
};

export default nextConfig;
```

### 4.3 `src/services/api/client.ts`
One fetch wrapper. It reads both common error shapes:
- FastAPI: `{detail: string}` or a 422 `{detail: [{loc, msg}]}`;
- NestJS and others: `{message, code?, issues?}`.
```ts
/**
 * Fetch wrapper for the backend. The browser only calls its own origin (`/api` is proxied by next.config.ts).
 * Components never call this directly: component → hook → service → client.
 */
export type ApiIssue = { path: (string | number)[]; message: string };

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
    readonly issues: ApiIssue[] = [],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type FastApiDetail = string | { loc: (string | number)[]; msg: string }[];
type ErrorBody = { detail?: FastApiDetail; message?: string | string[]; code?: string; issues?: ApiIssue[] };
type Query = Record<string, string | number | boolean | null | undefined>;
type RequestOptions = { query?: Query; body?: unknown; signal?: AbortSignal };

const UNREACHABLE = 'Could not reach the server. Check your connection and try again.';

function buildPath(path: string, query?: Query) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, String(value));
  }
  const search = params.toString();
  return `/api${path}${search ? `?${search}` : ''}`;
}

function toApiError(status: number, body: ErrorBody | null, fallback: string): ApiError {
  if (body) {
    if (typeof body.detail === 'string') return new ApiError(status, body.detail, body.code);
    if (Array.isArray(body.detail) && body.detail.length > 0) {
      // FastAPI 422: loc = ["body", "name"] → path ["name"]
      const issues = body.detail.map((d) => ({ path: d.loc.slice(1), message: d.msg }));
      return new ApiError(status, issues[0]!.message, 'VALIDATION_ERROR', issues);
    }
    if (body.message) {
      const message = Array.isArray(body.message) ? body.message.join('; ') : body.message;
      return new ApiError(status, message, body.code, body.issues ?? []);
    }
  }
  return new ApiError(status, fallback);
}

const readJson = (res: Response): Promise<unknown> =>
  res.headers.get('content-type')?.includes('application/json') ? res.json().catch(() => null) : Promise.resolve(null);

async function errorFromResponse(res: Response): Promise<ApiError> {
  const isJson = res.headers.get('content-type')?.includes('application/json');
  // A 5xx without JSON comes from the proxy: the backend itself is not answering.
  const fallback = res.status >= 500 ? (isJson ? 'Something went wrong. Try again.' : UNREACHABLE) : 'Request failed';
  return toApiError(res.status, (await readJson(res)) as ErrorBody | null, fallback);
}

async function send(method: string, path: string, options: RequestOptions, accept = 'application/json') {
  const isForm = options.body instanceof FormData;
  try {
    return await fetch(buildPath(path, options.query), {
      method,
      signal: options.signal,
      credentials: 'same-origin',
      headers: {
        Accept: accept,
        ...(options.body !== undefined && !isForm ? { 'Content-Type': 'application/json' } : {}),
      },
      body: options.body === undefined ? undefined : isForm ? (options.body as FormData) : JSON.stringify(options.body),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(0, UNREACHABLE);
  }
}

async function request<T>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
  const res = await send(method, path, options);
  if (res.status === 204) return undefined as T;
  if (!res.ok) throw await errorFromResponse(res);
  return (await readJson(res)) as T;
}

/** One Server-Sent Event: its name (`event:`) and its JSON payload (`data:`). */
export type SseEvent = { event: string; data: unknown };

/** POST that answers with Server-Sent Events (EventSource can only GET). Yields each event as it arrives. */
async function* stream(path: string, body: unknown, signal?: AbortSignal): AsyncGenerator<SseEvent> {
  const res = await send('POST', path, { body, signal }, 'text/event-stream');
  if (!res.ok || !res.body) throw await errorFromResponse(res);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) return;
      buffer += chunk.value.replace(/\r\n?/g, '\n');
      const blocks = buffer.split('\n\n'); // events end with a blank line; the last piece may be partial
      buffer = blocks.pop() ?? '';
      for (const block of blocks) {
        let event = 'message';
        const data: string[] = [];
        for (const line of block.split('\n')) {
          if (line.startsWith(':')) continue; // keep-alive comment
          const colon = line.indexOf(':');
          const field = colon === -1 ? line : line.slice(0, colon);
          const value = colon === -1 ? '' : line.slice(colon + 1).replace(/^ /, '');
          if (field === 'event') event = value;
          else if (field === 'data') data.push(value);
        }
        if (data.length) yield { event, data: JSON.parse(data.join('\n')) };
      }
    }
  } finally {
    void reader.cancel().catch(() => {}); // also runs when the caller stops early
  }
}

export const api = {
  get: <T>(path: string, query?: Query, signal?: AbortSignal) => request<T>('GET', path, { query, signal }),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, { body: body ?? {} }),
  put: <T>(path: string, body: unknown) => request<T>('PUT', path, { body }),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, { body }),
  delete: <T = void>(path: string) => request<T>('DELETE', path),
  upload: <T>(path: string, form: FormData) => request<T>('POST', path, { body: form }),
  stream,
};

export function errorMessage(error: unknown, fallback = 'Something went wrong. Try again.'): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export const isNotFound = (error: unknown) => error instanceof ApiError && error.status === 404;
```

### 4.4 Types from the backend: `src/types/`
- **With OpenAPI (preferred):** run `npm run api:types` to generate `src/types/api.gen.ts`, which is committed and regenerated whenever the API changes. Name the DTOs once:
  ```ts
  // src/types/project.ts
  import type { components } from './api.gen';
  export type ProjectDto = components['schemas']['ProjectRead'];
  export type Page<T> = { items: T[]; total: number; page: number; page_size: number };
  ```
- **Without OpenAPI:** write the DTO by hand with a comment naming its source (`/** ProjectRead in api/app/schemas/project.py */`).
- Dates arrive as ISO strings. Keep them as strings in DTOs and format at render time (§4.9).

### 4.5 `src/lib/query-keys.ts` and `src/lib/query-client.ts`
```ts
/** Every model has an `all` prefix, so one invalidate refreshes a whole family. */
export const qk = {
  session: ['session'] as const,
  projects: {
    all: ['projects'] as const,
    list: (q: object = {}) => ['projects', 'list', q] as const,
    detail: (id: string) => ['projects', 'detail', id] as const,
  },
};
```
```ts
import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { qk } from '~/lib/query-keys';
import { ApiError, errorMessage } from '~/services/api/client';

declare module '@tanstack/react-query' {
  interface Register {
    /** silent: the mutation shows its own error (inline form message) instead of the default toast. */
    mutationMeta: { silent?: boolean };
  }
}

export type MutationOptions = { silent?: boolean };
const isUnauthorized = (e: unknown) => e instanceof ApiError && e.status === 401;

/** `onUnauthorized` runs when any request (other than the session check) answers 401: back to sign-in. */
export const createQueryClient = ({ onUnauthorized }: { onUnauthorized?: () => void } = {}) =>
  new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        if (isUnauthorized(error) && query.queryKey[0] !== qk.session[0]) onUnauthorized?.();
      },
    }),
    mutationCache: new MutationCache({
      onError: (error, _vars, _ctx, mutation) => {
        if (isUnauthorized(error)) return onUnauthorized?.();
        if (!mutation.meta?.silent) toast.error(errorMessage(error));
      },
    }),
    defaultOptions: {
      queries: {
        // A 4xx will not fix itself: fail fast. Network errors and 5xx get two retries.
        retry: (count, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && count < 2,
        staleTime: 30_000,
        refetchOnWindowFocus: true,
      },
      mutations: { retry: false },
    },
  });
```

### 4.6 `src/components/layout/providers.tsx`
```tsx
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { NuqsAdapter } from 'nuqs/adapters/next/app';
import { ThemeProvider } from 'next-themes';
import { Toaster } from '~/components/ui/sonner';
import { TooltipProvider } from '~/components/ui/tooltip';
import { createQueryClient } from '~/lib/query-client';

export function Providers({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [queryClient] = useState(() =>
    createQueryClient({
      onUnauthorized: () => {
        queryClient.clear();
        router.replace(`/sign-in?next=${encodeURIComponent(location.pathname + location.search)}`);
      },
    }),
  );
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <QueryClientProvider client={queryClient}>
        <NuqsAdapter>
          <TooltipProvider delayDuration={300}>
            {children}
            <Toaster position="bottom-right" />
          </TooltipProvider>
        </NuqsAdapter>
        <ReactQueryDevtools buttonPosition="bottom-left" />
      </QueryClientProvider>
    </ThemeProvider>
  );
}
```

### 4.7 `src/app/layout.tsx`
```tsx
import type { Metadata, Viewport } from 'next';
import { Geist_Mono, Inter } from 'next/font/google';
import './globals.css';
import { Providers } from '~/components/layout/providers';
import { cn } from '~/lib/utils';

const inter = Inter({ subsets: ['latin'], variable: '--font-sans' });
const mono = Geist_Mono({ subsets: ['latin'], variable: '--font-mono' });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL ?? 'http://localhost:3000'),
  title: { default: 'Acme', template: '%s · Acme' },
  description: 'One sentence that says what the product does.',
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fbfbfc' },
    { media: '(prefers-color-scheme: dark)', color: '#0b0c0e' },
  ],
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" suppressHydrationWarning className={cn('h-full antialiased', inter.variable, mono.variable)}>
      <body className="flex min-h-full flex-col bg-background font-sans text-foreground">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:inset-x-0 focus:top-0 focus:z-[100] focus:bg-primary focus:p-2 focus:text-center focus:text-primary-foreground">
          Skip to content
        </a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
```
`LayoutProps<'/'>` and `PageProps<'/projects/[projectId]'>` are global types generated by `next typegen` (the `typecheck` script runs it).

### 4.8 Auth gating: `src/proxy.ts` and `src/lib/server-session.ts`
The backend owns sessions. Next.js only gates pages.
```ts
// src/proxy.ts: optimistic check only (cookie present). Real checks happen in layouts and in the backend.
import { NextResponse, type NextRequest } from 'next/server';

const PRIVATE = ['/projects', '/settings', '/dashboard'];
const COOKIE = process.env.SESSION_COOKIE ?? 'session';

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isPrivate = PRIVATE.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (isPrivate && !request.cookies.has(COOKIE)) {
    const url = new URL('/sign-in', request.url);
    url.searchParams.set('next', `${pathname}${search}`);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ['/((?!api|_next|.*\\.[a-zA-Z0-9]+$).*)'] };
```
```ts
// src/lib/server-session.ts: Server Components only. Calls the backend directly with the browser's cookies.
import 'server-only';
import { cache } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { UserDto } from '~/types/user';

const API_URL = process.env.API_URL ?? 'http://localhost:8000';

export const getCurrentUser = cache(async (): Promise<UserDto | null> => {
  const cookie = (await headers()).get('cookie');
  if (!cookie) return null;
  const res = await fetch(`${API_URL}/api/auth/me`, { headers: { cookie, Accept: 'application/json' }, cache: 'no-store' }).catch(() => null);
  return res?.ok ? ((await res.json()) as UserDto) : null;
});

export async function requireUser(next = '/projects'): Promise<UserDto> {
  const user = await getCurrentUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(next)}`);
  return user;
}
```
- `(app)/layout.tsx` is an async Server Component: `const user = await requireUser();`, then it renders `<AppShell user={user}>{children}</AppShell>`.
- Server-side code must call the backend with an **absolute** URL (`API_URL`). The relative `/api` only works in the browser.
- Client side, `hooks/auth.ts` exports:
  - `useSession()`: `useQuery({ queryKey: qk.session, queryFn: authApi.me })`, null on 401;
  - `useSignIn`, `useSignUp`, `useSignOut`, which clear the cache and `router.replace`.

### 4.9 Small libs
- `lib/utils.ts`: `cn()` (shadcn).
- `lib/format.ts`: `formatDate(iso)`, `formatRelative(iso)`, `formatBytes`, `formatNumber`, all through `Intl` or date-fns, with one locale constant.
- `lib/form-errors.ts`: puts server validation issues on form fields.
```ts
import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { ApiError, errorMessage } from '~/services/api/client';

/** Puts the API's field issues on the form and returns the message to show above it (null if all placed). */
export function applyServerErrors<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  fields: readonly Path<T>[],
): string | null {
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

## 5. One screen end to end (the pattern to copy)

```ts
// src/schemas/project.ts: mirrors the backend's ProjectCreate limits
import { z } from 'zod';

export const projectFormSchema = z.object({
  name: z.string().trim().min(1, 'Give the project a name.').max(120, 'Keep the name under 120 characters.'),
  description: z.string().trim().max(2000, 'Keep the description under 2,000 characters.'),
});
export type ProjectFormInput = z.input<typeof projectFormSchema>;
export type ProjectFormValues = z.output<typeof projectFormSchema>;
export type ProjectBody = { name: string; description: string | null };
export const toProjectBody = (v: ProjectFormValues): ProjectBody => ({ name: v.name, description: v.description || null });
```
```ts
// src/services/api/projects.ts
import type { ProjectBody } from '~/schemas/project';
import type { Page, ProjectDto } from '~/types/project';
import { api } from './client';

export type ProjectsQuery = { page?: number; page_size?: number; q?: string };

export const projectsApi = {
  list: (q: ProjectsQuery) => api.get<Page<ProjectDto>>('/projects', q),
  get: (id: string) => api.get<ProjectDto>(`/projects/${id}`),
  create: (body: ProjectBody) => api.post<ProjectDto>('/projects', body),
  update: (id: string, body: Partial<ProjectBody>) => api.patch<ProjectDto>(`/projects/${id}`, body),
  remove: (id: string) => api.delete(`/projects/${id}`),
};
```
```ts
// src/hooks/projects.ts
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { MutationOptions } from '~/lib/query-client';
import { qk } from '~/lib/query-keys';
import type { ProjectBody } from '~/schemas/project';
import { projectsApi, type ProjectsQuery } from '~/services/api/projects';

export const useProjects = (q: ProjectsQuery) =>
  useQuery({ queryKey: qk.projects.list(q), queryFn: () => projectsApi.list(q), placeholderData: keepPreviousData });

export const useProject = (id: string) => useQuery({ queryKey: qk.projects.detail(id), queryFn: () => projectsApi.get(id) });

export function useCreateProject({ silent }: MutationOptions = {}) {
  const qc = useQueryClient();
  return useMutation({
    meta: { silent },
    mutationFn: (body: ProjectBody) => projectsApi.create(body),
    onSuccess: (project) => {
      qc.setQueryData(qk.projects.detail(project.id), project);
      return qc.invalidateQueries({ queryKey: qk.projects.all });
    },
  });
}

export function useDeleteProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => projectsApi.remove(id),
    onSuccess: (_, id) => {
      qc.removeQueries({ queryKey: qk.projects.detail(id) });
      return qc.invalidateQueries({ queryKey: qk.projects.all });
    },
  });
}
```
For optimistic updates (drag and drop, toggles), use three callbacks:
- `onMutate`: cancel queries, snapshot the cache, set the new value, return the snapshot;
- `onError`: roll back and toast why;
- `onSettled`: invalidate.

```tsx
// src/app/(app)/projects/page.tsx: Server Component shell, client view inside
import type { Metadata } from 'next';
import { ProjectsView } from '~/components/projects/projects-view';

export const metadata: Metadata = { title: 'Projects' };

export default function ProjectsPage() {
  return <ProjectsView />;
}
```
```tsx
// src/components/projects/projects-view.tsx
'use client';

import { parseAsInteger, parseAsString, useQueryStates } from 'nuqs';
import { Add } from 'iconsax-react';
import { Button } from '~/components/ui/button';
import { Skeleton } from '~/components/ui/skeleton';
import { EmptyState } from '~/components/shared/empty-state';
import { ErrorState } from '~/components/shared/error-state';
import { PageHeader } from '~/components/layout/page-header';
import { Pagination } from '~/components/shared/pagination';
import { SearchInput } from '~/components/shared/search-input';
import { useProjects } from '~/hooks/projects';
import { ProjectFormDialog } from './project-form-dialog';
import { ProjectCard } from './project-card';

export function ProjectsView() {
  // URL state: /projects?q=atlas&page=2 is shareable and survives reloads
  const [{ q, page }, setParams] = useQueryStates({ q: parseAsString.withDefault(''), page: parseAsInteger.withDefault(1) });
  const projects = useProjects({ q: q || undefined, page, page_size: 20 });

  return (
    <main id="main" className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <PageHeader
        title="Projects"
        description="Everything you are working on."
        actions={
          <ProjectFormDialog
            trigger={<Button><Add className="size-4" />New project</Button>}
          />
        }
      />
      <SearchInput value={q} onChange={(value) => setParams({ q: value || null, page: null })} placeholder="Search projects" />

      {projects.isPending ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-28 rounded-lg" />)}
        </div>
      ) : projects.isError ? (
        <ErrorState error={projects.error} onRetry={() => projects.refetch()} />
      ) : projects.data.items.length === 0 ? (
        <EmptyState
          title={q ? 'No project matches this search' : 'No projects yet'}
          description={q ? 'Try another word.' : 'Create your first project to get started.'}
        />
      ) : (
        <>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {projects.data.items.map((p) => <li key={p.id}><ProjectCard project={p} /></li>)}
          </ul>
          <Pagination page={page} pageSize={20} total={projects.data.total} onPageChange={(p) => setParams({ page: p })} />
        </>
      )}
    </main>
  );
}
```
```tsx
// src/components/projects/project-form-dialog.tsx
'use client';

import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '~/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '~/components/ui/dialog';
import { Field, FieldError, FieldGroup, FieldLabel } from '~/components/ui/field';
import { Input } from '~/components/ui/input';
import { Textarea } from '~/components/ui/textarea';
import { useCreateProject } from '~/hooks/projects';
import { applyServerErrors } from '~/lib/form-errors';
import { projectFormSchema, toProjectBody, type ProjectFormInput, type ProjectFormValues } from '~/schemas/project';

export function ProjectFormDialog({ trigger }: { trigger: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const create = useCreateProject({ silent: true }); // errors are shown in the form, not as a toast
  const form = useForm<ProjectFormInput, unknown, ProjectFormValues>({
    resolver: zodResolver(projectFormSchema),
    defaultValues: { name: '', description: '' },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    try {
      await create.mutateAsync(toProjectBody(values));
      setOpen(false);
      form.reset();
    } catch (error) {
      setFormError(applyServerErrors(error, form.setError, ['name', 'description']));
    }
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New project</DialogTitle>
          <DialogDescription>You can change these later.</DialogDescription>
        </DialogHeader>
        <form id="project-form" onSubmit={onSubmit} noValidate>
          <FieldGroup>
            <Controller
              name="name"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor={field.name}>Name</FieldLabel>
                  <Input {...field} id={field.name} aria-invalid={fieldState.invalid} autoComplete="off" />
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
              )}
            />
            <Controller
              name="description"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor={field.name}>Description</FieldLabel>
                  <Textarea {...field} id={field.name} aria-invalid={fieldState.invalid} rows={3} />
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
              )}
            />
          </FieldGroup>
          {formError && <p role="alert" className="mt-3 text-sm text-destructive">{formError}</p>}
        </form>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <Button type="submit" form="project-form" disabled={create.isPending}>
            {create.isPending ? 'Creating…' : 'Create project'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
```
Shared components to build once in `components/shared/`:
- `EmptyState` (icon, title, description, optional action);
- `ErrorState` (message from `errorMessage(error)` + Retry);
- `ConfirmDialog` (AlertDialog; destructive actions say what is lost);
- `Pagination`;
- `SearchInput` (debounced 300 ms, `/` shortcut focuses it);
- `DatePicker` (Popover + Calendar + a formatted button, **never** a native date input);
- `StatusPill` (tone tokens);
- `PageHeader` (title, description, actions).

**Streaming (SSE) answers:**
```ts
for await (const e of api.stream(`/conversations/${id}/ask`, { question }, controller.signal)) {
  if (e.event === 'delta') appendText((e.data as { text: string }).text);
  else if (e.event === 'done') qc.setQueryData(qk.messages(id), (old) => [...(old ?? []), e.data]);
  else if (e.event === 'error') toast.error((e.data as { detail: string }).detail);
}
```
- Keep the partial text in component state, and add the final message to the cache on `done`.
- Abort on unmount or on "Stop".

## 6. UI and design rules

- **Tokens only.** Colors come from CSS variables in `globals.css` (`bg-background`, `text-muted-foreground`, `border-border`, `bg-primary`, plus `brand`, `success`, `warning`, `danger` and their `-soft` variants). No hex values in components. Every screen works in light **and** dark.
- **Add these tokens** after `shadcn init`, in both `:root` and `.dark`, and map them in `@theme inline` (`--color-brand: var(--brand);` and so on):
  ```css
  --brand: #5e6ad2; --brand-foreground: #ffffff; --brand-soft: rgb(94 106 210 / 0.1);
  --success: #1f8a3a; --success-soft: rgb(39 166 68 / 0.12);
  --warning: #b07d00; --warning-soft: rgb(240 191 0 / 0.16);
  --danger: #d93f3f;  --danger-soft: rgb(235 87 87 / 0.12);
  ```
  Pick one brand accent per product. Neutrals carry the layout, and the accent marks the primary action and focus.
- **Look and feel:** calm and dense, in the spirit of Linear and Vercel.
  - Type: Inter for text, Geist Mono for code and numbers. Sizes 13–14 px in dense UI, `tabular-nums` for figures.
  - Hairline borders, radius ~10 px, subtle shadows only on overlays.
  - Generous whitespace between sections, tight inside components.
- **States:**
  - Loading uses **skeletons** shaped like the content. Spinners only appear inside buttons.
  - Every list has an empty state. Every query has an error state with Retry.
  - Mutations disable their button and change its label ("Creating…").
- **Overlays fit:** every dialog, sheet, popover and command palette fits at 1280, 768 and 375 px with no sideways scroll:
  - `max-h-[calc(100dvh-2rem)]` and `overflow-y-auto` on the content;
  - wide dialogs become a Sheet or Drawer on mobile;
  - long text wraps (`break-words`, `min-w-0` on flex children).
- **Dates:** never `<input type="date">` or `type="time"`. Use a Popover + Calendar date picker (react-day-picker via shadcn `calendar`) and a select or combobox for times.
- **Responsive:** design for 375 px first. The app shell's sidebar collapses into a Sheet on mobile, tables scroll inside their container (never the page), and touch targets are ≥ 40 px.
- **Accessibility (WCAG 2.2 AA):**
  - every input has a label;
  - icon buttons have an `aria-label`;
  - focus rings stay visible;
  - everything is keyboard reachable (Tab, Enter, Esc closes overlays);
  - one `h1` per page;
  - `aria-live` for async results;
  - contrast ≥ 4.5:1;
  - `prefers-reduced-motion` turns animations off.
- **Microcopy:** short, specific and calm. No exclamation marks. Errors say what happened and what to do. Buttons say what they do ("Create project", not "Submit").
- **Motion:** 150–200 ms ease-out for entering, faster for leaving. Animate opacity and transform only.
- **Performance:**
  - Server Components for static and public pages;
  - `next/image` for images;
  - `next/font` for fonts;
  - `dynamic(() => import(...))` for heavy client-only widgets (editors, PDF viewers, charts);
  - `optimizePackageImports` for icon and date libraries.

## 7. Tests

`vitest.config.mts`:
```ts
import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '~': path.resolve(import.meta.dirname, 'src') } },
  test: { include: ['src/**/*.test.ts'], environment: 'node' },
});
```
Unit-test pure logic:
- `lib/form-errors`, `lib/format`;
- the error parsing in `services/api/client`;
- Zod schemas;
- any data transform.

Don't unit-test markup.

`playwright.config.ts` runs against a **production build**, never `next dev`:
```ts
import { defineConfig, devices } from '@playwright/test';

const PORT = 3001;
export default defineConfig({
  testDir: './e2e',
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure' },
  webServer: { command: `npm run build && npx next start -p ${PORT}`, port: PORT, reuseExistingServer: !process.env.CI, timeout: 180_000 },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
});
```
Tests:
- One spec per feature, user-centric: `getByRole` and `getByLabel`. Use `data-testid` only when roles are ambiguous.
- Against the real backend (seeded test data), or with `page.route('**/api/projects*', ...)` to mock responses: error states, empty states, slow responses.
- Every page gets an axe check:
  ```ts
  import AxeBuilder from '@axe-core/playwright';
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);
  ```
- An overlay check at 1280, 768 and 375 opens each dialog and asserts `document.documentElement.scrollWidth <= innerWidth`.

## 8. Docker

```dockerfile
# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
COPY scripts/patch-iconsax.mjs ./scripts/patch-iconsax.mjs
RUN npm ci --no-audit --no-fund

FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Read by next.config.ts rewrites at build time (the backend's address inside your network)
ARG API_URL=http://api:8000
ENV API_URL=$API_URL
RUN npm run build

FROM base AS runtime
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 3000
CMD ["node", "server.js"]
```
- In production, put the web app and the API behind one reverse proxy on one domain: `/api/*` goes to the backend and everything else to Next.js.
- CI runs `npm ci`, `typecheck`, `lint`, `test`, `build`, then Playwright, then builds and pushes the image.

## 9. Add a screen: checklist

1. Regenerate the API types (`npm run api:types`) or write the DTO in `types/<model>.ts`.
2. `services/api/<models>.ts`, then add keys in `lib/query-keys.ts`, then `hooks/<models>.ts`.
3. `schemas/<model>.ts` for forms, mirroring the backend's limits.
4. Components in `components/<feature>/`, with loading, empty and error states. The page goes in `app/(app)/...`, plus a nav entry and URL state with nuqs.
5. Unit tests for any logic, and `e2e/<feature>.spec.ts` with an axe check.
6. Check it in the browser: light and dark, at 1280, 768 and 375. Then run the definition of done (§0.4).
