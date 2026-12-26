import { expect, test } from 'vitest';
import { mixedMeters } from '../test/scores.ts';
import { readSheet } from './readScore.ts';
import { makeScore } from './score.ts';

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const crotchets = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ start: i * 960, length: 960, midi: 60 + i }));

test('copies a score the app made, unchanged', () => {
  const melody = Array.from({ length: 16 }, (_, i) => ({ start: i / 2, end: i / 2 + 0.45, midi: 67 + (i % 4) }));
  const score = makeScore(
    melody,
    { beats: Array.from({ length: 20 }, (_, i) => i / 2), beatsPerBar: 4, bpm: 120 },
    'Beginner',
  );
  expect(readSheet(copy(score))).toEqual(copy(score));
});

test('leaves out what it does not know', () => {
  const read = readSheet({ ...mixedMeters({ notes: crotchets(2) }), surprise: true });
  expect(read).not.toHaveProperty('surprise');
});

test.each([
  [
    'notes that overlap',
    {
      notes: [
        { start: 0, length: 960, midi: 60 },
        { start: 480, length: 960, midi: 62 },
      ],
    },
  ],
  ['a note after the last bar', { notes: [{ start: 1e7, length: 960, midi: 60 }] }],
  ['a pitch no instrument has', { notes: [{ start: 0, length: 960, midi: 200 }] }],
  ['no bars', { measures: 0 }],
  ['a first time signature after the start', { meters: [{ measure: 1, beats: 4, beatType: 4 }] }],
  ['a time signature over 7', { meters: [{ measure: 0, beats: 4, beatType: 7 }] }],
  ['a tempo of nothing', { bpm: 0 }],
])('refuses %s', (_, over) => {
  expect(() => readSheet(copy(mixedMeters(over as never)))).toThrow();
});

test('refuses what is not a score at all', () => {
  for (const value of [null, 'score', [], 3]) expect(() => readSheet(value)).toThrow();
});

test('drops movements that make no sense, and keeps the music', () => {
  const read = readSheet(copy(mixedMeters({ notes: crotchets(2), movements: [{ measure: 2 }, { measure: 1 }] })));
  expect(read.movements).toBeUndefined();
  expect(read.notes).toHaveLength(2);
});

test('keeps movements in order, with titles cut to 80 characters', () => {
  const read = readSheet(
    copy(
      mixedMeters({
        movements: [
          { measure: 0, title: 'I' },
          { measure: 2, title: 'x'.repeat(200) },
        ],
      }),
    ),
  );
  expect(read.movements).toEqual([
    { measure: 0, title: 'I' },
    { measure: 2, title: 'x'.repeat(80) },
  ]);
});

test('keeps the speeds of movements', () => {
  const movements = [{ measure: 0 }, { measure: 1, title: 'II. Adagio', bpm: 60 }];
  expect(readSheet({ ...mixedMeters(), movements }).movements).toEqual(movements);
});

test.each([19, 401, '60', null])('leaves out movements with a speed of %s, which cannot be played', (bpm) => {
  expect(readSheet({ ...mixedMeters(), movements: [{ measure: 0 }, { measure: 1, bpm }] })).not.toHaveProperty(
    'movements',
  );
});
