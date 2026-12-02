/**
 * FastAPI backend (docs/STACKS.md "fastapi"). Owner: the fastapi stack.
 *
 * Source of conventions: docs/skills/fastapi-backend.md (Python 3.12, FastAPI, async SQLAlchemy 2 +
 * Alembic, pydantic-settings, AppError → {"detail", "code"}, JWT in an httpOnly cookie + Bearer, pytest on
 * a real database, Ruff, mypy --strict, Docker, GitHub Actions). Templates copy the skill's code, then
 * make it conditional.
 *
 * Layers, in order (later files win):
 *   fastapi/base       app factory, settings, errors, logging, health, tests, README, requirements*.txt,
 *                      ruff.toml / mypy.ini / pytest.ini
 *   fastapi/db         SQLAlchemy engine/session/Base, Alembic (env.py + the shipped initial migration)
 *   fastapi/limiter    in-memory rate limiter (with `ratelimit`, and with `auth`: login/register are limited)
 *   fastapi/auth       users, register/login/logout/me, JWT cookie + Bearer
 *   fastapi/example    the projects resource end to end (owner-scoped when `auth` is on)
 *   fastapi/docker     Dockerfile, .dockerignore, docker-compose.yml
 *   fastapi/ci         .github/workflows/ci.yml
 *   fastapi/workspace  role 'api' only: a package.json (scripts, postinstall) + scripts/venv.mjs, so the root
 *                      install sets up .venv and Turborepo can run the app's scripts
 *
 * No pyproject.toml and no uv: `requirements.txt` (the app's dependencies, `==` pins) and
 * `requirements-dev.txt` (`-r requirements.txt` + the tools). Install = `<python> -m venv .venv` with the
 * first python >= 3.12 on PATH, then `.venv/bin/python -m pip install -r requirements-dev.txt`.
 */
import { engineVersions, fastapiVersions as v } from '../versions';
import { secret } from '../engine/env';
import { runCommand, toJson } from './shared';
import type { Ctx, EnvVar, Stack, Step } from './types';
import { titleFromName } from './vite';

type PyPackage = Exclude<keyof typeof v, `_${string}`>;

export type FastapiFlags = {
  db: boolean;
  pg: boolean;
  sqlite: boolean;
  example: boolean;
  auth: boolean;
  /** The `ratelimit` extra: an API-wide per-IP limit. */
  ratelimit: boolean;
  /** The limiter module ships with `ratelimit` and with `auth` (login and register are always limited). */
  limiter: boolean;
  docker: boolean;
  ci: boolean;
};

export function fastapiFlags(ctx: Ctx): FastapiFlags {
  const x = ctx.answers.backExtras;
  const db = ctx.answers.db !== 'none';
  const auth = db && x.includes('auth');
  const ratelimit = x.includes('ratelimit');
  return {
    db,
    pg: ctx.answers.db === 'postgres',
    sqlite: ctx.answers.db === 'sqlite',
    example: db && x.includes('example'),
    auth,
    ratelimit,
    limiter: ratelimit || auth,
    docker: x.includes('docker'),
    ci: x.includes('ci'),
  };
}

const req = (name: PyPackage) => `${name}==${v[name]}`;
const sortReqs = (names: PyPackage[]) => [...new Set(names)].sort().map(req);

/** requirements.txt: the app's dependencies, pinned. */
export function fastapiDependencies(ctx: Ctx): string[] {
  const f = fastapiFlags(ctx);
  const names: PyPackage[] = ['fastapi', 'uvicorn[standard]', 'pydantic-settings', 'python-multipart', 'httpx'];
  if (f.db) names.push('sqlalchemy[asyncio]', 'alembic', f.pg ? 'asyncpg' : 'aiosqlite');
  if (f.auth) names.push('pyjwt', 'pwdlib[argon2]', 'email-validator');
  return sortReqs(names);
}

/** requirements-dev.txt, after `-r requirements.txt`: tests, lint/format, types, dependency audit. */
export const fastapiDevDependencies = (): string[] => sortReqs(['pytest', 'ruff', 'mypy', 'pip-audit']);

/** Alembic through the venv, one entry per db:* script (package.json in the monorepo, README lines alone). */
export const ALEMBIC_SCRIPTS = [
  ['db:migration', 'revision --autogenerate -m', 'write a migration from the model changes (then read it)'],
  ['db:migrate', 'upgrade head', 'apply the pending migrations'],
  ['db:deploy', 'upgrade head', 'same as db:migrate (the name CI and deploys use for every backend)'],
  // Offline mode never reads the database: it prints every migration from the first one (see the READMEs).
  ['db:sql', 'upgrade head --sql', 'print the SQL of every migration (from an empty database) instead of running it'],
  ['db:drift', 'check', 'fail when the models and the migrations differ'],
  ['db:rollback', 'downgrade -1', 'undo the last migration'],
] as const;

