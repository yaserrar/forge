import { describe, expect, it } from 'vitest';
import { listProjectsQuery, projectBody, projectFormSchema, toProjectBody } from './project';

describe('project schemas', () => {
  it('trims the name and turns an empty description into null', () => {
    expect(projectBody.parse({ name: '  Atlas  ', description: '' })).toEqual({ name: 'Atlas', description: null });
  });

  it('refuses an empty or too long name with a readable message', () => {
    expect(projectBody.safeParse({ name: '   ' }).error?.issues[0]?.message).toBe('Give the project a name.');
    expect(projectBody.safeParse({ name: 'x'.repeat(121) }).success).toBe(false);
  });

  it('coerces and bounds the list query', () => {
    expect(listProjectsQuery.parse({ page: '2', q: ' at ' })).toEqual({ page: 2, pageSize: 20, q: 'at' });
    expect(listProjectsQuery.safeParse({ pageSize: '500' }).success).toBe(false);
  });

  it('maps form values to the API body', () => {
    expect(toProjectBody(projectFormSchema.parse({ name: 'Atlas', description: ' ' }))).toEqual({
      name: 'Atlas',
      description: null,
    });
  });
});
