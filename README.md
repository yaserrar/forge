# forge

Start a new project from your own conventions: a backend, a frontend or both, with its database, migrations,
tests and tooling ready. forge asks a few questions (or takes flags), writes the project, installs it, prepares
its database and makes a first commit. The result installs, builds, passes its own tests and migrates on the
first try.

No AI at runtime and no network except the package installs: everything comes from the templates in this
package.

## Run it

```bash
npx @yaserrar/forge                # ask everything
npx @yaserrar/forge shop           # same, with the project name given
pnpm dlx @yaserrar/forge shop      # with pnpm (forge then defaults to pnpm for the project)
```

Needs Node.js 22 or newer. For a FastAPI backend, Python 3.12 or newer (forge makes a `.venv` and installs
`requirements-dev.txt` with pip) on macOS, Linux or WSL: the generated commands call `.venv/bin/…`, so forge
won't install a FastAPI app on native Windows. For PostgreSQL, a running server, or
Docker to start the one in the generated `docker-compose.yml`.

## The questions

| Question | Choices | Default |
| --- | --- | --- |
| Project name | lowercase letters, digits, `-`, `.`, `_` (also the folder name) | `my-app` |
| What are you building? | Full stack / Backend only / Frontend only | Full stack |
| Full stack shape | Next.js alone (API inside Next) / Separate frontend + backend | Next.js alone |
| Frontend | Next.js / Vite (React) | Next.js |
| Backend | NestJS / Express / FastAPI | NestJS |
| How should the two apps live? (separate frontend + backend only) | Turborepo: one install and one dev command from the root / Two separate folders: install and run each one on its own | Turborepo |
| Database | PostgreSQL / SQLite / None (not asked for a frontend only) | PostgreSQL |
| Backend extras | Example resource (projects CRUD), Auth, Docker + Compose, GitHub Actions CI, Rate limiting | example, docker, ci |
| Frontend extras | TanStack Query, shadcn/ui, Forms (react-hook-form + zod), Iconsax icons | all four |
| Package manager | npm / pnpm (not asked for FastAPI alone) | the one that launched forge, else npm |
| Install dependencies now? | yes / no | yes |
| Initialise a git repository? | yes / no | yes |

Then a summary of the choices, a last confirmation, and the steps with a spinner: write the files, install,
post steps (Prisma client, the SQLite migration, the shared package build), `git init` + a first commit
("Initial commit from forge"; staged only when git has no user.name / user.email; skipped entirely when the
new folder is inside an existing git repository), and the next steps to run, printed as plain lines you can
copy.

Only the choices your flags allow are offered: after `--front`, no "Backend only"; after `--back`, `--db
postgres|sqlite` or `--back-extras`, no "Frontend only"; after `--back-extras auth` or `example`, no "None"
database. Example and auth need a database, so with "None" they are not offered. Tailwind CSS, tests, lint, format and
strict typing are always on.

## Flags

Every question has a flag; whatever the flags answer is not asked again.

| Flag | Values | Notes |
| --- | --- | --- |
| `[name]` | project name | positional |
| `--kind <kind>` | `fullstack`, `backend`, `frontend` | without it: `--back` (not `next`) and no `--front` → backend; `--front` with no `--back`, no `--back-extras` and no `--db` other than `none` → frontend; anything else → full stack |
| `--front <front>` | `next`, `vite` | |
| `--back <back>` | `nest`, `express`, `fastapi`, `next` | `next` = Next.js full stack alone |
| `--db <db>` | `postgres`, `sqlite`, `none` | not for a frontend-only project |
| `--back-extras <list>` | comma list of `example`, `auth`, `docker`, `ci`, `ratelimit`, or `none` | |
| `--front-extras <list>` | comma list of `query`, `shadcn`, `forms`, `icons`, or `none` | |
| `--layout <layout>` | `turbo`, `folders` | separate frontend + backend only: one Turborepo (default), or `web/` + `api/` run separately; implies a full stack (with `--front next` and no `--back`, the backend is NestJS) |
| `--pm <pm>` | `npm`, `pnpm` | not for a FastAPI backend alone (no JavaScript app) |
| `--no-install` | | write the files only; install and post commands are printed as next steps |
| `--no-git` | | no repository (forge never runs `git init` inside an existing repository anyway) |
| `--install`, `--git` | | the defaults, to answer those two questions without `--yes` |
| `-y`, `--yes` | | no questions: defaults for everything not given |
| `--dry-run` | | print the file tree and the steps, write nothing |
| `-h`, `--help` / `-v`, `--version` | | |

