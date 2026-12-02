/**
 * The interactive questions (@clack/prompts). Anything the flags already answered is not asked again.
 * Returns null when the person cancels (Ctrl-C / Esc): the CLI prints "Cancelled" and exits 0.
 */
import { resolve } from 'node:path';
import * as p from '@clack/prompts';
import {
  type Answers,
  BACK_EXTRAS,
  type BackExtra,
  DB_EXTRAS,
  type Db,
  DBS,
  DEFAULT_BACK_EXTRAS,
  DEFAULT_FRONT_EXTRAS,
  detectPm,
  FRONT_EXTRAS,
  flagErrors,
  type FrontExtra,
  isFolders,
  isMonorepo,
  isNextAlone,
  KINDS,
  type Kind,
  LABELS,
  type Layout,
  LAYOUTS,
  nameError,
  type PartialAnswers,
  type Pm,
  resolveAnswers,
} from './answers';
import { shownPath, targetError } from './engine/render';

const CANCELLED = Symbol('cancelled');

const KIND_OPTIONS: { value: Kind; label: string; hint: string }[] = [
  { value: 'fullstack', label: 'Full stack', hint: 'frontend + backend' },
  { value: 'backend', label: 'Backend only', hint: 'an API' },
  { value: 'frontend', label: 'Frontend only', hint: 'talks to an API elsewhere' },
];
const BACK_OPTIONS: { value: 'nest' | 'express' | 'fastapi'; label: string; hint?: string }[] = [
  { value: 'nest', label: 'NestJS' },
  { value: 'express', label: 'Express' },
  { value: 'fastapi', label: 'FastAPI', hint: 'Python' },
];
const DB_OPTIONS: { value: Db; label: string; hint?: string }[] = [
  { value: 'postgres', label: 'PostgreSQL' },
  { value: 'sqlite', label: 'SQLite', hint: 'a file, nothing to run' },
  { value: 'none', label: 'None' },
];

/** The values of `key` that keep the answers so far valid (falls back to all of them if none does). */
export function allowed<K extends 'kind' | 'db' | 'back', V extends NonNullable<PartialAnswers[K]>>(
  a: PartialAnswers,
  key: K,
  values: readonly V[],
): V[] {
  const ok = values.filter((value) => flagErrors({ ...a, [key]: value }).length === 0);
  return ok.length ? ok : [...values];
}

async function ask<T>(prompt: Promise<T | symbol>): Promise<Exclude<T, symbol>> {
  const value = await prompt;
  if (p.isCancel(value)) throw CANCELLED;
  return value as Exclude<T, symbol>;
}

/** The choices as aligned "label: value" lines (summary box, dry run). */
export function summaryLines(a: Answers): string[] {
  const lines: [string, string][] = [['Project', `${a.name}  (./${a.name})`]];
  if (isNextAlone(a)) lines.push(['Build', 'Full stack: Next.js alone (API inside Next)']);
  else if (isMonorepo(a)) lines.push(['Build', `Full stack: ${LABELS.front[a.front!]} + ${LABELS.back[a.back!]} (Turborepo)`]);
  else if (isFolders(a)) {
    lines.push(['Build', `Full stack: ${LABELS.front[a.front!]} + ${LABELS.back[a.back!]} (two folders: web/ + api/)`]);
  }
  else if (a.kind === 'backend') lines.push(['Build', `Backend only: ${LABELS.back[a.back!]}`]);
  else lines.push(['Build', `Frontend only: ${LABELS.front[a.front!]}`]);
  if (a.back) lines.push(['Database', LABELS.db[a.db]]);
  if (a.back) lines.push(['Backend extras', a.backExtras.map((x) => LABELS.backExtras[x]).join(', ') || 'none']);
  if (a.front) lines.push(['Frontend extras', a.frontExtras.map((x) => LABELS.frontExtras[x]).join(', ') || 'none']);
  if (usesJs(a)) lines.push(['Package manager', a.pm]);
  lines.push(['Install now', a.install ? 'yes' : 'no'], ['Git', a.git ? 'yes' : 'no']);
  const width = Math.max(...lines.map(([k]) => k.length));
  return lines.map(([k, v]) => `${k.padEnd(width)}  ${v}`);
}

/** Any JavaScript app in the project (the package manager question only matters then). */
export const usesJs = (a: Pick<Answers, 'front' | 'back'>) => a.front !== null || (a.back !== null && a.back !== 'fastapi');

