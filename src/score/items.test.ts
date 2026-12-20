import { describe, expect, test } from 'vitest';
import { mixedMeters } from '../test/scores.ts';
import { itemAt, itemsOf, soundingNotes, split, VALUES } from './items.ts';
import { SIXTEENTH as S } from './ticks.ts';
import type { Score } from './types.ts';

const score = (over: Partial<Score> = {}): Score => ({
  notes: [
    { start: 0, length: 4 * S, midi: 67 },
    { start: 12 * S, length: 4 * S, midi: 69 },
  ],
  key: { tonic: 0, minor: false, fifths: 0, scale: [0, 2, 4, 5, 7, 9, 11] },
  meters: [{ measure: 0, beats: 4, beatType: 4 }],
  bpm: 120,
  measures: 2,
  ...over,
});

test('fills every silence with rests, up to the last bar line', () => {
  expect(itemsOf(score()).map((i) => ['midi' in i ? 'note' : 'rest', i.start, i.length])).toEqual([
    ['note', 0 * S, 4 * S],
    ['rest', 4 * S, 8 * S],
    ['note', 12 * S, 4 * S],
    ['rest', 16 * S, 16 * S],
  ]);
});

test('keeps rests someone placed as they were written', () => {
  const rests = [{ start: 4 * S, length: 2 * S, marks: ['hold' as const] }];
  expect(itemsOf(score({ rests })).slice(1, 4)).toEqual([
    rests[0],
    { start: 6 * S, length: 4 * S },
    { start: 10 * S, length: 2 * S },
  ]);
});

test('finds what is written at a position', () => {
  expect(itemAt(score(), 14 * S)).toMatchObject({ start: 12 * S, midi: 69 });
  expect(itemAt(score(), 5 * S)).toEqual({ start: 4 * S, length: 8 * S });
  expect(itemAt(score(), 99 * S)).toBeUndefined();
});

test('plays tied notes as one', () => {
  const notes = [
    { start: 0, length: 4 * S, midi: 67, tied: true },
    { start: 4 * S, length: 2 * S, midi: 67, tied: true },
    { start: 6 * S, length: 2 * S, midi: 67 },
    { start: 8 * S, length: 2 * S, midi: 67 },
  ];
  expect(soundingNotes(notes).map((n) => [n.start, n.length])).toEqual([
    [0, 8 * S],
    [8 * S, 2 * S],
  ]);
  expect(notes[0].length).toBe(4 * S);
});

test('fills gaps bar by bar when the time signature changes', () => {
  const pieces = split(0, 10560, mixedMeters());
  expect(pieces.filter((p) => p.start < 7680).map((p) => p.length)).toEqual([3840, 3840]);
  expect(pieces.filter((p) => p.start >= 7680).map((p) => [p.start, p.length])).toEqual([
    [7680, 1440],
    [9120, 1440],
  ]);
});

test('never fills inside a tuplet', () => {
  const score = mixedMeters({ tuplets: [{ start: 0, end: 960, actual: 3, normal: 2 }] });
  expect(split(0, 3840, score).every((p) => p.start >= 960 || p.start + p.length <= 0)).toBe(true);
});

test('fills odd gaps with lengths that can be drawn, where there are any', () => {
  const pieces = split(920, 1220, mixedMeters());
  expect(pieces.every(({ length }) => VALUES.some(([value]) => value === length) || length < 60)).toBe(true);
  expect(pieces.reduce((sum, p) => sum + p.length, 0)).toBe(300);
});

describe('a beat and a half that starts between beats', () => {
  const bar = { meters: [{ measure: 0, beats: 4, beatType: 4 as const }], measures: 2 };
  const E = 480;
  const lengths = (start: number, length: number, isNote = true, score: Parameters<typeof split>[2] = bar) =>
    split(start * E, (start + length) * E, score, isNote).map((piece) => piece.length / E);

  test('is one dotted note, not two that are joined', () => {
    expect(lengths(1, 3)).toEqual([3]);
    expect(lengths(5, 3)).toEqual([3]);
    expect(lengths(1, 5)).toEqual([3, 2]);
  });

  test('still shows the middle of the measure', () => {
    expect(lengths(3, 3)).toEqual([2, 1]);
  });

  test('stays in pieces for rests, and where beats are dotted themselves', () => {
    expect(lengths(1, 3, false)).toEqual([2, 1]);
    const six = { meters: [{ measure: 0, beats: 6, beatType: 8 as const }], measures: 2 };
    expect(lengths(1, 3, true, six)).toEqual([2, 1]);
  });
});
