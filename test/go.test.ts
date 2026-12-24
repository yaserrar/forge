import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { type BackExtra, type Db, type PartialAnswers, resolveAnswers } from '../src/answers';
import { templatesDir } from '../src/engine/render';
import { buildPlan, checkSteps, goProblem, installSteps, nextSteps, renderPlan } from '../src/plan';
import { genSet, goFlags, goMod } from '../src/stacks/go';

const plan = (p: PartialAnswers) =>
  buildPlan(resolveAnswers({ name: 'shop', kind: 'backend', back: 'go', ...p }, { cwd: '/w' }), { pmVersion: '11.8.0' });
const files = (p: PartialAnswers) => renderPlan(plan(p));
const paths = (db: Db, backExtras: BackExtra[]) => [...files({ db, backExtras }).keys()].sort();
const text = (p: PartialAnswers, path: string) => {
  const file = files(p).get(path);
  if (!file) throw new Error(`${path} is not generated`);
  return file.data.toString();
};
const json = (p: PartialAnswers, path: string) => JSON.parse(text(p, path)) as Record<string, any>;
const ctxOf = (db: Db, backExtras: BackExtra[]) => plan({ db, backExtras }).apps[0]!.ctx;

const ALL: BackExtra[] = ['example', 'ratelimit', 'auth', 'docker', 'ci'];
const BASE = [
  '.env',
  '.env.example',
  '.gitignore',
  'README.md',
  'cmd/api/main.go',
  'go.mod',
  'internal/config/config.go',
  'internal/config/config_test.go',
  'internal/httpx/errors.go',
  'internal/httpx/httpx_test.go',
  'internal/httpx/json.go',
  'internal/server/middleware.go',
  'internal/server/server.go',
  'internal/server/server_test.go',
];
const DB = [
  'cmd/migrate/main.go',
  'internal/db/db.go',
  'internal/db/gen/db.go',
  'internal/db/gen/health.sql.go',
  'internal/db/gen/models.go',
  'internal/db/migrate.go',
  'internal/db/queries/health.sql',
  'internal/testdb/testdb.go',
  'migrations/00001_init.sql',
  'migrations/migrations.go',
  'sqlc.yaml',
];
const LIMITER = ['internal/ratelimit/ratelimit.go'];
const AUTH = [
  'internal/auth/auth.go',
  'internal/auth/auth_test.go',
  'internal/auth/oidc.go',
  'internal/auth/password.go',
  'internal/auth/token.go',
  'internal/db/gen/users.sql.go',
  'internal/db/queries/users.sql',
  'internal/server/auth_test.go',
];
const EXAMPLE = [
  'internal/db/gen/projects.sql.go',
  'internal/db/queries/projects.sql',
  'internal/httpx/params.go',
  'internal/projects/handler.go',
  'internal/projects/service.go',
  'internal/server/projects_test.go',
];

function* combos(): Generator<[Db, BackExtra[]]> {
  for (const db of ['postgres', 'sqlite', 'none'] as const) {
    const extras = db === 'none' ? (['ratelimit', 'docker', 'ci'] as BackExtra[]) : ALL;
    for (let mask = 0; mask < 1 << extras.length; mask++) yield [db, extras.filter((_, i) => mask & (1 << i))];
  }
}

