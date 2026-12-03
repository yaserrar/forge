/**
 * Next.js frontend: a Next.js 16 app that talks to a backend running elsewhere through `/api` rewrites
 * (docs/STACKS.md "next-frontend"). Owner: the next-frontend stack. Source of conventions:
 * docs/skills/nextjs-frontend.md (copied, then made conditional); tooling and the plain primitives are shared
 * with the next-fullstack stack (create-next-app 16.5 config, eslint-config-next, Prettier, Vitest).
 *
 * Layers, in order (later files win):
 *   next-frontend/base          the app: layout, home page with the backend health card, rewrites to API_URL,
 *                               the skill's API client, theme, robots/sitemap, plain ui primitives
 *   next-frontend/query         TanStack Query client + keys (the health hook switches to useQuery)
 *   next-frontend/forms         react-hook-form + zod: notes example (inline form), form-errors, plain inputs
 *   next-frontend/shadcn        shadcn/ui (radix-vega) button/card/skeleton/sonner: same imports as plain
 *   next-frontend/forms-shadcn  shadcn input/label/textarea/field/separator/dialog + the notes example in a Dialog
 *   next-frontend/icons         iconsax-react + src/components/icon.tsx (`<Icon as={Home} />`: Bulk defaults)
 *   next-frontend/docker        Dockerfile (the skill's standalone image) + .dockerignore: standalone apps (a front
 *                               alone always; web/ of the folders layout with the docker extra)
 *   web-paired/*                paired: shared with vite (src/stacks/paired.ts): inputs, screens' code, API types
 *   next-frontend/paired-screens  paired with auth or the example: pages, header nav, proxy.ts, server session
 *   next-frontend/paired        role 'web' (Turborepo) only: next.config for the workspace, monorepo Dockerfile
 */
import { engineVersions, nextFrontendVersions as v, pick } from '../versions';
import { pairedFlags, pairedInputLayers, pairedLayers, pairedPackage, sorted } from './paired';
import { pmInstall, pmRun, runCommand, toJson } from './shared';
import type { Ctx, EnvVar, Stack } from './types';

export type NextFrontendFlags = {
  query: boolean;
  shadcn: boolean;
  forms: boolean;
  icons: boolean;
  /**
   * The standalone Dockerfile: with every front alone (a front-only project has no back extras to ask), and
   * with the docker extra for web/ in the folders layout (role 'standalone' with a backend).
   */
  docker: boolean;
  /** Next to a backend (ctx.backend is set): role 'web' in the Turborepo, or web/ in the folders layout. */
  paired: boolean;
};

export function nextFrontendFlags(ctx: Ctx): NextFrontendFlags {
  const x = ctx.answers.frontExtras;
  return {
    query: x.includes('query'),
    shadcn: x.includes('shadcn'),
    forms: x.includes('forms'),
    icons: x.includes('icons'),
    docker: ctx.role === 'standalone' && (ctx.backend === null || ctx.answers.backExtras.includes('docker')),
    paired: ctx.backend !== null,
  };
}

