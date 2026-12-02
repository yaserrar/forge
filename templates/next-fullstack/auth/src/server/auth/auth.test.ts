import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '~/server/config/prisma';
import { resetDb } from '~/test/db';
import { auth } from './auth';

// Better Auth against the test database: proves the Prisma models and the migration match what it expects.
describe('auth', () => {
  beforeEach(resetDb);

  const signUp = (email: string) =>
    auth.api.signUpEmail({ body: { name: 'Ada Lovelace', email, password: 'correct horse battery' } });

  it('signs up with email + password and stores only a hash of the password', async () => {
    const { user } = await signUp('ada@example.com');
    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, include: { accounts: true } });
    expect(row).toMatchObject({ name: 'Ada Lovelace', email: 'ada@example.com', role: 'user' });
    expect(row.accounts[0]?.providerId).toBe('credential');
    expect(row.accounts[0]?.password).not.toContain('correct horse');
  });

  it('makes ADMIN_EMAILS admins when they sign up', async () => {
    const { user } = await signUp('Admin@Example.com');
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).role).toBe('admin');
  });

  it('signs in with the right password only', async () => {
    await signUp('ada@example.com');
    await expect(
      auth.api.signInEmail({ body: { email: 'ada@example.com', password: 'correct horse battery' } }),
    ).resolves.toMatchObject({ user: { email: 'ada@example.com' } });
    await expect(auth.api.signInEmail({ body: { email: 'ada@example.com', password: 'wrong' } })).rejects.toThrow();
  });
});
