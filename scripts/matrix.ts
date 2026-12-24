/**
 * The matrix (docs/DESIGN.md §5): generate each combination with the BUILT CLI into a fresh temp dir,
 * install it, then run every check step of every app. One combination at a time (so never more than one
 * Next.js build at once).
 *
 *   npm run matrix                       every combination
 *   npm run matrix -- vite               combinations whose id contains "vite" (several filters = OR)
 *   npm run matrix -- vite '!folders'    ... minus those whose id contains "folders"
 *   npm run matrix -- vite-all --keep    keep the generated projects (and databases) for debugging
 *   npm run matrix -- --list             print the combinations and exit
 *
 * Postgres combinations use the local Homebrew Postgres (PGHOST/PGPORT/PGUSER, default localhost:5433,
 * role `user`, no password): one database per combination, `forge_mx_<combo>`, dropped afterwards.
 * Stack checks receive its URL as `databaseUrl` (postgresql://user@localhost:5433/forge_mx_<combo>); SQLite
 * and no-database combinations get '' and use the app's own default.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveAnswers } from '../src/answers';
import { formatMs, runStep, tail } from '../src/engine/exec';
import { parseFlags } from '../src/flags';
import { buildPlan, checkSteps, renderPlan } from '../src/plan';
import { NotBuiltError } from '../src/stacks/types';

type Combo = { id: string; args: string[] };

const BACKS = ['nest', 'express', 'fastapi', 'go'] as const;
const FRONTS = ['next', 'vite'] as const;
const DB_ID = { postgres: 'pg', sqlite: 'sqlite', none: 'nodb' } as const;
/** The `-auth` rows: auth plus the Docker and CI extras, which the defaults (example, ratelimit, auth) leave out. */
const DOCKER_CI = 'example,docker,ci';

