import { describe, expect, it, vi } from 'vitest';
import { api, ApiError, errorMessage } from './client';

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

async function failure(response: Response): Promise<ApiError> {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => response),
  );
  try {
    await api.get('/anything');
  } catch (error) {
    if (error instanceof ApiError) return error;
    throw error;
  }
  throw new Error('expected the request to fail');
}

describe('api client', () => {
  it('calls /api with the query string and parses JSON', async () => {
    const fetch = vi.fn(async () => json({ items: [] }, 200));
    vi.stubGlobal('fetch', fetch);
    await expect(api.get('/projects', { q: 'atlas', page: 2, empty: '' })).resolves.toEqual({ items: [] });
    expect(fetch).toHaveBeenCalledWith('/api/projects?q=atlas&page=2', expect.objectContaining({ method: 'GET' }));
  });

  it('reads a FastAPI error ({detail})', async () => {
    const error = await failure(json({ detail: 'Project not found' }, 404));
    expect(error.status).toBe(404);
    expect(error.message).toBe('Project not found');
  });

  it('reads a FastAPI 422 into field issues', async () => {
    const error = await failure(json({ detail: [{ loc: ['body', 'name'], msg: 'Field required' }] }, 422));
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.issues).toEqual([{ path: ['name'], message: 'Field required' }]);
  });

  it('reads a Nest / Express error ({message, code, issues})', async () => {
    const error = await failure(json({ message: 'Name is taken', code: 'CONFLICT', issues: [] }, 409));
    expect(error).toMatchObject({ status: 409, message: 'Name is taken', code: 'CONFLICT' });
  });

  it('turns a 5xx without JSON (the proxy) into "could not reach the server"', async () => {
    const error = await failure(new Response('Bad gateway', { status: 502 }));
    expect(errorMessage(error)).toMatch(/Could not reach the server/);
  });

  it('turns a network failure into status 0', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
    await expect(api.get('/health')).rejects.toMatchObject({ status: 0 });
  });
});
