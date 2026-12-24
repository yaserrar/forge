# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

forge (`@yaserrar/forge` on npm) is a CLI that generates new projects: a Next.js or Vite frontend, a NestJS, Express,
FastAPI or Go backend, or both. The product is the generated project, so most changes are in `templates/`, and a
mistake there is copied into every project people create.

## Commands

```bash
npm run typecheck
npm test -- --run                              # without --run, vitest stays in watch mode
npx vitest --run test/go.test.ts               # one file
npx vitest --run test/go.test.ts -t goProblem  # one test by name
npm run build                                  # dist/cli.mjs

# Run the CLI from source: see the plan, or write the files without installing
npm run dev -- demo --front vite --back go --yes --dry-run
npm run dev -- demo --back nest --yes --no-install --no-git    # writes ./demo: use a temporary folder instead

# What changes in every generated project, in seconds, without installing
npx tsx .claude/skills/compare-output/compare.ts [git ref] [row filter]

# Matrix: generate, install, lint, test, build and migrate real projects (minutes)
npx tsx scripts/matrix.ts --list
npm run matrix -- fastapi '!next'              # rows whose id contains "fastapi", without those containing "next"
npm run matrix -- vite-go-pg --keep            # keep the project and its database for debugging
```

There is no linter for forge itself. `npm run matrix` builds first; `npx tsx scripts/matrix.ts` does not, and tests
whatever is in `dist/`. PostgreSQL rows use a local server (`PGHOST`/`PGPORT`/`PGUSER`, default `localhost:5433`, role
`user`). FastAPI needs Python 3.12+, Go rows need Go.

## Architecture

`src/cli.ts` runs one pipeline: flags or prompts → `Answers` → `Plan` → files → install → post → git → next steps.
Everything up to the files is pure: `buildPlan(resolveAnswers(…))` and `renderPlan(plan)` return data, and tests, dry
runs and the matrix all use them.

- **Stack** (`src/stacks/types.ts`, one file per stack in `src/stacks/`): which template layers to use, their variables,
  the `.env` entries, and the `install`, `post` and `checks` steps. `checks()` is what the matrix runs in the
  generated project.
- **Layers** (`src/engine/render.ts`): directories under `templates/<stack>/`, applied in order. A later layer replaces a
  file at the same path. `*.eta` files are rendered, everything else is copied as is.
- **Layouts**: a frontend with a separate backend is two apps, placed by `src/monorepo.ts` (Turborepo: `apps/web`,
  `apps/api`, `packages/shared`) or `src/folders.ts` (`web/`, `api/`, no workspace). Each writes its own root files.
- **`ctx.role`** is `api` or `web` only in a Turborepo. In the folders layout both apps are `standalone`, and
  `ctx.backend` is what tells a web app that it has a backend.
- **Paired web app** (`src/stacks/paired.ts`, `templates/web-paired/`): the sign-in and projects screens shared by Next.js
  and Vite. Where its types come from depends on the backend: `packages/shared` or copied contracts (Nest, Express),
  generated from OpenAPI (FastAPI), declared by hand (Go). `next-fullstack` has its own copy of these screens, so a
  fix in one usually belongs in the other.
- **Generated code that ships in templates**: Prisma and Alembic migrations, FastAPI's `api.gen.ts`
  (`templates/web-paired/openapi`) and Go's sqlc output (`templates/go/gen`), one set per combination of tables. Changing
  a schema means regenerating every set; docs/STACKS.md says how for each stack.

## Template rules

- An evaluate tag (`<% if (it.auth) { %>`) disappears with its line only when it is alone on the line and written on
  one line. A multi-line tag leaves blank lines.
- `_gitignore`, `_npmrc` and `_github` get their dot when rendered (npm drops the dotted names). A file that renders
  empty is not written.
- `ROOT_ONLY` in `render.ts` lists files a Turborepo app never writes, because the root owns them.
- Output must pass the generated project's own formatter for every combination of options, and contain no trailing
  spaces or double blank lines (Python files excepted).
- Every version is an exact pin in `src/versions.ts`: stable releases only, written nowhere else.
- In web templates, draw icons with `<Icon as={…} />` (iconsax, never lucide), and give every button inside a `<form>` a
  `type`: shadcn's Button sets none.

## Working here

- Don't commit, publish or run `npm link` unless asked.
- One Next.js build at a time, and stop if less than 10 GB of disk is free. Don't stop servers or drop databases you
  didn't start or create.
- After a template change: vitest, then compare-output to see which projects changed, then the matrix rows for those.
  Unit tests don't catch what only shows in a browser; the `ui-tester` agent does.
- The Dockerfiles and GitHub Actions workflows in the templates have never been run. Don't claim they were.
- A new option also changes README.md (choices, ports, number of combinations), docs/DESIGN.md and docs/STACKS.md. The
  `add-stack` skill lists every place.

`docs/DESIGN.md` holds the decisions and the reasons for them; `docs/STACKS.md` has a section per stack with its layers,
verified versions and matrix rows. Read the relevant section before changing a stack. Where they and the code comments
say `docs/skills/<name>.md`, the file is `.claude/skills/<name>/SKILL.md`.