/** Every combination, in one place. Ids are lowercase slugs (also the project folder: mx-<id>). */
export const COMBOS: Combo[] = [
  // Each backend × {postgres, sqlite, none} with the default extras (example, ratelimit, auth; none of them
  // a database extra with --db none), and with auth + Docker + CI.
  ...BACKS.flatMap((back) => [
    ...(['postgres', 'sqlite', 'none'] as const).map((db) => ({
      id: `${back}-${DB_ID[db]}`,
      args: ['--kind', 'backend', '--back', back, '--db', db],
    })),
    ...(['postgres', 'sqlite'] as const).map((db) => ({
      id: `${back}-${DB_ID[db]}-auth`,
      args: ['--kind', 'backend', '--back', back, '--db', db, '--back-extras', `${DOCKER_CI},auth`],
    })),
  ]),
  // Each front alone with all extras and with none.
  ...FRONTS.flatMap((front) => [
    { id: `${front}-all`, args: ['--kind', 'frontend', '--front', front, '--front-extras', 'query,shadcn,forms,icons'] },
    { id: `${front}-none`, args: ['--kind', 'frontend', '--front', front, '--front-extras', 'none'] },
  ]),
  // Mixed extras with pnpm: forms without shadcn, icons without shadcn.
  { id: 'vite-mixed-pnpm', args: ['--kind', 'frontend', '--front', 'vite', '--front-extras', 'query,forms,icons', '--pm', 'pnpm'] },
  // Next.js front with pnpm: plain forms (inline, no dialog) + icons, no query, no shadcn.
  { id: 'next-mixed-pnpm', args: ['--kind', 'frontend', '--front', 'next', '--front-extras', 'forms,icons', '--pm', 'pnpm'] },
  // NestJS: every extra; no extra at all (empty schema); rate limiting without a database; SQLite with pnpm.
  { id: 'nest-pg-all', args: ['--kind', 'backend', '--back', 'nest', '--db', 'postgres', '--back-extras', 'example,auth,docker,ci,ratelimit'] },
  { id: 'nest-pg-min', args: ['--kind', 'backend', '--back', 'nest', '--db', 'postgres', '--back-extras', 'none'] },
  { id: 'nest-nodb-ratelimit', args: ['--kind', 'backend', '--back', 'nest', '--db', 'none', '--back-extras', 'docker,ci,ratelimit'] },
  {
    id: 'nest-sqlite-all-pnpm',
    args: ['--kind', 'backend', '--back', 'nest', '--db', 'sqlite', '--back-extras', 'example,auth,docker,ci,ratelimit', '--pm', 'pnpm'],
  },
  // Express: every extra; no extra at all (empty schema); rate limiting without a database; SQLite with pnpm.
  { id: 'express-pg-all', args: ['--kind', 'backend', '--back', 'express', '--db', 'postgres', '--back-extras', 'example,auth,docker,ci,ratelimit'] },
  { id: 'express-pg-min', args: ['--kind', 'backend', '--back', 'express', '--db', 'postgres', '--back-extras', 'none'] },
  { id: 'express-nodb-ratelimit', args: ['--kind', 'backend', '--back', 'express', '--db', 'none', '--back-extras', 'docker,ci,ratelimit'] },
  {
    id: 'express-sqlite-all-pnpm',
    args: ['--kind', 'backend', '--back', 'express', '--db', 'sqlite', '--back-extras', 'example,auth,docker,ci,ratelimit', '--pm', 'pnpm'],
  },
  // FastAPI: auth + rate limiting without the example (users-only migration); a database with no model (no
  // migration shipped); rate limiting without a database; every extra on SQLite.
  { id: 'fastapi-pg-auth-ratelimit', args: ['--kind', 'backend', '--back', 'fastapi', '--db', 'postgres', '--back-extras', 'auth,ratelimit'] },
  { id: 'fastapi-sqlite-min', args: ['--kind', 'backend', '--back', 'fastapi', '--db', 'sqlite', '--back-extras', 'none'] },
  { id: 'fastapi-nodb-ratelimit', args: ['--kind', 'backend', '--back', 'fastapi', '--db', 'none', '--back-extras', 'docker,ci,ratelimit'] },
  {
    id: 'fastapi-sqlite-all',
    args: ['--kind', 'backend', '--back', 'fastapi', '--db', 'sqlite', '--back-extras', 'example,auth,docker,ci,ratelimit'],
  },
  // Go: each table set the defaults and the -auth rows leave out, on both databases; rate limiting without a
  // database; every extra on SQLite.
  { id: 'go-pg-auth-ratelimit', args: ['--kind', 'backend', '--back', 'go', '--db', 'postgres', '--back-extras', 'auth,ratelimit'] },
  { id: 'go-pg-example', args: ['--kind', 'backend', '--back', 'go', '--db', 'postgres', '--back-extras', 'example'] },
  { id: 'go-pg-min', args: ['--kind', 'backend', '--back', 'go', '--db', 'postgres', '--back-extras', 'none'] },
  { id: 'go-sqlite-authonly', args: ['--kind', 'backend', '--back', 'go', '--db', 'sqlite', '--back-extras', 'auth'] },
  { id: 'go-sqlite-example', args: ['--kind', 'backend', '--back', 'go', '--db', 'sqlite', '--back-extras', 'example,docker,ci'] },
  { id: 'go-sqlite-min', args: ['--kind', 'backend', '--back', 'go', '--db', 'sqlite', '--back-extras', 'none'] },
  { id: 'go-nodb-ratelimit', args: ['--kind', 'backend', '--back', 'go', '--db', 'none', '--back-extras', 'docker,ci,ratelimit'] },
  // Next.js full stack × {postgres, sqlite}, with and without auth.
  ...(['postgres', 'sqlite'] as const).flatMap((db) => [
    { id: `nextfs-${DB_ID[db]}`, args: ['--kind', 'fullstack', '--front', 'next', '--back', 'next', '--db', db] },
    {
      id: `nextfs-${DB_ID[db]}-auth`,
      args: ['--kind', 'fullstack', '--front', 'next', '--back', 'next', '--db', db, '--back-extras', `${DOCKER_CI},auth`],
    },
  ]),
  // Next.js full stack: no database and no extras at all; plain UI (no query, no shadcn) with forms + icons,
  // auth + example + rate limiting on SQLite with pnpm (native build approval); no front extras on Postgres.
  { id: 'nextfs-nodb-bare', args: ['--kind', 'fullstack', '--front', 'next', '--back', 'next', '--db', 'none', '--back-extras', 'none', '--front-extras', 'none'] },
  {
    id: 'nextfs-sqlite-mixed-pnpm',
    args: ['--kind', 'fullstack', '--front', 'next', '--back', 'next', '--db', 'sqlite', '--back-extras', 'example,auth,ratelimit,docker,ci', '--front-extras', 'forms,icons', '--pm', 'pnpm'],
  },
  // Rate limiting alone (route() + env.ts on a database without models), and with the example but no auth.
  { id: 'nextfs-pg-ratelimit', args: ['--kind', 'fullstack', '--front', 'next', '--back', 'next', '--db', 'postgres', '--back-extras', 'ratelimit'] },
  {
    id: 'nextfs-sqlite-example-ratelimit',
    args: ['--kind', 'fullstack', '--front', 'next', '--back', 'next', '--db', 'sqlite', '--back-extras', 'example,ratelimit', '--front-extras', 'none'],
  },
  {
    id: 'nextfs-pg-plain',
    args: ['--kind', 'fullstack', '--front', 'next', '--back', 'next', '--db', 'postgres', '--back-extras', 'example,auth,ratelimit', '--front-extras', 'none'],
  },
  // Front + back pairs beyond the defaults: SQLite with no front extras (plain forms, the session store without
  // TanStack Query); pnpm workspace with SQLite (merged build approvals); auth without the example (dashboard)
  // with pnpm; no database at all (the web app stays the standalone one, no router).
  {
    id: 'vite-fastapi-sqlite-plain',
    args: ['--kind', 'fullstack', '--front', 'vite', '--back', 'fastapi', '--db', 'sqlite', '--back-extras', 'example,auth', '--front-extras', 'none'],
  },
  // FastAPI in a pnpm Turborepo: the root pnpm install runs apps/api's postinstall (.venv + pip).
  {
    id: 'vite-fastapi-sqlite-pnpm',
    args: ['--kind', 'fullstack', '--front', 'vite', '--back', 'fastapi', '--db', 'sqlite', '--back-extras', 'example,docker,ci', '--front-extras', 'query,icons', '--pm', 'pnpm'],
  },
  // Go in a pnpm Turborepo on SQLite, no query / shadcn; auth without the example (dashboard).
  {
    id: 'vite-go-sqlite-pnpm',
    args: ['--kind', 'fullstack', '--front', 'vite', '--back', 'go', '--db', 'sqlite', '--back-extras', 'example,auth,docker,ci', '--front-extras', 'forms,icons', '--pm', 'pnpm'],
  },
  {
    id: 'next-go-sqlite-authonly',
    args: ['--kind', 'fullstack', '--front', 'next', '--back', 'go', '--db', 'sqlite', '--back-extras', 'auth,ci', '--front-extras', 'none'],
  },
  {
    id: 'next-express-sqlite-pnpm',
    args: ['--kind', 'fullstack', '--front', 'next', '--back', 'express', '--db', 'sqlite', '--back-extras', 'example,auth,docker,ci', '--front-extras', 'forms,icons', '--pm', 'pnpm'],
  },
  {
    id: 'vite-nest-pg-authonly-pnpm',
    args: ['--kind', 'fullstack', '--front', 'vite', '--back', 'nest', '--db', 'postgres', '--back-extras', 'auth,ci', '--front-extras', 'query,shadcn', '--pm', 'pnpm'],
  },
  {
    id: 'next-nest-nodb',
    args: ['--kind', 'fullstack', '--front', 'next', '--back', 'nest', '--db', 'none', '--back-extras', 'ratelimit', '--front-extras', 'none'],
  },
  // Every front × back pair with postgres and the default extras, plus each pair with auth + Docker + CI.
  ...FRONTS.flatMap((front) =>
    BACKS.flatMap((back) => [
      { id: `${front}-${back}-pg`, args: ['--kind', 'fullstack', '--front', front, '--back', back, '--db', 'postgres'] },
      {
        id: `${front}-${back}-pg-auth`,
        args: ['--kind', 'fullstack', '--front', front, '--back', back, '--db', 'postgres', '--back-extras', `${DOCKER_CI},auth`],
      },
    ]),
  ),
  // The folders layout (web/ + api/, each installed and checked inside its own folder): every pair with
  // postgres and the default extras; FastAPI + Vite on SQLite with auth; Nest + Next with auth (contracts
  // copied, Better Auth screens); one pnpm pair (each folder its own pnpm-workspace.yaml and lockfile).
  ...FRONTS.flatMap((front) =>
    BACKS.map((back) => ({
      id: `folders-${front}-${back}-pg`,
      args: ['--kind', 'fullstack', '--front', front, '--back', back, '--layout', 'folders', '--db', 'postgres'],
    })),
  ),
  {
    id: 'folders-vite-fastapi-sqlite-auth',
    args: ['--kind', 'fullstack', '--front', 'vite', '--back', 'fastapi', '--layout', 'folders', '--db', 'sqlite', '--back-extras', `${DOCKER_CI},auth`],
  },
  {
    id: 'folders-next-nest-pg-auth',
    args: ['--kind', 'fullstack', '--front', 'next', '--back', 'nest', '--layout', 'folders', '--db', 'postgres', '--back-extras', `${DOCKER_CI},auth`],
  },
  {
    id: 'folders-vite-express-sqlite-auth-pnpm',
    args: ['--kind', 'fullstack', '--front', 'vite', '--back', 'express', '--layout', 'folders', '--db', 'sqlite', '--back-extras', `${DOCKER_CI},auth`, '--front-extras', 'forms,icons', '--pm', 'pnpm'],
  },
];

