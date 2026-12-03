// Creates .venv with Python 3.12+ and installs requirements-dev.txt into it. It is this package's
// postinstall, so `npm install` / `pnpm install` at the workspace root sets up the API too.
// Safe to run again: it reuses .venv and skips pip when the requirements files have not changed.
// PYTHON=/path/to/python picks the interpreter; otherwise the first python3.x >= 3.12 on PATH.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MIN = [3, 12];
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const windows = process.platform === 'win32';
const venv = join(root, '.venv');
const venvPython = join(venv, windows ? 'Scripts' : 'bin', windows ? 'python.exe' : 'python');
const stamp = join(venv, '.requirements.sha256');

/** "3.12.16" when `cmd` is a Python >= 3.12, else null. */
function pythonVersion(cmd, args = []) {
  const r = spawnSync(cmd, [...args, '-c', 'import sys; print("%d.%d.%d" % sys.version_info[:3])'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  if (r.status !== 0) return null;
  const version = r.stdout.trim();
  const [major, minor] = version.split('.').map(Number);
  return major > MIN[0] || (major === MIN[0] && minor >= MIN[1]) ? version : null;
}

function findPython() {
  if (process.env.PYTHON) {
    if (pythonVersion(process.env.PYTHON)) return [process.env.PYTHON, []];
    fail(`PYTHON=${process.env.PYTHON} is not Python ${MIN.join('.')} or newer.`);
  }
  const candidates = ['python3.14', 'python3.13', 'python3.12', 'python3', 'python'].map((cmd) => [cmd, []]);
  if (windows) candidates.push(['py', ['-3']]);
  return candidates.find(([cmd, args]) => pythonVersion(cmd, args)) ?? null;
}

function run(cmd, args) {
  const r = spawnSync(cmd, args, { cwd: root, stdio: 'inherit' });
  if (r.status !== 0) fail(`${[cmd, ...args].join(' ')} failed (exit ${r.status ?? r.signal}).`);
}

function fail(message) {
  console.error(`\n[api] ${message}\nSet up the API by hand: see its README ("Setup").\n`);
  process.exit(1);
}

if (!pythonVersion(venvPython)) {
  const python = findPython();
  if (!python) fail(`Python ${MIN.join('.')} or newer was not found on PATH (or set PYTHON=/path/to/python).`);
  rmSync(venv, { recursive: true, force: true }); // a broken or too old .venv
  console.log(`[api] Creating .venv with ${python[0]}`);
  run(python[0], [...python[1], '-m', 'venv', venv]);
}

const hash = createHash('sha256');
for (const file of ['requirements.txt', 'requirements-dev.txt']) hash.update(readFileSync(join(root, file)));
const digest = hash.digest('hex');
if (existsSync(stamp) && readFileSync(stamp, 'utf8').trim() === digest) {
  console.log('[api] .venv is up to date');
} else {
  console.log('[api] Installing requirements-dev.txt into .venv');
  run(venvPython, ['-m', 'pip', 'install', '--disable-pip-version-check', '--quiet', '-r', 'requirements-dev.txt']);
  writeFileSync(stamp, `${digest}\n`);
}
