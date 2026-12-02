import { afterEach, describe, expect, it, vi } from 'vitest';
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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('api client', () => {
  it('calls /api with the query string (empty values dropped) and parses JSON', async () => {
    const fetch = vi.fn(async () => json({ items: [] }, 200));
    vi.stubGlobal('fetch', fetch);
    await expect(api.get('/projects', { q: 'atlas', page: 2, empty: '' })).resolves.toEqual({ items: [] });
    expect(fetch).toHaveBeenCalledWith('/api/projects?q=atlas&page=2', expect.objectContaining({ method: 'GET' }));
  });

  it('sends JSON bodies', async () => {
    const fetch = vi.fn(async () => json({ id: '1' }, 201));
    vi.stubGlobal('fetch', fetch);
    await api.post('/projects', { name: 'Atlas' });
    expect(fetch).toHaveBeenCalledWith(
      '/api/projects',
      expect.objectContaining({ method: 'POST', body: '{"name":"Atlas"}' }),
    );
  });

  it('returns undefined for 204', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 204 })),
    );
    await expect(api.delete('/projects/1')).resolves.toBeUndefined();
  });

  it('reads the error contract ({ message, code, issues })', async () => {
    const issues = [{ path: ['name'], message: 'Give the project a name.' }];
    const error = await failure(json({ message: 'Give the project a name.', code: 'VALIDATION_ERROR', issues }, 400));
    expect(error).toMatchObject({ status: 400, code: 'VALIDATION_ERROR', issues });
  });

  it('falls back to a generic message when the body is not JSON', async () => {
    const error = await failure(new Response('Bad gateway', { status: 502 }));
    expect(errorMessage(error)).toBe('Something went wrong. Try again.');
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
