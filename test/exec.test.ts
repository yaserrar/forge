import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { formatCommand, runSteps, StepFailed, StepInterrupted } from '../src/engine/exec';
import type { Step } from '../src/stacks/types';

const root = mkdtempSync(join(tmpdir(), 'forge-exec-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const step = (title: string, cmd: string, args: string[]): Step => ({ title, cmd, args, cwd: '.' });

describe('runSteps', () => {
  it('runs steps in order and stops at the first failure', async () => {
    const steps = [step('ok', 'node', ['-e', '']), step('bad', 'node', ['-e', 'process.exit(3)']), step('never', 'node', ['-e', ''])];
    const error = await runSteps(steps, root, { quiet: true }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(StepFailed);
    expect((error as StepFailed).result.step.title).toBe('bad');
    expect((error as StepFailed).result.code).toBe(3);
  });

  it('Ctrl-C (SIGINT) stops the running process and throws StepInterrupted', async () => {
    const started = Date.now();
    const run = runSteps([step('long', 'node', ['-e', 'setTimeout(() => {}, 20000)'])], root, { quiet: true });
    setTimeout(() => process.emit('SIGINT', 'SIGINT'), 300);
    const error = await run.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(StepInterrupted);
    expect((error as StepInterrupted).step.title).toBe('long');
    expect(Date.now() - started).toBeLessThan(5000);
    expect(process.listenerCount('SIGINT')).toBe(0);
  });

  it('formats commands to paste (quoted where a shell would mangle them)', () => {
    expect(formatCommand({ title: 't', cmd: 'pip', args: ['install', 'uvicorn[standard]>=0.55'], cwd: 'apps/api' })).toBe(
      '(cd apps/api && pip install "uvicorn[standard]>=0.55")',
    );
  });
});
