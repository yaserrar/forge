import { describe, expect, it } from 'vitest';
import { type PartialAnswers, resolveAnswers } from '../src/answers';
import { isRootOnly } from '../src/engine/render';
import { monorepo, pnpmAllowBuilds, rootPackageJson, workspaceRun } from '../src/monorepo';
import { buildPlan, checkSteps, installSteps, nextSteps, postSteps, renderPlan } from '../src/plan';
import { vite } from '../src/stacks/vite';

const python = { bin: 'python3.12' };
const plan = (p: PartialAnswers) =>
  // Back extras not given → example, docker and ci (the Docker and CI files are what most of these tests check).
  buildPlan(
    resolveAnswers({ name: 'shop', kind: 'fullstack', backExtras: ['example', 'docker', 'ci'], ...p }, { cwd: '/w' }),
    { python, pmVersion: '11.8.0' },
  );
const files = (p: PartialAnswers) => renderPlan(plan(p));
const text = (p: PartialAnswers, path: string) => {
  const file = files(p).get(path);
  if (!file) throw new Error(`${path} is not generated`);
  return file.data.toString();
};
const json = (p: PartialAnswers, path: string) => JSON.parse(text(p, path)) as Record<string, any>;

const PAIRS = [
  ['next', 'nest'],
  ['next', 'express'],
  ['next', 'fastapi'],
  ['next', 'go'],
  ['vite', 'nest'],
  ['vite', 'express'],
  ['vite', 'fastapi'],
  ['vite', 'go'],
] as const;
/** The backends that share TypeScript contracts with the web app. */
const isTs = (back: string) => back === 'nest' || back === 'express';

