import { describe, expect, it } from 'vitest';
import { envFiles, renderEnv, secret } from '../src/engine/env';
import type { EnvVar } from '../src/stacks/types';

describe('secret', () => {
  it('is random, url-safe and long enough', () => {
    const a = secret();
    const b = secret();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(secret(48)).toHaveLength(64);
    expect(new Set(Array.from({ length: 50 }, () => secret())).size).toBe(50);
  });
});

describe('renderEnv / envFiles', () => {
  const vars: EnvVar[] = [
    { key: 'DATABASE_URL', value: 'postgresql://postgres:postgres@localhost:5432/shop', example: 'postgresql://user:password@localhost:5432/shop', comment: 'Postgres' },
    { key: 'JWT_SECRET', value: 'sekret-value', example: '', comment: '32+ random characters\nopenssl rand -base64 32' },
    { key: 'EMAIL_FROM', value: 'Shop <hello@example.com>', example: 'Shop <hello@example.com>' },
  ];

  it('.env carries the real values, .env.example the placeholders', () => {
    const files = envFiles(vars);
    expect(files['.env']).toBe(
      '# Postgres\nDATABASE_URL=postgresql://postgres:postgres@localhost:5432/shop\n\n# 32+ random characters\n# openssl rand -base64 32\nJWT_SECRET=sekret-value\nEMAIL_FROM="Shop <hello@example.com>"\n',
    );
    expect(files['.env.example']).toContain('JWT_SECRET=\n');
    expect(files['.env.example']).toContain('DATABASE_URL=postgresql://user:password@localhost:5432/shop');
    expect(files['.env.example']).not.toContain('sekret');
  });

  it('writes nothing for an app without variables', () => {
    expect(envFiles([])).toEqual({});
    expect(renderEnv([], 'env')).toBe('');
  });

  it('escapes quotes and backslashes inside quoted values', () => {
    expect(renderEnv([{ key: 'A', value: 'say "hi" \\ bye', example: '' }], 'env')).toBe('A="say \\"hi\\" \\\\ bye"\n');
  });

  it('writes a commented variable as `# KEY=value` (listed, not set)', () => {
    const text = renderEnv([{ key: 'COOKIE_SECURE', value: 'true', example: 'true', commented: true, comment: 'Optional' }], 'example');
    expect(text).toBe('# Optional\n# COOKIE_SECURE=true\n');
  });
});
