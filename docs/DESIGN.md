# forge: design

`forge` is a terminal command that creates a new project (backend, frontend or both) from the user's own
conventions, written down in `../docs/skills/*.md`. It asks a few questions (or takes flags), writes a
boilerplate that installs, builds, passes its tests and has its database migrations ready, and prints the
next steps. No AI at runtime: everything comes from templates in this package.

Package `@yaserrar/forge` (npm account `yaserrar`, the user publishes), command `forge`, MIT, author
"Youssef Aserrar", Node >= 22, ESM, TypeScript, built with tsdown (like `../lsp` and `../ts-env-vars`:
copy their package.json/tsconfig/tsdown conventions). Folder: `/Users/user/Desktop/Projects/asrar/forge`.
Never commit, never publish, never `npm link` (global prefix is root-owned).

## 1. What the user can choose

| Question | Choices | Notes |
| --- | --- | --- |
| Project name | npm-safe slug | positional arg or prompt; also the folder name |
| What are you building? | Full stack / Backend only / Frontend only | `--kind fullstack\|backend\|frontend` |
| Full stack shape | Next.js alone (API inside Next) / Separate frontend + backend | only for full stack |
| Frontend | Next.js / Vite (React) | `--front next\|vite` |
| Backend | NestJS / Express / FastAPI / Go | `--back nest\|express\|fastapi\|go` |
| How should the two apps live? | Turborepo: one install and one dev command from the root ✓ / Two separate folders: install and run each one on its own | `--layout turbo\|folders`; only for full stack with a separate front + back (user, 2026-12-03); `--layout` alone implies that shape |
| Database | PostgreSQL / SQLite / None | `--db postgres\|sqlite\|none`; not asked for frontend only |
| Backend extras (multi) | Example resource (projects CRUD) ✓, Rate limiting ✓, Auth ✓, Docker + Compose, GitHub Actions CI | `--back-extras example,ratelimit,auth,docker,ci` |
| Frontend extras (multi) | TanStack Query ✓, shadcn/ui ✓, Forms (react-hook-form + zod) ✓, Iconsax icons ✓ | `--front-extras query,shadcn,forms,icons`; icons = iconsax Bulk through a generated `src/components/icon.tsx` (`<Icon as={Home} />`), no postinstall patch (user, 2026-12-03) |
| JS package manager | npm / pnpm | default: the one that launched forge (`npm_config_user_agent`), else npm |
| Install dependencies now? | yes ✓ / no | `--no-install` |
| Initialise git? | yes ✓ / no | `--no-git` |

`--yes` takes the defaults for everything not given. `--dry-run` prints the file tree and the steps without
writing. `forge --help`, `forge --version`. Unknown flags and invalid combinations fail with a clear message
and exit code 1 (e.g. `--db none` with `auth` or `example`: those need a database; `--front` with
`--kind backend`).

Rules: `example` and `auth` need a database (with db none they are not offered). Next.js full stack (alone)
uses `back = 'next'`. `--layout` with `--kind backend|frontend` or `--back next` is an error; without `--kind`
it makes the project a full stack, and with `--front next` and no `--back` the backend defaults to nest. Tailwind is always on for both fronts (not an option). Tests are always included
(pytest for FastAPI; the `testing` package for Go; the TS stacks follow their skill: Vitest or Jest), and so are lint/format and strict
typing.

The target folder must not exist or must be empty; otherwise exit 1 without touching it.

## 2. What gets generated

| Choice | Layout | Source of conventions |
| --- | --- | --- |
| Backend only: FastAPI | `<name>/` = the FastAPI app | `docs/skills/fastapi-backend.md` |
| Backend only: NestJS | `<name>/` = the Nest app | API half of `docs/skills/nestjs-nextjs-turborepo.md` |
| Backend only: Express | `<name>/` = Express 5 + TS app | no skill: mirror the Nest API conventions (Prisma, zod, layered routes/services, pino, tests) |
| Backend only: Go | `<name>/` = the Go module | no skill: the user's library list (2026-12-24), the Nest API's JSON contract, FastAPI's auth endpoints |
| Frontend only: Next.js | `<name>/` = Next front (talks to a backend elsewhere through `/api` rewrites) | `docs/skills/nextjs-frontend.md` |
| Frontend only: Vite | `<name>/` = Vite + React + TS SPA (dev proxy `/api`) | no skill: mirror nextjs-frontend's client conventions (api client, query keys, Tailwind, iconsax) |
| Full stack: Next alone | `<name>/` = Next full-stack app | `docs/skills/nextjs-fullstack.md` |
| Full stack: front + back, `--layout turbo` (default) | Turborepo: `apps/web` + `apps/api` (+ `packages/shared` when both are TypeScript) | `docs/skills/nestjs-nextjs-turborepo.md` for the workspace; each app from its own stack |
| Full stack: front + back, `--layout folders` | `<name>/web` + `<name>/api`, two self-contained apps; the root has only README.md, .gitignore, docker-compose.yml (docker), `.github/workflows/ci.yml` (ci, one job per folder) and the git repo | user request 2026-12-03; each app from its own stack, rendered standalone |

