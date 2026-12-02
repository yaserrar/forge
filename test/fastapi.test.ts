import { describe, expect, it } from 'vitest';
import { type BackExtra, type Db, resolveAnswers } from '../src/answers';
import { formatCommand } from '../src/engine/exec';
import { isRootOnly, renderLayers } from '../src/engine/render';
import { appData, buildPlan, renderPlan } from '../src/plan';
import { fastapi, fastapiDependencies, migrationDate } from '../src/stacks/fastapi';

const pip = { bin: 'python3.12' };

const plan = (db: Db, backExtras: BackExtra[], python = pip) =>
  buildPlan(resolveAnswers({ name: 'api', kind: 'backend', back: 'fastapi', db, backExtras }, { cwd: '/w' }), { python });
const files = (db: Db, extras: BackExtra[]) => renderPlan(plan(db, extras));
const paths = (db: Db, extras: BackExtra[]) => [...files(db, extras).keys()].sort();
const text = (db: Db, extras: BackExtra[], path: string) => {
  const file = files(db, extras).get(path);
  if (!file) throw new Error(`${path} was not generated`);
  return String(file.data);
};
const ctxOf = (db: Db, extras: BackExtra[], python = pip) => plan(db, extras, python).apps[0]!.ctx;

const BASE = [
  '.env',
  '.env.example',
  '.gitignore',
  '.python-version',
  'README.md',
  'app/__init__.py',
  'app/core/__init__.py',
  'app/core/config.py',
  'app/core/errors.py',
  'app/core/logging.py',
  'app/main.py',
  'app/openapi.py',
  'app/routers/__init__.py',
  'app/routers/api.py',
  'app/routers/health.py',
  'mypy.ini',
  'pytest.ini',
  'requirements-dev.txt',
  'requirements.txt',
  'ruff.toml',
  'tests/__init__.py',
  'tests/conftest.py',
  'tests/test_health.py',
];
const DB = [
  'alembic.ini',
  'alembic/env.py',
  'alembic/script.py.mako',
  'app/core/db.py',
  'app/dependencies.py',
  'app/models/__init__.py',
];
const EXAMPLE = [
  'alembic/versions/0001_initial_schema.py',
  'app/models/project.py',
  'app/routers/projects.py',
  'app/schemas/__init__.py',
  'app/schemas/common.py',
  'app/schemas/project.py',
  'app/services/__init__.py',
  'app/services/projects.py',
  'tests/test_projects.py',
];
const AUTH = [
  'alembic/versions/0001_initial_schema.py',
  'app/core/rate_limit.py',
  'app/core/security.py',
  'app/models/user.py',
  'app/routers/auth.py',
  'app/schemas/__init__.py',
  'app/schemas/user.py',
  'app/services/__init__.py',
  'app/services/users.py',
  'tests/test_auth.py',
  'tests/unit/__init__.py',
  'tests/unit/test_rate_limit.py',
];
const DOCKER = ['.dockerignore', 'Dockerfile', 'docker-compose.yml'];
const CI = ['.github/workflows/ci.yml'];
const sorted = (...lists: string[][]) => [...new Set(lists.flat())].sort();

describe('fastapi stack: files', () => {
  it('no database, no extras → the bare app', () => {
    expect(paths('none', [])).toEqual(sorted(BASE));
  });

  it('postgres with the default extras (example, docker, ci)', () => {
    expect(paths('postgres', ['example', 'docker', 'ci'])).toEqual(sorted(BASE, DB, EXAMPLE, DOCKER, CI));
  });

  it('sqlite with auth only: users, the limiter, the UTC datetime type in schemas/common.py', () => {
    expect(paths('sqlite', ['auth'])).toEqual(sorted(BASE, DB, AUTH, ['app/schemas/common.py']));
  });

  it('postgres with auth only: no schemas/common.py (nothing needs it)', () => {
    expect(paths('postgres', ['auth'])).toEqual(sorted(BASE, DB, AUTH));
  });

  it('a database without example/auth ships no migration (alembic creates versions/ on the first revision)', () => {
    expect(paths('sqlite', [])).toEqual(sorted(BASE, DB));
  });

  it('ratelimit without a database: the limiter, its tests and dependencies.py', () => {
    expect(paths('none', ['ratelimit'])).toEqual(
      sorted(BASE, [
        'app/core/rate_limit.py',
        'app/dependencies.py',
        'tests/test_rate_limit.py',
        'tests/unit/__init__.py',
        'tests/unit/test_rate_limit.py',
      ]),
    );
  });

  it('no template syntax, no blank-line runs, no trailing whitespace, in every combination', () => {
    const combos: [Db, BackExtra[]][] = [
      ['none', []],
      ['none', ['ratelimit', 'docker', 'ci']],
      ['postgres', ['example', 'docker', 'ci']],
      ['postgres', ['example', 'auth', 'ratelimit', 'docker', 'ci']],
      ['postgres', ['auth']],
      ['sqlite', []],
      ['sqlite', ['example']],
      ['sqlite', ['example', 'auth', 'ratelimit', 'docker', 'ci']],
    ];
    for (const [db, extras] of combos) {
      for (const [path, file] of files(db, extras)) {
        const t = String(file.data);
        const where = `${db} ${extras.join(',')}: ${path}`;
        expect(t, where).not.toMatch(/<%|%>/);
        // Python keeps two blank lines between top-level definitions (ruff format); nothing more anywhere.
        expect(t, where).not.toMatch(path.endsWith('.py') || path.endsWith('.mako') ? /\n\n\n\n/ : /\n\n\n/);
        expect(t, where).not.toMatch(/[ \t]+\n/);
        expect(t === '' || t.endsWith('\n'), where).toBe(true); // empty __init__.py files are fine
        expect(t.endsWith('\n\n'), where).toBe(false);
      }
    }
  });
});

