import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ApiError } from '~/services/api/client';
import { serverErrors, zodFieldErrors } from './form-errors';

describe('zodFieldErrors', () => {
  it('keeps the first message of each field', () => {
    const schema = z.object({
      name: z.string().min(1, 'Required.').min(3, 'Too short.'),
      email: z.email('Bad email.'),
    });
    const result = schema.safeParse({ name: '', email: 'nope' });
    expect(result.success).toBe(false);
    if (!result.success) expect(zodFieldErrors(result.error)).toEqual({ name: 'Required.', email: 'Bad email.' });
  });
});

describe('serverErrors', () => {
  it('puts field issues on their fields and returns no form message when all are placed', () => {
    const error = new ApiError(400, 'Invalid', 'VALIDATION_ERROR', [{ path: ['name'], message: 'Too long' }]);
    expect(serverErrors(error, ['name', 'description'])).toEqual({ fields: { name: 'Too long' }, message: null });
  });

  it('returns the first issue that belongs to no field as the form message', () => {
    const error = new ApiError(400, 'Invalid', 'VALIDATION_ERROR', [{ path: ['owner'], message: 'Unknown owner' }]);
    expect(serverErrors(error, ['name'])).toEqual({ fields: {}, message: 'Unknown owner' });
  });

  it('returns the message of any other error', () => {
    expect(serverErrors(new Error('Offline'), ['name'])).toEqual({ fields: {}, message: 'Offline' });
  });
});
