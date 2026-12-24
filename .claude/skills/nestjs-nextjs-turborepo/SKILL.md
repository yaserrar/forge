---
name: nestjs-nextjs-turborepo
description: "Create or extend a TypeScript monorepo with a NestJS 12 API, a Next.js 16 web app and shared Zod contracts, managed with npm workspaces + Turborepo. API side: Prisma 7 (PostgreSQL), Better Auth, Zod validation through Nest's StandardSchemaValidationPipe, global auth guard with roles, uniform error filter, pino, throttler, schedule, Swagger, Vitest + supertest. Web side: TanStack Query, Tailwind v4 + shadcn/ui, iconsax Bulk icons, React Hook Form, nuqs, Playwright. Use it to start such a monorepo, add a feature across API + web, or review one. It covers structure, package wiring, every core file, auth, errors, testing, UI rules and Docker with turbo prune."
---

# NestJS API + Next.js web + shared contracts (Turborepo)

This skill is self-contained. The repo holds three packages:
- **`apps/api`**, a NestJS backend that owns data, auth and business rules;
- **`apps/web`**, a Next.js frontend that owns the UX;
- **`packages/shared`**, the contract between them: Zod schemas, DTO types, domain constants and the error shape.

Both apps import the same schemas, so a form and the endpoint it calls validate with the same rules. The patterns come from production monorepos built this way: a medical-visits platform and a file-sharing app.

## 0. How to work

1. **Ask only what you can't default:** the product name, the first resources, the roles (e.g. `admin`, `member`), whether people can sign up publicly, and the UI language. Ports default to **web 3000** and **API 4000**.
2. **Build in this order:**
   1. Scaffold the workspace (§2).
   2. `packages/shared` (§4).
   3. API core (§5).
   4. Auth (§6).
   5. Web core (§8).
   6. **One feature end to end** (§7, §8): shared schema → Prisma model → service → controller → tests → web service → hook → page.
   7. Then the other features.
3. **Versions move.** Install the latest release of each major below. Turborepo and Next.js both write agent notes (`AGENTS.md`) pointing at their bundled docs in `node_modules/`; read them before changing config. Nest 12 is ESM: relative imports end in **`.js`**.
4. **Definition of done** (from the root): `npm run check-types && npm run lint && npm test && npm run build` pass. The API e2e tests pass on a test database. Playwright passes. Every screen you touched was checked in a browser in light and dark at 1280, 768 and 375 px.

## 1. Stack

| Area | Choice |
|---|---|
| Workspace | **npm workspaces** + **Turborepo 2** · Node 24 · TypeScript (strict, `noUncheckedIndexedAccess`) · Prettier |
| API | **NestJS 12** (Express platform, ESM, `nodenext`), **Prisma 7** (`prisma-client` generator + `@prisma/adapter-pg`), PostgreSQL 16 |
| API validation | **Zod 4** schemas from `packages/shared`, applied with Nest's **`StandardSchemaValidationPipe`** (`@Body({ schema })`) |
| API auth | **Better Auth** mounted in Nest by **`@thallesp/nestjs-better-auth`**; a global `AppAuthGuard` with `@Public()` / `@Roles()` |
| API platform | **nestjs-pino** (logs), **@nestjs/throttler** (rate limits), **@nestjs/schedule** (jobs), **@nestjs/swagger** (docs outside production), **@nestjs/config** (env validated with Zod), `cookie-parser`, Resend (email) |
| API tests | **Vitest** (`*.spec.ts`) + **supertest** e2e (`test/*.e2e-spec.ts`) on a real test database |
| API lint | **oxlint** |
| Web | **Next.js 16** App Router, React 19.2, Tailwind v4 + **shadcn/ui** (Radix, "vega"), **iconsax-react Bulk** (never lucide), TanStack Query 5 + Table 8, React Hook Form + Zod, nuqs, Zustand (UI only), sonner, next-themes, motion, date-fns, Better Auth client |
| Web tests | Playwright + `@axe-core/playwright` |

## 2. Scaffold

```bash
mkdir acme && cd acme && git init
npm init -y                                          # then replace package.json with §3's root file
mkdir -p apps packages/shared/src scripts

# API
npx @nestjs/cli@latest new api --directory apps/api --package-manager npm --skip-git --strict
cd apps/api
npm i @nestjs/config @nestjs/throttler @nestjs/schedule @nestjs/swagger nestjs-pino pino pino-http \
      @prisma/client @prisma/adapter-pg pg prisma dotenv zod better-auth @thallesp/nestjs-better-auth \
      cookie-parser resend
npm i -D @types/pg @types/cookie-parser pino-pretty tsx vitest supertest @types/supertest oxlint
npm uninstall jest ts-jest @types/jest eslint                 # Vitest + oxlint instead
cd ../..

# Web
npx create-next-app@latest apps/web --ts --eslint --tailwind --app --src-dir --import-alias "~/*" --use-npm --skip-install
cd apps/web
npm i @tanstack/react-query @tanstack/react-table react-hook-form @hookform/resolvers zod nuqs zustand sonner \
      next-themes motion date-fns iconsax-react better-auth server-only
npm i -D @tanstack/react-query-devtools @playwright/test @axe-core/playwright
npx shadcn@latest init && npx shadcn@latest add button input textarea label field select checkbox switch \
  dialog sheet popover calendar dropdown-menu command tooltip sonner skeleton badge card table tabs \
  separator avatar scroll-area alert-dialog sidebar breadcrumb
npm uninstall lucide-react        # replace every lucide import shadcn wrote
cd ../.. && npm install           # one lockfile at the root
```
Then:
1. Make `apps/api/package.json` `"type": "module"`.
2. Add `"@repo/shared": "*"` to both apps' dependencies.
3. Run `npm install` again.

## 3. Workspace files