describe('fastapi stack: content', () => {
  it('requirements: exact pins that follow the database and extras; dev = -r requirements.txt + tools', () => {
    const none = text('none', [], 'requirements.txt');
    expect(none).not.toMatch(/sqlalchemy|alembic|asyncpg|aiosqlite|pyjwt/);
    expect(none).toMatch(/^fastapi==\d+\.\d+\.\d+$/m);
    expect(none).not.toContain('mypy');
    const dev = text('none', [], 'requirements-dev.txt');
    expect(dev.split('\n').filter((l) => l && !l.startsWith('#'))).toEqual([
      '-r requirements.txt',
      expect.stringMatching(/^mypy==/),
      expect.stringMatching(/^pip-audit==/),
      expect.stringMatching(/^pytest==/),
      expect.stringMatching(/^ruff==/),
    ]);

    const pg = text('postgres', ['example', 'auth'], 'requirements.txt');
    expect(pg).toMatch(/^asyncpg==/m);
    expect(pg).not.toContain('aiosqlite');
    expect(pg).toMatch(/^pwdlib\[argon2\]==/m);
    // every requirement line is pinned with ==
    for (const line of pg.split('\n').filter((l) => l && !l.startsWith('#'))) expect(line).toMatch(/^[a-z][\w.[\]-]*==\d[\w.]*$/);

    const sq = text('sqlite', ['example'], 'requirements.txt');
    expect(sq).toMatch(/^aiosqlite==/m);
    expect(sq).not.toMatch(/asyncpg|pyjwt/);
    expect(fastapiDependencies(ctxOf('sqlite', ['example']))).toEqual([...fastapiDependencies(ctxOf('sqlite', ['example']))].sort());
  });

  it('tool config lives in ruff.toml, mypy.ini and pytest.ini (no pyproject.toml, no uv anywhere)', () => {
    const ruff = text('postgres', ['example', 'auth'], 'ruff.toml');
    expect(ruff).toContain('extend-exclude = ["alembic/versions"]');
    expect(ruff).toContain('[lint.per-file-ignores]');
    expect(ruff).toContain('ignore = ["FAST003"]');
    expect(text('none', [], 'ruff.toml')).not.toMatch(/alembic|FAST003/);
    expect(text('postgres', [], 'mypy.ini')).toContain('exclude = ^alembic/versions/');
    expect(text('none', [], 'mypy.ini')).toBe('[mypy]\npython_version = 3.12\nstrict = True\nplugins = pydantic.mypy\n');
    expect(text('none', [], 'pytest.ini')).toContain('filterwarnings = error');
    const all = files('postgres', ['example', 'auth', 'ratelimit', 'docker', 'ci']);
    expect(all.has('pyproject.toml')).toBe(false);
    for (const [path, file] of all) expect(String(file.data), path).not.toMatch(/\buv (sync|run|add|export)|uv\.lock|uvx|setup-uv|pyproject/);
  });

  it('README: venv + pip setup, and the Alembic commands as .venv/bin lines (no package.json alone)', () => {
    const readme = text('postgres', ['example'], 'README.md');
    expect(readme).toContain('python3.12 -m venv .venv\n.venv/bin/python -m pip install -r requirements-dev.txt');
    for (const line of [
      '.venv/bin/alembic revision --autogenerate -m "add tags"',
      '.venv/bin/alembic upgrade head',
      '.venv/bin/alembic upgrade head --sql',
      '.venv/bin/alembic check',
      '.venv/bin/alembic downgrade -1',
    ]) {
      expect(readme).toContain(line);
    }
    expect(readme).not.toContain('npm run');
    expect(files('postgres', ['example']).has('package.json')).toBe(false);
    // Offline mode prints every migration, not only the pending ones: the README says so and shows the delta form
    expect(readme).toMatch(/--sql +# print the SQL of every migration \(from an empty database\) instead of running it/);
    expect(readme).not.toContain('pending migrations instead');
    expect(readme).toContain('.venv/bin/alembic upgrade <that revision>:head --sql');
    // Standalone: its own Compose file and workflow
    const extras = text('postgres', ['docker', 'ci'], 'README.md');
    expect(extras).toContain('PostgreSQL + the API on http://localhost:8000');
    expect(extras).toContain('`.github/workflows/ci.yml` runs on every push');
  });

  it('the initial migration matches the models: owner only with auth, dialect-specific defaults', () => {
    const pgOwned = text('postgres', ['example', 'auth'], 'alembic/versions/0001_initial_schema.py');
    expect(pgOwned).toContain('"""create users and projects');
    expect(pgOwned).toContain('sa.text("now()")');
    expect(pgOwned).toContain('op.create_index(op.f("ix_projects_owner_id")');

    const sqOwned = text('sqlite', ['example', 'auth'], 'alembic/versions/0001_initial_schema.py');
    expect(sqOwned).toContain('(CURRENT_TIMESTAMP)');
    expect(sqOwned).toContain('batch_op.create_index');

    const sqPlain = text('sqlite', ['example'], 'alembic/versions/0001_initial_schema.py');
    expect(sqPlain).toContain('"""create projects');
    expect(sqPlain).not.toContain('owner_id');
    expect(sqPlain).toContain('uq_projects_name');

    expect(text('postgres', ['auth'], 'alembic/versions/0001_initial_schema.py')).not.toContain('"projects"');
  });

  it('.env has a random SECRET_KEY, .env.example a placeholder; DATABASE_URL defaults per database', () => {
    const env = text('postgres', ['auth'], '.env');
    const example = text('postgres', ['auth'], '.env.example');
    expect(env).toMatch(/^SECRET_KEY=[\w-]{64}$/m);
    expect(example).toContain('SECRET_KEY=change-me');
    expect(env).toContain('DATABASE_URL=postgresql+asyncpg://postgres:postgres@localhost:5432/api');
    expect(text('sqlite', [], '.env')).toContain('DATABASE_URL=sqlite+aiosqlite:///./dev.db');
    expect(text('none', [], '.env')).not.toContain('DATABASE_URL');
    expect(text('none', [], '.env')).not.toContain('SECRET_KEY');
  });

  it('example without auth: projects are not owner-scoped', () => {
    expect(text('postgres', ['example'], 'app/routers/projects.py')).toContain('ExistingProject');
    expect(text('postgres', ['example'], 'app/routers/projects.py')).not.toContain('CurrentUser');
    expect(text('postgres', ['example', 'auth'], 'app/routers/projects.py')).toContain('OwnedProject');
  });

  it('docker + ci follow the database', () => {
    expect(text('postgres', ['docker'], 'docker-compose.yml')).toContain('image: postgres:');
    expect(text('sqlite', ['docker'], 'docker-compose.yml')).toContain('/app/data/app.db');
    expect(text('none', ['docker'], 'Dockerfile')).not.toContain('alembic');
    const ci = text('postgres', ['ci', 'auth'], '.github/workflows/ci.yml');
    expect(ci).toContain('services:');
    expect(ci).toContain('alembic check');
    expect(ci).toMatch(/actions\/setup-python@v\d+/);
    expect(ci).toContain('python -m pip install -r requirements-dev.txt');
    expect(ci).toContain('pip-audit -r requirements.txt');
    expect(text('none', ['docker'], 'Dockerfile')).toContain('pip install --no-cache-dir --disable-pip-version-check -r requirements.txt');
    expect(text('none', ['ci'], '.github/workflows/ci.yml')).not.toMatch(/alembic|services:|env:/);
  });
});

describe('fastapi stack: steps', () => {
  it('install: a venv with the detected python, then pip install -r requirements-dev.txt', () => {
    const steps = fastapi.install(ctxOf('sqlite', ['example'], { bin: 'python3.13' }));
    expect(steps.map(formatCommand)).toEqual([
      'python3.13 -m venv .venv',
      '.venv/bin/python -m pip install --quiet --disable-pip-version-check -r requirements-dev.txt',
    ]);
    // In a monorepo each hint is a subshell, so a list of them pastes from the root one after another.
    expect(formatCommand({ ...steps[1]!, cwd: 'api' })).toBe('(cd api && .venv/bin/python -m pip install --quiet --disable-pip-version-check -r requirements-dev.txt)');
  });

  it('checks: ruff, format, mypy, pytest, then migrations (only with a database); DATABASE_URL passed through', () => {
    const url = 'postgresql://user@localhost:5433/forge_mx_x';
    const steps = fastapi.checks(ctxOf('postgres', ['example']), { databaseUrl: url });
    expect(steps.map((s) => `${s.cmd} ${s.args.join(' ')}`)).toEqual([
      '.venv/bin/ruff check .',
      '.venv/bin/ruff format --check .',
      '.venv/bin/mypy app tests',
      '.venv/bin/pytest -q',
      '.venv/bin/alembic upgrade head',
      '.venv/bin/alembic check',
      '.venv/bin/alembic upgrade head --sql',
    ]);
    expect(steps.filter((s) => s.env?.DATABASE_URL === url).map((s) => s.args[0])).toEqual(['-q', 'upgrade', 'check', 'upgrade']);
    expect(fastapi.checks(ctxOf('none', []), { databaseUrl: '' }).map((s) => s.cmd)).not.toContain('.venv/bin/alembic');
    expect(fastapi.checks(ctxOf('sqlite', []), { databaseUrl: '' }).every((s) => !s.env)).toBe(true);
  });

  it('post: SQLite is migrated right away, Postgres is not (the server may not run yet)', () => {
    expect(fastapi.post(ctxOf('sqlite', [])).map((s) => s.args.join(' '))).toEqual(['upgrade head']);
    expect(fastapi.post(ctxOf('postgres', []))).toEqual([]);
    expect(fastapi.post(ctxOf('none', []))).toEqual([]);
  });

  it('migrationDate is Alembic-shaped', () => {
    expect(migrationDate(new Date(2026, 11, 3, 9, 5, 7))).toBe('2026-12-03 09:05:07');
  });
});

describe('fastapi stack: monorepo role', () => {
  it("role 'api': package.json with the venv postinstall and the db:* scripts, root-only files left out", () => {
    const p = buildPlan(
      resolveAnswers({ name: 'shop', kind: 'fullstack', front: 'vite', back: 'fastapi', db: 'postgres', backExtras: ['example', 'docker', 'ci'] }, { cwd: '/w' }),
      { python: pip },
    );
    const app = p.apps.find((a) => a.stack.id === 'fastapi')!;
    expect(app.ctx.role).toBe('api');
    const out = renderLayers({ layers: fastapi.layers(app.ctx), data: appData(app), slug: 'shop', skip: isRootOnly });
    const names = [...out.keys()];
    expect(names).toContain('package.json');
    expect(names).toContain('scripts/venv.mjs');
    expect(names).toContain('Dockerfile');
    expect(names).not.toContain('.gitignore');
    expect(names).not.toContain('docker-compose.yml');
    expect(names.some((n) => n.startsWith('.github/'))).toBe(false);
    const pkg = JSON.parse(String(out.get('package.json')!.data));
    expect(pkg.name).toBe('@shop/api');
    expect(pkg.scripts.postinstall).toBe('node scripts/venv.mjs');
    expect(pkg.scripts.dev).toBe('.venv/bin/uvicorn app.main:app --reload --port 8000');
    expect(Object.fromEntries(Object.entries(pkg.scripts).filter(([k]) => k.startsWith('db:')))).toEqual({
      'db:migration': '.venv/bin/alembic revision --autogenerate -m',
      'db:migrate': '.venv/bin/alembic upgrade head',
      'db:deploy': '.venv/bin/alembic upgrade head',
      'db:sql': '.venv/bin/alembic upgrade head --sql',
      'db:drift': '.venv/bin/alembic check',
      'db:rollback': '.venv/bin/alembic downgrade -1',
    });
    expect(out.has('pyproject.toml')).toBe(false);
    const readme = String(out.get('README.md')!.data);
    expect(readme).toContain('npm run db:migration -- "add tags"');
    expect(readme).toContain('scripts/venv.mjs');
    // Docker and CI live at the workspace root: the README points there, not to files in this folder
    expect(readme).toContain('docker compose up --build                # at the workspace root: PostgreSQL, this API and the web app');
    expect(readme).toContain('There is no Compose file in this folder');
    expect(readme).not.toContain('PostgreSQL + the API on');
    expect(readme).toContain("The workspace's `.github/workflows/ci.yml` (at the root)");
    expect(readme).toContain('`npm ci` (its `postinstall` here makes `.venv`');
    expect(readme).toContain("this app's `db:deploy` and `db:drift`");
    expect(readme).not.toContain('`pip install -r requirements-dev.txt`,\nruff');
    expect(readme).toContain('macOS, Linux or WSL');
    // The root install runs the postinstall: no install step of its own
    expect(fastapi.install(app.ctx)).toEqual([]);
    expect(fastapi.nextSteps(app.ctx)[0]).toBe('cd apps/api');
  });
});
