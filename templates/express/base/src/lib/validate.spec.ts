import { z } from 'zod';
import { HttpError } from './errors.js';
import { validate } from './validate.js';

const schema = z.object({
  name: z.string().trim().min(1, 'Give it a name.'),
  tags: z.array(z.string().max(3, 'Too long.')).default([]),
});

describe('validate', () => {
  it('returns the parsed value', () => {
    expect(validate(schema, { name: ' Atlas ' })).toEqual({ name: 'Atlas', tags: [] });
  });

  it('throws a 400 with every issue and its path', () => {
    let error: unknown;
    try {
      validate(schema, { name: '', tags: ['ok', 'too long'] });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({
      statusCode: 400,
      message: 'Some fields need fixing.',
      code: 'VALIDATION_FAILED',
      issues: [
        { path: ['name'], message: 'Give it a name.' },
        { path: ['tags', 1], message: 'Too long.' },
      ],
    });
  });

  it('uses the issue as the message when there is only one', () => {
    expect(() => validate(schema, { name: '' })).toThrow('Give it a name.');
  });
});
