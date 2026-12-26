import { describe, expect, test } from 'vitest';
import {
  addMeasure,
  canStartTriplet,
  canTie,
  dotted,
  fitMeter,
  isFixed,
  joinMovement,
  moveSpanEnd,
  moveSpanStart,
  moveTo,
  nameMovement,
  nextLength,
  place,
  playLaterLike,
  remove,
  removeMeasure,
  removeTuplet,
  setFinger,
  setKey,
  setKeyFrom,
  setLength,
  setLoudness,
  setMeter,
  setPitch,
  setString,
  setTempoFrom,
  startMovement,
  startSpanAt,
  startTriplet,
  toggleMark,
  toggleSign,
  toggleSpan,
  toggleTie,
  tupletAt,
  withScoreFrom,
} from './edit.ts';
import { itemAt, itemsOf } from './items.ts';
import { keyWith } from './keys.ts';
import { keyAt } from './movements.ts';
import { bpmAt } from './tempo.ts';
import { SIXTEENTH as S } from './ticks.ts';
import type { Score, WrittenNote } from './types.ts';

/** Two bars of crotchets: G A B C, twice. */
const score: Score = {
  notes: [67, 69, 71, 72, 67, 69, 71, 72].map((midi, i) => ({ start: i * 4 * S, length: 4 * S, midi })),
  key: { tonic: 0, minor: false, fifths: 0, scale: [0, 2, 4, 5, 7, 9, 11] },
  meters: [{ measure: 0, beats: 4, beatType: 4 }],
  bpm: 120,
  measures: 2,
};
const at = (s: Score, start: number) => itemAt(s, start)!;
const note = (s: Score, start: number) => at(s, start) as WrittenNote;
const shape = ({ notes }: Score) => notes.map((n) => [n.start, n.length, n.midi]);
const isFull = (s: Score) => itemsOf(s).reduce((end, i) => (i.start === end ? end + i.length : Number.NaN), 0);

test('changes only the pitch of one note', () => {
  const edit = setPitch(score, note(score, 8 * S), { midi: 70, alter: -1 });
  expect(note(edit.score, 8 * S)).toEqual({ start: 8 * S, length: 4 * S, midi: 70, alter: -1 });
  expect(edit).toMatchObject({ at: 8 * S, removed: 0, shortened: 0 });
  expect(note(score, 8 * S).midi).toBe(71);
});

test('takes time from the notes after a longer one', () => {
  const longer = setLength(score, at(score, 0 * S), 6 * S);
  expect(shape(longer.score).slice(0, 3)).toEqual([
    [0 * S, 6 * S, 67],
    [6 * S, 2 * S, 69],
    [8 * S, 4 * S, 71],
  ]);
  expect(longer).toMatchObject({ removed: 0, shortened: 1 });
  const over = setLength(score, at(score, 0 * S), 8 * S);
  expect(over).toMatchObject({ removed: 1, shortened: 0 });
  expect(isFull(over.score)).toBe(32 * S);
});

test('leaves a rest after a shorter note', () => {
  const { score: shorter } = setLength(score, at(score, 0 * S), 2 * S);
  expect(at(shorter, 2 * S)).toEqual({ start: 2 * S, length: 2 * S });
  expect(isFull(shorter)).toBe(32 * S);
});

test('never runs past the last bar line', () => {
  expect(note(setLength(score, at(score, 28 * S), 16 * S).score, 28).length).toBe(4 * S);
  expect(moveTo(score, at(score, 24 * S), 99 * S).at).toBe(28 * S);
  expect(moveTo(score, at(score, 0 * S), -5 * S).at).toBe(0 * S);
});

test('turns a deleted note into a rest of the same length', () => {
  const { score: after } = remove(score, at(score, 4 * S));
  expect(after.notes).toHaveLength(7);
  expect(at(after, 4 * S)).toEqual({ start: 4 * S, length: 4 * S });
});

test('moves a note in time, leaving a rest behind', () => {
  const edit = moveTo(score, at(score, 4 * S), 10 * S);
  expect(edit).toMatchObject({ at: 10 * S, removed: 0, shortened: 2 });
  expect(shape(edit.score).slice(0, 4)).toEqual([
    [0 * S, 4 * S, 67],
    [8 * S, 2 * S, 71],
    [10 * S, 4 * S, 69],
    [14 * S, 2 * S, 72],
  ]);
  expect(isFull(edit.score)).toBe(32 * S);
});

