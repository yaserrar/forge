import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '~/services/api/client';
import { applyServerErrors } from './form-errors';

type Form = { title: string; body: string };

describe('applyServerErrors', () => {
  it('puts field issues on their fields and returns null when all are placed', () => {
    const setError = vi.fn();
    const error = new ApiError(422, 'Invalid', 'VALIDATION_ERROR', [{ path: ['title'], message: 'Too long' }]);
    expect(applyServerErrors<Form>(error, setError, ['title', 'body'])).toBeNull();
    expect(setError).toHaveBeenCalledWith('title', { type: 'server', message: 'Too long' }, { shouldFocus: true });
  });

  it('returns the first issue that belongs to no field', () => {
    const setError = vi.fn();
    const error = new ApiError(422, 'Invalid', 'VALIDATION_ERROR', [{ path: ['owner'], message: 'Unknown owner' }]);
    expect(applyServerErrors<Form>(error, setError, ['title'])).toBe('Unknown owner');
    expect(setError).not.toHaveBeenCalled();
  });

  it('returns the message of any other error', () => {
    expect(applyServerErrors<Form>(new Error('Offline'), vi.fn(), ['title'])).toBe('Offline');
  });
});
