import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { type BackExtra, type Db, type PartialAnswers, resolveAnswers } from '../src/answers';
import { isRootOnly, renderLayers, templatesDir } from '../src/engine/render';
import { appData, buildPlan, checkSteps, postSteps, renderPlan } from '../src/plan';
import { express, expressFlags, expressMigrationSet, expressPackageJson } from '../src/stacks/express';
import type { Ctx } from '../src/stacks/types';

const python = { bin: 'python3.12' };
const answers = (db: Db, backExtras: BackExtra[], more: PartialAnswers = {}) =>
  resolveAnswers({ name: 'shop', kind: 'backend', back: 'express', db, backExtras, ...more }, { cwd: '/w' });
const plan = (db: Db, backExtras: BackExtra[], more: PartialAnswers = {}) =>
  buildPlan(answers(db, backExtras, more), { python });
const files = (db: Db, backExtras: BackExtra[], more: PartialAnswers = {}) => renderPlan(plan(db, backExtras, more));
const paths = (db: Db, backExtras: BackExtra[]) => [...files(db, backExtras).keys()].sort();
const text = (map: ReturnType<typeof files>, path: string) => String(map.get(path)!.data);
const ctxOf = (db: Db, backExtras: BackExtra[], more: PartialAnswers = {}) => plan(db, backExtras, more).apps[0]!.ctx;
type Pkg = { name: string; dependencies: Record<string, string>; devDependencies: Record<string, string>; scripts: Record<string, string> };

const BASE = [
  '.env',
  '.env.example',
  '.gitignore',
  '.oxlintrc.json',
  '.prettierignore',
  '.prettierrc',
  'README.md',
  'package.json',
  'src/app.spec.ts',
  'src/app.ts',
  'src/config/env.spec.ts',
  'src/config/env.ts',
  'src/contracts/api.ts',
  'src/contracts/index.ts',
  'src/lib/errors.ts',
  'src/lib/logger.ts',
  'src/lib/validate.spec.ts',
  'src/lib/validate.ts',
  'src/middleware/error-handler.spec.ts',
  'src/middleware/error-handler.ts',
  'src/modules/health/health.routes.ts',
  'src/routes.ts',
  'src/server.ts',
  'test/app.e2e-spec.ts',
  'test/app.ts',
  'tsconfig.build.json',
  'tsconfig.json',
  'vitest.config.e2e.ts',
  'vitest.config.ts',
];
const DB = [
  'prisma.config.ts',
  'prisma/migrations/migration_lock.toml',
  'prisma/schema.prisma',
  'src/lib/prisma.ts',
  'test/global-setup.ts',
];
const INIT = 'prisma/migrations/20261203000000_init/migration.sql';
const AUTH = [
  'src/auth/auth.ts',
  'src/auth/me.routes.ts',
  'src/auth/require-auth.spec.ts',
  'src/auth/require-auth.ts',
  'src/contracts/auth.ts',
  'src/lib/mail.ts',
  'test/auth.e2e-spec.ts',
];
const EXAMPLE = [
  'src/contracts/projects.ts',
  'src/modules/projects/project.presenter.spec.ts',
  'src/modules/projects/project.presenter.ts',
  'src/modules/projects/projects.routes.ts',
  'src/modules/projects/projects.service.ts',
  'test/projects.e2e-spec.ts',
];
const DOCKER = ['.dockerignore', 'Dockerfile', 'docker-compose.yml'];
const RATELIMIT = ['src/middleware/rate-limit.ts', 'test/rate-limit.e2e-spec.ts'];

const ALL_EXTRAS: BackExtra[] = ['example', 'auth', 'docker', 'ci', 'ratelimit'];

/** Every option combination of the stack standalone (db × extras that apply × pm). */
function* combos(): Generator<[Db, BackExtra[], 'npm' | 'pnpm']> {
  for (const db of ['postgres', 'sqlite', 'none'] as const) {
    const extras = db === 'none' ? (['docker', 'ci', 'ratelimit'] as BackExtra[]) : ALL_EXTRAS;
    for (let mask = 0; mask < 1 << extras.length; mask++) {
      const chosen = extras.filter((_, i) => mask & (1 << i));
      for (const pm of ['npm', 'pnpm'] as const) yield [db, chosen, pm];
    }
  }
}

