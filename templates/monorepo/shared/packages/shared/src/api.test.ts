import { describe, expect, it } from 'vitest';
import { apiErrorBodySchema } from './api.js';

describe('apiErrorBodySchema', () => {
  it('accepts the error shape the API sends', () => {
    const body = {
      statusCode: 400,
      message: 'Invalid body',
      code: 'VALIDATION_ERROR',
      issues: [{ path: ['name'], message: 'Required' }],
    };
    expect(apiErrorBodySchema.parse(body)).toEqual(body);
  });

  it('rejects anything else', () => {
    expect(apiErrorBodySchema.safeParse({ detail: 'Not found' }).success).toBe(false);
  });
});
