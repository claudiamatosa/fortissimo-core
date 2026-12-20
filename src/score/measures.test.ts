import { describe, expect, test } from 'vitest';
import { addMeasure, canSetMeter, removeMeasure, setKey, setMeter } from './edit.ts';
import { SIXTEENTH as S } from './ticks.ts';
import type { Score } from './types.ts';

const BAR = 16 * S;
/** Three bars of C, D, E and F, a semibreve each, with a half more of F. */
const score: Score = {
  notes: [72, 74, 76].map((midi, i) => ({ start: i * BAR, length: BAR, midi })),
  key: { tonic: 0, minor: false, fifths: 0, scale: [] },
  meters: [{ measure: 0, beats: 4, beatType: 4 }],
  bpm: 100,
  measures: 3,
};
const shape = ({ notes }: Score) => notes.map((n) => [n.start / S, n.length / S, n.midi]);

describe('adding a measure', () => {
  test('moves what comes after it', () => {
    const edit = addMeasure({ ...score, signs: { 0: ['repeat-start'], 1: ['repeat-end'] } }, 0);
    expect(edit).toMatchObject({ at: BAR, removed: 0, shortened: 0 });
    expect(edit.score.measures).toBe(4);
    expect(shape(edit.score)).toEqual([
      [0, 16, 72],
      [32, 16, 74],
      [48, 16, 76],
    ]);
    expect(edit.score.signs).toEqual({ 0: ['repeat-start'], 2: ['repeat-end'] });
    expect([0, BAR - 1, BAR].map((at) => edit.moved!(at))).toEqual([0, BAR - 1, 2 * BAR]);
  });

  test('goes at the end when no measure is given', () => {
    const { score: next, at } = addMeasure(score);
    expect([next.measures, at, next.notes]).toEqual([4, 3 * BAR, score.notes]);
  });

  test('cuts a note over the bar line short, and keeps slurs, tuplets and rests', () => {
    const { score: next, shortened } = addMeasure(
      {
        ...score,
        notes: [
          { start: 0, length: 24 * S, midi: 72, spans: { slur: 24 * S }, tied: true },
          { start: 24 * S, length: 8 * S, midi: 72 },
        ],
        rests: [{ start: 2 * BAR, length: BAR }],
        tuplets: [{ start: 24 * S, end: 32 * S, actual: 3, normal: 2 }],
      },
      0,
    );
    expect(shortened).toBe(1);
    expect(next.notes[0]).toEqual({ start: 0, length: BAR, midi: 72, spans: { slur: 40 * S } });
    expect(next.rests).toEqual([{ start: 3 * BAR, length: BAR }]);
    expect(next.tuplets).toEqual([{ start: 40 * S, end: 48 * S, actual: 3, normal: 2 }]);
  });
});

describe('removing a measure', () => {
  test('takes what is in it, and closes the gap', () => {
    const edit = removeMeasure({ ...score, signs: { 1: ['segno'], 2: ['fine'] } }, 1);
    expect(edit).toMatchObject({ at: BAR, removed: 1 });
    expect(shape(edit.score)).toEqual([
      [0, 16, 72],
      [16, 16, 76],
    ]);
    expect(edit.score).toMatchObject({ measures: 2, signs: { 1: ['fine'] } });
    expect([0, BAR, 2 * BAR].map((at) => edit.moved!(at))).toEqual([0, undefined, BAR]);
  });

  test('ends a slur on the last note that is left of it', () => {
    const slurred = { ...score, notes: score.notes.map((n, i) => (i ? n : { ...n, spans: { slur: BAR } })) };
    expect(removeMeasure(slurred, 1).score.notes[0].spans).toBeUndefined();
    const long = { ...score, notes: score.notes.map((n, i) => (i ? n : { ...n, spans: { slur: 2 * BAR } })) };
    expect(removeMeasure(long, 1).score.notes[0].spans).toEqual({ slur: BAR });
  });

  test('selects the last measure after taking the end, and keeps at least one', () => {
    expect(removeMeasure(score, 2).at).toBe(BAR);
    const one = { ...score, measures: 1, notes: score.notes.slice(0, 1) };
    expect(removeMeasure(one, 0).score).toBe(one);
  });

  test('keeps the part of a long note that is in other measures', () => {
    const long = { ...score, notes: [{ start: 8 * S, length: 32 * S, midi: 72 }] };
    expect(shape(removeMeasure(long, 1).score)).toEqual([[8, 16, 72]]);
    expect(shape(removeMeasure(long, 2).score)).toEqual([[8, 24, 72]]);
  });

  test('keeps time signatures that begin later', () => {
    const mixed: Score = {
      ...score,
      meters: [
        { measure: 0, beats: 4, beatType: 4 },
        { measure: 1, beats: 3, beatType: 4 },
        { measure: 2, beats: 4, beatType: 4 },
      ],
    };
    expect(removeMeasure(mixed, 1).score.meters).toEqual([
      { measure: 0, beats: 4, beatType: 4 },
      { measure: 1, beats: 4, beatType: 4 },
    ]);
    expect(removeMeasure(mixed, 2).score.meters).toEqual(mixed.meters.slice(0, 2));
  });
});

test('writes the same pitches in another key', () => {
  const key = { tonic: 2, minor: false, fifths: 2, scale: [] };
  const sharp = {
    ...score,
    notes: [{ start: 0, length: BAR, midi: 73, alter: 1 as const, graces: [{ midi: 74, alter: 0 as const }] }],
  };
  expect(setKey(sharp, key)).toEqual({
    ...score,
    key,
    notes: [{ start: 0, length: BAR, midi: 73, graces: [{ midi: 74 }] }],
  });
});

test('moves the bar lines for another time signature, and nothing else', () => {
  const signs = { 0: ['repeat-start' as const], 2: ['repeat-end' as const] };
  const waltz = setMeter({ ...score, signs }, { beats: 3, beatType: 4 });
  expect(waltz).toMatchObject({ measures: 4, meters: [{ measure: 0, beats: 3, beatType: 4 }], notes: score.notes });
  expect(waltz.signs).toEqual({ 0: ['repeat-start'], 3: ['repeat-end'] });
});

test('keeps a time signature that would cut a triplet in two', () => {
  const tuplets = [{ start: 10 * S, end: 14 * S, actual: 3, normal: 2 }];
  expect(canSetMeter({ ...score, tuplets }, { beats: 3, beatType: 4 })).toBe(false);
  expect(canSetMeter({ ...score, tuplets }, { beats: 2, beatType: 4 })).toBe(true);
  const held = { ...score, tuplets };
  expect(setMeter(held, { beats: 3, beatType: 4 })).toBe(held);
});
