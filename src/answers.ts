import { resolve } from 'node:path';

/**
 * What the user chose, its defaults and its validation. No I/O, so every rule is unit-tested.
 * The shape of `Answers` is binding (docs/DESIGN.md §3): stacks and the monorepo read it.
 */
export type Kind = 'fullstack' | 'backend' | 'frontend';
export type Front = 'next' | 'vite';
export type Back = 'nest' | 'express' | 'fastapi' | 'go' | 'next'; // 'next' = Next.js full stack alone
export type Db = 'postgres' | 'sqlite' | 'none';
export type BackExtra = 'example' | 'auth' | 'docker' | 'ci' | 'ratelimit';
export type FrontExtra = 'query' | 'shadcn' | 'forms' | 'icons';
export type Pm = 'npm' | 'pnpm';
/** Front + back only: one Turborepo workspace, or two self-contained folders (web/ + api/). */
export type Layout = 'turbo' | 'folders';
export type Answers = {
  name: string;
  dir: string;
  kind: Kind;
  front: Front | null;
  back: Back | null;
  db: Db;
  backExtras: BackExtra[];
  frontExtras: FrontExtra[];
  /** Set only for a full stack with a separate front and back (null otherwise). */
  layout: Layout | null;
  pm: Pm;
  install: boolean;
  git: boolean;
};

/** What flags or prompts gave so far. `undefined` = not answered yet (a default applies). */
export type PartialAnswers = { [K in keyof Answers]?: Answers[K] };

export const KINDS: readonly Kind[] = ['fullstack', 'backend', 'frontend'];
export const FRONTS: readonly Front[] = ['next', 'vite'];
export const BACKS: readonly Back[] = ['nest', 'express', 'fastapi', 'go', 'next'];
export const DBS: readonly Db[] = ['postgres', 'sqlite', 'none'];
export const BACK_EXTRAS: readonly BackExtra[] = ['example', 'ratelimit', 'auth', 'docker', 'ci'];
export const FRONT_EXTRAS: readonly FrontExtra[] = ['query', 'shadcn', 'forms', 'icons'];
export const PMS: readonly Pm[] = ['npm', 'pnpm'];
export const LAYOUTS: readonly Layout[] = ['turbo', 'folders'];

/** Checked by default in the prompts and taken by `--yes`. */
export const DEFAULT_BACK_EXTRAS: readonly BackExtra[] = ['example', 'ratelimit', 'auth'];
export const DEFAULT_FRONT_EXTRAS: readonly FrontExtra[] = ['query', 'shadcn', 'forms', 'icons'];
/** Extras that need a database: not offered (and refused) with `db: 'none'`. */
export const DB_EXTRAS: readonly BackExtra[] = ['example', 'auth'];

export const LABELS = {
  kind: { fullstack: 'Full stack', backend: 'Backend only', frontend: 'Frontend only' },
  front: { next: 'Next.js', vite: 'Vite (React)' },
  back: { nest: 'NestJS', express: 'Express', fastapi: 'FastAPI', go: 'Go', next: 'Next.js (API inside Next)' },
  db: { postgres: 'PostgreSQL', sqlite: 'SQLite', none: 'None' },
  backExtras: {
    example: 'Example resource (projects CRUD)',
    ratelimit: 'Rate limiting',
    auth: 'Auth',
    docker: 'Docker + Compose',
    ci: 'GitHub Actions CI',
  },
  frontExtras: {
    query: 'TanStack Query',
    shadcn: 'shadcn/ui',
    forms: 'Forms (react-hook-form + zod)',
    icons: 'Iconsax icons',
  },
  layout: {
    turbo: 'Turborepo: one install and one dev command from the root',
    folders: 'Two separate folders: install and run each one on its own',
  },
} as const;

/** A user-facing error: the CLI prints the message and exits 1 (no stack trace). */
export class ForgeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ForgeError';
  }
}

/** npm-safe slug: lowercase letters, digits, `-`, `.` and `_`; starts with a letter or digit; ≤ 214 chars. */
const SLUG = /^[a-z0-9][a-z0-9._-]*$/;
const RESERVED = new Set(['node_modules', 'favicon.ico', 'apps', 'packages', 'templates', 'src', 'test']);

