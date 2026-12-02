/**
 * Template layers → files (docs/DESIGN.md §3 "Templates").
 *
 * - A layer is a directory under `templates/`; layers are applied in order and later files win.
 * - `*.eta` files are rendered with Eta (`it` = the data object) and lose the suffix; other files are
 *   copied byte for byte (executable bits kept). A line holding only a `<% … %>` tag vanishes from the
 *   output (see controlLines); `<%= %>` / `<%~ %>` never trim.
 * - Renames: `_gitignore` → `.gitignore`, `_npmrc` → `.npmrc`, `_github` → `.github`, `__name__` → the
 *   project slug. `_env.example` files are ignored (env files come from `Stack.env()`).
 * - A rendered file whose output is only whitespace is not written, and removes the file an earlier layer
 *   put at the same path: a template can opt out.
 *
 * Rendering is pure (returns a map); `writeFiles` does the I/O. Dry runs and tests use the map.
 */
import { accessSync, chmodSync, constants, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Eta } from 'eta';

export type OutFile = { data: string | Buffer; mode: number };
/** Output path (POSIX, relative to the project root or the app dir) → file. */
export type FileMap = Map<string, OutFile>;

const RENAMES: Record<string, string> = { _gitignore: '.gitignore', _npmrc: '.npmrc', _github: '.github' };
const IGNORED = new Set(['_env.example', '.DS_Store', '.gitkeep']);

/**
 * Files an app must NOT write when it is one side of the monorepo (`ctx.role !== 'standalone'`): the
 * workspace root owns them (see docs/STACKS.md "Monorepo"). Matched against the app-relative output path;
 * a trailing `/` means a whole directory. The engine enforces this list, so a stack may keep these files in
 * its standalone layers without checking the role itself. `.prettierignore` stays in the app: Prettier only
 * reads the one in the folder it runs from (each app's `format:check` runs in the app).
 */
export const ROOT_ONLY: readonly string[] = [
  '.github/',
  '.gitignore',
  '.npmrc',
  '.prettierrc',
  'docker-compose.yml',
  'compose.yaml',
  'pnpm-workspace.yaml',
  'package-lock.json',
  'pnpm-lock.yaml',
  '.vscode/',
];

export const isRootOnly = (path: string) =>
  ROOT_ONLY.some((p) => (p.endsWith('/') ? path.startsWith(p) : path === p));

/** The package's `templates/` folder, from src/engine (dev, tests) or dist (built CLI). `FORGE_TEMPLATES` overrides. */
export function templatesDir(): string {
  if (process.env.FORGE_TEMPLATES) return process.env.FORGE_TEMPLATES;
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 5; i++) {
    if (existsSync(join(dir, 'templates')) && existsSync(join(dir, 'package.json'))) return join(dir, 'templates');
    dir = dirname(dir);
  }
  throw new Error('forge: cannot find its templates/ folder (broken install?)');
}

let eta: Eta | null = null;
const getEta = (views: string) => {
  if (!eta || eta.config.views !== views) {
    // No auto-trimming: `<%= %>` / `<%~ %>` keep the text around them as is. Control lines are trimmed
    // by controlLines() instead.
    eta = new Eta({ views, autoEscape: false, autoTrim: false, useWith: false, varName: 'it' });
  }
  return eta;
};

const CONTROL_LINE = /^[ \t]*<%(?![=~])(.*?)-?%>[ \t]*$/gm;

/**
 * A line that holds nothing but an evaluate tag (`<% if (it.query) { %>`, `<% } %>`) disappears from the
 * output, indentation and newline included, so conditionals leave no blank lines behind. Output tags
 * (`<%= %>`, `<%~ %>`) never trim anything.
 */
export function controlLines(template: string): string {
  return template.replace(CONTROL_LINE, (_line, code: string) => `<%${code}-%>`);
}

/** Every file under `dir`, as POSIX paths relative to it, sorted (deterministic output). */
function walk(dir: string, base = dir): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, base));
    else if (entry.isFile()) out.push(relative(base, full).split(sep).join(posix.sep));
  }
  return out;
}

/** Template path inside a layer → output path (renames applied, `.eta` dropped). */
export function outputPath(templatePath: string, slug: string): string {
  // `.eta` comes off first, so a rendered `_gitignore.eta` is renamed too.
  return templatePath
    .replace(/\.eta$/, '')
    .split('/')
    .map((segment) => RENAMES[segment] ?? segment.replaceAll('__name__', slug))
    .join('/');
}