describe('express stack: files', () => {
  it('no database, no extras → the base app only', () => {
    expect(paths('none', [])).toEqual(BASE);
  });

  it('postgres, no extras → base + Prisma with an empty migration history', () => {
    expect(paths('postgres', [])).toEqual([...BASE, ...DB].sort());
  });

  it('postgres, every extra → everything', () => {
    expect(paths('postgres', ALL_EXTRAS)).toEqual(
      [...BASE, ...DB, INIT, ...AUTH, ...EXAMPLE, ...DOCKER, ...RATELIMIT, '.github/workflows/ci.yml'].sort(),
    );
  });

  it('sqlite + example → the projects resource and its migration', () => {
    expect(paths('sqlite', ['example'])).toEqual([...BASE, ...DB, INIT, ...EXAMPLE].sort());
  });

  it('no database + rate limiting → the limiter without Prisma', () => {
    expect(paths('none', ['ratelimit'])).toEqual([...BASE, ...RATELIMIT].sort());
  });

  it('pnpm → pnpm-workspace.yaml with the allowed install scripts', () => {
    const out = files('sqlite', ['example'], { pm: 'pnpm' });
    expect(text(out, 'pnpm-workspace.yaml')).toContain('better-sqlite3: true');
    expect(files('none', [], { pm: 'pnpm' }).has('pnpm-workspace.yaml')).toBe(true);
    expect(files('none', []).has('pnpm-workspace.yaml')).toBe(false);
  });

  it('never leaves template syntax, blank-line runs, lucide or trailing spaces, in any combination', () => {
    for (const [db, extras, pm] of combos()) {
      for (const [path, file] of files(db, extras, { pm })) {
        const body = String(file.data);
        const where = `${db} ${extras.join(',')} ${pm}: ${path}`;
        expect(body, where).not.toMatch(/<%|%>/);
        expect(body, where).not.toMatch(/\n\n\n/);
        expect(body, where).not.toMatch(/[ \t]+\n/);
        expect(body, where).not.toContain('lucide');
        expect(body, where).not.toMatch(/undefined(?![,>);\]])/); // a missing Eta variable
        expect(body, where).not.toMatch(/@nestjs|Nest(?!ed)/);
        if (path !== '.env' && path !== '.env.example') expect(body.endsWith('\n'), where).toBe(true);
      }
    }
  });

  it('ships an initial migration for every schema the stack can render', () => {
    for (const [db, extras] of combos()) {
      if (db === 'none') continue;
      const set = expressMigrationSet(expressFlags(ctxOf(db, extras)));
      const dir = join(templatesDir(), 'express', 'migrations', set, 'prisma', 'migrations');
      expect(existsSync(join(dir, 'migration_lock.toml')), set).toBe(true);
      const hasModels = extras.includes('auth') || extras.includes('example');
      expect(existsSync(join(dir, '20261203000000_init', 'migration.sql')), set).toBe(hasModels);
    }
  });
});

