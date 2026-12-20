import { expect, test } from 'vitest';
import { secondsAt, tickAt, writeRhythm } from './rhythm.ts';
import { SIXTEENTH as S } from './ticks.ts';

const grid = { beats: Array.from({ length: 64 }, (_, i) => i * 0.5), beatsPerBar: 4, bpm: 120 };
const sung = (starts: number[], length = 0.45) =>
  starts.map((start, i) => ({ start, end: start + length, midi: 60 + i }));

test('writes notes sung slightly off the beat as plain crotchets', () => {
  const notes = writeRhythm(sung([0.04, 0.47, 1.05, 1.52]), grid, 'Beginner');
  expect(notes.map((n) => [n.start, n.length])).toEqual([
    [0, 4],
    [4, 4],
    [8, 4],
    [12, 4],
  ]);
});

test('allows for a singer who is always a little late', () => {
  const late = sung(
    [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75].map((t) => t + 0.06),
    0.2,
  );
  expect(writeRhythm(late, grid, 'Expert').map((n) => n.start)).toEqual([0, 2, 4, 6, 8, 10, 12, 14]);
});

test('keeps real sixteenths for experts but not for beginners', () => {
  const run = sung([0, 0.125, 0.25, 0.375, 0.5], 0.12);
  expect(writeRhythm(run, grid, 'Expert').map((n) => n.start)).toEqual([0, 1, 2, 3, 4]);
  expect(writeRhythm(run, grid, 'Beginner').every((n) => n.start % 2 === 0)).toBe(true);
});

test('never overlaps two notes', () => {
  const notes = writeRhythm(sung([0, 0.1, 0.2, 0.9, 1.0, 1.4], 0.6), grid, 'Intermediate');
  notes.slice(1).forEach((n, i) => {
    expect(n.start).toBeGreaterThanOrEqual(notes[i].start + notes[i].length);
  });
});

test('holds a note through a short breath and writes a rest for a long one', () => {
  const [first, second] = writeRhythm(
    [
      { start: 0, end: 0.35, midi: 60 },
      { start: 0.5, end: 0.95, midi: 62 },
      { start: 4, end: 4.5, midi: 64 },
    ],
    grid,
    'Beginner',
  );
  expect(first.length).toBe(4);
  expect(second.start + second.length).toBeLessThan(32);
});

test('keeps the longer note when two land on the same beat', () => {
  const notes = writeRhythm(
    [
      { start: 0, end: 0.08, midi: 60 },
      { start: 0.08, end: 0.5, midi: 67 },
    ],
    grid,
    'Beginner',
  );
  expect(notes).toEqual([{ start: 0, length: 4, midi: 67 }]);
});

test('converts between written positions and seconds when the tempo drifts', () => {
  const drifting = { beats: [0, 0.5, 1.1, 1.8], beatsPerBar: 4, bpm: 100 };
  expect(secondsAt(drifting, 6 * S)).toBeCloseTo(0.8);
  expect(tickAt(drifting, 0.8)).toBeCloseTo(6 * S);
});

test('starts rests on a beat for beginners', () => {
  const [held] = writeRhythm(
    [
      { start: 0, end: 0.8, midi: 60 },
      { start: 4, end: 4.5, midi: 62 },
    ],
    grid,
    'Beginner',
  );
  expect(held.length).toBe(8);
});

test('does not write a one-beat breath as a rest for beginners', () => {
  const [held] = writeRhythm(
    [
      { start: 0, end: 0.5, midi: 60 },
      { start: 1, end: 1.5, midi: 62 },
    ],
    grid,
    'Beginner',
  );
  expect(held.length).toBe(8);
});
