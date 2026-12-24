---
name: add-stack
description: Add a backend, frontend, database or extra to forge, or change an existing one, without missing a place that has to know about it. Use when asked for a new --back, --front, --db or extra option, or when swapping a library in a stack.
---

# Add or change a stack

`docs/DESIGN.md` has the rules and `docs/STACKS.md` "How to add or change a stack" the engine's contract. Read both
first. This is the order of work and the places that are easy to miss. The Go backend (commit e92edb6) is a full example.

## 1. Decide

- The libraries the user named come first. List the ones you had to add, and tell the user.
- Conventions: use the matching skill (`fastapi-backend`, `nestjs-nextjs-turborepo`, `nextjs-frontend`,
  `nextjs-fullstack`). A stack without one follows its closest relative.
- A new backend keeps the existing API: everything under `/api`, `GET /api/health`, the error shape and pagination of
  nest and express, and one of the auth flavours the web app already speaks. The web screens then work unchanged.
- Pick a free port. Used: 3000, 4000, 8000, 8080.

## 2. Build it alone

1. `src/versions.ts`: exact, stable versions. Check that they install with the oldest runtime you support.
2. `src/stacks/<id>.ts` and `templates/<id>/`, then `src/stacks/index.ts` and `src/stacks/types.ts`.
3. Render into `mktemp -d` with `--no-install --no-git --yes`, then format, lint, test and build it there. Try every mix
   of database and extras that changes the code, not only the defaults: most bugs are an unused import or a wrong
   alignment when one extra is off.
4. Start the app and call it.

## 3. Wire it in

| Place | What |
| --- | --- |
| `src/answers.ts`, `src/flags.ts`, `src/prompts.ts` | the choice, its label, invalid combinations, `--help` |
| `src/plan.ts` | port, auth flavour, a missing runtime on the user's machine |
| `src/monorepo.ts`, `templates/monorepo/` | root scripts, turbo.json, CI, Compose, README, ignore files |
| `src/folders.ts`, `templates/folders/` | the same for `web/` + `api/` |
| `src/stacks/paired.ts`, `templates/web-paired/` | types, auth and services of the web app |
| `templates/next-frontend/base/README.md.eta` | text about the backend |
| `scripts/matrix.ts` | rows: both databases, no database, no extras, all extras, every pair, one pnpm, one `folders` |
| `test/` | `<id>.test.ts`, and every list of backends or fronts: `grep -n "'fastapi'" test/*.ts` |
| `README.md`, `docs/`, `package.json` | choices, ports, requirements, number of combinations, description, keywords |

Then search for branches that assume there are only the old choices: `grep -rnE "fastapi|python" src templates/monorepo
templates/folders templates/web-paired`. An `else` that meant "TypeScript backend" is now wrong.

## 4. Prove it

1. `npx tsc --noEmit`, `npx vitest --run`, `npm run build`.
2. The `compare-output` skill: the other stacks' projects must not change, except where you meant it.
3. The matrix rows of the stack: `npm run matrix -- <id>`. One Next.js build at a time.
4. A pair in a browser: sign up, create, edit, Cancel, delete, sign out.
5. Say what you did not run (Docker files and GitHub Actions have never been run).
