#!/usr/bin/env node
/**
 * forge: argv → answers (flags or prompts) → plan → files → install → post → git → next steps.
 * Exit codes: 0 done / cancelled / dry run; 1 bad flags, non-empty target, failed step; 130 Ctrl-C during a step.
 */
import { spawnSync } from 'node:child_process';
import { dirname, relative, resolve } from 'node:path';
import * as p from '@clack/prompts';
import pkg from '../package.json' with { type: 'json' };
import { type Answers, flagErrors, ForgeError, partialErrors, resolveAnswers } from './answers';
import { formatCommand, runSteps, StepFailed, StepInterrupted, tail } from './engine/exec';
import { fileTree, shownPath, targetError, writeFiles } from './engine/render';
import { parseFlags, helpText } from './flags';
import { buildPlan, goProblem, installSteps, nextSteps, type Plan, postSteps, pythonProblem, renderPlan } from './plan';
import { promptAnswers, summaryLines } from './prompts';
import { NotBuiltError, type Step } from './stacks/types';

const VERSION: string = pkg.version;

/** Errors and cancellations go to stderr (`forge … 2>errors.txt`); everything else to stdout. */
const toStderr = { output: process.stderr };

function fail(message: string): number {
  p.log.error(message, toStderr);
  return 1;
}

