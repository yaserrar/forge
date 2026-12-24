/**
 * The web app's side of a front + back project (ctx.backend set). Owner: the Compose agent.
 * Used by the next-frontend and vite stacks: what they add to talk to their backend (docs/STACKS.md "Monorepo").
 * Two layouts: the Turborepo (ctx.role 'web', `workspace`: contracts from packages/shared, images built from the
 * workspace root) or two folders (ctx.role 'standalone' in web/: contracts copied to src/contracts by
 * src/folders.ts, images built from web/).
 *
 * Layers shared by both web stacks (templates/web-paired/<layer>, framework differences behind `it.next`):
 *   web-paired/inputs         plain field/input/label/textarea + form-errors (zodFieldErrors): there is a form
 *   web-paired/shadcn-next    Next.js + shadcn: field/input/label/separator/textarea/dialog (forms-shadcn's)
 *   web-paired/shadcn-example shadcn alert-dialog (delete confirmation)
 *   web-paired/common         types, schemas, services, hooks and components of the auth and projects screens
 *   web-paired/openapi/<set>  FastAPI backend: src/types/api.gen.ts as `gen:api` writes it for that API
 */
import type { Ctx } from './types';
import { monorepoVersions, nestVersions } from '../versions';

export type PairedFlags = {
  /** ctx.backend is set. */
  paired: boolean;
  /** A member of the Turborepo (role 'web'); false in the folders layout (web/ is a standalone app). */
  workspace: boolean;
  /** The web app is Next.js (else Vite). */
  next: boolean;
  auth: boolean;
  /** Better Auth inside a Nest / Express API (`/api/auth/*`, its client). */
  betterAuth: boolean;
  /** FastAPI's or Go's own auth: JWT in an httpOnly cookie, `/api/auth/{register,login,logout,me}`. */
  jwtAuth: boolean;
  example: boolean;
  /** Screens beyond the home page (auth or the projects example): routing, forms, inputs. */
  screens: boolean;
  /** Types come from the TypeScript API's zod contract: packages/shared, or its copy in src/contracts (folders). */
  shared: boolean;
  /** Types come from the API's OpenAPI schema (FastAPI): `gen:api` writes src/types/api.gen.ts. */
  openapi: boolean;
  /** Go API: the web app declares the API's JSON itself (the same camelCase shape as the TypeScript contract). */
  go: boolean;
  /** `@<name>/shared` */
  sharedName: string;
  /** Module the web app imports the contract from: `@<name>/shared`, or `~/contracts` in the folders layout. */
  contractsFrom: string;
  /** Where that contract lives, for comments: `@<name>/shared (packages/shared)` or `src/contracts (…)`. */
  contractsWhere: string;
  /** The API's folder from the project root, for comments: `apps/api`, or `api` in the folders layout. */
  apiDir: string;
  /** The same, as the UI shows it: `apps/api` or `api/`. */
  apiFolder: string;
  /** Where signing in leads and what the proxy / route guard protects. */
  privatePath: '/projects' | '/dashboard';
  /** The docker extra: the web app's Dockerfile (Turborepo: built from the workspace root with turbo prune). */
  pairedDocker: boolean;
};

export function pairedFlags(ctx: Ctx, framework: 'next' | 'vite'): PairedFlags {
  const b = ctx.backend;
  const auth = b?.auth ?? null;
  const example = b?.example ?? false;
  const workspace = b !== null && ctx.role === 'web';
  const sharedName = `@${ctx.answers.name}/shared`;
  return {
    paired: b !== null,
    workspace,
    next: framework === 'next',
    auth: auth !== null,
    betterAuth: auth === 'better-auth',
    jwtAuth: auth === 'fastapi-jwt' || auth === 'go-jwt',
    example,
    screens: auth !== null || example,
    shared: b?.shared ?? false,
    openapi: b !== null && b.stack === 'fastapi',
    go: b?.stack === 'go',
    sharedName,
    contractsFrom: workspace ? sharedName : '~/contracts',
    apiDir: workspace || b === null ? 'apps/api' : 'api',
    apiFolder: workspace || b === null ? 'apps/api' : 'api/',
    contractsWhere: workspace ? `${sharedName} (packages/shared)` : 'src/contracts (a copy of ../api/src/contracts)',
    privatePath: example ? '/projects' : '/dashboard',
    pairedDocker: b !== null && ctx.answers.backExtras.includes('docker'),
  };
}

/** The `web-paired/openapi/<set>` layer: which operations the FastAPI app has. */
export function openapiSet(f: PairedFlags): string {
  const parts = [f.auth && 'auth', f.example && 'example'].filter(Boolean);
  return parts.length ? parts.join('-') : 'base';
}

/** Shared layers, in order, around the stack's own (see each stack's layers()). */
export function pairedInputLayers(f: PairedFlags): string[] {
  return f.screens ? ['web-paired/inputs'] : [];
}

export function pairedLayers(f: PairedFlags, front: { shadcn: boolean }): string[] {
  if (!f.paired) return [];
  const layers: string[] = [];
  if (f.screens && front.shadcn && f.next) layers.push('web-paired/shadcn-next');
  if (f.example && front.shadcn) layers.push('web-paired/shadcn-example');
  if (f.screens) layers.push('web-paired/common');
  if (f.openapi) layers.push(`web-paired/openapi/${openapiSet(f)}`);
  return layers;
}

/** What a paired web app adds to its package.json (dependencies, devDependencies, scripts). */
export function pairedPackage(ctx: Ctx, framework: 'next' | 'vite', web: { zod: string; sonner: string }) {
  const f = pairedFlags(ctx, framework);
  const deps: Record<string, string> = {};
  const dev: Record<string, string> = {};
  const scripts: Record<string, string> = {};
  if (!f.paired) return { deps, dev, scripts };
  // pnpm: workspace protocol; npm: any version (the workspace package is linked). Folders: a copy in src/contracts.
  if (f.shared && f.workspace) deps[f.sharedName] = ctx.pm === 'pnpm' ? 'workspace:*' : '*';
  // Forms of the auth and projects screens validate with zod (also without the forms extra).
  if (f.screens) deps.zod = web.zod;
  // The projects screen confirms with toasts (the Vite app only has sonner with query or shadcn).
  if (f.example) deps.sonner = web.sonner;
  if (f.betterAuth) deps['better-auth'] = nestVersions['better-auth'];
  if (f.screens && framework === 'vite') deps['react-router'] = monorepoVersions['react-router'];
  if (f.auth && framework === 'next') deps['server-only'] = monorepoVersions['server-only'];
  if (f.openapi) {
    // The API writes apps/api/openapi.json (its `openapi` script); the root `gen:api` runs both. Run through
    // npx / pnpm dlx, not a devDependency: openapi-typescript peers on TypeScript 5, the Vite app has 7.
    const gen = `openapi-typescript@${monorepoVersions['openapi-typescript']} ../api/openapi.json -o src/types/api.gen.ts`;
    scripts['gen:api'] = `${ctx.pm === 'npm' ? 'npx --yes' : 'pnpm dlx'} ${gen} && prettier --write src/types/api.gen.ts`;
  }
  return { deps, dev, scripts };
}

/** Sorted copy, in the order `pick()` (src/versions.ts) writes dependency maps. */
export const sorted = (record: Record<string, string>) =>
  Object.fromEntries(Object.entries(record).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
