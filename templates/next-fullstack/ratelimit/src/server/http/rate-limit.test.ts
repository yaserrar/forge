import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from './errors';
import { clientIp, rateLimit } from './rate-limit';

afterEach(() => {
  vi.useRealTimers();
});

describe('rateLimit', () => {
  it('allows `limit` calls per window, then throws a 429', () => {
    for (let i = 0; i < 3; i++) rateLimit('test:a', 3);
    expect(() => rateLimit('test:a', 3)).toThrow(HttpError);
    try {
      rateLimit('test:a', 3);
    } catch (e) {
      expect(e).toMatchObject({ status: 429, code: 'RATE_LIMITED' });
    }
  });

  it('counts each key on its own and resets after the window', () => {
    vi.useFakeTimers();
    rateLimit('test:b', 1, 1000);
    expect(() => rateLimit('test:b', 1, 1000)).toThrow();
    expect(() => rateLimit('test:c', 1, 1000)).not.toThrow();
    vi.advanceTimersByTime(1001);
    expect(() => rateLimit('test:b', 1, 1000)).not.toThrow();
  });
});

describe('clientIp', () => {
  const ip = (headers: Record<string, string>) => clientIp(new Request('http://localhost', { headers }));

  it('reads the hop the proxy appended (the last one), not what the client sent', () => {
    expect(ip({ 'x-forwarded-for': '10.0.0.1, 203.0.113.7' })).toBe('203.0.113.7');
    expect(ip({ 'x-forwarded-for': '203.0.113.7' })).toBe('203.0.113.7');
  });

  it('falls back to X-Real-IP, then to one shared key', () => {
    expect(ip({ 'x-real-ip': '203.0.113.8' })).toBe('203.0.113.8');
    expect(ip({})).toBe('local');
  });
});
