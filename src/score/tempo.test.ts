import { expect, test } from 'vitest';
import { bpmAt, secondsLong, speedFor, speedInTitle, tempoName, tempoRange } from './tempo.ts';

test.each([
  [40, 'largo'],
  [66, 'adagio'],
  [92, 'andante'],
  [110, 'moderato'],
  [140, 'allegro'],
  [200, 'presto'],
])('calls %i beats a minute %s', (bpm, name) => {
  expect(tempoName(bpm)).toBe(name);
});

test('offers half to one and a half times the speed of the song', () => {
  expect(tempoRange(95.7)).toEqual({ own: 96, least: 48, most: 143 });
  expect(tempoRange(1)).toEqual({ own: 1, least: 1, most: 1 });
});

test('goes back to exactly the speed of the song', () => {
  expect(speedFor(96, 95.7)).toBe(1);
  expect(speedFor(60, 120)).toBe(0.5);
  expect(speedFor(10, 120)).toBe(0.5);
  expect(speedFor(500, 120)).toBe(1.5);
});

test.each([
  ['I. Allegro moderato', 116],
  ['II. Adagio', 70],
  ['Adaggio', 70],
  ['ALLEGRO MA NON TROPPO', 132],
  ['Menuetto', undefined],
  ['Constructor', undefined],
  [undefined, undefined],
])('finds the speed in the title %s', (title, bpm) => {
  expect(speedInTitle(title)).toBe(bpm);
});

const twoSpeeds = {
  bpm: 120,
  measures: 4,
  meters: [{ measure: 0, beats: 4, beatType: 4 as const }],
  movements: [{ measure: 0 }, { measure: 2, bpm: 60 }, { measure: 3 }],
};

test('keeps the speed of a movement until another one has its own', () => {
  expect([0, 1, 2, 3].map((measure) => bpmAt(twoSpeeds, measure))).toEqual([120, 120, 60, 60]);
  expect(secondsLong(twoSpeeds)).toBeCloseTo(4 + 8);
});
