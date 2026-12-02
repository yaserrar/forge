import { describe, expect, it } from 'vitest';
import { type BackExtra, type Db, type FrontExtra, resolveAnswers } from '../src/answers';
import { buildPlan, checkSteps, renderPlan } from '../src/plan';
import { migrationLayer, nextFullstack, nextFullstackFlags, nextFullstackPackageJson } from '../src/stacks/next-fullstack';
import type { Ctx } from '../src/stacks/types';

const python = { bin: 'python3.12' };
type Opts = { db?: Db; back?: BackExtra[]; front?: FrontExtra[]; pm?: 'npm' | 'pnpm' };
const answers = ({ db = 'postgres', back = [], front = [], pm = 'npm' }: Opts) =>
  resolveAnswers(
    { name: 'acme', kind: 'fullstack', front: 'next', back: 'next', db, backExtras: back, frontExtras: front, pm },
    { cwd: '/w' },
  );
const plan = (o: Opts) => buildPlan(answers(o), { python });
const files = (o: Opts) => renderPlan(plan(o));
const paths = (o: Opts) => [...files(o).keys()].sort();
const ctx = (o: Opts): Ctx => plan(o).apps[0]!.ctx;
const text = (o: Opts, path: string) => {
  const file = files(o).get(path);
  if (!file) throw new Error(`${path} was not generated`);
  return file.data.toString();
};

const ALL_BACK: BackExtra[] = ['example', 'auth', 'docker', 'ci', 'ratelimit'];
const ALL_FRONT: FrontExtra[] = ['query', 'shadcn', 'forms', 'icons'];

const BARE = [
  '.env',
  '.env.example',
  '.gitignore',
  '.prettierignore',
  '.prettierrc',
  'README.md',
  'eslint.config.mjs',
  'next.config.ts',
  'package.json',
  'src/app/api/health/route.ts',
  'src/app/globals.css',
  'src/app/icon.svg',
  'src/app/layout.tsx',
  'src/app/not-found.tsx',
  'src/app/opengraph-image.tsx',
  'src/app/page.tsx',
  'src/app/robots.ts',
  'src/app/sitemap.ts',
  'src/components/api-status.tsx',
  'src/components/layout/logo.tsx',
  'src/components/layout/providers.tsx',
  'src/components/layout/site-header.tsx',
  'src/components/layout/theme-toggle.tsx',
  'src/components/ui/button.tsx',
  'src/components/ui/card.tsx',
  'src/components/ui/skeleton.tsx',
  'src/components/ui/sonner.tsx',
  'src/constants/site.ts',
  'src/hooks/health.ts',
  'src/lib/utils.ts',
  'src/server/config/env.ts',
  'src/server/config/logger.ts',
  'src/server/http/errors.ts',
  'src/server/http/route.test.ts',
  'src/server/http/route.ts',
  'src/services/api/client.test.ts',
  'src/services/api/client.ts',
  'src/services/api/health.ts',
  'src/test/server-only-stub.ts',
  'src/types/health.ts',
  'tsconfig.json',
  'vitest.config.mts',
];

const MIGRATION = ['prisma/migrations/20261203000000_init/migration.sql', 'prisma/migrations/migration_lock.toml'];