describe('monorepo: workspace root', () => {
  it.each(PAIRS)('%s + %s: root files, apps and (TypeScript pairs) packages/shared', (front, back) => {
    const all = [...files({ front, back }).keys()];
    for (const p of ['package.json', 'turbo.json', '.gitignore', '.prettierrc', '.prettierignore', 'README.md']) {
      expect(all).toContain(p);
    }
    expect(all).toContain('docker-compose.yml');
    expect(all).toContain('.github/workflows/ci.yml');
    expect(all.some((p) => p.startsWith('packages/shared/'))).toBe(isTs(back));
    // Root-only files of the apps were left out: the root owns them
    for (const p of all.filter((p) => p.startsWith('apps/'))) expect(isRootOnly(p.split('/').slice(2).join('/'))).toBe(false);
    // Each app keeps its own Prettier ignore file (Prettier reads the one where it runs)
    if (isTs(back)) expect(all).toContain('apps/api/.prettierignore');
    expect(all).toContain('apps/web/.prettierignore');
  });

  it('root package.json: workspaces, turbo scripts, packageManager, no iconsax patch', () => {
    const pkg = json({ front: 'vite', back: 'nest' }, 'package.json');
    expect(pkg.workspaces).toEqual(['apps/*', 'packages/*']);
    expect(pkg.packageManager).toBe('npm@11.8.0');
    expect(pkg.scripts).toMatchObject({
      dev: 'turbo run dev',
      test: 'turbo run test',
      lint: 'turbo run lint',
      typecheck: 'turbo run typecheck',
      'format:check': 'prettier --check . && turbo run format:check',
      'db:deploy': 'npm run db:deploy -w @shop/api',
    });
    expect(pkg.scripts.postinstall).toBeUndefined();
    expect(Object.keys(pkg.devDependencies)).toEqual(['prettier', 'prettier-plugin-tailwindcss', 'turbo']);
    // Next.js web app: the root pins the TypeScript its hoisted ESLint tooling needs
    expect(json({ front: 'next', back: 'express' }, 'package.json').devDependencies.typescript).toBe('5.9.3');
    // Icons need no install-time patch: the web app's <Icon> wrapper passes the Bulk defaults
    expect(files({ front: 'vite', back: 'nest' }).has('scripts/patch-iconsax.mjs')).toBe(false);
    expect(files({ front: 'vite', back: 'nest' }).has('apps/web/src/components/icon.tsx')).toBe(true);
  });

  it('FastAPI pair: gen:api from the root, no shared package, Python artifacts ignored', () => {
    const pkg = json({ front: 'next', back: 'fastapi' }, 'package.json');
    expect(pkg.scripts['gen:api']).toBe('npm run openapi -w @shop/api && npm run gen:api -w @shop/web');
    // Every Alembic script of apps/api is forwarded from the root
    for (const script of ['db:migration', 'db:migrate', 'db:deploy', 'db:sql', 'db:drift', 'db:rollback']) {
      expect(pkg.scripts[script]).toBe(`npm run ${script} -w @shop/api`);
    }
    expect(json({ front: 'next', back: 'fastapi', pm: 'pnpm' }, 'package.json').scripts['db:migration']).toBe(
      'pnpm --filter @shop/api db:migration',
    );
    expect(nextSteps(plan({ front: 'next', back: 'fastapi' }))).toContain('npm run db:deploy   (apply the migrations)');
    const ci = text({ front: 'next', back: 'fastapi' }, '.github/workflows/ci.yml');
    expect(ci).toMatch(/actions\/setup-python@v\d+/);
    expect(ci).toContain('python-version-file: apps/api/.python-version');
    expect(ci).toContain('.venv/bin/pip-audit -r requirements.txt');
    expect(ci).not.toMatch(/\buv\b|uv\.lock|pyproject/);
    const readme = text({ front: 'next', back: 'fastapi' }, 'README.md');
    expect(readme).toContain('`npm run db:migration -- "add tags"`');
    expect(readme).toContain('apps/api/scripts/venv.mjs');
    expect(text({ front: 'next', back: 'fastapi', pm: 'pnpm' }, 'README.md')).toContain('`pnpm db:migration "add tags"`');
    expect(text({ front: 'next', back: 'fastapi' }, '.gitignore')).toContain('.venv/');
    expect(text({ front: 'next', back: 'fastapi' }, '.prettierignore')).toContain('apps');
  });

  it('pnpm: workspace file with the apps’ build approvals merged, workspace:* links', () => {
    const p: PartialAnswers = { front: 'next', back: 'nest', db: 'sqlite', pm: 'pnpm' };
    const yaml = text(p, 'pnpm-workspace.yaml');
    expect(yaml).toContain('packages:\n  - apps/*\n  - packages/*\n');
    expect(pnpmAllowBuilds(plan(p).monorepo!)).toEqual(
      expect.arrayContaining([
        ['@prisma/engines', true],
        ['better-sqlite3', true],
        ['prisma', true],
        ['sharp', false],
      ]),
    );
    expect(json(p, 'package.json').workspaces).toBeUndefined();
    expect(json(p, 'package.json').scripts['db:deploy']).toBe('pnpm --filter @shop/api db:deploy');
    expect(json(p, 'apps/web/package.json').dependencies['@shop/shared']).toBe('workspace:*');
    expect(files({ front: 'next', back: 'nest' }).has('pnpm-workspace.yaml')).toBe(false);
    expect(yaml).not.toContain('optimisticRepeatInstall');
  });

  it('pnpm + FastAPI: every pnpm install runs apps/api\'s postinstall (optimisticRepeatInstall: false)', () => {
    const p: PartialAnswers = { front: 'vite', back: 'fastapi', db: 'sqlite', pm: 'pnpm' };
    expect(text(p, 'pnpm-workspace.yaml')).toMatch(/^optimisticRepeatInstall: false$/m);
    expect(text(p, 'README.md')).toContain('`optimisticRepeatInstall: false` in `pnpm-workspace.yaml`');
    expect(text(p, 'apps/api/README.md')).toContain('sets `optimisticRepeatInstall: false`');
    expect(text({ ...p, pm: 'npm' }, 'apps/api/README.md')).not.toContain('optimisticRepeatInstall');
  });

  it('Prettier: one root config, Tailwind classes sorted against the web app’s stylesheet', () => {
    expect(json({ front: 'vite', back: 'nest' }, '.prettierrc').tailwindStylesheet).toBe('./apps/web/src/index.css');
    expect(json({ front: 'next', back: 'nest' }, '.prettierrc').tailwindStylesheet).toBe('./apps/web/src/app/globals.css');
  });

  it('Compose: database, API and web; the API image from the root for TS, from apps/api for FastAPI', () => {
    const ts = text({ front: 'next', back: 'express' }, 'docker-compose.yml');
    expect(ts).toContain('dockerfile: apps/api/Dockerfile');
    expect(ts).toContain('DATABASE_URL: postgresql://postgres:postgres@db:5432/shop');
    expect(ts).toContain('API_URL: http://api:4000');
    const py = text({ front: 'vite', back: 'fastapi', db: 'sqlite' }, 'docker-compose.yml');
    expect(py).toContain('context: apps/api');
    expect(py).toContain('sqlite+aiosqlite:////app/data/app.db');
    expect(py).not.toContain('postgres:');
    expect(files({ front: 'vite', back: 'nest', backExtras: ['example'] }).has('docker-compose.yml')).toBe(false);
  });

  it('CI: install, format, turbo, then the API’s migrations and e2e', () => {
    const ci = text({ front: 'next', back: 'nest', backExtras: ['example', 'auth', 'ci'] }, '.github/workflows/ci.yml');
    expect(ci).toContain('npx turbo run lint typecheck test build');
    expect(ci).toContain('npm run db:deploy -w @shop/api && npm run db:drift -w @shop/api');
    expect(ci).toContain('npm run test:e2e -w @shop/api');
    const py = text({ front: 'vite', back: 'fastapi', backExtras: ['ci', 'auth'] }, '.github/workflows/ci.yml');
    expect(py).toContain('working-directory: apps/api');
    expect(py).toContain('npm run db:deploy -w @shop/api && npm run db:drift -w @shop/api');
    expect(py).toContain('SECRET_KEY:');
  });
});

