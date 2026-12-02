import express from 'express';
import request from 'supertest';
import { errorHandler } from '../middleware/error-handler.js';
import { currentActor, requireRole } from './require-auth.js';

// What requireAuth leaves for the handlers after it, faked: the role comes from a test header.
const app = express();
app.use((req, res, next) => {
  const role = req.get('x-test-role');
  if (role) res.locals['session'] = { user: { id: 'u1', email: 'ada@example.com', role } };
  next();
});
app.get('/whoami', (_req, res) => {
  res.json(currentActor(res));
});
app.get('/admin', requireRole('admin'), (_req, res) => {
  res.json({ ok: true });
});
app.use(errorHandler);

describe('auth middleware', () => {
  it('gives handlers the actor', async () => {
    const res = await request(app).get('/whoami').set('x-test-role', 'member').expect(200);
    expect(res.body).toEqual({ userId: 'u1', email: 'ada@example.com', role: 'member' });
  });

  it('refuses a request without a session', async () => {
    const res = await request(app).get('/whoami').expect(401);
    expect(res.body).toMatchObject({ statusCode: 401, code: 'UNAUTHORIZED' });
  });

  it('restricts by role', async () => {
    await request(app).get('/admin').set('x-test-role', 'admin').expect(200);
    const res = await request(app).get('/admin').set('x-test-role', 'member').expect(403);
    expect(res.body).toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
  });
});