/** Postgres / SQLite URLs the app uses by default (DESIGN §2): matches the Compose service. */
export function defaultDatabaseUrl(ctx: Ctx): string {
  if (ctx.answers.db === 'sqlite') return 'sqlite+aiosqlite:///./dev.db';
  return `postgresql+asyncpg://postgres:postgres@localhost:5432/${ctx.answers.name}`;
}

/** `2026-12-03 17:35:33`: Alembic's "Create Date" format. */
export function migrationDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/** A tool from the app's venv: `.venv/bin/<tool>`. */
function tool(ctx: Ctx, name: string, args: string[], title: string, env?: Record<string, string>): Step {
  const step: Step = { title, cmd: `.venv/bin/${name}`, args, cwd: ctx.dir };
  return env ? { ...step, env } : step;
}

/** The command a person types (README, next steps). */
const typed = (command: string) => `.venv/bin/${command}`;

/** The two install commands, as typed in a terminal (README, the venv script's hint). */
export const installCommands = (ctx: Ctx) => [
  `${ctx.python.bin} -m venv .venv`,
  '.venv/bin/python -m pip install -r requirements-dev.txt',
];

export const fastapi: Stack = {
  id: 'fastapi',
  label: 'FastAPI',
  language: 'python',

  layers(ctx) {
    const f = fastapiFlags(ctx);
    const layers = ['fastapi/base'];
    if (f.db) layers.push('fastapi/db');
    if (f.limiter) layers.push('fastapi/limiter');
    if (f.auth) layers.push('fastapi/auth');
    if (f.example) layers.push('fastapi/example');
    if (f.docker) layers.push('fastapi/docker');
    if (f.ci) layers.push('fastapi/ci');
    if (ctx.role === 'api') layers.push('fastapi/workspace');
    return layers;
  },

  vars(ctx) {
    const f = fastapiFlags(ctx);
    const deps = fastapiDependencies(ctx);
    const dev = fastapiDevDependencies();
    const run = '.venv/bin/';
    const workspace = ctx.role === 'api';
    return {
      ...f,
      title: titleFromName(ctx.answers.name),
      slug: ctx.answers.name,
      dbName: ctx.answers.name,
      databaseUrl: defaultDatabaseUrl(ctx),
      dependencies: deps,
      devDependencies: dev,
      pythonVersion: engineVersions.python,
      pythonBin: ctx.python.bin,
      run,
      installCommands: installCommands(ctx),
      workspace,
      /** README: `npm run db:migrate` in the monorepo app, `.venv/bin/alembic upgrade head` alone. */
      // Alone there is no package.json: db:deploy's line would repeat db:migrate's, so it is left out.
      alembicScripts: ALEMBIC_SCRIPTS.filter(([script]) => workspace || script !== 'db:deploy').map(([script, args, what]) => ({
        script,
        command: workspace ? runCommand(ctx.pm, script) : `${run}alembic ${args}`,
        /** db:migration takes the message: `npm run db:migration -- "add tags"` (pnpm passes `--` on: no `--`). */
        message: script === 'db:migration' ? (workspace && ctx.pm === 'npm' ? ' -- "add tags"' : ' "add tags"') : '',
        what,
      })),
      port: ctx.ports.api,
      /** "Create Date" of the shipped initial migration (local time, the way Alembic writes it). */
      createdAt: migrationDate(new Date()),
      images: { python: v._pythonImage, postgres: v._postgresImage },
      actions: { checkout: v._checkout, setupPython: v._setupPython },
      // role 'api': package.json for Turborepo (scripts only, no dependencies); postinstall sets up .venv
      packageJson: workspace
        ? toJson({
              name: ctx.name,
              private: true,
              version: '0.0.0',
              scripts: {
                postinstall: 'node scripts/venv.mjs',
                dev: `${run}uvicorn app.main:app --reload --port ${ctx.ports.api}`,
                lint: `${run}ruff check .`,
                format: `${run}ruff format .`,
                'format:check': `${run}ruff format --check .`,
                typecheck: `${run}mypy app tests`,
                test: `${run}pytest`,
                ...(f.db ? Object.fromEntries(ALEMBIC_SCRIPTS.map(([script, args]) => [script, `${run}alembic ${args}`])) : {}),
                openapi: `${run}python -m app.openapi`,
              },
            })
          : '',
    };
  },

  env(ctx): EnvVar[] {
    const f = fastapiFlags(ctx);
    const vars: EnvVar[] = [
      {
        key: 'ENV',
        value: 'development',
        example: 'development',
        comment: 'development | test | production (production turns off /api/docs and /api/openapi.json)',
      },
      { key: 'LOG_LEVEL', value: 'INFO', example: 'INFO' },
    ];
    if (f.db) {
      const url = defaultDatabaseUrl(ctx);
      vars.push({
        key: 'DATABASE_URL',
        value: url,
        example: url,
        comment: f.pg
          ? 'PostgreSQL (asyncpg). Tests use the same server with "_test" appended to the database name.\nA plain postgresql:// URL works too: the app switches it to postgresql+asyncpg://.'
          : 'SQLite file (aiosqlite), relative to where the app runs. Tests use ./dev_test.db.',
      });
    }
    if (f.auth) {
      vars.push(
        {
          key: 'SECRET_KEY',
          value: secret(48),
          example: 'change-me-to-48-random-bytes',
          comment: 'Signs the session tokens (HS256): 32+ random bytes.\npython -c "import secrets; print(secrets.token_urlsafe(48))"',
        },
        { key: 'ACCESS_TOKEN_MINUTES', value: '10080', example: '10080', comment: 'Session length (7 days)' },
        { key: 'COOKIE_SECURE', value: 'false', example: 'false', comment: 'true behind HTTPS' },
      );
    }
    if (f.ratelimit) {
      vars.push({ key: 'RATE_LIMIT_PER_MINUTE', value: '120', example: '120', comment: 'Requests per minute per IP on /api/*' });
    }
    vars.push({
      key: 'CORS_ALLOW_ORIGINS',
      value: '[]',
      example: '[]',
      comment: 'Only when a browser calls the API from another origin (prefer a same-origin /api proxy).\nJSON list: ["http://localhost:3000"]',
    });
    return vars;
  },

  install(ctx) {
    // In the Turborepo the root `npm install` / `pnpm install` runs this app's postinstall (scripts/venv.mjs).
    if (ctx.role === 'api') return [];
    return [
      { title: `Create .venv (${ctx.python.bin})`, cmd: ctx.python.bin, args: ['-m', 'venv', '.venv'], cwd: ctx.dir },
      {
        title: 'Install Python dependencies (pip install -r requirements-dev.txt)',
        cmd: '.venv/bin/python',
        args: ['-m', 'pip', 'install', '--quiet', '--disable-pip-version-check', '-r', 'requirements-dev.txt'],
        cwd: ctx.dir,
      },
    ];
  },

  post(ctx) {
    // SQLite needs no server: create dev.db with the schema right away. Postgres may not be running yet.
    if (ctx.answers.db !== 'sqlite') return [];
    return [tool(ctx, 'alembic', ['upgrade', 'head'], 'Migrate the SQLite database (alembic upgrade head)')];
  },

  checks(ctx, { databaseUrl }) {
    const f = fastapiFlags(ctx);
    const env = databaseUrl && f.db ? { DATABASE_URL: databaseUrl } : undefined;
    const steps = [
      tool(ctx, 'ruff', ['check', '.'], 'Lint (ruff check)'),
      tool(ctx, 'ruff', ['format', '--check', '.'], 'Format check (ruff format --check)'),
      tool(ctx, 'mypy', ['app', 'tests'], 'Typecheck (mypy --strict)'),
      tool(ctx, 'pytest', ['-q'], 'Tests (pytest)', env),
    ];
    if (f.db) {
      steps.push(
        tool(ctx, 'alembic', ['upgrade', 'head'], 'Migrate (alembic upgrade head)', env),
        tool(ctx, 'alembic', ['check'], 'No schema drift (alembic check)', env),
        tool(ctx, 'alembic', ['upgrade', 'head', '--sql'], 'Migration SQL (alembic upgrade head --sql)', env),
      );
    }
    return steps;
  },

  nextSteps(ctx) {
    const f = fastapiFlags(ctx);
    const lines: string[] = [];
    if (ctx.dir !== '.') lines.push(`cd ${ctx.dir}`);
    if (f.pg) {
      lines.push(
        f.docker
          ? 'docker compose up -d db  (PostgreSQL on localhost:5432, or point DATABASE_URL in .env at yours)'
          : `createdb ${ctx.answers.name}  (or point DATABASE_URL in .env at your PostgreSQL)`,
      );
      lines.push(typed('alembic upgrade head'));
    }
    lines.push(`${typed(`uvicorn app.main:app --reload --port ${ctx.ports.api}`)}  → http://localhost:${ctx.ports.api}/api/docs`);
    lines.push(`${typed('pytest')} · ${typed('ruff check .')} · ${typed('mypy app tests')}`);
    return lines;
  },
};
