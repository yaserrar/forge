import { describe, expect, it } from 'vitest';
import { type PartialAnswers, resolveAnswers } from '../src/answers';
import { buildPlan, renderPlan } from '../src/plan';

/**
 * Iconsax across every front (vite, next-frontend, next-fullstack, the web app of a monorepo): no
 * node_modules patch (no scripts/patch-iconsax.mjs, no postinstall touching iconsax), and every icon is
 * drawn through the generated wrapper `<Icon as={X} />` (src/components/icon.tsx), which passes the Bulk /
 * currentColor / 24 defaults React 19 no longer takes from iconsax's defaultProps.
 */
const python = { bin: 'python3.12' };
const files = (p: PartialAnswers) =>
  renderPlan(buildPlan(resolveAnswers({ name: 'shop', ...p }, { cwd: '/w' }), { python, pmVersion: '11.8.0' }));

const ALL = 'query,shadcn,forms,icons'.split(',') as PartialAnswers['frontExtras'];
const EVERY_BACK = ['example', 'auth', 'docker', 'ci', 'ratelimit'] as PartialAnswers['backExtras'];

const PROJECTS: [string, PartialAnswers][] = [
  ['vite', { kind: 'frontend', front: 'vite', frontExtras: ALL }],
  ['vite, icons only, pnpm', { kind: 'frontend', front: 'vite', frontExtras: ['icons'], pm: 'pnpm' }],
  ['next', { kind: 'frontend', front: 'next', frontExtras: ALL }],
  ['next, forms + icons', { kind: 'frontend', front: 'next', frontExtras: ['forms', 'icons'] }],
  ['nextfs', { kind: 'fullstack', front: 'next', back: 'next', db: 'postgres', backExtras: EVERY_BACK, frontExtras: ALL }],
  ['nextfs, no db', { kind: 'fullstack', front: 'next', back: 'next', db: 'none', backExtras: [], frontExtras: ['icons'] }],
  ...(['nest', 'express', 'fastapi', 'go'] as const).flatMap((back) =>
    (['vite', 'next'] as const).map(
      (front): [string, PartialAnswers] => [
        `${front} + ${back}`,
        { kind: 'fullstack', front, back, db: 'postgres', backExtras: ['example', 'auth', 'docker', 'ci'], frontExtras: ALL },
      ],
    ),
  ),
  ['vite + nest, plain ui', { kind: 'fullstack', front: 'vite', back: 'nest', db: 'sqlite', frontExtras: ['forms', 'icons'] }],
  // The folders layout (web/ + api/): the web app is a standalone app with the paired screens.
  ...(['nest', 'fastapi', 'go'] as const).flatMap((back) =>
    (['vite', 'next'] as const).map(
      (front): [string, PartialAnswers] => [
        `${front} + ${back}, folders`,
        { kind: 'fullstack', front, back, layout: 'folders', db: 'postgres', backExtras: ['example', 'auth', 'docker', 'ci'], frontExtras: ALL },
      ],
    ),
  ),
];

/** The names a file imports from iconsax-react. */
const iconsaxImports = (body: string) =>
  [...body.matchAll(/^import (?:type )?\{([^}]+)\} from 'iconsax-react';$/gm)].flatMap((m) =>
    m[1]!.split(',').map((n) => n.trim()),
  );

describe('iconsax: no patch, every icon through <Icon as={…} />', () => {
  it.each(PROJECTS)('%s', (_label, answers) => {
    const out = files(answers);
    const wrappers = [...out.keys()].filter((p) => p.endsWith('src/components/icon.tsx'));
    expect(wrappers, 'one wrapper, in the web app').toHaveLength(1);
    const wrapperDir = wrappers[0]!.slice(0, -'src/components/icon.tsx'.length);

    let usages = 0;
    for (const [path, file] of out) {
      const body = file.data.toString();
      expect(path).not.toContain('patch-iconsax');
      expect(body, path).not.toContain('patch-iconsax');
      if (path.endsWith('package.json')) {
        const scripts = (JSON.parse(body) as { scripts?: Record<string, string> }).scripts ?? {};
        for (const [name, cmd] of Object.entries(scripts)) {
          if (/^(pre|post)?install$|^prepare$/.test(name)) expect(cmd, `${path} ${name}`).not.toMatch(/iconsax/);
        }
      }
      // Source files only (next.config.ts names iconsax-react in optimizePackageImports).
      if (!/(^|\/)src\/.*\.(tsx?|jsx?)$/.test(path) || path === wrappers[0]) continue;
      const names = iconsaxImports(body);
      if (names.length === 0) {
        expect(body, path).not.toContain('iconsax-react');
        continue;
      }
      expect(path.startsWith(wrapperDir), path).toBe(true);
      expect(body, path).toContain("import { Icon } from '~/components/icon';");
      for (const name of names) {
        // Never rendered directly (`<Trash …`), only handed to the wrapper (`as={Trash}`, `as={x ? Sun1 : Moon}`).
        expect(body, `${path}: <${name}`).not.toMatch(new RegExp(`<${name}[\\s/>]`));
        expect(body, `${path}: ${name}`).toMatch(new RegExp(`as=\\{[^}]*\\b${name}\\b[^}]*\\}`));
        usages++;
      }
    }
    expect(usages).toBeGreaterThan(0);
  });

  it('the wrapper: Bulk / currentColor / 24 defaults, overridable, typed with iconsax-react types', () => {
    const body = files({ kind: 'frontend', front: 'vite', frontExtras: ['icons'] })
      .get('src/components/icon.tsx')!
      .data.toString();
    expect(body).toContain("import type { Icon as IconsaxIcon, IconProps as IconsaxIconProps } from 'iconsax-react';");
    expect(body).toContain("variant = 'Bulk', color = 'currentColor', size = 24, ...props");
    expect(body).toContain('<Component variant={variant} color={color} size={size} {...props} />');
    expect(body).not.toMatch(/'use client'/);
  });

  it.each([
    ['vite', { kind: 'frontend', front: 'vite', frontExtras: ['query', 'shadcn', 'forms'] }],
    ['next', { kind: 'frontend', front: 'next', frontExtras: ['query', 'shadcn', 'forms'] }],
    ['nextfs', { kind: 'fullstack', front: 'next', back: 'next', db: 'postgres', backExtras: EVERY_BACK, frontExtras: [] }],
    ['vite + express', { kind: 'fullstack', front: 'vite', back: 'express', db: 'postgres', frontExtras: ['shadcn'] }],
  ] as [string, PartialAnswers][])('%s without icons: no wrapper, no iconsax', (_label, answers) => {
    for (const [path, file] of files(answers)) {
      expect(path).not.toMatch(/components\/icon\.tsx$/);
      if (!path.endsWith('.md')) expect(file.data.toString(), path).not.toContain('iconsax');
    }
  });
});
