import { describe, expect, it } from 'vitest';
import { type PartialAnswers, resolveAnswers } from '../src/answers';
import { buildPlan, renderPlan } from '../src/plan';

/**
 * A button inside a <form> submits it unless it says otherwise, and shadcn's Button sets no type: a Cancel
 * button without type="button" saved the project it was meant to discard.
 */
const FRONTS = ['query,shadcn,forms,icons', 'shadcn', 'forms', ''].map((x) => x.split(',').filter(Boolean)) as NonNullable<
  PartialAnswers['frontExtras']
>[];
const PROJECTS: [string, PartialAnswers][] = FRONTS.flatMap((frontExtras): [string, PartialAnswers][] => {
  const more: PartialAnswers = { kind: 'fullstack', db: 'sqlite', backExtras: ['example', 'auth'], frontExtras };
  const label = frontExtras.join(',') || 'no front extras';
  return [
    [`next alone, ${label}`, { ...more, front: 'next', back: 'next' }],
    [`next + nest, ${label}`, { ...more, front: 'next', back: 'nest' }],
    [`vite + go, ${label}`, { ...more, front: 'vite', back: 'go' }],
  ];
});

describe('every button inside a form has a type', () => {
  it.each(PROJECTS)('%s', (_label, p) => {
    const out = renderPlan(buildPlan(resolveAnswers({ name: 'shop', ...p }, { cwd: '/w' }), { pmVersion: '11.8.0' }));
    const untyped: string[] = [];
    let buttons = 0;
    for (const [path, file] of out) {
      if (!path.endsWith('.tsx')) continue;
      for (const [form] of String(file.data).matchAll(/<form\b[\s\S]*?<\/form>/g)) {
        // Up to the tag's own ">", not the one of an arrow function
        for (const [tag] of form.matchAll(/<[Bb]utton\b(?:=>|[^>])*>/g)) {
          buttons++;
          if (!/\stype="/.test(tag)) untyped.push(`${path}: ${tag}`);
        }
      }
    }
    expect(buttons).toBeGreaterThan(2);
    expect(untyped).toEqual([]);
  });
});
