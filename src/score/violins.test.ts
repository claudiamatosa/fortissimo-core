import { describe, expect, test } from 'vitest';
import {
  addMeasure,
  canSetMeter,
  fitMeter,
  place,
  removeMeasure,
  scoreFrom,
  scoreUntil,
  setKey,
  setMeter,
  withScoreFrom,
} from './edit.ts';
import { SIXTEENTH as S } from './ticks.ts';
import type { Key, Score, WrittenNote } from './types.ts';
import { addSecond, openViolin, removeSecond, withViolin } from './violins.ts';

const BAR = 16 * S;
const whole = (bar: number, midi: number, more: Partial<WrittenNote> = {}): WrittenNote => ({
  start: bar * BAR,
  length: BAR,
  midi,
  ...more,
});
const one: Score = {
  notes: [whole(0, 72), whole(1, 74), whole(2, 76)],
  key: { tonic: 0, minor: false, fifths: 0, scale: [] },
  meters: [{ measure: 0, beats: 4, beatType: 4 }],
  bpm: 100,
  measures: 3,
};
const two: Score = { ...one, other: { violin: 2, notes: [whole(0, 60), whole(2, 64)] } };
const places = (notes: WrittenNote[] = []) => notes.map((n) => [n.start / BAR, n.length / BAR, n.midi]);

describe('opening a violin', () => {
  test('puts the other one beside it, with everything both share', () => {
    const second = withViolin(two, 2);
    expect(places(second.notes)).toEqual([
      [0, 1, 60],
      [2, 1, 64],
    ]);
    expect(second.other).toEqual({ violin: 1, notes: one.notes });
    expect(second).toMatchObject({ measures: 3, bpm: 100 });
    expect([openViolin(one), openViolin(two), openViolin(second)]).toEqual([1, 1, 2]);
    expect(withViolin(second, 1)).toEqual(two);
  });

  test('takes rests and tuplets along, and none from the one before', () => {
    const tuplets = [{ start: 0, end: 4 * S, actual: 3, normal: 2 }];
    const rests = [{ start: BAR, length: BAR }];
    const first = withViolin({ ...one, rests, tuplets, other: { violin: 2, notes: [] } }, 2);
    expect(first).not.toHaveProperty('rests');
    expect(first).not.toHaveProperty('tuplets');
    expect(first.other).toEqual({ violin: 1, notes: one.notes, rests, tuplets });
  });

  test('changes nothing when it is open, or the only one', () => {
    expect(withViolin(two, 1)).toBe(two);
    expect(withViolin(one, 2)).toBe(one);
  });
});

test('adds an empty second violin once, and removes it whichever is open', () => {
  expect(addSecond(one).other).toEqual({ violin: 2, notes: [] });
  expect(addSecond(two)).toBe(two);
  expect(removeSecond(withViolin(two, 2))).toEqual(one);
  expect(removeSecond(one)).toBe(one);
});

describe('what both violins share', () => {
  test('a change to the notes of one leaves the other as it is', () => {
    expect(place(two, whole(1, 80)).score.other).toBe(two.other);
  });

  test('measures come and go in both, and what that costs is counted in both', () => {
    const added = addMeasure(two, 0);
    expect(places(added.score.other?.notes)).toEqual([
      [0, 1, 60],
      [3, 1, 64],
    ]);
    const removed = removeMeasure(two, 0);
    expect(removed).toMatchObject({ removed: 2, score: { measures: 2 } });
    expect(removed.score.other).toEqual({ violin: 2, notes: [whole(1, 64)] });
  });

  test('a new key changes how both are written', () => {
    const key: Key = { tonic: 7, minor: false, fifths: 1, scale: [] };
    const sharp: Score = { ...two, other: { violin: 2, notes: [whole(0, 61, { alter: 1 })] } };
    expect(setKey(sharp, key)).toMatchObject({ key, other: { violin: 2, notes: [whole(0, 61)] } });
    expect(setKey(sharp, key).other?.notes[0]).not.toHaveProperty('alter');
  });

  test('a time signature that cuts a triplet in either is refused', () => {
    const tuplets = [{ start: 8 * S, end: 16 * S, actual: 3, normal: 2 }];
    const tripled: Score = { ...two, other: { violin: 2, notes: [], tuplets } };
    const three = { beats: 3, beatType: 4 } as const;
    expect(canSetMeter(tripled, three)).toBe(false);
    expect(setMeter(tripled, three)).toBe(tripled);
    expect(setMeter(two, three)).toMatchObject({ measures: 4, other: two.other });
    expect(fitMeter(tripled, three)).toMatchObject({ measures: 4, other: { violin: 2, notes: [] } });
  });

  test('the beginning and the end of the music have both', () => {
    const held: Score = { ...two, other: { violin: 2, notes: [{ start: BAR / 2, length: 2 * BAR, midi: 60 }] } };
    expect(places(scoreFrom(held, 1).other?.notes)).toEqual([[0, 1.5, 60]]);
    expect(places(scoreUntil(held, 1).other?.notes)).toEqual([[0.5, 0.5, 60]]);
  });

  test('another ending has both, whichever was open when it was kept', () => {
    const ending = withViolin(scoreFrom(two, 2), 2);
    const next = withScoreFrom(two, 1, ending);
    expect(places(next.notes)).toEqual([
      [0, 1, 72],
      [1, 1, 76],
    ]);
    expect(next.other?.violin).toBe(2);
    expect(places(next.other?.notes)).toEqual([
      [0, 1, 60],
      [1, 1, 64],
    ]);
  });

  test('an ending from before there were two leaves the second one empty there', () => {
    const next = withScoreFrom(two, 2, scoreFrom(one, 1));
    expect(places(next.other?.notes)).toEqual([[0, 1, 60]]);
    expect(withScoreFrom(one, 2, scoreFrom(one, 1))).not.toHaveProperty('other');
  });
});
