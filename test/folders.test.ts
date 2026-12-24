import { describe, expect, it } from 'vitest';
import { ForgeError, flagErrors, isFolders, isMonorepo, type PartialAnswers, resolveAnswers } from '../src/answers';
import { formatCommand } from '../src/engine/exec';
import { parseFlags, helpText } from '../src/flags';
import { apiJob, FOLDERS_ROOT_ONLY, isFoldersRootOnly } from '../src/folders';
import { buildPlan, checkSteps, installSteps, nextSteps, postSteps, renderPlan } from '../src/plan';
import { allowed, summaryLines } from '../src/prompts';

/** `--layout folders`: a full stack as two self-contained apps, web/ and api/ (user request 2026-12-03). */
const python = { bin: 'python3.12' };
const resolve = (p: PartialAnswers) => resolveAnswers({ name: 'shop', ...p }, { cwd: '/w' });
const plan = (p: PartialAnswers) => buildPlan(resolve({ kind: 'fullstack', layout: 'folders', ...p }), { python, pmVersion: '11.8.0' });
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
const FULL: PartialAnswers = { db: 'postgres', backExtras: ['example', 'auth', 'docker', 'ci'] };

describe('--layout: answers and flags', () => {
  it('parses --layout and refuses other values', () => {
    expect(parseFlags(['--layout', 'folders']).partial).toEqual({ layout: 'folders' });
    expect(parseFlags(['--layout', 'turbo']).partial).toEqual({ layout: 'turbo' });
    expect(() => parseFlags(['--layout', 'mono'])).toThrow(/--layout must be one of turbo, folders/);
    expect(helpText('1.0.0')).toContain('--layout <layout>');
  });

  it('defaults to turbo for a separate front + back, null for everything else', () => {
    expect(resolve({ front: 'vite', back: 'nest' }).layout).toBe('turbo');
    expect(resolve({ front: 'vite', back: 'nest', layout: 'folders' }).layout).toBe('folders');
    expect(resolve({}).layout).toBeNull(); // Next.js alone
    expect(resolve({ back: 'fastapi' }).layout).toBeNull();
    expect(resolve({ front: 'vite' }).layout).toBeNull();
  });

  it('--layout means a full stack with a separate backend (inferred kind, default back)', () => {
    expect(resolve({ layout: 'folders' })).toMatchObject({ kind: 'fullstack', front: 'next', back: 'nest', layout: 'folders' });
    expect(resolve({ front: 'next', layout: 'folders' })).toMatchObject({ back: 'nest' });
    expect(resolve({ front: 'vite', layout: 'turbo' })).toMatchObject({ kind: 'fullstack', back: 'nest' });
    expect(resolve({ back: 'fastapi', layout: 'folders' })).toMatchObject({ kind: 'fullstack', front: 'next', back: 'fastapi' });
  });

  it('refuses --layout where there are not two apps', () => {
    const fails = (p: PartialAnswers, match: RegExp) => {
      expect(() => resolve(p)).toThrow(ForgeError);
      expect(() => resolve(p)).toThrow(match);
    };
    fails({ kind: 'backend', back: 'nest', layout: 'folders' }, /--layout applies only to a full stack/);
    fails({ kind: 'frontend', front: 'vite', layout: 'folders' }, /--layout applies only to a full stack/);
    fails({ kind: 'fullstack', back: 'next', layout: 'folders' }, /--back next is one Next.js app/);
    fails({ back: 'next', layout: 'turbo' }, /--back next is one Next.js app/);
  });

  it('the prompts offer only a full stack once --layout is given', () => {
    expect(allowed({ layout: 'folders' }, 'kind', ['fullstack', 'backend', 'frontend'])).toEqual(['fullstack']);
    expect(flagErrors({ layout: 'folders', back: 'nest' })).toEqual([]);
  });

  it('layout helpers and the summary', () => {
    const a = resolve({ front: 'vite', back: 'nest', layout: 'folders' });
    expect(isFolders(a)).toBe(true);
    expect(isMonorepo(a)).toBe(false);
    expect(isMonorepo(resolve({ front: 'vite', back: 'nest' }))).toBe(true);
    expect(summaryLines(a).join('\n')).toContain('Full stack: Vite (React) + NestJS (two folders: web/ + api/)');
    expect(summaryLines(resolve({ front: 'vite', back: 'nest' })).join('\n')).toContain('(Turborepo)');
  });
});