Ports: web 3000, Nest/Express API 4000, FastAPI 8000, Go 8080. Every backend serves under `/api` (health at
`GET /api/health`), so fronts always call relative `/api/...` (Next rewrites, Vite dev proxy) and cookies
stay first-party. Auth: FastAPI uses the skill's own auth (JWT in an httpOnly cookie + bearer); Go has the same
endpoints on golang-jwt, plus OpenID Connect (go-oidc) once `OIDC_*` is set; Nest,
Express and Next full stack use Better Auth (`/api/auth/*`). When a front is paired with a backend that has
auth, the front gets sign-in/sign-up screens and auth gating for that backend's flavour. When the example
resource is on, the front gets a projects screen wired to the API (with TanStack Query when chosen). In a
front + FastAPI pair, the web app has a `gen:api` script (openapi-typescript) as in nextjs-frontend §4.4; in
a TS pair, the contract lives in `packages/shared` (zod) as in the Turborepo skill.

Two folders (`--layout folders`, user request 2026-12-03: "make the use of turborepo optional so i can generate
full stack app in 2 frameworks but without turborepo and its only 2 folders and i have to enter each one and
run each one separate"): `web/` and `api/` are each a standalone app (own package.json or venv +
requirements, lockfile, .gitignore, .npmrc, Prettier config, pnpm-workspace.yaml, .env), installed, run and
checked from inside their folder. No root package.json, turbo.json or packages/. The web app still proxies
`/api` to the backend and gets the auth screens / projects screen exactly as in the Turborepo; the TS zod
contracts are the API's own `api/src/contracts`, copied to `web/src/contracts` (the web app imports
`~/contracts`; a first-line comment on both sides says to keep them in sync); FastAPI pairs keep the web
`gen:api` script (it reads `../api/openapi.json`, written by `.venv/bin/python -m app.openapi` in api/). The
root CI has one job per folder (`defaults.run.working-directory`), the api job being the API's own
standalone workflow moved there; Compose builds `./api` and `./web`. Next steps print two terminals.

Database wiring: FastAPI uses SQLAlchemy 2 async + Alembic (`asyncpg` / `aiosqlite`); Go uses sqlc + goose (pgx /
modernc.org/sqlite); TS backends and Next
full stack use Prisma (Postgres or SQLite provider). Initial migrations ship in the template (written and
verified at forge build time, per database), so a new project migrates without generating anything: for
Alembic `alembic upgrade head` then `alembic check` must pass; for Prisma `prisma migrate deploy` then
`prisma migrate diff` must show no drift; for Go `go run ./cmd/migrate up` then `sqlc diff`. Default URLs: Postgres
`postgresql://postgres:postgres@localhost:5432/<name>` (matches the generated Compose service), SQLite a
file inside the app (`./dev.db`). `.env` is written with generated secrets (crypto random) and
`.env.example` with placeholders; both `.env` and the SQLite file are git-ignored.

Python (user request 2026-12-03: no pyproject.toml, no uv): a FastAPI app has `requirements.txt` (the app's
dependencies, pinned with `==`) and `requirements-dev.txt` (`-r requirements.txt` + pytest, ruff, mypy,
pip-audit, pinned); tool config lives in `ruff.toml`, `mypy.ini`, `pytest.ini` (and `alembic.ini`). Install =
`<python> -m venv .venv && .venv/bin/python -m pip install -r requirements-dev.txt`, where `<python>` is the first
python >= 3.12 on PATH (python3.14 … python3); commands are `.venv/bin/<tool>`. No uv anywhere (detection,
steps, docs, Docker, CI). In the Turborepo, `apps/api/package.json` has a `postinstall`
(`node scripts/venv.mjs`, small, idempotent, cross-platform paths) so the ROOT `npm install` / `pnpm install`
also creates `apps/api/.venv` and pip-installs (skipped when the requirements files are unchanged), and the
root `dev` (`turbo run dev`) starts web and api together. Every root install runs that postinstall: npm always
does; pnpm skips lifecycle scripts once node_modules is up to date, so with pnpm the root `pnpm-workspace.yaml`
sets `optimisticRepeatInstall: false` (review 2026-12-04). The scripts call `.venv/bin/<tool>` as agreed, so FastAPI
apps run on macOS, Linux or WSL (stated in every generated README; forge refuses to install them on native
Windows).

