/**
 * Vite + React + TypeScript single-page app (docs/STACKS.md "vite"). Owner: the vite stack.
 *
 * No skill of its own: it mirrors docs/skills/nextjs-frontend.md's client conventions (one fetch wrapper,
 * component → hook → service → client, query keys, Tailwind v4 tokens, iconsax Bulk through `<Icon as={…} />`,
 * shadcn "vega"), with Vite's own tooling as create-vite writes it today (oxlint, TypeScript project
 * references), Prettier + prettier-plugin-tailwindcss, and Vitest + Testing Library.
 *
 * Layers, in order (later files win):
 *   vite/base          the app, plain ui primitives (button, card, skeleton), API client, health check
 *   vite/query         TanStack Query client + keys (the health hook switches to useQuery)
 *   vite/forms         react-hook-form + zod: notes example, form-errors helper, plain inputs
 *   vite/shadcn        shadcn/ui (radix-vega) primitives: overrides the plain ones, same imports
 *   vite/forms-shadcn  the notes example with Dialog + Field (forms and shadcn both on)
 *   vite/icons         iconsax-react + src/components/icon.tsx (`<Icon as={Home} />`: Bulk, currentColor, 24)
 *   vite/paired-plain-ui   paired, no shadcn: the plain Button gains buttonVariants (links styled as buttons)
 *   web-paired/*       paired: shared with next-frontend (src/stacks/paired.ts): inputs, screens' code, API types
 *   vite/paired-screens  paired with auth or the example: react-router, header nav, pages, route guard
 *   vite/paired        role 'web' with a backend: the web Dockerfile (docker extra)
 */
import { pairedFlags, pairedInputLayers, pairedLayers, pairedPackage, sorted } from './paired';
import { pmInstall, pmRun, runCommand, toJson } from './shared';
import type { Ctx, EnvVar, Stack } from './types';
import { engineVersions, pick, viteVersions as v } from '../versions';

type ViteFlags = { query: boolean; shadcn: boolean; forms: boolean; icons: boolean };

export function viteFlags(ctx: Ctx): ViteFlags {
  const x = ctx.answers.frontExtras;
  return { query: x.includes('query'), shadcn: x.includes('shadcn'), forms: x.includes('forms'), icons: x.includes('icons') };
}

/** "my-cool_app" → "My cool app" (page title, header). */
export function titleFromName(name: string): string {
  const words = name.replace(/^@[^/]+\//, '').split(/[-_.]+/).filter(Boolean);
  const text = words.join(' ') || name;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function vitePackageJson(ctx: Ctx): Record<string, unknown> {
  const f = viteFlags(ctx);
  const deps: (keyof typeof v)[] = ['react', 'react-dom', '@fontsource-variable/inter'];
  const dev: (keyof typeof v)[] = [
    'vite',
    '@vitejs/plugin-react',
    'typescript',
    '@types/node',
    '@types/react',
    '@types/react-dom',
    'tailwindcss',
    '@tailwindcss/vite',
    'oxlint',
    'prettier',
    'prettier-plugin-tailwindcss',
    'vitest',
    'jsdom',
    '@testing-library/react',
    '@testing-library/dom',
    '@testing-library/jest-dom',
    '@testing-library/user-event',
  ];
  if (f.query) {
    deps.push('@tanstack/react-query', 'sonner');
    dev.push('@tanstack/react-query-devtools');
  }
  if (f.shadcn) {
    deps.push('radix-ui', 'class-variance-authority', 'clsx', 'tailwind-merge', 'sonner');
    dev.push('tw-animate-css');
  }
  if (f.forms) deps.push('react-hook-form', '@hookform/resolvers', 'zod');
  if (f.icons) deps.push('iconsax-react');

  const scripts: Record<string, string> = {
    dev: 'vite',
    build: 'tsc -b && vite build',
    preview: 'vite preview',
    typecheck: 'tsc -b',
    lint: 'oxlint --max-warnings 0',
    format: 'prettier --write .',
    'format:check': 'prettier --check .',
    test: 'vitest run',
    'test:watch': 'vitest',
  };
  // Paired with a backend: shared contract / API types, router, auth client (src/stacks/paired.ts).
  const paired = pairedPackage(ctx, 'vite', { zod: v.zod, sonner: v.sonner });

  return {
    name: ctx.name,
    private: true,
    version: '0.0.0',
    type: 'module',
    scripts: { ...scripts, ...paired.scripts },
    dependencies: sorted({ ...pick(v, deps), ...paired.deps }),
    devDependencies: sorted({ ...pick(v, dev), ...paired.dev }),
    engines: { node: engineVersions.node },
  };
}

export const vite: Stack = {
  id: 'vite',
  label: 'Vite (React)',
  language: 'ts',

  layers(ctx) {
    const f = viteFlags(ctx);
    const p = pairedFlags(ctx, 'vite');
    const layers = ['vite/base', ...pairedInputLayers(p)];
    if (f.query) layers.push('vite/query');
    if (f.forms) layers.push('vite/forms');
    if (f.shadcn) layers.push('vite/shadcn');
    if (f.forms && f.shadcn) layers.push('vite/forms-shadcn');
    if (f.icons) layers.push('vite/icons');
    // Paired with a backend (ctx.backend): the screens that talk to it (sign-in / sign-up and the route guard
    // for its auth flavour, the projects screen for the example), then the web Dockerfile (docker extra).
    if (p.paired) {
      if (p.screens && !f.shadcn) layers.push('vite/paired-plain-ui');
      layers.push(...pairedLayers(p, f));
      if (p.screens) layers.push('vite/paired-screens');
      layers.push('vite/paired');
    }
    return layers;
  },

  vars(ctx) {
    const f = viteFlags(ctx);
    return {
      ...f,
      ...pairedFlags(ctx, 'vite'),
      title: titleFromName(ctx.answers.name),
      apiUrl: `http://localhost:${ctx.ports.api}`,
      packageJson: toJson(vitePackageJson(ctx)),
      run: (script: string) => runCommand(ctx.pm, script),
    };
  },

  env(ctx): EnvVar[] {
    const url = `http://localhost:${ctx.ports.api}`;
    return [
      {
        key: 'API_URL',
        value: url,
        example: url,
        comment:
          'Where the backend runs. The browser never calls it directly: the dev server proxies /api/* to it\n(vite.config.ts). Not exposed to the browser (only VITE_* variables are).',
      },
    ];
  },

  install: (ctx) => [pmInstall(ctx)],
  post: () => [],

  checks: (ctx) => [
    pmRun(ctx, 'typecheck', 'Typecheck'),
    pmRun(ctx, 'lint', 'Lint'),
    pmRun(ctx, 'format:check', 'Format check'),
    pmRun(ctx, 'test', 'Tests'),
    pmRun(ctx, 'build', 'Build'),
  ],

  nextSteps(ctx) {
    const run = (s: string) => runCommand(ctx.pm, s);
    const lines = [`${run('dev')}  → http://localhost:${ctx.ports.web}`];
    if (!ctx.backend) lines.push(`/api/* is proxied to API_URL in .env (http://localhost:${ctx.ports.api})`);
    lines.push(`${run('test')} · ${run('lint')} · ${run('typecheck')} · ${run('build')}`);
    return lines;
  },
};
