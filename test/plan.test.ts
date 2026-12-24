import { describe, expect, it } from 'vitest';
import { type PartialAnswers, resolveAnswers } from '../src/answers';
import { buildPlan, checkSteps, installSteps, nextSteps, portsFor, postSteps, pythonProblem, renderPlan } from '../src/plan';
import { notBuiltStack } from '../src/stacks/shared';
import { NotBuiltError } from '../src/stacks/types';

const python = { bin: 'python3.12' };
// Back extras not given → example, docker and ci (the Docker and CI files are what most of these tests check).
// A frontend-only project (as resolveAnswers infers it) takes no back extras.
const frontOnly = (p: PartialAnswers) =>
  p.kind === 'frontend' || (!p.kind && !!p.front && !p.back && (p.db ?? 'none') === 'none');
const plan = (p: PartialAnswers) =>
  buildPlan(
    resolveAnswers(
      { name: 'shop', ...(frontOnly(p) ? {} : { backExtras: ['example', 'docker', 'ci'] as const }), ...p },
      { cwd: '/w' },
    ),
    { python },
  );
const summary = (p: PartialAnswers) =>
  plan(p).apps.map(({ stack, ctx }) => ({ stack: stack.id, role: ctx.role, dir: ctx.dir, name: ctx.name }));

describe('buildPlan: one app', () => {
  it.each([
    [{ kind: 'backend', back: 'fastapi' }, 'fastapi'],
    [{ kind: 'backend', back: 'nest' }, 'nest'],
    [{ kind: 'backend', back: 'express' }, 'express'],
    [{ kind: 'backend', back: 'go' }, 'go'],
    [{ kind: 'frontend', front: 'next' }, 'next-frontend'],
    [{ kind: 'frontend', front: 'vite' }, 'vite'],
    [{ kind: 'fullstack', front: 'next', back: 'next' }, 'next-fullstack'],
  ] as const)('%j → %s standalone at the root', (p, stack) => {
    expect(summary(p)).toEqual([{ stack, role: 'standalone', dir: '.', name: 'shop' }]);
    const built = plan(p);
    expect(built.monorepo).toBeNull();
    expect(built.root).toBe('/w/shop');
    expect(built.apps[0]!.ctx.backend).toBeNull();
    expect(built.apps[0]!.ctx.python).toEqual(python);
  });
});

describe('buildPlan: front + back (Turborepo)', () => {
  it.each([
    ['next', 'nest', 'next-frontend', 'nest'],
    ['next', 'express', 'next-frontend', 'express'],
    ['next', 'fastapi', 'next-frontend', 'fastapi'],
    ['next', 'go', 'next-frontend', 'go'],
    ['vite', 'nest', 'vite', 'nest'],
    ['vite', 'express', 'vite', 'express'],
    ['vite', 'fastapi', 'vite', 'fastapi'],
    ['vite', 'go', 'vite', 'go'],
  ] as const)('%s + %s', (front, back, webStack, apiStack) => {
    const built = plan({ kind: 'fullstack', front, back });
    expect(summary({ kind: 'fullstack', front, back })).toEqual([
      { stack: apiStack, role: 'api', dir: 'apps/api', name: '@shop/api' },
      { stack: webStack, role: 'web', dir: 'apps/web', name: '@shop/web' },
    ]);
    const shared = back === 'nest' || back === 'express';
    const m = built.monorepo!;
    expect(m.api.stack).toBe(apiStack);
    expect(m.web.stack).toBe(webStack);
    expect(m.shared).toBe(shared);
    expect(m.sharedName).toBe('@shop/shared');
    expect(built.apps[1]!.ctx.backend).toEqual({ stack: apiStack, auth: null, example: true, shared });
  });

  it('tells the web app which auth flavour the backend has', () => {
    const auth = (back: 'nest' | 'fastapi' | 'go') =>
      plan({ kind: 'fullstack', front: 'vite', back, backExtras: ['auth'] }).apps[1]!.ctx.backend!.auth;
    expect(auth('nest')).toBe('better-auth');
    expect(auth('fastapi')).toBe('fastapi-jwt');
    expect(auth('go')).toBe('go-jwt');
  });

  it('runs the root install, not the TypeScript apps’ own', () => {
    const built = plan({ kind: 'fullstack', front: 'vite', back: 'fastapi' });
    expect(installSteps(built).some((s) => s.cwd === 'apps/web')).toBe(false);
  });

  it('renders the workspace root next to the apps (details in test/monorepo.test.ts)', () => {
    const files = renderPlan(plan({ kind: 'fullstack', front: 'vite', back: 'fastapi' }));
    for (const p of ['package.json', 'turbo.json', 'apps/api/package.json', 'apps/web/package.json']) expect(files.has(p)).toBe(true);
  });
});