export type RenderInput = {
  layers: readonly string[];
  /** Eta's `it`. */
  data: Record<string, unknown>;
  /** Replaces `__name__` in paths. */
  slug: string;
  /** Output paths to leave out (e.g. ROOT_ONLY files of a monorepo app). */
  skip?: (path: string) => boolean;
  /** Defaults to the package's templates/ folder. */
  root?: string;
};

export function renderLayers({ layers, data, slug, skip, root = templatesDir() }: RenderInput): FileMap {
  const files: FileMap = new Map();
  for (const layer of layers) {
    const layerDir = join(root, layer);
    if (!existsSync(layerDir) || !statSync(layerDir).isDirectory()) {
      throw new Error(`forge: template layer "${layer}" does not exist (${layerDir})`);
    }
    for (const rel of walk(layerDir)) {
      const name = rel.split('/').pop()!;
      if (IGNORED.has(name)) continue;
      const out = outputPath(rel, slug);
      if (skip?.(out)) continue;
      const full = join(layerDir, rel);
      const mode = statSync(full).mode & 0o777;
      if (!rel.endsWith('.eta')) {
        files.set(out, { data: readFileSync(full), mode });
        continue;
      }
      let text: string;
      try {
        text = getEta(root).renderString(controlLines(readFileSync(full, 'utf8')), data);
      } catch (error) {
        throw new Error(`forge: cannot render ${layer}/${rel}: ${(error as Error).message}`);
      }
      if (text.trim() === '') files.delete(out);
      else files.set(out, { data: text, mode });
    }
  }
  return files;
}

/** Copies `files` into `map` under `prefix` ('.' = no prefix). */
export function mergeInto(map: FileMap, files: FileMap, prefix: string): FileMap {
  for (const [path, file] of files) map.set(prefix === '.' || prefix === '' ? path : `${prefix}/${path}`, file);
  return map;
}

/** Writes every file under `rootDir` (creating folders). */
export function writeFiles(rootDir: string, files: FileMap): void {
  for (const [path, file] of files) {
    const full = join(rootDir, ...path.split('/'));
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, file.data);
    chmodSync(full, file.mode || 0o644);
  }
}

/** A tree view of the paths, for `--dry-run`. */
export function fileTree(paths: readonly string[]): string {
  const sorted = [...paths].sort();
  const lines: string[] = [];
  const seen = new Set<string>();
  for (const path of sorted) {
    const parts = path.split('/');
    for (let i = 0; i < parts.length; i++) {
      const key = parts.slice(0, i + 1).join('/');
      if (seen.has(key)) continue;
      seen.add(key);
      lines.push(`${'  '.repeat(i)}${parts[i]}${i < parts.length - 1 ? '/' : ''}`);
    }
  }
  return lines.join('\n');
}

/** A folder as the person typed it: `./shop` below cwd, the absolute path elsewhere. */
export function shownPath(cwd: string, dir: string): string {
  const rel = relative(cwd, dir);
  if (!rel) return '.';
  return rel.startsWith('..') || /^[/\\]|^[A-Za-z]:/.test(rel) ? dir : `./${rel.split(sep).join('/')}`;
}

const writable = (dir: string) => {
  try {
    accessSync(dir, constants.W_OK);
    return true;
  } catch {
    return false;
  }
};

/**
 * The target folder must not exist or must be empty (a stray .DS_Store is fine), and forge must be able to
 * write it (the folder itself, or the closest existing parent it would be created in).
 */
export function targetError(dir: string, shown = dir): string | null {
  if (!existsSync(dir)) {
    let parent = dirname(dir);
    while (!existsSync(parent) && dirname(parent) !== parent) parent = dirname(parent);
    return writable(parent) ? null : `Cannot create ${shown}: ${parent} is not writable.`;
  }
  if (!statSync(dir).isDirectory()) return `${shown} exists and is not a folder.`;
  const entries = readdirSync(dir).filter((e) => e !== '.DS_Store');
  if (entries.length) return `${shown} already exists and is not empty. Pick another name or empty it first.`;
  return writable(dir) ? null : `Cannot write into ${shown}: the folder is not writable.`;
}
