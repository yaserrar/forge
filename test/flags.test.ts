import { describe, expect, it } from 'vitest';
import { ForgeError } from '../src/answers';
import { helpText, parseFlags } from '../src/flags';

describe('parseFlags', () => {
  it('refuses none mixed with extras', () => {
    expect(() => parseFlags(['--back-extras', 'none,auth'])).toThrow(/none cannot be combined with other extras/);
    expect(parseFlags(['--back-extras', 'none']).partial.backExtras).toEqual([]);
  });

  it('reads the name and every choice', () => {
    const f = parseFlags([
      'shop',
      '--kind',
      'fullstack',
      '--front',
      'vite',
      '--back',
      'fastapi',
      '--db',
      'sqlite',
      '--back-extras',
      'example, auth,ci',
      '--front-extras=query,icons',
      '--pm',
      'pnpm',
      '--no-install',
      '--no-git',
      '-y',
      '--dry-run',
    ]);
    expect(f).toEqual({
      partial: {
        name: 'shop',
        kind: 'fullstack',
        front: 'vite',
        back: 'fastapi',
        db: 'sqlite',
        backExtras: ['example', 'auth', 'ci'],
        frontExtras: ['query', 'icons'],
        pm: 'pnpm',
        install: false,
        git: false,
      },
      yes: true,
      dryRun: true,
      help: false,
      version: false,
    });
  });

  it('leaves unanswered questions undefined', () => {
    expect(parseFlags([]).partial).toEqual({});
    expect(parseFlags(['--install', '--git']).partial).toEqual({ install: true, git: true });
  });

  it('accepts "none" and an empty list for extras', () => {
    expect(parseFlags(['--back-extras', 'none']).partial.backExtras).toEqual([]);
    expect(parseFlags(['--front-extras=']).partial.frontExtras).toEqual([]);
    expect(parseFlags(['--front-extras', 'icons,icons']).partial.frontExtras).toEqual(['icons']);
  });

  it('knows -h / -v', () => {
    expect(parseFlags(['-h']).help).toBe(true);
    expect(parseFlags(['--version']).version).toBe(true);
  });

  it.each([
    [['--nope'], /Unknown option '--nope'/],
    [['--kind', 'mobile'], /--kind must be one of fullstack, backend, frontend/],
    [['--front', 'angular'], /--front must be one of next, vite/],
    [['--back', 'django'], /--back must be one of/],
    [['--db', 'mysql'], /--db must be one of postgres, sqlite, none/],
    [['--pm', 'yarn'], /--pm must be one of npm, pnpm/],
    [['--back-extras', 'auth,graphql'], /unknown graphql/],
    [['--front-extras', 'redux'], /unknown redux/],
    [['a', 'b'], /Expected one project name/],
    [['--install', '--no-install'], /cannot be used together/],
    [['--git', '--no-git'], /cannot be used together/],
    [['--kind'], /argument missing|requires a value|--kind/],
  ])('refuses %j', (argv, match) => {
    expect(() => parseFlags(argv)).toThrow(ForgeError);
    expect(() => parseFlags(argv)).toThrow(match);
  });
});

describe('helpText', () => {
  it('lists every option and the version', () => {
    const text = helpText('1.2.3');
    expect(text).toContain('forge 1.2.3');
    for (const flag of ['--kind', '--front', '--back', '--db', '--back-extras', '--front-extras', '--pm', '--no-install', '--no-git', '--yes', '--dry-run', '--help', '--version']) {
      expect(text).toContain(flag);
    }
  });
});