type Row = { id: string; status: 'pass' | 'FAIL' | 'not built'; passed: number; total: number; ms: number; note: string };

const PG = {
  host: process.env.PGHOST ?? 'localhost',
  port: process.env.PGPORT ?? '5433',
  user: process.env.PGUSER ?? 'user',
};
const pgArgs = ['-h', PG.host, '-p', PG.port, '-U', PG.user];
const STEP_TIMEOUT = 15 * 60_000;

function pg(cmd: 'createdb' | 'dropdb', db: string): void {
  const args = cmd === 'dropdb' ? [...pgArgs, '--if-exists', db] : [...pgArgs, db];
  const r = spawnSync(cmd, args, { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`${cmd} ${db} failed: ${r.stderr || r.error?.message}`);
}

async function main(): Promise<number> {
  const argv = process.argv.slice(2);
  const keep = argv.includes('--keep');
  const list = argv.includes('--list');
  const filters = argv.filter((a) => !a.startsWith('--') && !a.startsWith('!'));
  const excludes = argv.filter((a) => a.startsWith('!')).map((a) => a.slice(1));
  const combos = COMBOS.filter(
    (c) => (!filters.length || filters.some((f) => c.id.includes(f))) && !excludes.some((x) => c.id.includes(x)),
  );
  if (list) {
    for (const c of combos) console.log(`${c.id.padEnd(26)} forge mx-${c.id} ${c.args.join(' ')}`);
    return 0;
  }
  if (!combos.length) {
    console.error(`No combination matches ${filters.join(', ')}. Run with --list to see them.`);
    return 1;
  }

  const forgeRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
  const cli = join(forgeRoot, 'dist', 'cli.mjs');
  const runRoot = join(tmpdir(), 'forge-matrix', new Date().toISOString().replace(/[:.]/g, '-'));
  mkdirSync(runRoot, { recursive: true });
  console.log(`forge matrix: ${combos.length} combination(s) in ${runRoot}\n`);

  return (await runAll(combos, { cli, runRoot, keep })) ? 0 : 1;
}

async function runAll(combos: Combo[], opts: { cli: string; runRoot: string; keep: boolean }): Promise<boolean> {
  const rows: Row[] = [];
  for (const combo of combos) {
    const row = await runCombo(combo, opts);
    rows.push(row);
    console.log(`${row.status === 'pass' ? '✔' : row.status === 'FAIL' ? '✘' : '·'} ${combo.id}: ${row.status} ${row.passed}/${row.total} (${formatMs(row.ms)})${row.note ? ` ${row.note}` : ''}\n`);
  }
  const width = Math.max(5, ...rows.map((r) => r.id.length));
  console.log(`${'combo'.padEnd(width)}  result      steps   time`);
  for (const r of rows) {
    const steps = r.status === 'not built' ? '-' : `${r.passed}/${r.total}`;
    console.log(`${r.id.padEnd(width)}  ${r.status.padEnd(10)}  ${steps.padEnd(6)}  ${r.status === 'not built' ? '-' : formatMs(r.ms)}`);
  }
  const failed = rows.filter((r) => r.status === 'FAIL').length;
  const skipped = rows.filter((r) => r.status === 'not built').length;
  console.log(`\n${rows.length - failed - skipped} passed, ${failed} failed, ${skipped} not built`);
  if (opts.keep) console.log(`Kept: ${opts.runRoot}`);
  else rmSync(opts.runRoot, { recursive: true, force: true });
  return failed === 0;
}

async function runCombo(combo: Combo, opts: { cli: string; runRoot: string; keep: boolean }): Promise<Row> {
  const started = Date.now();
  const name = `mx-${combo.id}`;
  const flags = parseFlags([name, ...combo.args]);
  const answers = resolveAnswers(flags.partial, { cwd: opts.runRoot });
  const row = (status: Row['status'], passed: number, total: number, note = ''): Row => ({
    id: combo.id,
    status,
    passed,
    total,
    ms: Date.now() - started,
    note,
  });

  // Not built yet (stack or monorepo still a placeholder)? Skip without running anything.
  let plan;
  try {
    plan = buildPlan(answers);
    renderPlan(plan);
  } catch (error) {
    if (error instanceof NotBuiltError) return row('not built', 0, 0, `(${error.message})`);
    throw error;
  }

  const db = answers.db === 'postgres' ? `forge_mx_${combo.id.replace(/[^a-z0-9]/g, '_')}` : null;
  const databaseUrl = db ? `postgresql://${PG.user}@${PG.host}:${PG.port}/${db}` : '';
  const steps = checkSteps(plan, { databaseUrl });
  const total = steps.length + 1; // + generate/install
  try {
    if (db) {
      pg('dropdb', db);
      pg('dropdb', `${db}_test`); // test suites may create <db>_test next to it (the FastAPI conftest does)
      pg('createdb', db);
    }
    const env = { ...process.env, npm_config_user_agent: '', CI: '1' };
    const gen = spawnSync('node', [opts.cli, name, '--yes', '--no-git', ...combo.args], {
      cwd: opts.runRoot,
      env,
      encoding: 'utf8',
      timeout: STEP_TIMEOUT,
      maxBuffer: 64 * 1024 * 1024,
    });
    if (gen.status !== 0) {
      console.log(tail(`${gen.stdout}${gen.stderr}`, 80));
      return row('FAIL', 0, total, '(generate + install failed)');
    }
    let passed = 1;
    for (const step of steps) {
      const result = await runStep(step, plan.root, { timeoutMs: STEP_TIMEOUT });
      if (!result.ok) {
        console.log(`--- ${step.title} (${step.cwd}: ${step.cmd} ${step.args.join(' ')}) failed:\n${tail(result.output, 80)}`);
        return row('FAIL', passed, total, `(${step.title})`);
      }
      console.log(`  ✓ ${step.title}${step.cwd !== '.' ? ` [${step.cwd}]` : ''} (${formatMs(result.ms)})`);
      passed++;
    }
    return row('pass', passed, total);
  } finally {
    if (!opts.keep) {
      rmSync(plan.root, { recursive: true, force: true });
      if (db) {
        try {
          pg('dropdb', db);
          pg('dropdb', `${db}_test`);
        } catch (error) {
          console.log(`  (could not drop ${db}: ${(error as Error).message})`);
        }
      }
    }
  }
}

process.exitCode = await main();