test('adds a note or a rest over what was there', () => {
  const rest = place(score, { start: 8 * S, length: 8 * S });
  expect(rest).toMatchObject({ at: 8 * S, removed: 2 });
  const back = place(rest.score, { start: 8 * S, length: 4 * S, midi: 74 });
  expect(back).toMatchObject({ at: 8 * S, removed: 0 });
  expect(note(back.score, 8 * S).midi).toBe(74);
  expect(at(back.score, 12 * S)).toEqual({ start: 12 * S, length: 4 * S });
  expect(isFull(back.score)).toBe(32 * S);
});

test('adds and removes marks, swapping the ones that contradict each other', () => {
  const marks = (s: Score) => at(s, 4 * S).marks;
  const up = toggleMark(score, at(score, 4 * S), 'up-bow').score;
  const both = toggleMark(up, at(up, 4 * S), 'accent').score;
  expect(marks(both)).toEqual(['up-bow', 'accent']);
  const down = toggleMark(both, at(both, 4 * S), 'down-bow').score;
  expect(marks(down)).toEqual(['accent', 'down-bow']);
  const none = toggleMark(up, at(up, 4 * S), 'up-bow').score;
  expect(at(none, 4 * S)).toEqual(at(score, 4 * S));
});

test('keeps a string and finger that only fit the key of the movement the note is in', () => {
  // D flat is three steps above the open A, so a third finger can play it higher up. Written C sharp, it is two.
  const eMajor = keyWith(4, false);
  const aFlat = keyWith(-4, false);
  const twoBars: Score = {
    ...score,
    key: eMajor,
    measures: 2,
    notes: [{ start: 3840, length: 3840, midi: 73, string: 'A' }],
    movements: [{ measure: 0 }, { measure: 1, key: aFlat }],
  };
  const fingered = setFinger(twoBars, twoBars.notes[0], 3).score;
  expect(fingered.notes[0]).toMatchObject({ string: 'A', finger: 3 });
  const allInE = { ...twoBars, movements: undefined };
  expect(setFinger(allInE, allInE.notes[0], 3).score.notes[0].string).toBeUndefined();
});

test('can put a hold on a rest nobody placed', () => {
  const { score: silent } = setLength(score, at(score, 0 * S), 2 * S);
  const { score: held } = toggleMark(silent, at(silent, 2 * S), 'hold');
  expect(at(held, 2 * S)).toEqual({ start: 2 * S, length: 2 * S, marks: ['hold'] });
});

test('keeps one finger and one loudness, removed by choosing them again', () => {
  const first = setFinger(score, note(score, 0 * S), 2).score;
  expect(note(setFinger(first, note(first, 0 * S), 0).score, 0).finger).toBe(0);
  expect(note(setFinger(first, note(first, 0 * S), undefined).score, 0)).toEqual(note(score, 0 * S));
  const loud = setLoudness(score, note(score, 0 * S), 'f').score;
  expect(note(loud, 0 * S).loudness).toBe('f');
  expect(note(setLoudness(loud, note(loud, 0 * S), 'f').score, 0)).toEqual(note(score, 0 * S));
});

test('ties only to a neighbour with the same pitch', () => {
  expect(canTie(score, note(score, 0 * S))).toBe(false);
  const same = setPitch(score, note(score, 4 * S), { midi: 67, alter: 0 }).score;
  expect(canTie(same, note(same, 0 * S))).toBe(true);
  const tied = toggleTie(same, note(same, 0 * S)).score;
  expect(note(tied, 0 * S).tied).toBe(true);
  expect(note(toggleTie(tied, note(tied, 0 * S)).score, 0).tied).toBeUndefined();
  // Changing either note undoes the tie.
  expect(note(setPitch(tied, note(tied, 4 * S), { midi: 69, alter: 0 }).score, 0).tied).toBeUndefined();
});

test('starts a slur to the next note and moves its end', () => {
  const slur = toggleSpan(score, note(score, 4 * S), 'slur').score;
  expect(note(slur, 4 * S).spans).toEqual({ slur: 8 * S });
  const longer = moveSpanEnd(slur, note(slur, 4 * S), 'slur', 1).score;
  expect(note(longer, 4 * S).spans).toEqual({ slur: 12 * S });
  expect(moveSpanEnd(slur, note(slur, 4 * S), 'slur', -1).score).toBe(slur);
  expect(note(toggleSpan(slur, note(slur, 4 * S), 'slur').score, 4).spans).toBeUndefined();
  expect(toggleSpan(score, note(score, 28 * S), 'slur').score).toBe(score);
});

