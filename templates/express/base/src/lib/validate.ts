import type { z } from 'zod';
import { invalid } from './errors.js';

/**
 * Parses a request part (`req.body`, `req.query`, `req.params.id`) with a Zod schema and returns the typed
 * result, or throws a 400 listing every issue with its path (the web maps them to form fields).
 */
export function validate<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw invalid(
    result.error.issues.map((issue) => ({
      path: issue.path.map((segment) => (typeof segment === 'number' ? segment : String(segment))),
      message: issue.message,
    })),
  );
}
