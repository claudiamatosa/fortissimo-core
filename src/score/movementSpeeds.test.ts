import { expect, test } from 'vitest';
import { LONGEST_SHEET } from '../audio/limits.ts';
import { barStart } from './bars.ts';
import { asMarked, DEFAULT_BPM, lasts, withSpeeds } from './movementSpeeds.ts';
import { bpmAt, secondsLong } from './tempo.ts';
import type { Movement, Score } from './types.ts';

/** Bars of four quarters. */
const piece = (measures: number): Score => ({
  bpm: DEFAULT_BPM,
  key: { tonic: 0, minor: false, fifths: 0, scale: [] },
  meters: [{ measure: 0, beats: 4, beatType: 4 }],
  measures,
  notes: [],
  rests: [],
});
const withParts = (measures: number, movements: Movement[]) => ({ ...piece(measures), movements });
const speeds = (score: Score) => score.movements!.map(({ measure }) => bpmAt(score, measure));

test('takes speeds from titles, and the usual one where a title gives none', () => {
  const { score, tempos } = withSpeeds(
    withParts(12, [
      { measure: 0, title: 'I. Allegro moderato' },
      { measure: 4, title: 'II. Adagio' },
      { measure: 8, title: 'III. Menuetto' },
    ]),
    [],
  );
  expect(speeds(score)).toEqual([116, 70, 96]);
  expect(tempos).toEqual([
    { at: barStart(score, 4), bpm: 70 },
    { at: barStart(score, 8), bpm: 96 },
  ]);
  expect(lasts(score, tempos)).toBeCloseTo(secondsLong(score));
});

test('goes by a speed marked in the first bar before the title, and keeps marks further on', () => {
  const start = withParts(12, [
    { measure: 0, title: 'Allegro' },
    { measure: 4, title: 'Adagio' },
  ]);
  const marks = [
    { at: 0, bpm: 100 },
    { at: barStart(start, 4), bpm: 60 },
    { at: barStart(start, 6), bpm: 80 },
  ];
  const { score, tempos } = withSpeeds(start, marks);
  expect(speeds(score)).toEqual([100, 60]);
  expect(tempos).toEqual(marks.slice(1));
});

test('has no speeds for a piece without movements', () => {
  const score = piece(4);
  expect(withSpeeds(score, [])).toEqual({ score, tempos: [] });
});

test('lets slow movements take a piece past ten minutes, at the speeds in the titles', () => {
  // Nearly ten minutes at the usual speed: 960 quarters.
  const { score, tempos } = withSpeeds(
    withParts(238, [
      { measure: 0, title: 'Adagio' },
      { measure: 119, title: 'Andante' },
    ]),
    [],
  );
  expect(speeds(score)).toEqual([70, 88]);
  expect(lasts(score, tempos)).toBeGreaterThan(600);
});

test('raises all speeds by the same share where slow movements would go past the longest', () => {
  const start = withParts(238, [
    { measure: 0, title: 'Grave' },
    { measure: 200, title: 'Allegro' },
  ]);
  const { score, tempos } = withSpeeds(start, []);
  const [grave, allegro] = speeds(score);
  expect(grave).toBeGreaterThan(45);
  expect(allegro / grave).toBeCloseTo(132 / 45, 1);
  expect(lasts(score, tempos)).toBeLessThanOrEqual(LONGEST_SHEET);
  expect(lasts(score, tempos)).toBeGreaterThan(LONGEST_SHEET * 0.95);
});

test('fits any piece that fits at the speeds the file gives', () => {
  // Ten minutes at 200, then titles that are very slow.
  const start = withParts(499, [
    { measure: 0, title: 'Grave' },
    { measure: 250, title: 'Grave' },
  ]);
  const marks = [{ at: 0, bpm: 200 }];
  const { score, tempos } = asMarked(start, marks);
  expect(lasts(score, tempos)).toBeLessThanOrEqual(600);
  const timed = withSpeeds(start, marks);
  expect(lasts(timed.score, timed.tempos)).toBeLessThanOrEqual(LONGEST_SHEET);
});

test('keeps the speeds of the file where titles would make a piece too long at any share', () => {
  // Ten minutes at 400, which a movement goes on in unless its title gives it another speed.
  const start = withParts(1000, [{ measure: 0 }, { measure: 1, title: 'Grave' }]);
  const marks = [{ at: 0, bpm: 400 }];
  const timed = withSpeeds(start, marks);
  expect(lasts(timed.score, timed.tempos)).toBeLessThanOrEqual(LONGEST_SHEET);
  expect(timed).toEqual(asMarked(start, marks));
});

test('gives thousands of movements their speeds quickly', () => {
  const measures = 3000;
  const start = {
    ...withParts(
      measures,
      Array.from({ length: measures }, (_, measure) => ({ measure, title: 'Grave' })),
    ),
    meters: Array.from({ length: measures }, (_, measure) => ({
      measure,
      beats: 1 + (measure % 2),
      beatType: 4 as const,
    })),
  };
  const started = performance.now();
  withSpeeds(start, [{ at: 0, bpm: 400 }]);
  expect(performance.now() - started).toBeLessThan(1500);
});
