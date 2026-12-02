import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '~/services/api/client';
import { applyServerErrors } from './form-errors';

type Form = { name: string; description: string };

describe('applyServerErrors', () => {
  it('puts field issues on their fields and returns null when all are placed', () => {
    const setError = vi.fn();
    const error = new ApiError(400, 'Invalid', 'VALIDATION_ERROR', [{ path: ['name'], message: 'Too long' }]);
    expect(applyServerErrors<Form>(error, setError, ['name', 'description'])).toBeNull();
    expect(setError).toHaveBeenCalledWith('name', { type: 'server', message: 'Too long' }, { shouldFocus: true });
  });

  it('returns the first issue that belongs to no field', () => {
    const setError = vi.fn();
    const error = new ApiError(400, 'Invalid', 'VALIDATION_ERROR', [{ path: ['owner'], message: 'Unknown owner' }]);
    expect(applyServerErrors<Form>(error, setError, ['name'])).toBe('Unknown owner');
    expect(setError).not.toHaveBeenCalled();
  });

  it('returns the message of any other error', () => {
    expect(applyServerErrors<Form>(new Error('Offline'), vi.fn(), ['name'])).toBe('Offline');
  });
});