describe('go stack: files', () => {
  it('no database, no extras → the base app only', () => {
    expect(paths('none', [])).toEqual(BASE);
  });

  it('a database without tables → migrations, sqlc and a database per test', () => {
    // A migration without tables is not written: see the init migration below
    expect(paths('postgres', []).filter((p) => !p.startsWith('migrations/'))).toEqual(
      [...BASE, ...DB].filter((p) => !p.startsWith('migrations/')).sort(),
    );
  });

  it('every extra → everything', () => {
    const extra = ['.dockerignore', 'Dockerfile', 'docker-compose.yml', '.github/workflows/ci.yml'];
    for (const db of ['postgres', 'sqlite'] as const) {
      expect(paths(db, ALL)).toEqual([...BASE, ...DB, ...LIMITER, ...AUTH, ...EXAMPLE, ...extra].sort());
    }
  });

  it('auth brings the limiter (login is always limited); the example does not', () => {
    expect(paths('sqlite', ['auth'])).toEqual([...BASE, ...DB, ...LIMITER, ...AUTH].sort());
    expect(paths('sqlite', ['example'])).toEqual([...BASE, ...DB, ...EXAMPLE].sort());
    expect(paths('none', ['ratelimit'])).toEqual([...BASE, ...LIMITER].sort());
  });

  it('never leaves template syntax, blank-line runs or trailing spaces, in any combination', () => {
    for (const [db, backExtras] of combos()) {
      for (const [path, file] of files({ db, backExtras })) {
        const body = String(file.data);
        const where = `${db} ${backExtras.join(',')}: ${path}`;
        expect(body, where).not.toMatch(/<%|%>/);
        expect(body, where).not.toMatch(/\n\n\n/);
        expect(body, where).not.toMatch(/[ \t]+\n/);
        expect(body, where).not.toMatch(/undefined|\[object Object\]/);
        if (!path.startsWith('.env')) expect(body.endsWith('\n'), where).toBe(true);
      }
    }
  });

  it('ships the sqlc code of every schema, all from the pinned sqlc', () => {
    for (const [db, extras] of combos()) {
      if (db === 'none') continue;
      const set = genSet(goFlags(ctxOf(db, extras)));
      const dir = join(templatesDir(), 'go', 'gen', set, 'internal', 'db', 'gen');
      expect(existsSync(dir), set).toBe(true);
      const version = /sqlc@(v[\d.]+)/.exec(text({ db, backExtras: extras }, 'README.md'))![1]!;
      for (const file of readdirSync(dir)) {
        expect(text({ db, backExtras: extras }, `internal/db/gen/${file}`), `${set}/${file}`).toContain(`//   sqlc ${version}\n`);
      }
    }
  });
});

describe('go stack: content', () => {
  it('go.mod: only the modules the choices need, the project name as a prefix', () => {
    const names = (db: Db, extras: BackExtra[]) => [...goMod(ctxOf(db, extras)).matchAll(/^\t(\S+) v/gm)].map((m) => m[1]);
    const base = ['github.com/go-chi/chi/v5', 'github.com/go-playground/validator/v10', 'github.com/joho/godotenv'];
    expect(names('none', [])).toEqual(base);
    expect(names('postgres', [])).toEqual([...base, 'github.com/pressly/goose/v3', 'github.com/jackc/pgx/v5'].sort());
    expect(names('sqlite', ['auth'])).toEqual(
      [
        ...base,
        'github.com/pressly/goose/v3',
        'modernc.org/sqlite',
        'github.com/google/uuid',
        'github.com/go-chi/httprate',
        'github.com/golang-jwt/jwt/v5',
        'github.com/coreos/go-oidc/v3',
        'golang.org/x/crypto',
        'golang.org/x/oauth2',
      ].sort(),
    );
    expect(goMod(ctxOf('none', []))).toMatch(/^module shop\/api\n/);
    // Go refuses imports that start with vendor/
    expect(text({ name: 'vendor', db: 'none', backExtras: [] }, 'go.mod')).toMatch(/^module vendor-app\/api\n/);
  });

  it('.env: port, database and a random secret; no secret in .env.example', () => {
    const p: PartialAnswers = { db: 'postgres', backExtras: ['auth'] };
    const env = text(p, '.env');
    expect(env).toContain('PORT=8080');
    expect(env).toContain('DATABASE_URL=postgresql://postgres:postgres@localhost:5432/shop');
    const secret = /^SECRET_KEY=(.+)$/m.exec(env)![1]!;
    expect(secret.length).toBeGreaterThanOrEqual(32);
    expect(text(p, '.env.example')).not.toContain(secret);
    expect(text({ db: 'none', backExtras: [] }, '.env')).not.toMatch(/DATABASE_URL|SECRET_KEY/);
  });

  it('OIDC uses state, nonce and PKCE', () => {
    const oidc = text({ db: 'sqlite', backExtras: ['auth'] }, 'internal/auth/oidc.go');
    for (const s of ['state', 'Nonce', 'S256ChallengeOption', 'VerifierOption']) expect(oidc).toContain(s);
  });
});

