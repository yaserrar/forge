import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import { validationPipe } from './validation.js';

const schema = z.object({ name: z.string().min(1, 'Give it a name.'), tags: z.array(z.string()).optional() });

describe('validationPipe', () => {
  it('returns the parsed value', async () => {
    await expect(validationPipe.transform({ name: 'Atlas' }, { type: 'body', schema })).resolves.toEqual({
      name: 'Atlas',
    });
  });

  it('turns schema issues into a 400 with field paths', async () => {
    const error = await validationPipe
      .transform({ name: '', tags: [1] }, { type: 'body', schema })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).getResponse()).toMatchObject({
      message: 'Some fields need fixing.',
      code: 'VALIDATION_FAILED',
      issues: [
        { path: ['name'], message: 'Give it a name.' },
        { path: ['tags', 0], message: expect.any(String) },
      ],
    });
  });
});