Alembic scripts (user request 2026-12-03), in `apps/api/package.json` and forwarded from the Turborepo root:
`db:migration` = `alembic revision --autogenerate -m` (`npm run db:migration -- "add tags"`; pnpm passes `--`
on, so `pnpm db:migration "add tags"`), `db:migrate` = `alembic upgrade head`, `db:deploy` = the same (so
root/CI commands are the same for every backend), `db:sql` = `alembic upgrade head --sql` (offline: it prints
every migration from an empty database, never reads the database; the READMEs say so and show
`alembic upgrade <current revision>:head --sql` for the newer ones), `db:drift` =
`alembic check`, `db:rollback` = `alembic downgrade -1`. A FastAPI app alone has no package.json: its README
lists the same commands as `.venv/bin/alembic …` lines.

Go (user request 2026-12-24: "add GO as one of chaoces for backend, with these libraies"): net/http + chi, pgx, sqlc,
goose, validator, golang-jwt, go-oidc, slog, `testing`. `apps/api/package.json` (Turborepo only) holds scripts; the
`db:*` names are the shared ones. Details: docs/STACKS.md "go".

Docker: there is no Docker on this Mac, so Dockerfiles and Compose files are written from the skills and
reviewed, not run. Say so in the forge README's "tested" section.

## 3. Code layout

```
forge/
  package.json  tsconfig.json  tsdown.config.ts  vitest.config.ts  README.md  LICENSE
  docs/DESIGN.md                    this file
  docs/STACKS.md                    one section per stack: what it generates, verified versions, checks
  src/cli.ts                        entry: parse argv → answers (flags or prompts) → plan → write → steps
  src/answers.ts                    Answers type, defaults, validation (pure, unit-tested)
  src/flags.ts                      argv parsing (node:util parseArgs), --help text
  src/prompts.ts                    @clack/prompts flow (skips what flags already answered)
  src/plan.ts                       Answers → Plan (apps, dirs, stacks, contexts)
  src/engine/render.ts              layer copy + Eta rendering + file renames
  src/engine/exec.ts                run steps with a spinner, stream output on failure
  src/engine/env.ts                 .env / .env.example writer, secret generation
  src/versions.ts                   EVERY pinned dependency version, one block per stack
  src/stacks/types.ts               Stack interface (below)
  src/stacks/index.ts               registry of all stacks
  src/stacks/<id>.ts                one file per stack
  src/stacks/shared.ts              helpers for stacks (pmInstall, pmRun, runCommand, toJson, placeholder)
  src/monorepo.ts                   MonorepoCtx + the workspace root's layers/steps (same shape as a Stack)
  src/folders.ts                    FoldersCtx + the folders layout's root layers/steps, contract copies
  templates/<id>/<layer>/...        template layers per stack
  templates/monorepo/<layer>/...    Turborepo workspace layers
  templates/folders/<layer>/...     root of the folders layout (README, .gitignore, Compose, CI)
  scripts/matrix.ts                 generate combos into a temp dir and run their checks
  test/*.test.ts                    unit tests (answers, flags, plan, render, env) + per-stack file-list tests
```

Stack ids: `fastapi`, `go`, `nest`, `express`, `next-fullstack`, `next-frontend`, `vite`.

### Answers, plan and stack interface (src/answers.ts, src/plan.ts, src/stacks/types.ts)

