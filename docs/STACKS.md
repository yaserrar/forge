# forge: stacks

One section per stack: what it generates, its layers, the versions it was verified with and the checks the
matrix runs. The engine contract is in `docs/DESIGN.md` §3; this file is the practical guide.

| Stack id | Status | Owner |
| --- | --- | --- |
| `vite` | built, matrix green (`vite-all`, `vite-none`, `vite-mixed-pnpm`) | vite stack |
| `fastapi` | built, matrix green (9 `fastapi-*` rows, see its section) | fastapi stack |
| `go` | built 2026-12-24, matrix green (12 `go-*` standalone rows, see its section) | go stack |
| `nest` | built, matrix green (9 `nest-*` rows, see its section) | nest stack |
| `express` | built, matrix green (9 `express-*` standalone rows, see its section) | express stack |
| `next-fullstack` | built, matrix green (7 `nextfs-*` rows, see its section) | next-fullstack stack |
| `next-frontend` | built, matrix green (`next-all`, `next-none`, `next-mixed-pnpm`) | next-frontend stack |
| monorepo (`src/monorepo.ts`) | built, matrix rows for all 8 pairs (see its section) | Compose agent |
| folders layout (`src/folders.ts`) | built 2026-12-04, matrix rows `folders-*` for all 8 pairs (see its section) | layout agent |

## How to add or change a stack

### Files you own

For stack `<id>`: `src/stacks/<id>.ts`, `templates/<id>/**`, your block in `src/versions.ts`
(`<id>Versions`), `test/<id>.test.ts`, and your section below. Do not edit another stack's files. The
engine (`src/engine/*`, `src/plan.ts`, `src/answers.ts`, `src/flags.ts`, `src/prompts.ts`, `src/cli.ts`) and
`src/stacks/types.ts` are shared and stable: if you need a change there, keep the interfaces of DESIGN.md §3
exactly as they are.

### Steps

1. **Replace the placeholder.** `src/stacks/<id>.ts` exports a `Stack` (`src/stacks/types.ts`). The
   placeholder's `layers()` throws `NotBuiltError`; the real one returns its layer list. The registry
   (`src/stacks/index.ts`) already imports it.
2. **Write the layers** under `templates/<id>/<layer>/`. Start from the skill's verified code (copy it, then
   make it conditional). Typical split: `base` (always), one layer per extra (`auth`, `example`, `docker`,
   `ci`, `query`, …), one per database when files differ (`postgres`, `sqlite`). Later layers overwrite
   earlier files at the same path, so an extra can replace a base file instead of `if`-ing it.
3. **Pin versions** in your block of `src/versions.ts` (exact, latest stable from `npm view <pkg>
   dist-tags`; Python as `==x.y.z`). Build package.json / requirements.txt from it in `vars()`; `pick(versions,
   names)` returns a sorted `{ name: version }` map. Nothing else hardcodes a version.
4. **`env(ctx)`**: every variable with its real value (`.env`) and its placeholder (`.env.example`); use
   `secret()` from `src/engine/env.ts` for secrets. The engine writes both files in the app folder. An
   optional setting the code reads but that should stay unset gets `commented: true` (written `# KEY=value`),
   so `.env.example` still lists every variable the app reads.
5. **Steps** (`install`, `post`, `checks`): `cwd` is relative to the project root, so use `cwd: ctx.dir`.
   Helpers in `src/stacks/shared.ts`: `pmInstall(ctx)`, `pmRun(ctx, script, title, env?)`,
   `runCommand(pm, script)` (for README/next steps text), `toJson(value)`.
   - `post` runs only after a successful install (`--no-install` prints them as next steps instead).
     Printed steps (`formatCommand`) of an app below the root read `(cd apps/api && …)`: a subshell, so the
     list pastes from the project root one line after another.
   - `checks(ctx, { databaseUrl })` is what the matrix runs: lint, typecheck, format check, tests, build,
     migrations (`alembic upgrade head` + `alembic check`; `prisma migrate deploy` + `prisma migrate diff`).
     `databaseUrl` is `postgresql://user@localhost:5433/forge_mx_<combo>` for Postgres combos (convert the
     scheme yourself, e.g. `postgresql+asyncpg://`) and `''` for SQLite / no database (use the app's
     default). Pass it through the step's `env` (`DATABASE_URL`): process env wins over `.env` in
     pydantic-settings, dotenv and Prisma.
6. **`nextSteps(ctx)`**: lines printed after `cd <name>` (start the db, migrate, dev command, URLs).
7. **Tests**: `test/<id>.test.ts` with a file-list test (render through `buildPlan` + `renderPlan` for a
   few answer sets, assert the exact paths, and that no output contains `<%`, `%>` or `\n\n\n`).
   See `test/vite.test.ts`.
8. **Matrix**: the rows for your stack already exist in `scripts/matrix.ts` (`npm run matrix -- --list`).
   Make every row that names your stack pass: `npm run matrix -- <filter>`.
9. **Docs**: your section below (what it generates, layers, versions, checks, decisions).

### Templates (src/engine/render.ts)

- `*.eta` files are rendered with Eta 4, `it = { ...ctx, ...stack.vars(ctx), answers }`; the suffix is
  dropped. Other files are copied byte for byte (executable bit kept).
- **Control lines vanish**: a line holding only an evaluate tag (`<% if (it.auth) { %>`, `<% } else { %>`,
  `<% } %>`) is removed with its indentation and newline. So write conditionals on their own lines and the
  output has no stray blank lines. Output tags (`<%= %>`, `<%~ %>`) never trim anything. No HTML escaping
  (`<%= %>` and `<%~ %>` both print raw).
- A rendered file that is only whitespace is not written, and removes a file an earlier layer put at the same
  path (opt-out).
- Renames: `_gitignore` → `.gitignore`, `_npmrc` → `.npmrc`, `_github` → `.github` (npm strips the dotted
  names from published packages), `__name__` in a path → the project slug. `_env.example` files are ignored.
  Other dotfiles (`.prettierrc`, `.oxlintrc.json`, `.dockerignore`, …) can be stored as is.
- `.gitkeep` and `.DS_Store` are never copied (keep empty layers with a `.gitkeep`).
- Generated files must pass the project's own formatter check. The fastest loop: generate with
  `--no-install`, copy in a `node_modules` from an installed run, run the formatter, then port its changes back
  into the templates. Prettier collapses blank-line runs, but `ruff format` wants two blank lines between
  top-level Python definitions: control lines make both work.

### Conventions shared by the TypeScript stacks

From the skills: TypeScript strict (+ `noUncheckedIndexedAccess`), Prettier
`{ "singleQuote": true, "printWidth": 120, "trailingComma": "all" }` (+ `prettier-plugin-tailwindcss` for
fronts), alias `~/*` → `src/*`, iconsax-react Bulk through the generated wrapper `src/components/icon.tsx`
(`<Icon as={Home} />`, see "Icons" below), never lucide, never `<input type="date|time">`, dialogs capped at
`max-h-[calc(100dvh-2rem)]` with `overflow-y-auto` (fit at 1280 / 768 / 375). Scripts named `dev`, `build`,
`lint`, `typecheck`, `format`, `format:check`, `test` so the monorepo can run them through Turborepo.

### Icons (every front: vite, next-frontend, next-fullstack, the monorepo's web app)

The user's request (2026-12-03) replaced the skills' `scripts/patch-iconsax.mjs` postinstall (it rewrote
`node_modules/iconsax-react` so React 19, which ignores function components' `defaultProps`, still drew Bulk /
currentColor / 24 icons). Now the `icons` layer of each front ships `src/components/icon.tsx`:

```tsx
import type { Icon as IconsaxIcon, IconProps as IconsaxIconProps } from 'iconsax-react';
export type IconProps = IconsaxIconProps & { as: IconsaxIcon };
export function Icon({ as: Component, variant = 'Bulk', color = 'currentColor', size = 24, ...props }: IconProps) {
  return <Component variant={variant} color={color} size={size} {...props} />;
}
```

Every generated icon goes through it (`<Icon as={Trash} className="size-4" />`, `<Icon as={dark ? Sun1 : Moon} />`),
the shadcn components swapped from lucide included (dialog close, sonner toasts). No `'use client'`: server
components can pass `as={Home}` too. No generated project has `scripts/patch-iconsax.mjs` or a postinstall
touching iconsax (standalone, monorepo root, Dockerfiles); `test/icons.test.ts` checks both, and that no icon is
rendered directly. Without the `icons` extra there is no wrapper and no iconsax at all.

## Monorepo (full stack, separate front + back, `--layout turbo`: the default)

A Turborepo workspace: `apps/api` + `apps/web` (+ `packages/shared` when both apps are TypeScript), from
`docs/skills/nestjs-nextjs-turborepo.md` §2–§4 and §9. Owner: the Compose agent (`src/monorepo.ts`,
`src/stacks/paired.ts`, `templates/monorepo/**`, `templates/web-paired/**`, the `paired*` layers of the two web
stacks, `test/monorepo.test.ts`, the `monorepoVersions` block).

### How src/plan.ts builds it

1. Two apps: `apps/api` (`ctx.role === 'api'`, name `@<name>/api`) and `apps/web` (`ctx.role === 'web'`,
   name `@<name>/web`, `ctx.backend` set: `{ stack, auth: 'better-auth' | 'fastapi-jwt' | 'go-jwt' | null, example,
   shared }`). Ports: web 3000, API 4000 (Nest/Express), 8000 (FastAPI) or 8080 (Go).
2. Each app renders its own layers into its folder. **The engine leaves out `ROOT_ONLY` files** from app
   output (`src/engine/render.ts`): `.github/`, `.gitignore`, `.npmrc`, `.prettierrc`, `docker-compose.yml`,
   `compose.yaml`, `pnpm-workspace.yaml`, lockfiles, `.vscode/`. So a stack can
   keep those in its standalone layers without checking the role.
3. What **stays in the app**: its `package.json` / `requirements*.txt`, configs (tsconfig, lint config), source,
   tests, `Dockerfile` + `.dockerignore`, `README.md`, `.env` / `.env.example`, and its `.prettierignore`
   (Prettier reads `./.prettierignore` from the folder it runs in, so the app's `format:check` needs its own;
   it was ROOT_ONLY at first, removed from the list 2026-12-03).
4. What a stack must still do itself when `ctx.role !== 'standalone'`: `ctx.name` as the package name; role 'api' imports the contracts from `@<name>/shared` (nest and express: width-aware
   import lines, the name can be long) and depends on it (`*`, `workspace:*` with pnpm); the API Dockerfile
   builds from the workspace root with `turbo prune` (FastAPI: from `apps/api`).
5. Root layers: `monorepo.layers(m)` render at the project root with `it = { ...m, ...monorepo.vars(m),
   answers }`. `MonorepoCtx`: `api`/`web` `{ stack, ctx }`, `shared`, `sharedName`, `pm`, `pmVersion`,
   `ports`, `python`.
