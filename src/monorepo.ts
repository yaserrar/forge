/**
 * The Turborepo workspace for a full-stack front + back project (docs/DESIGN.md §2, docs/STACKS.md
 * "Monorepo"). Owner: the Compose agent. Same shape as a Stack, but for the workspace root.
 *
 * How it is applied (src/plan.ts):
 * 1. Each app renders its own layers into its folder (apps/api, apps/web) with `ctx.role` 'api' / 'web'.
 *    The engine leaves out ROOT_ONLY files (src/engine/render.ts) from app output: .gitignore, .github/,
 *    docker-compose.yml, .prettierrc, .npmrc, lockfiles, pnpm-workspace.yaml.
 * 2. Then `layers(m)` render at the project root with `it = { ...m, ...vars(m), answers }`:
 *      monorepo/base     root package.json (workspaces, turbo scripts, Prettier), turbo.json, .gitignore,
 *                        .prettierrc/.prettierignore, pnpm-workspace.yaml (pnpm), README.md
 *      monorepo/shared   packages/shared: the zod contract both TypeScript apps import (Turborepo skill §4)
 *      monorepo/docker   docker-compose.yml (database + api + web) and the root .dockerignore
 *      monorepo/ci       .github/workflows/ci.yml
 * 3. `env(m)` is empty: each app keeps its own .env (Compose reads apps/api/.env).
 * 4. Install: `install(m)` runs at the root and covers every app: the FastAPI app's postinstall
 *    (apps/api/scripts/venv.mjs) creates its .venv and pip-installs requirements-dev.txt. Post: each app's post() then `post(m)` (builds packages/shared). Checks: each
 *    app's checks() then `checks(m)` (shared package, gen:api round trip, root format + turbo).
 */
import { spawnSync } from 'node:child_process';
import type { Answers } from './answers';
import { renderLayers } from './engine/render';
import { getStack } from './stacks';
import { ALEMBIC_SCRIPTS } from './stacks/fastapi';
import { GO_DB_SCRIPTS, goMigrationExample } from './stacks/go';
import { tsLine } from './stacks/nest';
import { runCommand, toJson } from './stacks/shared';
import type { Ctx, EnvVar, StackId, Step } from './stacks/types';
import { engineVersions, fastapiVersions, goVersions, monorepoVersions as v, nextFrontendVersions } from './versions';

export type MonorepoCtx = {
  answers: Answers;
  /** Root package name (the project slug). */
  name: string;
  pm: 'npm' | 'pnpm';
  /** Version written in the root `packageManager` field (Turborepo needs it): the running npm / pnpm. */
  pmVersion: string;
  ports: Ctx['ports'];
  python: Ctx['python'];
  api: { stack: StackId; ctx: Ctx };
  web: { stack: StackId; ctx: Ctx };
  /** Both apps are TypeScript: packages/shared holds the zod contract (Turborepo skill §4). */
  shared: boolean;
  /** Package name of packages/shared: @<name>/shared. */
  sharedName: string;
};

export interface MonorepoSpec {
  /** Layer dirs under templates/ (e.g. 'monorepo/base', 'monorepo/shared'), applied at the project root. */
  layers(m: MonorepoCtx): string[];
  vars(m: MonorepoCtx): Record<string, unknown>;
  env(m: MonorepoCtx): EnvVar[];
  install(m: MonorepoCtx): Step[];
  post(m: MonorepoCtx): Step[];
  checks(m: MonorepoCtx, opts: { databaseUrl: string }): Step[];
  nextSteps(m: MonorepoCtx): string[];
}

export type MonorepoFlags = {
  front: 'next' | 'vite';
  back: 'nest' | 'express' | 'fastapi' | 'go';
  /** The API is the FastAPI app (its own venv; the web app generates its types with gen:api). */
  python: boolean;
  /** The API is the Go app (its package.json only holds scripts). */
  go: boolean;
  db: boolean;
  pg: boolean;
  sqlite: boolean;
  auth: boolean;
  example: boolean;
  docker: boolean;
  ci: boolean;
  shared: boolean;
};