```ts
export type Kind = 'fullstack' | 'backend' | 'frontend';
export type Front = 'next' | 'vite';
export type Back = 'nest' | 'express' | 'fastapi' | 'go' | 'next'; // 'next' = Next.js full stack alone
export type Db = 'postgres' | 'sqlite' | 'none';
export type BackExtra = 'example' | 'auth' | 'docker' | 'ci' | 'ratelimit';
export type FrontExtra = 'query' | 'shadcn' | 'forms' | 'icons';
export type Answers = {
  name: string; dir: string; kind: Kind; front: Front | null; back: Back | null; db: Db;
  backExtras: BackExtra[]; frontExtras: FrontExtra[];
  layout: 'turbo' | 'folders' | null;   // set only for a full stack with a separate front + back
  pm: 'npm' | 'pnpm'; install: boolean; git: boolean;
};

export type StackId = 'fastapi' | 'go' | 'nest' | 'express' | 'next-fullstack' | 'next-frontend' | 'vite';
export type AppRole = 'standalone' | 'api' | 'web';
export type Ctx = {
  answers: Answers;
  role: AppRole;                 // 'api' / 'web' = a member of the Turborepo; 'standalone' otherwise (folders too)
  dir: string;                   // app folder relative to the project root: '.', 'apps/api', 'apps/web', 'api', 'web'
  name: string;                  // package name: <name>, or @<name>/api, @<name>/web (monorepo and folders)
  ports: { web: number; api: number };
  /** Set for web apps paired with a backend (role 'web', or role 'standalone' in web/ of the folders layout). */
  backend: null | { stack: StackId; auth: 'better-auth' | 'fastapi-jwt' | 'go-jwt' | null; example: boolean; shared: boolean };
  python: { bin: string };              // the first python >= 3.12 on PATH, detected at plan time
  pm: 'npm' | 'pnpm';
};
export type Step = { title: string; cmd: string; args: string[]; cwd: string; env?: Record<string, string> };
export type EnvVar = { key: string; value: string; example: string; comment?: string };
export interface Stack {
  id: StackId;
  label: string;
  language: 'ts' | 'python' | 'go';
  /** Template layer dirs under templates/, applied in order (later layers overwrite earlier files). */
  layers(ctx: Ctx): string[];
  /** Extra variables for Eta templates (`it.<key>`): dependency lists, flags, etc. */
  vars(ctx: Ctx): Record<string, unknown>;
  env(ctx: Ctx): EnvVar[];
  install(ctx: Ctx): Step[];      // e.g. npm install / venv + pip install -r requirements-dev.txt
  post(ctx: Ctx): Step[];         // e.g. prisma generate, first migration for SQLite
  /** What the matrix runs to prove the generated app works: lint, typecheck, test, build, migrations. */
  checks(ctx: Ctx, opts: { databaseUrl: string }): Step[];
  nextSteps(ctx: Ctx): string[];
}
```

### Templates (src/engine/render.ts)

- A layer is a directory under `templates/`; `layers()` lists them in order, files of later layers win.
- Files ending in `.eta` are rendered with Eta (`it` = `{ ...ctx, ...stack.vars(ctx), answers }`) and lose
  the suffix; other files are copied byte for byte.
- Renames: `_gitignore` → `.gitignore`, `_npmrc` → `.npmrc`, `_github` → `.github`, `_env.example` is not
  used (env files come from `env()`), `__name__` in a path → the project slug.
- A rendered file whose output is empty (only whitespace) is not written: lets a template opt out.
- Never leave template syntax or blank-line runs in output: generated files must pass the generated
  project's own formatter check (ruff format --check, prettier/biome per the skill).
- Keep templates close to the skills' code: the skills hold verified code; copy, then make conditional.
- Eta runs without auto-trim; instead a line holding only an evaluate tag (`<% if (x) { %>`, `<% } %>`)
  vanishes with its indentation and newline. `<%= %>` / `<%~ %>` never trim and never escape.

### Monorepo (src/monorepo.ts, src/plan.ts)

Front + back projects: apps render into `apps/api` (role 'api') and `apps/web` (role 'web'); the engine
drops `ROOT_ONLY` files from app output (`.github/`, `.gitignore`, `.npmrc`, `.prettierrc`,
`docker-compose.yml`, `compose.yaml`, `pnpm-workspace.yaml`, lockfiles,
`.vscode/`); each app keeps its own Dockerfile, configs, `.prettierignore` (Prettier only reads the one in the
folder it runs from), README and `.env`. Then `monorepo.layers(m)` render at the root. `monorepo.install(m)`
replaces every app's install (the FastAPI app's postinstall creates its .venv during it); post and checks run per app, then the
monorepo's. `MonorepoCtx` also carries `pmVersion` (root `packageManager`, which Turborepo needs: the running
npm / pnpm, injectable in tests like `python`). The web app's paired work (auth screens, projects screen, API
types) lives in `templates/web-paired/` (shared by next-frontend and vite) plus each web stack's
`paired-screens` / `paired` layers. Details and what a stack must do itself: docs/STACKS.md "Monorepo".