Without a TTY (CI, pipes) forge never asks, as with `--yes`. Invalid combinations stop with a clear message on
stderr and exit code 1, before anything is written: `--front` with `--kind backend`, `--db` with `--kind
frontend`, `auth` or `example` with `--db none`, `--layout` with `--kind backend|frontend` or `--back next`, a flag the inferred kind does not use (`--back fastapi
--front-extras query`), `none` mixed with other extras, an unknown flag, a target folder that exists and is not
empty or cannot be written, and a FastAPI backend on a machine without Python 3.12+ (with
`--no-install` or `--dry-run` that last one is a warning). `--dry-run` warns about the same folder problems and
says when git init would be skipped. Ctrl-C at any question prints "Cancelled", writes nothing and exits 0.
If an install step fails, forge shows its output, keeps the files and prints what is left to run: the failed
and remaining steps, the git commands, then the usual next steps (exit 1). Ctrl-C during a step stops its
process and prints the same list (exit 130).

```bash
forge shop --kind fullstack --front next --back next --db postgres
forge api --kind backend --back fastapi --db sqlite --back-extras example,auth
forge web --kind frontend --front vite --front-extras query,icons --yes
forge app --front vite --back nest --back-extras example,auth,docker,ci --yes
forge app --front next --back fastapi --dry-run --yes
forge app --front vite --back express --layout folders --yes   # web/ + api/, no Turborepo
```

## What you get

| You choose | You get |
| --- | --- |
| Backend only: FastAPI | `<name>/`: FastAPI on Python 3.12, async SQLAlchemy 2 + Alembic (asyncpg / aiosqlite), pydantic-settings, `{"detail", "code"}` errors, request ids, pytest on the real database, Ruff, mypy `--strict`; `requirements.txt` + `requirements-dev.txt` (exact pins) in a `.venv`, no pyproject.toml, no uv |
| Backend only: NestJS | `<name>/`: NestJS 12 (ESM), Prisma 7, Zod-validated env and bodies, nestjs-pino, Swagger at `/api/docs`, Vitest unit + supertest e2e, oxlint, Prettier |
| Backend only: Express | `<name>/`: Express 5 + TypeScript with the same conventions as the Nest API: Prisma 7, Zod, routes → services → Prisma, pino-http, helmet, Vitest + supertest |
| Frontend only: Next.js | `<name>/`: Next.js 16 front for an API elsewhere: `/api/*` rewritten to `API_URL`, typed API client, health card, light/dark theme, SEO files |
| Frontend only: Vite | `<name>/`: Vite 8 + React 19 SPA, `/api` proxied to `API_URL`, the same client conventions as the Next front, oxlint |
| Full stack: Next.js alone | `<name>/`: one Next.js 16 app, API in Route Handlers with server-only services, Prisma 7, Better Auth, the projects screen, Vitest on a test database |
| Full stack: front + back | Turborepo: `apps/web` + `apps/api` (+ `packages/shared`, the Zod contract, when both are TypeScript). Every pair of {Next.js, Vite} × {NestJS, Express, FastAPI} |
| Full stack: front + back, `--layout folders` | `web/` + `api/`, two self-contained apps (each with its own dependencies or `.venv`, lockfile, configs and `.env`), installed and run from inside their folder in two terminals. The root has only a README, a `.gitignore`, the Compose file and the CI workflow (one job per folder): no package.json, no Turborepo. Same pairs, same screens |

Everywhere:

- **Ports**: web 3000, NestJS / Express API 4000, FastAPI 8000. Every backend serves under `/api` (health at
  `GET /api/health`), and fronts call relative `/api/...`, so cookies stay first-party and there is no CORS.
- **Database**: PostgreSQL (default URL `postgresql://postgres:postgres@localhost:5432/<name>`, the generated
  Compose service) or SQLite (a file in the app). The initial migrations ship with the template, so a new
  project migrates without generating anything, and the migration check (`alembic check`, `prisma migrate diff`)
  passes.
- **Auth**: FastAPI uses JWT in an httpOnly cookie plus Bearer; NestJS, Express and Next.js use Better Auth
  (`/api/auth/*`). A front paired with an auth backend gets sign-in / sign-up screens and gated pages.
