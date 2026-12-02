import { describe, expect, it } from 'vitest';
import { safeNext } from './safe-next';

describe('safeNext', () => {
  it('keeps same-site paths', () => {
    expect(safeNext('/app?page=2')).toBe('/app?page=2');
  });

  it('refuses other sites and odd values', () => {
    expect(safeNext('https://evil.example')).toBe('/app');
    expect(safeNext('//evil.example')).toBe('/app');
    expect(safeNext('/\\evil.example')).toBe('/app');
    expect(safeNext(['/a', '/b'])).toBe('/app');
    expect(safeNext(undefined, '/')).toBe('/');
  });
});
