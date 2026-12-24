/**
 * Answers → Plan: which apps, in which folders, with which stack and context; then the files and the
 * steps of the whole project. The CLI, the dry run and the matrix all go through here.
 *
 * Layouts (docs/DESIGN.md §2):
 * - backend only, frontend only, Next full stack alone → one app at '.', role 'standalone';
 * - full stack front + back, layout 'turbo' → the Turborepo workspace: apps/web (role 'web') + apps/api
 *   (role 'api'), plus the root layers of src/monorepo.ts (packages/shared when both apps are TypeScript);
 * - full stack front + back, layout 'folders' → web/ + api/, two standalone apps (role 'standalone', the web
 *   one with ctx.backend set), plus the root layers of src/folders.ts (README, .gitignore, Compose, CI).
 */
import { spawnSync } from 'node:child_process';
import { type Answers, isFolders, isMonorepo } from './answers';
import { envFiles } from './engine/env';
import { type FileMap, isRootOnly, mergeInto, renderLayers } from './engine/render';
import { folders, type FoldersCtx, isFoldersRootOnly } from './folders';
import { detectPmVersion, monorepo, type MonorepoCtx } from './monorepo';
import { getStack } from './stacks';
import type { Ctx, Stack, StackId, Step } from './stacks/types';

export type AppPlan = { stack: Stack; ctx: Ctx };
export type Plan = {
  answers: Answers;
  /** Absolute project folder (= answers.dir). */
  root: string;
  /** In order: api before web in the monorepo (the web app may read the API's contract). */
  apps: AppPlan[];
  /** Set for the front + back Turborepo layout. */
  monorepo: MonorepoCtx | null;
  /** Set for the front + back `folders` layout (web/ + api/). */
  folders: FoldersCtx | null;
};

export type PythonInfo = Ctx['python'];

/** Stack that builds the given frontend / backend. */
export function frontStack(front: NonNullable<Answers['front']>): StackId {
  return front === 'vite' ? 'vite' : 'next-frontend';
}
export function backStack(back: NonNullable<Answers['back']>): StackId {
  return back === 'next' ? 'next-fullstack' : back;
}

export const PORTS = { web: 3000, nodeApi: 4000, fastapi: 8000, go: 8080 } as const;

/** Ports the app listens on / talks to. A front with no known backend proxies /api to the FastAPI default. */
export function portsFor(answers: Answers): Ctx['ports'] {
  if (answers.back === 'next') return { web: PORTS.web, api: PORTS.web };
  if (answers.back === 'fastapi' || answers.back === null) return { web: PORTS.web, api: PORTS.fastapi };
  if (answers.back === 'go') return { web: PORTS.web, api: PORTS.go };
  return { web: PORTS.web, api: PORTS.nodeApi };
}

/** The auth each backend brings: what the web app's sign-in screens talk to. */
const AUTH_FLAVOUR = {
  nest: 'better-auth',
  express: 'better-auth',
  next: 'better-auth',
  fastapi: 'fastapi-jwt',
  go: 'go-jwt',
} as const satisfies Record<NonNullable<Answers['back']>, string>;

export type PythonScan = {
  /** The first python ≥ 3.12 (python3.14 … python3), or null. */
  found: { bin: string; version: string } | null;
  /** What `python3` is when it is too old (for the message), e.g. "3.9.6". */
  python3: string | null;
};

let scanCache: PythonScan | null = null;

/** The Pythons on PATH. Only run when a Python app is planned (cached). */
export function scanPython(): PythonScan {
  if (scanCache) return scanCache;
  const has = (cmd: string, args: string[]) => {
    const r = spawnSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return r.status === 0 ? `${r.stdout}${r.stderr}`.trim() : null;
  };
  const version = 'import sys; print("%d.%d.%d" % sys.version_info[:3])';
  let python3: string | null = null;
  for (const bin of ['python3.14', 'python3.13', 'python3.12', 'python3']) {
    const out = has(bin, ['-c', version]);
    if (!out) continue;
    const [major = 0, minor = 0] = out.split('.').map(Number);
    if (major > 3 || (major === 3 && minor >= 12)) return (scanCache = { found: { bin, version: out }, python3 });
    if (bin === 'python3') python3 = out;
  }
  return (scanCache = { found: null, python3 });
}

/** The first python ≥ 3.12 on PATH ('python3.12' when there is none: see pythonProblem). */
export function detectPython(): PythonInfo {
  const { found } = scanPython();
  return { bin: found?.bin ?? 'python3.12' };
}

/**
 * Why the planned FastAPI app can't be installed here, or null: native Windows (the app's commands and scripts
 * call `.venv/bin/…`, which Windows venvs don't have), or no Python 3.12+ on PATH.
 */