export async function promptAnswers(given: PartialAnswers, env: { cwd: string; userAgent?: string }): Promise<Answers | null> {
  const a: PartialAnswers = { ...given };
  try {
    if (a.name === undefined) {
      const name = await ask(
        p.text({
          message: 'Project name',
          placeholder: 'my-app',
          defaultValue: 'my-app',
          validate: (value) => {
            const name = value?.trim() || 'my-app';
            const target = resolve(env.cwd, name);
            return nameError(name) ?? targetError(target, shownPath(env.cwd, target)) ?? undefined;
          },
        }),
      );
      a.name = name.trim() || 'my-app';
    }

    if (a.kind === undefined) {
      // Only the kinds the flags allow (no "Backend only" after --front…): the answers can't end up invalid.
      const kinds = allowed(a, 'kind', KINDS);
      a.kind =
        kinds.length === 1
          ? kinds[0]
          : await ask<Kind>(
              p.select({
                message: 'What are you building?',
                options: KIND_OPTIONS.filter((o) => kinds.includes(o.value)),
              }),
            );
    }

    if (a.kind === 'fullstack') {
      const shape = a.back === 'next' ? 'alone' : a.back || a.front === 'vite' || a.layout ? 'separate' : null;
      const chosen =
        shape ??
        (await ask<'alone' | 'separate'>(
          p.select({
            message: 'Full stack shape',
            options: [
              { value: 'alone', label: 'Next.js alone', hint: 'one app, API inside Next' },
              { value: 'separate', label: 'Separate frontend + backend', hint: 'a web app and an API' },
            ],
          }),
        ));
      if (chosen === 'alone') {
        a.front = 'next';
        a.back = 'next';
      } else {
        a.front ??= await ask(
          p.select({
            message: 'Frontend',
            options: [
              { value: 'next' as const, label: 'Next.js' },
              { value: 'vite' as const, label: 'Vite (React)', hint: 'single-page app' },
            ],
          }),
        );
        a.back ??= await ask(
          p.select({
            message: 'Backend',
            options: [
              { value: 'nest' as const, label: 'NestJS' },
              { value: 'express' as const, label: 'Express' },
              { value: 'fastapi' as const, label: 'FastAPI', hint: 'Python' },
            ],
          }),
        );
        a.layout ??= await ask<Layout>(
          p.select({
            message: 'How should the two apps live?',
            options: LAYOUTS.map((value) => ({ value, label: LABELS.layout[value] })),
            initialValue: 'turbo',
          }),
        );
      }
    } else if (a.kind === 'frontend') {
      a.front ??= await ask(
        p.select({
          message: 'Frontend',
          options: [
            { value: 'next' as const, label: 'Next.js' },
            { value: 'vite' as const, label: 'Vite (React)', hint: 'single-page app' },
          ],
        }),
      );
    } else if (a.back === undefined) {
      // No FastAPI after --pm (a FastAPI backend has no JavaScript app).
      const backs = allowed(a, 'back', ['nest', 'express', 'fastapi'] as const);
      a.back = await ask(
        p.select({
          message: 'Backend',
          options: BACK_OPTIONS.filter((o) => backs.includes(o.value)),
        }),
      );
    }

    if (a.kind !== 'frontend' && a.db === undefined) {
      // No "None" when --back-extras asked for example or auth.
      const dbs = allowed(a, 'db', DBS);
      a.db = await ask<Db>(
        p.select({
          message: 'Database',
          options: DB_OPTIONS.filter((o) => dbs.includes(o.value)),
        }),
      );
    }

    if (a.back && a.backExtras === undefined) {
      const offered = BACK_EXTRAS.filter((x) => a.db !== 'none' || !DB_EXTRAS.includes(x));
      a.backExtras = await ask<BackExtra[]>(
        p.multiselect({
          message: 'Backend extras',
          options: offered.map((x) => ({ value: x, label: LABELS.backExtras[x] })),
          initialValues: DEFAULT_BACK_EXTRAS.filter((x) => offered.includes(x)),
          required: false,
        }),
      );
    }

    if (a.front && a.frontExtras === undefined) {
      a.frontExtras = await ask<FrontExtra[]>(
        p.multiselect({
          message: 'Frontend extras',
          options: FRONT_EXTRAS.map((x) => ({ value: x, label: LABELS.frontExtras[x] })),
          initialValues: [...DEFAULT_FRONT_EXTRAS],
          required: false,
        }),
      );
    }

    if (a.pm === undefined && usesJs({ front: a.front ?? null, back: a.back ?? null })) {
      a.pm = await ask<Pm>(
        p.select({
          message: 'Package manager',
          options: [
            { value: 'npm', label: 'npm' },
            { value: 'pnpm', label: 'pnpm' },
          ],
          initialValue: detectPm(env.userAgent),
        }),
      );
    }

    a.install ??= await ask(p.confirm({ message: 'Install dependencies now?', initialValue: true }));
    a.git ??= await ask(p.confirm({ message: 'Initialise a git repository?', initialValue: true }));

    const answers = resolveAnswers(a, env);
    p.note(summaryLines(answers).join('\n'), 'Summary');
    const go = await ask(p.confirm({ message: `Create ${answers.name}?`, initialValue: true }));
    return go ? answers : null;
  } catch (error) {
    if (error === CANCELLED) return null;
    throw error;
  }
}