test('gets either louder or softer, not both', () => {
  const louder = toggleSpan(score, note(score, 0 * S), 'crescendo').score;
  expect(note(toggleSpan(louder, note(louder, 0 * S), 'diminuendo').score, 0).spans).toEqual({ diminuendo: 4 * S });
});

test('keeps slurs on real notes when those notes change', () => {
  const slur = moveSpanEnd(
    toggleSpan(score, note(score, 0 * S), 'slur').score,
    toggleSpan(score, note(score, 0 * S), 'slur').score.notes[0],
    'slur',
    1,
  ).score;
  expect(note(slur, 0 * S).spans).toEqual({ slur: 8 * S });
  expect(note(remove(slur, at(slur, 8 * S)).score, 0).spans).toEqual({ slur: 4 * S });
  expect(note(moveTo(slur, at(slur, 8 * S), 10 * S).score, 0).spans).toEqual({ slur: 10 * S });
  expect(note(setLength(slur, at(slur, 4 * S), 6 * S).score, 0).spans).toEqual({ slur: 10 * S });
  const alone = remove(slur, at(slur, 4 * S)).score;
  expect(note(remove(alone, at(alone, 8 * S)).score, 0).spans).toBeUndefined();
});

test.each([
  [4 * S, 1, 6 * S],
  [4 * S, -1, 3 * S],
  [5 * S, 1, 6 * S],
  [5 * S, -1, 4 * S],
  [16 * S, 1, undefined],
  [1 * S, -1, undefined],
  [20 * S, -1, 16 * S],
] as const)('steps from length %s by %s', (length, step, expected) => {
  expect(nextLength(length, step)).toBe(expected);
});

test.each([
  [4 * S, 6 * S],
  [6 * S, 4 * S],
  [1 * S, undefined],
  [16 * S, undefined],
  [5 * S, undefined],
])('adds or removes the dot on length %s', (length, expected) => {
  expect(dotted(length)).toBe(expected);
});

test('puts signs on the whole measure, with one closing bar line each', () => {
  const start = toggleSign(score, at(score, 20 * S), 'repeat-start').score;
  const end = toggleSign(start, at(start, 28 * S), 'repeat-end').score;
  expect(end.signs).toEqual({ 1: ['repeat-start', 'repeat-end'] });
  const double = toggleSign(end, at(end, 16 * S), 'double-bar').score;
  expect(double.signs).toEqual({ 1: ['repeat-start', 'double-bar'] });
  expect(toggleSign(start, at(start, 16 * S), 'repeat-start').score.signs).toEqual({});
  // Other changes leave them alone.
  expect(remove(end, at(end, 20 * S)).score.signs).toEqual(end.signs);
});

/** The first beat becomes a triplet of eighths: G A B, then the rest as before. */
const triplet: Score = {
  ...score,
  notes: [
    { start: 0, length: 320, midi: 67 },
    { start: 320, length: 320, midi: 69 },
    { start: 640, length: 320, midi: 71 },
    ...score.notes.slice(1),
  ],
  tuplets: [{ start: 0, end: 960, actual: 3, normal: 2 }],
};
const inTriplet = (s: Score, start: number) => s.notes.find((n) => n.start === start)!;

test('finds the tuplet a note is in', () => {
  expect(tupletAt(triplet, 320)).toEqual(triplet.tuplets![0]);
  expect(tupletAt(triplet, 960)).toBeUndefined();
  expect(isFixed(triplet, inTriplet(triplet, 320))).toBe(true);
  expect(isFixed(triplet, at(triplet, 4 * S))).toBe(false);
});

test('notes in a tuplet keep their place and length', () => {
  const note = inTriplet(triplet, 320);
  expect(setLength(triplet, note, 960).score).toBe(triplet);
  expect(moveTo(triplet, note, 960).score).toBe(triplet);
  expect(setPitch(triplet, note, { midi: 70, alter: -1 }).score.tuplets).toEqual(triplet.tuplets);
});

