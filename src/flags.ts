/**
 * argv → partial answers + CLI switches (node:util parseArgs). Unknown flags and bad values throw a
 * ForgeError (the CLI prints it and exits 1). Combination rules live in answers.ts.
 */
import { parseArgs } from 'node:util';
import {
  BACK_EXTRAS,
  type BackExtra,
  BACKS,
  DBS,
  DEFAULT_BACK_EXTRAS,
  DEFAULT_FRONT_EXTRAS,
  FRONT_EXTRAS,
  type FrontExtra,
  FRONTS,
  ForgeError,
  KINDS,
  LAYOUTS,
  type PartialAnswers,
  PMS,
} from './answers';

export type Flags = {
  partial: PartialAnswers;
  yes: boolean;
  dryRun: boolean;
  help: boolean;
  version: boolean;
};

const OPTIONS = {
  kind: { type: 'string' },
  front: { type: 'string' },
  back: { type: 'string' },
  db: { type: 'string' },
  'back-extras': { type: 'string' },
  'front-extras': { type: 'string' },
  layout: { type: 'string' },
  pm: { type: 'string' },
  install: { type: 'boolean' },
  'no-install': { type: 'boolean' },
  git: { type: 'boolean' },
  'no-git': { type: 'boolean' },
  yes: { type: 'boolean', short: 'y' },
  'dry-run': { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
  version: { type: 'boolean', short: 'v' },
} as const;

function oneOf<T extends string>(flag: string, value: string | undefined, allowed: readonly T[]): T | undefined {
  if (value === undefined) return undefined;
  if (!(allowed as readonly string[]).includes(value)) {
    throw new ForgeError(`--${flag} must be one of ${allowed.join(', ')} (got "${value}").`);
  }
  return value as T;
}

/** "a,b" → ['a','b']; "" or "none" → []; validates each item. */
function list<T extends string>(flag: string, value: string | undefined, allowed: readonly T[]): T[] | undefined {
  if (value === undefined) return undefined;
  const items = value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (items.length === 1 && items[0] === 'none') return [];
  if (items.includes('none')) {
    throw new ForgeError(`--${flag}: none cannot be combined with other extras (got "${value}"). Use none alone, or list the extras.`);
  }
  const bad = items.filter((i) => !(allowed as readonly string[]).includes(i));
  if (bad.length) throw new ForgeError(`--${flag}: unknown ${bad.join(', ')}. Choose from ${allowed.join(', ')} (or none).`);
  return [...new Set(items)] as T[];
}

export function parseFlags(argv: readonly string[]): Flags {
  let parsed;
  try {
    parsed = parseArgs({ args: [...argv], options: OPTIONS, allowPositionals: true, strict: true });
  } catch (error) {
    const message = (error as Error).message.replace(/\. To specify a positional argument starting with a '-'.*$/s, '.');
    throw new ForgeError(`${message}\nRun forge --help to see the options.`);
  }
  const { values: v, positionals } = parsed;
  if (positionals.length > 1) {
    throw new ForgeError(`Expected one project name, got ${positionals.length}: ${positionals.join(' ')}`);
  }
  if (v.install && v['no-install']) throw new ForgeError('--install and --no-install cannot be used together.');
  if (v.git && v['no-git']) throw new ForgeError('--git and --no-git cannot be used together.');

  const partial: PartialAnswers = {};
  if (positionals[0] !== undefined) partial.name = positionals[0];
  const kind = oneOf('kind', v.kind, KINDS);
  if (kind) partial.kind = kind;
  const front = oneOf('front', v.front, FRONTS);
  if (front) partial.front = front;
  const back = oneOf('back', v.back, BACKS);
  if (back) partial.back = back;
  const db = oneOf('db', v.db, DBS);
  if (db) partial.db = db;
  const backExtras = list<BackExtra>('back-extras', v['back-extras'], BACK_EXTRAS);
  if (backExtras) partial.backExtras = backExtras;
  const frontExtras = list<FrontExtra>('front-extras', v['front-extras'], FRONT_EXTRAS);
  if (frontExtras) partial.frontExtras = frontExtras;
  const layout = oneOf('layout', v.layout, LAYOUTS);
  if (layout) partial.layout = layout;
  const pm = oneOf('pm', v.pm, PMS);
  if (pm) partial.pm = pm;
  if (v['no-install']) partial.install = false;
  else if (v.install) partial.install = true;
  if (v['no-git']) partial.git = false;
  else if (v.git) partial.git = true;

  return {
    partial,
    yes: v.yes ?? false,
    dryRun: v['dry-run'] ?? false,
    help: v.help ?? false,
    version: v.version ?? false,
  };
}

export function helpText(version: string): string {
  return `forge ${version}: start a new project from your own conventions.

Usage
  forge [name] [options]

  Asks what you are building (or takes it from the options), writes the project into ./<name>,
  installs it, prepares its database and makes a first commit.

What to build
  --kind <kind>            fullstack | backend | frontend (default: from the other flags, see below)
  --front <front>          next | vite
  --back <back>            nest | express | fastapi | go | next (next = Next.js full stack, API inside Next)
  --db <db>                postgres | sqlite | none (not for a frontend-only project)
  --back-extras <list>     comma list of ${BACK_EXTRAS.join(', ')}, or none
                           default: ${DEFAULT_BACK_EXTRAS.join(',')} (example and auth need a database)
  --front-extras <list>    comma list of ${FRONT_EXTRAS.join(', ')}, or none
                           default: ${DEFAULT_FRONT_EXTRAS.join(',')}
  --layout <layout>        turbo | folders: how a separate frontend + backend live (default: turbo)
                           turbo   = one Turborepo: one install and one dev command from the root
                           folders = web/ + api/, two separate apps: install and run each one on its own

Setup
  --pm <pm>                npm | pnpm (default: the one that launched forge, else npm)
  --no-install             write the files only (no dependency install, no post steps)
  --no-git                 do not initialise a git repository (skipped anyway inside a repository)
  --install, --git         the defaults, to answer those questions without --yes

Run
  -y, --yes                no questions: take the defaults for everything not given
  --dry-run                print the files and the steps, write nothing
  -h, --help               show this help
  -v, --version            show the version

Examples
  forge                                         ask everything
  forge shop --kind fullstack --front next --back next --db postgres
  forge api --kind backend --back fastapi --db sqlite --back-extras example,auth
  forge web --kind frontend --front vite --front-extras query,icons --yes
  forge app --front vite --back nest --dry-run --yes
  forge app --front next --back fastapi --layout folders --yes

Without --kind, forge reads the other flags: --back alone → backend; --front alone → frontend; --front with
--back, --db postgres|sqlite or --back-extras → full stack; --layout → full stack with a separate backend.

Without a TTY (CI, pipes) forge never asks: missing answers take their defaults.
`;
}
