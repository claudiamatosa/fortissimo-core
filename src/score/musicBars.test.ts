import { expect, test } from 'vitest';
import { mixedMeters } from '../test/scores.ts';
import { musicBars } from './musicBars.ts';

const D_MAJOR = { tonic: 2, minor: false, fifths: 2, scale: [2, 4, 6, 7, 9, 11, 1] };

test('starts the first bar with the key, time signature and speed, and marks where the time signature changes', () => {
  const bars = musicBars(mixedMeters(), [1]);
  expect(bars).toHaveLength(4);
  expect(bars[0]!.change).toEqual({ key: mixedMeters().key, meter: { measure: 0, beats: 4, beatType: 4 }, bpm: 120 });
  expect(bars[1]!.change).toBeUndefined();
  expect(bars[2]!.change).toEqual({ meter: { measure: 2, beats: 3, beatType: 8 } });
});

test('marks a new movement and its key', () => {
  const score = mixedMeters({ movements: [{ measure: 1, title: 'II. Andante', key: D_MAJOR }] });
  const bars = musicBars(score, [1]);
  expect(bars[1]).toMatchObject({ movement: 'II. Andante', change: { key: D_MAJOR } });
  expect(bars[0]!.movement).toBeUndefined();
});

test('puts every item in its bar, rests included', () => {
  const score = mixedMeters({ notes: [{ start: 960, length: 960, midi: 72 }] });
  const [first, second] = musicBars(score, [1]);
  expect(first!.lines[0]!.items.map((f) => f.item.start)).toEqual([0, 960, 1920]);
  expect(second!.lines[0]!.items.map((f) => f.item.start)).toEqual([3840]);
});

test('lists each violin asked for, each with its own fingering', () => {
  const score = mixedMeters({
    notes: [{ start: 0, length: 3840, midi: 72 }],
    other: { violin: 2, notes: [{ start: 0, length: 3840, midi: 55 }] },
  });
  const [first] = musicBars(score, [1, 2]);
  expect(first!.lines.map((l) => l.violin)).toEqual([1, 2]);
  expect(first!.lines[1]!.items[0]!.place).toMatchObject({ string: 'G', finger: 0 });
});

test('keeps the signs of a bar', () => {
  const [first] = musicBars(mixedMeters({ signs: { 0: ['repeat-start', 'repeat-end'] } }), [1]);
  expect(first).toMatchObject({ start: ['repeat-start'], end: ['repeat-end'] });
});

test('reads a dense piece quickly, in one pass over the notes', () => {
  const notes = Array.from({ length: 400 * 16 }, (_, i) => ({
    start: i * 240,
    length: 240,
    midi: 69 + (i % 7),
    ...(i % 4 === 0 && { spans: { slur: (i + 3) * 240 } }),
  }));
  const score = mixedMeters({ notes, measures: 400, meters: [{ measure: 0, beats: 4, beatType: 4 }] });
  const started = performance.now();
  const bars = musicBars(score, [1]);
  expect(performance.now() - started).toBeLessThan(400);
  expect(bars[0]!.lines[0]!.items[3]!.ends).toEqual(['slur']);
});

test('gives a new speed where a movement starts', () => {
  const score = { ...mixedMeters(), bpm: 120, movements: [{ measure: 0 }, { measure: 1, bpm: 60 }] };
  const bars = musicBars(score, [1]);
  expect(bars[0].change?.bpm).toBe(120);
  expect(bars[1].change?.bpm).toBe(60);
  expect(bars[2].change?.bpm).toBeUndefined();
});
