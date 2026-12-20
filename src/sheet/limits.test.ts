import { expect, test } from 'vitest';
import { failureOfReadError, MOST_QUARTERS, SHEET_LIMITS } from './limits.ts';

test('has the limits of homr-web', () => {
  expect(SHEET_LIMITS).toEqual({ fileBytes: 209_715_200, files: 200 });
});

test('stops after ten minutes at 96 quarter notes a minute', () => {
  expect(MOST_QUARTERS).toBe(960);
});

test.each([
  ['no-music', 'no-music'],
  ['unreadable', 'unreadable'],
  ['too-large', 'too-large'],
  ['model', 'reading-download'],
  ['memory', 'failed'],
  ['something-new', 'failed'],
  ['constructor', 'failed'],
  [undefined, 'failed'],
])('turns the homr-web error %s into %s', (kind, reason) => {
  expect(failureOfReadError(kind)).toBe(reason);
});