/** Why `name` can't be a project name, or null when it's fine. */
export function nameError(name: string): string | null {
  if (!name) return 'Give the project a name.';
  if (name.length > 214) return 'Keep the name under 214 characters.';
  if (!SLUG.test(name)) {
    return 'Use lowercase letters, digits, "-", "." or "_", starting with a letter or a digit (e.g. my-app).';
  }
  if (name.endsWith('.') || name.includes('..')) return 'The name cannot end with "." or contain "..".';
  if (RESERVED.has(name)) return `"${name}" is reserved: pick another name.`;
  return null;
}

/** The package manager that launched forge (`npm_config_user_agent`, e.g. "pnpm/10.0.0 npm/? node/v24"), else npm. */
export function detectPm(userAgent: string | undefined): Pm {
  return userAgent?.startsWith('pnpm/') ? 'pnpm' : 'npm';
}

const dedupe = <T>(list: readonly T[], order: readonly T[]): T[] => order.filter((x) => list.includes(x));

/**
 * Rules that hold for partial answers too (flags are checked before any prompt, so a wrong combination
 * fails fast). Returns every problem found, in a stable order.
 */
export function partialErrors(p: PartialAnswers): string[] {
  const errors: string[] = [];
  if (p.name !== undefined) {
    const e = nameError(p.name);
    if (e) errors.push(`Invalid name "${p.name}": ${e}`);
  }
  if (p.kind === 'backend' && p.front) errors.push('--front does not apply to a backend-only project (--kind backend).');
  if (p.kind === 'frontend' && p.back) errors.push('--back does not apply to a frontend-only project (--kind frontend).');
  if (p.kind === 'frontend' && p.db && p.db !== 'none') {
    errors.push('A frontend-only project has no database: drop --db or use --db none.');
  }
  if (p.kind === 'frontend' && p.backExtras?.length) {
    errors.push('--back-extras does not apply to a frontend-only project (--kind frontend).');
  }
  if (p.kind === 'backend' && p.frontExtras?.length) {
    errors.push('--front-extras does not apply to a backend-only project (--kind backend).');
  }
  if (p.back === 'next' && p.kind && p.kind !== 'fullstack') {
    errors.push('--back next is the Next.js full-stack app: use it with --kind fullstack.');
  }
  if (p.back === 'next' && p.front === 'vite') {
    errors.push('--back next (Next.js full stack) has its own frontend: use --front next or drop --front.');
  }
  if (p.layout) {
    if (p.kind && p.kind !== 'fullstack') {
      errors.push('--layout applies only to a full stack with a separate frontend and backend (--kind fullstack).');
    } else if (p.back === 'next') {
      errors.push('--back next is one Next.js app: --layout applies only to a separate frontend + backend (nest, express, fastapi or go).');
    }
  }
  if (p.db === 'none' && p.backExtras) {
    const needDb = p.backExtras.filter((x) => DB_EXTRAS.includes(x));
    if (needDb.length) errors.push(`${needDb.join(' and ')} need${needDb.length === 1 ? 's' : ''} a database: pick --db postgres or sqlite, or drop ${needDb.join(', ')}.`);
  }
  return errors;
}

/**
 * The rules on what the flags (or the prompts so far) gave, with the kind forge would infer when none is
 * given: an inferred kind follows the same rules as an explicit one, so no flag is ever silently ignored.
 */
export function flagErrors(p: PartialAnswers): string[] {
  const kind = p.kind ?? inferKind(p);
  const errors = partialErrors({ ...p, kind });
  if (p.pm && kind === 'backend' && (p.back === 'fastapi' || p.back === 'go')) {
    errors.push(`--pm does not apply to a ${LABELS.back[p.back]} backend (no JavaScript app): drop --pm.`);
  }
  if (p.kind === undefined && errors.length > partialErrors(p).length) {
    errors.push(`No --kind given: the flags make this ${LABELS.kind[kind].toLowerCase()} (--kind ${kind}). Pass --kind to choose another.`);
  }
  return errors;
}

