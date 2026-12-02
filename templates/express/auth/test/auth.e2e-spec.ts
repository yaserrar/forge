import request from 'supertest';
import type { MailMessage } from '../src/lib/mail.js';
import { createTestApp, type TestApp } from './app.js';

describe.skipIf(!process.env['E2E_DATABASE_URL'])('auth (e2e)', () => {
  let t: TestApp;
  const sent: MailMessage[] = [];

  beforeAll(() => {
    t = createTestApp({ sent });
  });
  afterAll(() => t.close());

  const email = `ada${Date.now()}@example.com`;

  it('refuses /api/me without a session', async () => {
    const res = await request(t.app).get('/api/me').expect(401);
    expect(res.body).toMatchObject({ statusCode: 401, code: 'UNAUTHORIZED' });
  });

  it('signs up, then /api/me returns the user', async () => {
    const agent = request.agent(t.app); // keeps the session cookie
    await agent.post('/api/auth/sign-up/email').send({ email, password: 'correct-horse', name: 'Ada' }).expect(200);
    const me = await agent.get('/api/me').expect(200);
    expect(me.body).toEqual({ id: expect.any(String), name: 'Ada', email, role: 'member' });
  });

  it('signs in with the password, and refuses a wrong one', async () => {
    await request(t.app).post('/api/auth/sign-in/email').send({ email, password: 'wrong-password' }).expect(401);
    await request(t.app).post('/api/auth/sign-in/email').send({ email, password: 'correct-horse' }).expect(200);
  });

  it('emails a password reset link', async () => {
    await request(t.app)
      .post('/api/auth/request-password-reset')
      .send({ email, redirectTo: 'http://localhost:3000/reset-password' })
      .expect(200);
    expect(sent).toContainEqual(expect.objectContaining({ to: email, subject: 'Reset your password' }));
  });
});
