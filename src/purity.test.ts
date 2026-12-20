// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

const filesIn = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return path === join('src', 'test') ? [] : filesIn(path);
    return path.endsWith('.ts') && !path.endsWith('.test.ts') ? [path] : [];
  });
const shipped = filesIn('src').map((path) => ({
  path,
  code: readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, ''),
}));
const using = (pattern: RegExp) => shipped.filter(({ code }) => pattern.test(code)).map(({ path }) => path);

test('there is something to check', () => {
  expect(shipped.length).toBeGreaterThan(40);
});

test('nothing that is shipped needs Node', () => {
  expect(using(/from 'node:|\brequire\(|\bprocess\.|\bBuffer\b/)).toEqual([]);
});

test('nothing that is shipped brings a model runtime or a library of the app', () => {
  expect(using(/from '(onnxruntime|@tensorflow|@spotify|demucs|tesseract|react|@\/)/)).toEqual([]);
});

test('only the parser of a browser is used without being passed, in one place', () => {
  expect(using(/\b(DOMParser|XMLSerializer)\b/)).toEqual([join('src', 'score', 'xml.ts')]);
  expect(using(/\b(window|navigator|self|localStorage|indexedDB|caches)\./)).toEqual([]);
  expect(using(/\bdocument\.(body|head|createElement\(|getElementById|baseURI)/)).toEqual([]);
});

test('every import of a file names its extension, so that the built package runs in Node', () => {
  expect(using(/from '\.{1,2}\/[^']*(?<!\.ts|\.json)'/)).toEqual([]);
});