6. Steps: `monorepo.install(m)` (`npm install` / `pnpm install` at the root) **replaces** the TypeScript apps'
   own `install()`; for FastAPI it also sets up the API (its `postinstall`, `scripts/venv.mjs`, makes
   `apps/api/.venv`; forge passes `PYTHON=<the python it found>`; with pnpm the root `pnpm-workspace.yaml` has
   `optimisticRepeatInstall: false` so later installs run it too), so `fastapi.install()` returns no step for
   role 'api'. Then each app's `post()`, then `monorepo.post(m)`
   (builds `packages/shared`: the apps import its `dist/`). Checks: each app's `checks()` in its folder, then
   `monorepo.checks(m)`.

### Root layers (templates/monorepo)

| Layer | When | Files |
| --- | --- | --- |
| `monorepo/base` | always | `package.json` (from `rootPackageJson()`), `turbo.json`, `.gitignore`, `.prettierrc`, `.prettierignore`, `pnpm-workspace.yaml` (pnpm), `README.md` |
| `monorepo/shared` | both apps TypeScript | `packages/shared/{package.json,tsconfig.json,tsconfig.build.json}`, `src/{index,api,auth,projects}.ts` + tests |
| `monorepo/docker` | `docker` | `docker-compose.yml` (db + api + web), root `.dockerignore` |
| `monorepo/ci` | `ci` | `.github/workflows/ci.yml` |

- **Root package.json**: `private`, `workspaces: ["apps/*", "packages/*"]` (npm; pnpm uses
  `pnpm-workspace.yaml`), `packageManager: <pm>@<running version>` (Turborepo needs it; read from
  `npm_config_user_agent`, else `<pm> --version`, else the pinned fallback), scripts `dev`, `build`, `lint`,
  `typecheck`, `test` (all `turbo run …`), `format` / `format:check` (`prettier --check .` on the root files
  and `packages/`, then `turbo run format:check` for each app's own formatter, ruff for FastAPI),
  for Prisma APIs `db:migrate` (write and apply a migration) and `db:deploy` (apply them) through the API
  workspace; for FastAPI every Alembic script of `apps/api` (`db:migration`, `db:migrate`, `db:deploy`,
  `db:sql`, `db:drift`, `db:rollback`, see "fastapi"), so `db:deploy` / `db:drift` mean the same for every
  backend; `gen:api` (FastAPI pairs); no `postinstall` for icons. devDependencies: prettier,
  prettier-plugin-tailwindcss, turbo, and with a Next.js web app
  `typescript` at Next's version (5.9.3): npm hoists typescript-eslint / ts-api-utils to the root, and left to
  hoisting the root TypeScript could be the Express API's 7 (no JS API), which crashes ESLint (seen in the
  matrix, `next-express-pg`).
- **turbo.json**: the skill's, with the stacks' script names (`typecheck`, not `check-types`), `format` /
  `format:check` tasks, `build.env: [API_URL, APP_URL, NEXT_OUTPUT]` (Turborepo's strict env mode would hide
  them from `next build`), and `test.passThroughEnv` (`DATABASE_URL`, plus `SECRET_KEY` for FastAPI auth) so
  `turbo run test` reaches the API's test database.
- **.prettierrc** (root): the TS stacks' shared settings plus `tailwindStylesheet` →
  `./apps/web/src/index.css` (Vite) or `./apps/web/src/app/globals.css` (Next). `.prettierignore` ignores
  `apps` (each app checks itself).
- **pnpm-workspace.yaml**: `packages` + `allowBuilds` merged from what each app's standalone
  `pnpm-workspace.yaml` allows (`pnpmAllowBuilds()` renders the apps standalone and reads theirs). FastAPI
  pairs add `optimisticRepeatInstall: false`: pnpm otherwise answers "Already up to date" and skips every lifecycle script once node_modules is in place, so apps/api's postinstall would not
  recreate a deleted `.venv` or pip-install an edited requirements file (seen 2026-12-04 with pnpm 12.21.0;
  with the setting, each `pnpm install` runs it, as each `npm install` does).
- **packages/shared** (`@<name>/shared`): the skill §4 package (ESM, `tsc` to `dist/`, `exports` types +
  default), same exports as nest's / express's `src/contracts` (`apiErrorBodySchema`, `ApiErrorBody`;
  example: `Paginated`, `idSchema`, `pageQuerySchema`, project schemas and DTOs; auth: `USER_ROLES`,
  `UserRole`, `SESSION_COOKIE_PREFIX`, `UserDto`). TypeScript, zod and Vitest versions are the API's (TS 6 with
  nest, 7 with express). If nest's or express's contracts change, change `templates/monorepo/shared` too.
- **docker-compose.yml**: `db` (Postgres, the API stack's image), `api` (TS: `context: .`,
  `dockerfile: apps/api/Dockerfile`; FastAPI: `context: apps/api`; `env_file: apps/api/.env`, Compose
  database URL, `COOKIE_SECURE: 'false'` with auth), `web` (`context: .`, `apps/web/Dockerfile`, build arg and
  env `API_URL=http://api:<port>`).
- **CI**: one job: (Postgres service) → pnpm/action-setup (pnpm) → setup-node 24 → (FastAPI:
  `actions/setup-python@v7` from `apps/api/.python-version`, pip cache on `apps/api/requirements*.txt`) →
  `npm ci` / `pnpm install --frozen-lockfile` (FastAPI: its postinstall makes `apps/api/.venv` and
  pip-installs `requirements-dev.txt`) → `format:check` → `turbo run lint typecheck test build` → the API's
  `db:deploy && db:drift` (Prisma or Alembic, same script names) → the TS API's `test:e2e`, or for FastAPI
  `.venv/bin/pip-audit -r requirements.txt` in apps/api (the skill's security checklist).

### The web app's paired side (src/stacks/paired.ts)

`pairedFlags(ctx, 'next' | 'vite')`: `betterAuth` (nest, express) / `jwtAuth` (FastAPI, Go) / `go` / `example` /
`screens` (auth or example) / `shared` (TS API) / `openapi` (FastAPI) / `privatePath` (`/projects` with the
example, else `/dashboard`) / `pairedDocker` / `workspace` (role 'web': a Turborepo member; false in `web/` of
the folders layout) / `contractsFrom` (the module the screens import the TS contract from: `@<name>/shared`, or
`~/contracts` in folders) / `contractsWhere` / `apiDir` + `apiFolder` (`apps/api` or `api`, for comments and UI
text). The `@<name>/shared` dependency is added only with `workspace`. Both web stacks spread them into their
vars and add, in order:

| Layer | When | What |
| --- | --- | --- |
| `web-paired/inputs` | screens (applied right after `base`, so forms/shadcn override it) | plain `field/input/label/textarea`, `form-errors.ts` (`zodFieldErrors`, `serverErrors`) + test |
| `vite/paired-plain-ui` | vite, screens, no shadcn | the plain Button with `buttonVariants` (links styled as buttons) |
| `web-paired/shadcn-next` | next, screens, shadcn | shadcn field/input/label/separator/textarea/dialog (forms-shadcn's) |
| `web-paired/shadcn-example` | example, shadcn | shadcn `alert-dialog` (delete confirmation) |
| `web-paired/common` | screens | `types/{user,project}`, `schemas/{auth,project}`, `services/api/{auth,projects}`, `hooks/{auth,projects}`, `lib/{auth-client,query-keys,format,safe-next}`, `components/{auth,projects,shared}` |
| `web-paired/openapi/<set>` | FastAPI | `src/types/api.gen.ts` for `base` / `auth` / `example` / `auth-example` |
| `next-frontend/paired-screens` | next, screens | `proxy.ts`, `lib/server-session.ts`, `(auth)` sign-in/sign-up pages, `(app)` layout + projects or dashboard page, header with nav + `UserNav`, providers (401 → sign-in) |
| `vite/paired-screens` | vite, screens | react-router (`BrowserRouter` in `main.tsx`, `Routes` in `app.tsx`), `pages/*`, `RequireAuth`, header + `UserNav`, providers (401 → sign-in), page titles, app test on `MemoryRouter` |
| `next-frontend/paired` | next, `workspace` only | `next.config.ts` with `outputFileTracingRoot` and `turbopack.root` at the workspace root; the monorepo Dockerfile (docker). Folders: the standalone `next-frontend/docker` layer instead (docker) |
| `vite/paired` | vite | Dockerfile + `nginx.conf.template` (static app, `/api/*` proxied to `API_URL`) (docker): turbo prune from the workspace root, or (folders) built from `web/` with its own `.dockerignore` |

- **Same UI for every backend.** Components only see camelCase `ProjectDto` / `Paginated` and
  `hooks/auth.ts`'s `useSession()` (`{ user, isPending }`) and `useAuthActions()` (`signIn`, `signUp`,
  `signOut`, throwing `ApiError`). Behind them: Better Auth's client (`better-auth/react`, admin plugin) or
  FastAPI's `/api/auth/{login,register,logout,me}` (in TanStack Query under `qk.session`, or a small
  `useSyncExternalStore` store without the query extra). The FastAPI projects service maps snake_case
  (`page_size`, `created_at`) to the UI shape once.
- **Types**: TS pairs re-export from `@<name>/shared` (the project form reuses `projectBodySchema.shape.name`);
  FastAPI pairs use `components['schemas'][…]` from `src/types/api.gen.ts`, which ships pre-generated (written
  at forge build time from each set's `python -m app.openapi`, identical for SQLite and Postgres and with or
  without rate limiting; only the title differs, which openapi-typescript drops). The web `gen:api` script runs
  openapi-typescript through `npx --yes` / `pnpm dlx` (pinned 7.13.0, not a devDependency: it peers on
  TypeScript 5 and the Vite app has 7), then Prettier. The matrix regenerates it and typechecks.
  To refresh the shipped files after an API change: generate a pair per set, run `npm run gen:api`, copy
  `apps/web/src/types/api.gen.ts` into `templates/web-paired/openapi/<set>/src/types/`.