```
acme/
├── package.json · package-lock.json · turbo.json · .prettierrc · .gitignore
├── scripts/patch-iconsax.mjs
├── docker-compose.yml                    # local Postgres (+ prod stack in deploy/)
├── packages/shared/                      # @repo/shared: contracts
│   ├── package.json · tsconfig.json · tsconfig.build.json
│   └── src/ index.ts · api.ts · domain.ts · auth.ts · projects.ts …
├── apps/api/                             # NestJS (§5–§7)
└── apps/web/                             # Next.js (§8)
```

**`package.json` (root)**
```json
{
  "name": "acme",
  "private": true,
  "scripts": {
    "dev": "turbo run dev",
    "build": "turbo run build",
    "lint": "turbo run lint",
    "check-types": "turbo run check-types",
    "test": "turbo run test",
    "format": "prettier --write \"**/*.{ts,tsx,md,json,css}\"",
    "db:migrate": "npm run db:migrate -w api",
    "db:seed": "npm run db:seed -w api",
    "postinstall": "node scripts/patch-iconsax.mjs"
  },
  "devDependencies": { "prettier": "^3", "turbo": "^2", "typescript": "^6" },
  "engines": { "node": ">=24" },
  "packageManager": "npm@11.8.0",
  "workspaces": ["apps/*", "packages/*"]
}
```
Set `packageManager` to your real `npm --version`: Turborepo needs the field to resolve workspaces.

**`turbo.json`**
```json
{
  "$schema": "https://turborepo.dev/schema.json",
  "ui": "tui",
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "inputs": ["$TURBO_DEFAULT$", ".env*"],
      "outputs": ["dist/**", ".next/**", "!.next/cache/**", "!.next/dev/**"]
    },
    "lint": { "dependsOn": ["^build"] },
    "check-types": { "dependsOn": ["^build"] },
    "test": { "dependsOn": ["^build"], "outputs": [] },
    "dev": { "dependsOn": ["^build"], "cache": false, "persistent": true }
  }
}
```
`^build` makes `packages/shared` compile before an app uses it. In dev, the shared package's own `dev` task (`tsc --watch`) keeps `dist/` fresh.

**`scripts/patch-iconsax.mjs`** (root `postinstall`; dependencies are hoisted to the root `node_modules`). iconsax-react sets its defaults through `defaultProps`, which React 19 ignores, so icons render invisible. This patch makes Bulk + currentColor + 24 the real defaults:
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

**`.gitignore`**: `node_modules`, `.env`, `.env.*`, `!.env.example`, `dist`, `.next*`, `*.tsbuildinfo`, `src/generated`, `.turbo`, `coverage`, `test-results`, `playwright-report`.

## 4. `packages/shared` (the contract)

**`package.json`**
```json
{
  "name": "@repo/shared",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "exports": { ".": { "types": "./dist/index.d.ts", "default": "./dist/index.js" } },
  "files": ["dist"],
  "scripts": {
    "build": "tsc -p tsconfig.build.json",
    "dev": "tsc -p tsconfig.build.json --watch --preserveWatchOutput",
    "check-types": "tsc --noEmit",
    "test": "vitest run --passWithNoTests"
  },
  "dependencies": { "zod": "^4" },
  "devDependencies": { "typescript": "^6", "vitest": "^4" }
}
```
**`tsconfig.json`** / **`tsconfig.build.json`**
```json
{
  "compilerOptions": {
    "target": "ES2023", "lib": ["ES2023"], "module": "nodenext", "moduleResolution": "nodenext",
    "strict": true, "noUncheckedIndexedAccess": true, "isolatedModules": true,
    "verbatimModuleSyntax": true, "skipLibCheck": true, "types": []
  },
  "include": ["src"]
}
```
```json
{ "extends": "./tsconfig.json", "compilerOptions": { "rootDir": "src", "outDir": "dist", "declaration": true, "declarationMap": true, "sourceMap": true }, "include": ["src"] }
```

