/**
 * Runs steps (install, post, git, checks). Output is captured, not streamed: it is shown only when a step
 * fails, so a successful run stays one spinner line per step.
 */
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { styleText } from 'node:util';
import { log } from '@clack/prompts';
import type { Step } from '../stacks/types';

export type StepResult = { step: Step; ok: boolean; code: number | null; output: string; ms: number };

export class StepFailed extends Error {
  constructor(readonly result: StepResult) {
    super(`${result.step.title} failed (${formatCommand(result.step)}, exit ${result.code ?? 'signal'})`);
    this.name = 'StepFailed';
  }
}

/** Ctrl-C (SIGINT) or SIGTERM during a step: its process was stopped. */
export class StepInterrupted extends Error {
  constructor(readonly step: Step) {
    super(`${step.title} interrupted`);
    this.name = 'StepInterrupted';
  }
}

/**
 * `(cd apps/web && npm run build)`, for messages and retry hints: a subshell, so a list of them can be pasted
 * one after the other from the project root. Arguments a shell would mangle are quoted
 * (spaces, quotes, `$`, and `>` / `<` / `[` … as in `pip install "uvicorn[standard]>=0.55"`).
 */
export function formatCommand(step: Step): string {
  const cmd = [step.cmd, ...step.args].map((a) => (/[\s"'$<>|&;()[\]{}*?!~#`\\]/.test(a) ? JSON.stringify(a) : a)).join(' ');
  return step.cwd && step.cwd !== '.' ? `(cd ${step.cwd} && ${cmd})` : cmd;
}

/** Last `lines` lines of a command's output (what is worth showing on failure). */
export function tail(output: string, lines = 60): string {
  const all = output.trimEnd().split('\n');
  return (all.length > lines ? ['…', ...all.slice(-lines)] : all).join('\n');
}

/**
 * Runs one step from `root` (the project folder). Never throws: the result says how it went. `signal` stops
 * the process (SIGTERM) when aborted.
 */
export function runStep(step: Step, root: string, opts: { timeoutMs?: number; signal?: AbortSignal } = {}): Promise<StepResult> {
  const started = Date.now();
  return new Promise((resolvePromise) => {
    let output = '';
    let settled = false;
    const done = (ok: boolean, code: number | null, extra = '') => {
      if (settled) return;
      settled = true;
      resolvePromise({ step, ok, code, output: output + extra, ms: Date.now() - started });
    };
    const child = spawn(step.cmd, step.args, {
      cwd: join(root, step.cwd),
      env: { ...process.env, ...step.env },
      stdio: ['ignore', 'pipe', 'pipe'],
      ...(opts.signal ? { signal: opts.signal } : {}),
    });
    const timer = opts.timeoutMs
      ? setTimeout(() => {
          child.kill('SIGTERM');
          done(false, null, `\n[forge] timed out after ${Math.round(opts.timeoutMs! / 1000)} s`);
        }, opts.timeoutMs)
      : null;
    child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()));
    child.on('error', (error) => {
      if (error.name === 'AbortError') return; // stopped through `signal`: 'close' follows
      if (timer) clearTimeout(timer);
      done(false, null, `\n[forge] could not start ${step.cmd}: ${error.message}`);
    });
    child.on('close', (code) => {
      if (timer) clearTimeout(timer);
      done(code === 0, code);
    });
  });
}

/**
 * A one-line spinner that leaves the terminal in cooked mode, so Ctrl-C is a real SIGINT (clack's spinner
 * puts stdin in raw mode and exits 0 on Ctrl-C, leaving the running install behind).
 */
function lineSpinner(title: string) {
  const out = process.stdout;
  const frames = ['◒', '◐', '◓', '◑'];
  let i = 0;
  out.write(`${styleText('gray', '│')}\n\x1b[?25l`);
  const draw = () => out.write(`\r\x1b[K${styleText('magenta', frames[i++ % frames.length]!)}  ${title}`);
  draw();
  const timer = setInterval(draw, 80);
  return {
    /** Clears the spinner (and its bar line): the caller logs the outcome. */
    clear() {
      clearInterval(timer);
      out.write('\r\x1b[K\x1b[1A\r\x1b[K\x1b[?25h');
    },
  };
}

/**
 * Runs steps in order with a spinner each (a plain line when not on a terminal); stops at the first failure
 * and throws StepFailed (its result holds the output to show). Ctrl-C (SIGINT) or SIGTERM stops the running
 * process and throws StepInterrupted. `quiet` disables the spinner and the lines (tests, git).
 */
export async function runSteps(steps: readonly Step[], root: string, opts: { quiet?: boolean } = {}): Promise<StepResult[]> {
  const results: StepResult[] = [];
  const abort = new AbortController();
  const onSignal = () => abort.abort();
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);
  try {
    for (const step of steps) {
      // A spinner redraws itself many times a second: only on a terminal. Elsewhere (CI, pipes): one line per step.
      const spin = opts.quiet || !process.stdout.isTTY ? null : lineSpinner(step.title);
      const result = await runStep(step, root, { signal: abort.signal });
      // Ctrl-C reaches the child too: let our own SIGINT handler run before reading the outcome.
      if (!result.ok && !abort.signal.aborted) await new Promise((r) => setTimeout(r, 50));
      spin?.clear();
      results.push(result);
      if (abort.signal.aborted) {
        if (!opts.quiet) log.warn(`${step.title}: interrupted`);
        throw new StepInterrupted(step);
      }
      if (!result.ok) {
        if (!opts.quiet) log.error(`${step.title}: failed`);
        throw new StepFailed(result);
      }
      if (!opts.quiet) log.step(`${step.title} (${formatMs(result.ms)})`);
    }
  } finally {
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
  }
  return results;
}

export const formatMs = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);
