/**
 * Express backend (docs/STACKS.md "express"). Owner: the express stack.
 *
 * No skill of its own: it mirrors the API conventions of docs/skills/nestjs-nextjs-turborepo.md (Zod-validated
 * env, everything under /api, pino request logs with x-request-id, one error shape `{ statusCode, message,
 * code?, issues? }`, Zod contracts, Prisma 7 with a driver adapter, Better Auth, Vitest + supertest, oxlint,
 * Prettier) and the security / API-contract rules of docs/skills/fastapi-backend.md §8, written the Express 5
 * way: an app factory with explicit dependencies, routers → services → Prisma, error-handling middleware.
 * Dev runs with tsx, the build is plain tsc (ESM, nodenext, `.js` imports).
 *
 * Layers, in order (later files win):
 *   express/base                   app factory, server, config, logger, errors, validation, health, tests, tooling
 *   express/db                     Prisma (postgres or sqlite): config, schema, client factory, e2e global setup
 *   express/migrations/<db>-<set>  the initial migration for that schema (written and verified at forge build time)
 *   express/auth                   Better Auth: auth instance, requireAuth / requireRole, GET /api/me, mailer
 *   express/example                the projects resource end to end (contracts, routes, service, tests)
 *   express/ratelimit              express-rate-limit on /api + its e2e test
 *   express/docker                 Dockerfile, .dockerignore, docker-compose.yml
 *   express/ci                     .github/workflows/ci.yml
 *
 * Monorepo (role 'api'): src/contracts/* is not written; the code imports the contracts from
 * `@<name>/shared` (packages/shared, written by the monorepo, same content as nest's contracts), and the
 * Dockerfile builds from the workspace root with `turbo prune`.
 */
import { secret } from '../engine/env';
import { engineVersions, expressVersions as v, pick } from '../versions';
import { importLine } from './nest';
import { pmInstall, pmRun, runCommand, toJson } from './shared';
import type { Ctx, EnvVar, Stack, Step } from './types';

export type ExpressFlags = {
  db: boolean;
  pg: boolean;
  sqlite: boolean;
  auth: boolean;
  example: boolean;
  docker: boolean;
  ci: boolean;
  ratelimit: boolean;
  /** Role 'api' in the monorepo: contracts come from `@<name>/shared`. */
  shared: boolean;
};

export function expressFlags(ctx: Ctx): ExpressFlags {
  const a = ctx.answers;
  const x = a.backExtras;
  const db = a.db !== 'none';
  return {
    db,
    pg: a.db === 'postgres',
    sqlite: a.db === 'sqlite',
    auth: db && x.includes('auth'),
    example: db && x.includes('example'),
    docker: x.includes('docker'),
    ci: x.includes('ci'),
    ratelimit: x.includes('ratelimit'),
    shared: ctx.role === 'api',
  };
}

