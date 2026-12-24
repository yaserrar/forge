# forge

Start a new project in one command: a backend, a frontend or both, with the database, migrations, tests and
tooling already set up.

forge asks a few questions, writes the project, installs it, prepares the database and makes a first commit.
The new project builds, passes its tests and migrates on the first try. No AI involved: everything comes from
the templates in this package.

```bash
npx @yaserrar/forge
```

## Requirements

- Node.js 22 or newer
- For a FastAPI backend: Python 3.12 or newer, on macOS, Linux or WSL (not native Windows)
- For a Go backend: Go 1.26 or newer (1.21 to 1.25 also work: they download the newer version by themselves)
- For PostgreSQL: a running server, or Docker to start the one in the generated `docker-compose.yml`

## What you can build

|                     | Choices                                                                                         |
| ------------------- | ----------------------------------------------------------------------------------------------- |
| **Frontend**        | Next.js 16 or Vite 8 (React 19)                                                                 |
| **Backend**         | NestJS 12, Express 5, FastAPI or Go (net/http + chi)                                            |
| **Full stack**      | Next.js alone (API inside Next), or any frontend + any backend                                  |
| **Database**        | PostgreSQL, SQLite or none                                                                      |
| **Backend extras**  | Example CRUD resource, rate limiting, auth (on by default); Docker + Compose, GitHub Actions CI |
| **Frontend extras** | TanStack Query, shadcn/ui, forms (react-hook-form + Zod), Iconsax icons                         |

A separate frontend + backend goes either in one **Turborepo** (one install and one `dev` command from the
root) or in **two folders**, `web/` and `api/`, that you install and run separately.

Tailwind CSS, tests, linting, formatting and strict types are always included.

## Examples

```bash
forge                                                          # ask everything
forge shop --front next --back next --db postgres              # Next.js full stack
forge api --back fastapi --db sqlite --back-extras example,docker,ci
forge api --back go --db postgres --yes                        # Go API: chi, pgx, sqlc, goose
forge web --front vite --yes                                   # frontend only, default extras
forge app --front vite --back nest --yes                       # Turborepo: apps/web + apps/api
forge app --front next --back fastapi --layout folders --yes   # web/ + api/, no Turborepo
forge app --front vite --back express --dry-run --yes          # show the plan, write nothing
```

## Options

Every question has a flag. Anything you pass is not asked again, and `--yes` takes the defaults for the rest.

| Flag             | Values                                                                    |
| ---------------- | ------------------------------------------------------------------------- |
| `--kind`         | `fullstack`, `backend`, `frontend` (usually guessed from the other flags) |
| `--front`        | `next`, `vite`                                                            |
| `--back`         | `nest`, `express`, `fastapi`, `go`, `next` (Next.js full stack)           |
| `--db`           | `postgres`, `sqlite`, `none`                                              |
| `--back-extras`  | comma list of `example`, `ratelimit`, `auth`, `docker`, `ci`, or `none`   |
| `--front-extras` | comma list of `query`, `shadcn`, `forms`, `icons`, or `none`              |
| `--layout`       | `turbo` (default) or `folders`                                            |
| `--pm`           | `npm`, `pnpm`                                                             |
| `--no-install`   | write the files only                                                      |
| `--no-git`       | no git repository                                                         |
| `-y`, `--yes`    | no questions                                                              |
| `--dry-run`      | print the files and steps, write nothing                                  |

`forge --help` lists them all. Invalid combinations (for example `auth` with `--db none`) stop before anything
is written.

## What's in a project

- **Ports**: web on 3000, NestJS / Express on 4000, FastAPI on 8000, Go on 8080. APIs serve under `/api` and
  the frontend calls `/api/...` through a proxy, so there is no CORS to configure.
- **Database**: the first migration is included, so a new project migrates straight away. Prisma for the
  TypeScript backends, SQLAlchemy + Alembic for FastAPI, sqlc + goose for Go.
