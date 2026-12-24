import { describe, expect, it } from 'vitest';
import {
  type Answers,
  answersErrors,
  detectPm,
  flagErrors,
  ForgeError,
  inferKind,
  isMonorepo,
  isNextAlone,
  nameError,
  type PartialAnswers,
  partialErrors,
  resolveAnswers,
} from '../src/answers';
import { allowed } from '../src/prompts';

const env = { cwd: '/work' };
const resolveP = (p: PartialAnswers) => resolveAnswers(p, env);
const fails = (p: PartialAnswers, match: RegExp) => {
  expect(() => resolveP(p)).toThrow(ForgeError);
  expect(() => resolveP(p)).toThrow(match);
};

describe('nameError', () => {
  it.each(['my-app', 'api', 'a1', 'shop.v2', 'my_app'])('accepts %s', (name) => expect(nameError(name)).toBeNull());
  it.each(['', 'My-App', '-app', '.app', '_app', 'my app', 'app/x', 'app.', 'a..b', 'node_modules', 'é', 'a'.repeat(215)])(
    'refuses "%s"',
    (name) => expect(nameError(name)).not.toBeNull(),
  );
});

describe('detectPm', () => {
  it('uses pnpm when pnpm launched forge, npm otherwise', () => {
    expect(detectPm('pnpm/10.2.0 npm/? node/v24.0.0 darwin arm64')).toBe('pnpm');
    expect(detectPm('npm/11.8.0 node/v24.13.1 darwin arm64')).toBe('npm');
    expect(detectPm('yarn/1.22.0 npm/? node/v24')).toBe('npm');
    expect(detectPm(undefined)).toBe('npm');
  });
});

describe('resolveAnswers: defaults', () => {
  it('nothing given → Next.js full stack alone with postgres and default extras', () => {
    expect(resolveP({})).toEqual<Answers>({
      name: 'my-app',
      dir: '/work/my-app',
      kind: 'fullstack',
      front: 'next',
      back: 'next',
      db: 'postgres',
      backExtras: ['example', 'ratelimit', 'auth'],
      frontExtras: ['query', 'shadcn', 'forms', 'icons'],
      layout: null,
      pm: 'npm',
      install: true,
      git: true,
    });
  });

  it('infers the kind from the flags given', () => {
    expect(resolveP({ back: 'fastapi' })).toMatchObject({ kind: 'backend', front: null, back: 'fastapi' });
    expect(resolveP({ front: 'vite' })).toMatchObject({ kind: 'frontend', front: 'vite', back: null, db: 'none' });
    expect(resolveP({ front: 'vite', back: 'nest' })).toMatchObject({ kind: 'fullstack' });
    expect(resolveP({ back: 'next' })).toMatchObject({ kind: 'fullstack', front: 'next', back: 'next' });
    expect(resolveP({ front: 'vite', db: 'sqlite' })).toMatchObject({ kind: 'fullstack', back: 'nest' });
  });

  it('fills the missing side of a full stack', () => {
    expect(resolveP({ kind: 'fullstack', front: 'vite' })).toMatchObject({ back: 'nest' });
    expect(resolveP({ kind: 'fullstack', back: 'fastapi' })).toMatchObject({ front: 'next' });
    expect(resolveP({ kind: 'backend' })).toMatchObject({ back: 'nest' });
    expect(resolveP({ kind: 'frontend' })).toMatchObject({ front: 'next', db: 'none', backExtras: [] });
  });

  it('drops extras that do not apply and orders/dedupes the rest', () => {
    expect(resolveP({ kind: 'backend', back: 'express' }).frontExtras).toEqual([]);
    expect(resolveP({ kind: 'frontend', front: 'vite' }).backExtras).toEqual([]);
    expect(resolveP({ back: 'nest', backExtras: ['ci', 'auth', 'ci'] }).backExtras).toEqual(['auth', 'ci']);
    expect(resolveP({ back: 'nest', backExtras: ['ci', 'docker', 'auth', 'ratelimit', 'example'] }).backExtras).toEqual([
      'example',
      'ratelimit',
      'auth',
      'docker',
      'ci',
    ]);
    // db none: the default extras lose example and auth (both need a database)
    expect(resolveP({ back: 'nest', db: 'none' }).backExtras).toEqual(['ratelimit']);
  });

  it('keeps explicit pm / install / git and the launcher pm', () => {
    expect(resolveP({ pm: 'pnpm', install: false, git: false })).toMatchObject({ pm: 'pnpm', install: false, git: false });
    expect(resolveAnswers({}, { cwd: '/w', userAgent: 'pnpm/10 node/v24' }).pm).toBe('pnpm');
  });
});