**`src/index.ts`**: `export * from './api.js'; export * from './domain.js'; export * from './projects.js';` (with `.js` extensions; it's ESM).

**`src/api.ts`**
```ts
import { z } from 'zod';

/** Every API error leaves the server in this shape (apps/api/src/common/filters/http-exception.filter.ts). */
export const apiErrorBodySchema = z.object({
  statusCode: z.number().int(),
  message: z.string(),
  code: z.string().optional(),
  issues: z.array(z.object({ path: z.array(z.union([z.string(), z.number()])), message: z.string() })).optional(),
});
export type ApiErrorBody = z.infer<typeof apiErrorBodySchema>;

export type Paginated<T> = { items: T[]; total: number; page: number; pageSize: number; pageCount: number };

export const idSchema = z.uuid('Invalid id.');

export const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(200).optional(),
});
```
**`src/domain.ts`**
```ts
export const USER_ROLES = ['admin', 'member'] as const;
export type UserRole = (typeof USER_ROLES)[number];
export const SESSION_COOKIE_PREFIX = 'acme';
```
**`src/projects.ts`** (one file per feature: schemas + DTOs)
```ts
import { z } from 'zod';
import { pageQuerySchema } from './api.js';

export const projectBodySchema = z.object({
  name: z.string().trim().min(1, 'Give the project a name.').max(120, 'Keep the name under 120 characters.'),
  description: z.string().trim().max(2000).nullish().transform((v) => v || null),
});
export const projectPatchSchema = projectBodySchema.partial();
export const listProjectsQuerySchema = pageQuerySchema;

export type ProjectInput = z.input<typeof projectBodySchema>;
export type ProjectBody = z.output<typeof projectBodySchema>;
export type ProjectPatch = z.output<typeof projectPatchSchema>;
export type ListProjectsQuery = z.output<typeof listProjectsQuerySchema>;

export type ProjectDto = { id: string; name: string; description: string | null; createdAt: string; updatedAt: string };
```
Rules:
- The shared package holds **no** framework code: no Nest, React or Prisma imports. Only Zod, types and constants.
- Messages in schemas are user-facing; the web shows them as-is.
- A breaking contract change must update both apps in the same PR. CI type-checks both against the new `dist`.

## 5. API core (`apps/api`)

```
apps/api/
├── package.json · nest-cli.json · tsconfig.json · tsconfig.build.json · prisma.config.ts
├── vitest.config.ts · vitest.config.e2e.ts · Dockerfile · .env.example
├── prisma/ schema.prisma · migrations/ · seed.ts
├── test/<feature>.e2e-spec.ts
└── src/
    ├── main.ts · app.module.ts · app.setup.ts
    ├── config/env.ts                         # Zod-validated env
    ├── prisma/ prisma.module.ts · prisma.service.ts
    ├── auth/auth.ts                          # Better Auth instance
    ├── common/
    │   ├── errors.ts                         # invalid(), conflict(), notFound(): uniform bodies
    │   ├── validation.ts                     # global StandardSchemaValidationPipe
    │   ├── logger.ts                         # nestjs-pino params
    │   ├── actor.ts                          # @CurrentActor(): who is calling
    │   ├── decorators/auth.decorators.ts     # @Public(), @Roles()
    │   ├── guards/app-auth.guard.ts          # global session + role guard
    │   └── filters/http-exception.filter.ts  # every error → ApiErrorBody
    ├── health/health.controller.ts
    ├── mail/ mail.module.ts · mail.service.ts
    └── modules/<feature>/ <feature>.module.ts · .controller.ts · .service.ts · <model>.presenter.ts · *.spec.ts
```

**`package.json` scripts** (API):
```json
{
  "dev": "nest start --watch",
  "build": "prisma generate && nest build",
  "start": "node dist/main.js",
  "check-types": "tsc --noEmit",
  "lint": "oxlint src/ test/",
  "test": "vitest run --passWithNoTests",
  "test:e2e": "vitest run --config ./vitest.config.e2e.ts",
  "db:migrate": "prisma migrate dev",
  "db:deploy": "prisma migrate deploy",
  "db:generate": "prisma generate",
  "db:seed": "tsx prisma/seed.ts",
  "db:studio": "prisma studio",
  "postinstall": "prisma generate"
}
```
**`tsconfig.json`** (API):
```json
{
  "compilerOptions": {
    "module": "nodenext", "moduleResolution": "nodenext", "resolvePackageJsonExports": true,
    "esModuleInterop": true, "isolatedModules": true, "removeComments": true,
    "emitDecoratorMetadata": true, "experimentalDecorators": true, "allowSyntheticDefaultImports": true,
    "target": "ES2023", "sourceMap": true, "outDir": "./dist", "incremental": true, "skipLibCheck": true,
    "strict": true, "noUncheckedIndexedAccess": true, "strictPropertyInitialization": false,
    "types": ["node", "vitest/globals"]
  },
  "include": ["src", "test", "prisma", "prisma.config.ts"]
}
```
`tsconfig.build.json`: `{ "extends": "./tsconfig.json", "compilerOptions": { "rootDir": "./src" }, "include": ["src"], "exclude": ["node_modules", "dist", "**/*.spec.ts"] }`.

**`prisma.config.ts`** and the top of **`prisma/schema.prisma`**:
```ts
import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: process.env['DATABASE_URL'] },
});
```
```prisma
generator client {
  provider = "prisma-client"
  output   = "../src/generated/prisma"
}

datasource db {
  provider = "postgresql"
}
```

**`src/config/env.ts`**
```ts
import { z } from 'zod';

const envSchema = z.object({
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  // Public origin of the web app. The browser only talks to it; /api/* is rewritten to this API.
  WEB_URL: z.url().default('http://localhost:3000'),
  BETTER_AUTH_SECRET: z.string().min(32, 'BETTER_AUTH_SECRET must be at least 32 characters'),
  COOKIE_SECURE: z.stringbool().optional(), // unset = secure in production only
  RESEND_API_KEY: z.string().optional(),      // without it, emails are logged instead of sent
  MAIL_FROM: z.string().default('Acme <no-reply@example.com>'),
  LOG_LEVEL: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const lines = result.error.issues.map((issue) => `  ${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Invalid environment:\n${lines.join('\n')}`);
  }
  return result.data;
}

/** Used by ConfigModule: fails the boot with a readable list of what is wrong. */
export const validateEnv = parseEnv;
```

**`src/prisma/prisma.service.ts`** and **`prisma.module.ts`**
```ts
import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import type { Env } from '../config/env.js';
import { PrismaClient } from '../generated/prisma/client.js';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor(config: ConfigService<Env, true>) {
    super({ adapter: new PrismaPg({ connectionString: config.get('DATABASE_URL', { infer: true }) }) });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
```
```ts
import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service.js';

@Global()
@Module({ providers: [PrismaService], exports: [PrismaService] })
export class PrismaModule {}
```

**`src/common/errors.ts`**
```ts
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { ApiErrorBody } from '@repo/shared';

type Issue = NonNullable<ApiErrorBody['issues']>[number];

/** 400 with field issues, in the same shape as the validation pipe's. */
export function invalid(issues: Issue[]): BadRequestException {
  return new BadRequestException({
    message: issues.length === 1 ? issues[0]!.message : 'Some fields need fixing.',
    code: 'VALIDATION_FAILED',
    issues,
  });
}

/** 409 on specific fields (duplicate name, email…), shown next to the inputs. */
export const fieldConflict = (path: string, message: string) =>
  new ConflictException({ message, code: 'VALIDATION_FAILED', issues: [{ path: [path], message }] });

export const conflict = (message: string, code = 'CONFLICT') => new ConflictException({ message, code });
export const notFound = (what: string) => new NotFoundException({ message: `${what} not found.`, code: 'NOT_FOUND' });
export const forbidden = (message = 'You don’t have access to this.') => new ForbiddenException({ message, code: 'FORBIDDEN' });
```

**`src/common/validation.ts`**
```ts
import { StandardSchemaValidationPipe } from '@nestjs/common';
import { invalid } from './errors.js';

/** Global pipe: validates `@Body/@Query/@Param({ schema })` with the shared Zod schemas. */
export const validationPipe = new StandardSchemaValidationPipe({
  exceptionFactory: (issues) =>
    invalid(
      issues.map((issue) => ({
        path: (issue.path ?? []).map((segment) => {
          const key = typeof segment === 'object' ? segment.key : segment;
          return typeof key === 'number' ? key : String(key);
        }),
        message: issue.message,
      })),
    ),
});
```

**`src/common/filters/http-exception.filter.ts`**
```ts
import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { ApiErrorBody } from '@repo/shared';
import { APIError } from 'better-auth/api';
import type { Response } from 'express';
import { Prisma } from '../../generated/prisma/client.js';

/** Every error leaves the API as `{ statusCode, message, code?, issues? }`. */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(error: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const body = this.toBody(error);
    if (body.statusCode >= 500) this.logger.error(error);
    res.status(body.statusCode).json(body);
  }

  private toBody(error: unknown): ApiErrorBody {
    if (error instanceof HttpException) {
      const statusCode = error.getStatus();
      const response = error.getResponse();
      if (typeof response === 'string') return { statusCode, message: response };
      const { message, code, issues } = response as Partial<ApiErrorBody> & { message?: string | string[] };
      return {
        statusCode,
        message: Array.isArray(message) ? message.join('; ') : (message ?? error.message),
        ...(code && { code }),
        ...(issues && { issues }),
      };
    }
    if (error instanceof APIError) {
      // Better Auth server calls (admin endpoints) throw their own error type
      return { statusCode: error.statusCode, message: error.body?.message ?? 'Request refused.', ...(error.body?.code && { code: error.body.code }) };
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      // A row that vanished between the scope check and the write, or a unique constraint hit by a race
      if (error.code === 'P2025') return { statusCode: HttpStatus.NOT_FOUND, message: 'Not found.', code: 'NOT_FOUND' };
      if (error.code === 'P2002') return { statusCode: HttpStatus.CONFLICT, message: 'This already exists.', code: 'CONFLICT' };
    }
    return { statusCode: HttpStatus.INTERNAL_SERVER_ERROR, message: 'Something went wrong. Try again.' };
  }
}
```

**`src/common/logger.ts`** (nestjs-pino: JSON in production, one pretty line per request locally, never headers, cookies or bodies)
```ts
import { randomUUID } from 'node:crypto';
import { HttpException } from '@nestjs/common';
import type { Params } from 'nestjs-pino';

const isProduction = process.env.NODE_ENV === 'production';

export const loggerParams: Params = {
  pinoHttp: {
    level: process.env.LOG_LEVEL ?? (isProduction ? 'info' : 'debug'),
    transport: isProduction
      ? undefined
      : { target: 'pino-pretty', options: { singleLine: true, translateTime: 'SYS:HH:MM:ss', ignore: 'pid,hostname' } },
    base: undefined,
    genReqId: (req, res) => {
      const incoming = req.headers['x-request-id'];
      const id = typeof incoming === 'string' && incoming ? incoming : randomUUID();
      res.setHeader('x-request-id', id);
      return id;
    },
    customLogLevel: (req, res, error) => {
      if (res.statusCode >= 500 || (error && !(error instanceof HttpException))) return 'error';
      if (res.statusCode >= 400) return 'warn';
      return req.method === 'GET' ? 'debug' : 'info';
    },
    customSuccessMessage: (req, res, ms) => `${req.method} ${req.url} → ${res.statusCode} in ${Math.round(ms)} ms`,
    serializers: { req: (req: { id: string }) => ({ id: req.id }), res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }) },
  },
};
```

**`src/app.setup.ts`**, **`src/main.ts`**, **`src/app.module.ts`**
```ts
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { LoggerErrorInterceptor } from 'nestjs-pino';

/** What main.ts sets up on the app, shared with the e2e tests. */
export function configureApp(app: NestExpressApplication) {
  app.useGlobalInterceptors(new LoggerErrorInterceptor());
  // Requests arrive through the Next rewrite (dev) or a reverse proxy (prod): trust their X-Forwarded-For
  app.set('trust proxy', 'loopback, uniquelocal');
  app.use(cookieParser());
  app.setGlobalPrefix('api');
  app.enableShutdownHooks();
}
```
```ts
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import type { Env } from './config/env.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true, // hold startup logs until pino is ready
    bodyParser: false, // Better Auth reads the raw body; its module re-adds JSON parsing for other routes
  });
  app.useLogger(app.get(Logger));
  configureApp(app);
  const config = app.get(ConfigService<Env, true>);

  if (config.get('NODE_ENV', { infer: true }) !== 'production') {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().setTitle('Acme API').setVersion('0.1.0').addCookieAuth('acme.session_token').build(),
    );
    SwaggerModule.setup('api/docs', app, document); // http://localhost:4000/api/docs
  }

  await app.listen(config.get('PORT', { infer: true }));
}
await bootstrap();
```
```ts
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { minutes, ThrottlerModule } from '@nestjs/throttler';
import { AuthModule } from '@thallesp/nestjs-better-auth';
import { LoggerModule } from 'nestjs-pino';
import { createAuth } from './auth/auth.js';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';
import { AppAuthGuard } from './common/guards/app-auth.guard.js';
import { loggerParams } from './common/logger.js';
import { validationPipe } from './common/validation.js';
import { parseEnv, validateEnv } from './config/env.js';
import { HealthController } from './health/health.controller.js';
import { MailModule } from './mail/mail.module.js';
import { MailService } from './mail/mail.service.js';
import { ProjectsModule } from './modules/projects/projects.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { PrismaService } from './prisma/prisma.service.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env', validate: validateEnv }),
    LoggerModule.forRoot(loggerParams),
    // Applied where a route opts in with @UseGuards(ThrottlerGuard) (sign-in, uploads, AI calls…)
    ThrottlerModule.forRoot({ errorMessage: 'Too many requests. Wait a minute and try again.', throttlers: [{ ttl: minutes(1), limit: 10 }] }),
    ScheduleModule.forRoot(),
    PrismaModule,
    MailModule,
    // Registers /api/auth/*. Route protection is AppAuthGuard below.
    AuthModule.forRootAsync({
      disableGlobalAuthGuard: true,
      inject: [PrismaService, MailService],
      useFactory: (prisma: PrismaService, mail: MailService) => ({
        auth: createAuth(prisma, parseEnv(process.env), { mail }),
        bodyParser: { json: { limit: '1mb' } },
      }),
    }),
    ProjectsModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: AppAuthGuard },
    { provide: APP_PIPE, useValue: validationPipe },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
  ],
})
export class AppModule {}
```
Global guard, pipe and filter are registered as `APP_*` providers, so they also apply in e2e tests that build `AppModule`.

**`src/health/health.controller.ts`**
```ts
import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../common/decorators/auth.decorators.js';
import { PrismaService } from '../prisma/prisma.service.js';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  async check() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException({ message: 'Database unreachable', code: 'DB_DOWN' });
    }
    return { status: 'ok' };
  }
}
```

## 6. Auth (Better Auth inside Nest)

**`src/auth/auth.ts`**
```ts
import { randomUUID } from 'node:crypto';
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { admin } from 'better-auth/plugins';
import { SESSION_COOKIE_PREFIX } from '@repo/shared';
import type { Env } from '../config/env.js';
import type { PrismaClient } from '../generated/prisma/client.js';
import type { MailService } from '../mail/mail.service.js';

export function createAuth(prisma: PrismaClient, env: Env, deps: { mail?: MailService } = {}) {
  return betterAuth({
    appName: 'Acme',
    baseURL: env.WEB_URL, // cookies and links use the web origin (the API sits behind its /api rewrite)
    basePath: '/api/auth',
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.WEB_URL],
    database: prismaAdapter(prisma, { provider: 'postgresql' }),
    advanced: {
      database: { generateId: () => randomUUID() },
      cookiePrefix: SESSION_COOKIE_PREFIX,
      useSecureCookies: env.COOKIE_SECURE ?? env.NODE_ENV === 'production',
      ipAddress: { ipAddressHeaders: ['x-forwarded-for'] },
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        await deps.mail?.send(user.email, { subject: 'Reset your password', text: `Reset your password: ${url}` });
      },
    },
    rateLimit: { enabled: env.NODE_ENV === 'production', window: 60, max: 100 },
    plugins: [admin({ defaultRole: 'member', adminRoles: ['admin'] })],
  });
}

export type Auth = ReturnType<typeof createAuth>;
export type AuthSession = Auth['$Infer']['Session'];
```
- Generate the auth tables with `npx @better-auth/cli@latest generate`, which adds `User`, `Session`, `Account` and `Verification` to `schema.prisma`.
- Then `npm run db:migrate -w api`.
- For an invite-only product, set `disableSignUp: true` and create users from an admin endpoint or the seed.

**`src/common/decorators/auth.decorators.ts`**
```ts
import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { UserRole } from '@repo/shared';
import type { Request } from 'express';
import type { AuthSession } from '../../auth/auth.js';

export const IS_PUBLIC = 'acme:public';
export const REQUIRED_ROLES = 'acme:roles';

/** Opts a route out of the global auth guard. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** Restricts a route or a controller to these roles. */
export const Roles = (...roles: UserRole[]) => SetMetadata(REQUIRED_ROLES, roles);

export type RequestWithSession = Request & { session?: AuthSession | null };

export type Actor = { userId: string; email: string; role: UserRole };

/** Who is calling (set by AppAuthGuard). Services take an Actor, never a raw request. */
export const CurrentActor = createParamDecorator((_data: unknown, ctx: ExecutionContext): Actor => {
  const { user } = ctx.switchToHttp().getRequest<RequestWithSession>().session!;
  return { userId: user.id, email: user.email, role: (user.role ?? 'member') as UserRole };
});
```

**`src/common/guards/app-auth.guard.ts`**
```ts
import { type CanActivate, type ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthService } from '@thallesp/nestjs-better-auth';
import type { UserRole } from '@repo/shared';
import { fromNodeHeaders } from 'better-auth/node';
import type { Auth } from '../../auth/auth.js';
import { IS_PUBLIC, REQUIRED_ROLES, type RequestWithSession } from '../decorators/auth.decorators.js';

/** Global guard: every route needs a valid session unless @Public(); @Roles() restricts by role. */
@Injectable()
export class AppAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService<Auth>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const request = context.switchToHttp().getRequest<RequestWithSession>();
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const session = await this.auth.api.getSession({ headers: fromNodeHeaders(request.headers) });
    if (!session) throw new UnauthorizedException({ message: 'Your session has expired. Sign in again.', code: 'UNAUTHORIZED' });
    request.session = session;

    const roles = this.reflector.getAllAndOverride<UserRole[] | undefined>(REQUIRED_ROLES, targets);
    if (roles?.length && !roles.includes(session.user.role as UserRole)) {
      throw new ForbiddenException({ message: 'You don’t have access to this.', code: 'FORBIDDEN' });
    }
    return true;
  }
}
```
Add a `GET /api/me` controller (`@CurrentActor()` → the user DTO). The web's Server Components call it to gate layouts.

## 7. A feature end to end (API)

```prisma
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
```
**`src/modules/projects/project.presenter.ts`**
```ts
import type { ProjectDto } from '@repo/shared';
import type { Project } from '../../generated/prisma/client.js';

export const presentProject = (row: Project): ProjectDto => ({
  id: row.id,
  name: row.name,
  description: row.description,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});
```
**`src/modules/projects/projects.service.ts`**
```ts
import { Injectable } from '@nestjs/common';
import type { ListProjectsQuery, Paginated, ProjectBody, ProjectDto, ProjectPatch } from '@repo/shared';
import { Prisma } from '../../generated/prisma/client.js';
import type { Actor } from '../../common/decorators/auth.decorators.js';
import { fieldConflict, notFound } from '../../common/errors.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { presentProject } from './project.presenter.js';

const isUniqueViolation = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

@Injectable()
export class ProjectsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(actor: Actor, q: ListProjectsQuery): Promise<Paginated<ProjectDto>> {
    const where: Prisma.ProjectWhereInput = {
      ownerId: actor.userId, // ALWAYS scope by owner or tenant
      ...(q.q ? { name: { contains: q.q, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.project.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
      this.prisma.project.count({ where }),
    ]);
    return { items: rows.map(presentProject), total, page: q.page, pageSize: q.pageSize, pageCount: Math.ceil(total / q.pageSize) };
  }

  async get(actor: Actor, id: string): Promise<ProjectDto> {
    return presentProject(await this.findOwned(actor, id));
  }

  async create(actor: Actor, body: ProjectBody): Promise<ProjectDto> {
    try {
      return presentProject(await this.prisma.project.create({ data: { ...body, ownerId: actor.userId } }));
    } catch (e) {
      if (isUniqueViolation(e)) throw fieldConflict('name', 'A project with this name already exists.');
      throw e;
    }
  }

  async update(actor: Actor, id: string, patch: ProjectPatch): Promise<ProjectDto> {
    await this.findOwned(actor, id);
    try {
      return presentProject(await this.prisma.project.update({ where: { id }, data: patch }));
    } catch (e) {
      if (isUniqueViolation(e)) throw fieldConflict('name', 'A project with this name already exists.');
      throw e;
    }
  }

  async remove(actor: Actor, id: string): Promise<void> {
    await this.findOwned(actor, id);
    await this.prisma.project.delete({ where: { id } });
  }

  private async findOwned(actor: Actor, id: string) {
    const row = await this.prisma.project.findFirst({ where: { id, ownerId: actor.userId } });
    if (!row) throw notFound('Project'); // 404, not 403: don't reveal that it exists
    return row;
  }
}
```
**`src/modules/projects/projects.controller.ts`**
```ts
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  idSchema, listProjectsQuerySchema, projectBodySchema, projectPatchSchema,
  type ListProjectsQuery, type ProjectBody, type ProjectPatch,
} from '@repo/shared';
import { CurrentActor, type Actor } from '../../common/decorators/auth.decorators.js';
import { ProjectsService } from './projects.service.js';

@ApiTags('projects')
@Controller('projects')
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  @Get()
  list(@Query({ schema: listProjectsQuerySchema }) query: ListProjectsQuery, @CurrentActor() actor: Actor) {
    return this.projects.list(actor, query);
  }

  @Post()
  create(@Body({ schema: projectBodySchema }) body: ProjectBody, @CurrentActor() actor: Actor) {
    return this.projects.create(actor, body);
  }

  @Get(':id')
  get(@Param('id', { schema: idSchema }) id: string, @CurrentActor() actor: Actor) {
    return this.projects.get(actor, id);
  }

  @Patch(':id')
  update(@Param('id', { schema: idSchema }) id: string, @Body({ schema: projectPatchSchema }) body: ProjectPatch, @CurrentActor() actor: Actor) {
    return this.projects.update(actor, id, body);
  }

  @HttpCode(HttpStatus.NO_CONTENT)
  @Delete(':id')
  remove(@Param('id', { schema: idSchema }) id: string, @CurrentActor() actor: Actor) {
    return this.projects.remove(actor, id);
  }
}
```
**`src/modules/projects/projects.module.ts`**: `@Module({ controllers: [ProjectsController], providers: [ProjectsService] }) export class ProjectsModule {}`.

API rules:
- **Controllers are thin:** validate through `{ schema }`, take `@CurrentActor()`, call one service method, return its DTO. No Prisma in controllers.
- **Services** hold rules and Prisma access:
  - scope every query by the actor (owner, tenant or site);
  - throw the `common/errors.ts` helpers;
  - wrap multi-writes in `this.prisma.$transaction(async (tx) => …)`;
  - return DTOs through presenters (never raw rows).
- **Roles:** `@Roles('admin')` on a controller or route. Field-level hiding (what a role may see) happens in the presenter or service.
- **Rate limits:** `@UseGuards(ThrottlerGuard)` + `@Throttle({ default: { limit, ttl } })` on costly routes.
- **Jobs:** `@Cron(...)` methods in a `<feature>.job.ts` provider. Keep them idempotent, because they can run twice.
- **Audit:** security and admin actions write an `AuditLog` row (actor, action, target, ip, user agent).
- **Swagger:** Zod bodies aren't inferred. Document important ones with `@ApiBody({ schema: z.toJSONSchema(projectBodySchema) as object })`.

### API tests
`vitest.config.ts` (unit, `src/**/*.spec.ts`) and `vitest.config.e2e.ts`:
```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    include: ['test/**/*.e2e-spec.ts'],
    testTimeout: 20_000,
    fileParallelism: false,
    // Only ever runs against a database named explicitly, never the DATABASE_URL in .env
    env: {
      DATABASE_URL: process.env.E2E_DATABASE_URL ?? '',
      BETTER_AUTH_SECRET: 'e2e-secret-e2e-secret-e2e-secret-123',
      WEB_URL: 'http://localhost:3000',
      LOG_LEVEL: 'silent',
    },
  },
});
```
```ts
// test/projects.e2e-spec.ts
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { MailService } from '../src/mail/mail.service.js';

describe.skipIf(!process.env.E2E_DATABASE_URL)('projects (e2e)', () => {
  let app: NestExpressApplication;
  const sent: unknown[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailService)
      .useValue({ send: async (...args: unknown[]) => void sent.push(args) })
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false });
    configureApp(app);
    await app.init();
  });
  afterAll(() => app.close());

  async function signedInAgent(email = `u${Date.now()}@example.com`) {
    const agent = request.agent(app.getHttpServer()); // keeps the session cookie
    await agent.post('/api/auth/sign-up/email').send({ email, password: 'correct-horse', name: 'Test' }).expect(200);
    return agent;
  }

  it('requires a session', () => request(app.getHttpServer()).get('/api/projects').expect(401));

  it('creates, lists, rejects duplicates and hides other users’ projects', async () => {
    const ada = await signedInAgent();
    const created = await ada.post('/api/projects').send({ name: 'Atlas' }).expect(201);
    await ada.post('/api/projects').send({ name: 'Atlas' }).expect(409);
    await ada.post('/api/projects').send({ name: '' }).expect(400);
    const list = await ada.get('/api/projects?pageSize=10').expect(200);
    expect(list.body.total).toBe(1);

    const bob = await signedInAgent();
    await bob.get(`/api/projects/${created.body.id}`).expect(404);
  });
});
```
Run it with `E2E_DATABASE_URL=postgresql://…/acme_test npm run test:e2e -w api`, after `DATABASE_URL=… npx prisma migrate deploy` on that database.
- External services (S3, mail, AI) are swapped with `overrideProvider(...).useValue(fake)`.
- Vitest takes `experimentalDecorators` and `emitDecoratorMetadata` from `tsconfig.json`, so **every test file must be inside its `include`** (`src`, `test`). A file outside it fails with `SyntaxError: Invalid or unexpected token` on the first decorator. On an older Vitest whose esbuild transform drops decorator metadata (Nest "can't resolve dependencies"), add `unplugin-swc` to both configs (`plugins: [swc.vite()]`).
- Unit-test services with a fake `PrismaService` only for pure branching. Anything that relies on SQL (scoping, constraints, transactions) goes in e2e.

## 8. Web (`apps/web`)

Same structure and rules as a standalone Next.js frontend, but types and schemas come from `@repo/shared`:
```
apps/web/src/
├── proxy.ts                      # optimistic cookie gate (better-auth/cookies getSessionCookie)
├── app/ layout.tsx · globals.css · (marketing)/ · (auth)/sign-in … · (app)/projects/…
├── components/ ui/ · layout/ (providers, app-shell, sidebar, page-header, user-menu) · shared/ · <feature>/
├── hooks/<models>.ts · hooks/auth.ts
├── services/api/client.ts · <models>.ts
├── lib/ utils · query-client · query-keys · form-errors · format · auth-client · server-session
├── store/ · constants/
```
**`next.config.ts`**
```ts
import path from 'node:path';
import type { NextConfig } from 'next';

const API_URL = process.env.API_URL ?? 'http://localhost:4000';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  output: 'standalone',
  outputFileTracingRoot: path.join(import.meta.dirname, '../../'), // monorepo root, for the standalone build
  experimental: { optimizePackageImports: ['iconsax-react', 'date-fns'] },
  // The browser only talks to this origin: the session cookie is first-party and there is no CORS.
  // Rewrites are resolved at build time; in production, route /api/* to the API in the reverse proxy.
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${API_URL}/api/:path*` }];
  },
  async headers() {
    return [{ source: '/:path*', headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
    ] }];
  },
};