/** "my-cool_app" → "My cool app" (site name, page title). */
export function siteTitle(name: string): string {
  const words = name.replace(/^@[^/]+\//, '').split(/[-_.]+/).filter(Boolean);
  const text = words.join(' ') || name;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function nextFrontendPackageJson(ctx: Ctx): Record<string, unknown> {
  const f = nextFrontendFlags(ctx);
  type Pkg = keyof typeof v;
  const deps: Pkg[] = ['next', 'react', 'react-dom', 'next-themes', 'sonner'];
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
  if (f.query) {
    deps.push('@tanstack/react-query');
    dev.push('@tanstack/react-query-devtools');
  }
  if (f.shadcn) {
    deps.push('radix-ui', 'class-variance-authority', 'clsx', 'tailwind-merge');
    dev.push('tw-animate-css');
  }
  if (f.forms) deps.push('react-hook-form', '@hookform/resolvers', 'zod');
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
  // Paired with a backend: shared contract / API types, auth client, server-only (src/stacks/paired.ts).
  const paired = pairedPackage(ctx, 'next', { zod: v.zod, sonner: v.sonner });

  return {
    name: ctx.name,
    version: '0.1.0',
    private: true,
    scripts: { ...scripts, ...paired.scripts },
    dependencies: sorted({ ...pick(v, deps), ...paired.deps }),
    devDependencies: sorted({ ...pick(v, dev), ...paired.dev }),
    engines: { node: engineVersions.node },
  };
}

/**
 * pnpm (10+) runs dependency install scripts only when pnpm-workspace.yaml allows them, and pnpm 12 fails the
 * install on unreviewed ones. Next's optional ones are not needed (sharp and unrs-resolver ship prebuilt binaries).
 */
export const PNPM_BUILDS: [string, boolean][] = [
  ['sharp', false],
  ['unrs-resolver', false],
];

export const nextFrontend: Stack = {
  id: 'next-frontend',
  label: 'Next.js frontend',
  language: 'ts',

  layers(ctx) {
    const f = nextFrontendFlags(ctx);
    const p = pairedFlags(ctx, 'next');
    const layers = ['next-frontend/base', ...pairedInputLayers(p)];
    if (f.query) layers.push('next-frontend/query');
    if (f.forms) layers.push('next-frontend/forms');
    if (f.shadcn) layers.push('next-frontend/shadcn');
    if (f.forms && f.shadcn) layers.push('next-frontend/forms-shadcn');
    if (f.icons) layers.push('next-frontend/icons');
    if (f.docker) layers.push('next-frontend/docker');
    // Paired with a backend (ctx.backend): the screens that talk to it (sign-in / sign-up, src/proxy.ts and
    // the server session for its auth flavour, the projects screen for the example), then in the Turborepo
    // next.config for the workspace and the monorepo Dockerfile (turbo prune, docker extra).
    if (f.paired) {
      layers.push(...pairedLayers(p, f));
      if (p.screens) layers.push('next-frontend/paired-screens');
      if (p.workspace) layers.push('next-frontend/paired');
    }
    return layers;
  },

  vars(ctx) {
    const f = nextFrontendFlags(ctx);
    return {
      ...f,
      ...pairedFlags(ctx, 'next'),
      title: siteTitle(ctx.answers.name),
      port: ctx.ports.web,
      apiUrl: `http://localhost:${ctx.ports.api}`,
      packageJson: toJson(nextFrontendPackageJson(ctx)),
      pnpmBuilds: PNPM_BUILDS,
      run: (script: string) => runCommand(ctx.pm, script),
      exec: (bin: string) => (ctx.pm === 'npm' ? `npx ${bin}` : `pnpm dlx ${bin}`),
      /** Shell lines with their comments aligned: `cmds([['npm run dev', 'http://…']])`. */
      cmds: (rows: [string, string][]) => {
        const width = Math.max(...rows.map(([cmd]) => cmd.length)) + 2;
        return rows.map(([cmd, note]) => `${cmd.padEnd(width)}# ${note}`).join('\n');
      },
    };
  },

  env(ctx): EnvVar[] {
    const apiUrl = `http://localhost:${ctx.ports.api}`;
    const appUrl = `http://localhost:${ctx.ports.web}`;
    return [
      {
        key: 'API_URL',
        value: apiUrl,
        example: apiUrl,
        comment:
          'Where the backend runs. The browser never calls it directly: /api/* is rewritten to it (next.config.ts),\nresolved at build time. Not exposed to the browser (only NEXT_PUBLIC_* variables are).',
      },
      { key: 'APP_URL', value: appUrl, example: appUrl, comment: 'Public URL of this app (metadata, robots.txt, sitemap)' },
      // FastAPI's session cookie (its SESSION_COOKIE_NAME): src/proxy.ts only checks that it exists.
      ...(pairedFlags(ctx, 'next').jwtAuth
        ? [{ key: 'SESSION_COOKIE', value: 'session', example: 'session', comment: "Name of the backend's session cookie (src/proxy.ts only checks that it exists)" }]
        : []),
    ];
  },

  install: (ctx) => [pmInstall(ctx)],
  post: () => [],

  checks: (ctx) => [
    pmRun(ctx, 'typecheck', 'Typecheck'),
    pmRun(ctx, 'lint', 'Lint'),
    pmRun(ctx, 'format:check', 'Format check'),
    pmRun(ctx, 'test', 'Tests'),
    pmRun(ctx, 'build', 'Build (next build)'),
  ],

  nextSteps(ctx) {
    const run = (s: string) => runCommand(ctx.pm, s);
    const lines = [`${run('dev')}  → http://localhost:${ctx.ports.web}`];
    if (!ctx.backend) lines.push(`/api/* is rewritten to API_URL in .env (http://localhost:${ctx.ports.api}): start your backend there`);
    lines.push(`${run('test')} · ${run('lint')} · ${run('typecheck')} · ${run('build')}`);
    return lines;
  },
};
