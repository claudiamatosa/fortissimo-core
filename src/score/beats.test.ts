import { expect, test } from 'vitest';
import { buildBeatGrid } from './beats.ts';

const every = (step: number, count: number, from = 0) => Array.from({ length: count }, (_, i) => from + i * step);

test('starts the grid on a bar line at or before the song starts', () => {
  const beats = every(0.5, 40, 1);
  const grid = buildBeatGrid(
    beats,
    beats.filter((_, i) => i % 4 === 2),
    22,
  );
  expect(grid.beats[0]).toBeCloseTo(0);
  expect(grid.beatsPerBar).toBe(4);
  expect(grid.bpm).toBeCloseTo(120);
});

test('recognises three beats in a bar', () => {
  const beats = every(0.5, 30);
  expect(
    buildBeatGrid(
      beats,
      beats.filter((_, i) => i % 3 === 0),
      15,
    ).beatsPerBar,
  ).toBe(3);
});

test('fills in beats the model missed', () => {
  const beats = every(0.5, 20).filter((_, i) => i !== 7 && i !== 8);
  const grid = buildBeatGrid(beats, [0, 2, 4.5 - 0.5, 6, 8], 10);
  expect(grid.beats[7]).toBeCloseTo(3.5);
  expect(grid.beats[8]).toBeCloseTo(4);
});

test('continues the grid past the end of the song', () => {
  const beats = every(0.5, 20);
  expect(buildBeatGrid(beats, [0, 2, 4, 6, 8], 12).beats.at(-1)).toBeGreaterThanOrEqual(12);
});

test('refuses to guess when there is no beat', () => {
  expect(() => buildBeatGrid([1], [], 60)).toThrow('No steady beat');
});