describe('ports', () => {
  it('web 3000; Nest/Express 4000; FastAPI 8000; Go 8080; Next alone one port; a lone front proxies to 8000', () => {
    const ports = (p: PartialAnswers) => portsFor(resolveAnswers(p, { cwd: '/w' }));
    expect(ports({ back: 'nest' })).toEqual({ web: 3000, api: 4000 });
    expect(ports({ back: 'express' })).toEqual({ web: 3000, api: 4000 });
    expect(ports({ back: 'fastapi' })).toEqual({ web: 3000, api: 8000 });
    expect(ports({ back: 'go' })).toEqual({ web: 3000, api: 8080 });
    expect(ports({ back: 'next' })).toEqual({ web: 3000, api: 3000 });
    expect(ports({ front: 'vite' })).toEqual({ web: 3000, api: 8000 });
  });
});

describe('steps of a standalone vite app', () => {
  const built = plan({ kind: 'frontend', front: 'vite', pm: 'pnpm' });
  it('install, post, checks and next steps', () => {
    expect(installSteps(built)).toEqual([{ title: 'Install dependencies', cmd: 'pnpm', args: ['install'], cwd: '.' }]);
    expect(postSteps(built)).toEqual([]);
    expect(checkSteps(built, { databaseUrl: '' }).map((s) => s.args.join(' '))).toEqual([
      'run typecheck',
      'run lint',
      'run format:check',
      'run test',
      'run build',
    ]);
    expect(nextSteps(built)[0]).toMatch(/^pnpm dev/);
  });

  it('renders files plus .env and .env.example', () => {
    const files = renderPlan(built);
    expect(files.get('.env')?.data).toContain('API_URL=http://localhost:8000');
    expect(files.has('.env.example')).toBe(true);
  });

  it('stacks not built yet say so', () => {
    // A placeholder stack (independent of which real stacks are built by now).
    const placeholder = notBuiltStack('express', 'Express', 'ts');
    const { ctx } = plan({ kind: 'backend', back: 'express' }).apps[0]!;
    expect(() => placeholder.layers(ctx)).toThrow(NotBuiltError);
    expect(() => placeholder.layers(ctx)).toThrow(/Express stack is not built yet/);
  });

  it('pythonProblem: a FastAPI app with no Python 3.12+', () => {
    const fastapi = plan({ kind: 'backend', back: 'fastapi' });
    const none = { found: null, python3: '3.9.6' };
    expect(pythonProblem(fastapi, none)).toBe('FastAPI needs Python 3.12 or newer; found python3 3.9.6. Install it, then rerun forge.');
    expect(pythonProblem(fastapi, { found: null, python3: null })).toBe(
      'FastAPI needs Python 3.12 or newer; found no python3. Install it, then rerun forge.',
    );
    expect(pythonProblem(fastapi, { ...none, found: { bin: 'python3.13', version: '3.13.1' } })).toBeNull();
    expect(pythonProblem(plan({ kind: 'backend', back: 'nest' }), none)).toBeNull();
  });

  it('pythonProblem: native Windows (the FastAPI commands call .venv/bin/…)', () => {
    const found = { found: { bin: 'python3.13', version: '3.13.1' }, python3: null };
    expect(pythonProblem(plan({ kind: 'backend', back: 'fastapi' }), found, 'win32')).toMatch(/macOS, Linux or WSL/);
    expect(pythonProblem(plan({ kind: 'backend', back: 'fastapi' }), found, 'linux')).toBeNull();
    expect(pythonProblem(plan({ kind: 'backend', back: 'nest' }), found, 'win32')).toBeNull();
  });
});