describe('go stack: steps', () => {
  it('installs with go mod tidy, checks the format, code, migrations and sqlc', () => {
    const built = plan({ db: 'postgres', backExtras: ['example'] });
    expect(installSteps(built).map((s) => [s.cmd, ...s.args].join(' '))).toEqual(['go mod tidy']);
    const checks = checkSteps(built, { databaseUrl: 'postgresql://u@h/db' });
    expect(checks.map((s) => s.args.join(' ')).slice(0, 5)).toEqual([
      '-d .',
      'mod tidy -diff',
      'vet ./...',
      'test ./...',
      'build -o dist/ ./cmd/...',
    ]);
    expect(checks.at(-1)!.args.at(-1)).toBe('diff');
    expect(checks[3]!.env).toEqual({ DATABASE_URL: 'postgresql://u@h/db', TEST_DATABASE_URL: 'postgresql://u@h/db_test' });
    expect(checkSteps(plan({ db: 'none', backExtras: [] }), { databaseUrl: '' })).toHaveLength(5);
    expect(nextSteps(built).join('\n')).toContain('http://localhost:8080/api/health');
  });

  it('goProblem: only a Go app needs Go, 1.21 or newer', () => {
    const go = plan({});
    expect(goProblem(go, () => null)).toMatch(/needs Go 1\.21 or newer; found no go/);
    expect(goProblem(go, () => 'go version go1.20.14 linux/amd64')).toMatch(/found go 1\.20/);
    expect(goProblem(go, () => 'go version go1.21.0 linux/amd64')).toBeNull();
    expect(goProblem(go, () => 'go version go1.27.5 darwin/arm64')).toBeNull();
    expect(goProblem(plan({ back: 'nest' }), () => null)).toBeNull();
  });
});

describe('go with a web app', () => {
  const pair = (more: PartialAnswers = {}): PartialAnswers => ({
    kind: 'fullstack',
    front: 'vite',
    db: 'postgres',
    backExtras: ['example', 'auth', 'docker', 'ci'],
    ...more,
  });

  it('Turborepo: apps/api is a package of go scripts, forwarded by the root', () => {
    const api = json(pair(), 'apps/api/package.json');
    expect(api.name).toBe('@shop/api');
    expect(api.dependencies).toBeUndefined();
    expect(api.scripts.dev).toContain('go run ./cmd/api');
    const root = json(pair(), 'package.json');
    for (const s of ['db:migration', 'db:migrate', 'db:deploy', 'db:rollback', 'db:status', 'db:generate', 'db:drift']) {
      expect(api.scripts[s], s).toBeTruthy();
      expect(root.scripts[s], s).toBe(`npm run ${s} -w @shop/api`);
    }
    expect(text(pair(), 'turbo.json')).toContain('TEST_DATABASE_URL');
    expect(text(pair(), '.github/workflows/ci.yml')).toContain('actions/setup-go@');
  });

  it('folders: CI reads go.mod and go.sum from api/', () => {
    const ci = text(pair({ layout: 'folders' }), '.github/workflows/ci.yml');
    expect(ci).toContain('go-version-file: api/go.mod');
    expect(ci).toContain('cache-dependency-path: api/go.sum');
  });

  it.each(['turbo', 'folders'] as const)('%s: the web app proxies to 8080 and signs in with JWT cookies', (layout) => {
    for (const front of ['vite', 'next'] as const) {
      const p = pair({ layout, front });
      const web = layout === 'turbo' ? 'apps/web' : 'web';
      const out = files(p);
      expect(text(p, `${web}/.env`)).toContain('http://localhost:8080');
      expect(json(p, `${web}/package.json`).dependencies['better-auth']).toBeUndefined();
      expect(json(p, `${web}/package.json`).scripts['gen:api']).toBeUndefined();
      expect(text(p, `${web}/src/services/api/auth.ts`)).toContain('/auth/login');
      for (const [path, file] of out) {
        expect(String(file.data), path).not.toMatch(/<%|%>|api\.gen|@shop\/shared|~\/contracts/);
        // The API client reads the errors of every backend, whichever one the project has
        if (!path.includes('services/api/client')) expect(String(file.data), path).not.toContain('FastAPI');
      }
    }
  });
});
