import { describe, expect, it } from 'vitest';
import { noteFormSchema, toNote } from './note';

describe('noteFormSchema', () => {
  it('trims and accepts a valid note', () => {
    expect(noteFormSchema.parse({ title: '  Groceries ', body: '' })).toEqual({ title: 'Groceries', body: '' });
  });

  it('refuses an empty title with a readable message', () => {
    const result = noteFormSchema.safeParse({ title: '   ', body: '' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('Give the note a title.');
  });

  it('turns an empty body into null', () => {
    expect(toNote({ title: 'Call Sam', body: '' })).toMatchObject({ title: 'Call Sam', body: null });
  });
});
