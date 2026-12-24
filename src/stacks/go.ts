/**
 * Go backend (docs/STACKS.md "go"). Owner: the go stack.
 *
 * No skill of its own. The libraries are the user's list (2026-12-24): net/http + chi, pgx, sqlc, goose,
 * validator, golang-jwt, go-oidc, slog and the testing package. The API contract (camelCase JSON, error shape,
 * pagination) is nest's / express's; the auth endpoints are fastapi's (JWT in an httpOnly cookie).
 *
 * Layers, in order (later files win):
 *   go/base            go.mod, cmd/api, config, httpx (JSON, validation, errors), server (routes, middleware), tests
 *   go/db              cmd/migrate, migrations, sqlc.yaml, the store, a database per test
 *   go/gen/<db>-<set>  internal/db/gen as sqlc writes it for that schema (made and verified at forge build time)
 *   go/limiter         per-IP limits (with `ratelimit`, and with `auth`: login and register are always limited)
 *   go/auth            accounts, JWT sessions, OIDC
 *   go/example         the projects resource end to end
 *   go/docker, go/ci
 *   go/workspace       role 'api' only: a package.json of scripts, so Turborepo runs the app
 *
 * go.mod lists the direct dependencies, pinned; `go mod tidy` (the install step) adds the indirect ones and go.sum.
 * Go picks the lowest versions that satisfy go.mod, so the result does not change over time.
 */
import { goVersions as v } from '../versions';
import { secret } from '../engine/env';
import { runCommand, toJson } from './shared';
import type { Ctx, EnvVar, Stack, Step } from './types';
import { titleFromName } from './vite';

type GoModule = Exclude<keyof typeof v, `_${string}`>;

export type GoFlags = {
  db: boolean;
  pg: boolean;
  sqlite: boolean;
  example: boolean;
  auth: boolean;
  ratelimit: boolean;
  /** The limiter ships with `ratelimit` and with `auth`. */
  limiter: boolean;
  docker: boolean;
  ci: boolean;
};

