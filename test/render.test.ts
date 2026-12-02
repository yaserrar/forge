import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  controlLines,
  fileTree,
  isRootOnly,
  outputPath,
  renderLayers,
  shownPath,
  targetError,
  writeFiles,
} from '../src/engine/render';

const root = mkdtempSync(join(tmpdir(), 'forge-render-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

function put(path: string, content: string) {
  const full = join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

put('t/base/README.md', 'base readme\n');
put('t/base/keep.txt', 'from base\n');
put('t/base/_gitignore', 'node_modules\n');
put('t/base/_npmrc', 'engine-strict=true\n');
put('t/base/_github/workflows/ci.yml', 'on: push\n');
put('t/base/_env.example', 'IGNORED=1\n');
put('t/base/src/__name__.ts', 'export {};\n');
put('t/base/hello.txt.eta', 'Hello <%= it.name %>!\n');
put('t/base/optional.txt', 'only in base\n');
put(
  't/base/cond.ts.eta',
  [
    "import a from 'a';",
    '<% if (it.extra) { %>',
    "import b from 'b';",
    '<% } %>',
    '',
    'export const list = [',
    '  <% for (const x of it.items) { %>',
    "  '<%= x %>',",
    '  <% } %>',
    '];',
    '',
  ].join('\n'),
);
put('t/over/README.md', 'over readme\n');
put('t/over/optional.txt.eta', '<% if (it.extra) { %>\nkept\n<% } %>\n');
put('t/over/empty.txt.eta', '   \n<% /* nothing */ %>\n');

const render = (layers: string[], data: Record<string, unknown>) =>
  renderLayers({ layers, data, slug: 'shop', root: join(root, 't') });
const text = (files: ReturnType<typeof render>, path: string) => files.get(path)?.data.toString();

describe('renderLayers', () => {
  it('applies layers in order: later files win', () => {
    const files = render(['base', 'over'], { name: 'shop', extra: true, items: [] });
    expect(text(files, 'README.md')).toBe('over readme\n');
    expect(text(files, 'keep.txt')).toBe('from base\n');
  });

  it('renders .eta files and drops the suffix', () => {
    const files = render(['base'], { name: 'Shop', extra: false, items: [] });
    expect(text(files, 'hello.txt')).toBe('Hello Shop!\n');
    expect(files.has('hello.txt.eta')).toBe(false);
  });

  it('renames _gitignore, _npmrc, _github and __name__, and ignores _env.example', () => {
    const paths = [...render(['base'], { name: 'x', extra: false, items: [] }).keys()].sort();
    expect(paths).toEqual([
      '.github/workflows/ci.yml',
      '.gitignore',
      '.npmrc',
      'README.md',
      'cond.ts',
      'hello.txt',
      'keep.txt',
      'optional.txt',
      'src/shop.ts',
    ]);
  });

  it('control lines leave no blank line or indentation behind; output tags keep their text', () => {
    const on = render(['base'], { name: 'x', extra: true, items: ['a', 'b'] });
    expect(text(on, 'cond.ts')).toBe("import a from 'a';\nimport b from 'b';\n\nexport const list = [\n  'a',\n  'b',\n];\n");
    const off = render(['base'], { name: 'x', extra: false, items: [] });
    expect(text(off, 'cond.ts')).toBe("import a from 'a';\n\nexport const list = [\n];\n");
    expect(text(off, 'hello.txt')).toBe('Hello x!\n'); // <%= %> at the end of a line keeps its newline
  });

  it('an empty rendered file is not written and removes the earlier layer’s file', () => {
    const files = render(['base', 'over'], { name: 'x', extra: false, items: [] });
    expect(files.has('empty.txt')).toBe(false);
    expect(files.has('optional.txt')).toBe(false);
    expect(text(render(['base', 'over'], { name: 'x', extra: true, items: [] }), 'optional.txt')).toBe('kept\n');
  });

  it('skips paths the caller excludes', () => {
    const files = renderLayers({
      layers: ['base'],
      data: { name: 'x', extra: false, items: [] },
      slug: 'shop',
      root: join(root, 't'),
      skip: isRootOnly,
    });
    expect(files.has('.gitignore')).toBe(false);
    expect(files.has('.npmrc')).toBe(false);
    expect(files.has('.github/workflows/ci.yml')).toBe(false);
    expect(files.has('README.md')).toBe(true);
  });

  it('fails clearly on a missing layer or a broken template', () => {
    expect(() => render(['nope'], {})).toThrow(/template layer "nope" does not exist/);
    put('t/broken/x.txt.eta', '<%= it.missing.deep %>\n');
    expect(() => render(['broken'], {})).toThrow(/cannot render broken\/x.txt.eta/);
  });
});

describe('helpers', () => {
  it('outputPath', () => {
    expect(outputPath('_github/workflows/ci.yml.eta', 'a')).toBe('.github/workflows/ci.yml');
    expect(outputPath('app/__init__.py', 'a')).toBe('app/__init__.py');
    expect(outputPath('src/__name__/x.ts', 'shop')).toBe('src/shop/x.ts');
  });

  it('controlLines only rewrites lines that hold nothing but an evaluate tag', () => {
    expect(controlLines('  <% if (a) { %>\nx <%= y %>\n<%~ z %>\n')).toBe('<% if (a) { -%>\nx <%= y %>\n<%~ z %>\n');
  });

  it('isRootOnly', () => {
    expect(isRootOnly('.github/workflows/ci.yml')).toBe(true);
    expect(isRootOnly('docker-compose.yml')).toBe(true);
    expect(isRootOnly('Dockerfile')).toBe(false);
    expect(isRootOnly('src/.gitignore')).toBe(false);
  });

  it('writeFiles writes nested files with their mode; targetError and fileTree', () => {
    const out = join(root, 'out');
    expect(targetError(out)).toBeNull();
    writeFiles(out, new Map([
      ['a/b.txt', { data: 'b', mode: 0o644 }],
      ['run.sh', { data: '#!/bin/sh\n', mode: 0o755 }],
    ]));
    expect(readFileSync(join(out, 'a/b.txt'), 'utf8')).toBe('b');
    expect(statSync(join(out, 'run.sh')).mode & 0o111).not.toBe(0);
    expect(targetError(out)).toMatch(/not empty/);
    expect(targetError(join(out, 'run.sh'))).toMatch(/not a folder/);
    expect(targetError(out, shownPath(root, out))).toBe('./out already exists and is not empty. Pick another name or empty it first.');
    expect(shownPath(root, root)).toBe('.');
    expect(shownPath(join(root, 'elsewhere'), out)).toBe(out);
    expect(fileTree(['b/c.txt', 'a.txt', 'b/d/e.txt'])).toBe('a.txt\nb/\n  c.txt\n  d/\n    e.txt');
  });

  it.skipIf(process.getuid?.() === 0)('targetError refuses a folder it cannot write', () => {
    const ro = join(root, 'ro');
    mkdirSync(join(ro, 'empty'), { recursive: true });
    chmodSync(join(ro, 'empty'), 0o555);
    chmodSync(ro, 0o555);
    try {
      expect(targetError(join(ro, 'x', 'y'), './ro/x/y')).toBe(`Cannot create ./ro/x/y: ${ro} is not writable.`);
      expect(targetError(join(ro, 'empty'), './ro/empty')).toMatch(/Cannot write into \.\/ro\/empty/);
    } finally {
      chmodSync(ro, 0o755);
      chmodSync(join(ro, 'empty'), 0o755);
    }
  });
});