describe('buildPlan: two folders', () => {
  it.each(PAIRS)('%s + %s: two standalone apps in api/ and web/, no workspace', (front, back) => {
    const built = plan({ front, back, ...FULL });
    expect(built.monorepo).toBeNull();
    expect(built.folders).not.toBeNull();
    expect(built.apps.map(({ stack, ctx }) => ({ stack: stack.id, role: ctx.role, dir: ctx.dir, name: ctx.name }))).toEqual([
      { stack: back, role: 'standalone', dir: 'api', name: '@shop/api' },
      { stack: front === 'vite' ? 'vite' : 'next-frontend', role: 'standalone', dir: 'web', name: '@shop/web' },
    ]);
    const auth = isTs(back) ? 'better-auth' : `${back}-jwt`;
    expect(built.apps[1]!.ctx.backend).toEqual({ stack: back, auth, example: true, shared: isTs(back) });
    expect(built.folders!.contracts).toBe(isTs(back));
  });

  it('contracts are copied only when the web app has screens that import them', () => {
    expect(plan({ front: 'vite', back: 'nest', db: 'postgres', backExtras: ['docker'] }).folders!.contracts).toBe(false);
    expect(plan({ front: 'vite', back: 'nest', db: 'postgres', backExtras: ['auth'] }).folders!.contracts).toBe(true);
    expect(plan({ front: 'vite', back: 'express', db: 'none', backExtras: [] }).folders!.contracts).toBe(false);
  });
});

describe('files: the root holds only README, .gitignore, Compose and CI', () => {
  it.each(PAIRS)('%s + %s', (front, back) => {
    const out = files({ front, back, ...FULL });
    const all = [...out.keys()];
    const root = all.filter((p) => !p.startsWith('api/') && !p.startsWith('web/')).sort();
    expect(root).toEqual(['.github/workflows/ci.yml', '.gitignore', 'README.md', 'docker-compose.yml']);
    for (const p of ['package.json', 'turbo.json', 'pnpm-workspace.yaml', '.prettierrc', 'package-lock.json']) expect(out.has(p)).toBe(false);
    expect(all.some((p) => p.startsWith('packages/') || p.startsWith('apps/'))).toBe(false);
    // Each app is self-contained: its own ignore file, config, env, README, Dockerfile
    for (const app of ['api', 'web']) {
      for (const p of ['.gitignore', '.env', '.env.example', 'README.md', 'Dockerfile', '.dockerignore']) expect(all).toContain(`${app}/${p}`);
      // ...but the root owns CI and Compose
      for (const p of all.filter((x) => x.startsWith(`${app}/`))) expect(isFoldersRootOnly(p.slice(app.length + 1)), p).toBe(false);
    }
    expect(all).toContain('web/package.json');
    expect(all).toContain('web/.prettierrc');
    if (back === 'fastapi') {
      expect(all).toContain('api/requirements.txt');
      expect(all).toContain('api/requirements-dev.txt');
      for (const p of ['api/package.json', 'api/scripts/venv.mjs', 'api/pyproject.toml']) expect(out.has(p), p).toBe(false);
    } else if (back === 'go') {
      expect(all).toContain('api/go.mod');
      expect(out.has('api/package.json')).toBe(false);
    } else {
      expect(all).toContain('api/package.json');
      expect(all).toContain('api/.prettierrc');
    }
    // Generated text is clean: no template syntax, no blank-line runs
    for (const [path, file] of out) {
      if (typeof file.data !== 'string') continue;
      expect(file.data, path).not.toMatch(/<%|%>/);
      // (ruff format wants two blank lines between top-level Python definitions)
      if (!path.endsWith('.py')) expect(file.data, path).not.toContain('\n\n\n');
    }
  });

  it('FOLDERS_ROOT_ONLY: CI and Compose only', () => {
    expect(FOLDERS_ROOT_ONLY).toEqual(['.github/', 'docker-compose.yml', 'compose.yaml']);
    expect(isFoldersRootOnly('.github/workflows/ci.yml')).toBe(true);
    expect(isFoldersRootOnly('.gitignore')).toBe(false);
    expect(isFoldersRootOnly('pnpm-workspace.yaml')).toBe(false);
  });

  it('without docker and ci: README and .gitignore only; no Dockerfile in web/', () => {
    const out = files({ front: 'next', back: 'nest', db: 'sqlite', backExtras: ['example'] });
    expect([...out.keys()].filter((p) => !p.startsWith('api/') && !p.startsWith('web/')).sort()).toEqual(['.gitignore', 'README.md']);
    expect(out.has('web/Dockerfile')).toBe(false);
    expect(out.has('api/Dockerfile')).toBe(false);
    expect(files({ front: 'vite', back: 'nest', db: 'sqlite', backExtras: ['example'] }).has('web/Dockerfile')).toBe(false);
  });

  it('pnpm: each app has its own pnpm-workspace.yaml (build approvals), no root one', () => {
    const out = files({ front: 'next', back: 'nest', db: 'sqlite', pm: 'pnpm', backExtras: ['example', 'auth'] });
    expect(out.has('pnpm-workspace.yaml')).toBe(false);
    expect(out.get('api/pnpm-workspace.yaml')!.data.toString()).toContain('prisma');
    expect(out.get('web/pnpm-workspace.yaml')!.data.toString()).toContain('sharp');
  });
});

