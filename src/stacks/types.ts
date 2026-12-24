/**
 * The contract every stack implements (docs/DESIGN.md §3). Binding: the engine, the monorepo and the
 * matrix only talk to stacks through this interface.
 */
import type { Answers } from '../answers';

export type StackId = 'go' | 'fastapi' | 'nest' | 'express' | 'next-fullstack' | 'next-frontend' | 'vite';
export type AppRole = 'standalone' | 'api' | 'web';
export type Ctx = {
  answers: Answers;
  role: AppRole; // standalone app, or one side of the monorepo
  dir: string; // app folder relative to the project root: '.', 'apps/api', 'apps/web'
  name: string; // package name: <name>, or @<name>/api, @<name>/web in the monorepo
  ports: { web: number; api: number };
  /** Set for web apps paired with a backend: what the front must talk to. */
  backend: null | { stack: StackId; auth: 'better-auth' | 'fastapi-jwt' | 'go-jwt' | null; example: boolean; shared: boolean };
  python: { bin: string }; // the first python >= 3.12 on PATH, detected at plan time
  pm: 'npm' | 'pnpm';
};
/** `cwd` is relative to the project root ('.', 'apps/api', …). */
export type Step = { title: string; cmd: string; args: string[]; cwd: string; env?: Record<string, string> };
/** `commented`: written as `# KEY=value` (an optional setting, listed so .env.example shows every variable). */
export type EnvVar = { key: string; value: string; example: string; comment?: string; commented?: boolean };
export interface Stack {
  id: StackId;
  label: string;
  language: 'ts' | 'python' | 'go';
  /** Template layer dirs under templates/, applied in order (later layers overwrite earlier files). */
  layers(ctx: Ctx): string[];
  /** Extra variables for Eta templates (`it.<key>`): dependency lists, flags, etc. */
  vars(ctx: Ctx): Record<string, unknown>;
  env(ctx: Ctx): EnvVar[];
  install(ctx: Ctx): Step[]; // e.g. npm install / venv + pip install -r requirements-dev.txt
  post(ctx: Ctx): Step[]; // e.g. prisma generate, first migration for SQLite
  /** What the matrix runs to prove the generated app works: lint, typecheck, test, build, migrations. */
  checks(ctx: Ctx, opts: { databaseUrl: string }): Step[];
  nextSteps(ctx: Ctx): string[];
}

/** Thrown by a stack (or the monorepo) whose templates are not written yet. The matrix reports "not built". */
export class NotBuiltError extends Error {
  constructor(what: string) {
    super(`${what} is not built yet in this version of forge.`);
    this.name = 'NotBuiltError';
  }
}