/** "my-cool_app" → "My cool app" (Better Auth app name, mail sender). */
function titleFromName(name: string): string {
  const text = name.split(/[-_.]+/).filter(Boolean).join(' ') || name;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Which shipped migration matches the schema: models present (auth tables, projects). */
export function expressMigrationSet(f: ExpressFlags): string {
  if (!f.db) return '';
  const db = f.pg ? 'postgres' : 'sqlite';
  const parts = [f.auth && 'auth', f.example && 'example'].filter(Boolean);
  return `${db}-${parts.length ? parts.join('-') : 'empty'}`;
}

/** Default DATABASE_URL in .env: the Compose service for Postgres, a file in the app for SQLite. */
function defaultDatabaseUrl(ctx: Ctx): string {
  if (ctx.answers.db === 'postgres') return `postgresql://postgres:postgres@localhost:5432/${ctx.answers.name}`;
  if (ctx.answers.db === 'sqlite') return 'file:./dev.db';
  return '';
}

export function expressPackageJson(ctx: Ctx): Record<string, unknown> {
  const f = expressFlags(ctx);
  const deps: (keyof typeof v)[] = ['express', 'helmet', 'pino', 'pino-http', 'zod'];
  const dev: (keyof typeof v)[] = [
    '@types/express',
    '@types/node',
    '@types/supertest',
    'oxlint',
    'pino-pretty',
    'prettier',
    'supertest',
    'tsx',
    'typescript',
    'vitest',
  ];
  // prisma stays a runtime dependency: the Docker image runs `prisma migrate deploy`.
  if (f.db) deps.push('prisma', '@prisma/client', 'dotenv');
  if (f.pg) {
    deps.push('@prisma/adapter-pg', 'pg');
    dev.push('@types/pg');
  }
  if (f.sqlite) deps.push('@prisma/adapter-better-sqlite3');
  if (f.auth) deps.push('better-auth', 'resend');
  if (f.ratelimit) deps.push('express-rate-limit');

  const build = 'tsc -p tsconfig.build.json';
  const scripts: Record<string, string> = {
    dev: 'tsx watch --env-file-if-exists=.env src/server.ts',
    build: f.db ? `prisma generate && ${build}` : build,
    start: 'node --env-file-if-exists=.env dist/server.js',
    typecheck: 'tsc --noEmit',
    lint: 'oxlint --max-warnings 0 src test',
    format: 'prettier --write .',
    'format:check': 'prettier --check .',
    test: 'vitest run',
    'test:watch': 'vitest',
    'test:e2e': 'vitest run --config vitest.config.e2e.ts',
  };
  if (f.db) {
    Object.assign(scripts, {
      'db:migrate': 'prisma migrate dev',
      'db:deploy': 'prisma migrate deploy',
      'db:drift': 'prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code',
      'db:generate': 'prisma generate',
      'db:studio': 'prisma studio',
      postinstall: 'prisma generate',
    });
  }

  const dependencies = pick(v, deps);
  if (f.shared) dependencies[`@${ctx.answers.name}/shared`] = ctx.pm === 'pnpm' ? 'workspace:*' : '*';

  return {
    name: ctx.name,
    version: '0.1.0',
    private: true,
    type: 'module',
    scripts,
    dependencies: Object.fromEntries(Object.entries(dependencies).sort(([a], [b]) => a.localeCompare(b))),
    devDependencies: pick(v, dev),
    engines: { node: engineVersions.node },
  };
}

export const express: Stack = {
  id: 'express',
  label: 'Express',
  language: 'ts',

  layers(ctx) {
    const f = expressFlags(ctx);
    const layers = ['express/base'];
    if (f.db) layers.push('express/db', `express/migrations/${expressMigrationSet(f)}`);
    if (f.auth) layers.push('express/auth');
    if (f.example) layers.push('express/example');
    if (f.ratelimit) layers.push('express/ratelimit');
    if (f.docker) layers.push('express/docker');
    if (f.ci) layers.push('express/ci');
    return layers;
  },

  vars(ctx) {
    const f = expressFlags(ctx);
    const sharedName = `@${ctx.answers.name}/shared`;
    return {
      ...f,
      title: titleFromName(ctx.answers.name),
      slug: ctx.answers.name,
      port: ctx.ports.api,
      webPort: ctx.ports.web,
      databaseUrl: defaultDatabaseUrl(ctx),
      provider: f.pg ? 'postgresql' : 'sqlite',
      sharedName,
      /** Import specifier of the contracts, from a file whose path to src/ is `relToSrc`. */
      contracts: (relToSrc: string) => (f.shared ? sharedName : `${relToSrc}/contracts/index.js`),
      /** The same import, on one line or one specifier per line past 120 columns (Prettier's way): the shared
       *  package name holds the project name, of any length. */
      importContracts: (relToSrc: string, specifiers: string[], typeOnly = false) =>
        importLine(specifiers, f.shared ? sharedName : `${relToSrc}/contracts/index.js`, typeOnly),
      packageJson: toJson(expressPackageJson(ctx)),
      pnpmVersion: v.pnpm,
      run: (script: string) => runCommand(ctx.pm, script),
      /** `npm run db:migrate -- --name x` / `pnpm db:migrate --name x` */
      runArgs: (script: string, args: string) =>
        ctx.pm === 'npm' ? `npm run ${script} -- ${args}` : `pnpm ${script} ${args}`,
    };
  },

  env(ctx): EnvVar[] {
    const f = expressFlags(ctx);
    const vars: EnvVar[] = [];
    if (f.db) {
      const url = defaultDatabaseUrl(ctx);
      vars.push({
        key: 'DATABASE_URL',
        value: url,
        example: url,
        comment: f.pg
          ? f.docker
            ? 'PostgreSQL connection string (the docker-compose.yml "db" service uses these credentials).'
            : 'PostgreSQL connection string.'
          : 'SQLite database file, relative to this folder.',
      });
    }
    vars.push({ key: 'PORT', value: String(ctx.ports.api), example: String(ctx.ports.api), comment: 'HTTP port of the API.' });
    vars.push({ key: 'NODE_ENV', value: 'development', example: 'development', comment: 'development, test or production.' });
    vars.push({
      key: 'LOG_LEVEL',
      value: 'debug',
      example: 'debug',
      comment: 'pino level: trace, debug, info, warn, error, fatal or silent (default: debug, info in production).',
    });
    if (f.auth) {
      vars.push({
        key: 'WEB_URL',
        value: `http://localhost:${ctx.ports.web}`,
        example: `http://localhost:${ctx.ports.web}`,
        comment: 'Public origin of the web app: Better Auth builds cookies and links for it, and trusts it.',
      });
      vars.push({
        key: 'BETTER_AUTH_SECRET',
        value: secret(),
        example: 'change-me-to-a-random-string-of-32-characters-or-more',
        comment: 'Signs sessions. At least 32 characters: openssl rand -base64 32',
      });
      vars.push({
        key: 'COOKIE_SECURE',
        value: 'true',
        example: 'true',
        commented: true,
        comment: 'Secure (HTTPS-only) auth cookies. Unset: secure in production only. Set false to run production over plain HTTP.',
      });
      vars.push({
        key: 'RESEND_API_KEY',
        value: '',
        example: '',
        comment: 'Resend API key for emails (password reset). Empty: emails are written to the log instead.',
      });
      vars.push({
        key: 'MAIL_FROM',
        value: `${titleFromName(ctx.answers.name)} <no-reply@example.com>`,
        example: 'App <no-reply@example.com>',
      });
    }
    if (f.ratelimit) {
      vars.push({
        key: 'RATE_LIMIT_PER_MINUTE',
        value: '100',
        example: '100',
        comment: 'Requests per minute and per client IP on /api/* (429 above it).',
      });
    }
    return vars;
  },

  install: (ctx) => [pmInstall(ctx)],

  post(ctx) {
    // `prisma generate` already ran as the postinstall script. SQLite: create dev.db with the migrations.
    return expressFlags(ctx).sqlite ? [pmRun(ctx, 'db:deploy', 'Create the SQLite database')] : [];
  },

  checks(ctx, { databaseUrl }) {
    const f = expressFlags(ctx);
    const steps: Step[] = [
      pmRun(ctx, 'typecheck', 'Typecheck'),
      pmRun(ctx, 'lint', 'Lint'),
      pmRun(ctx, 'format:check', 'Format check'),
      pmRun(ctx, 'test', 'Tests'),
      pmRun(ctx, 'build', 'Build'),
    ];
    if (f.db) {
      // Postgres: the matrix database. SQLite: '' → the .env default (./dev.db).
      const env = databaseUrl ? { DATABASE_URL: databaseUrl } : undefined;
      steps.push(pmRun(ctx, 'db:deploy', 'Migrations (deploy)', env));
      steps.push(pmRun(ctx, 'db:drift', 'Migrations (no drift)', env));
      // e2e tests only run against a database named explicitly; their global setup migrates it.
      steps.push(pmRun(ctx, 'test:e2e', 'E2E tests', { E2E_DATABASE_URL: databaseUrl || 'file:./e2e.db' }));
    } else {
      steps.push(pmRun(ctx, 'test:e2e', 'E2E tests'));
    }
    return steps;
  },

  nextSteps(ctx) {
    const f = expressFlags(ctx);
    const run = (s: string) => runCommand(ctx.pm, s);
    const lines: string[] = [];
    if (ctx.dir !== '.') lines.push(`cd ${ctx.dir}`);
    if (f.pg) {
      lines.push(
        f.docker ? 'docker compose up -d db   (PostgreSQL on localhost:5432)' : 'Start PostgreSQL and check DATABASE_URL in .env',
      );
      lines.push(`${run('db:deploy')}   (apply the migrations)`);
    }
    lines.push(`${run('dev')}  → http://localhost:${ctx.ports.api}/api/health`);
    lines.push(`${run('test')} · ${run('lint')} · ${run('typecheck')} · ${run('build')}`);
    if (!f.db) lines.push(`${run('test:e2e')}   (end-to-end tests over HTTP)`);
    else if (f.pg) {
      const e2e = `postgresql://postgres:postgres@localhost:5432/${ctx.answers.name}_test`;
      lines.push(`E2E_DATABASE_URL=${e2e} ${run('test:e2e')}   (create that database first: README, "End-to-end tests")`);
    } else lines.push(`E2E_DATABASE_URL=file:./e2e.db ${run('test:e2e')}   (end-to-end tests on their own SQLite file)`);
    return lines;
  },
};