describe('monorepo: packages/shared', () => {
  it('exports only the contracts the API has', () => {
    expect(text({ front: 'vite', back: 'nest', backExtras: [] }, 'packages/shared/src/index.ts')).toBe(
      "// The contract between apps/api and apps/web: Zod schemas, DTO types, constants and the error shape.\n// No framework code here (no Nest, Express, React or Prisma imports): only zod, types and constants.\nexport * from './api.js';\n",
    );
    const all = files({ front: 'vite', back: 'express', backExtras: ['example', 'auth'] });
    expect(all.get('packages/shared/src/index.ts')!.data.toString()).toContain("export * from './projects.js';");
    expect(all.get('packages/shared/src/auth.ts')!.data.toString()).toContain("export const SESSION_COOKIE_PREFIX = 'shop';");
    expect(all.has('packages/shared/src/projects.test.ts')).toBe(true);
  });

  it('builds with the API’s TypeScript and zod', () => {
    const nest = json({ front: 'vite', back: 'nest' }, 'packages/shared/package.json');
    expect(nest).toMatchObject({ name: '@shop/shared', type: 'module', dependencies: { zod: '4.6.7' } });
    expect(nest.devDependencies.typescript).toBe('6.0.3');
    expect(json({ front: 'vite', back: 'express' }, 'packages/shared/package.json').devDependencies.typescript).toBe('7.0.2');
  });
});