export default nextConfig;
```
**`src/services/api/client.ts`** (the only place that calls `fetch`; reads `ApiErrorBody`; a 401 sends the browser to sign-in)
```ts
import type { ApiErrorBody } from '@repo/shared';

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

type Query = Record<string, string | number | boolean | null | undefined>;
const AUTH_PAGES = ['/sign-in', '/sign-up', '/forgot-password', '/reset-password'];
let redirecting = false;

function buildPath(path: string, query?: Query) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== null && v !== '') params.set(k, String(v));
  const search = params.toString();
  return `/api${path}${search ? `?${search}` : ''}`;
}

function redirectToSignIn() {
  if (typeof window === 'undefined' || redirecting) return;
  const { pathname, search } = window.location;
  if (AUTH_PAGES.some((p) => pathname.startsWith(p))) return;
  redirecting = true;
  window.location.assign(`/sign-in?next=${encodeURIComponent(pathname + search)}`);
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
    if (res.status === 401) redirectToSignIn();
    const body = (data ?? {}) as Partial<ApiErrorBody>;
    throw new ApiError(res.status, body.message ?? 'Something went wrong. Try again.', body.code, body.issues ?? []);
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
**Services, hooks and auth:**
```ts
// src/services/api/projects.ts
import type { Paginated, ProjectBody, ProjectDto, ProjectPatch } from '@repo/shared';
import { api } from './client';

export type ProjectsQuery = { page?: number; pageSize?: number; q?: string };

export const projectsApi = {
  list: (q: ProjectsQuery) => api.get<Paginated<ProjectDto>>('/projects', q),
  get: (id: string) => api.get<ProjectDto>(`/projects/${id}`),
  create: (body: ProjectBody) => api.post<ProjectDto>('/projects', body),
  update: (id: string, body: ProjectPatch) => api.patch<ProjectDto>(`/projects/${id}`, body),
  remove: (id: string) => api.delete(`/projects/${id}`),
};
```
- `lib/query-keys.ts`: `qk.projects.all / list(q) / detail(id)`.
- `hooks/projects.ts`:
  - `useProjects(q)` with `placeholderData: keepPreviousData`;
  - `useCreateProject()`, which invalidates `qk.projects.all`;
  - optimistic updates through `onMutate`, `onError` (rollback) and `onSettled`.
- `lib/query-client.ts`:
  - mutations toast their error unless `meta: { silent: true }`;
  - queries don't retry 4xx errors.
- `lib/auth-client.ts`: `createAuthClient({ plugins: [adminClient()] })` from `better-auth/react`, same origin through the rewrite. `hooks/auth.ts` wraps it (`useSession`, `useSignIn`, `useSignOut`).
- `lib/server-session.ts` (Server Components) fetches `${API_URL}/api/me` with the incoming `cookie` header and `cache: 'no-store'`, inside React `cache()`. `requireUser({ roles })` redirects to sign-in or to the role's home page.
- `proxy.ts` checks `getSessionCookie(request, { cookiePrefix: SESSION_COOKIE_PREFIX })` on private paths and redirects to `/sign-in?next=…`.

**Forms** validate with the **shared** schema, so the rules match the API exactly:
```tsx
const form = useForm<ProjectInput, unknown, ProjectBody>({
  resolver: zodResolver(projectBodySchema),
  defaultValues: { name: '', description: '' },
});
// on submit error: applyServerErrors(error, form.setError, ['name', 'description']) puts API issues on fields
```
Use shadcn `Controller` + `Field` / `FieldLabel` / `FieldError`, `aria-invalid` on inputs (bind nullable fields as `value={field.value ?? ''}`), `noValidate` on the form, and a form-level `role="alert"` message for errors that belong to no field.

**UI and design rules** (same as any web app here):
- **Tokens only** (`globals.css`, light + dark). Add `brand`, `success`, `warning`, `danger` and their `-soft` variants after `shadcn init`. No hex in components, and every screen works in both themes.
- **iconsax-react Bulk** for every icon (`className="size-4"`), never lucide. Icon buttons have an `aria-label`.
- **Look:** calm and dense, in the spirit of Linear: Inter + Geist Mono, hairline borders, ~10 px radius, one accent color.
- **States:** skeletons for loading (spinners only in buttons), an empty state on every list, an error state with Retry on every query, a `ConfirmDialog` for destructive actions.
- **Fit:** dialogs, sheets and popovers fit at 1280, 768 and 375 px with no sideways scroll (`max-h-[calc(100dvh-2rem)] overflow-y-auto`).
- **Dates:** never native date or time inputs. Use Popover + Calendar.
- **Accessibility (WCAG 2.2 AA):** labels, visible focus, keyboard paths, `prefers-reduced-motion`.
- **Microcopy:** calm, specific, no exclamation marks.
- **URL state** (filters, tabs, page) goes in nuqs. Zustand holds UI state only.

**Web tests:**
- Playwright runs against `next build && next start` with the API running on a seeded test database.
- One spec per feature, with role and label locators.
- An axe check on every page and overlay-fit checks at 1280, 768 and 375.
- One worker if auth rate limits are shared.

## 9. Docker and CI

**API image** (build from the repo root: `docker build -f apps/api/Dockerfile .`):
```dockerfile
# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# Keep only the api workspace and what it depends on (packages/shared)
FROM base AS prune
RUN npm install -g turbo@^2
COPY . .
RUN turbo prune api --docker

FROM base AS build
COPY --from=prune /app/out/json/ .
# --ignore-scripts: the root postinstall (iconsax patch) is web-only and its script isn't in the pruned tree
RUN npm ci --ignore-scripts
COPY --from=prune /app/out/full/ .
# Builds @repo/shared first, then the API (its build script runs prisma generate before nest build)
RUN npx turbo run build --filter=api...
RUN npm prune --omit=dev

FROM base AS runner
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/packages/shared ./packages/shared
COPY --from=build --chown=node:node /app/apps/api/package.json ./apps/api/package.json
COPY --from=build --chown=node:node /app/apps/api/dist ./apps/api/dist
COPY --from=build --chown=node:node /app/apps/api/prisma ./apps/api/prisma
COPY --from=build --chown=node:node /app/apps/api/prisma.config.ts ./apps/api/prisma.config.ts
USER node
WORKDIR /app/apps/api
EXPOSE 4000
# Safe with one API container; with several, run migrations as a one-off step
CMD ["sh", "-c", "npx --no-install prisma migrate deploy && exec node dist/main.js"]
```
- `prisma` stays a runtime dependency (not dev) so `migrate deploy` works in the image.

**Web image** (Next standalone in a monorepo):
```dockerfile
# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

FROM base AS prune
RUN npm install -g turbo@^2
COPY . .
RUN turbo prune web --docker

FROM base AS build
COPY --from=prune /app/out/json/ .
COPY scripts/patch-iconsax.mjs ./scripts/patch-iconsax.mjs
RUN npm ci
COPY --from=prune /app/out/full/ .
ARG API_URL=http://api:4000
ENV API_URL=$API_URL
RUN npx turbo run build --filter=web...

FROM base AS runner
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /app/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
```
- **Production:** run a reverse proxy (Traefik, Caddy or nginx) on one domain that sends `/api/*` to the API and everything else to the web app.
- **CI** (GitHub Actions):
  1. `npm ci`;
  2. `npx turbo run check-types lint test build`;
  3. API e2e with a `postgres:16` service, after `prisma migrate deploy`;
  4. Playwright;
  5. build and push both images (GHCR);
  6. deploy by SSH with `docker compose pull && docker compose up -d`.
- Turbo's cache makes unchanged packages instant.

## 10. Add a feature: checklist

1. `packages/shared/src/<feature>.ts`: Zod body, patch and query schemas, plus DTO types. Export them from `index.ts`.
2. Prisma model, then `npm run db:migrate -w api -- --name <feature>`. Read the SQL.
3. API: `modules/<feature>/` with the presenter, service (scoped, transactions, error helpers), controller (`{ schema }`, `@CurrentActor()`, `@Roles()` where needed) and module, registered in `AppModule`.
4. API tests: unit tests for pure logic, and `test/<feature>.e2e-spec.ts` covering 401, 400, 404 for another user's data, 409 and the happy path.
5. Web: `services/api/<feature>.ts`, then keys, then `hooks/<feature>.ts`, then `components/<feature>/*`, then a page under `app/(app)/…` and a nav entry.
6. Playwright spec with axe, plus a browser check in both themes at 1280, 768 and 375.
7. Definition of done (§0.4) from the root.
