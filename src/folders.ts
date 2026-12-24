/**
 * The `folders` layout of a full-stack front + back project (`--layout folders`, user request 2026-12-03):
 * two self-contained apps side by side, `web/` and `api/`, each installed and run from inside its own folder.
 * No root package.json, no turbo.json, no packages/. Same shape as src/monorepo.ts, for the project root.
 *
 * How it is applied (src/plan.ts):
 * 1. Each app renders as a STANDALONE app (`ctx.role === 'standalone'`) into its folder (`api`, `web`): its
 *    own package.json or requirements*.txt + .venv, lockfile, .gitignore, .npmrc, Prettier config,
 *    pnpm-workspace.yaml (pnpm build approvals), README, .env. The web app has `ctx.backend` set, so it gets
 *    the same auth screens / projects screen / API types as in the Turborepo (src/stacks/paired.ts, with
 *    `workspace: false`). The engine leaves out FOLDERS_ROOT_ONLY files (.github/, docker-compose.yml,
 *    compose.yaml): the project root owns those.
 * 2. Then `layers(f)` render at the project root with `it = { ...f, ...vars(f), answers }`:
 *      folders/base     README.md (two terminals), .gitignore
 *      folders/docker   docker-compose.yml: database + api (built from ./api) + web (built from ./web)
 *      folders/ci       .github/workflows/ci.yml: one job per folder (the api job is the API's own
 *                       standalone workflow, moved into `api/`)
 * 3. `finish(f, files)`: TypeScript API with screens: the zod contracts of api/src/contracts are copied to
 *    web/src/contracts (headers on both sides say to keep them in sync); the web app imports `~/contracts`.
 * 4. Steps: no root install; each app's install()/post()/checks() run in its folder. `checks(f)` adds the
 *    FastAPI gen:api round trip (api: python -m app.openapi; web: gen:api, typecheck).
 */
import type { Answers } from './answers';
import { type FileMap, renderLayers } from './engine/render';
import { getStack } from './stacks';
import { ALEMBIC_SCRIPTS, installCommands } from './stacks/fastapi';
import { GO_DB_SCRIPTS } from './stacks/go';
import { runCommand } from './stacks/shared';
import type { Ctx, EnvVar, StackId, Step } from './stacks/types';
import { fastapiVersions, goVersions, monorepoVersions } from './versions';

export type FoldersCtx = {
  answers: Answers;
  /** The project slug. */
  name: string;
  pm: 'npm' | 'pnpm';
  ports: Ctx['ports'];
  python: Ctx['python'];
  api: { stack: StackId; ctx: Ctx };
  web: { stack: StackId; ctx: Ctx };
  /** TypeScript API and the web app has screens: web/src/contracts is a copy of api/src/contracts. */
  contracts: boolean;
};

/** Files of an app that the project root owns in the folders layout (matched like ROOT_ONLY). */
export const FOLDERS_ROOT_ONLY: readonly string[] = ['.github/', 'docker-compose.yml', 'compose.yaml'];
export const isFoldersRootOnly = (path: string) =>
  FOLDERS_ROOT_ONLY.some((p) => (p.endsWith('/') ? path.startsWith(p) : path === p));

export type FoldersFlags = {
  front: 'next' | 'vite';
  back: 'nest' | 'express' | 'fastapi' | 'go';
  python: boolean;
  go: boolean;
  db: boolean;
  pg: boolean;
  sqlite: boolean;
  auth: boolean;
  example: boolean;
  docker: boolean;
  ci: boolean;
  contracts: boolean;
};

export function foldersFlags(f: FoldersCtx): FoldersFlags {
  const a = f.answers;
  const db = a.db !== 'none';
  return {
    front: f.web.stack === 'vite' ? 'vite' : 'next',
    back: f.api.stack as FoldersFlags['back'],
    python: f.api.stack === 'fastapi',
    go: f.api.stack === 'go',
    db,
    pg: a.db === 'postgres',
    sqlite: a.db === 'sqlite',
    auth: db && a.backExtras.includes('auth'),
    example: db && a.backExtras.includes('example'),
    docker: a.backExtras.includes('docker'),
    ci: a.backExtras.includes('ci'),
    contracts: f.contracts,
  };
}

const lockfile = (pm: FoldersCtx['pm']) => (pm === 'pnpm' ? 'pnpm-lock.yaml' : 'package-lock.json');

/** Replaces `from` once in `text`, or throws: the API's workflow changed shape and the root CI must follow. */
function replaceOnce(text: string, from: string | RegExp, to: string, what: string): string {
  const matches = typeof from === 'string' ? text.split(from).length - 1 : (text.match(new RegExp(from, 'g')) ?? []).length;
  if (matches !== 1) throw new Error(`forge: cannot move the API workflow into the root CI (${what}: ${matches} matches)`);
  return text.replace(from, to);
}

