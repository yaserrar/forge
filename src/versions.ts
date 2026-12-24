/**
 * EVERY pinned dependency version that forge writes into a generated project, one block per stack
 * (docs/DESIGN.md §3 "Versions"). Each stack agent owns its own block; nothing else hardcodes a version.
 *
 * Rules: exact versions (`npm view <pkg> dist-tags`, latest STABLE, never an rc/beta), except where the
 * skill itself uses a range. Python dependencies are exact too (`name==x.y.z` in requirements.txt).
 * When you bump a version, re-run the stack's matrix rows (`npm run matrix -- <stack>`).
 */

/** Forge itself: runtimes the generated projects target. */
export const engineVersions = {
  /** `engines.node` written in generated package.json files. */
  node: '>=22',
  /** Lowest Python accepted for the FastAPI app (forge and the venv script look for this or newer). */
  python: '3.12',
} as const;

/**
 * FastAPI backend (owner: fastapi stack). Exact pins (`==`) written to requirements.txt (app) and
 * requirements-dev.txt (tools); verified together by `npm run matrix -- fastapi` (Python 3.12, venv + pip).
 * The `_*` keys are not packages.
 */
export const fastapiVersions = {
  fastapi: '0.165.2',
  'uvicorn[standard]': '0.55.0',
  'pydantic-settings': '2.16.4',
  'python-multipart': '0.0.34',
  httpx: '0.29.0',
  // database
  'sqlalchemy[asyncio]': '2.1.9',
  alembic: '1.20.1',
  asyncpg: '0.32.0',
  aiosqlite: '0.22.1',
  // auth
  pyjwt: '2.15.1',
  'pwdlib[argon2]': '0.4.2',
  'email-validator': '2.4.0',
  // requirements-dev.txt
  pytest: '9.2.0',
  ruff: '0.17.6',
  mypy: '2.4.1',
  'pip-audit': '2.10.1',
  // docker / CI images and actions (not Python packages)
  _pythonImage: 'python:3.12-slim',
  _postgresImage: 'postgres:17',
  _checkout: 'actions/checkout@v7',
  _setupPython: 'actions/setup-python@v7',
} as const satisfies Record<string, string>;

/**
 * Go backend (owner: go stack). Direct modules, exact versions in go.mod. Verified by `npm run matrix -- go`.
 * The `_*` keys are not modules of the app.
 */
export const goVersions = {
  'github.com/go-chi/chi/v5': 'v5.5.0',
  'github.com/go-playground/validator/v10': 'v10.30.6',
  'github.com/joho/godotenv': 'v1.5.1',
  // database
  'github.com/jackc/pgx/v5': 'v5.13.0',
  'modernc.org/sqlite': 'v1.64.0', // no cgo
  'github.com/pressly/goose/v3': 'v3.30.2',
  'github.com/google/uuid': 'v1.6.0',
  // extras: ratelimit, auth
  'github.com/go-chi/httprate': 'v0.16.1',
  'github.com/golang-jwt/jwt/v5': 'v5.4.0',
  'github.com/coreos/go-oidc/v3': 'v3.22.0',
  'golang.org/x/crypto': 'v0.62.0',
  'golang.org/x/oauth2': 'v0.38.0',
  // the go line of go.mod: the lowest version these modules accept
  _go: '1.26.0',
  // tools, run with `go run <module>@<version>`. sqlc 1.32 needs Go 1.27.
  _sqlc: 'v1.31.1',
  _govulncheck: 'v1.11.0',
  _goImage: 'golang:1.26-alpine',
  _runtimeImage: 'alpine:3.23',
  _postgresImage: 'postgres:17',
  _checkout: 'actions/checkout@v7',
  _setupGo: 'actions/setup-go@v7',
} as const satisfies Record<string, string>;