test('deleting a note in a tuplet leaves a rest in it', () => {
  const { score: after } = remove(triplet, inTriplet(triplet, 320));
  expect(after.tuplets).toEqual(triplet.tuplets);
  expect(after.rests).toEqual([{ start: 320, length: 320 }]);
  expect(after.notes.map((n) => n.start).slice(0, 2)).toEqual([0, 640]);
});

test('removing a triplet makes plain notes at their drawn lengths', () => {
  const edit = removeTuplet(triplet, triplet.tuplets![0]);
  expect(edit.score.tuplets ?? []).toEqual([]);
  expect(edit.score.notes.slice(0, 4).map((n) => [n.start, n.length, n.midi])).toEqual([
    [0, 480, 67],
    [480, 480, 69],
    [960, 480, 71],
    [1440, 480, 69],
  ]);
  expect(edit).toMatchObject({ at: 0, removed: 0, shortened: 1 });
  expect(isFull(edit.score)).toBe(32 * S);
});

test('another time signature takes away only the triplets that a bar line would cut', () => {
  const quarterTriplet = (start: number, midis: number[]) =>
    midis.map((midi, i) => ({ start: start + i * 640, length: 640, midi }));
  const both: Score = {
    ...score,
    notes: [
      ...triplet.notes.slice(0, 3),
      { start: 960, length: 960, midi: 69 },
      { start: 1920, length: 960, midi: 72 },
      ...quarterTriplet(2880, [67, 69, 71]),
      { start: 4800, length: 960, midi: 72 },
      { start: 5760, length: 960, midi: 67 },
      { start: 6720, length: 960, midi: 69 },
    ],
    tuplets: [triplet.tuplets![0], { start: 2880, end: 4800, actual: 3, normal: 2 }],
  };
  const fitted = fitMeter(both, { beats: 2, beatType: 4 });
  expect(fitted.tuplets).toEqual([triplet.tuplets![0]]);
  expect(shape(fitted).slice(0, 3)).toEqual(shape(triplet).slice(0, 3));
});

test('grace notes stay with their note', () => {
  const graced = {
    ...score,
    notes: score.notes.map((n, i) => (i === 1 ? { ...n, graces: [{ midi: 74, slash: true }] } : n)),
  };
  const graces = [{ midi: 74, slash: true }];
  expect(note(setPitch(graced, note(graced, 4 * S), { midi: 70, alter: 0 }).score, 4 * S).graces).toEqual(graces);
  expect(note(moveTo(graced, note(graced, 4 * S), 6 * S).score, 6 * S).graces).toEqual(graces);
});

test('removing a triplet keeps ties and slurs on the same notes', () => {
  const notes = [
    { start: 0, length: 960, midi: 67, spans: { slur: 1280 } },
    { start: 960, length: 320, midi: 69, tied: true },
    { start: 1280, length: 320, midi: 69, spans: { slur: 1600 } },
    { start: 1600, length: 320, midi: 71 },
    { start: 1920, length: 1920, midi: 72 },
  ];
  const slurred: Score = { ...score, notes, tuplets: [{ start: 960, end: 1920, actual: 3, normal: 2 }] };
  const edit = removeTuplet(slurred, slurred.tuplets![0]);
  expect(edit.score.notes.slice(0, 5)).toEqual([
    { start: 0, length: 960, midi: 67, spans: { slur: 1440 } },
    { start: 960, length: 480, midi: 69, tied: true },
    { start: 1440, length: 480, midi: 69, spans: { slur: 1920 } },
    { start: 1920, length: 480, midi: 71 },
    { start: 2400, length: 1440, midi: 72 },
  ]);
  expect(edit).toMatchObject({ removed: 0, shortened: 1 });
});

describe('adding and moving notes into a tuplet', () => {
  const withRest: Score = {
    ...triplet,
    notes: triplet.notes.filter((n) => n.start !== 320),
    rests: [{ start: 320, length: 320 }],
  };

  test('a new note takes exactly the place of the rest it lands on', () => {
    for (const length of [240, 960]) {
      const edit = place(withRest, { start: 320, length, midi: 74 });
      expect(edit.score.tuplets).toEqual(triplet.tuplets);
      expect(edit.score.notes.slice(0, 3).map((n) => [n.start, n.length, n.midi])).toEqual([
        [0, 320, 67],
        [320, 320, 74],
        [640, 320, 71],
      ]);
      expect(edit.score.rests ?? []).toEqual([]);
      expect(edit).toMatchObject({ removed: 0, shortened: 0 });
    }
  });

  test('a note moved into a tuplet takes all of its time, from its start', () => {
    const moving = note(triplet, 8 * S);
    const edit = moveTo(triplet, moving, 400);
    expect(edit.score.tuplets ?? []).toEqual([]);
    expect(edit.score.notes[0]).toMatchObject({ start: 0, length: 4 * S, midi: moving.midi });
    expect(edit).toMatchObject({ removed: 3 });
    expect(isFull(edit.score)).toBe(32 * S);
  });
});