describe('next-fullstack stack: files', () => {
  it('no database, no extras → the bare app', () => {
    expect(paths({ db: 'none' })).toEqual(BARE);
  });

  it('a database without models → Prisma set up, no migration, no db test helpers', () => {
    const p = paths({ db: 'postgres' });
    expect(p).toEqual(
      [...BARE, 'prisma.config.ts', 'prisma/schema.prisma', 'src/server/config/prisma.ts'].sort(),
    );
    expect(text({ db: 'postgres' }, 'prisma/schema.prisma')).toContain('Add your models here');
  });

  it('every extra (postgres) → the full app', () => {
    expect(paths({ back: ALL_BACK, front: ALL_FRONT })).toEqual(
      [
        ...BARE,
        ...MIGRATION,
        '.dockerignore',
        '.github/workflows/ci.yml',
        'Dockerfile',
        'components.json',
        'docker-compose.yml',
        'prisma.config.ts',
        'prisma/schema.prisma',
        'src/app/(app)/app/page.tsx',
        'src/app/(app)/layout.tsx',
        'src/app/(auth)/layout.tsx',
        'src/app/(auth)/sign-in/page.tsx',
        'src/app/(auth)/sign-up/page.tsx',
        'src/app/api/auth/[...all]/route.ts',
        'src/app/api/me/route.ts',
        'src/app/api/projects/[id]/route.ts',
        'src/app/api/projects/route.ts',
        'src/components/auth/sign-in-form.tsx',
        'src/components/auth/sign-up-form.tsx',
        'src/components/auth/user-nav.tsx',
        'src/components/icon.tsx',
        'src/components/projects/delete-project-button.tsx',
        'src/components/projects/project-form.tsx',
        'src/components/projects/project-list.tsx',
        'src/components/projects/projects-view.tsx',
        'src/components/shared/empty-state.tsx',
        'src/components/shared/error-state.tsx',
        'src/components/shared/page-header.tsx',
        'src/components/ui/alert-dialog.tsx',
        'src/components/ui/dialog.tsx',
        'src/components/ui/field.tsx',
        'src/components/ui/input.tsx',
        'src/components/ui/label.tsx',
        'src/components/ui/separator.tsx',
        'src/components/ui/textarea.tsx',
        'src/hooks/projects.ts',
        'src/lib/auth-client.ts',
        'src/lib/form-errors.test.ts',
        'src/lib/form-errors.ts',
        'src/lib/format.ts',
        'src/lib/query-client.ts',
        'src/lib/query-keys.ts',
        'src/lib/safe-next.test.ts',
        'src/lib/safe-next.ts',
        'src/proxy.ts',
        'src/schemas/auth.ts',
        'src/schemas/project.test.ts',
        'src/schemas/project.ts',
        'src/server/auth/auth.test.ts',
        'src/server/auth/auth.ts',
        'src/server/auth/session.ts',
        'src/server/config/prisma.ts',
        'src/server/http/rate-limit.test.ts',
        'src/server/http/rate-limit.ts',
        'src/server/modules/projects/projects.service.test.ts',
        'src/server/modules/projects/projects.service.ts',
        'src/server/presenters/project.presenter.test.ts',
        'src/server/presenters/project.presenter.ts',
        'src/services/api/projects.ts',
        'src/test/db.ts',
        'src/test/global-setup.ts',
        'src/types/project.ts',
      ].sort(),
    );
  });

  it('example without shadcn → plain inputs and an inline form, no dialogs, no components.json', () => {
    const p = paths({ back: ['example'], front: ['forms'] });
    expect(p).toContain('src/components/ui/input.tsx');
    expect(p).toContain('src/components/projects/project-form.tsx');
    expect(p).not.toContain('src/components/ui/dialog.tsx');
    expect(p).not.toContain('src/components/ui/alert-dialog.tsx');
    expect(p).not.toContain('components.json');
    expect(text({ back: ['example'], front: ['forms'] }, 'src/components/projects/project-form.tsx')).toContain(
      'useForm',
    );
    expect(text({ back: ['example'] }, 'src/components/projects/project-form.tsx')).not.toContain('react-hook-form');
  });

  it('pnpm → pnpm-workspace.yaml allows the native/engine builds', () => {
    const yaml = text({ db: 'sqlite', pm: 'pnpm' }, 'pnpm-workspace.yaml');
    expect(yaml).toContain("'@prisma/engines': true");
    expect(yaml).toContain('better-sqlite3: true');
    expect(paths({ db: 'sqlite' })).not.toContain('pnpm-workspace.yaml');
  });

  const COMBOS: Opts[] = [
    { db: 'none' },
    { db: 'none', back: ['docker', 'ci', 'ratelimit'], front: ALL_FRONT, pm: 'pnpm' },
    { db: 'postgres', back: ['example'] },
    { db: 'postgres', back: ['auth'], front: ['forms'] },
    { db: 'sqlite', back: ['example', 'auth', 'ratelimit'], front: ['shadcn', 'icons'] },
    { db: 'sqlite', back: ALL_BACK, front: ALL_FRONT, pm: 'pnpm' },
    { db: 'postgres', back: ALL_BACK, front: ALL_FRONT },
  ];

  it.each(COMBOS)('%j: no template syntax, no blank-line runs, no lucide, no native date inputs', (o) => {
    for (const [path, file] of files(o)) {
      const body = file.data.toString();
      expect(body, path).not.toMatch(/<%|%>/);
      expect(body, path).not.toMatch(/\n\n\n/);
      // READMEs may name lucide (the shadcn add → iconsax swap); code never imports it.
      if (!path.endsWith('.md')) expect(body, path).not.toMatch(/lucide-react|from 'lucide/);
      if (!path.endsWith('.md')) expect(body, path).not.toMatch(/type="(date|time)"/);
    }
  });

  it('icons are iconsax only, and only with the icons extra', () => {
    for (const [path, file] of files({ back: ALL_BACK, front: ['query', 'shadcn', 'forms'] })) {
      expect(file.data.toString(), path).not.toContain('iconsax');
    }
  });
});

describe('next-fullstack stack: database and migrations', () => {
  it('ships the initial migration of exactly the chosen models', () => {
    const flags = (o: Opts) => nextFullstackFlags(ctx(o));
    expect(migrationLayer(flags({ db: 'none' }))).toBeNull();
    expect(migrationLayer(flags({ db: 'postgres' }))).toBeNull();
    expect(migrationLayer(flags({ db: 'postgres', back: ['example'] }))).toBe('next-fullstack/migrations/postgres-example');
    expect(migrationLayer(flags({ db: 'sqlite', back: ['auth', 'example'] }))).toBe(
      'next-fullstack/migrations/sqlite-auth-example',
    );
    const sql = text({ db: 'postgres', back: ['auth', 'example'] }, MIGRATION[0]!);
    for (const table of ['users', 'sessions', 'accounts', 'verifications', 'projects']) {
      expect(sql).toContain(`CREATE TABLE "${table}"`);
    }
    expect(text({ db: 'sqlite', back: ['example'] }, MIGRATION[1]!)).toContain('provider = "sqlite"');
  });

  it('ratelimit: route() limits every API route per client IP (with or without the example)', () => {
    for (const back of [['ratelimit'], ['example', 'ratelimit'], ['example', 'auth', 'ratelimit']] as BackExtra[][]) {
      for (const db of ['postgres', 'none'] as Db[]) {
        if (db === 'none' && back.length > 1) continue;
        const route = text({ db, back }, 'src/server/http/route.ts');
        expect(route).toContain('rateLimit(`api:${clientIp(req)}`, env.RATE_LIMIT_PER_MINUTE);');
        expect(text({ db, back }, 'src/server/config/env.ts')).toContain('RATE_LIMIT_PER_MINUTE: z.coerce');
        expect(text({ db, back }, '.env.example')).toContain('RATE_LIMIT_PER_MINUTE=100\n');
        expect(text({ db, back }, 'src/server/http/route.test.ts')).toContain('a made-up X-Forwarded-For does not reset the budget');
      }
    }
    // The client IP is the last X-Forwarded-For hop (the proxy's), never the first (the client's)
    expect(text({ back: ['ratelimit'] }, 'src/server/http/rate-limit.ts')).toContain('hops.at(-1)');
    // A database without tests that use it: env.ts still needs DATABASE_URL in the unit tests
    expect(text({ db: 'postgres', back: ['ratelimit'] }, 'vitest.config.mts')).toContain(
      "DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/acme'",
    );
    expect(text({ back: ['docker', 'ratelimit'] }, 'docker-compose.yml')).toContain('RATE_LIMIT_PER_MINUTE: ${RATE_LIMIT_PER_MINUTE:-100}');
    expect(text({}, 'src/server/http/route.ts')).not.toContain('rateLimit');
  });

  it('.env has real values and a generated secret; .env.example has placeholders', () => {
    const o: Opts = { db: 'postgres', back: ['auth', 'example'] };
    const env = text(o, '.env');
    expect(env).toContain('DATABASE_URL=postgresql://postgres:postgres@localhost:5432/acme\n');
    expect(env).toContain('TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/acme_test\n');
    expect(env).toMatch(/BETTER_AUTH_SECRET=[\w-]{43}\n/);
    expect(text(o, '.env.example')).toContain('BETTER_AUTH_SECRET=\n');
    expect(text({ db: 'sqlite' }, '.env')).toContain('DATABASE_URL=file:./dev.db\n');
    expect(text({ db: 'none' }, '.env')).not.toContain('DATABASE_URL');
  });

  it('checks: migrate + no drift on the matrix database, tests on it too, then the build', () => {
    const steps = checkSteps(plan({ db: 'postgres', back: ['example'] }), { databaseUrl: 'postgresql://u@h:5433/db' });
    expect(steps.map((s) => s.title)).toEqual([
      'Typecheck',
      'Lint',
      'Format check',
      'Migrate (prisma migrate deploy)',
      'No drift (prisma migrate diff)',
      'Tests',
      'Build (next build)',
    ]);
    expect(steps[3]!.env).toEqual({ DATABASE_URL: 'postgresql://u@h:5433/db' });
    expect(steps[4]!.args).toEqual(
      expect.arrayContaining(['migrate', 'diff', '--from-config-datasource', '--exit-code']),
    );
    expect(steps[5]!.env).toEqual({ TEST_DATABASE_URL: 'postgresql://u@h:5433/db' });
    const bare = checkSteps(plan({ db: 'none' }), { databaseUrl: '' });
    expect(bare.map((s) => s.title)).toEqual(['Typecheck', 'Lint', 'Format check', 'Tests', 'Build (next build)']);
  });

  it('SQLite creates dev.db after the install; Postgres waits for the user (next steps)', () => {
    expect(nextFullstack.post(ctx({ db: 'sqlite' })).map((s) => s.args)).toEqual([['run', 'db:deploy']]);
    expect(nextFullstack.post(ctx({ db: 'postgres' }))).toEqual([]);
    expect(nextFullstack.nextSteps(ctx({ db: 'postgres', back: ['docker'] }))[0]).toMatch(/^docker compose up -d db/);
  });
});

describe('next-fullstack stack: package.json', () => {
  it('pins exact versions and only the deps of the chosen extras', () => {
    const pkg = nextFullstackPackageJson(ctx({ db: 'none' })) as {
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
      scripts: Record<string, string>;
    };
    expect(Object.keys(pkg.dependencies)).toEqual([
      'next',
      'next-themes',
      'pino',
      'react',
      'react-dom',
      'server-only',
      'sonner',
      'zod',
    ]);
    for (const version of [...Object.values(pkg.dependencies), ...Object.values(pkg.devDependencies)]) {
      expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    }
    expect(pkg.scripts.postinstall).toBeUndefined();

    const all = nextFullstackPackageJson(ctx({ db: 'sqlite', back: ALL_BACK, front: ALL_FRONT })) as typeof pkg;
    expect(Object.keys(all.dependencies)).toEqual(
      expect.arrayContaining(['@prisma/adapter-better-sqlite3', 'better-auth', '@tanstack/react-query', 'radix-ui']),
    );
    expect(all.dependencies['@prisma/adapter-pg']).toBeUndefined();
    expect(all.scripts.postinstall).toBe('prisma generate');
  });

  it('outside a standalone app (role api/web): ctx.name, the same postinstall', () => {
    const c: Ctx = { ...ctx({ db: 'postgres', front: ['icons'] }), role: 'web', name: '@acme/web', dir: 'apps/web' };
    const pkg = nextFullstackPackageJson(c) as { name: string; scripts: Record<string, string> };
    expect(pkg.name).toBe('@acme/web');
    expect(pkg.scripts.postinstall).toBe('prisma generate');
  });
});
