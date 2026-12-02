import { StandardSchemaValidationPipe } from '@nestjs/common';
import { invalid } from './errors.js';

/** Global pipe: validates `@Body/@Query/@Param({ schema })` with Zod schemas. */
export const validationPipe = new StandardSchemaValidationPipe({
  exceptionFactory: (issues) =>
    invalid(
      issues.map((issue) => ({
        path: (issue.path ?? []).map((segment) => {
          const key = typeof segment === 'object' ? segment.key : segment;
          return typeof key === 'number' ? key : String(key);
        }),
        message: issue.message,
      })),
    ),
});