describe('moving the start of a symbol', () => {
  const change = (from: Score, start: number, changes: Partial<WrittenNote>): Score => ({
    ...from,
    notes: from.notes.map((n) => (n.start === start ? { ...n, ...changes } : n)),
  });
  const slurred = change(score, 4 * S, { spans: { slur: 12 * S } });

  test('goes from note to note, and never reaches the end', () => {
    const later = moveSpanStart(slurred, note(slurred, 4 * S), 'slur', 1);
    expect(later.at).toBe(8 * S);
    expect(note(later.score, 4 * S).spans).toBeUndefined();
    expect(note(later.score, 8 * S).spans).toEqual({ slur: 12 * S });
    expect(moveSpanStart(later.score, note(later.score, 8 * S), 'slur', 1).score).toBe(later.score);
    const first = moveSpanStart(slurred, note(slurred, 4 * S), 'slur', -1);
    expect(note(first.score, 0).spans).toEqual({ slur: 12 * S });
    expect(moveSpanStart(first.score, note(first.score, 0), 'slur', -1).score).toBe(first.score);
  });

  test('goes to the note nearest to a place', () => {
    const edit = startSpanAt(slurred, note(slurred, 4 * S), 'slur', 1);
    expect(edit.at).toBe(0);
    expect(startSpanAt(slurred, note(slurred, 4 * S), 'slur', 5 * S).score).toBe(slurred);
  });

  test('takes the place of an opposite hairpin, and leaves other symbols', () => {
    const before = change(change(score, 0, { spans: { diminuendo: 4 * S, slur: 4 * S } }), 4 * S, {
      spans: { crescendo: 12 * S },
    });
    const { score: next } = moveSpanStart(before, note(before, 4 * S), 'crescendo', -1);
    expect(note(next, 0).spans).toEqual({ slur: 4 * S, crescendo: 12 * S });
  });
});

describe('starting a triplet', () => {
  test('shares the time of a note between it and two rests', () => {
    const { score: next, at, removed } = startTriplet(score, note(score, 4 * S));
    expect([at, removed]).toEqual([4 * S, 0]);
    expect(next.tuplets).toEqual([{ start: 960, end: 1920, actual: 3, normal: 2 }]);
    expect(note(next, 960)).toMatchObject({ length: 320, midi: 69 });
    expect(next.rests).toEqual([
      { start: 1280, length: 320 },
      { start: 1600, length: 320 },
    ]);
    expect(isFull(next)).toBe(32 * S);
  });

  test('is only for lengths that can be shared, inside one bar', () => {
    expect(canStartTriplet(score, note(score, 0))).toBe(true);
    expect(canStartTriplet(score, { start: 0, length: 240 })).toBe(false);
    expect(canStartTriplet(score, { start: 0, length: 1440 })).toBe(false);
    expect(canStartTriplet(score, { start: 14 * S, length: 960 })).toBe(false);
    const { score: next } = startTriplet(score, note(score, 0));
    expect(canStartTriplet(next, note(next, 0))).toBe(false);
    expect(startTriplet(next, note(next, 0)).score).toBe(next);
  });
});