function gitAvailable(cwd: string, args: string[]) {
  return spawnSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

/** The project folder would be inside an existing git repository (forge then skips git init). */
const insideRepo = (root: string) => gitAvailable(dirname(root), ['rev-parse', '--is-inside-work-tree']).stdout?.trim() === 'true';

const GIT_COMMANDS = 'git init && git add -A && git commit -m "Initial commit from forge"';

/** git init + first commit. Skipped inside an existing repository; the commit is skipped without a git identity. */
async function initGit(root: string): Promise<void> {
  if (insideRepo(root)) {
    p.log.info('Already inside a git repository: skipped git init.');
    return;
  }
  const steps: Step[] = [
    { title: 'Initialise git', cmd: 'git', args: ['init', '-q'], cwd: '.' },
    { title: 'Stage files', cmd: 'git', args: ['add', '-A'], cwd: '.' },
  ];
  await runSteps(steps.slice(0, 1), root, { quiet: true });
  await runSteps(steps.slice(1), root, { quiet: true });
  const hasIdentity = ['user.name', 'user.email'].every((k) => gitAvailable(root, ['config', k]).stdout?.trim());
  if (!hasIdentity) {
    p.log.warn('git has no user.name / user.email: files are staged, no commit made.');
    return;
  }
  await runSteps([{ title: 'First commit', cmd: 'git', args: ['commit', '-q', '-m', 'Initial commit from forge'], cwd: '.' }], root, {
    quiet: true,
  });
  p.log.success('Git repository initialised (first commit: "Initial commit from forge").');
}

function stepLines(steps: readonly Step[]): string {
  return steps.map((s) => `${s.title}: ${formatCommand(s)}`).join('\n');
}

/**
 * Commands to copy, printed after the clack frame as plain indented lines: no box borders to pick up and no
 * wrapping inside a box (a long pip command stays one line).
 */
function printCommands(lines: readonly string[]) {
  process.stdout.write(`${lines.map((l) => `  ${l}`).join('\n')}\n\n`);
}

/** `cd <dir>`, the steps still to run, git when it was asked for, then the stack's next steps. */
function remainingLines(plan: Plan, cwd: string, steps: readonly Step[], git: boolean): string[] {
  const lines = [`cd ${relative(cwd, plan.answers.dir) || '.'}`, ...steps.map(formatCommand)];
  if (git && !insideRepo(plan.answers.dir)) lines.push(GIT_COMMANDS);
  return [...lines, ...nextSteps(plan)];
}

function outro(plan: Plan, cwd: string, installed: boolean) {
  const pending = installed ? [] : [...installSteps(plan), ...postSteps(plan)];
  p.outro(`${plan.answers.name} is ready. Next steps:`);
  printCommands(remainingLines(plan, cwd, pending, false));
}

export async function main(argv: readonly string[], env = process.env, cwd = process.cwd()): Promise<number> {
  let flags;
  try {
    flags = parseFlags(argv);
  } catch (error) {
    if (error instanceof ForgeError) {
      p.intro(`forge ${VERSION}`);
      return fail(error.message);
    }
    throw error;
  }
  if (flags.help) {
    process.stdout.write(helpText(VERSION));
    return 0;
  }
  if (flags.version) {
    process.stdout.write(`${VERSION}\n`);
    return 0;
  }

  const interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY) && !flags.yes;
  p.intro(`forge ${VERSION}`);

  // Interactive runs without --kind ask it (only the kinds the flags allow); otherwise the kind is given or
  // inferred, and the flags are checked against it.
  const early = interactive && flags.partial.kind === undefined ? partialErrors(flags.partial) : flagErrors(flags.partial);
  if (early.length) return fail(early.join('\n'));

  let answers: Answers;
  try {
    if (interactive) {
      if (flags.partial.name !== undefined && !flags.dryRun) {
        const target = resolve(cwd, flags.partial.name);
        const err = targetError(target, shownPath(cwd, target));
        if (err) return fail(err);
      }
      const result = await promptAnswers(flags.partial, { cwd, userAgent: env.npm_config_user_agent });
      if (!result) {
        p.cancel('Cancelled', toStderr);
        return 0;
      }
      answers = result;
    } else {
      answers = resolveAnswers(flags.partial, { cwd, userAgent: env.npm_config_user_agent });
      const err = flags.dryRun ? null : targetError(answers.dir, shownPath(cwd, answers.dir));
      if (err) return fail(err);
      p.note(summaryLines(answers).join('\n'), 'Summary');
    }
  } catch (error) {
    if (error instanceof ForgeError) return fail(error.message);
    throw error;
  }

  let plan: Plan;
  let files;
  try {
    plan = buildPlan(answers);
    files = renderPlan(plan);
  } catch (error) {
    if (error instanceof NotBuiltError) return fail(error.message);
    throw error;
  }
  const install = answers.install ? installSteps(plan) : [];
  const post = answers.install ? postSteps(plan) : [];
  const shown = shownPath(cwd, answers.dir);

  // No Python 3.12+ or no Go: stop before writing anything, or warn when nothing will be installed.
  const missing = pythonProblem(plan) ?? goProblem(plan);
  if (missing && answers.install && !flags.dryRun) return fail(missing);
  if (missing) p.log.warn(missing);

  if (flags.dryRun) {
    const err = targetError(answers.dir, shown);
    if (err) p.log.warn(`The real run would stop here: ${err}`);
    p.note(fileTree([...files.keys()]), `Files (${files.size})`);
    const steps = [...install, ...post];
    p.note(steps.length ? stepLines(steps) : 'none (--no-install)', 'Steps');
    if (answers.git) {
      p.log.info(insideRepo(answers.dir) ? 'Then: git init skipped (inside a git repository).' : 'Then: git init and a first commit.');
    }
    p.outro('Dry run: nothing written.');
    return 0;
  }

  const err = targetError(answers.dir, shown);
  if (err) return fail(err);

  try {
    writeFiles(answers.dir, files);
  } catch (error) {
    const e = error as NodeJS.ErrnoException;
    if (!e.code || !e.syscall) throw error;
    const what = e.path ? shownPath(cwd, e.path) : shown;
    return fail(`Could not write ${what}: ${e.code} (${e.message.replace(/^[A-Z]+: /, '').replace(/,.*$/, '')}).`);
  }
  p.log.step(`Wrote ${files.size} files to ${relative(cwd, answers.dir) || '.'}`);

  const steps = [...install, ...post];
  try {
    await runSteps(install, answers.dir);
    await runSteps(post, answers.dir);
  } catch (error) {
    if (error instanceof StepInterrupted) {
      p.cancel('Interrupted. The files are written; to finish, run:', toStderr);
      printCommands(remainingLines(plan, cwd, steps.slice(steps.indexOf(error.step)), answers.git));
      return 130;
    }
    if (!(error instanceof StepFailed)) throw error;
    const { step, output } = error.result;
    p.log.error(`${step.title} failed. Its output:\n${tail(output)}`, toStderr);
    p.outro('Stopped. The files are written: fix the problem, then run:');
    printCommands(remainingLines(plan, cwd, steps.slice(steps.indexOf(step)), answers.git));
    return 1;
  }

  if (answers.git) {
    try {
      await initGit(answers.dir);
    } catch (error) {
      if (error instanceof StepInterrupted) {
        p.cancel('Interrupted during git init. The project is installed; to finish, run:', toStderr);
        printCommands(remainingLines(plan, cwd, [], true));
        return 130;
      }
      if (!(error instanceof StepFailed)) throw error;
      p.log.warn(`git: ${error.message}\n${tail(error.result.output, 10)}`);
    }
  }

  outro(plan, cwd, answers.install);
  return 0;
}

// Run when executed (not when imported by tests).
const isEntry = process.argv[1] && /(?:^|[/\\])(?:cli\.(?:mjs|ts|js)|forge)$/.test(process.argv[1]);
if (isEntry) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (error: unknown) => {
      p.log.error(error instanceof Error ? (error.stack ?? error.message) : String(error), toStderr);
      process.exit(1);
    },
  );
}
