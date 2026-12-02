import { describe, expect, it } from 'vitest';
import { type FrontExtra, resolveAnswers } from '../src/answers';
import { buildPlan, renderPlan } from '../src/plan';
import { vite, vitePackageJson } from '../src/stacks/vite';
import type { Ctx } from '../src/stacks/types';

const python = { bin: 'python3.12' };
const files = (frontExtras: FrontExtra[]) =>
  renderPlan(buildPlan(resolveAnswers({ name: 'web', kind: 'frontend', front: 'vite', frontExtras }, { cwd: '/w' }), { python }));
const paths = (extras: FrontExtra[]) => [...files(extras).keys()].sort();

const BASE = [
  '.env',
  '.env.example',
  '.gitignore',
  '.oxlintrc.json',
  '.prettierignore',
  '.prettierrc',
  'README.md',
  'index.html',
  'package.json',
  'public/favicon.svg',
  'src/app.test.tsx',
  'src/app.tsx',
  'src/components/api-status.tsx',
  'src/components/layout/theme-provider.tsx',
  'src/components/layout/theme-toggle.tsx',
  'src/components/providers.tsx',
  'src/components/ui/button.tsx',
  'src/components/ui/card.tsx',
  'src/components/ui/skeleton.tsx',
  'src/hooks/health.ts',
  'src/index.css',
  'src/lib/utils.ts',
  'src/main.tsx',
  'src/services/api/client.test.ts',
  'src/services/api/client.ts',
  'src/services/api/health.ts',
  'src/test/setup.ts',
  'src/types/health.ts',
  'tsconfig.app.json',
  'tsconfig.json',
  'tsconfig.node.json',
  'vite.config.ts',
];

describe('vite stack: files', () => {
  it('no extras → the base app only', () => {
    expect(paths([])).toEqual(BASE);
  });

  it('all extras → base + query + forms + shadcn + icons', () => {
    expect(paths(['query', 'shadcn', 'forms', 'icons'])).toEqual(
      [
        ...BASE,
        'components.json',
        'src/components/icon.tsx',
        'src/components/notes/note-form-dialog.tsx',
        'src/components/notes/notes-card.tsx',
        'src/components/ui/dialog.tsx',
        'src/components/ui/field.tsx',
        'src/components/ui/input.tsx',
        'src/components/ui/label.tsx',
        'src/components/ui/separator.tsx',
        'src/components/ui/sonner.tsx',
        'src/components/ui/textarea.tsx',
        'src/lib/form-errors.test.ts',
        'src/lib/form-errors.ts',
        'src/lib/query-client.ts',
        'src/lib/query-keys.ts',
        'src/schemas/note.test.ts',
        'src/schemas/note.ts',
      ].sort(),
    );
  });

  it('forms without shadcn → plain inputs and an inline form, no dialog', () => {
    const p = paths(['forms']);
    expect(p).toContain('src/components/ui/input.tsx');
    expect(p).toContain('src/components/notes/notes-card.tsx');
    expect(p).not.toContain('src/components/notes/note-form-dialog.tsx');
    expect(p).not.toContain('src/components/ui/dialog.tsx');
  });

  it.each([[[]], [['query']], [['shadcn']], [['forms', 'icons']], [['query', 'shadcn', 'forms', 'icons']]] as FrontExtra[][][])(
    '%j: no template syntax, no blank-line runs, no lucide, no native date inputs',
    (extras) => {
      for (const [path, file] of files(extras)) {
        const text = file.data.toString();
        expect(text, path).not.toMatch(/<%|%>/);
        expect(text, path).not.toMatch(/\n\n\n/);
        // READMEs may name lucide (the shadcn add → iconsax swap); code never imports it.
        if (!path.endsWith('.md')) expect(text, path).not.toMatch(/lucide-react|from 'lucide/);
        if (!path.endsWith('.md')) expect(text, path).not.toMatch(/type="(date|time)"/);
      }
    },
  );

  it('icons are iconsax only, and only with the icons extra', () => {
    const without = files(['query', 'shadcn', 'forms']);
    for (const [path, file] of without) expect(file.data.toString(), path).not.toContain('iconsax-react');
    const pkg = JSON.parse(files(['icons']).get('package.json')!.data.toString());
    expect(pkg.dependencies['iconsax-react']).toBeDefined();
    expect(pkg.scripts?.postinstall).toBeUndefined();
  });
});

describe('vite stack: package.json', () => {
  const ctx = (extras: FrontExtra[], role: Ctx['role'] = 'standalone'): Ctx => ({
    answers: resolveAnswers({ name: 'web', kind: 'frontend', front: 'vite', frontExtras: extras }, { cwd: '/w' }),
    role,
    dir: role === 'standalone' ? '.' : 'apps/web',
    name: role === 'standalone' ? 'web' : '@web/web',
    ports: { web: 3000, api: 4000 },
    backend: role === 'web' ? { stack: 'nest', auth: null, example: true, shared: true } : null,
    python,
    pm: 'npm',
  });

  it('pins exact versions and only the deps of the chosen extras', () => {
    const pkg = vitePackageJson(ctx([])) as { dependencies: Record<string, string>; devDependencies: Record<string, string> };
    expect(Object.keys(pkg.dependencies)).toEqual(['@fontsource-variable/inter', 'react', 'react-dom']);
    for (const version of [...Object.values(pkg.dependencies), ...Object.values(pkg.devDependencies)]) {
      expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    }
    const all = vitePackageJson(ctx(['query', 'shadcn', 'forms', 'icons'])) as { dependencies: Record<string, string> };
    expect(Object.keys(all.dependencies)).toEqual(expect.arrayContaining(['@tanstack/react-query', 'radix-ui', 'zod', 'iconsax-react']));
  });

  it('in the monorepo: package name from ctx, no postinstall', () => {
    const web = ctx(['icons'], 'web');
    const pkg = vitePackageJson(web) as { name: string; scripts: Record<string, string> };
    expect(pkg.name).toBe('@web/web');
    expect(pkg.scripts.postinstall).toBeUndefined();
    expect(vite.layers(web)).toContain('vite/paired');
  });

  it('API_URL points at the backend port', () => {
    expect(vite.env(ctx([]))).toEqual([expect.objectContaining({ key: 'API_URL', value: 'http://localhost:4000' })]);
  });
});
