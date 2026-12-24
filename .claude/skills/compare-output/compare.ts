/**
 * What changes in generated projects between a git ref and the working tree. See SKILL.md.
 * Usage (from the repo root): npx tsx .claude/skills/compare-output/compare.ts [ref] [row filter]
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [ref = 'HEAD', filter = ''] = process.argv.slice(2);
const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const work = mkdtempSync(join(tmpdir(), 'forge-compare-'));
const MAX_LINES = 200;

type Forge = { render: (name: string, args: string[]) => Map<string, string> };

async function load(dir: string): Promise<Forge> {
  const from = (file: string) => import(pathToFileURL(join(dir, 'src', file)).href);
  const [{ parseFlags }, { resolveAnswers }, { buildPlan, renderPlan }] = await Promise.all([from('flags.ts'), from('answers.ts'), from('plan.ts')]);
  return {
    render(name, args) {
      const answers = resolveAnswers(parseFlags([name, ...args]).partial, { cwd: '/w' });
      const plan = buildPlan(answers, { python: { bin: 'python3.12' }, pmVersion: '11.8.0' });
      const files = new Map<string, string>();
      for (const [path, file] of renderPlan(plan) as Map<string, { data: string | Uint8Array }>) {
        let text = Buffer.from(file.data as string).toString('latin1');
        if (/(^|\/)\.env$/.test(path)) text = text.replace(/^(\w*SECRET\w*)=.+$/gm, '$1=<secret>');
        files.set(path, text.replace(/^Create Date: .+$/gm, 'Create Date: <date>'));
      }
      return files;
    },
  };
}

/** Removed and added lines between two texts. */
function changedLines(before: string, after: string): string[] {
  writeFileSync(join(work, 'a'), before, 'latin1');
  writeFileSync(join(work, 'b'), after, 'latin1');
  const r = spawnSync('git', ['diff', '--no-index', '--no-color', '--text', '-U0', 'a', 'b'], { cwd: work, encoding: 'utf8', maxBuffer: 1 << 28 });
  const body = r.stdout.split('\n');
  const start = body.findIndex((l) => l.startsWith('@@'));
  return start < 0 ? [] : body.slice(start).filter((l) => /^[+-]/.test(l));
}

try {
  const old = join(work, 'old');
  mkdirSync(old);
  const archive = execFileSync('git', ['archive', ref, 'src', 'templates', 'package.json', 'tsconfig.json'], { cwd: root, maxBuffer: 1 << 28 });
  execFileSync('tar', ['-x', '-C', old], { input: archive });
  symlinkSync(join(root, 'node_modules'), join(old, 'node_modules'));
  const before = await load(old);
  const after = await load(root);

  const list = execFileSync(join(root, 'node_modules/.bin/tsx'), ['scripts/matrix.ts', '--list'], { cwd: root, encoding: 'utf8' });
  const rows = list.trim().split('\n').map((l) => l.trim().split(/\s+/)).filter(([id]) => id!.includes(filter));
  if (!rows.length) throw new Error(`No matrix row contains "${filter}".`);

  const changes = new Map<string, string[]>(); // "path\nline" → rows
  const note = (key: string, id: string) => changes.set(key, [...(changes.get(key) ?? []), id]);
  const added: string[] = [];
  const same: string[] = [];
  let files = 0;
  for (const [id, , name, ...args] of rows as [string, string, string, ...string[]][]) {
    const now = after.render(name, args); // a failure here is a bug in the working tree: let it stop the run
    let then: Map<string, string>;
    try {
      then = before.render(name, args);
    } catch {
      added.push(id);
      continue;
    }
    let equal = true;
    for (const path of new Set([...then.keys(), ...now.keys()])) {
      files++;
      const [a, b] = [then.get(path), now.get(path)];
      if (a === b) continue;
      equal = false;
      if (a === undefined) note(`${path}\n(new file)`, id);
      else if (b === undefined) note(`${path}\n(file removed)`, id);
      else for (const line of new Set(changedLines(a, b))) note(`${path}\n${line}`, id);
    }
    if (equal) same.push(id);
  }

  let last = '';
  for (const [key, ids] of [...changes].slice(0, MAX_LINES)) {
    const [path, line] = key.split('\n') as [string, string];
    const where = `${ids.length}x ${path}  [${ids.slice(0, 3).join(', ')}${ids.length > 3 ? ', …' : ''}]`;
    if (where !== last) console.log(`\n${where}`);
    last = where;
    console.log(`  ${line}`);
  }
  if (changes.size > MAX_LINES) console.log(`\n… and ${changes.size - MAX_LINES} more changed lines (give a row filter to see fewer)`);
  console.log(`\n${ref} → working tree: ${files} files in ${rows.length - added.length} projects, ${same.length} projects identical`);
  if (added.length) console.log(`New, ${ref} can't render them (${added.length}): ${added.join(', ')}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
