/**
 * `.env` (real values, generated secrets) and `.env.example` (placeholders) from a stack's `env()`.
 * Both are written next to the app; `.env` is git-ignored by every stack's .gitignore.
 */
import { randomBytes } from 'node:crypto';
import type { EnvVar } from '../stacks/types';

/** A crypto-random secret: `bytes` random bytes, base64url (32 bytes → 43 chars, no padding). */
export function secret(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/** A value that needs quotes in a dotenv file (spaces, #, quotes, …). */
const needsQuotes = (value: string) => /[\s#"'`$\\]/.test(value);
const quote = (value: string) => (needsQuotes(value) ? `"${value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"` : value);

/**
 * Dotenv text. `which: 'env'` uses `value`, `'example'` uses `example`. A comment (one or more lines) goes
 * above its variable; a variable with a comment is separated from the previous one by a blank line. A
 * `commented` variable is written as `# KEY=value` (documented, not set).
 */
export function renderEnv(vars: readonly EnvVar[], which: 'env' | 'example'): string {
  const out: string[] = [];
  for (const v of vars) {
    if (v.comment) {
      if (out.length) out.push('');
      for (const line of v.comment.split('\n')) out.push(`# ${line}`);
    }
    out.push(`${v.commented ? '# ' : ''}${v.key}=${quote(which === 'env' ? v.value : v.example)}`);
  }
  return out.length ? `${out.join('\n')}\n` : '';
}

/** `{ '.env': ..., '.env.example': ... }`, or nothing when the app has no variables. */
export function envFiles(vars: readonly EnvVar[]): Record<string, string> {
  if (!vars.length) return {};
  return { '.env': renderEnv(vars, 'env'), '.env.example': renderEnv(vars, 'example') };
}