describe('strings', () => {
  const A = 4 * S;
  const onD = setString(score, note(score, A), 'D').score;

  test('chooses a string, and the finger follows from it', () => {
    const fingered = setFinger(score, note(score, A), 4).score;
    expect(note(setString(fingered, note(fingered, A), 'A').score, A)).toEqual({ ...note(score, A), string: 'A' });
    expect(note(setString(onD, note(onD, A), undefined).score, A)).toEqual(note(score, A));
  });

  test('keeps the string when a finger can play the note on it', () => {
    expect(note(setFinger(onD, note(onD, A), 2).score, A)).toMatchObject({ string: 'D', finger: 2 });
    expect(note(setFinger(onD, note(onD, A), 0).score, A).string).toBeUndefined();
    const onA = setString(score, note(score, A), 'A').score;
    expect(note(setFinger(onA, note(onA, A), 4).score, A)).toEqual({ ...note(score, A), finger: 4 });
  });

  test('keeps the string at another pitch while it can be played there, and never the finger', () => {
    const fingered = setFinger(onD, note(onD, A), 4).score;
    const higher = setPitch(fingered, note(fingered, A), { midi: 71, alter: 0 }).score;
    expect(note(higher, A)).toEqual({ ...note(score, A), midi: 71, alter: 0, string: 'D' });
    const lower = setPitch(fingered, note(fingered, A), { midi: 60, alter: 0 }).score;
    expect(note(lower, A).string).toBeUndefined();
  });

  test('plays later notes of the same pitch in the same way', () => {
    const later = playLaterLike(onD, note(onD, A)).score;
    expect(later.notes.map((n) => n.string)).toEqual([
      undefined,
      'D',
      undefined,
      undefined,
      undefined,
      'D',
      undefined,
      undefined,
    ]);
    expect(playLaterLike(later, note(later, A)).score).toBe(later);
  });

  test('changes its mind for the same notes, and leaves those chosen apart', () => {
    const both = playLaterLike(onD, note(onD, A)).score;
    const onG = setString(both, note(both, A), 'G').score;
    expect(note(playLaterLike(onG, note(onG, A), note(both, A)).score, 5 * A).string).toBe('G');
    expect(note(playLaterLike(onG, note(onG, A)).score, 5 * A).string).toBe('D');
  });

  test('leaves earlier notes alone', () => {
    const second = setString(score, note(score, 5 * A), 'D').score;
    expect(playLaterLike(second, note(second, 5 * A)).score).toBe(second);
  });
});