- **Auth**: Better Auth for NestJS, Express and Next.js; JWT in an httpOnly cookie for FastAPI and Go. With a
  frontend, you also get sign-in and sign-up pages.
- **Example resource**: a projects CRUD from the database to the screen (list, search, create, edit, delete).
- **Shared types**: TypeScript pairs share their contract in `packages/shared`. With FastAPI, the web app
  generates its types from the OpenAPI schema (`gen:api`). With Go, the web app declares them itself.
- **Config**: `.env` is written with generated secrets, next to an `.env.example`. Each project has its own
  README with its commands.

### FastAPI

FastAPI apps use a plain virtual environment, without pyproject.toml or uv:

```bash
python3.12 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
```

forge runs this for you. In a Turborepo, the root `npm install` also sets up the API's `.venv`, and the root
`npm run dev` starts the web app and the API together.

Migration commands (npm scripts in a Turborepo, `.venv/bin/alembic …` in a standalone app):

| Command                              | Does                                   |
| ------------------------------------ | -------------------------------------- |
| `npm run db:migration -- "add tags"` | create a migration from your models    |
| `npm run db:migrate`                 | apply all migrations                   |
| `npm run db:sql`                     | print the SQL instead of running it    |
| `npm run db:drift`                   | check that models and migrations match |
| `npm run db:rollback`                | undo the last migration                |

### Go

Go apps lean on the standard library: `net/http` with the chi router, `log/slog` for logs and `testing` for tests.

| For                | Library                                                                 |
| ------------------ | ----------------------------------------------------------------------- |
| PostgreSQL, SQLite | pgx, modernc.org/sqlite (no C compiler needed)                          |
| Queries            | sqlc: you write SQL, it writes the typed Go code. No ORM                |
| Migrations         | goose, built into `cmd/migrate`                                         |
| Validation         | go-playground/validator                                                 |
| Auth               | golang-jwt for sessions; go-oidc for sign-in with Google, Keycloak, …   |
| Rate limiting      | httprate                                                                |

Sign-in with an OpenID Connect provider is off until you set `OIDC_ISSUER`, `OIDC_CLIENT_ID` and
`OIDC_CLIENT_SECRET`. The generated web pages have no button for it: link to `/api/auth/oidc/login`.

In a Turborepo, the root `npm run dev` starts the web app and the API together. The API does not restart when its
code changes.

Commands (npm scripts in a Turborepo, the `go` command alone in a standalone app):

| Turborepo                           | Standalone                             | Does                                    |
| ----------------------------------- | -------------------------------------- | --------------------------------------- |
| `npm run db:migration -- add_tags`  | `go run ./cmd/migrate create add_tags` | create a migration file to fill in      |
| `npm run db:migrate`                | `go run ./cmd/migrate up`              | apply all migrations                    |
| `npm run db:rollback`               | `go run ./cmd/migrate down`            | undo the last migration                 |
| `npm run db:status`                 | `go run ./cmd/migrate status`          | list the migrations                     |
| `npm run db:generate`               | `go generate ./...`                    | write the Go code of your queries again |

Every stack in detail (files, layers, pinned versions): [docs/STACKS.md](docs/STACKS.md).

## Tested

Each of the 88 combinations in `scripts/matrix.ts` is generated, installed and fully checked: typecheck, lint,
format, unit and e2e tests, production build and migrations, on PostgreSQL and SQLite. The Dockerfiles and the
GitHub Actions workflows are reviewed but have not been run.

## Develop

```bash
npm install
npm run typecheck && npm test -- --run && npm run build
node dist/cli.mjs --help
npm run matrix -- vite        # matrix rows whose id contains "vite" (--list to see them all)
```

The matrix needs a local PostgreSQL (`PGHOST`, `PGPORT`, `PGUSER`; default `localhost:5433`), Python 3.12+ and Go.

## License

MIT, Youssef Aserrar.
