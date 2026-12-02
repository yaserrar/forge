/**
 * Next.js full stack: one Next.js 16 app is both the API (Route Handlers under src/app/api) and the UI
 * (docs/STACKS.md "next-fullstack"). Owner: the next-fullstack stack. Source of conventions:
 * docs/skills/nextjs-fullstack.md (copied, then made conditional).
 *
 * Layers, in order (later files win):
 *   next-fullstack/base            the app: env validation, route() wrapper, errors, logger, health, home page,
 *                                  theme, SEO files, API client, plain ui primitives (button, card, skeleton)
 *   next-fullstack/inputs          plain input/label/textarea/field (auth or example: there is a form)
 *   next-fullstack/db              Prisma 7 (prisma.config.ts, schema, client with the pg or SQLite adapter)
 *   next-fullstack/migrations/<db>-<models>   the initial migration for exactly these models (verified)
 *   next-fullstack/app             the /app area (layout + page) when there is auth or the example
 *   next-fullstack/auth            Better Auth: server config, session helpers, proxy, sign-in/up screens
 *   next-fullstack/example         projects resource end to end: schema → service → routes → hooks → UI
 *   next-fullstack/ratelimit       in-memory fixed-window limiter: route() applies RATE_LIMIT_PER_MINUTE per IP
 *   next-fullstack/query           TanStack Query client + keys
 *   next-fullstack/forms           react-hook-form helpers (applyServerErrors)
 *   next-fullstack/shadcn          shadcn/ui (radix-vega) button/card/skeleton/sonner: same imports as plain
 *   next-fullstack/shadcn-inputs   shadcn input/label/textarea/field/separator
 *   next-fullstack/shadcn-example  shadcn dialog + alert-dialog (create/edit/delete projects)
 *   next-fullstack/icons           iconsax-react + src/components/icon.tsx (`<Icon as={Home} />`: Bulk defaults)
 *   next-fullstack/docker          Dockerfile, .dockerignore, docker-compose.yml
 *   next-fullstack/ci              GitHub Actions workflow
 */
import type { Db } from '../answers';
import { engineVersions, nextFullstackVersions as v, pick } from '../versions';
import { secret } from '../engine/env';
import { pmInstall, pmRun, runCommand, toJson } from './shared';
import type { Ctx, EnvVar, Stack, Step } from './types';

export type NextFullstackFlags = {
  db: Db;
  hasDb: boolean;
  postgres: boolean;
  sqlite: boolean;
  example: boolean;
  auth: boolean;
  docker: boolean;
  ci: boolean;
  ratelimit: boolean;
  query: boolean;
  shadcn: boolean;
  forms: boolean;
  icons: boolean;
  /** There is a signed-in / product area at /app (auth or the example). */
  app: boolean;
};

export function nextFullstackFlags(ctx: Ctx): NextFullstackFlags {
  const b = ctx.answers.backExtras;
  const f = ctx.answers.frontExtras;
  const db = ctx.answers.db;
  const hasDb = db !== 'none';
  const example = hasDb && b.includes('example');
  const auth = hasDb && b.includes('auth');
  return {
    db,
    hasDb,
    postgres: db === 'postgres',
    sqlite: db === 'sqlite',
    example,
    auth,
    docker: b.includes('docker'),
    ci: b.includes('ci'),
    ratelimit: b.includes('ratelimit'),
    query: f.includes('query'),
    shadcn: f.includes('shadcn'),
    forms: f.includes('forms'),
    icons: f.includes('icons'),
    app: example || auth,
  };
}

