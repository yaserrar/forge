import { describe, expect, it } from 'vitest';
import { type FrontExtra, FRONT_EXTRAS, resolveAnswers } from '../src/answers';
import { isRootOnly } from '../src/engine/render';
import { buildPlan, checkSteps, renderPlan } from '../src/plan';
import { nextFrontend, nextFrontendPackageJson } from '../src/stacks/next-frontend';
import type { Ctx } from '../src/stacks/types';

const python = { bin: 'python3.12' };
type Opts = { front?: FrontExtra[]; pm?: 'npm' | 'pnpm' };
const plan = ({ front = [], pm = 'npm' }: Opts) =>
  buildPlan(resolveAnswers({ name: 'acme-web', kind: 'frontend', front: 'next', frontExtras: front, pm }, { cwd: '/w' }), {
    python,
  });
const files = (o: Opts) => renderPlan(plan(o));
const paths = (o: Opts) => [...files(o).keys()].sort();
const text = (o: Opts, path: string) => {
  const file = files(o).get(path);
  if (!file) throw new Error(`${path} was not generated`);
  return file.data.toString();
};

/** Every subset of the front extras (16). */
const SUBSETS: FrontExtra[][] = Array.from({ length: 1 << FRONT_EXTRAS.length }, (_, mask) =>
  FRONT_EXTRAS.filter((_, i) => mask & (1 << i)),
);

const BASE = [
  '.dockerignore',
  '.env',
  '.env.example',
  '.gitignore',
  '.prettierignore',
  '.prettierrc',
  'Dockerfile',
  'README.md',
  'eslint.config.mjs',
  'next.config.ts',
  'package.json',
  'src/app/globals.css',
  'src/app/icon.svg',
  'src/app/layout.tsx',
  'src/app/not-found.tsx',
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
  'src/lib/app-url.ts',
  'src/lib/utils.ts',
  'src/services/api/client.test.ts',
  'src/services/api/client.ts',
  'src/services/api/health.ts',
  'src/types/health.ts',
  'tsconfig.json',
  'vitest.config.mts',
];

const FORMS = [
  'src/components/notes/notes-card.tsx',
  'src/components/ui/input.tsx',
  'src/components/ui/label.tsx',
  'src/components/ui/textarea.tsx',
  'src/lib/form-errors.test.ts',
  'src/lib/form-errors.ts',
  'src/schemas/note.test.ts',
  'src/schemas/note.ts',
];

