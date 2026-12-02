/**
 * NestJS API (docs/STACKS.md "nest"). Owner: the nest stack.
 *
 * Source of conventions: the API half of docs/skills/nestjs-nextjs-turborepo.md (§1, §2, §5–§7, §9–§10):
 * Nest 12 (ESM, nodenext, `.js` imports), Zod-validated env, global prefix /api, nestjs-pino, a uniform
 * error filter, Zod bodies through StandardSchemaValidationPipe, Prisma 7 (`prisma-client` generator +
 * driver adapter), Better Auth mounted by @thallesp/nestjs-better-auth with a global AppAuthGuard,
 * Swagger outside production, Vitest unit tests + supertest e2e, oxlint, Prettier.
 *
 * Layers, in order (later files win):
 *   nest/base                   the app: config, logger, filter, pipe, health, contracts, tests, tooling
 *   nest/db                     Prisma (postgres or sqlite): config, schema, PrismaService, e2e global setup
 *   nest/migrations/<db>-<set>  the initial migration for that schema (written and verified at forge build time)
 *   nest/auth                   Better Auth: auth instance, guard, decorators, /api/me, mail service
 *   nest/example                the projects resource end to end (contracts, service, controller, tests)
 *   nest/ratelimit              @nestjs/throttler: global guard + its e2e test
 *   nest/docker                 Dockerfile, .dockerignore, docker-compose.yml
 *   nest/ci                     .github/workflows/ci.yml
 *
 * Monorepo (role 'api'): the contracts (src/contracts/*) are not written; the code imports them from
 * `@<name>/shared` instead (packages/shared, written by the monorepo), and the Dockerfile builds from the
 * workspace root with `turbo prune`.
 */
import { secret } from '../engine/env';
import { pmInstall, pmRun, runCommand, toJson } from './shared';
import type { Ctx, EnvVar, Stack, Step } from './types';
import { engineVersions, nestVersions as v, pick } from '../versions';

