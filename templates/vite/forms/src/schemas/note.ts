import { z } from 'zod';

/** A form schema: user-facing messages, limits that mirror the backend's when there is one. */
export const noteFormSchema = z.object({
  title: z.string().trim().min(1, 'Give the note a title.').max(80, 'Keep the title under 80 characters.'),
  body: z.string().trim().max(500, 'Keep the note under 500 characters.'),
});
export type NoteFormInput = z.input<typeof noteFormSchema>;
export type NoteFormValues = z.output<typeof noteFormSchema>;

export type Note = { id: string; title: string; body: string | null };
export const toNote = (values: NoteFormValues): Note => ({
  id: crypto.randomUUID(),
  title: values.title,
  body: values.body || null,
});