describe('next-frontend stack: files', () => {
  it('no extras → the base app (Dockerfile included)', () => {
    expect(paths({})).toEqual(BASE);
  });

  it('all extras → base + query + forms + shadcn + icons', () => {
    expect(paths({ front: ['query', 'shadcn', 'forms', 'icons'] })).toEqual(
      [
        ...BASE,
        ...FORMS,
        'components.json',
        'src/components/icon.tsx',
        'src/components/notes/note-form-dialog.tsx',
        'src/components/ui/dialog.tsx',
        'src/components/ui/field.tsx',
        'src/components/ui/separator.tsx',
        'src/lib/query-client.ts',
        'src/lib/query-keys.ts',
      ].sort(),
    );
  });

  it('forms without shadcn → plain inputs and an inline form, no dialog', () => {
    expect(paths({ front: ['forms'] })).toEqual([...BASE, ...FORMS].sort());
    expect(text({ front: ['forms'] }, 'src/components/notes/notes-card.tsx')).not.toContain('Dialog');
  });

  it('components.json names lucide (shadcn has no iconsax option); the README says to swap for iconsax Bulk', () => {
    const o = { front: ['shadcn', 'icons'] as FrontExtra[] };
    expect(JSON.parse(text(o, 'components.json')).iconLibrary).toBe('lucide');
    expect(text(o, 'README.md')).toContain('swap them for iconsax Bulk icons');
    expect(text({ front: ['shadcn', 'icons'], pm: 'pnpm' }, 'README.md')).toContain('pnpm remove lucide-react');
  });

  it('shadcn without forms → no form components', () => {
    expect(paths({ front: ['shadcn'] })).toEqual([...BASE, 'components.json'].sort());
  });

  it('pnpm → pnpm-workspace.yaml allows no optional build script', () => {
    expect(text({ pm: 'pnpm' }, 'pnpm-workspace.yaml')).toBe(
      "# pnpm runs dependency install scripts only when allowed here\nallowBuilds:\n  sharp: false\n  unrs-resolver: false\n",
    );
    expect(paths({})).not.toContain('pnpm-workspace.yaml');
    expect(text({ pm: 'pnpm' }, 'Dockerfile')).toContain('pnpm install --frozen-lockfile');
  });

  it.each(SUBSETS.flatMap((front) => (['npm', 'pnpm'] as const).map((pm) => [front, pm] as const)))(
    '%j %s: no template syntax, no blank-line runs, no lucide, no native date inputs',
    (front, pm) => {
      for (const [path, file] of files({ front, pm })) {
        const t = file.data.toString();
        expect(t, path).not.toMatch(/<%|%>/);
        expect(t, path).not.toMatch(/\n\n\n/);
        // READMEs may name lucide (the shadcn add → iconsax swap); code never imports it.
        if (!path.endsWith('.md')) expect(t, path).not.toMatch(/lucide-react|from 'lucide/);
        expect(t, path).not.toMatch(/[ \t]+\n/); // no trailing whitespace
        if (!path.endsWith('.md')) expect(t, path).not.toMatch(/type="(date|time)"/);
      }
    },
  );

  it('icons are iconsax only, and only with the icons extra', () => {
    for (const [path, file] of files({ front: ['query', 'shadcn', 'forms'] })) {
      expect(file.data.toString(), path).not.toContain('iconsax');
    }
    const pkg = JSON.parse(text({ front: ['icons'] }, 'package.json'));
    expect(pkg.dependencies['iconsax-react']).toBeDefined();
    expect(pkg.scripts.postinstall).toBeUndefined();
    expect(text({ front: ['icons'] }, 'next.config.ts')).toContain("optimizePackageImports: ['iconsax-react']");
  });

  it('rewrites /api to API_URL (default: the FastAPI port for a front alone)', () => {
    const config = text({}, 'next.config.ts');
    expect(config).toContain("const API_URL = process.env.API_URL ?? 'http://localhost:8000';");
    expect(config).toContain("{ source: '/api/:path*', destination: `${API_URL}/api/:path*` }");
    expect(text({}, '.env')).toContain('API_URL=http://localhost:8000');
    expect(text({}, 'Dockerfile')).toContain('ARG API_URL=http://api:8000');
  });
});

describe('next-frontend stack: package.json and steps', () => {
  const ctx = (extras: FrontExtra[], role: Ctx['role'] = 'standalone'): Ctx => ({
    answers: resolveAnswers({ name: 'acme', kind: 'frontend', front: 'next', frontExtras: extras }, { cwd: '/w' }),
    role,
    dir: role === 'standalone' ? '.' : 'apps/web',
    name: role === 'standalone' ? 'acme' : '@acme/web',
    ports: { web: 3000, api: role === 'standalone' ? 8000 : 4000 },
    backend: role === 'web' ? { stack: 'nest', auth: 'better-auth', example: true, shared: true } : null,
    python,
    pm: 'npm',
  });

  it('pins exact versions and only the deps of the chosen extras', () => {
    const pkg = nextFrontendPackageJson(ctx([])) as { dependencies: Record<string, string>; devDependencies: Record<string, string> };
    expect(Object.keys(pkg.dependencies)).toEqual(['next', 'next-themes', 'react', 'react-dom', 'sonner']);
    for (const version of [...Object.values(pkg.dependencies), ...Object.values(pkg.devDependencies)]) {
      expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    }
    const all = nextFrontendPackageJson(ctx(['query', 'shadcn', 'forms', 'icons'])) as { dependencies: Record<string, string> };
    expect(Object.keys(all.dependencies)).toEqual(
      expect.arrayContaining(['@tanstack/react-query', 'radix-ui', 'react-hook-form', 'zod', 'iconsax-react']),
    );
  });

  it('scripts the monorepo can run through Turborepo', () => {
    const pkg = nextFrontendPackageJson(ctx([])) as { scripts: Record<string, string> };
    for (const s of ['dev', 'build', 'lint', 'typecheck', 'format', 'format:check', 'test']) expect(pkg.scripts[s]).toBeDefined();
  });

  it('checks: typecheck, lint, format, tests, next build', () => {
    expect(checkSteps(plan({}), { databaseUrl: '' }).map((s) => s.args.join(' '))).toEqual([
      'run typecheck',
      'run lint',
      'run format:check',
      'run test',
      'run build',
    ]);
  });

  it('role web: package name from ctx, no postinstall, no Dockerfile layer, paired layer, API_URL = API port', () => {
    const web = ctx(['icons'], 'web');
    const pkg = nextFrontendPackageJson(web) as { name: string; scripts: Record<string, string> };
    expect(pkg.name).toBe('@acme/web');
    expect(pkg.scripts.postinstall).toBeUndefined();
    const layers = nextFrontend.layers(web);
    expect(layers).toContain('next-frontend/paired');
    expect(layers).not.toContain('next-frontend/docker');
    expect(nextFrontend.env(web)).toContainEqual(expect.objectContaining({ key: 'API_URL', value: 'http://localhost:4000' }));
  });

  it('standalone files the monorepo would drop are only root-only ones', () => {
    const dropped = paths({ front: ['icons'], pm: 'pnpm' }).filter((p) => isRootOnly(p));
    expect(dropped.sort()).toEqual(['.gitignore', '.prettierrc', 'pnpm-workspace.yaml']);
  });
});