/**
 * The API's own standalone workflow (`.github/workflows/ci.yml`, one `check` job) as the root workflow's
 * `api` job: run steps in `api/`, setup-node / setup-python reading the files in `api/`.
 */
export function apiJob(workflow: string, dir: string, pm: FoldersCtx['pm']): string {
  const start = workflow.indexOf('\njobs:\n');
  if (start < 0) throw new Error('forge: the API workflow has no jobs');
  let job = workflow.slice(start + '\njobs:\n'.length);
  job = replaceOnce(job, /^ {2}check:\n/, '  api:\n', 'job name');
  job = replaceOnce(job, '    runs-on: ubuntu-latest\n', `    runs-on: ubuntu-latest\n    defaults:\n      run:\n        working-directory: ${dir}\n`, 'runs-on');
  if (job.includes('setup-node')) {
    job = replaceOnce(job, `          cache: ${pm}\n`, `          cache: ${pm}\n          cache-dependency-path: ${dir}/${lockfile(pm)}\n`, 'node cache');
  }
  if (job.includes('setup-python')) {
    job = replaceOnce(job, 'python-version-file: .python-version', `python-version-file: ${dir}/.python-version`, 'python version');
    job = replaceOnce(job, 'cache-dependency-path: requirements*.txt', `cache-dependency-path: ${dir}/requirements*.txt`, 'pip cache');
  }
  if (job.includes('setup-go')) {
    job = replaceOnce(job, 'go-version-file: go.mod', `go-version-file: ${dir}/go.mod`, 'go version');
    job = replaceOnce(job, 'cache-dependency-path: go.sum', `cache-dependency-path: ${dir}/go.sum`, 'go cache');
  }
  return job.trimEnd();
}

/** The API rendered standalone, as it would be alone: its workflow becomes the root CI's api job. */
function apiWorkflow(f: FoldersCtx): string {
  const stack = getStack(f.api.stack);
  const ctx = f.api.ctx;
  const files = renderLayers({ layers: stack.layers(ctx), data: { ...ctx, ...stack.vars(ctx), answers: ctx.answers }, slug: f.name });
  const ci = files.get('.github/workflows/ci.yml');
  if (!ci) throw new Error('forge: the API has no workflow to move into the root CI');
  return ci.data.toString();
}

const BACK_LABEL = { nest: 'NestJS', express: 'Express', fastapi: 'FastAPI', go: 'Go' } as const;
const FRONT_LABEL = { next: 'Next.js', vite: 'Vite + React' } as const;

