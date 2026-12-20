import { expect, test } from 'vitest';
import { barStart } from './bars.ts';
import { keyWith } from './keys.ts';
import { keyAt, keyAtTick, movementAt, movementRanges, nextPart, partStart, previousPart } from './movements.ts';
import type { Movement, Score } from './types.ts';

const G_MAJOR = keyWith(1, false);
const G_MINOR = keyWith(-2, true);
const D_MAJOR = keyWith(2, false);
const movements: Movement[] = [
  { measure: 0, title: 'Tema' },
  { measure: 8, title: 'Var. I', key: G_MINOR },
  { measure: 16, title: 'Var. II' },
  { measure: 24, key: D_MAJOR },
];
const score: Pick<Score, 'key' | 'movements' | 'meters' | 'measures'> = {
  key: G_MAJOR,
  movements,
  meters: [{ measure: 0, beats: 3, beatType: 4 }],
  measures: 30,
};

test('gives the key of the score until a movement changes it, and carries it on through movements without one', () => {
  expect(keyAt(score, 0)).toBe(G_MAJOR);
  expect(keyAt(score, 7)).toBe(G_MAJOR);
  expect(keyAt(score, 8)).toBe(G_MINOR);
  expect(keyAt(score, 20)).toBe(G_MINOR);
  expect(keyAt(score, 29)).toBe(D_MAJOR);
  expect(keyAt({ key: G_MAJOR }, 12)).toBe(G_MAJOR);
});

test('gives the same key from a moment in the music as from its bar', () => {
  for (const measure of [0, 7, 8, 16, 24, 29]) {
    expect(keyAtTick(score, barStart(score, measure))).toBe(keyAt(score, measure));
    expect(keyAtTick(score, barStart(score, measure + 1) - 1)).toBe(keyAt(score, measure));
  }
});

test('finds the movement a bar is in', () => {
  expect(movementAt(score, 3)?.title).toBe('Tema');
  expect(movementAt(score, 17)?.title).toBe('Var. II');
  expect(movementAt({ movements: [{ measure: 4 }] }, 2)).toBeUndefined();
  expect(movementAt({}, 2)).toBeUndefined();
});

test('divides the bars into movements, with any introduction before the first as one of its own', () => {
  expect(movementRanges({ measures: 30, movements: [{ measure: 0 }, { measure: 12 }] })).toEqual([
    { first: 0, last: 11 },
    { first: 12, last: 29 },
  ]);
  expect(movementRanges({ measures: 30 })).toEqual([{ first: 0, last: 29 }]);
  expect(movementRanges({ measures: 30, movements: [{ measure: 4 }, { measure: 12 }] })).toEqual([
    { first: 0, last: 3 },
    { first: 4, last: 11 },
    { first: 12, last: 29 },
  ]);
});

test('finds the start of the part a bar is in, and the parts after and before it', () => {
  const two = { movements: [{ measure: 0 }, { measure: 8 }], measures: 16 };
  expect(partStart(two, 10)).toBe(8);
  expect(partStart(two, 3)).toBe(0);
  expect(nextPart(two, 3)).toBe(8);
  expect(nextPart(two, 9)).toBeUndefined();
  expect(previousPart(two, 10)).toBe(8);
  expect(previousPart(two, 8)).toBe(0);
  expect(previousPart(two, 0)).toBeUndefined();
});