export function monorepoFlags(m: MonorepoCtx): MonorepoFlags {
  const a = m.answers;
  const db = a.db !== 'none';
  return {
    front: m.web.stack === 'vite' ? 'vite' : 'next',
    back: m.api.stack as MonorepoFlags['back'],
    python: m.api.stack === 'fastapi',
    go: m.api.stack === 'go',
    db,
    pg: a.db === 'postgres',
    sqlite: a.db === 'sqlite',
    auth: db && a.backExtras.includes('auth'),
    example: db && a.backExtras.includes('example'),
    docker: a.backExtras.includes('docker'),
    ci: a.backExtras.includes('ci'),
    shared: m.shared,
  };
}

const versionCache = new Map<string, string>();

/**
 * The npm / pnpm version for `packageManager`: from the user agent of the process that launched forge, else
 * `<pm> --version`, else the pinned fallback. Cached (plans are built many times in tests and the matrix).
 */
export function detectPmVersion(pm: 'npm' | 'pnpm'): string {
  const agent = /^(npm|pnpm)\/(\d+\.\d+\.\d+)/.exec(process.env.npm_config_user_agent ?? '');
  if (agent?.[1] === pm) return agent[2]!;
  const cached = versionCache.get(pm);
  if (cached) return cached;
  const r = spawnSync(pm, ['--version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const found = r.status === 0 ? /^\d+\.\d+\.\d+$/.exec(r.stdout.trim())?.[0] : undefined;
  const version = found ?? v[pm];
  versionCache.set(pm, version);
  return version;
}

/** `npm run <script> -w <pkg>` / `pnpm --filter <pkg> <script>`: a workspace's script from the root. */
export function workspaceRun(pm: MonorepoCtx['pm'], pkg: string, script: string): string {
  return pm === 'npm' ? `npm run ${script} -w ${pkg}` : `pnpm --filter ${pkg} ${script}`;
}

/** Root package.json: workspaces, Turborepo scripts, Prettier for the whole repo. */
export function rootPackageJson(m: MonorepoCtx): Record<string, unknown> {
  const f = monorepoFlags(m);
  const api = m.api.ctx.name;
  const web = m.web.ctx.name;
  const scripts: Record<string, string> = {
    dev: 'turbo run dev',
    build: 'turbo run build',
    lint: 'turbo run lint',
    typecheck: 'turbo run typecheck',
    test: 'turbo run test',
    // Root files and packages/ through the root Prettier; each app through its own format script.
    format: 'prettier --write . && turbo run format',
    'format:check': 'prettier --check . && turbo run format:check',
  };
  if (f.db && f.python) {
    // Every Alembic script of apps/api (db:migration, db:migrate, db:deploy, db:sql, db:drift, db:rollback).
    for (const [script] of ALEMBIC_SCRIPTS) scripts[script] = workspaceRun(m.pm, api, script);
  } else if (f.db && f.go) {
    for (const [script] of GO_DB_SCRIPTS) scripts[script] = workspaceRun(m.pm, api, script);
  } else if (f.db) {
    // Same meaning for every backend: db:migrate writes a new migration, db:deploy applies them.
    scripts['db:migrate'] = workspaceRun(m.pm, api, 'db:migrate');
    scripts['db:deploy'] = workspaceRun(m.pm, api, 'db:deploy');
  }
  if (f.python) scripts['gen:api'] = `${workspaceRun(m.pm, api, 'openapi')} && ${workspaceRun(m.pm, web, 'gen:api')}`;
  return {
    name: m.name,
    version: '0.0.0',
    private: true,
    scripts,
    devDependencies: {
      prettier: v.prettier,
      'prettier-plugin-tailwindcss': v['prettier-plugin-tailwindcss'],
      turbo: v.turbo,
      // Next.js web app: the root node_modules gets the TypeScript its hoisted lint tooling (typescript-eslint,
      // ts-api-utils) loads. Left to hoisting, an API on TypeScript 7 (no JS API) would land there and crash ESLint.
      ...(f.front === 'next' ? { typescript: nextFrontendVersions.typescript } : {}),
    },
    engines: { node: engineVersions.node },
    packageManager: `${m.pm}@${m.pmVersion}`,
    ...(m.pm === 'npm' ? { workspaces: ['apps/*', 'packages/*'] } : {}),
  };
}

/** packages/shared/package.json: built to dist/ with tsc (the API runs plain Node, it can't import .ts). */
export function sharedPackageJson(m: MonorepoCtx): Record<string, unknown> {
  // Same TypeScript, zod and Vitest as the API, so both sides compile against one zod.
  const api = getStack(m.api.stack).vars(m.api.ctx).packageJson as string;
  const apiPkg = JSON.parse(api) as { dependencies: Record<string, string>; devDependencies: Record<string, string> };
  const dev = apiPkg.devDependencies;
  return {
    name: m.sharedName,
    version: '0.0.0',
    private: true,
    type: 'module',
    exports: { '.': { types: './dist/index.d.ts', default: './dist/index.js' } },
    files: ['dist'],
    scripts: {
      build: 'tsc -p tsconfig.build.json',
      dev: 'tsc -p tsconfig.build.json --watch --preserveWatchOutput',
      typecheck: 'tsc --noEmit',
      test: 'vitest run',
    },
    dependencies: { zod: apiPkg.dependencies.zod },
    devDependencies: { typescript: dev.typescript, vitest: dev.vitest },
  };
}

/** The apps' pnpm build approvals (`allowBuilds`), merged: what each app's standalone pnpm-workspace.yaml allows. */
export function pnpmAllowBuilds(m: MonorepoCtx): [string, boolean][] {
  const merged = new Map<string, boolean>();
  for (const app of [m.api, m.web]) {
    const stack = getStack(app.stack);
    const ctx: Ctx = { ...app.ctx, role: 'standalone' };
    const files = renderLayers({
      layers: stack.layers(ctx),
      data: { ...ctx, ...stack.vars(ctx), answers: ctx.answers },
      slug: m.name,
    });
    const text = files.get('pnpm-workspace.yaml')?.data.toString() ?? '';
    for (const match of text.matchAll(/^ {2}'?([^':\s]+)'?: (true|false)$/gm)) {
      merged.set(match[1]!, merged.get(match[1]!) === true || match[2] === 'true');
    }
  }
  return [...merged].sort(([a], [b]) => a.localeCompare(b));
}

/** Where the web app's Tailwind entry is (prettier-plugin-tailwindcss sorts classes against it). */
const tailwindStylesheet = (f: MonorepoFlags) =>
  f.front === 'vite' ? './apps/web/src/index.css' : './apps/web/src/app/globals.css';

const title = (name: string) => {
  const text = name.split(/[-_.]+/).filter(Boolean).join(' ') || name;
  return text.charAt(0).toUpperCase() + text.slice(1);
};

export const monorepo: MonorepoSpec = {
  layers(m) {
    const f = monorepoFlags(m);
    const layers = ['monorepo/base'];
    if (f.shared) layers.push('monorepo/shared');
    if (f.docker) layers.push('monorepo/docker');
    if (f.ci) layers.push('monorepo/ci');
    return layers;
  },

  vars(m) {
    const f = monorepoFlags(m);
    const run = (script: string) => runCommand(m.pm, script);
    const api = m.api.ctx.name;
    const web = m.web.ctx.name;
    return {
      ...f,
      slug: m.name,
      title: title(m.name),
      apiName: api,
      webName: web,
      apiPort: m.ports.api,
      webPort: m.ports.web,
      packageJson: toJson(rootPackageJson(m)),
      sharedPackageJson: f.shared ? toJson(sharedPackageJson(m)) : '',
      allowBuilds: m.pm === 'pnpm' ? pnpmAllowBuilds(m) : [],
      tailwindStylesheet: tailwindStylesheet(f),
      /** Variables `turbo run test` passes through to the tests (Turborepo's strict env mode drops the rest). */
      testEnv: f.db ? [f.go ? 'TEST_DATABASE_URL' : 'DATABASE_URL', ...(f.python && f.auth ? ['SECRET_KEY'] : [])] : [],
      run,
      /** `npm run x -w @app/api` / `pnpm --filter @app/api x` */
      ws: (pkg: string, script: string) => workspaceRun(m.pm, pkg, script),
      /** apps/api's db:* scripts (FastAPI): name, what it does. */
      alembicScripts: ALEMBIC_SCRIPTS.map(([script, , what]) => ({ script, what })),
      /** apps/api's db:* scripts (Go): how to type each one, what it does. */
      goScripts: GO_DB_SCRIPTS.map(([script, , what]) => ({
        command: run(script) + (script === 'db:migration' ? goMigrationExample(m.pm) : ''),
        what,
      })),
      govulncheck: `go run golang.org/x/vuln/cmd/govulncheck@${goVersions._govulncheck}`,
      backLabel: { nest: 'NestJS', express: 'Express', fastapi: 'FastAPI', go: 'Go' }[f.back],
      goVersion: goVersions._go.split('.').slice(0, 2).join('.'),
      images: { postgres: f.python ? fastapiVersions._postgresImage : f.go ? goVersions._postgresImage : 'postgres:16' },
      actions: { checkout: 'actions/checkout@v7', setupNode: 'actions/setup-node@v7', setupPython: fastapiVersions._setupPython, setupGo: goVersions._setupGo },
      pnpmMajor: v.pnpmMajor,
      tsLine,
    };
  },

  env: () => [],

  install(m) {
    const args = m.pm === 'npm' ? ['install', '--no-audit', '--no-fund'] : ['install'];
    const step: Step = { title: 'Install dependencies (workspace)', cmd: m.pm, args, cwd: '.' };
    // FastAPI: the API's postinstall (scripts/venv.mjs) makes apps/api/.venv with the Python forge found.
    if (monorepoFlags(m).python) return [{ ...step, title: 'Install dependencies (workspace + apps/api/.venv)', env: { PYTHON: m.python.bin } }];
    return [step];
  },

  post(m) {
    // The apps import the contract from packages/shared/dist: build it once (turbo builds it again when needed).
    return m.shared ? [{ title: 'Build packages/shared', cmd: m.pm, args: ['run', 'build'], cwd: 'packages/shared' }] : [];
  },

  checks(m, { databaseUrl }) {
    const f = monorepoFlags(m);
    const steps: Step[] = [];
    const pmRun = (cwd: string, script: string, title: string, env?: Record<string, string>): Step => ({
      title,
      cmd: m.pm,
      args: ['run', script],
      cwd,
      ...(env ? { env } : {}),
    });
    if (f.shared) {
      steps.push(pmRun('packages/shared', 'typecheck', 'Typecheck (packages/shared)'));
      steps.push(pmRun('packages/shared', 'test', 'Tests (packages/shared)'));
    }
    if (f.python) {
      // The shipped src/types/api.gen.ts must still match the API: regenerate it, then typecheck the web app.
      steps.push(pmRun('apps/api', 'openapi', 'OpenAPI schema (apps/api)'));
      steps.push(pmRun('apps/web', 'gen:api', 'gen:api (apps/web)'));
      steps.push(pmRun('apps/web', 'typecheck', 'Typecheck with the regenerated API types'));
      // The root forwards the API's db:* scripts: print the migrations' SQL through it.
      if (f.db) steps.push(pmRun('.', 'db:sql', 'Migration SQL from the root (db:sql)', databaseUrl ? { DATABASE_URL: databaseUrl } : undefined));
    }
    steps.push(pmRun('.', 'format:check', 'Format check (root + every app)'));
    const turbo = ['turbo', 'run', 'lint', 'typecheck', 'test', '--concurrency=2'];
    steps.push({
      title: 'Turborepo: lint, typecheck, test (every package)',
      cmd: m.pm === 'npm' ? 'npx' : 'pnpm',
      args: m.pm === 'npm' ? ['--no-install', ...turbo] : ['exec', ...turbo],
      cwd: '.',
      ...(databaseUrl && f.db ? { env: f.go ? { TEST_DATABASE_URL: `${databaseUrl}_test` } : { DATABASE_URL: databaseUrl } } : {}),
    });
    return steps;
  },

  nextSteps(m) {
    const f = monorepoFlags(m);
    const run = (s: string) => runCommand(m.pm, s);
    const lines: string[] = [];
    if (f.pg) {
      lines.push(
        f.docker
          ? 'docker compose up -d db   (PostgreSQL on localhost:5432)'
          : 'Start PostgreSQL and check DATABASE_URL in apps/api/.env',
      );
      lines.push(`${run('db:deploy')}   (apply the migrations)`);
    }
    const health = `http://localhost:${m.ports.api}/api/health`;
    lines.push(`${run('dev')}  → web http://localhost:${m.ports.web} · API ${health}`);
    if (f.python) lines.push(`${run('gen:api')}   (after an API change: regenerate apps/web/src/types/api.gen.ts)`);
    lines.push(`${run('test')} · ${run('lint')} · ${run('typecheck')} · ${run('build')}`);
    return lines;
  },
};