describe('express stack: contents', () => {
  it('database-specific code: adapter, provider, Postgres-only column types', () => {
    const pg = files('postgres', ['example', 'auth']);
    expect(text(pg, 'src/lib/prisma.ts')).toContain('PrismaPg');
    expect(text(pg, 'prisma/schema.prisma')).toContain('provider = "postgresql"');
    expect(text(pg, 'prisma/schema.prisma')).toContain('@db.Uuid');
    expect(text(pg, 'src/auth/auth.ts')).toContain("provider: 'postgresql'");
    expect(text(pg, 'src/modules/projects/projects.service.ts')).toContain("mode: 'insensitive'");

    const lite = files('sqlite', ['example', 'auth']);
    expect(text(lite, 'src/lib/prisma.ts')).toContain('PrismaBetterSqlite3');
    expect(text(lite, 'prisma/schema.prisma')).toContain('provider = "sqlite"');
    expect(text(lite, 'prisma/schema.prisma')).not.toContain('@db.');
    expect(text(lite, 'src/modules/projects/projects.service.ts')).not.toContain('mode:');
    expect(text(lite, '.gitignore')).toContain('*.db');
  });

  it('example without auth: unscoped CRUD; with auth: scoped by owner, behind requireAuth', () => {
    const plain = files('postgres', ['example']);
    expect(text(plain, 'src/modules/projects/projects.service.ts')).not.toContain('Actor');
    expect(text(plain, 'src/routes.ts')).toContain("router.use('/projects', projectsRouter(");
    const auth = files('postgres', ['example', 'auth']);
    expect(text(auth, 'src/modules/projects/projects.service.ts')).toContain('ownerId: actor.userId');
    expect(text(auth, 'src/modules/projects/projects.routes.ts')).toContain('currentActor(res), ');
    expect(text(auth, 'src/routes.ts')).toContain("router.use('/projects', requireAuth(auth), projectsRouter(");
  });

  it('auth: Better Auth mounted before express.json(); rate limit before both', () => {
    expect(text(files('postgres', ['example']), 'src/app.ts')).not.toContain('toNodeHandler');
    const app = text(files('postgres', ['auth', 'ratelimit']), 'src/app.ts');
    const limiter = app.indexOf("app.use('/api', rateLimiter(");
    const auth = app.indexOf("app.all('/api/auth/*splat', toNodeHandler(auth))");
    const json = app.indexOf('app.use(express.json(');
    expect(limiter).toBeGreaterThan(0);
    expect(auth).toBeGreaterThan(limiter);
    expect(json).toBeGreaterThan(auth);
  });

  it('.env has real values and secrets, .env.example placeholders', () => {
    const out = files('postgres', ['auth', 'ratelimit']);
    const env = text(out, '.env');
    expect(env).toContain('DATABASE_URL=postgresql://postgres:postgres@localhost:5432/shop\n');
    expect(env).toMatch(/BETTER_AUTH_SECRET=[A-Za-z0-9_-]{43}\n/);
    expect(env).toContain('RATE_LIMIT_PER_MINUTE=100');
    expect(env).toContain('PORT=4000');
    expect(text(out, '.env.example')).toContain('BETTER_AUTH_SECRET=change-me');
    expect(text(files('sqlite', []), '.env')).toContain('DATABASE_URL=file:./dev.db\n');
    expect(text(files('none', []), '.env')).not.toContain('DATABASE_URL');
  });

  it('README and next steps speak the chosen package manager', () => {
    const out = files('postgres', ['docker'], { pm: 'pnpm' });
    expect(text(out, 'README.md')).toContain('pnpm db:migrate --name add-something');
    expect(text(out, 'README.md')).not.toContain('npm run');
    expect(express.nextSteps(ctxOf('postgres', ['docker']))).toContain('docker compose up -d db   (PostgreSQL on localhost:5432)');
  });
});