/** NestJS backend (owner: nest stack). Verified together by `npm run matrix -- nest`. */
export const nestVersions = {
  '@nestjs/common': '12.6.3',
  '@nestjs/core': '12.6.3',
  '@nestjs/platform-express': '12.6.3',
  '@nestjs/testing': '12.6.3',
  '@nestjs/cli': '12.0.15',
  '@nestjs/schematics': '12.0.17',
  '@nestjs/config': '12.1.1',
  '@nestjs/swagger': '12.1.3',
  'nestjs-pino': '5.3.2',
  pino: '10.4.0',
  'pino-http': '11.0.0',
  'pino-pretty': '13.2.0',
  'reflect-metadata': '0.2.2',
  rxjs: '7.8.2',
  zod: '4.6.7',
  // TypeScript 6: @nestjs/cli bundles ~6.0, and @nestjs/swagger / nestjs-better-auth peer on ^6 (not 7).
  typescript: '6.0.3',
  '@types/node': '24.19.4',
  '@types/express': '5.0.6',
  vitest: '5.1.2',
  supertest: '7.3.2',
  '@types/supertest': '7.2.1',
  oxlint: '1.96.0',
  prettier: '3.10.2',
  // database (postgres or sqlite)
  prisma: '7.10.1',
  '@prisma/client': '7.10.1',
  '@prisma/adapter-pg': '7.10.1',
  '@prisma/adapter-better-sqlite3': '7.10.1',
  pg: '8.23.1',
  '@types/pg': '8.23.1',
  dotenv: '18.0.10',
  // extras: auth
  'better-auth': '1.7.29',
  '@thallesp/nestjs-better-auth': '2.8.0',
  'cookie-parser': '1.4.7',
  '@types/cookie-parser': '1.4.10',
  resend: '6.41.0',
  // extras: ratelimit
  '@nestjs/throttler': '6.8.0',
  // ci extra with pnpm: the pnpm major pnpm/action-setup installs
  pnpm: '12',
} as const satisfies Record<string, string>;

/** Express backend (owner: express stack). Verified together by `npm run matrix -- express`. */
export const expressVersions = {
  express: '5.3.0',
  helmet: '8.3.0',
  pino: '10.4.0',
  'pino-http': '11.0.0',
  'pino-pretty': '13.2.0',
  zod: '4.6.7',
  typescript: '7.0.2',
  tsx: '4.23.15',
  '@types/node': '24.19.4',
  '@types/express': '5.0.6',
  vitest: '5.1.2',
  supertest: '7.3.2',
  '@types/supertest': '7.2.1',
  oxlint: '1.96.0',
  prettier: '3.10.2',
  // database (postgres or sqlite); Prisma 8 is still an rc
  prisma: '7.10.1',
  '@prisma/client': '7.10.1',
  '@prisma/adapter-pg': '7.10.1',
  '@prisma/adapter-better-sqlite3': '7.10.1',
  pg: '8.23.1',
  '@types/pg': '8.23.1',
  dotenv: '18.0.10',
  // extras: auth
  'better-auth': '1.7.29',
  resend: '6.41.0',
  // extras: ratelimit
  'express-rate-limit': '8.7.5',
  // ci extra with pnpm: the pnpm major pnpm/action-setup installs
  pnpm: '12',
} as const satisfies Record<string, string>;

/** Next.js full stack (owner: next-fullstack stack). Verified together by `npm run matrix -- nextfs`. */
export const nextFullstackVersions = {
  next: '16.5.0',
  react: '19.3.1',
  'react-dom': '19.3.1',
  // eslint-config-next 16.5 needs TypeScript < 6.1 (typescript-eslint); create-next-app writes ^5.
  typescript: '5.9.3',
  '@types/node': '24.19.4',
  '@types/react': '19.3.3',
  '@types/react-dom': '19.3.0',
  eslint: '10.16.0',
  'eslint-config-next': '16.5.0',
  tailwindcss: '4.3.5',
  '@tailwindcss/turbopack': '4.3.5',
  prettier: '3.10.2',
  'prettier-plugin-tailwindcss': '0.8.1',
  vitest: '5.1.2',
  'server-only': '0.0.1',
  zod: '4.6.7',
  pino: '10.4.0',
  'next-themes': '0.4.6',
  sonner: '2.0.8',
  // database (Prisma 7: prisma-client generator + driver adapter)
  prisma: '7.10.1',
  '@prisma/client': '7.10.1',
  '@prisma/adapter-pg': '7.10.1',
  '@prisma/adapter-better-sqlite3': '7.10.1',
  dotenv: '18.0.10',
  // extras: auth
  'better-auth': '1.7.29',
  // extras: query
  '@tanstack/react-query': '5.108.4',
  '@tanstack/react-query-devtools': '5.108.4',
  // extras: shadcn
  'radix-ui': '1.8.1',
  'class-variance-authority': '0.7.1',
  clsx: '2.1.1',
  'tailwind-merge': '3.7.3',
  'tw-animate-css': '1.4.0',
  // extras: forms
  'react-hook-form': '7.92.0',
  '@hookform/resolvers': '7.0.10',
  // extras: icons
  'iconsax-react': '0.0.8',
  // ci extra with pnpm: the pnpm major pnpm/action-setup installs
  pnpm: '12',
} as const satisfies Record<string, string>;