export function goFlags(ctx: Ctx): GoFlags {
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

/**
 * `<name>/api`: with one more segment, no project name can shadow a standard package ("log", "net"…).
 * Go refuses imports that start with "vendor/".
 */
export const goModule = (ctx: Ctx) => `${ctx.answers.name === 'vendor' ? 'vendor-app' : ctx.answers.name}/api`;

/** go.mod with the direct dependencies. */
export function goMod(ctx: Ctx): string {
  const f = goFlags(ctx);
  const modules: GoModule[] = ['github.com/go-chi/chi/v5', 'github.com/go-playground/validator/v10', 'github.com/joho/godotenv'];
  if (f.db) modules.push('github.com/pressly/goose/v3', f.pg ? 'github.com/jackc/pgx/v5' : 'modernc.org/sqlite');
  if (f.example || f.auth) modules.push('github.com/google/uuid');
  if (f.limiter) modules.push('github.com/go-chi/httprate');
  if (f.auth) modules.push('github.com/golang-jwt/jwt/v5', 'github.com/coreos/go-oidc/v3', 'golang.org/x/crypto', 'golang.org/x/oauth2');
  const lines = modules.sort().map((name) => `\t${name} ${v[name]}`);
  return `module ${goModule(ctx)}\n\ngo ${v._go}\n\nrequire (\n${lines.join('\n')}\n)\n`;
}

/** Which generated code matches the schema: the tables present. */
export function genSet(f: GoFlags): string {
  const tables = [f.auth && 'auth', f.example && 'example'].filter(Boolean).join('-') || 'empty';
  return `${f.pg ? 'postgres' : 'sqlite'}-${tables}`;
}

const SQLC = `go run github.com/sqlc-dev/sqlc/cmd/sqlc@${v._sqlc}`;

/**
 * The db:* scripts of the Turborepo app, forwarded by the root. db:deploy and db:drift mean the same as for the
 * other backends: apply the migrations; fail when the code and the schema differ (here sqlc's generated code).
 */
export const GO_DB_SCRIPTS = [
  ['db:migration', 'go run ./cmd/migrate create', 'write a new migration file (then fill its Up and Down)'],
  ['db:migrate', 'go run ./cmd/migrate up', 'apply the pending migrations'],
  ['db:deploy', 'go run ./cmd/migrate up', 'same as db:migrate (the name CI and deploys use for every backend)'],
  ['db:rollback', 'go run ./cmd/migrate down', 'undo the last migration'],
  ['db:status', 'go run ./cmd/migrate status', 'list the migrations and whether they are applied'],
  ['db:generate', 'go generate ./...', 'write the Go code of the SQL queries again (sqlc)'],
  ['db:drift', `${SQLC} diff`, 'fail when that code and the SQL differ'],
] as const;

/** `npm run db:migration -- add_tags` / `pnpm db:migration add_tags`. */
export const goMigrationExample = (pm: Ctx['pm']) => (pm === 'npm' ? ' -- add_tags' : ' add_tags');

export function goDatabaseUrl(ctx: Ctx): string {
  return ctx.answers.db === 'sqlite' ? 'file:./dev.db' : `postgresql://postgres:postgres@localhost:5432/${ctx.answers.name}`;
}

const go = (ctx: Ctx, title: string, args: string, env?: Record<string, string>): Step => ({
  title,
  cmd: 'go',
  args: args.split(' '),
  cwd: ctx.dir,
  ...(env ? { env } : {}),
});

export const goStack: Stack = {
  id: 'go',
  label: 'Go',
  language: 'go',

  layers(ctx) {
    const f = goFlags(ctx);
    const layers = ['go/base'];
    if (f.db) layers.push('go/db', `go/gen/${genSet(f)}`);
    if (f.limiter) layers.push('go/limiter');
    if (f.auth) layers.push('go/auth');
    if (f.example) layers.push('go/example');
    if (f.docker) layers.push('go/docker');
    if (f.ci) layers.push('go/ci');
    if (ctx.role === 'api') layers.push('go/workspace');
    return layers;
  },

  vars(ctx) {
    const f = goFlags(ctx);
    const workspace = ctx.role === 'api';
    return {
      ...f,
      title: titleFromName(ctx.answers.name),
      slug: ctx.answers.name,
      module: goModule(ctx),
      goMod: goMod(ctx),
      goVersion: v._go.split('.').slice(0, 2).join('.'),
      sqlc: v._sqlc,
      sqlcRun: SQLC,
      govulncheck: `go run golang.org/x/vuln/cmd/govulncheck@${v._govulncheck}`,
      port: ctx.ports.api,
      webPort: ctx.ports.web,
      workspace,
      runScript: (script: string) => runCommand(ctx.pm, script),
      images: { go: v._goImage, runtime: v._runtimeImage, postgres: v._postgresImage },
      actions: { checkout: v._checkout, setupGo: v._setupGo },
      packageJson: workspace
        ? toJson({
            name: ctx.name,
            private: true,
            version: '0.0.0',
            scripts: {
              dev: 'go run ./cmd/api',
              build: 'go build -o dist/ ./cmd/...',
              lint: 'go vet ./...',
              typecheck: 'go build ./...',
              format: 'gofmt -w .',
              'format:check': 'gofmt -d .',
              test: 'go test ./...',
              ...(f.db ? Object.fromEntries(GO_DB_SCRIPTS.map(([script, command]) => [script, command])) : {}),
            },
          })
        : '',
    };
  },

  env(ctx): EnvVar[] {
    const f = goFlags(ctx);
    const vars: EnvVar[] = [
      { key: 'ENV', value: 'development', example: 'development', comment: 'development | test | production (JSON logs, HTTPS-only cookies)' },
      { key: 'PORT', value: String(ctx.ports.api), example: String(ctx.ports.api) },
      { key: 'LOG_LEVEL', value: 'debug', example: 'debug', comment: 'debug | info | warn | error' },
    ];
    if (f.db) {
      const url = goDatabaseUrl(ctx);
      vars.push({
        key: 'DATABASE_URL',
        value: url,
        example: url,
        comment: f.pg ? 'PostgreSQL connection string' : 'SQLite file, relative to the folder the app runs from',
      });
    }
    if (f.pg) {
      const url = `${goDatabaseUrl(ctx)}_test`;
      vars.push({
        key: 'TEST_DATABASE_URL',
        value: url,
        example: url,
        comment: 'Used by the tests only: created on the first run, the name must end with _test',
      });
    }
    if (f.auth) {
      const web = `http://localhost:${ctx.ports.web}`;
      vars.push(
        { key: 'WEB_URL', value: web, example: web, comment: 'Public origin of the web app (it proxies /api here)' },
        {
          key: 'SECRET_KEY',
          value: secret(48),
          example: 'change-me-to-a-random-string-of-32-characters-or-more',
          comment: 'Signs the session tokens (HS256), 32+ characters: openssl rand -base64 48',
        },
        { key: 'ACCESS_TOKEN_MINUTES', value: '10080', example: '10080', comment: 'Session length (7 days)' },
        {
          key: 'COOKIE_SECURE',
          value: 'true',
          example: 'true',
          commented: true,
          comment: 'HTTPS-only cookies. Unset: in production only. Set false to run production over plain HTTP.',
        },
        { key: 'OIDC_ISSUER', value: '', example: '', comment: 'Optional sign-in with an OpenID Connect provider, e.g. https://accounts.google.com' },
        { key: 'OIDC_CLIENT_ID', value: '', example: '' },
        { key: 'OIDC_CLIENT_SECRET', value: '', example: '' },
      );
    }
    if (f.ratelimit) {
      vars.push({ key: 'RATE_LIMIT_PER_MINUTE', value: '100', example: '100', comment: 'Requests per minute and per client IP (429 above it)' });
    }
    return vars;
  },

  // Role 'api' too: the root npm / pnpm install knows nothing about Go modules.
  install: (ctx) => [go(ctx, 'Install Go modules (go mod tidy)', 'mod tidy')],

  post(ctx) {
    // Postgres may not be running yet: next steps say how to migrate.
    return goFlags(ctx).sqlite ? [go(ctx, 'Create the SQLite database', 'run ./cmd/migrate up')] : [];
  },

  checks(ctx, { databaseUrl }) {
    const f = goFlags(ctx);
    const env = databaseUrl && f.db ? { DATABASE_URL: databaseUrl, TEST_DATABASE_URL: `${databaseUrl}_test` } : undefined;
    const steps: Step[] = [
      { title: 'Format check (gofmt)', cmd: 'gofmt', args: ['-d', '.'], cwd: ctx.dir },
      go(ctx, 'go.mod is tidy', 'mod tidy -diff'),
      go(ctx, 'Vet', 'vet ./...'),
      go(ctx, 'Tests', 'test ./...', env),
      go(ctx, 'Build', 'build -o dist/ ./cmd/...'),
    ];
    if (f.db) {
      steps.push(
        go(ctx, 'Migrations (up)', 'run ./cmd/migrate up', env),
        go(ctx, 'Migrations (down)', 'run ./cmd/migrate down', env),
        go(ctx, 'Migrations (up again)', 'run ./cmd/migrate up', env),
        go(ctx, 'Generated code matches the SQL (sqlc diff)', `${SQLC.slice(3)} diff`),
      );
    }
    return steps;
  },

  nextSteps(ctx) {
    const f = goFlags(ctx);
    const lines: string[] = [];
    if (ctx.dir !== '.') lines.push(`cd ${ctx.dir}`);
    if (f.pg) {
      lines.push(
        f.docker
          ? 'docker compose up -d db   (PostgreSQL on localhost:5432)'
          : `createdb ${ctx.answers.name}   (or point DATABASE_URL in .env at your PostgreSQL)`,
        'go run ./cmd/migrate up   (apply the migrations)',
      );
    }
    lines.push(`go run ./cmd/api  → http://localhost:${ctx.ports.api}/api/health`);
    lines.push('go test ./... · go vet ./... · gofmt -w .');
    return lines;
  },
};
