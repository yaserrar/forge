/**
 * Small helpers shared by the stacks (package-manager commands, package.json building). Stacks may use
 * them or not; nothing here is part of the binding interface.
 */
import { NotBuiltError, type Ctx, type Stack, type StackId, type Step } from './types';

/** `npm install` / `pnpm install` in the app folder. */
export function pmInstall(ctx: Ctx, title = 'Install dependencies'): Step {
  const args = ctx.pm === 'npm' ? ['install', '--no-audit', '--no-fund'] : ['install'];
  return { title, cmd: ctx.pm, args, cwd: ctx.dir };
}

/** `npm run <script>` / `pnpm run <script>` in the app folder. */
export function pmRun(ctx: Ctx, script: string, title = script, env?: Record<string, string>): Step {
  return { title, cmd: ctx.pm, args: ['run', script], cwd: ctx.dir, ...(env ? { env } : {}) };
}

/** The command a person types: `npm run dev` / `pnpm dev`. */
export function runCommand(pm: Ctx['pm'], script: string): string {
  return pm === 'npm' ? `npm run ${script}` : `pnpm ${script}`;
}

/** package.json text the way npm writes it (2 spaces, trailing newline): also what Prettier expects. */
export function toJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/** A placeholder for a stack whose templates are not written yet: layers() throws NotBuiltError. */
export function notBuiltStack(id: StackId, label: string, language: Stack['language']): Stack {
  return {
    id,
    label,
    language,
    layers() {
      throw new NotBuiltError(`The ${label} stack`);
    },
    vars: () => ({}),
    env: () => [],
    install: () => [],
    post: () => [],
    checks: () => [],
    nextSteps: () => [],
  };
}