/** Every rule on complete answers. Returns the problems (empty = valid). */
export function answersErrors(a: Answers): string[] {
  const errors = partialErrors(a);
  if (a.kind === 'fullstack' && (!a.front || !a.back)) errors.push('A full-stack project needs a frontend and a backend.');
  if (a.kind === 'backend' && !a.back) errors.push('A backend-only project needs --back.');
  if (a.kind === 'frontend' && !a.front) errors.push('A frontend-only project needs --front.');
  if (!a.dir) errors.push('Missing target folder.');
  return [...new Set(errors)];
}

/** Throws a ForgeError listing every problem. */
export function assertValid(a: Answers): Answers {
  const errors = answersErrors(a);
  if (errors.length) throw new ForgeError(errors.join('\n'));
  return a;
}

/**
 * Fill what's missing with the defaults, normalise (dedupe/order extras, drop extras that don't apply)
 * and validate. `--yes` and non-interactive runs go through here; the prompts produce complete answers
 * and go through it too, so both paths share the rules.
 *
 * Defaults: kind from the flags given (inferKind);
 * front next; back next (Next alone) for a full stack with a Next front and no --layout, nest otherwise; db
 * postgres (none for a frontend); default extras; layout turbo (front + back only); pm from the launcher;
 * install and git on.
 */
export function resolveAnswers(p: PartialAnswers, env: { cwd: string; userAgent?: string }): Answers {
  const early = flagErrors(p);
  if (early.length) throw new ForgeError(early.join('\n'));

  const name = p.name ?? 'my-app';
  const kind: Kind = p.kind ?? inferKind(p);
  let front: Front | null = null;
  let back: Back | null = null;
  if (kind === 'frontend') front = p.front ?? 'next';
  if (kind === 'backend') back = p.back ?? 'nest';
  if (kind === 'fullstack') {
    front = p.front ?? 'next';
    // --layout means a separate front + back: never Next alone.
    back = p.back ?? (front === 'next' && !p.layout ? 'next' : 'nest');
  }
  const db: Db = kind === 'frontend' ? 'none' : (p.db ?? 'postgres');
  const hasBack = back !== null;
  const hasFront = front !== null;
  let backExtras = hasBack ? dedupe(p.backExtras ?? DEFAULT_BACK_EXTRAS, BACK_EXTRAS) : [];
  // Defaults never include a database extra the user can't have; an explicit one was refused above.
  if (db === 'none') backExtras = backExtras.filter((x) => !DB_EXTRAS.includes(x));
  const frontExtras = hasFront ? dedupe(p.frontExtras ?? DEFAULT_FRONT_EXTRAS, FRONT_EXTRAS) : [];

  const answers: Answers = {
    name,
    dir: p.dir ?? resolve(env.cwd, name),
    kind,
    front,
    back,
    db,
    backExtras,
    frontExtras,
    layout: isSeparate({ kind, back }) ? (p.layout ?? 'turbo') : null,
    pm: p.pm ?? detectPm(env.userAgent),
    install: p.install ?? true,
    git: p.git ?? true,
  };
  return assertValid(answers);
}

/** Next.js full stack alone (one app, API inside Next). */
export const isNextAlone = (a: Pick<Answers, 'kind' | 'back'>) => a.kind === 'fullstack' && a.back === 'next';
/** Separate front + back (either layout). */
export const isSeparate = (a: Pick<Answers, 'kind' | 'back'>) => a.kind === 'fullstack' && a.back !== 'next';
type LayoutOf = Pick<Answers, 'kind' | 'back'> & { layout?: Layout | null };
/** Separate front + back in one Turborepo workspace (the default layout). */
export const isMonorepo = (a: LayoutOf) => isSeparate(a) && a.layout !== 'folders';
/** Separate front + back as two self-contained folders, web/ and api/ (`--layout folders`). */
export const isFolders = (a: LayoutOf) => isSeparate(a) && a.layout === 'folders';

/**
 * The kind when --kind is not given: --layout → full stack; --back (not next) without --front → backend;
 * --front without --back, --db (other than none) or --back-extras → frontend; anything else → full stack.
 */
export function inferKind(p: PartialAnswers): Kind {
  if (p.layout) return 'fullstack';
  if (p.back && p.back !== 'next' && !p.front) return 'backend';
  if (p.front && !p.back && (p.db === undefined || p.db === 'none') && !p.backExtras?.length) return 'frontend';
  return 'fullstack';
}