describe('movements', () => {
  const C = keyWith(0, false);
  const G = keyWith(1, false);
  const F = keyWith(-1, false);
  /** Sixteen bars of one crotchet each, with two movements. */
  const piece: Score = {
    ...score,
    key: C,
    measures: 16,
    notes: Array.from({ length: 16 }, (_, i) => ({ start: i * 16 * S, length: 4 * S, midi: 70, alter: -1 as const })),
    movements: [
      { measure: 0, title: 'I' },
      { measure: 8, title: 'II' },
    ],
  };
  const measuresOf = (s: Score) => s.movements?.map((m) => m.measure);

  test('starts a movement at a bar, with no name and the key it already has', () => {
    expect(startMovement(piece, 4).movements).toEqual([
      { measure: 0, title: 'I' },
      { measure: 4 },
      { measure: 8, title: 'II' },
    ]);
    expect(startMovement(piece, 8)).toBe(piece);
    expect(startMovement({ ...piece, movements: undefined }, 4).movements).toEqual([{ measure: 4 }]);
  });

  test('names a movement without the spaces around it, and an empty name takes the name away', () => {
    expect(nameMovement(piece, 8, '  II. Andante ').movements?.[1]).toEqual({ measure: 8, title: 'II. Andante' });
    expect(nameMovement(piece, 8, '   ').movements?.[1]).toEqual({ measure: 8 });
  });

  test('joins a movement to the one before, and the last one leaves none', () => {
    expect(joinMovement(piece, 8).movements).toEqual([{ measure: 0, title: 'I' }]);
    // Empty, rather than missing, so that a version of the piece can say so.
    expect(joinMovement({ ...piece, movements: [{ measure: 4 }] }, 4).movements).toEqual([]);
  });

  test('sets the speed of the movement a bar is in, and the others keep theirs', () => {
    const slow = setTempoFrom(piece, 9, 60);
    expect([bpmAt(slow, 0), bpmAt(slow, 8)]).toEqual([piece.bpm, 60]);
    const fast = setTempoFrom(piece, 0, 150);
    expect([bpmAt(fast, 0), bpmAt(fast, 8)]).toEqual([150, piece.bpm]);
  });

  test('gives a joined movement the speed of the one before, and the next one keeps its own', () => {
    const three = { ...piece, movements: [{ measure: 0 }, { measure: 4, bpm: 60 }, { measure: 8 }] };
    const joined = joinMovement(three, 4);
    expect([bpmAt(joined, 4), bpmAt(joined, 8)]).toEqual([piece.bpm, 60]);
  });

  test('keeps the notes of a joined movement in another key sounding the same', () => {
    const inF = { ...piece, movements: [{ measure: 0 }, { measure: 8, key: F }] };
    const joined = joinMovement(inF, 8);
    expect(joined.notes[9]).toEqual({ start: 9 * 16 * S, length: 4 * S, midi: 70 });
    expect(joined.notes[2].alter).toBe(-1);
  });

  test('sets the key of the movement a bar is in, and only its notes are written again', () => {
    const next = setKeyFrom(piece, 9, G);
    expect(next.movements?.[1].key).toEqual(G);
    expect(next.key).toBe(C);
    expect(next.notes[9].alter).toBeUndefined();
    expect(next.notes[3].alter).toBe(-1);
  });

  test('keeps the key of the movement after one whose key changes', () => {
    const three = { ...piece, movements: [...piece.movements!, { measure: 12 }] };
    const next = setKeyFrom(three, 9, G);
    expect(next.movements?.[2].key).toEqual(C);
    expect(next.notes[13].alter).toBe(-1);
  });

  test('leaves out the key of a movement when it is the key before', () => {
    const inG = { ...piece, key: G };
    expect(setKeyFrom(inG, 9, G).movements?.[1]).toEqual({ measure: 8, title: 'II' });
  });

  test('sets the key of the piece before the second movement, and without movements', () => {
    expect(setKeyFrom(piece, 2, G).key).toEqual(G);
    // The second movement keeps the key it had.
    expect(setKeyFrom(piece, 2, G).movements?.[1]).toEqual({ measure: 8, title: 'II', key: C });
    const plain = { ...piece, movements: undefined };
    expect(setKeyFrom(plain, 9, G)).toEqual(setKey(plain, G));
  });

  test('keeps movements on their bars when a bar is added', () => {
    expect(measuresOf(addMeasure(piece, 3).score)).toEqual([0, 9]);
    expect(measuresOf(addMeasure(piece, 8).score)).toEqual([0, 8]);
  });

  test('keeps movements on their bars when a bar is taken away', () => {
    expect(measuresOf(removeMeasure(piece, 3).score)).toEqual([0, 7]);
    expect(removeMeasure(piece, 8).score.movements).toEqual([
      { measure: 0, title: 'I' },
      { measure: 8, title: 'II' },
    ]);
  });

  test('keeps the later of two movements that come to start on one bar', () => {
    const both = { ...piece, movements: [{ measure: 0 }, { measure: 8, title: 'II' }, { measure: 9, title: 'III' }] };
    expect(removeMeasure(both, 8).score.movements).toEqual([{ measure: 0 }, { measure: 8, title: 'III' }]);
  });

  test('drops a movement that started on the last bar when it is taken away', () => {
    const last = { ...piece, movements: [{ measure: 0 }, { measure: 15, title: 'Coda' }] };
    expect(removeMeasure(last, 15).score.movements).toEqual([{ measure: 0 }]);
  });
});

describe('movements when the bars change', () => {
  const twelve: Score = {
    ...score,
    measures: 12,
    meters: [{ measure: 0, beats: 3, beatType: 4 }],
    notes: [],
    movements: [{ measure: 0 }, { measure: 4, title: 'II' }, { measure: 11, title: 'III' }],
  };

  test('keeps movements on the music when the time signature changes', () => {
    // Bar 5 of 3/4 starts on the first beat of bar 4 in 4/4, and bar 12 on beat 1 of bar 9.
    expect(setMeter(twelve, { beats: 4, beatType: 4 }).movements).toEqual([
      { measure: 0 },
      { measure: 3, title: 'II' },
      { measure: 8, title: 'III' },
    ]);
  });

  test('keeps the movements before other music put in from a bar, and none past its end', () => {
    const ending = { ...twelve, measures: 2, movements: undefined };
    expect(withScoreFrom(twelve, 6, ending).movements).toEqual([{ measure: 0 }, { measure: 4, title: 'II' }]);
  });
});

test('changes the key of the first part even when its movement has a key of its own', () => {
  const D = keyWith(2, false);
  const G = keyWith(1, false);
  const own: Score = { ...score, measures: 4, movements: [{ measure: 0, key: D }, { measure: 2 }] };
  const next = setKeyFrom(own, 1, G);
  expect(keyAt(next, 1)).toEqual(G);
  expect(keyAt(next, 3)).toEqual(D);
});