describe('resolveAnswers: invalid combinations exit with a clear message', () => {
  it.each<[string, PartialAnswers, RegExp]>([
    ['bad name', { name: 'My App' }, /Invalid name/],
    ['--front with backend', { kind: 'backend', front: 'vite' }, /--front does not apply/],
    ['--back with frontend', { kind: 'frontend', back: 'nest' }, /--back does not apply/],
    ['--db with frontend', { kind: 'frontend', db: 'postgres' }, /no database/],
    ['--back-extras with frontend', { kind: 'frontend', backExtras: ['ci'] }, /--back-extras does not apply/],
    ['--front-extras with backend', { kind: 'backend', frontExtras: ['query'] }, /--front-extras does not apply/],
    ['--back next with backend', { kind: 'backend', back: 'next' }, /--back next/],
    ['--back next with frontend', { kind: 'frontend', back: 'next' }, /--back/],
    ['--back next with vite', { back: 'next', front: 'vite' }, /has its own frontend/],
    ['example without db', { back: 'nest', db: 'none', backExtras: ['example'] }, /example needs a database/],
    ['auth without db', { back: 'fastapi', db: 'none', backExtras: ['auth'] }, /auth needs a database/],
    ['example and auth without db', { back: 'express', db: 'none', backExtras: ['example', 'auth'] }, /example and auth need a database/],
  ])('%s', (_label, partial, match) => fails(partial, match));

  it('reports every problem at once', () => {
    expect(partialErrors({ name: 'X', kind: 'backend', front: 'vite', db: 'none', backExtras: ['auth'] })).toHaveLength(3);
  });

  it('answersErrors catches incomplete answers', () => {
    const base = resolveP({});
    expect(answersErrors({ ...base, back: null })).toContain('A full-stack project needs a frontend and a backend.');
    expect(answersErrors({ ...base, kind: 'backend', front: null, back: null, frontExtras: [] })).toContain(
      'A backend-only project needs --back.',
    );
    expect(answersErrors({ ...base, kind: 'frontend', front: null, back: null, db: 'none', backExtras: [] })).toContain(
      'A frontend-only project needs --front.',
    );
    expect(answersErrors({ ...base, dir: '' })).toContain('Missing target folder.');
  });
});

describe('inferred kind follows the same rules as an explicit one', () => {
  it('infers from every flag (--db and --back-extras make it full stack)', () => {
    expect(inferKind({ back: 'fastapi' })).toBe('backend');
    expect(inferKind({ front: 'vite' })).toBe('frontend');
    expect(inferKind({ front: 'vite', db: 'none' })).toBe('frontend');
    expect(inferKind({ front: 'vite', db: 'sqlite' })).toBe('fullstack');
    expect(inferKind({ front: 'vite', backExtras: ['ci'] })).toBe('fullstack');
    expect(inferKind({ back: 'next' })).toBe('fullstack');
  });

  it('refuses a flag the inferred kind ignores, and says which kind it inferred', () => {
    fails({ back: 'fastapi', frontExtras: ['query'] }, /--front-extras does not apply/);
    fails({ back: 'fastapi', frontExtras: ['query'] }, /No --kind given: the flags make this backend only \(--kind backend\)/);
    expect(resolveP({ back: 'fastapi', frontExtras: [] }).kind).toBe('backend');
  });

  it('--pm does not apply to a FastAPI or Go backend', () => {
    fails({ back: 'fastapi', pm: 'pnpm' }, /--pm does not apply to a FastAPI backend/);
    fails({ kind: 'backend', back: 'fastapi', pm: 'npm' }, /--pm does not apply/);
    expect(flagErrors({ kind: 'fullstack', back: 'fastapi', pm: 'pnpm' })).toEqual([]);
    fails({ back: 'go', pm: 'pnpm' }, /--pm does not apply to a Go backend/);
    expect(flagErrors({ kind: 'fullstack', back: 'go', pm: 'pnpm' })).toEqual([]);
    // Complete answers always carry a pm: a FastAPI backend from the defaults stays valid.
    expect(resolveP({ kind: 'backend', back: 'fastapi' }).pm).toBe('npm');
  });
});

describe('prompts only offer what the flags allow', () => {
  it('kinds', () => {
    expect(allowed({ front: 'vite' }, 'kind', ['fullstack', 'backend', 'frontend'])).toEqual(['fullstack', 'frontend']);
    expect(allowed({ frontExtras: ['query'] }, 'kind', ['fullstack', 'backend', 'frontend'])).toEqual(['fullstack', 'frontend']);
    expect(allowed({ db: 'postgres' }, 'kind', ['fullstack', 'backend', 'frontend'])).toEqual(['fullstack', 'backend']);
    expect(allowed({ back: 'nest' }, 'kind', ['fullstack', 'backend', 'frontend'])).toEqual(['fullstack', 'backend']);
    expect(allowed({ front: 'vite', db: 'sqlite' }, 'kind', ['fullstack', 'backend', 'frontend'])).toEqual(['fullstack']);
    expect(allowed({ back: 'next' }, 'kind', ['fullstack', 'backend', 'frontend'])).toEqual(['fullstack']);
  });

  it('databases and backends', () => {
    expect(allowed({ kind: 'backend', backExtras: ['auth'] }, 'db', ['postgres', 'sqlite', 'none'])).toEqual(['postgres', 'sqlite']);
    expect(allowed({ kind: 'backend', pm: 'pnpm' }, 'back', ['nest', 'express', 'fastapi', 'go'])).toEqual(['nest', 'express']);
  });
});

describe('layout helpers', () => {
  it('tells Next alone from the monorepo', () => {
    expect(isNextAlone({ kind: 'fullstack', back: 'next' })).toBe(true);
    expect(isMonorepo({ kind: 'fullstack', back: 'next' })).toBe(false);
    expect(isMonorepo({ kind: 'fullstack', back: 'fastapi' })).toBe(true);
    expect(isMonorepo({ kind: 'backend', back: 'fastapi' })).toBe(false);
  });
});