export function pythonProblem(
  plan: Plan,
  scan: PythonScan = scanPython(),
  platform: NodeJS.Platform = process.platform,
): string | null {
  if (!plan.apps.some(({ stack }) => stack.language === 'python')) return null;
  if (platform === 'win32') {
    return 'FastAPI apps run on macOS, Linux or WSL (their commands call .venv/bin/…): run forge inside WSL, or pass --no-install.';
  }
  if (scan.found) return null;
  const seen = scan.python3 ? `found python3 ${scan.python3}` : 'found no python3';
  return `FastAPI needs Python 3.12 or newer; ${seen}. Install it, then rerun forge.`;
}

/** `go version` output ("go version go1.26.0 …"), or null without Go on PATH. */
function goVersionOutput(): string | null {
  const r = spawnSync('go', ['version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  return r.status === 0 ? r.stdout : null;
}

/** Why the planned Go app can't be installed here, or null. Go 1.21+ downloads the version go.mod asks for. */
export function goProblem(plan: Plan, version: () => string | null = goVersionOutput): string | null {
  if (!plan.apps.some(({ stack }) => stack.language === 'go')) return null;
  const output = version();
  if (output === null) return 'The Go backend needs Go 1.21 or newer; found no go. Install it (https://go.dev/dl), then rerun forge.';
  const [, major = 0, minor = 0] = (/go(\d+)\.(\d+)/.exec(output) ?? []).map(Number);
  if (major === 1 && minor < 21) return `The Go backend needs Go 1.21 or newer; found go ${major}.${minor}. Update it, then rerun forge.`;
  return null;
}

export type PlanOptions = {
  /** Injected in tests; detected (only if a Python app is planned) otherwise. */
  python?: PythonInfo;
  /** Injected in tests; the running npm / pnpm version otherwise (root `packageManager` of the monorepo). */
  pmVersion?: string;
};

export function buildPlan(answers: Answers, opts: PlanOptions = {}): Plan {
  const ports = portsFor(answers);
  const usesPython = answers.back === 'fastapi';
  const python = opts.python ?? (usesPython ? detectPython() : { bin: 'python3' });
  const base = { answers, ports, python, pm: answers.pm } as const;

  if (!isMonorepo(answers) && !isFolders(answers)) {
    const id = answers.back ? backStack(answers.back) : frontStack(answers.front!);
    const ctx: Ctx = { ...base, role: 'standalone', dir: '.', name: answers.name, backend: null };
    return { answers, root: answers.dir, apps: [{ stack: getStack(id), ctx }], monorepo: null, folders: null };
  }

  const apiId = backStack(answers.back!);
  const webId = frontStack(answers.front!);
  const shared = getStack(apiId).language === 'ts';
  const auth = answers.backExtras.includes('auth') ? AUTH_FLAVOUR[answers.back!] : null;
  const example = answers.backExtras.includes('example');
  const backend = { stack: apiId, auth, example, shared } as const;

  if (isFolders(answers)) {
    // Two standalone apps side by side: each installs, runs and checks inside its own folder.
    const api: Ctx = { ...base, role: 'standalone', dir: 'api', name: `@${answers.name}/api`, backend: null };
    const web: Ctx = { ...base, role: 'standalone', dir: 'web', name: `@${answers.name}/web`, backend };
    const f: FoldersCtx = {
      answers,
      name: answers.name,
      pm: answers.pm,
      ports,
      python,
      api: { stack: apiId, ctx: api },
      web: { stack: webId, ctx: web },
      // The web app imports the contracts only from its screens (auth, the example): then it gets a copy.
      contracts: shared && (auth !== null || example),
    };
    return {
      answers,
      root: answers.dir,
      apps: [
        { stack: getStack(apiId), ctx: api },
        { stack: getStack(webId), ctx: web },
      ],
      monorepo: null,
      folders: f,
    };
  }

  const api: Ctx = { ...base, role: 'api', dir: 'apps/api', name: `@${answers.name}/api`, backend: null };
  const web: Ctx = {
    ...base,
    role: 'web',
    dir: 'apps/web',
    name: `@${answers.name}/web`,
    backend,
  };
  const m: MonorepoCtx = {
    answers,
    name: answers.name,
    pm: answers.pm,
    pmVersion: opts.pmVersion ?? detectPmVersion(answers.pm),
    ports,
    python,
    api: { stack: apiId, ctx: api },
    web: { stack: webId, ctx: web },
    shared,
    sharedName: `@${answers.name}/shared`,
  };
  return {
    answers,
    root: answers.dir,
    apps: [
      { stack: getStack(apiId), ctx: api },
      { stack: getStack(webId), ctx: web },
    ],
    monorepo: m,
    folders: null,
  };
}

/** Eta's `it` for an app: `{ ...ctx, ...stack.vars(ctx), answers }` (DESIGN §3). */
export const appData = ({ stack, ctx }: AppPlan) => ({ ...ctx, ...stack.vars(ctx), answers: ctx.answers });

/**
 * Every file of the project, paths relative to the project root: each app's layers (ROOT_ONLY files left
 * out for monorepo apps, FOLDERS_ROOT_ONLY for the folders layout), each app's .env/.env.example, then the
 * monorepo's or the folders layout's root layers and root env.
 */
export function renderPlan(plan: Plan, opts: { templatesRoot?: string } = {}): FileMap {
  const files: FileMap = new Map();
  for (const app of plan.apps) {
    const { stack, ctx } = app;
    const appFiles = renderLayers({
      layers: stack.layers(ctx),
      data: appData(app),
      slug: plan.answers.name,
      skip: plan.folders ? isFoldersRootOnly : ctx.role === 'standalone' ? undefined : isRootOnly,
      root: opts.templatesRoot,
    });
    for (const [name, text] of Object.entries(envFiles(stack.env(ctx)))) {
      appFiles.set(name, { data: text, mode: 0o644 });
    }
    mergeInto(files, appFiles, ctx.dir);
  }
  if (plan.monorepo) {
    const m = plan.monorepo;
    const rootFiles = renderLayers({
      layers: monorepo.layers(m),
      data: { ...m, ...monorepo.vars(m), answers: m.answers },
      slug: plan.answers.name,
      root: opts.templatesRoot,
    });
    for (const [name, text] of Object.entries(envFiles(monorepo.env(m)))) rootFiles.set(name, { data: text, mode: 0o644 });
    mergeInto(files, rootFiles, '.');
  }
  if (plan.folders) {
    const f = plan.folders;
    const rootFiles = renderLayers({
      layers: folders.layers(f),
      data: { ...f, ...folders.vars(f), answers: f.answers },
      slug: plan.answers.name,
      root: opts.templatesRoot,
    });
    mergeInto(files, rootFiles, '.');
    folders.finish(f, files);
  }
  return files;
}

/**
 * Install steps. In the monorepo the root install (monorepo.install) covers every TypeScript app (one
 * workspace, one lockfile), so their own install() is not run. The FastAPI app ('api' role) is installed by
 * that root install too (its postinstall creates .venv and runs pip), so its install() returns no step. The Go app
 * installs itself (go mod tidy).
 * In the folders layout every app installs itself, in its own folder.
 */
export function installSteps(plan: Plan): Step[] {
  const steps: Step[] = [];
  if (plan.monorepo) steps.push(...monorepo.install(plan.monorepo));
  for (const { stack, ctx } of plan.apps) {
    if (plan.monorepo && stack.language === 'ts') continue;
    steps.push(...inFolder(plan, stack.install(ctx)));
  }
  return steps;
}

/** Folders layout: say which app a step belongs to ("Install dependencies in web/"). */
function inFolder(plan: Plan, steps: Step[]): Step[] {
  if (!plan.folders) return steps;
  return steps.map((s) => (s.cwd === '.' || s.title.includes(`${s.cwd}/`) ? s : { ...s, title: `${s.title} in ${s.cwd}/` }));
}

/** Post-install steps (prisma generate, first SQLite migration…): each app's, then the monorepo's. The folders layout has none of its own. */
export function postSteps(plan: Plan): Step[] {
  const steps = plan.apps.flatMap(({ stack, ctx }) => inFolder(plan, stack.post(ctx)));
  if (plan.monorepo) steps.push(...monorepo.post(plan.monorepo));
  return steps;
}

/** What the matrix runs: each app's checks, then the monorepo's. */
export function checkSteps(plan: Plan, opts: { databaseUrl: string }): Step[] {
  const steps = plan.apps.flatMap(({ stack, ctx }) => stack.checks(ctx, opts));
  if (plan.monorepo) steps.push(...monorepo.checks(plan.monorepo, opts));
  if (plan.folders) steps.push(...folders.checks(plan.folders));
  return steps;
}

/** Lines of the outro (after `cd <name>`). */
export function nextSteps(plan: Plan): string[] {
  if (plan.monorepo) return monorepo.nextSteps(plan.monorepo);
  if (plan.folders) {
    const [api, web] = plan.apps;
    return folders.nextSteps(plan.folders, { api: api!.stack.nextSteps(api!.ctx), web: web!.stack.nextSteps(web!.ctx) });
  }
  return plan.apps.flatMap(({ stack, ctx }) => stack.nextSteps(ctx));
}