/** "my-cool_app" → "My cool app" (site name, page titles). */
export function siteTitle(name: string): string {
  const words = name.replace(/^@[^/]+\//, '').split(/[-_.]+/).filter(Boolean);
  const text = words.join(' ') || name;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** A Postgres database name from the project slug ("my-app" → "my_app"). */
export const dbName = (name: string) => name.replace(/^@[^/]+\//, '').replace(/[^a-z0-9_]/g, '_');

/** Default connection strings (they match the Compose `db` service, or a file next to package.json). */
export function databaseUrls(ctx: Ctx): { dev: string; test: string } | null {
  const db = ctx.answers.db;
  if (db === 'none') return null;
  if (db === 'sqlite') return { dev: 'file:./dev.db', test: 'file:./test.db' };
  const name = dbName(ctx.answers.name);
  return {
    dev: `postgresql://postgres:postgres@localhost:5432/${name}`,
    test: `postgresql://postgres:postgres@localhost:5432/${name}_test`,
  };
}

/** Which shipped initial migration applies: `<db>-<models>` (null: no models, so no migration). */
export function migrationLayer(f: NextFullstackFlags): string | null {
  if (!f.hasDb || (!f.auth && !f.example)) return null;
  const models = [f.auth && 'auth', f.example && 'example'].filter(Boolean).join('-');
  return `next-fullstack/migrations/${f.db}-${models}`;
}

export function nextFullstackPackageJson(ctx: Ctx): Record<string, unknown> {
  const f = nextFullstackFlags(ctx);
  type Pkg = keyof typeof v;
  const deps: Pkg[] = ['next', 'react', 'react-dom', 'server-only', 'zod', 'pino', 'next-themes', 'sonner'];
  const dev: Pkg[] = [
    'typescript',
    '@types/node',
    '@types/react',
    '@types/react-dom',
    'eslint',
    'eslint-config-next',
    'tailwindcss',
    '@tailwindcss/turbopack',
    'prettier',
    'prettier-plugin-tailwindcss',
    'vitest',
  ];
  if (f.hasDb) {
    deps.push('@prisma/client', 'dotenv', f.postgres ? '@prisma/adapter-pg' : '@prisma/adapter-better-sqlite3');
    dev.push('prisma');
  }
  if (f.auth) deps.push('better-auth');
  if (f.query) {
    deps.push('@tanstack/react-query');
    dev.push('@tanstack/react-query-devtools');
  }
  if (f.shadcn) {
    deps.push('radix-ui', 'class-variance-authority', 'clsx', 'tailwind-merge');
    dev.push('tw-animate-css');
  }
  if (f.forms) deps.push('react-hook-form', '@hookform/resolvers');
  if (f.icons) deps.push('iconsax-react');

  const scripts: Record<string, string> = {
    dev: `next dev --port ${ctx.ports.web}`,
    build: 'next build',
    start: `next start --port ${ctx.ports.web}`,
    lint: 'eslint --max-warnings 0',
    typecheck: 'next typegen && tsc --noEmit',
    format: 'prettier --write .',
    'format:check': 'prettier --check .',
    test: 'vitest run',
    'test:watch': 'vitest',
  };
  if (f.hasDb) {
    scripts['db:migrate'] = 'prisma migrate dev';
    scripts['db:deploy'] = 'prisma migrate deploy';
    scripts['db:generate'] = 'prisma generate';
    scripts['db:studio'] = 'prisma studio';
    scripts.postinstall = 'prisma generate';
  }

  return {
    name: ctx.name,
    version: '0.1.0',
    private: true,
    scripts,
    dependencies: pick(v, deps),
    devDependencies: pick(v, dev),
    engines: { node: engineVersions.node },
  };
}

/**
 * pnpm (10+) runs dependency install scripts only when pnpm-workspace.yaml allows them: Prisma downloads its
 * schema engine, better-sqlite3 builds or downloads its native binding. The others are optional (sharp ships
 * prebuilt binaries, unrs-resolver too) and are listed as `false` so pnpm doesn't ask.
 */
export function pnpmBuilds(f: NextFullstackFlags): [string, boolean][] {
  const builds: [string, boolean][] = [
    ['sharp', false],
    ['unrs-resolver', false],
  ];
  if (f.hasDb) builds.push(['@prisma/engines', true], ['prisma', true]);
  if (f.sqlite) builds.push(['better-sqlite3', true]);
  return builds.sort(([a], [b]) => a.localeCompare(b));
}

export const nextFullstack: Stack = {
  id: 'next-fullstack',
  label: 'Next.js full stack',
  language: 'ts',

  layers(ctx) {
    const f = nextFullstackFlags(ctx);
    const layers = ['next-fullstack/base'];
    if (f.app) layers.push('next-fullstack/inputs');
    if (f.hasDb) layers.push('next-fullstack/db');
    const migration = migrationLayer(f);
    if (migration) layers.push(migration);
    if (f.app) layers.push('next-fullstack/app');
    if (f.auth) layers.push('next-fullstack/auth');
    if (f.example) layers.push('next-fullstack/example');
    if (f.ratelimit) layers.push('next-fullstack/ratelimit');
    if (f.query) layers.push('next-fullstack/query');
    if (f.forms) layers.push('next-fullstack/forms');
    if (f.shadcn) layers.push('next-fullstack/shadcn');
    if (f.shadcn && f.app) layers.push('next-fullstack/shadcn-inputs');
    if (f.shadcn && f.example) layers.push('next-fullstack/shadcn-example');
    if (f.icons) layers.push('next-fullstack/icons');
    if (f.docker) layers.push('next-fullstack/docker');
    if (f.ci) layers.push('next-fullstack/ci');
    return layers;
  },

  vars(ctx) {
    const f = nextFullstackFlags(ctx);
    const urls = databaseUrls(ctx);
    return {
      ...f,
      title: siteTitle(ctx.answers.name),
      dbName: dbName(ctx.answers.name),
      databaseUrl: urls?.dev ?? '',
      testDatabaseUrl: urls?.test ?? '',
      /** Tests that need a database (service and auth tests). */
      dbTests: f.example || f.auth,
      port: ctx.ports.web,
      packageJson: toJson(nextFullstackPackageJson(ctx)),
      pnpmBuilds: pnpmBuilds(f),
      pnpmVersion: v.pnpm,
      run: (script: string) => runCommand(ctx.pm, script),
      exec: (bin: string) => (ctx.pm === 'npm' ? `npx ${bin}` : `pnpm exec ${bin}`),
      /** Shell lines with their comments aligned: `cmds([['npm run dev', 'http://…']])`. */
      cmds: (rows: [string, string][]) => {
        const width = Math.max(...rows.map(([cmd]) => cmd.length)) + 2;
        return rows.map(([cmd, note]) => `${cmd.padEnd(width)}# ${note}`).join('\n');
      },
      /** "Create a migration" as a person types it: `npm run db:migrate -- --name x` / `pnpm db:migrate --name x`. */
      migrate: (name: string) => `${runCommand(ctx.pm, 'db:migrate')}${ctx.pm === 'npm' ? ' --' : ''} --name ${name}`,
    };
  },

  env(ctx): EnvVar[] {
    const f = nextFullstackFlags(ctx);
    const urls = databaseUrls(ctx);
    const appUrl = `http://localhost:${ctx.ports.web}`;
    const vars: EnvVar[] = [
      { key: 'APP_URL', value: appUrl, example: appUrl, comment: 'Public URL of the app (metadata, sitemap, auth callbacks)' },
    ];
    if (urls) {
      vars.push({
        key: 'DATABASE_URL',
        value: urls.dev,
        example: urls.dev,
        comment: f.sqlite
          ? 'SQLite file, relative to the project folder'
          : f.docker
            ? 'PostgreSQL (docker compose up -d db starts one with these credentials)'
            : 'PostgreSQL connection string',
      });
      if (f.example || f.auth) {
        vars.push({
          key: 'TEST_DATABASE_URL',
          value: urls.test,
          example: urls.test,
          comment: 'Used by the tests only (migrated before they run, emptied between tests)',
        });
      }
    }
    if (f.auth) {
      vars.push(
        {
          key: 'BETTER_AUTH_SECRET',
          value: secret(),
          example: '',
          comment: '32+ random characters: openssl rand -base64 32',
        },
        { key: 'ADMIN_EMAILS', value: '', example: '', comment: 'Comma-separated emails that become admins when they sign up' },
        { key: 'GOOGLE_CLIENT_ID', value: '', example: '', comment: 'Optional: Google sign-in (both values set → the button appears)' },
        { key: 'GOOGLE_CLIENT_SECRET', value: '', example: '' },
      );
    }
    if (f.ratelimit) {
      vars.push({
        key: 'RATE_LIMIT_PER_MINUTE',
        value: '100',
        example: '100',
        comment: 'Requests per minute and per client IP on every route() handler (429 above it). Run behind a proxy that sets X-Forwarded-For.',
      });
    }
    vars.push({ key: 'LOG_LEVEL', value: 'debug', example: 'debug', comment: 'pino level: debug, info, warn, error' });
    return vars;
  },

  install: (ctx) => [pmInstall(ctx)],

  post(ctx) {
    // SQLite: create dev.db with the shipped migration so `dev` works at once. Postgres may not be running
    // yet: next steps say how to start it and migrate.
    return nextFullstackFlags(ctx).sqlite ? [pmRun(ctx, 'db:deploy', 'Create the SQLite database (prisma migrate deploy)')] : [];
  },

  checks(ctx, { databaseUrl }) {
    const f = nextFullstackFlags(ctx);
    const dbEnv = databaseUrl ? { DATABASE_URL: databaseUrl } : undefined;
    const steps: Step[] = [
      pmRun(ctx, 'typecheck', 'Typecheck'),
      pmRun(ctx, 'lint', 'Lint'),
      pmRun(ctx, 'format:check', 'Format check'),
    ];
    if (f.hasDb) {
      steps.push(pmRun(ctx, 'db:deploy', 'Migrate (prisma migrate deploy)', dbEnv), {
        title: 'No drift (prisma migrate diff)',
        cmd: ctx.pm === 'npm' ? 'npx' : 'pnpm',
        args: [
          ...(ctx.pm === 'npm' ? [] : ['exec']),
          'prisma',
          'migrate',
          'diff',
          '--from-config-datasource',
          '--to-schema',
          'prisma/schema.prisma',
          '--exit-code',
        ],
        cwd: ctx.dir,
        ...(dbEnv ? { env: dbEnv } : {}),
      });
    }
    steps.push(pmRun(ctx, 'test', 'Tests', databaseUrl && (f.example || f.auth) ? { TEST_DATABASE_URL: databaseUrl } : undefined));
    steps.push(pmRun(ctx, 'build', 'Build (next build)'));
    return steps;
  },

  nextSteps(ctx) {
    const f = nextFullstackFlags(ctx);
    const run = (s: string) => runCommand(ctx.pm, s);
    const lines: string[] = [];
    if (f.postgres) {
      lines.push(
        f.docker
          ? 'docker compose up -d db  → PostgreSQL on localhost:5432 (or point DATABASE_URL in .env at yours)'
          : 'Start PostgreSQL and point DATABASE_URL (.env) at it',
        `${run('db:deploy')}  → create the database if needed and apply the migrations`,
      );
    }
    lines.push(`${run('dev')}  → http://localhost:${ctx.ports.web}`);
    if (f.auth) lines.push(`Create an account at http://localhost:${ctx.ports.web}/sign-up`);
    else if (f.example) lines.push(`Projects at http://localhost:${ctx.ports.web}/app`);
    lines.push(`${run('test')} · ${run('lint')} · ${run('typecheck')} · ${run('build')}`);
    return lines;
  },
};