- **Auth gating**: Next: `src/proxy.ts` checks the cookie (Better Auth: `getSessionCookie` with
  `SESSION_COOKIE_PREFIX` from the shared package; FastAPI: `SESSION_COOKIE` from `.env`, default `session`),
  the `(app)` layout calls `requireUser()` (`lib/server-session.ts`: `GET ${API_URL}/api/me` or
  `/api/auth/me` with the request's cookies), the `(auth)` layout sends signed-in users on. After signing in,
  a full page load (`window.location.assign(next)`): `router.replace` reused the redirect the client router
  cached while signed out. Vite: `RequireAuth` around private routes. With the query extra, a 401 on any
  query or mutation sends the browser to `/sign-in?next=…`.
- **package.json additions** (`pairedPackage()`): `@<name>/shared` (TS pairs), `zod` (screens),
  `better-auth` (Better Auth), `sonner` (example), `react-router` (vite screens), `server-only` (next with
  auth), script `gen:api` (FastAPI).

### Checks (matrix)

Each app's own checks, then: `packages/shared` typecheck + tests (TS pairs); FastAPI pairs: the API's
`openapi`, the web's `gen:api`, the web typecheck again; root `format:check`; `npx turbo run lint typecheck
test --concurrency=2` (proves the Turborepo wiring across both apps, the Python one included). Rows: the 16
pairs × {postgres default extras, + auth}, plus `vite-fastapi-sqlite-plain` (no front extras),
`vite-fastapi-sqlite-pnpm` (the root `pnpm install` sets up apps/api/.venv),
`next-express-sqlite-pnpm`, `vite-nest-pg-authonly-pnpm`, `next-nest-nodb`.

Verified versions (`monorepoVersions`, 2026-12-03): turbo 2.11.13, prettier 3.10.2,
prettier-plugin-tailwindcss 0.8.1, react-router 8.5.3, openapi-typescript 7.13.0, server-only 0.0.1;
`packageManager` fallbacks npm 11.8.0, pnpm 12.21.0.

## Folders layout (full stack, separate front + back, `--layout folders`)

User request 2026-12-03: "make the use of turborepo optional so i can generate full stack app in 2 frameworks
but without turborepo and its only 2 folders and i have to enter each one and run each one separate". Asked as
"How should the two apps live?" (Turborepo: one install and one dev command from the root / Two separate
folders: install and run each one on its own; default Turborepo), only for a full stack with a separate front
and back (`--layout` elsewhere is an error; `--layout` alone implies that shape). Owner: `src/folders.ts`,
`templates/folders/**`, `test/folders.test.ts`, the `folders-*` matrix rows.

```
<name>/
├── api/                 the API as a standalone app: package.json + lockfile, or .venv + requirements*.txt
├── web/                 the web app as a standalone app, paired with the API
├── docker-compose.yml   docker extra: db + api (build ./api) + web (build ./web)
├── .github/workflows/   ci extra: ci.yml, one job per folder
├── .gitignore           the root's own (OS, editors, stray node_modules / .env); each app has its own
└── README.md            two terminals: cd api && …, cd web && …
```

No root package.json, turbo.json, pnpm-workspace.yaml, Prettier config or packages/. One git repository.

### How src/plan.ts builds it

1. Two apps, both `ctx.role === 'standalone'` (each is a complete app on its own): `api` (name `@<name>/api`,
   `ctx.backend` null) and `web` (name `@<name>/web`, `ctx.backend` set exactly as in the Turborepo). Ports as
   in the Turborepo. `plan.folders` holds the `FoldersCtx` (`api`, `web`, `contracts`); `plan.monorepo` is null.
2. Each app renders its standalone layers into its folder. The engine drops only `FOLDERS_ROOT_ONLY`
   (`.github/`, `docker-compose.yml`, `compose.yaml`; the root owns them), so each app keeps its own
   `.gitignore`, `.npmrc`, `.prettierrc` / `.prettierignore`, `pnpm-workspace.yaml` (pnpm build approvals),
   Dockerfile + `.dockerignore`, README, `.env`, and gets its own lockfile when installed.
3. The stacks: nest / express / fastapi render exactly as a backend alone (their contracts in `src/contracts`,
   their own Dockerfile, FastAPI's venv install steps and README with `.venv/bin/alembic …` lines). Their READMEs
   only point Docker and CI at the root (`../docker-compose.yml`, `../.github/workflows/ci.yml`, job `api`) when
   `answers.layout === 'folders'` (FastAPI's README does the same for role 'api' in the Turborepo: the root
   Compose file and the root workflow). The web stacks see `pairedFlags(ctx).workspace === false`: the paired
   screens, but no `@<name>/shared` dependency (contracts from `~/contracts`), the standalone `next.config.ts`
   (no workspace root), and a Dockerfile built from `web/` with the docker extra (Next: the `next-frontend/docker`
   layer; Vite: `vite/paired`'s folders branch).
4. Root layers, `folders.layers(f)` with `it = { ...f, ...folders.vars(f), answers }`:

| Layer | When | Files |
| --- | --- | --- |
| `folders/base` | always | `README.md` (layout, two terminals with install + migrate + dev per app, commands, API types or the contract, auth, Docker, CI), `.gitignore` |
| `folders/docker` | `docker` | `docker-compose.yml`: `db` (Postgres, the API stack's image), `api` (`build: ./api`, `env_file: ./api/.env`, Compose database URL, `COOKIE_SECURE: 'false'` with auth), `web` (`context: ./web`, build arg and env `API_URL=http://api:<port>`) |
| `folders/ci` | `ci` | `.github/workflows/ci.yml`: job `api` = the API's own standalone workflow (rendered, then `apiJob()` renames `check` → `api`, adds `defaults.run.working-directory: api`, and points setup-node's `cache-dependency-path` / setup-python's `python-version-file` and pip cache at `api/`); job `web` (setup-node with `web/<lockfile>`, install, typecheck, lint, format:check, test, build) |

5. `folders.finish(f, files)`: with a TypeScript API and screens (auth or the example; the only code that
   imports the contract), every `api/src/contracts/*.ts` is copied to `web/src/contracts/` with
   `// A copy of ../api/src/contracts/<file> (the API's contract): keep the two in sync.` on top and
   extensionless relative imports (`./api`, the web apps resolve like a bundler), and the API's file gets
   `// The web app keeps a copy in ../web/src/contracts/<file>: change both together.` Without screens there is
   no copy (the web app has no zod then).
6. Steps: no root install. `installSteps` runs each app's own `install()` in its folder (titles end with
   `in api/` / `in web/`), then each app's `post()`. Checks: each app's `checks()` in its folder; FastAPI pairs add
   `.venv/bin/python -m app.openapi` in `api/`, `gen:api` and `typecheck` in `web/` (the shipped
   `src/types/api.gen.ts` still matches). Next steps: `docker compose up -d db` (pg + docker), then
   `# Terminal 1, the API (api/):` / `cd api` / the API's lines, `# Terminal 2, the web app (web/), from the
   project folder:` / `cd web` / the web app's lines (FastAPI: the gen:api round trip last).

Matrix rows (each app installed and checked inside its own folder): `folders-{next,vite}-{nest,express,fastapi,go}-pg`
(default extras), `folders-vite-fastapi-sqlite-auth`, `folders-next-nest-pg-auth`,
`folders-vite-express-sqlite-auth-pnpm` (forms + icons, no query / shadcn). Turborepo output was diffed
byte for byte against the previous build for 30 pair variants and 6 standalone apps: unchanged (only secrets
and migration dates differ). One fix came out of the long row ids and touches every Vite app: `src/app.test.tsx`
puts the title in a `const` first, so a project name over ~35 characters no longer breaks `prettier --check`
(the JSX `<h1>` lines still assume a name under ~55 characters).

## vite

Vite + React 19 + TypeScript SPA. No skill of its own: it mirrors `nextjs-frontend.md`'s client conventions
(one fetch wrapper, component → hook → service → client, query keys, design tokens, iconsax Bulk, shadcn
"radix-vega"), with Vite's tooling as `create-vite` 9.4 writes it (TypeScript project references, oxlint).

What it generates (standalone, all extras): `index.html` (theme applied before first paint),
`vite.config.ts` (Tailwind plugin, `~` alias, port 3000, `/api` proxy to `API_URL` from `.env` for dev and
preview, React / vendor chunks, Vitest jsdom config), `tsconfig.{json,app.json,node.json}`, `.oxlintrc.json`,
`.prettierrc`, `.prettierignore`, `.gitignore`, `README.md`, `components.json`,
`.env` / `.env.example` (`API_URL`), and `src/`: `main.tsx`, `app.tsx` (header, theme toggle, API status card,
notes card), `index.css` (shadcn neutral tokens + the skills' brand/success/warning/danger tokens, light and
dark, reduced motion), `components/{providers,api-status,icon}.tsx`, `components/layout/theme-{provider,toggle}.tsx`,
`components/ui/*`, `components/notes/*`, `hooks/health.ts`, `services/api/{client,health}.ts` (client verbatim
from the skill), `lib/{utils,query-client,query-keys,form-errors}.ts`, `schemas/note.ts`, `types/health.ts`,
tests next to the code, `test/setup.ts`.

Layers (in order): `vite/base` → `vite/query` → `vite/forms` → `vite/shadcn` → `vite/forms-shadcn` →
`vite/icons`, then with `ctx.backend` the paired layers (see "Monorepo" → "The web app's paired side").

- Without `shadcn`, `base` and `forms` ship small primitives with the shadcn API (`Button` variant/size,
  `Card*`, `Skeleton`, `Input`, `Label`, `Textarea`); the shadcn layer overwrites them with the real
  components (same import paths), so app code is the same either way.
- `forms` + `shadcn`: the notes example is a Dialog + shadcn `Field` form (the skill's pattern); `forms` alone:
  an inline form with labels and `aria-describedby` errors.
- Without `query`, `useHealth` is a small `useEffect` hook with the same shape as `useQuery`'s result.
- Without `icons`: text labels instead of icons, an inline SVG close cross in the shadcn Dialog, no iconsax
  dependency, no `src/components/icon.tsx`.
- Theme: an own `ThemeProvider` (light / dark / system, `localStorage.theme`, `.dark` on `<html>`) instead of
  next-themes; the shadcn `sonner` wrapper reads it.
- `ApiStatus` calls `GET /api/health` and shows connected / not reachable + Retry. Every forge backend
  answers `{ "status": "ok" }` there.

Paired with a backend (`ctx.backend` set: role `web` in the Turborepo, or role `standalone` in `web/` of the
folders layout): package name `@<name>/web`, `API_URL` = the API port (4000 or 8000), and the paired layers
(react-router screens: sign-in / sign-up and the route guard, projects screen, `gen:api` for FastAPI, the TS
contract from `@<name>/shared` or `~/contracts`, the web Dockerfile): see "Monorepo" → "The web app's paired
side". `vite/paired`'s Dockerfile builds from the workspace root with turbo prune (`workspace`), or from `web/`
with `npm ci` / `pnpm install` + `.dockerignore` (folders); both serve `dist` with nginx.

Checks (matrix): `typecheck` (`tsc -b`), `lint` (`oxlint --max-warnings 0`, plugins react, typescript, oxc,
jsx-a11y, vitest; correctness = error), `format:check` (`prettier --check .`), `test` (`vitest run`: API
client error parsing, App render with mocked fetch, form-errors, zod schema), `build` (`tsc -b && vite build`).

Verified versions (`viteVersions`, 2026-12-03): react / react-dom 19.3.1, vite 8.4.1, @vitejs/plugin-react
6.3.1, typescript 7.0.2, tailwindcss / @tailwindcss/vite 4.3.5, oxlint 1.96.0, prettier 3.10.2,
prettier-plugin-tailwindcss 0.8.1, vitest 5.1.2, jsdom 31.0.1, @testing-library/react 16.3.3 (+ dom 10.4.2,
jest-dom 8.0.0, user-event 14.6.14), @tanstack/react-query 5.108.4, sonner 2.0.8, radix-ui 1.8.1,
react-hook-form 7.92.0, @hookform/resolvers 7.0.10, zod 4.6.7, iconsax-react 0.0.8.

Decisions:
- oxlint, not ESLint: what `create-vite` ships today, and typescript-eslint does not support TypeScript 7
  (peer `<6.1`). The skills' API side uses oxlint too.
- `erasableSyntaxOnly` is off (create-vite turns it on): the skill's `ApiError` uses constructor parameter
  properties.
- shadcn components were generated with `shadcn@4.24.0` (`radix-vega`), then: `cn` from `~/lib/utils`
  (clsx + tailwind-merge, not the new `cn` package), lucide placeholders → iconsax through `<Icon as={…} />` (`CloseCircle`,
  `TickCircle`, `InfoCircle`, `Warning2`), the dialog capped at `max-h-[calc(100dvh-2rem)]` with
  `overflow-y-auto`, and the `data-open` / `data-closed` / … variants copied into `index.css` instead of
  depending on the `shadcn` package for `shadcn/tailwind.css`.
- `components.json` (all three fronts) says `"iconLibrary": "lucide"` even with `icons`: shadcn has no iconsax
  option, and an unknown value makes `shadcn add` import a missing `icon-placeholder` module. The generated
  README tells the person to swap the lucide imports `shadcn add` writes for iconsax icons through `<Icon as={…} />` and remove
  `lucide-react` (the skills' own workflow). Checked with `shadcn@4.24.0 add select` on a generated Vite app.
- The Vite root `tsconfig.json` (solution style, `files: []`) repeats the `~/*` path alias: shadcn reads the
  alias from the root file, and without it `shadcn add` wrote into a literal `~/components/ui/` folder.
- Browser check (Playwright, all extras, dev server): 1280 (light), 768 and 375 (dark): the dialog opens,
  validates, fits (at 375 × 380 it scrolls inside), no horizontal scroll.

Matrix: `npm run matrix -- vite-all vite-none vite-mixed` → 3 passed (6/6 steps each: generate + install,
typecheck, lint, format check, tests, build).

## fastapi

FastAPI backend from `docs/skills/fastapi-backend.md` (§2–§9 copied, then made conditional): Python 3.12,
async SQLAlchemy 2 + Alembic, pydantic-settings, `AppError` → `{"detail", "code"}`, request log with
`x-request-id`, JWT in an httpOnly cookie + Bearer, in-memory rate limiter, pytest on the real database, Ruff,
mypy `--strict`, Docker, GitHub Actions. Port 8000, everything under `/api` (health at `GET /api/health`).

What it generates (standalone, every extra, Postgres): `requirements.txt` (the app's dependencies, `==`
pins), `requirements-dev.txt` (`-r requirements.txt` + pytest, ruff, mypy, pip-audit, pinned), `ruff.toml`,
`mypy.ini`, `pytest.ini` (the skill's tool config, moved out of pyproject: user request 2026-12-03, no
pyproject.toml and no uv), `.python-version`, `.gitignore`, `README.md`, `.env` / `.env.example`,
`alembic.ini` (date-prefixed file names), `alembic/{env.py,script.py.mako}` (URL from the settings, typed
py312 script template), `alembic/versions/0001_initial_schema.py`, `app/main.py` (`create_app()`, lifespan,
CORS only when configured, request log, docs off in production), `app/openapi.py` (`python -m app.openapi` →
`openapi.json`), `app/dependencies.py`, `app/core/{config,db,errors,logging,security,rate_limit}.py`,
`app/models/{user,project}.py`, `app/schemas/{common,user,project}.py`, `app/services/{users,projects}.py`,
`app/routers/{api,health,auth,projects}.py`, `tests/{conftest,test_health,test_auth,test_projects,test_rate_limit}.py`,
`tests/unit/test_rate_limit.py`, `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `.github/workflows/ci.yml`.

Layers (in order): `fastapi/base` → `fastapi/db` (postgres or sqlite) → `fastapi/limiter` (`ratelimit` or
`auth`) → `fastapi/auth` → `fastapi/example` → `fastapi/docker` → `fastapi/ci` → `fastapi/workspace` (role
'api' only). Most files are `.eta` with `it.pg` / `it.sqlite` / `it.auth` / `it.example` / `it.ratelimit`
branches; files a combination doesn't need render empty and are not written (`dependencies.py` without a
database or limiter, `schemas/common.py`, the migration without models, `tests/test_rate_limit.py`).

- **Databases.** Postgres: `asyncpg`, default `postgresql+asyncpg://postgres:postgres@localhost:5432/<name>`
  (the Compose service). SQLite: `aiosqlite`, `./dev.db`; `core/db.py` adds `create_engine()` with
  `PRAGMA foreign_keys=ON` and SQLAlchemy's BEGIN recipe (so the tests' SAVEPOINT rollback works), Alembic
  runs in batch mode, and `schemas/common.py` has `UTCDateTime` (SQLite returns naive datetimes; the API
  always sends `+00:00`). The settings switch `postgresql://` / `postgres://` / `sqlite://` URLs to the async
  driver, so the matrix's plain URL (and hosting platforms') work as is. `db none`: no SQLAlchemy, Alembic,
  `SessionDep` or migration at all; health answers without a query.
- **Migrations.** One shipped initial migration per model set (users, projects, both, owner FK only with
  auth), rendered per dialect exactly as `alembic revision --autogenerate` writes it on that database (then
  ruff-formatted): `server_default=sa.text("now()")` vs `"(CURRENT_TIMESTAMP)"`, batch index ops on SQLite.
  Revision id `0001`. Verified by `alembic upgrade head` + `alembic check` on both databases. With a database
  but neither `example` nor `auth`, no migration ships (`alembic revision` creates `versions/`).
- **Example without auth.** Projects are global (unique name), loaded through `ExistingProject`; with auth
  they are owner-scoped as in the skill (`OwnedProject`, unique per owner, 404 for someone else's).
- **Rate limiting.** `auth` always limits register (5/min) and login (10/min) per IP (the skill's security
  floor), so the limiter ships with `auth` too. The `ratelimit` extra adds an API-wide per-IP limit on the
  `/api` router (`RATE_LIMIT_PER_MINUTE`, default 120). `RateLimiter.reset()` is used by the tests instead of
  poking `_hits`.
- **Tests.** Postgres: `<db>_test` on the server of `DATABASE_URL` (or `TEST_DATABASE_URL`; the name must
  end with `_test`); the conftest creates it on the first run (connects to the `postgres` maintenance
  database, needs CREATEDB). SQLite: `dev_test.db`. Each test runs in a rolled-back transaction (skill §6).
  With `db none`, the client fixture has no database. `filterwarnings = ["error"]` stays on.
- **Install.** `<python> -m venv .venv` (the first python >= 3.12 on PATH: python3.14 … python3), then
  `.venv/bin/python -m pip install -r requirements-dev.txt`. Tools run as `.venv/bin/X` (checks, README, the
  role-'api' package.json). `post`: SQLite only, `alembic upgrade head` (creates `dev.db`).
- **Alembic commands** (user request 2026-12-03): `db:migration` = `alembic revision --autogenerate -m`,
  `db:migrate` = `alembic upgrade head`, `db:deploy` = the same (one name for root/CI across backends),
  `db:sql` = `alembic upgrade head --sql` (offline mode in `alembic/env.py`: it never reads the database, so it
  prints every migration from the first one, `alembic_version` included; the READMEs say so and give
  `alembic upgrade <current revision>:head --sql` for the newer ones only), `db:drift` = `alembic check`,
  `db:rollback` = `alembic downgrade -1` (`ALEMBIC_SCRIPTS` in `src/stacks/fastapi.ts`). Alone the app has no
  package.json: the README lists them as `.venv/bin/alembic …` lines (db:deploy's duplicate line left out).
  With npm the message goes after `--` (`npm run db:migration -- "add tags"`); pnpm passes `--` on to the
  script (alembic would then reject `-m --`), so `pnpm db:migration "add tags"`: the READMEs print the right one.
- **Docker / CI** (written, not run: no Docker here, CI not executed). The Dockerfile makes `/venv` and
  `pip install -r requirements.txt` (no dev tools) on `python:3.12-slim`; SQLite gets a `/app/data` volume.
  Compose: Postgres 17 (`postgres:17`: the 18 image moved its data directory) + the API; or the API alone.
  CI: `actions/setup-python@v7` (`.python-version`, pip cache), `python -m pip install -r requirements-dev.txt`,
  ruff, mypy, migrations + `alembic check`, pytest, then `pip-audit -r requirements.txt` (skill §8), with a
  Postgres service for Postgres; `actions/checkout@v7`.
- **Role 'api'** (Turborepo): plus a `package.json` (name `@<name>/api`, no dependencies) whose scripts
  `postinstall` (`node scripts/venv.mjs`), `dev`, `lint`, `format`, `format:check`, `typecheck`, `test`, the
  `db:*` scripts above and `openapi` call the venv tools, so Turborepo can run them and the root install sets
  the app up. `scripts/venv.mjs` (layer `fastapi/workspace`): reuses `.venv` when its python is >= 3.12, else
  creates it with `$PYTHON` or the first python3.x >= 3.12 on PATH (its paths are cross-platform, as the user
  asked: `py -3` and `Scripts/python.exe` on Windows), then pip-installs `requirements-dev.txt` unless the sha256 of both requirements files matches
  `.venv/.requirements.sha256`; no Python → a clear error and exit 1. The other scripts are the agreed
  `.venv/bin/<tool>` commands, so FastAPI apps (standalone, folders or Turborepo) run on macOS, Linux or WSL,
  not native Windows: every generated README says so, and forge itself stops on win32 before installing
  (`pythonProblem`; a warning with `--no-install`). Not tested on Windows (no machine). `python -m app.openapi` writes
  `openapi.json` for the web app's `gen:api`. ROOT_ONLY files (compose, CI, .gitignore) are dropped by the
  engine; the root `.gitignore` must cover `.venv/`, `__pycache__/`, `*.db`, `.pytest_cache/`, `.mypy_cache/`,
  `.ruff_cache/`. `nextSteps` starts with `cd apps/api`. Role 'api' means "member of the Turborepo": an API
  in a plain folder (no workspace) renders as 'standalone' (no package.json, venv install steps): that is
  what `--layout folders` does (`api/`, see "Folders layout"; `nextSteps` then starts with `cd api`).

Checks (matrix, in the app folder): `ruff check .`, `ruff format --check .`, `mypy app tests`, `pytest -q`
(with `DATABASE_URL` = the matrix database), then with a database `alembic upgrade head`, `alembic check` and
`alembic upgrade head --sql`. In a pair the monorepo checks also run the root `db:sql` (the forwarding).

Verified versions (`fastapiVersions`, 2026-12-04, Python 3.12.16, pip 26.2): fastapi 0.165.2 (Starlette
1.10.0), uvicorn[standard] 0.55.0, pydantic 2.14.4, pydantic-settings 2.16.4, python-multipart 0.0.34, httpx
0.29.0, sqlalchemy[asyncio] 2.1.9, alembic 1.20.1, asyncpg 0.32.0, aiosqlite 0.22.1, pyjwt 2.15.1,
pwdlib[argon2] 0.4.2, email-validator 2.4.0, pytest 9.2.0, ruff 0.17.6, mypy 2.4.1, pip-audit 2.10.1 (all the
latest on PyPI that day). Direct dependencies are pinned with `==`; their own dependencies (Starlette,
pydantic…) resolve to the newest compatible release at install time.

On 2026-12-06 that bit: opentelemetry-api 1.46 (pulled in by fastapi 0.165.1) warns on import, and
`filterwarnings = error` in pytest.ini turned it into an import error, so every new project's tests failed.
fastapi 0.165.2 fixes the import; the pin moved to it. Re-run `npm run matrix -- fastapi` before a release.

Matrix rows: `fastapi-{pg,sqlite,nodb}` (default extras), `fastapi-{pg,sqlite}-auth`,
`fastapi-pg-auth-ratelimit` (users-only migration), `fastapi-sqlite-min` (a database, no model),
`fastapi-nodb-ratelimit`, `fastapi-sqlite-all`. The matrix also drops `forge_mx_<combo>_test`.

## go

Go backend (user request 2026-12-24, with the library list). No skill of its own. The JSON contract is nest's /
express's (camelCase, `{ statusCode, message, code?, issues? }`, `{ items, total, page, pageSize, pageCount }`); the
auth endpoints are fastapi's (`/api/auth/{register,login,logout,me}`). Module `<name>/api` (`vendor-app/api` for a
project named `vendor`: Go refuses imports that start with `vendor/`), port 8080, everything under `/api`.

| For | Library |
| --- | --- |
| HTTP, logs, tests | `net/http` + chi, `log/slog`, `testing` (the standard library otherwise) |
| Database | pgx (pool) or modernc.org/sqlite (no cgo); sqlc writes the query code; goose migrates |
| Validation, settings | go-playground/validator; environment + godotenv, parsed and checked at start |
| Auth | golang-jwt (HS256), Argon2id from x/crypto, go-oidc + x/oauth2 |
| Rate limiting | httprate, in memory |

Not on the user's list, needed by it or by a forge option: httprate, godotenv, google/uuid, x/crypto, x/oauth2,
modernc.org/sqlite.

Layers (in order): `go/base` → `go/db` → `go/gen/<db>-<set>` → `go/limiter` (`ratelimit` or `auth`: login and register
are always limited) → `go/auth` → `go/example` → `go/docker` → `go/ci` → `go/workspace` (role `api` only: a package.json
of scripts).

- **go.mod** lists the direct dependencies, pinned. `install()` is `go mod tidy`: it adds the indirect ones and go.sum.
  Go takes the lowest versions that satisfy go.mod, so the result does not move over time.
- **sqlc**: `go/gen/{postgres,sqlite}-{empty,auth,example,auth-example}` ship `internal/db/gen` as sqlc writes it for that
  schema. After a change to `00001_init.sql.eta`, `queries/*.sql` or `sqlc.yaml.eta`, or to the sqlc pin: render each
  set, run `go generate ./...` in it and copy `internal/db/gen` back. The `sqlc diff` check fails otherwise.
- **Tests** call the API over HTTP. PostgreSQL: a new schema per test in `TEST_DATABASE_URL` (the database is created
  when missing, its name must end with `_test`; skipped when unset). SQLite: a temporary file per test.
- **OIDC** (state, nonce, PKCE) is off until `OIDC_ISSUER` / `OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET` are set. Accounts are
  found by `<issuer>|<subject>`; an email that already has an account is refused, not linked. The web app has no button
  for it. The tests run it against a fake provider.
- **Web app** (`ctx.backend.auth` = `go-jwt`): the JWT screens of FastAPI pairs, with types declared in `src/types` (no
  shared package, no OpenAPI).
- **Turborepo**: the root forwards `GO_DB_SCRIPTS` (`db:migration`, `db:migrate`, `db:deploy`, `db:rollback`, `db:status`,
  `db:generate`, `db:drift`); `globalPassThroughEnv` lets Go's own variables through.
- No restart on a change: `go run` in `dev`; the README names air.
- `goProblem()` (plan.ts) stops an install without Go 1.21+; from 1.21, `go` downloads the version go.mod asks for.

Verified versions (`goVersions`, 2026-12-24, Go 1.27.5; `go vet` also on 1.26.0): see `src/versions.ts`. sqlc stays on
1.31.1: 1.32.0 needs Go 1.27.

Checks: `gofmt -d .` (exits 1 on a difference), `go mod tidy -diff`, `go vet`, `go test`, `go build`, then with a
database: migrate up, down, up, and `sqlc diff`. Also run once by hand on 2026-12-24: all 18 combinations of database ×
auth × example × ratelimit, `go test -race` on both databases with every extra, and govulncheck (nothing found).

Matrix rows: `go-{pg,sqlite,nodb}` (default extras), `go-{pg,sqlite}-auth`, `go-pg-auth-ratelimit`, `go-pg-example`,
`go-pg-min`, `go-sqlite-authonly`, `go-sqlite-example`, `go-sqlite-min`, `go-nodb-ratelimit`; pairs `{next,vite}-go-pg`,
`{next,vite}-go-pg-auth`, `vite-go-sqlite-pnpm`, `next-go-sqlite-authonly`, `folders-{next,vite}-go-pg`.

## nest

NestJS 12 API, standalone or as `apps/api`. Source: the API half of `docs/skills/nestjs-nextjs-turborepo.md`
(§1, §2, §5–§7, §9–§10), copied and made conditional. ESM (`"type": "module"`, `nodenext`, `.js` imports).

What it generates (standalone, every extra): `package.json`, `nest-cli.json`, `tsconfig{,.build}.json`,
`vitest.config.ts` (unit, `src/**/*.spec.ts`), `vitest.config.e2e.ts` (e2e, `test/*.e2e-spec.ts`), `.oxlintrc.json`,
`.prettierrc`, `.prettierignore`, `.gitignore`, `README.md`, `.env` / `.env.example`, `prisma.config.ts`,
`prisma/schema.prisma` + `prisma/migrations/` (initial migration), `Dockerfile`, `.dockerignore`,
`docker-compose.yml`, `.github/workflows/ci.yml`, `pnpm-workspace.yaml` (pnpm only) and `src/`:
- `main.ts` (pino, Swagger at `/api/docs` outside production, port), `app.setup.ts` (shared with the e2e tests:
  `LoggerErrorInterceptor`, `trust proxy`, cookie-parser with auth, prefix `api`, shutdown hooks), `app.module.ts`
  (global guards / pipe / filter as `APP_*` providers);
- `config/env.ts` (Zod env, readable boot error), `common/` (`errors.ts` helpers, `validation.ts` =
  `StandardSchemaValidationPipe` with the uniform 400, `logger.ts`, `filters/http-exception.filter.ts`);
- `health/` (`GET /api/health` → `{ "status": "ok" }`, 503 `DB_DOWN` when the database is unreachable);
- `contracts/` (`api.ts`, `auth.ts`, `projects.ts`, `index.ts`): the skill's `packages/shared`, kept inside the app;
- db: `prisma/prisma.{service,module}.ts` (`@prisma/adapter-pg` or `@prisma/adapter-better-sqlite3`), client
  generated into `src/generated/prisma` (git-ignored, `postinstall: prisma generate`);
- auth: `auth/auth.ts` (Better Auth: email + password, admin plugin, roles `admin` / `member`, cookie prefix = slug),
  `common/decorators/auth.decorators.ts` (`@Public()`, `@Roles()`, `@CurrentActor()`),
  `common/guards/app-auth.guard.ts` (global), `me/me.controller.ts` (`GET /api/me`), `mail/` (Resend, or the log
  without `RESEND_API_KEY`);
- example: `modules/projects/` (presenter, service, controller, module): the skill's resource. With auth it is
  scoped by owner (`@@unique([ownerId, name])`, 404 for another user's row); without auth it is plain CRUD with a
  unique name;
- tests: unit specs (env, validation pipe, error filter, health, guard, presenter) and e2e (`test/app.ts` builds
  the real `AppModule`; health + 404 shape, auth flow incl. the reset email, projects CRUD / 400 / 404 / 409,
  rate limit 429).

Layers (in order): `nest/base` → `nest/db` → `nest/migrations/<db>-<set>` → `nest/auth` → `nest/example` →
`nest/ratelimit` → `nest/docker` → `nest/ci`. `<set>` is `empty`, `auth`, `example` or `auth-example` (the models in
the schema). Options: `example` and `auth` need a database; `docker`, `ci`, `ratelimit` work with any.

Database:
- Postgres default URL `postgresql://postgres:postgres@localhost:5432/<name>` (the Compose `db` service);
  SQLite `file:./dev.db` (git-ignored; `post` runs `db:deploy` to create it).
- Scripts: `db:migrate` (dev), `db:deploy`, `db:drift` (`prisma migrate diff --from-config-datasource --to-schema
  prisma/schema.prisma --exit-code`), `db:generate`, `db:studio`.
- Initial migrations: `templates/nest/migrations/<db>-<set>/prisma/migrations/20261203000000_init/migration.sql`
  + `migration_lock.toml` (the `empty` sets have only the lock file). Written with
  `prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script` on a rendered project of each set;
  after a schema template change, regenerate all 8 and re-run the matrix (deploy + drift prove they match).
- e2e tests never use `.env`'s database: they run only with `E2E_DATABASE_URL` (the suites that need a database
  are `skipIf` without it, and `vitest.config.e2e.ts` prints a warning saying so) and `test/global-setup.ts` runs
  `prisma migrate deploy` on it first. The next steps print the e2e command with its `E2E_DATABASE_URL`
  (`<name>_test` on Postgres, `file:./e2e.db` on SQLite); express does the same.
- With auth, `.env` / `.env.example` list `# COOKIE_SECURE=true` (commented: unset = secure in production only).
  Compose's header and the `DATABASE_URL` comment name the `db` service only when there is one (Postgres +
  `docker`).

Monorepo (role `api`):
- `src/contracts/*` is not written; every import of it becomes `@<name>/shared` (helper `importContracts` in
  `vars()`), and package.json gets `"@<name>/shared": "*"` (`workspace:*` with pnpm). The shared package must export
  what `src/contracts/index.ts` exports: `apiErrorBodySchema`, `ApiErrorBody`; with example `Paginated`,
  `idSchema`, `pageQuerySchema`, `projectBodySchema`, `projectPatchSchema`, `listProjectsQuerySchema`,
  `ProjectInput`, `ProjectBody`, `ProjectPatch`, `ListProjectsQuery`, `ProjectDto`; with auth `USER_ROLES`,
  `UserRole`, `SESSION_COOKIE_PREFIX` (= the slug), `UserDto`. Copy `templates/nest/{base,auth,example}/src/contracts`
  (render with `shared: false`). Verified by hand: a role `api` render against a stand-in `@shop/shared` built
  from those files passes typecheck, lint, unit tests, build, e2e and drift on Postgres.
- The `Dockerfile` builds from the workspace root with `turbo prune <ctx.name> --docker` (the skill's §9 image);
  `docker-compose.yml`, `.github/`, `.gitignore`, `.prettierrc`, `pnpm-workspace.yaml` are dropped by `ROOT_ONLY`.
  The root CI should run the api's `db:deploy`, `db:drift` and `test:e2e` (with `E2E_DATABASE_URL`) on a
  Postgres service, like `templates/nest/ci`.
- `postinstall: prisma generate` stays in the app's package.json (workspaces run it).

Checks (matrix, `checks()`): `typecheck` (`tsc --noEmit`), `lint` (`oxlint --max-warnings 0 src test`),
`format:check` (`prettier --check .`), `test` (`vitest run`), `build` (`prisma generate && nest build`); with a
database `db:deploy` + `db:drift` (env `DATABASE_URL` = the matrix database, or `.env`'s for SQLite) and `test:e2e`
with `E2E_DATABASE_URL` (the matrix database, or `file:./e2e.db`); without one, `test:e2e` (no database needed).

Verified versions (`nestVersions`, 2026-12-03): @nestjs/common / core / platform-express / testing 12.6.3,
@nestjs/cli 12.0.15, @nestjs/schematics 12.0.17, @nestjs/config 12.1.1, @nestjs/swagger 12.1.3, @nestjs/throttler
6.8.0, nestjs-pino 5.3.2 (pino 10.4.0, pino-http 11.0.0, pino-pretty 13.2.0), prisma / @prisma/client /
@prisma/adapter-pg / @prisma/adapter-better-sqlite3 7.10.1, pg 8.23.1, better-auth 1.7.29,
@thallesp/nestjs-better-auth 2.8.0, resend 6.41.0, zod 4.6.7, typescript 6.0.3, vitest 5.1.2, supertest 7.3.2,
oxlint 1.96.0, prettier 3.10.2, dotenv 18.0.10. CI: actions/checkout@v7, actions/setup-node@v7,
pnpm/action-setup@v6 (pnpm 12).

Decisions:
- TypeScript 6.0.3, not 7: @nestjs/cli bundles TS ~6.0 and @nestjs/swagger / @thallesp/nestjs-better-auth peer on
  `^6`. Prisma 7.10.1: `prisma@latest` is an 8.0 rc.
- Script `typecheck` (not the skill's `check-types`) to match the other forge stacks; lint includes `test/`.
- Vitest 5 handles Nest's decorators and `emitDecoratorMetadata` from tsconfig as is (no unplugin-swc).
- The logger is built from the validated env (`LoggerModule.forRootAsync`), so `.env`'s `LOG_LEVEL` / `NODE_ENV`
  apply (the skill read `process.env` at import time, before `.env` was loaded); pino-pretty in development only.
- No `@nestjs/schedule` (no job in a boilerplate) and no seed script. `ScheduleModule` and `prisma/seed.ts` are a
  skill pattern to add when needed.
- `ratelimit`: a global `ThrottlerGuard` (before the auth guard), `RATE_LIMIT_PER_MINUTE` per IP (default 100;
  e2e sets 20). Better Auth keeps its own production-only limiter whatever the option.
- Auth guard metadata keys are `auth:public` / `auth:roles` (not the slug); the session cookie prefix is the slug.
- pnpm: `pnpm-workspace.yaml` with `allowBuilds` (pnpm 11+; pnpm 12 fails the install with `ERR_PNPM_IGNORED_BUILDS`
  otherwise, and ignores `pnpm.onlyBuiltDependencies` in package.json). Allowed: Prisma's engines, better-sqlite3.
- Name-dependent TS lines (`appName`, `API_TITLE`, `SESSION_COOKIE_PREFIX`, imports from `@<name>/shared`) go
  through `tsLine` / `importLine`, which break them the way Prettier does past 120 columns: checked with a
  100-character project name.
- Docker is written from the skill, not run (no Docker on this Mac). With pnpm the standalone image copies
  `pnpm-workspace.yaml` with `package.json` and `pnpm-lock.yaml` (its `allowBuilds`: without it pnpm 12 stops on
  `ERR_PNPM_IGNORED_BUILDS` for Prisma; reproduced outside Docker 2026-12-04), as express, next and vite do.

Matrix: `npm run matrix -- nest-pg nest-sqlite nest-nodb` → 9 passed, 0 failed (rows naming nest in the monorepo report "not built" until the Compose agent lands). Rows: `nest-pg`, `nest-sqlite`,
`nest-nodb` (default extras), `nest-pg-auth`, `nest-sqlite-auth`, `nest-pg-all` (every extra), `nest-pg-min` (no
extra: empty schema), `nest-nodb-ratelimit`, `nest-sqlite-all-pnpm`. Every other combination (db × auth × example ×
ratelimit, 20 in all) was run against a shared install: typecheck, lint, format, unit tests, build, deploy, drift,
e2e all green; every combination × pm renders without template syntax (`test/nest.test.ts`).

## express

Express 5 + TypeScript API. No skill of its own: it mirrors the API half of `nestjs-nextjs-turborepo.md`
(Zod-validated env, everything under `/api`, pino request logs with `x-request-id`, one error shape
`{ statusCode, message, code?, issues? }`, Zod contracts in `src/contracts`, Prisma 7 with a driver adapter,
Better Auth, Vitest + supertest, oxlint, Prettier, Docker, CI) and the security / API-contract rules of
`fastapi-backend.md` §8 (owner-scoped queries, 404 for someone else's row, length limits on every string,
same-origin `/api` so no CORS, secrets only from the environment). Written the Express way: an app factory with
explicit dependencies, routers → services → Prisma, error-handling middleware. Port 4000.

What it generates (standalone, every extra, Postgres): `package.json` (ESM), `tsconfig.json` (nodenext, strict,
`noUncheckedIndexedAccess`, `verbatimModuleSyntax`), `tsconfig.build.json`, `vitest.config.ts` (unit,
`src/**/*.spec.ts`), `vitest.config.e2e.ts` (`test/*.e2e-spec.ts`), `.oxlintrc.json`, `.prettierrc`,
`.prettierignore`, `.gitignore`, `README.md`, `.env` / `.env.example`, `prisma.config.ts`, `prisma/schema.prisma`,
`prisma/migrations/…`, and `src/`: `server.ts` (env → logger → Prisma → `createApp` → listen, graceful
shutdown), `app.ts` (`createApp(deps)`: trust proxy, helmet, pino-http, rate limiter, Better Auth handler,
`express.json({ limit: '1mb' })`, `/api` router, 404, error handler), `routes.ts`, `config/env.ts`,
`contracts/{api,auth,projects,index}.ts`, `lib/{errors,validate,logger,prisma,mail}.ts`,
`middleware/{error-handler,rate-limit}.ts`, `auth/{auth,require-auth,me.routes}.ts`,
`modules/health/health.routes.ts`, `modules/projects/{projects.routes,projects.service,project.presenter}.ts`, unit
specs next to the code, `test/{app.ts,global-setup.ts,*.e2e-spec.ts}`, `Dockerfile`, `.dockerignore`,
`docker-compose.yml`, `.github/workflows/ci.yml`.

Layers (in order): `express/base` → `express/db` → `express/migrations/<postgres|sqlite>-<empty|auth|example|auth-example>`
→ `express/auth` → `express/example` → `express/ratelimit` → `express/docker` → `express/ci`. Most files are
`.eta` with `it.db` / `it.pg` / `it.sqlite` / `it.auth` / `it.example` / `it.ratelimit` branches.

- **Scripts**: `dev` = `tsx watch --env-file-if-exists=.env src/server.ts`, `build` = `[prisma generate &&] tsc -p
  tsconfig.build.json`, `start` = `node --env-file-if-exists=.env dist/server.js` (Node loads `.env`; the process
  environment wins, so Docker / CI values apply), `typecheck`, `lint` (`oxlint --max-warnings 0 src test`),
  `format`, `format:check`, `test`, `test:e2e`, and with a database `db:migrate|deploy|drift|generate|studio` +
  `postinstall: prisma generate` (same names as nest).
- **Validation**: `validate(schema, req.body | req.query | req.params.id)` returns the typed output or throws a 400
  `VALIDATION_FAILED` with `issues[{ path, message }]` (Express 5's `req.query` is a getter, so routes parse into
  local variables instead of rewriting `req`). Malformed JSON → 400 "The request body is not valid JSON."; unknown route →
  404 `Cannot GET /api/x`; Prisma P2025 / P2002 → 404 / 409; anything else → 500 "Something went wrong" (logged
  with the request id).
- **Database**: Prisma 7 `prisma-client` generator (ESM, `.js` imports) into `src/generated/prisma` (git-ignored,
  compiled by tsc into `dist/generated`); `createPrisma(url)` with `@prisma/adapter-pg` or
  `@prisma/adapter-better-sqlite3`. The schema and the shipped initial migrations are the same as nest's (same
  models, same SQL), copied into `templates/express/migrations/`: verified by `prisma migrate deploy` + `prisma
  migrate diff … --exit-code` (no drift) on both databases. Health runs `SELECT 1` (503 `DB_DOWN` when it fails).
- **Auth**: Better Auth via its Express integration: `app.all('/api/auth/*splat', toNodeHandler(auth))` mounted
  before `express.json()` (it reads the raw body). `requireAuth(auth)` (401 `UNAUTHORIZED`, session kept in
  `res.locals`), `requireRole(...roles)` (403 `FORBIDDEN`), `currentActor(res)` → `{ userId, email, role }` passed
  to services, which scope every query by owner (404 for another user's project). `GET /api/me`. Same
  `createAuth` as nest (admin plugin, cookie prefix = slug, secure cookies in production, Better Auth's own rate
  limit in production). Mail: Resend with `RESEND_API_KEY`, otherwise logged.
- **Rate limiting**: `express-rate-limit` on `/api` (auth routes included), `RATE_LIMIT_PER_MINUTE` per IP
  (default 100), `RateLimit` draft-8 headers + `Retry-After`, 429 in the error shape. In-memory store (one
  process; the file says how to share it).
- **Tests**: unit specs run the app over HTTP with supertest and fakes (no database): health ok / 503, 404 shape,
  malformed JSON, `x-request-id`, `toErrorBody`, `validate`, `requireRole` / `currentActor`, the presenter, env
  parsing. E2E (`test:e2e`, `fileParallelism: false`) build the real app on `E2E_DATABASE_URL` only (skipped
  without it); `test/global-setup.ts` runs `prisma migrate deploy` on it first. No database: the e2e suites run
  with no setup.
- **Docker / CI** (written, not run: no Docker here): same as nest's, with `node dist/server.js`; the pnpm image
  copies `pnpm-workspace.yaml` too (its `allowBuilds` lets Prisma and better-sqlite3 run their install scripts).
- **Role 'api'** (monorepo): package name `@<name>/api`, `@<name>/shared` dependency (`*` / `workspace:*`),
  `src/contracts/*` not written and every import of the contracts points at `@<name>/shared` (the same files as
  nest's contracts: `api`, `auth`, `projects`), Dockerfile built from the root with `turbo prune`. `nextSteps`
  starts with `cd apps/api`.

Checks (matrix, in the app folder): `typecheck`, `lint`, `format:check`, `test`, `build`, then with a database
`db:deploy` and `db:drift` (with `DATABASE_URL` = the matrix database, or `./dev.db`) and `test:e2e` (with
`E2E_DATABASE_URL` = the matrix database, or `file:./e2e.db`); without a database `test:e2e` alone.

Verified versions (`expressVersions`, 2026-12-03): express 5.3.0, helmet 8.3.0, pino 10.4.0, pino-http 11.0.0,
pino-pretty 13.2.0, zod 4.6.7, typescript 7.0.2, tsx 4.23.15, vitest 5.1.2, supertest 7.3.2, oxlint 1.96.0,
prettier 3.10.2, prisma / @prisma/client / adapters 7.10.1 (8.0 is still an rc), pg 8.23.1, dotenv 18.0.10,
better-auth 1.7.29, resend 6.41.0, express-rate-limit 8.7.5.

Decisions:
- TypeScript 7 (unlike nest, which stays on 6 for @nestjs/cli and its peers): nothing here pins a lower major.
- tsc for the build, not tsdown: the output mirrors `src/` (the generated Prisma client included), no bundling
  of native modules (better-sqlite3), and the same compiler as `typecheck`.
- No Swagger: Express has no metadata to build it from, and a hand-written spec drifts. The contracts in
  `src/contracts` (Zod) are the API's documentation and what a TypeScript front imports.
- helmet for the security headers; no CORS (the web app proxies `/api`, DESIGN §2).

Matrix rows: `express-{pg,sqlite,nodb}` (default extras), `express-{pg,sqlite}-auth`, `express-pg-all`,
`express-pg-min` (a database, no model: empty migration history), `express-nodb-ratelimit`,
`express-sqlite-all-pnpm`. `npm run matrix -- express-` → 9 passed (the 4 front + Express pairs report "not
built" until the monorepo exists). Beyond the matrix, every standalone combination (144: db × extras × pm) was
rendered and passed `prettier --check` + `oxlint`, and every Postgres / no-database combination (80) passed
`tsc --noEmit` + the unit tests.

## next-fullstack

Next.js full stack alone (`--back next`), from `docs/skills/nextjs-fullstack.md` (§2–§8 copied, then made
conditional): one Next.js 16 app is the API (Route Handlers under `src/app/api`, server-only services) and the
UI (React 19, Tailwind v4). Port 3000; health at `GET /api/health` (`{ "status": "ok" }`, with a `SELECT 1`
when there is a database).

What it generates (every extra, Postgres): `package.json`, `tsconfig.json` (create-next-app's +
`noUncheckedIndexedAccess`, `~/*` alias), `next.config.ts` (skill's headers, `serverExternalPackages: ['pino']`,
iconsax `optimizePackageImports`, Tailwind through `@tailwindcss/turbopack` as create-next-app 16.5 writes it),
`eslint.config.mjs` (create-next-app's flat config + `src/generated/**` ignored), `.prettierrc` /
`.prettierignore`, `vitest.config.mts`, `.gitignore`, `README.md`, `.env` / `.env.example`, `components.json`,
`prisma.config.ts`, `prisma/schema.prisma`, `prisma/migrations/20261203000000_init/` + `migration_lock.toml`,
`Dockerfile`, `.dockerignore`, `docker-compose.yml`,
`.github/workflows/ci.yml`, and `src/`: `proxy.ts`; `app/` (`layout.tsx` with next/font Inter + Geist Mono,
metadata, viewport, skip link; `page.tsx` home with an API status card; `globals.css` tokens; `icon.svg`,
`opengraph-image.tsx`, `robots.ts`, `sitemap.ts`, `not-found.tsx`; `(auth)/sign-in|sign-up`; `(app)/app` the
projects screen; `api/{health,me,auth/[...all],projects,projects/[id]}`); `server/` (`config/{env,logger,prisma}`,
`http/{route,errors,rate-limit}`, `auth/{auth,session}`, `modules/projects/projects.service.ts`,
`presenters/project.presenter.ts`); `schemas/{project,auth}.ts`, `types/`, `services/api/{client,health,projects}.ts`
(client verbatim from the skill), `hooks/{health,projects}.ts`, `components/{ui,layout,shared,auth,projects}/*` + `components/icon.tsx`,
`lib/{utils,query-client,query-keys,form-errors,format,auth-client,safe-next}.ts`, `constants/site.ts`, tests next
to the code, `test/{server-only-stub,global-setup,db}.ts`.

Layers (in order): `base` → `inputs` (auth or example) → `db` → `migrations/<db>-<models>` → `app` (auth or
example) → `auth` → `example` → `ratelimit` → `query` → `forms` → `shadcn` → `shadcn-inputs` (shadcn + a form)
→ `shadcn-example` (dialog, alert-dialog) → `icons` → `docker` → `ci`, all under `templates/next-fullstack/`.

- **Database.** Prisma 7 (`prisma-client` generator → `src/generated/prisma`, git-ignored, `postinstall: prisma
  generate`), `@prisma/adapter-pg` or `@prisma/adapter-better-sqlite3`. Postgres default
  `postgresql://postgres:postgres@localhost:5432/<name>` (the Compose `db` service; `prisma migrate deploy`
  creates the database if missing); SQLite `file:./dev.db`, created by `post` (`db:deploy`). With `db none`: no
  Prisma at all, health answers without a query. A database without `example`/`auth` ships an empty schema
  (no migration).
- **Migrations.** One initial migration per model set (`auth`, `example`, `auth-example`) × db, identical to what
  `prisma migrate dev --create-only` writes (made with `prisma migrate diff --from-empty --script`, minus its
  `CREATE SCHEMA` line; compared byte for byte with `migrate dev` on Postgres). Checked by the matrix:
  `migrate deploy` then `migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code`. To
  regenerate after a model change: generate the combination with `--no-install`, link a node_modules, run that
  `migrate diff`, drop the `-- CreateSchema` block, copy into `templates/next-fullstack/migrations/<db>-<models>/`.
- **Auth** (Better Auth 1.7, needs a database): the skill's `auth.ts` (admin plugin, `ADMIN_EMAILS`
  bootstrap, optional Google, production rate limits, `nextCookies`), without the password-reset email (no mail
  module: the skill makes email optional). Models `users`/`sessions`/`accounts`/`verifications` written from
  Better Auth's schema; `src/server/auth/auth.test.ts` signs up / in against the test database to prove the
  schema matches. `proxy.ts` gates `/app` on the cookie; `(app)/layout.tsx` calls `requireUser()`;
  `(auth)/layout.tsx` sends signed-in users to `/app`; `?next=` goes through `safeNext()` (no open redirect).
  `route()` is private by default (`auth: 'public'` for health). Header: `UserNav` uses `authClient.useSession()`
  so the pages stay static.
- **Example.** Projects end to end as in the skill (schema → service → presenter → routes → client service →
  hooks → `/app` screen: search, pagination, create/edit, delete with confirmation, empty/error states). With
  auth: owner-scoped (unique per owner, 404 for another owner's). Without auth: global, unique name, at `/app`
  with no gate. SQLite: no `mode: 'insensitive'` (SQLite `LIKE` is already case-insensitive for ASCII), no `@db.*`
  attributes.
- **Front extras.** Without `query`, the hooks keep TanStack's shape (`data`, `isPending`, `isError`, `refetch`,
  `mutate`, `mutateAsync`) with a small in-module refresh; with it, the skill's query client (401 → sign-in,
  mutation error toasts unless `meta.silent`). Without `shadcn`, plain primitives with the same API (`Button` +
  `buttonVariants`, `Card*`, `Skeleton`, `Input`, `Label`, `Textarea`, `Field*`) and an inline create/edit card
  and inline delete confirmation instead of Dialog/AlertDialog. Without `forms`, `useState` + `schema.safeParse`
  + `zodFieldErrors`/`serverErrors`; with it, `useForm<z.input, unknown, z.output>` + `Controller` + `Field` +
  `applyServerErrors`. Without `icons`, text labels. sonner and next-themes are always in (toasts, theme toggle);
  nuqs, Zustand, TanStack Table, motion, date-fns, Resend, Playwright e2e are not shipped (§9 optional modules).
- **Rate limiting.** The skill's in-memory `rateLimit()`, applied by `route()` to every API route:
  `RATE_LIMIT_PER_MINUTE` (default 100, in `env.ts`, `.env.example` and Compose) per client IP, like the other
  backends. With `auth` + `example`, `POST /api/projects` also has a tighter 30/min per user. `clientIp()` reads
  the LAST `X-Forwarded-For` hop (the one the proxy in front appends), so values a client sends itself are
  ignored; route.test proves a made-up header does not reset the budget. Next.js route handlers cannot see the
  socket address (Next copies it into `X-Forwarded-For` only when the request has none), so with no proxy in
  front a client talking to `next start` directly can still choose its key: the README says to run behind a
  proxy that sets the header. Better Auth's own limits cover `/api/auth/*`.
- **Tests** (Vitest, node, `server-only` stubbed): route() contract, API client, schemas, presenter, rate limit,
  form errors, safeNext, and with a model the service + auth tests on a real test database:
  `TEST_DATABASE_URL` (`.env`: `<name>_test` on the same Postgres, or `file:./test.db`); `globalSetup` runs
  `prisma migrate deploy` on it (creating it), `resetDb()` truncates (Postgres) / deletes (SQLite) between tests.
- **pnpm.** `pnpm-workspace.yaml` `allowBuilds`: `@prisma/engines`, `prisma`, `better-sqlite3` true; `sharp`,
  `unrs-resolver` false.
- **Docker / CI** (written, not run here: no Docker; CI not executed). The skill's Dockerfile (one image for web
  + migrate, `APP_URL` build arg because metadata/robots/sitemap are built statically, `/data` volume for
  SQLite, corepack for pnpm). Compose: `db` (postgres:16, Postgres only) → `migrate` → `web`; secrets from `.env`
  through `${...}`. CI: install, typecheck, lint, format check, migrate + no drift, tests, build (Postgres service
  for Postgres). `actions/checkout@v7`, `actions/setup-node@v7`, `pnpm/action-setup@v6` (same as nest).
- **Role 'api'/'web'.** Never used in a monorepo today (`--back next` is always one app), but the package.json
  takes `ctx.name` (its only `postinstall` is `prisma generate`), and ROOT_ONLY files are left to the
  engine.

Checks (matrix): `typecheck` (`next typegen && tsc --noEmit`), `lint` (`eslint --max-warnings 0`),
`format:check` (`prettier --check .`), with a database `db:deploy` and the no-drift diff (`DATABASE_URL` = the
matrix database), `test` (`TEST_DATABASE_URL` = the matrix database for Postgres), `build` (`next build`).

Verified versions (`nextFullstackVersions`, 2026-12-03, Node 24.13): next / eslint-config-next 16.5.0, react /
react-dom 19.3.1, typescript 5.9.3 (eslint-config-next's typescript-eslint needs < 6.1; create-next-app writes
`^5`), eslint 10.16.0 (npm warns about eslint-plugin-react's `^9.7` peer; lint runs fine), tailwindcss /
@tailwindcss/turbopack 4.3.5, prisma / @prisma/client / adapters 7.10.1 (`latest` on npm is an 8.0 rc: not
used), dotenv 18.0.10, better-auth 1.7.29, zod 4.6.7, pino 10.4.0, next-themes 0.4.6, sonner 2.0.8, vitest
5.1.2, prettier 3.10.2 + prettier-plugin-tailwindcss 0.8.1, @tanstack/react-query 5.108.4, radix-ui 1.8.1,
react-hook-form 7.92.0, @hookform/resolvers 7.0.10, iconsax-react 0.0.8. shadcn components from `shadcn@4.24.0`
(radix-vega, `rsc: true`: `'use client'` where it adds it), lucide swapped for iconsax (through `<Icon as={…} />`), dialogs capped at
`max-h-[calc(100dvh-2rem)]` + `overflow-y-auto`.

Browser check (Playwright, production build): shadcn + all extras on SQLite at 1280 (light), 768 and 375
(dark): sign-up validation, sign-up → `/app`, create, duplicate name (409 shown in the dialog), edit, delete via
AlertDialog, sign-out, proxy redirect to `/sign-in?next=/app`, wrong then right password; the dialog fits at
375 × 380 (scrolls inside), no horizontal scroll. Plain UI (forms + icons, no shadcn/query, pnpm): inline form
validation at 375, create, inline delete at 1280 dark.

Matrix rows: `nextfs-{pg,sqlite}` (default extras), `nextfs-{pg,sqlite}-auth`, `nextfs-nodb-bare` (no
database, no extras), `nextfs-sqlite-mixed-pnpm` (example + auth + ratelimit + docker + ci, forms + icons only,
pnpm), `nextfs-pg-plain` (example + auth + ratelimit, no front extras), `nextfs-pg-ratelimit` (ratelimit
alone: route() + env.ts on a database without models), `nextfs-sqlite-example-ratelimit` (example without auth).

## next-frontend

Next.js 16 frontend for a backend that runs elsewhere (`--kind frontend --front next`, and `apps/web` of a Next +
Nest / Express / FastAPI monorepo). Source: `docs/skills/nextjs-frontend.md` (§2–§8: scaffold, structure, the API
client verbatim, `next.config.ts` rewrites, providers, layout, query client, form errors, tokens, Vitest, Docker),
copied and made conditional. Tooling and the plain primitives are the same as `next-fullstack`'s (create-next-app
16.5 config, `eslint-config-next`, Tailwind through `@tailwindcss/turbopack`, Prettier + Tailwind plugin).

What it generates (standalone, every extra): `package.json`, `tsconfig.json` (`~/*`, strict +
`noUncheckedIndexedAccess`), `next.config.ts`, `eslint.config.mjs`, `.prettierrc` / `.prettierignore`,
`vitest.config.mts` (node, `src/**/*.test.ts`, the skill's), `.gitignore`, `README.md`, `.env` / `.env.example`
(`API_URL`, `APP_URL`), `Dockerfile` + `.dockerignore`, `components.json`,
`pnpm-workspace.yaml` (pnpm only: `sharp` / `unrs-resolver` builds `false`), and `src/`: `app/` (`layout.tsx` with
Inter + Geist Mono, metadata from `APP_URL`, viewport, skip link, header, footer; `page.tsx` home: backend health
card, "What's inside", notes example with `forms`; `globals.css` tokens incl. brand / success / warning / danger,
light + dark, reduced motion; `icon.svg`, `robots.ts`, `sitemap.ts`, `not-found.tsx`),
`components/{api-status.tsx, icon.tsx, layout/{providers,site-header,logo,theme-toggle}.tsx, ui/*, notes/*}`,
`hooks/health.ts`, `services/api/{client,health}.ts` (+ `client.test.ts`: FastAPI `{detail}`, FastAPI 422, Nest /
Express `{message, code, issues}`, proxy 5xx, network failure), `lib/{utils,app-url,query-client,query-keys,form-errors}.ts`,
`schemas/note.ts`, `types/health.ts`, `constants/site.ts`.

Layers (in order): `next-frontend/base` → `query` → `forms` → `shadcn` → `forms-shadcn` (forms and shadcn both on)
→ `icons` → `docker` (standalone only), then with `ctx.backend` the paired layers (see "Monorepo").

- **Backend link.** `next.config.ts` rewrites `/api/:path*` to `${API_URL}/api/:path*` (skill §4.2), so the browser
  only calls its own origin (first-party cookies, no CORS). Rewrites are resolved at **build** time (checked: a
  build made with one `API_URL` keeps it under `next start` with another). `API_URL` defaults to
  `http://localhost:<ports.api>`: 8000 for a front alone (the FastAPI default, DESIGN §2), 4000 / 8000 when paired.
  A backend that is down shows "Not reachable: Could not reach the server…" + Retry (the proxy's non-JSON 500 maps to
  the client's UNREACHABLE message).
- **`output: 'standalone'`** only when `NEXT_OUTPUT=standalone` (the Dockerfile sets it). The skill sets it always,
  but then `npm run start` (`next start`) prints a warning on every start; this keeps `start` clean and the image
  small. The Dockerfile is the skill's §8 (deps → build → runtime `node server.js`), plus pnpm via corepack, `APP_URL` as a build arg (metadata / robots / sitemap are static) and
  `mkdir -p public` (nothing ships in `public/`, git keeps no empty folder). Written from the skill, not run (no
  Docker here); the same standalone path was checked without Docker: `NEXT_OUTPUT=standalone next build`, copy
  `.next/static`, `node .next/standalone/server.js`.
- A front-only project has no back extras, so the Dockerfile always ships (standalone) and there is no CI.
- **Front extras.** Without `query`, `useHealth` is a small effect hook with `useQuery`'s shape (abortable); with it,
  the skill's `createQueryClient` + `qk` (no `onUnauthorized` in standalone: there is no sign-in page). Without
  `shadcn`, plain primitives with the shadcn API (`Button` + `buttonVariants`, `Card*`, `Skeleton`, and with forms
  `Input`, `Label`, `Textarea`); with it, shadcn 4.24 radix-vega components (`rsc: true`), and `Field`, `Separator`,
  `Dialog` only when there is a form. `forms`: an in-memory notes example (the skill's §5 form pattern: zod schema →
  `useForm<z.input, unknown, z.output>` → `Controller` + `Field` inside a Dialog capped at `max-h-[calc(100dvh-2rem)]`
  with `overflow-y-auto`; an inline form with `aria-describedby` errors without shadcn) and `applyServerErrors`.
  Without `icons`: text labels and an inline SVG close cross. sonner and next-themes are always in. nuqs, Zustand,
  TanStack Table, motion, date-fns, Playwright e2e are skill modules not shipped (no extra asks for them).
- **Types from the backend.** No `api:types` script in standalone (the backend is unknown); the README shows the
  `openapi-typescript` command (skill §4.4). The FastAPI pair's `gen:api` is the Compose agent's (`paired`).

Paired with a backend (`ctx.backend` set): package name `ctx.name`, `API_URL` = the API port. In the Turborepo
(`ctx.role === 'web'`) no `docker` layer (the standalone Dockerfile expects its own lockfile) and
`next-frontend/paired` (workspace next.config, turbo-prune Dockerfile); in `web/` of the folders layout (role
`standalone`) the standalone next.config, the `docker` layer with the docker extra, no `next-frontend/paired`.
Both get the paired layers (described in "Monorepo" → "The web app's paired side"): sign-in / sign-up screens, `src/proxy.ts` and
`src/lib/server-session.ts` (skill §4.8; `ctx.backend.auth` = `better-auth` or `fastapi-jwt`), the
`createQueryClient({ onUnauthorized })` wiring in `providers.tsx`, a header user menu, the projects screen
(`ctx.backend.example`), `gen:api` (FastAPI), `@<name>/shared` imports (`ctx.backend.shared`), and the web
Dockerfile (turbo prune) with the docker extra. Files a paired layer will likely overwrite: `src/app/page.tsx`,
`src/components/layout/{providers,site-header}.tsx`, `src/lib/query-keys.ts`, `README.md`. The root `.prettierrc`
needs `"tailwindStylesheet": "./apps/web/src/app/globals.css"` and `"tailwindFunctions": ["cn", "cva"]`.

Checks (matrix, in the app folder): `typecheck` (`next typegen && tsc --noEmit`), `lint` (`eslint --max-warnings 0`),
`format:check` (`prettier --check .`), `test` (`vitest run`), `build` (`next build`).

Verified versions (`nextFrontendVersions`, 2026-12-03, Node 24): next / eslint-config-next 16.5.0, react /
react-dom 19.3.1, typescript 5.9.3 (eslint-config-next's typescript-eslint needs < 6.1), eslint 10.16.0, tailwindcss
/ @tailwindcss/turbopack 4.3.5, prettier 3.10.2 + prettier-plugin-tailwindcss 0.8.1, vitest 5.1.2, next-themes
0.4.6, sonner 2.0.8, @tanstack/react-query (+ devtools) 5.108.4, radix-ui 1.8.1, class-variance-authority 0.7.1,
clsx 2.1.1, tailwind-merge 3.7.3, tw-animate-css 1.4.0, react-hook-form 7.92.0, @hookform/resolvers 7.0.10, zod
4.6.7, iconsax-react 0.0.8.

Browser check (Playwright, production build, all extras, stub backend): 1280 light, 768 and 375 dark: health card
"Connected: ok" through the rewrite, then "Not reachable" + Retry with the backend stopped; the note dialog
validates ("Give the note a title."), adds a note, fits at 375 × 380 (scrolls inside); no horizontal scroll; security
headers present. Plain UI (forms + icons, no shadcn / query): inline form validation at 375.

Matrix rows: `next-all` (every extra), `next-none` (no extra), `next-mixed-pnpm` (forms + icons with pnpm, no query /
shadcn). Beyond the matrix, all 16 extras combinations × npm / pnpm rendered and passed `prettier --check`, and the
16 npm ones `next typegen` + `tsc --noEmit`, `eslint`, `vitest` against a shared install, with every import declared
in that combination's own package.json; `test/next-frontend.test.ts` checks every combination for template syntax,
blank-line runs, trailing spaces, lucide and native date inputs.
