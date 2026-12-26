import { expect, test } from 'vitest';
import { evenGrid, gridOf } from './grid.ts';
import { secondsLong } from './tempo.ts';
import type { Score } from './types.ts';

const score: Score = {
  bpm: 120,
  key: { tonic: 0, minor: false, fifths: 0, scale: [] },
  meters: [{ measure: 0, beats: 4, beatType: 4 }],
  measures: 3,
  notes: [],
};

test('beats are even where no movement changes the speed', () => {
  expect(gridOf(score)).toEqual(evenGrid(score));
});

test('beats follow the speed of each movement', () => {
  const slower = { ...score, movements: [{ measure: 0 }, { measure: 2, bpm: 60 }] };
  const { beats } = gridOf(slower);
  expect(beats.slice(6, 11)).toEqual([3, 3.5, 4, 5, 6]);
  expect(beats.at(-1)).toBeCloseTo(secondsLong(slower));
});
