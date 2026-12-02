import type { ZodError } from 'zod';
import { ApiError, errorMessage } from '~/services/api/client';

/** One message per field name. */
export type FieldErrors<T extends string = string> = Partial<Record<T, string>>;

/** The first message of each field of a failed `schema.safeParse()`. */
export function zodFieldErrors<T extends string>(error: ZodError): FieldErrors<T> {
  const out: FieldErrors<T> = {};
  for (const issue of error.issues) {
    const name = issue.path.join('.') as T;
    out[name] ??= issue.message;
  }
  return out;
}

/**
 * Splits a failed API call into messages for the form's fields (the API's `issues`) and one message to show
 * above the form (`null` when every issue found its field).
 */
export function serverErrors<T extends string>(
  error: unknown,
  fields: readonly T[],
): { fields: FieldErrors<T>; message: string | null } {
  if (error instanceof ApiError && error.issues.length) {
    const placed: FieldErrors<T> = {};
    const unplaced = error.issues.filter((issue) => {
      const name = issue.path.join('.') as T;
      if (!fields.includes(name)) return true;
      placed[name] ??= issue.message;
      return false;
    });
    return { fields: placed, message: unplaced.length ? (unplaced[0]?.message ?? error.message) : null };
  }
  return { fields: {}, message: errorMessage(error) };
}
