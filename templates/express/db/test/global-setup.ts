import { execFileSync } from 'node:child_process';

/** Applies the migrations to the E2E database before the suites run (nothing to do without E2E_DATABASE_URL). */
export default function setup() {
  const url = process.env['E2E_DATABASE_URL'];
  if (!url) return;
  // On failure the error carries prisma's output
  execFileSync('npx', ['--no-install', 'prisma', 'migrate', 'deploy'], {
    stdio: 'pipe',
    env: { ...process.env, DATABASE_URL: url },
  });
}