describe('the web app in folders', () => {
  it('TypeScript API: the contracts are copied into web/src/contracts and imported from ~/contracts', () => {
    const out = files({ front: 'next', back: 'nest', ...FULL });
    const copies = [...out.keys()].filter((p) => p.startsWith('web/src/contracts/')).sort();
    expect(copies).toEqual(['web/src/contracts/api.ts', 'web/src/contracts/auth.ts', 'web/src/contracts/index.ts', 'web/src/contracts/projects.ts']);
    for (const copy of copies) {
      const file = copy.slice('web/src/contracts/'.length);
      const web = out.get(copy)!.data.toString();
      const api = out.get(`api/src/contracts/${file}`)!.data.toString();
      expect(web.split('\n')[0]).toBe(`// A copy of ../api/src/contracts/${file} (the API's contract): keep the two in sync.`);
      expect(api.split('\n')[0]).toBe(`// The web app keeps a copy in ../web/src/contracts/${file}: change both together.`);
      // Same code, imports without the .js the API's NodeNext resolution needs
      expect(web.split('\n').slice(1).join('\n')).toBe(api.split('\n').slice(1).join('\n').replace(/(from '\.\/[\w-]+)\.js'/g, "$1'"));
      expect(web).not.toContain(".js'");
    }
    expect(out.get('web/src/schemas/project.ts')!.data.toString()).toContain("from '~/contracts'");
    expect(out.get('web/src/types/user.ts')!.data.toString()).toContain("import type { UserDto } from '~/contracts';");
    expect(out.get('web/src/proxy.ts')!.data.toString()).toContain("import { SESSION_COOKIE_PREFIX } from '~/contracts';");
    for (const [path, file] of out) expect(file.data.toString(), path).not.toContain('@shop/shared');
    const pkg = json({ front: 'next', back: 'nest', ...FULL }, 'web/package.json');
    expect(pkg.dependencies['@shop/shared']).toBeUndefined();
    expect(pkg.dependencies.zod).toBeDefined();
    expect(json({ front: 'next', back: 'nest', ...FULL }, 'api/package.json').dependencies['@shop/shared']).toBeUndefined();
  });

  it('express API: same copies; vite web imports ~/contracts', () => {
    const out = files({ front: 'vite', back: 'express', ...FULL });
    expect(out.has('web/src/contracts/projects.ts')).toBe(true);
    expect(out.get('web/src/types/project.ts')!.data.toString()).toContain("from '~/contracts'");
  });

  it('FastAPI: no contracts, gen:api reads ../api/openapi.json, the API types ship pre-generated', () => {
    const out = files({ front: 'vite', back: 'fastapi', ...FULL });
    expect([...out.keys()].some((p) => p.includes('/contracts/'))).toBe(false);
    expect(out.has('web/src/types/api.gen.ts')).toBe(true);
    expect(json({ front: 'vite', back: 'fastapi', ...FULL }, 'web/package.json').scripts['gen:api']).toContain('../api/openapi.json');
  });

  it('Next.js: the standalone next.config (no workspace root) and Dockerfile', () => {
    const p = { front: 'next', back: 'express', ...FULL } as const;
    expect(text(p, 'web/next.config.ts')).not.toContain('outputFileTracingRoot');
    const docker = text(p, 'web/Dockerfile');
    expect(docker).not.toContain('turbo');
    expect(docker).toContain('COPY package.json package-lock.json ./');
  });

  it('Vite: a Dockerfile built from web/ (nginx), no turbo prune', () => {
    const docker = text({ front: 'vite', back: 'nest', ...FULL }, 'web/Dockerfile');
    expect(docker).not.toContain('turbo');
    expect(docker).toContain('COPY --from=build /app/dist /usr/share/nginx/html');
    expect(text({ front: 'vite', back: 'nest', ...FULL, pm: 'pnpm' }, 'web/Dockerfile')).toContain('COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./');
    expect(files({ front: 'vite', back: 'nest', ...FULL }).has('web/nginx.conf.template')).toBe(true);
    expect(text({ front: 'vite', back: 'nest', ...FULL }, 'web/.dockerignore')).toContain('node_modules');
  });

  it('comments and UI text point at api/, not apps/api', () => {
    for (const [path, file] of files({ front: 'vite', back: 'fastapi', ...FULL })) {
      if (path.startsWith('web/')) expect(file.data.toString(), path).not.toContain('apps/api');
    }
    expect(text({ front: 'vite', back: 'nest', ...FULL }, 'web/src/pages/home.tsx')).toContain('talking to the API in api/.');
  });
});

describe('root files', () => {
  it('README: two terminals, each app installed and run in its own folder', () => {
    const readme = text({ front: 'next', back: 'nest', ...FULL }, 'README.md');
    expect(readme).toContain('Terminal 1, the API');
    expect(readme).toMatch(/cd api\nnpm install +# once/);
    expect(readme).toMatch(/cd web\nnpm install +# once/);
    expect(readme).toContain('`docker compose up -d db` from this folder');
    expect(readme).toContain('## The contract');
    expect(readme).not.toMatch(/turbo run|workspaces/);
    const py = text({ front: 'vite', back: 'fastapi', ...FULL, pm: 'pnpm' }, 'README.md');
    expect(py).toContain('python3.12 -m venv .venv');
    expect(py).toContain('.venv/bin/python -m pip install -r requirements-dev.txt');
    expect(py).toContain('`.venv/bin/alembic revision --autogenerate -m "add tags"`');
    expect(py).toContain('(cd api && .venv/bin/python -m app.openapi) && (cd web && pnpm gen:api)');
    expect(py).not.toContain('## The contract');
  });

  it('Compose builds ./api and ./web', () => {
    const ts = text({ front: 'next', back: 'nest', ...FULL }, 'docker-compose.yml');
    expect(ts).toContain('build: ./api');
    expect(ts).toContain('context: ./web');
    expect(ts).toContain('- path: ./api/.env');
    expect(ts).toContain('DATABASE_URL: postgresql://postgres:postgres@db:5432/shop');
    expect(ts).toContain('API_URL: http://api:4000');
    const py = text({ front: 'vite', back: 'fastapi', ...FULL, db: 'sqlite' }, 'docker-compose.yml');
    expect(py).toContain('sqlite+aiosqlite:////app/data/app.db');
    expect(py).not.toContain('docker compose up -d db');
    expect(py).not.toContain('postgres:');
  });

  it('CI: one job per folder, steps run in it, caches read its lockfile', () => {
    const ci = text({ front: 'next', back: 'express', ...FULL }, '.github/workflows/ci.yml');
    expect(ci).toContain('\n  api:\n    runs-on: ubuntu-latest\n    defaults:\n      run:\n        working-directory: api\n');
    expect(ci).toContain('\n  web:\n    runs-on: ubuntu-latest\n    defaults:\n      run:\n        working-directory: web\n');
    expect(ci).toContain('cache-dependency-path: api/package-lock.json');
    expect(ci).toContain('cache-dependency-path: web/package-lock.json');
    expect(ci).toContain('run: npm run test:e2e');
    expect(ci).not.toContain('check:');
    const pnpm = text({ front: 'next', back: 'nest', ...FULL, pm: 'pnpm' }, '.github/workflows/ci.yml');
    expect(pnpm).toContain('cache-dependency-path: api/pnpm-lock.yaml');
    expect(pnpm).toContain('cache-dependency-path: web/pnpm-lock.yaml');
    expect(pnpm).toContain('pnpm install --frozen-lockfile');
    const py = text({ front: 'vite', back: 'fastapi', ...FULL }, '.github/workflows/ci.yml');
    expect(py).toContain('python-version-file: api/.python-version');
    expect(py).toContain('cache-dependency-path: api/requirements*.txt');
    expect(py).toContain('pip-audit -r requirements.txt');
  });

  it('apiJob refuses a workflow it cannot move', () => {
    expect(() => apiJob('name: CI\njobs:\n  test:\n    runs-on: ubuntu-latest\n', 'api', 'npm')).toThrow(/job name/);
    expect(() => apiJob('name: CI\n', 'api', 'npm')).toThrow(/no jobs/);
  });
});

describe('steps', () => {
  it('each app installs in its own folder; no root install', () => {
    const ts = installSteps(plan({ front: 'vite', back: 'nest', ...FULL }));
    expect(ts.map(formatCommand)).toEqual(['(cd api && npm install --no-audit --no-fund)', '(cd web && npm install --no-audit --no-fund)']);
    expect(ts.map((s) => s.title)).toEqual(['Install dependencies in api/', 'Install dependencies in web/']);
    const py = installSteps(plan({ front: 'next', back: 'fastapi', ...FULL, pm: 'pnpm' }));
    expect(py.map(formatCommand)).toEqual([
      '(cd api && python3.12 -m venv .venv)',
      '(cd api && .venv/bin/python -m pip install --quiet --disable-pip-version-check -r requirements-dev.txt)',
      '(cd web && pnpm install)',
    ]);
    expect(postSteps(plan({ front: 'vite', back: 'nest', ...FULL, db: 'sqlite' })).every((s) => s.cwd === 'api')).toBe(true);
  });

  it('checks run inside each folder; FastAPI adds the gen:api round trip', () => {
    const ts = checkSteps(plan({ front: 'vite', back: 'nest', ...FULL }), { databaseUrl: '' });
    expect(new Set(ts.map((s) => s.cwd))).toEqual(new Set(['api', 'web']));
    const py = checkSteps(plan({ front: 'vite', back: 'fastapi', ...FULL }), { databaseUrl: '' });
    expect(py.slice(-3).map(formatCommand)).toEqual([
      '(cd api && .venv/bin/python -m app.openapi)',
      '(cd web && npm run gen:api)',
      '(cd web && npm run typecheck)',
    ]);
  });

  it('next steps: the database, then two terminals', () => {
    const lines = nextSteps(plan({ front: 'next', back: 'nest', ...FULL }));
    expect(lines[0]).toMatch(/^docker compose up -d db/);
    const t1 = lines.indexOf('# Terminal 1, the API (api/):');
    const t2 = lines.indexOf('# Terminal 2, the web app (web/), from the project folder:');
    expect(t1).toBeGreaterThan(0);
    expect(t2).toBeGreaterThan(t1);
    expect(lines[t1 + 1]).toBe('cd api');
    expect(lines[t2 + 1]).toBe('cd web');
    expect(lines.filter((l) => l.startsWith('docker compose'))).toHaveLength(1);
    expect(lines.slice(t1, t2)).toContain('npm run db:deploy   (apply the migrations)');
    expect(lines.slice(t2).some((l) => l.startsWith('npm run dev  → http://localhost:3000'))).toBe(true);
    const py = nextSteps(plan({ front: 'vite', back: 'fastapi', ...FULL, db: 'sqlite' }));
    expect(py.filter((l) => l === 'cd api')).toHaveLength(1);
    expect(py.some((l) => l.startsWith('.venv/bin/uvicorn app.main:app --reload --port 8000'))).toBe(true);
    expect(py.at(-1)).toContain('.venv/bin/python -m app.openapi');
  });
});