describe('express stack: env, compose and next steps match what is generated', () => {
  it('.env.example lists COOKIE_SECURE (commented) with auth', () => {
    expect(text(files('postgres', ['auth']), '.env.example')).toMatch(/# Secure \(HTTPS-only\) auth cookies.*\n# COOKIE_SECURE=true\n/);
    expect(text(files('postgres', ['auth']), '.env')).toContain('# COOKIE_SECURE=true\n');
    expect(text(files('postgres', []), '.env.example')).not.toContain('COOKIE_SECURE');
  });

  it('mentions the compose "db" service only when there is one', () => {
    expect(text(files('postgres', ['docker']), '.env')).toContain('the docker-compose.yml "db" service');
    expect(text(files('postgres', []), '.env')).not.toContain('docker-compose');
    expect(text(files('postgres', ['docker']), 'docker-compose.yml')).toContain('docker compose up -d db');
    for (const db of ['sqlite', 'none'] as const) {
      const compose = text(files(db, ['docker']), 'docker-compose.yml');
      expect(compose).not.toContain('up -d db');
      expect(compose).toMatch(/^# docker compose up --build: the API on http:\/\/localhost:4000/);
    }
  });

  it('next steps run the e2e tests on their own database (without one, every suite would be skipped)', () => {
    const run = (db: Db) => express.nextSteps(ctxOf(db, [])).find((l) => l.includes('test:e2e'));
    expect(run('postgres')).toBe(
      'E2E_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/shop_test npm run test:e2e   (create that database first: README, "End-to-end tests")',
    );
    expect(run('sqlite')).toMatch(/^E2E_DATABASE_URL=file:\.\/e2e\.db npm run test:e2e/);
    expect(run('none')).toMatch(/^npm run test:e2e/);
    expect(text(files('postgres', []), 'vitest.config.e2e.ts')).toContain('E2E_DATABASE_URL is not set');
  });
});

describe('express stack: package.json', () => {
  it('pins exact versions and only the dependencies the options need', () => {
    const none = expressPackageJson(ctxOf('none', [])) as Pkg;
    expect(none.dependencies['express']).toMatch(/^5\.\d+\.\d+$/);
    expect(Object.keys(none.dependencies)).toEqual(['express', 'helmet', 'pino', 'pino-http', 'zod']);
    expect(none.scripts['postinstall']).toBeUndefined();
    expect(none.scripts['build']).toBe('tsc -p tsconfig.build.json');
    expect(none.scripts['dev']).toBe('tsx watch --env-file-if-exists=.env src/server.ts');

    const all = expressPackageJson(ctxOf('sqlite', ALL_EXTRAS)) as Pkg;
    expect(Object.keys(all.dependencies)).toEqual(
      expect.arrayContaining(['prisma', '@prisma/adapter-better-sqlite3', 'better-auth', 'resend', 'express-rate-limit']),
    );
    expect(Object.keys(all.dependencies)).not.toContain('pg');
    expect(all.scripts['postinstall']).toBe('prisma generate');
    expect(all.scripts['build']).toBe('prisma generate && tsc -p tsconfig.build.json');
    expect(all.scripts['db:drift']).toContain('--exit-code');
    for (const version of [...Object.values(all.dependencies), ...Object.values(all.devDependencies)]) {
      expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    }
  });
});

describe('express stack: steps', () => {
  it('SQLite creates dev.db after install; Postgres waits for the database', () => {
    expect(postSteps(plan('sqlite', [])).map((s) => s.args)).toEqual([['run', 'db:deploy']]);
    expect(postSteps(plan('postgres', []))).toEqual([]);
  });

  it('checks: tooling, then migrations and e2e against the given database', () => {
    const url = 'postgresql://user@localhost:5433/forge_mx_x';
    const steps = checkSteps(plan('postgres', ['example']), { databaseUrl: url });
    expect(steps.map((s) => s.args[1])).toEqual([
      'typecheck',
      'lint',
      'format:check',
      'test',
      'build',
      'db:deploy',
      'db:drift',
      'test:e2e',
    ]);
    expect(steps[5]!.env).toEqual({ DATABASE_URL: url });
    expect(steps[7]!.env).toEqual({ E2E_DATABASE_URL: url });
    const lite = checkSteps(plan('sqlite', []), { databaseUrl: '' });
    expect(lite[5]!.env).toBeUndefined();
    expect(lite[7]!.env).toEqual({ E2E_DATABASE_URL: 'file:./e2e.db' });
    expect(checkSteps(plan('none', []), { databaseUrl: '' }).at(-1)!.args).toEqual(['run', 'test:e2e']);
  });
});

describe('express stack: monorepo role api', () => {
  const apiCtx = (): Ctx => {
    const a = resolveAnswers(
      { name: 'shop', kind: 'fullstack', front: 'vite', back: 'express', db: 'postgres', backExtras: ALL_EXTRAS },
      { cwd: '/w' },
    );
    return buildPlan(a, { python }).apps[0]!.ctx;
  };

  it('imports the contracts from @<name>/shared and leaves root files to the workspace', () => {
    const ctx = apiCtx();
    expect(ctx.role).toBe('api');
    const out = renderLayers({ layers: express.layers(ctx), data: appData({ stack: express, ctx }), slug: 'shop', skip: isRootOnly });
    const list = [...out.keys()];
    expect(list.filter((p) => p.startsWith('src/contracts/'))).toEqual([]);
    expect(list).not.toContain('.gitignore');
    expect(list).not.toContain('docker-compose.yml');
    expect(list).toContain('Dockerfile');
    expect(String(out.get('src/modules/projects/projects.routes.ts')!.data)).toContain("from '@shop/shared'");
    expect(String(out.get('src/lib/errors.ts')!.data)).toContain("from '@shop/shared'");
    expect(String(out.get('Dockerfile')!.data)).toContain('turbo prune @shop/api --docker');
    const pkg = expressPackageJson(ctx) as Pkg;
    expect(pkg.name).toBe('@shop/api');
    expect(pkg.dependencies['@shop/shared']).toBe('*');
    expect(express.nextSteps(ctx)[0]).toBe('cd apps/api');
  });
});