### Folders layout (src/folders.ts, src/plan.ts)

`--layout folders`: apps render as role 'standalone' into `api` and `web` (the web one with `ctx.backend` set,
so `pairedFlags(ctx).workspace` is false: no `@<name>/shared` dependency, contracts from `~/contracts`, the
standalone next.config, Dockerfiles built from the app folder). The engine drops `FOLDERS_ROOT_ONLY` files from
app output (`.github/`, `docker-compose.yml`, `compose.yaml`); everything else stays in the app (its
.gitignore, .npmrc, .prettierrc, pnpm-workspace.yaml, lockfile once installed). Then `folders.layers(f)`
render at the root, and `folders.finish(f, files)` copies `api/src/contracts/*.ts` to `web/src/contracts/` (TS
API with auth or the example). Install, post and checks are each app's own, in its folder; `folders.checks(f)`
adds the FastAPI gen:api round trip. Details: docs/STACKS.md "Folders layout".

### Versions (src/versions.ts)

One exported object per stack, exact versions (no ranges in generated package.json except where the skill
uses ranges; Python deps are pinned with `==` in requirements.txt / requirements-dev.txt). Prefer the versions the skills were
verified against (Next 16.4+, Prisma 7.x, Nest 12.x, Better Auth, FastAPI 0.16x) or a newer STABLE release
(`npm view <pkg> dist-tags`): never a prerelease/rc. Each stack agent owns its own block.

## 4. CLI behaviour

- `forge [name] [flags]`. Intro banner (`forge` + version), the questions, a summary box of the choices,
  confirm, then steps with a spinner: write files → install → post steps → git init + first commit
  ("Initial commit from forge"; skip the commit if git has no user.name/email) → outro with next steps
  (`cd <name>`, how to start the db if postgres, migrate, dev command, URLs; with `--layout folders`, two
  terminals: `cd api` + the API's lines, `cd web` + the web app's lines).
- Ctrl-C at any prompt: "Cancelled", exit 0, nothing written. A failing install/post step: show its output,
  keep the files, print how to retry, exit 1.
- Non-interactive when stdin is not a TTY or `--yes`: never prompt; missing answers take defaults.
- No telemetry, no network except the package installs.
- `--dry-run`: print the plan (file tree per app, steps) and exit.

## 5. Verification (what "done" means)

- `npm run typecheck`, `npm test -- --run`, `npm run build` pass; `node dist/cli.mjs --help` works.
- `npm run matrix -- [filter]` (scripts/matrix.ts): for each combination in its list, run the built CLI
  non-interactively into a fresh temp dir (outside the repo, under `$TMPDIR/forge-matrix/`), with install
  on, then run every `checks()` step of every app. Postgres combos use the local Homebrew Postgres on
  port 5433 (role `user`, no password): the matrix creates a unique database per combo
  (`forge_mx_<combo>`) and drops it afterwards, passing its URL through `databaseUrl`/env. SQLite combos use
  the file default. Print a table: combo, steps passed, time; exit 1 on any failure; `--keep` keeps the
  temp projects for debugging.
- Combos must cover at least: each backend × {postgres, sqlite, none} with default extras and with
  `auth`; each front alone with all extras and with none; Next full stack × {postgres, sqlite} with and
  without auth; every front × back pair with postgres and default extras, plus each pair with auth; the
  folders layout: every pair with postgres and default extras, plus FastAPI + Vite on SQLite with auth,
  Nest + Next with auth and one pnpm pair (each app installed and checked inside its own folder).
- DISK IS NEARLY FULL on this Mac (2026-12-03): the matrix must delete each combo's temp project (and its
  node_modules / .venv) as soon as that combo's checks finish, unless `--keep`; never keep more than one
  combo on disk at a time. Clean up anything you create in temp dirs. Check `df -h /System/Volumes/Data`
  before long runs and stop if less than 10 GB is free.
- Don't run more than one Next.js build at a time from your own work (16 GB machine; other jobs are running).
  Never stop servers or processes you didn't start.