- **Example resource**: projects CRUD end to end (owner-scoped with auth), and with a front, a projects screen
  with search, pages, create / edit and a confirmed delete.
- **Rate limiting**: `RATE_LIMIT_PER_MINUTE` requests per minute and per client IP on every API route, in
  memory (FastAPI also always limits register and login when auth is on; with Next.js, `route()` applies it and
  Better Auth limits its own routes). The client IP comes from `X-Forwarded-For` as set by your proxy, so in
  production run the API behind one (nginx, Caddy, a load balancer).
- **Docker + Compose**: a Dockerfile per app and a Compose file with the database (Turbo-pruned images in the
  monorepo). **CI**: a GitHub Actions workflow running the same checks as below.
- **Frontend extras**: TanStack Query hooks, shadcn/ui components (plain primitives with the same API without
  it), react-hook-form + Zod forms, Iconsax icons (Bulk variant, drawn through a small `<Icon as={Home} />` wrapper in
  `src/components/icon.tsx`; no install-time patch).
- `.env` is written with generated secrets and `.env.example` with placeholders; both `.env` and the SQLite
  file are git-ignored. Each project has a README with its commands.
- In a front + FastAPI pair, the web app has `gen:api` (openapi-typescript from FastAPI's schema); in a
  TypeScript pair, both apps import the contract from `packages/shared` (Turborepo), or with `--layout folders`
  the API keeps it in `api/src/contracts` and the web app gets a copy in `web/src/contracts` (each file's first
  line says to keep the two in sync).
- **FastAPI in the Turborepo**: every root `npm install` / `pnpm install` also creates `apps/api/.venv` when it
  is missing and pip-installs `requirements-dev.txt` when a requirements file changed (the API's `postinstall`,
  `scripts/venv.mjs`; with pnpm, `optimisticRepeatInstall: false` in `pnpm-workspace.yaml` makes it run on every
  install), and the root `npm run dev` starts the web app and the API together.
- **FastAPI migrations**: `db:migration` (`alembic revision --autogenerate -m`, as `npm run db:migration --
  "add tags"`), `db:migrate` / `db:deploy` (`alembic upgrade head`), `db:sql` (`upgrade head --sql`, prints the
  SQL of every migration from an empty database; the READMEs show the `<revision>:head` form for the newer ones), `db:drift` (`alembic check`), `db:rollback` (`downgrade -1`): scripts of `apps/api` forwarded from the
  root. A FastAPI app alone (and `api/` with `--layout folders`, which has no package.json) lists the same
  commands as `.venv/bin/alembic …` lines in its README.

The per-stack details (every file, layer and pinned version) are in [docs/STACKS.md](docs/STACKS.md).

## How it was tested

Every release is checked with:

- `npm run typecheck`, `npm test -- --run` (unit tests of the answers, flags, plan, renderer, env writer and
  the exact file lists of every stack) and `npm run build`.
- **The matrix**, `npm run matrix`: for each combination below, the built CLI generates the project
  non-interactively into a fresh temp folder with install on, then every check of every app runs: typecheck,
  lint, format check, unit and e2e tests, production build, and with a database the migrations
  (`prisma migrate deploy` + `prisma migrate diff --exit-code`, or `alembic upgrade head` + `alembic check`).
  PostgreSQL rows get their own database on a local PostgreSQL (port 5433), dropped afterwards.
- The interactive flow driven through a pseudo-terminal (choices, summary, spinner steps, next steps,
  Ctrl-C, a non-empty folder, invalid flags), and generated projects started on their dev servers.

The matrix (67 combinations, all passing):

| Group | Rows |
| --- | --- |
| Each backend × database, default extras | `nest-pg`, `nest-sqlite`, `nest-nodb`, `express-pg`, `express-sqlite`, `express-nodb`, `fastapi-pg`, `fastapi-sqlite`, `fastapi-nodb` |
| Each backend with auth | `nest-pg-auth`, `nest-sqlite-auth`, `express-pg-auth`, `express-sqlite-auth`, `fastapi-pg-auth`, `fastapi-sqlite-auth` |
| More backend extras | `nest-pg-all`, `nest-pg-min`, `nest-nodb-ratelimit`, `nest-sqlite-all-pnpm`, `express-pg-all`, `express-pg-min`, `express-nodb-ratelimit`, `express-sqlite-all-pnpm`, `fastapi-pg-auth-ratelimit`, `fastapi-sqlite-min`, `fastapi-nodb-ratelimit`, `fastapi-sqlite-all` |
| Each front alone, all extras and none | `next-all`, `next-none`, `vite-all`, `vite-none`, plus `next-mixed-pnpm`, `vite-mixed-pnpm` |
| Next.js full stack | `nextfs-pg`, `nextfs-pg-auth`, `nextfs-sqlite`, `nextfs-sqlite-auth`, `nextfs-nodb-bare`, `nextfs-sqlite-mixed-pnpm`, `nextfs-pg-ratelimit`, `nextfs-sqlite-example-ratelimit`, `nextfs-pg-plain` |
| Every front × back pair, PostgreSQL, default extras | `next-nest-pg`, `next-express-pg`, `next-fastapi-pg`, `vite-nest-pg`, `vite-express-pg`, `vite-fastapi-pg` |
| Every pair with auth | `next-nest-pg-auth`, `next-express-pg-auth`, `next-fastapi-pg-auth`, `vite-nest-pg-auth`, `vite-express-pg-auth`, `vite-fastapi-pg-auth` |
| More pairs | `vite-fastapi-sqlite-plain`, `vite-fastapi-sqlite-pnpm`, `next-express-sqlite-pnpm`, `vite-nest-pg-authonly-pnpm`, `next-nest-nodb` |
| Two folders (`--layout folders`), each app installed and checked in its own folder | `folders-next-nest-pg`, `folders-next-express-pg`, `folders-next-fastapi-pg`, `folders-vite-nest-pg`, `folders-vite-express-pg`, `folders-vite-fastapi-pg`, `folders-vite-fastapi-sqlite-auth`, `folders-next-nest-pg-auth`, `folders-vite-express-sqlite-auth-pnpm` |

`npm run matrix -- --list` prints each row's exact flags.

Not run on the test machine:

- **Docker**: Docker is not installed there, so the Dockerfiles and Compose files are written from the
  conventions and reviewed, but were never built or started.
- **GitHub Actions**: the workflows are written and format-checked, not executed.

## Develop

```bash
npm install
npm run typecheck && npm test -- --run && npm run build
node dist/cli.mjs --help
node dist/cli.mjs demo --dry-run --yes --front vite --back nest   # the plan, nothing written
npm run matrix -- vite        # rows whose id contains "vite"; --list to see them, --keep to keep the output
npm run matrix -- vite '!folders'   # the same minus the --layout folders rows
```

The matrix needs a PostgreSQL that the current role can create databases on (`PGHOST`, `PGPORT`, `PGUSER`;
default `localhost:5433`, role `user`) and Python 3.12+ for the FastAPI rows. It runs one combination at a time
and deletes each project as soon as its checks finish.

## Contributing: adding a stack

A stack is one file plus its templates; the engine does the rest. The full guide is in
[docs/STACKS.md](docs/STACKS.md) ("How to add or change a stack"); the design and the binding interfaces are in
[docs/DESIGN.md](docs/DESIGN.md).

1. **Register it**: add its id to `StackId` and the answers / flags it needs, then export a `Stack` from
   `src/stacks/<id>.ts` and list it in `src/stacks/index.ts`.
2. **Write the layers** under `templates/<id>/<layer>/`: `base`, then one layer per extra or database where
   files differ. Later layers overwrite earlier files. `.eta` files are rendered with Eta (`it` = the context,
   your `vars()` and the answers); a line holding only `<% if %>` / `<% } %>` disappears, and a file that
   renders empty is not written. Start from verified code, then make it conditional.
3. **Pin versions** in your block of `src/versions.ts` (exact, latest stable, never a prerelease).
4. **Implement** `env()` (values and placeholders, `secret()` for secrets), `install()`, `post()`, `checks()`
   (lint, typecheck, format check, tests, build, migrations; use `databaseUrl` for PostgreSQL) and `nextSteps()`.
   Step `cwd` is relative to the project root: use `ctx.dir`, so the stack also works as `apps/api` or
   `apps/web` in the monorepo.
5. **Test it**: `test/<id>.test.ts` asserts the exact file lists and that no output has template syntax or
   blank-line runs. Add matrix rows in `scripts/matrix.ts` (alone, each database, with and without auth, and
   paired with every front or back), and make them pass: `npm run matrix -- <id>`.
6. **Document it**: a section in `docs/STACKS.md` and a row in the tables above.

## License

MIT, Youssef Aserrar.