describe('monorepo: the web app paired with its API', () => {
  it('vite + nest with auth: router, Better Auth client, guard, shared types', () => {
    const p: PartialAnswers = { front: 'vite', back: 'nest', backExtras: ['example', 'auth'] };
    const all = files(p);
    for (const f of [
      'apps/web/src/lib/auth-client.ts',
      'apps/web/src/hooks/auth.ts',
      'apps/web/src/components/auth/require-auth.tsx',
      'apps/web/src/pages/sign-in.tsx',
      'apps/web/src/pages/projects.tsx',
      'apps/web/src/components/ui/alert-dialog.tsx',
    ]) {
      expect(all.has(f)).toBe(true);
    }
    expect(all.has('apps/web/src/types/api.gen.ts')).toBe(false);
    const pkg = json(p, 'apps/web/package.json');
    expect(pkg.dependencies).toMatchObject({ '@shop/shared': '*', 'better-auth': '1.7.29', 'react-router': '8.5.3', zod: '4.6.7' });
    expect(text(p, 'apps/web/src/types/project.ts')).toContain("from '@shop/shared'");
  });

  it('next + fastapi with auth: proxy on the session cookie, server session on /api/auth/me, gen:api', () => {
    const p: PartialAnswers = { front: 'next', back: 'fastapi', backExtras: ['example', 'auth'] };
    expect(text(p, 'apps/web/src/proxy.ts')).toContain("process.env.SESSION_COOKIE ?? 'session'");
    expect(text(p, 'apps/web/src/lib/server-session.ts')).toContain('/api/auth/me');
    expect(text(p, 'apps/web/src/types/api.gen.ts')).toContain("'/api/auth/login'");
    expect(text(p, 'apps/web/.env')).toContain('SESSION_COOKIE=session');
    const pkg = json(p, 'apps/web/package.json');
    expect(pkg.scripts['gen:api']).toBe(
      'npx --yes openapi-typescript@7.13.0 ../api/openapi.json -o src/types/api.gen.ts && prettier --write src/types/api.gen.ts',
    );
    expect(pkg.devDependencies['openapi-typescript']).toBeUndefined();
    expect(pkg.dependencies['server-only']).toBeDefined();
    expect(pkg.dependencies['better-auth']).toBeUndefined();
    expect(text(p, 'apps/web/next.config.ts')).toContain("outputFileTracingRoot: path.join(import.meta.dirname, '../../')");
  });

  it('next + nest with Better Auth: the proxy checks the cookie prefix from the shared package', () => {
    const proxy = text({ front: 'next', back: 'nest', backExtras: ['auth'] }, 'apps/web/src/proxy.ts');
    expect(proxy).toContain("import { SESSION_COOKIE_PREFIX } from '@shop/shared';");
    expect(proxy).toContain("const PRIVATE = ['/dashboard'];");
  });

  it('auth only: a dashboard instead of the projects screen; example only: projects, no auth screens', () => {
    const authOnly = files({ front: 'vite', back: 'express', backExtras: ['auth'] });
    expect(authOnly.has('apps/web/src/pages/dashboard.tsx')).toBe(true);
    expect(authOnly.has('apps/web/src/pages/projects.tsx')).toBe(false);
    const exampleOnly = files({ front: 'next', back: 'express', backExtras: ['example'] });
    expect(exampleOnly.has('apps/web/src/app/(app)/projects/page.tsx')).toBe(true);
    expect(exampleOnly.has('apps/web/src/proxy.ts')).toBe(false);
    expect(exampleOnly.has('apps/web/src/app/(auth)/sign-in/page.tsx')).toBe(false);
  });

  it('no auth and no example: the standalone web app, no router', () => {
    const p: PartialAnswers = { front: 'vite', back: 'nest', db: 'none', backExtras: [] };
    expect(json(p, 'apps/web/package.json').dependencies['react-router']).toBeUndefined();
    expect(files(p).has('apps/web/src/pages/home.tsx')).toBe(false);
  });

  it('the web Dockerfile with the docker extra (turbo prune from the root)', () => {
    expect(text({ front: 'vite', back: 'nest' }, 'apps/web/Dockerfile')).toContain('RUN turbo prune @shop/web --docker');
    expect(text({ front: 'next', back: 'nest' }, 'apps/web/Dockerfile')).toContain('CMD ["node", "apps/web/server.js"]');
    expect(files({ front: 'next', back: 'nest', backExtras: ['example'] }).has('apps/web/Dockerfile')).toBe(false);
  });

  it('vite layers: paired layers after the stack’s own, inputs before forms/shadcn', () => {
    const ctx = plan({ front: 'vite', back: 'nest', backExtras: ['auth'], frontExtras: ['forms'] }).apps[1]!.ctx;
    expect(vite.layers(ctx)).toEqual([
      'vite/base',
      'web-paired/inputs',
      'vite/forms',
      'vite/paired-plain-ui',
      'web-paired/common',
      'vite/paired-screens',
      'vite/paired',
    ]);
  });
});