const title = (name: string) => {
  const text = name.split(/[-_.]+/).filter(Boolean).join(' ') || name;
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** Header of a contract file: where its twin lives. */
const contractHeader = {
  api: (file: string) => `// The web app keeps a copy in ../web/src/contracts/${file}: change both together.\n`,
  web: (file: string) => `// A copy of ../api/src/contracts/${file} (the API's contract): keep the two in sync.\n`,
};

export const folders = {
  layers(f: FoldersCtx): string[] {
    const flags = foldersFlags(f);
    const layers = ['folders/base'];
    if (flags.docker) layers.push('folders/docker');
    if (flags.ci) layers.push('folders/ci');
    return layers;
  },

  vars(f: FoldersCtx): Record<string, unknown> {
    const flags = foldersFlags(f);
    const run = (script: string) => runCommand(f.pm, script);
    const install = f.pm === 'npm' ? 'npm install' : 'pnpm install';
    // README "Getting started": [command, comment] rows for each terminal.
    const apiRows: [string, string][] = flags.python
      ? [
          [`cd ${f.api.ctx.dir}`, ''],
          ...installCommands(f.api.ctx).map((c, i): [string, string] => [
            c,
            i === 0 ? 'once: the virtual environment' : 'once, and after a requirements change',
          ]),
          ...(flags.db ? [['.venv/bin/alembic upgrade head', 'apply the migrations'] as [string, string]] : []),
          [`.venv/bin/uvicorn app.main:app --reload --port ${f.ports.api}`, `http://localhost:${f.ports.api}/api/docs`],
        ]
      : flags.go
        ? [
            [`cd ${f.api.ctx.dir}`, ''],
            ['go mod download', 'once'],
            ...(flags.db ? [['go run ./cmd/migrate up', 'apply the migrations'] as [string, string]] : []),
            ['go run ./cmd/api', `http://localhost:${f.ports.api}/api/health`],
          ]
        : [
          [`cd ${f.api.ctx.dir}`, ''],
          [install, 'once, and after a dependency change'],
          ...(flags.db ? [[run('db:deploy'), 'apply the migrations'] as [string, string]] : []),
          [run('dev'), `http://localhost:${f.ports.api}/api/health`],
        ];
    const webRows: [string, string][] = [
      [`cd ${f.web.ctx.dir}`, ''],
      [install, 'once, and after a dependency change'],
      [run('dev'), `http://localhost:${f.ports.web}`],
    ];
    /** Shell lines with their comments aligned. */
    const cmds = (rows: [string, string][]) => {
      const width = Math.max(...rows.map(([cmd]) => cmd.length)) + 2;
      return rows.map(([cmd, note]) => (note ? `${cmd.padEnd(width)}# ${note}` : cmd)).join('\n');
    };
    return {
      ...flags,
      slug: f.name,
      title: title(f.name),
      apiPort: f.ports.api,
      webPort: f.ports.web,
      backLabel: BACK_LABEL[flags.back],
      frontLabel: FRONT_LABEL[flags.front],
      run,
      install,
      apiDir: f.api.ctx.dir,
      webDir: f.web.ctx.dir,
      apiCommands: cmds(apiRows),
      webCommands: cmds(webRows),
      /** FastAPI: README lines for the Alembic commands, run inside api/. */
      alembicScripts: ALEMBIC_SCRIPTS.filter(([script]) => script !== 'db:deploy').map(([script, args, what]) => ({
        command: `.venv/bin/alembic ${args}${script === 'db:migration' ? ' "add tags"' : ''}`,
        what,
      })),
      /** Go: README lines for the migration and sqlc commands, run inside api/. */
      goScripts: GO_DB_SCRIPTS.filter(([script]) => script !== 'db:deploy').map(([script, command, what]) => ({
        command: `${command}${script === 'db:migration' ? ' add_tags' : ''}`,
        what,
      })),
      goVersion: goVersions._go.split('.').slice(0, 2).join('.'),
      images: { postgres: flags.python ? fastapiVersions._postgresImage : flags.go ? goVersions._postgresImage : 'postgres:16' },
      actions: { checkout: 'actions/checkout@v7', setupNode: 'actions/setup-node@v7' },
      pnpmMajor: monorepoVersions.pnpmMajor,
      lockfile: lockfile(f.pm),
      apiJob: flags.ci ? apiJob(apiWorkflow(f), f.api.ctx.dir, f.pm) : '',
    };
  },

  env: (): EnvVar[] => [],

  /** Contract copies (TypeScript API with screens), with a header on both sides. Mutates and returns `files`. */
  finish(f: FoldersCtx, files: FileMap): FileMap {
    if (!f.contracts) return files;
    const apiDir = `${f.api.ctx.dir}/src/contracts/`;
    const sources = [...files.keys()].filter((p) => p.startsWith(apiDir) && p.endsWith('.ts') && !/\.test\.ts$/.test(p)).sort();
    for (const path of sources) {
      const file = path.slice(apiDir.length);
      const source = files.get(path)!;
      const text = source.data.toString();
      files.set(path, { ...source, data: contractHeader.api(file) + text });
      // The web app resolves modules like a bundler: './api', not './api.js'.
      const copy = text.replace(/(from '\.\/[\w-]+)\.js'/g, "$1'");
      files.set(`${f.web.ctx.dir}/src/contracts/${file}`, { data: contractHeader.web(file) + copy, mode: source.mode });
    }
    return files;
  },

  install: (): Step[] => [],
  post: (): Step[] => [],

  checks(f: FoldersCtx): Step[] {
    if (!foldersFlags(f).python) return [];
    const web = f.web.ctx.dir;
    // The shipped web/src/types/api.gen.ts must still match the API: write api/openapi.json, regenerate, typecheck.
    return [
      { title: `OpenAPI schema (${f.api.ctx.dir}: python -m app.openapi)`, cmd: '.venv/bin/python', args: ['-m', 'app.openapi'], cwd: f.api.ctx.dir },
      { title: `gen:api (${web})`, cmd: f.pm, args: ['run', 'gen:api'], cwd: web },
      { title: 'Typecheck with the regenerated API types', cmd: f.pm, args: ['run', 'typecheck'], cwd: web },
    ];
  },

  /**
   * Two terminals, each from the project folder: the API's lines in `api/`, the web app's in `web/`. The
   * database (Compose at the root) starts first.
   */
  nextSteps(f: FoldersCtx, lines: { api: string[]; web: string[] }): string[] {
    const flags = foldersFlags(f);
    const api = f.api.ctx.dir;
    const web = f.web.ctx.dir;
    const out: string[] = [];
    const isCompose = (l: string) => l.startsWith('docker compose up -d db');
    const own = (dir: string, l: string) => l !== `cd ${dir}` && !isCompose(l);
    if (flags.pg && flags.docker) out.push('docker compose up -d db   (PostgreSQL on localhost:5432, from the project folder)');
    out.push(`# Terminal 1, the API (${api}/):`, `cd ${api}`, ...lines.api.filter((l) => own(api, l)));
    out.push(`# Terminal 2, the web app (${web}/), from the project folder:`, `cd ${web}`, ...lines.web.filter((l) => own(web, l)));
    if (flags.python) {
      out.push(
        `After an API change: (cd ${api} && .venv/bin/python -m app.openapi) && (cd ${web} && ${runCommand(f.pm, 'gen:api')})`,
      );
    }
    return out;
  },
};
