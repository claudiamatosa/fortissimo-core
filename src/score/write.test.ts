import { expect, test } from 'vitest';
import { pitchAt } from './spelling.ts';
import { MIDDLE_LINE, placeNear } from './write.ts';

const midi = (letter: string, near: number, fifths = 0) =>
  pitchAt(placeNear('CDEFGAB'.indexOf(letter), near, fifths), fifths).midi;

test.each([
  ['B', 71],
  ['C', 72],
  ['A', 69],
  ['E', 76],
  ['F', 65],
  ['G', 67],
])('starts %s nearest to the middle of the staff', (letter, expected) => {
  expect(midi(letter, MIDDLE_LINE)).toBe(expected);
});

test('follows the note before', () => {
  expect(midi('A', placeNear(0, 5 * 7 + 5, 0))).toBe(81);
  expect(midi('C', placeNear(6, 5 * 7, 0))).toBe(72);
});

test('stays in the range of the violin', () => {
  // Below the open G string there is nothing to go to.
  expect(midi('F', 3 * 7 + 4)).toBe(65);
  expect(midi('G', 3 * 7)).toBe(55);
  expect(midi('F', 9 * 7)).toBe(89);
});

test('follows the key', () => {
  expect(midi('F', MIDDLE_LINE, 1)).toBe(66);
  expect(midi('B', MIDDLE_LINE, -1)).toBe(70);
});