/** Next.js frontend (owner: next-frontend stack). Verified together by `npm run matrix -- next-all next-none next-mixed`. */
export const nextFrontendVersions = {
  next: '16.5.0',
  react: '19.3.1',
  'react-dom': '19.3.1',
  // eslint-config-next 16.5 needs TypeScript < 6.1 (typescript-eslint); create-next-app writes ^5.
  typescript: '5.9.3',
  '@types/node': '24.19.4',
  '@types/react': '19.3.3',
  '@types/react-dom': '19.3.0',
  eslint: '10.16.0',
  'eslint-config-next': '16.5.0',
  tailwindcss: '4.3.5',
  '@tailwindcss/turbopack': '4.3.5',
  prettier: '3.10.2',
  'prettier-plugin-tailwindcss': '0.8.1',
  vitest: '5.1.2',
  'next-themes': '0.4.6',
  sonner: '2.0.8',
  // extras: query
  '@tanstack/react-query': '5.108.4',
  '@tanstack/react-query-devtools': '5.108.4',
  // extras: shadcn
  'radix-ui': '1.8.1',
  'class-variance-authority': '0.7.1',
  clsx: '2.1.1',
  'tailwind-merge': '3.7.3',
  'tw-animate-css': '1.4.0',
  // extras: forms
  'react-hook-form': '7.92.0',
  '@hookform/resolvers': '7.0.10',
  zod: '4.6.7',
  // extras: icons
  'iconsax-react': '0.0.8',
} as const satisfies Record<string, string>;

/** Turborepo workspace (owner: monorepo / Compose). */
export const monorepoVersions = {
  turbo: '2.11.13',
  prettier: '3.10.2',
  'prettier-plugin-tailwindcss': '0.8.1',
  // packageManager fallbacks, when forge cannot read the running npm / pnpm version
  npm: '11.8.0',
  pnpm: '12.21.0',
  // ci extra with pnpm: the pnpm major pnpm/action-setup installs
  pnpmMajor: '12',
  // web app paired with a backend
  'react-router': '8.5.3', // Vite app with screens (auth, projects): declarative BrowserRouter / Routes
  'openapi-typescript': '7.13.0', // gen:api for a FastAPI backend
  'server-only': '0.0.1', // Next.js: src/lib/server-session.ts
} as const satisfies Record<string, string>;

/** Vite + React frontend (owner: vite stack). Verified together by `npm run matrix -- vite`. */
export const viteVersions = {
  react: '19.3.1',
  'react-dom': '19.3.1',
  vite: '8.4.1',
  '@vitejs/plugin-react': '6.3.1',
  typescript: '7.0.2',
  '@types/node': '24.19.4',
  '@types/react': '19.3.3',
  '@types/react-dom': '19.3.0',
  tailwindcss: '4.3.5',
  '@tailwindcss/vite': '4.3.5',
  'tw-animate-css': '1.4.0',
  '@fontsource-variable/inter': '5.3.0',
  oxlint: '1.96.0',
  prettier: '3.10.2',
  'prettier-plugin-tailwindcss': '0.8.1',
  vitest: '5.1.2',
  jsdom: '31.0.1',
  '@testing-library/react': '16.3.3',
  '@testing-library/dom': '10.4.2',
  '@testing-library/jest-dom': '8.0.0',
  '@testing-library/user-event': '14.6.14',
  // extras: query
  '@tanstack/react-query': '5.108.4',
  '@tanstack/react-query-devtools': '5.108.4',
  sonner: '2.0.8',
  // extras: shadcn
  'radix-ui': '1.8.1',
  'class-variance-authority': '0.7.1',
  clsx: '2.1.1',
  'tailwind-merge': '3.7.3',
  // extras: forms
  'react-hook-form': '7.92.0',
  '@hookform/resolvers': '7.0.10',
  zod: '4.6.7',
  // extras: icons
  'iconsax-react': '0.0.8',
} as const satisfies Record<string, string>;

/** `{ name: version }` for the given packages of a version block, sorted by name (like npm writes them). */
export function pick<V extends Record<string, string>>(versions: V, names: readonly (keyof V & string)[]): Record<string, string> {
  return Object.fromEntries([...new Set(names)].sort().map((n) => [n, versions[n]!]));
}
