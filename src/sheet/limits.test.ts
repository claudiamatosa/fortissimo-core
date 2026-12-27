import { expect, test } from 'vitest';
import { failureOfReadError, isHardToRead, isTooLongToRead, MOST_QUARTERS, SHEET_LIMITS } from './limits.ts';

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

test.each([
  ['the music fits', { done: 1, total: 2, quarters: MOST_QUARTERS }, false],
  ['the music is too long and pages are left', { done: 1, total: 2, quarters: MOST_QUARTERS + 1 }, true],
  ['the music is too long after the last page', { done: 2, total: 2, quarters: MOST_QUARTERS + 1 }, false],
  ['how much music there is is not known', { done: 1, total: 2 }, false],
])('stops reading or goes on when %s', (_, page, stops) => {
  expect(isTooLongToRead(page)).toBe(stops);
});

test.each([
  [[], false],
  [['empty-page', 'scaled-down'], false],
  [['empty-page', 'low-resolution'], true],
])('with the warnings %j, a piece being hard to read is %s', (kinds, isHard) => {
  expect(isHardToRead(kinds.map((kind) => ({ kind })))).toBe(isHard);
});