describe('monorepo: steps', () => {
  it('one root install for every app (the FastAPI postinstall makes apps/api/.venv)', () => {
    expect(installSteps(plan({ front: 'vite', back: 'nest' })).map((s) => [s.cmd, s.cwd])).toEqual([['npm', '.']]);
    const py = installSteps(plan({ front: 'vite', back: 'fastapi' }));
    expect(py).toEqual([expect.objectContaining({ cmd: 'npm', cwd: '.', env: { PYTHON: 'python3.12' } })]);
    expect(installSteps(plan({ front: 'vite', back: 'fastapi', pm: 'pnpm' }))).toEqual([
      expect.objectContaining({ cmd: 'pnpm', args: ['install'], cwd: '.' }),
    ]);
  });

  it('post: build packages/shared after the apps’ own post steps', () => {
    const steps = postSteps(plan({ front: 'vite', back: 'nest', db: 'sqlite' }));
    expect(steps.at(-1)).toMatchObject({ cwd: 'packages/shared', args: ['run', 'build'] });
    expect(postSteps(plan({ front: 'vite', back: 'fastapi', db: 'postgres' }))).toEqual([]);
  });

  it('checks: apps first, then shared, the gen:api round trip, root format and turbo', () => {
    const ts = checkSteps(plan({ front: 'vite', back: 'nest' }), { databaseUrl: 'postgresql://u@h:1/db' });
    const tail = ts.slice(-4).map((s) => `${s.cwd} ${s.cmd} ${s.args.join(' ')}`);
    expect(tail).toEqual([
      'packages/shared npm run typecheck',
      'packages/shared npm run test',
      '. npm run format:check',
      '. npx --no-install turbo run lint typecheck test --concurrency=2',
    ]);
    expect(ts.at(-1)!.env).toEqual({ DATABASE_URL: 'postgresql://u@h:1/db' });
    const py = checkSteps(plan({ front: 'next', back: 'fastapi' }), { databaseUrl: '' }).map((s) => `${s.cwd} ${s.args.join(' ')}`);
    expect(py).toEqual(expect.arrayContaining(['apps/api run openapi', 'apps/web run gen:api', '. run db:sql']));
  });

  it('next steps: database, migrations, dev with both URLs', () => {
    expect(nextSteps(plan({ front: 'vite', back: 'express' }))).toEqual([
      'docker compose up -d db   (PostgreSQL on localhost:5432)',
      'npm run db:deploy   (apply the migrations)',
      'npm run dev  → web http://localhost:3000 · API http://localhost:4000/api/health',
      'npm run test · npm run lint · npm run typecheck · npm run build',
    ]);
    expect(workspaceRun('pnpm', '@a/api', 'dev')).toBe('pnpm --filter @a/api dev');
  });

  it('layers follow the extras', () => {
    const m = plan({ front: 'vite', back: 'fastapi', backExtras: ['ci'], frontExtras: [] }).monorepo!;
    expect(monorepo.layers(m)).toEqual(['monorepo/base', 'monorepo/ci']);
    expect(rootPackageJson(m).packageManager).toBe('npm@11.8.0');
  });
});