export type NestFlags = {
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

export function nestFlags(ctx: Ctx): NestFlags {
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

/** "my-cool_app" → "My cool app" (Swagger title, mail sender). */
export function titleFromName(name: string): string {
  const text = name.split(/[-_.]+/).filter(Boolean).join(' ') || name;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * A TypeScript line ending in a string literal, `<indent><lead> '<value>'<end>`, broken after `lead` the way
 * Prettier does when it passes 120 columns (the value holds the project name, of any length).
 */
export function tsLine(indent: string, lead: string, value: string, end: string): string {
  const literal = `'${value}'`;
  const line = `${indent}${lead} ${literal}${end}`;
  return line.length <= 120 ? line : `${indent}${lead}\n${indent}  ${literal}${end}`;
}

/** An import on one line, or one specifier per line past 120 columns (as Prettier writes it). */
export function importLine(specifiers: string[], from: string, typeOnly = false): string {
  const keyword = typeOnly ? 'import type' : 'import';
  const line = `${keyword} { ${specifiers.join(', ')} } from '${from}';`;
  if (line.length <= 120 || specifiers.length === 1) return line; // Prettier never breaks a single specifier
  return `${keyword} {\n${specifiers.map((s) => `  ${s},`).join('\n')}\n} from '${from}';`;
}

/** Which shipped migration matches the schema: models present (auth tables, projects). */
export function migrationSet(f: NestFlags): string {
  if (!f.db) return '';
  const db = f.pg ? 'postgres' : 'sqlite';
  const parts = [f.auth && 'auth', f.example && 'example'].filter(Boolean);
  return `${db}-${parts.length ? parts.join('-') : 'empty'}`;
}

/** Default DATABASE_URL in .env: the Compose service for Postgres, a file in the app for SQLite. */
export function defaultDatabaseUrl(ctx: Ctx): string {
  if (ctx.answers.db === 'postgres') return `postgresql://postgres:postgres@localhost:5432/${ctx.answers.name}`;
  if (ctx.answers.db === 'sqlite') return 'file:./dev.db';
  return '';
}

export function nestPackageJson(ctx: Ctx): Record<string, unknown> {
  const f = nestFlags(ctx);
  const deps: (keyof typeof v)[] = [
    '@nestjs/common',
    '@nestjs/core',
    '@nestjs/platform-express',
    '@nestjs/config',
    '@nestjs/swagger',
    'nestjs-pino',
    'pino',
    'pino-http',
    'reflect-metadata',
    'rxjs',
    'zod',
  ];
  const dev: (keyof typeof v)[] = [
    '@nestjs/cli',
    '@nestjs/schematics',
    '@nestjs/testing',
    '@types/express',
    '@types/node',
    '@types/supertest',
    'oxlint',
    'pino-pretty',
    'prettier',
    'supertest',
    'typescript',
    'vitest',
  ];
  // prisma stays a runtime dependency: the Docker image runs `prisma migrate deploy` (skill §9).
  if (f.db) deps.push('prisma', '@prisma/client', 'dotenv');
  if (f.pg) {
    deps.push('@prisma/adapter-pg', 'pg');
    dev.push('@types/pg');
  }
  if (f.sqlite) deps.push('@prisma/adapter-better-sqlite3');
  if (f.auth) {
    deps.push('better-auth', '@thallesp/nestjs-better-auth', 'cookie-parser', 'resend');
    dev.push('@types/cookie-parser');
  }
  if (f.ratelimit) deps.push('@nestjs/throttler');

  const scripts: Record<string, string> = {
    dev: 'nest start --watch',
    build: f.db ? 'prisma generate && nest build' : 'nest build',
    start: 'node dist/main.js',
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
  if (f.shared) {
    const sharedName = `@${ctx.answers.name}/shared`;
    dependencies[sharedName] = ctx.pm === 'pnpm' ? 'workspace:*' : '*';
  }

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

/** Import specifier of the contracts from a file `depth` folders below src/ (standalone), or the shared package. */
function contractsFrom(ctx: Ctx, f: NestFlags) {
  return (relToSrc: string) => (f.shared ? `@${ctx.answers.name}/shared` : `${relToSrc}/contracts/index.js`);
}

export const nest: Stack = {
  id: 'nest',
  label: 'NestJS',
  language: 'ts',

  layers(ctx) {
    const f = nestFlags(ctx);
    const layers = ['nest/base'];
    if (f.db) layers.push('nest/db', `nest/migrations/${migrationSet(f)}`);
    if (f.auth) layers.push('nest/auth');
    if (f.example) layers.push('nest/example');
    if (f.ratelimit) layers.push('nest/ratelimit');
    if (f.docker) layers.push('nest/docker');
    if (f.ci) layers.push('nest/ci');
    return layers;
  },

  vars(ctx) {
    const f = nestFlags(ctx);
    return {
      ...f,
      title: titleFromName(ctx.answers.name),
      slug: ctx.answers.name,
      port: ctx.ports.api,
      webPort: ctx.ports.web,
      databaseUrl: defaultDatabaseUrl(ctx),
      provider: f.pg ? 'postgresql' : 'sqlite',
      sharedName: `@${ctx.answers.name}/shared`,
      contracts: contractsFrom(ctx, f),
      /** `import { a, type B } from '<contracts>';` from a file at `relToSrc` (e.g. '../..'). */
      importContracts: (relToSrc: string, specifiers: string[], typeOnly = false) =>
        importLine(specifiers, contractsFrom(ctx, f)(relToSrc), typeOnly),
      packageJson: toJson(nestPackageJson(ctx)),
      pnpmVersion: v.pnpm,
      run: (script: string) => runCommand(ctx.pm, script),
      /** `npm run db:migrate -- --name x` / `pnpm db:migrate --name x` */
      runArgs: (script: string, args: string) =>
        ctx.pm === 'npm' ? `npm run ${script} -- ${args}` : `pnpm ${script} ${args}`,
      tsLine,
    };
  },

  env(ctx): EnvVar[] {
    const f = nestFlags(ctx);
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
    vars.push({ key: 'NODE_ENV', value: 'development', example: 'development' });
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
      vars.push({ key: 'MAIL_FROM', value: `${titleFromName(ctx.answers.name)} <no-reply@example.com>`, example: 'App <no-reply@example.com>' });
    }
    if (f.ratelimit) {
      vars.push({
        key: 'RATE_LIMIT_PER_MINUTE',
        value: '100',
        example: '100',
        comment: 'Requests per minute and per client IP on every API route (429 above it).',
      });
    }
    return vars;
  },

  install: (ctx) => [pmInstall(ctx)],

  post(ctx) {
    // `prisma generate` already ran as the postinstall script. SQLite: create dev.db with the migrations.
    return nestFlags(ctx).sqlite ? [pmRun(ctx, 'db:deploy', 'Create the SQLite database')] : [];
  },

  checks(ctx, { databaseUrl }) {
    const f = nestFlags(ctx);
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
      const e2e = databaseUrl || 'file:./e2e.db';
      steps.push(pmRun(ctx, 'test:e2e', 'E2E tests', { E2E_DATABASE_URL: e2e }));
    } else {
      steps.push(pmRun(ctx, 'test:e2e', 'E2E tests'));
    }
    return steps;
  },

  nextSteps(ctx) {
    const f = nestFlags(ctx);
    const run = (s: string) => runCommand(ctx.pm, s);
    const lines: string[] = [];
    if (f.pg) {
      lines.push(
        f.docker
          ? 'docker compose up -d db   (PostgreSQL on localhost:5432)'
          : 'Start PostgreSQL and check DATABASE_URL in .env',
      );
      lines.push(`${run('db:deploy')}   (apply the migrations)`);
    }
    lines.push(`${run('dev')}  → http://localhost:${ctx.ports.api}/api/health`);
    lines.push(`API docs (Swagger): http://localhost:${ctx.ports.api}/api/docs`);
    lines.push(`${run('test')} · ${run('lint')} · ${run('typecheck')} · ${run('build')}`);
    if (!f.db) lines.push(`${run('test:e2e')}   (end-to-end tests over HTTP)`);
    else if (f.pg) {
      const e2e = `postgresql://postgres:postgres@localhost:5432/${ctx.answers.name}_test`;
      lines.push(`E2E_DATABASE_URL=${e2e} ${run('test:e2e')}   (create that database first: README, "End-to-end tests")`);
    } else lines.push(`E2E_DATABASE_URL=file:./e2e.db ${run('test:e2e')}   (end-to-end tests on their own SQLite file)`);
    return lines;
  },
};
