import { z } from 'zod';

// Shared by the API (route handlers parse with them) and the UI (forms validate with them).
export const projectBody = z.object({
  name: z.string().trim().min(1, 'Give the project a name.').max(120, 'Keep the name under 120 characters.'),
  description: z
    .string()
    .trim()
    .max(2000, 'Keep the description under 2,000 characters.')
    .nullish()
    .transform((v) => v || null),
});
export const projectPatch = projectBody.partial();
export const projectParams = z.object({ id: z.uuid() });
export const listProjectsQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(200).optional(),
});

export type ProjectBody = z.output<typeof projectBody>;
export type ProjectPatch = z.output<typeof projectPatch>;
export type ListProjectsQuery = z.output<typeof listProjectsQuery>;
/** What the client sends (z.input of a coerced number is `unknown`, so it's written out). */
export type ListProjectsInput = { page?: number; pageSize?: number; q?: string };

/** The form edits strings; toProjectBody turns '' into null. */
export const projectFormSchema = z.object({ name: projectBody.shape.name, description: z.string().trim().max(2000) });
export type ProjectFormValues = z.output<typeof projectFormSchema>;
export const toProjectBody = (v: ProjectFormValues) => ({ name: v.name, description: v.description || null });
