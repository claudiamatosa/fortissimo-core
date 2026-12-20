import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { mixedMeters } from '../test/scores.ts';
import { totalLength } from './bars.ts';
import { evenGrid } from './grid.ts';
import { leavesRecording, type Performance, perform } from './performance.ts';
import { makeScore } from './score.ts';
import { SIXTEENTH as S } from './ticks.ts';
import type { BeatGrid, Difficulty, Score, SungNote } from './types.ts';

/** Three bars of minims. A beat is half a second, and the music starts after one second. */
const grid = { beats: Array.from({ length: 20 * S }, (_, i) => 1 + i / 2), beatsPerBar: 4, bpm: 120 };
const score = (over: Partial<Score> = {}): Score => ({
  notes: [0, 1, 2, 3, 4, 5].map((i) => ({ start: i * 8 * S, length: 8 * S, midi: 60 + i })),
  key: { tonic: 0, minor: false, fifths: 0, scale: [] },
  meters: [{ measure: 0, beats: 4, beatType: 4 }],
  bpm: 120,
  measures: 3,
  ...over,
});
const DURATION = 8;
const names = (p: ReturnType<typeof perform>) => p.notes.map((n) => `${n.midi - 60}@${n.start}-${n.end}`).join(' ');
const hold = score({ notes: score().notes.map((n) => (n.start === 8 * S ? { ...n, marks: ['hold' as const] } : n)) });
const repeat = score({ signs: { 1: ['repeat-end'] } });

test('only offers to follow a score that leaves the recording', () => {
  expect(leavesRecording(score())).toBe(false);
  expect(leavesRecording(score({ signs: { 1: ['double-bar'] } }))).toBe(false);
  expect(leavesRecording(hold)).toBe(true);
  expect(leavesRecording(repeat)).toBe(true);
  expect(leavesRecording(score({ rests: [], notes: [{ start: 0, length: 4 * S, midi: 60, marks: ['break'] }] }))).toBe(
    true,
  );
});

test.each([score(), hold, repeat])('plays straight through the recording unless asked not to', (written) => {
  const straight = perform(written, grid, DURATION, false);
  expect(straight).toMatchObject({ duration: DURATION, cuts: [{ from: 0, to: DURATION, at: 0 }] });
  expect(names(straight)).toBe('0@1-2 1@2-3 2@3-4 3@4-5 4@5-6 5@6-7');
  expect(straight.clicks[0]).toEqual({ time: 1, strong: true });
  expect(straight.writtenAt(2)).toBe(8 * S);
  expect(straight.timeOf(8 * S)).toBe(2);
});

test('plays a repeated part of the recording twice', () => {
  const p = perform(repeat, grid, DURATION, true);
  expect(names(p)).toBe('0@1-2 1@2-3 2@3-4 3@4-5 0@5-6 1@6-7 2@7-8 3@8-9 4@9-10 5@10-11');
  expect(p.cuts).toEqual([
    { from: 0, to: 1, at: 0 },
    { from: 1, to: 5, at: 1 },
    { from: 1, to: 7, at: 5 },
    { from: 7, to: 8, at: 11 },
  ]);
  expect(p.duration).toBe(12);
  // Both times through, the same place in the score is shown.
  expect([p.writtenAt(2.5), p.writtenAt(6.5)]).toEqual([12 * S, 12 * S]);
  expect(p.timeOf(12 * S)).toBe(2.5);
  expect(p.clicks.filter((c) => c.strong).map((c) => c.time)).toEqual([1, 3, 5, 7, 9, 11]);
});

test('stops the recording while a note is held', () => {
  const p = perform(hold, grid, DURATION, true);
  // As long again: one second more.
  expect(names(p)).toBe('0@1-2 1@2-4 2@4-5 3@5-6 4@6-7 5@7-8');
  expect(p.cuts.slice(1, 3)).toEqual([
    { from: 1, to: 3, at: 1 },
    { from: 3, to: 7, at: 4 },
  ]);
  expect(p.duration).toBe(9);
  expect(p.writtenAt(3.9)).toBeLessThan(16 * S);
  expect(p.writtenAt(3.9)).toBeGreaterThan(15 * S);
  expect(p.writtenAt(4)).toBe(16 * S);
});

test('is silent for a beat at a break', () => {
  const broken = score({
    notes: score().notes.map((n) => (n.start === 8 * S ? { ...n, marks: ['break' as const] } : n)),
  });
  const p = perform(broken, grid, DURATION, true);
  expect(names(p)).toBe('0@1-2 1@2-3 2@3.5-4.5 3@4.5-5.5 4@5.5-6.5 5@6.5-7.5');
});

test('cuts a long note short where the score jumps away', () => {
  const p = perform(
    score({ notes: [{ start: 24 * S, length: 16 * S, midi: 60 }], signs: { 1: ['repeat-end'] } }),
    grid,
    DURATION,
    true,
  );
  expect(names(p)).toBe('0@4-5 0@8-10');
});

test('performance of a recording song is unchanged', () => {
  const golden = JSON.parse(readFileSync('src/score/fixtures/recordingScores.json', 'utf8'));
  for (const [name, saved] of Object.entries<Golden>(golden)) {
    const level = name.split('/')[1] as Difficulty;
    const written = makeScore(saved.song.melody, saved.song.grid, level);
    const pick = ({ notes, clicks, cuts, duration }: Performance) => ({ notes, clicks, cuts, duration });
    expect(pick(perform(written, saved.song.grid, saved.song.duration, false)), name).toEqual(saved.straight);
    const repeated = { ...written, signs: { 1: ['repeat-end' as const] } };
    expect(pick(perform(repeated, saved.song.grid, saved.song.duration, true)), name).toEqual(saved.followed);
  }
});

/** Crotchets at 120 a minute: half a second each, from the start. */
const even = (s: Score) => evenGrid(s);

test("clicks follow each bar's time signature", () => {
  const s = mixedMeters();
  const p = perform(s, even(s), totalLength(s) / 1920, true);
  expect(p.clicks).toHaveLength(4 + 4 + 3 + 3);
  expect(p.clicks.filter((c) => c.strong).map((c) => c.time)).toEqual([0, 2, 4, 4.75]);
  const compound = mixedMeters({ meters: [{ measure: 0, beats: 6, beatType: 8 }], measures: 2 });
  expect(perform(compound, even(compound), 3, true).clicks.map((c) => c.time)).toEqual([0, 0.75, 1.5, 2.25]);
});

test('grace notes sound just before their note', () => {
  const notes = [
    { start: 0, length: 960, midi: 60 },
    { start: 960, length: 960, midi: 62, graces: [{ midi: 64 }] },
    { start: 1920, length: 960, midi: 65, graces: [{ midi: 67, slash: true }] },
  ];
  const s = mixedMeters({ notes, meters: [{ measure: 0, beats: 4, beatType: 4 }], measures: 1 });
  const p = perform(s, even(s), 2, true);
  expect(p.notes.map((n) => [n.midi, n.start, n.end])).toEqual([
    [60, 0, 0.4375],
    [64, 0.4375, 0.5],
    [62, 0.5, 0.96875],
    [67, 0.96875, 1],
    [65, 1, 1.5],
  ]);
});

test('repeats work across bars of different lengths', () => {
  const s = mixedMeters({ signs: { 2: ['repeat-end'] } });
  const p = perform(s, even(s), totalLength(s) / 1920, true);
  expect(p.duration).toBeCloseTo(2 + 2 + 0.75 + 2 + 2 + 0.75 + 0.75);
  expect(p.clicks.filter((c) => c.strong)).toHaveLength(7);
});

interface Golden {
  song: { melody: SungNote[]; grid: BeatGrid; duration: number };
  straight: Pick<Performance, 'notes' | 'clicks' | 'cuts' | 'duration'>;
  followed: Pick<Performance, 'notes' | 'clicks' | 'cuts' | 'duration'>;
}

test('grace notes before the first note take their time from it', () => {
  const notes = [{ start: 0, length: 960, midi: 62, graces: [{ midi: 64 }] }];
  const s = mixedMeters({ notes, meters: [{ measure: 0, beats: 4, beatType: 4 }], measures: 1 });
  expect(perform(s, even(s), 2, true).notes.map((n) => [n.midi, n.start, n.end])).toEqual([
    [64, 0, 0.0625],
    [62, 0.0625, 0.5],
  ]);
});

test('grace notes before the first note of a repeat are heard every time', () => {
  const notes = [
    { start: 0, length: 3840, midi: 60 },
    { start: 3840, length: 3840, midi: 62, graces: [{ midi: 64 }, { midi: 65 }] },
  ];
  const s = mixedMeters({
    notes,
    meters: [{ measure: 0, beats: 4, beatType: 4 }],
    measures: 2,
    signs: { 1: ['repeat-start', 'repeat-end'] },
  });
  expect(perform(s, even(s), 4, true).notes.map((n) => [n.midi, n.start, n.end])).toEqual([
    [60, 0, 1.875],
    [64, 1.875, 1.9375],
    [65, 1.9375, 2],
    [62, 2, 4],
    // Going back, the note before is another one: the time comes from the note the grace notes lead to.
    [64, 4, 4.0625],
    [65, 4.0625, 4.125],
    [62, 4.125, 6],
  ]);
});

test('grace notes after a pause are heard once', () => {
  const notes = [
    { start: 0, length: 1920, midi: 60, marks: ['hold' as const] },
    { start: 1920, length: 1920, midi: 62, graces: [{ midi: 64 }] },
  ];
  const s = mixedMeters({ notes, meters: [{ measure: 0, beats: 4, beatType: 4 }], measures: 1 });
  expect(perform(s, even(s), 2, true).notes.filter((n) => n.midi === 64)).toHaveLength(1);
});

describe('two violins', () => {
  const duet = (first: Partial<Score>, second: Score['notes'], more: Partial<Score> = {}) =>
    score({ ...first, ...more, other: { violin: 2, notes: second } });
  const low = (start: number, length: number, more = {}) => ({
    start: start * S,
    length: length * S,
    midi: 50,
    ...more,
  });
  const second = (p: Performance) => p.other!.map((n) => `${n.start}-${n.end}`).join(' ');

  test('plays both in the same order, and one alone as before', () => {
    const played = perform(duet({}, [low(0, 16)], { signs: { 0: ['repeat-end'] } }), grid, DURATION, true);
    expect(second(played)).toBe('1-3 3-5');
    expect(names(played).split(' ')).toHaveLength(8);
    expect(perform(score(), grid, DURATION, true)).not.toHaveProperty('other');
  });

  test('a pause in either holds both, with one long note instead of two', () => {
    const held = duet({}, [low(0, 8, { marks: ['hold'] }), low(8, 8)]);
    expect(leavesRecording(held)).toBe(true);
    const long = perform({ ...held, notes: [{ start: 0, length: 16 * S, midi: 60 }] }, grid, DURATION, true);
    // A minim is a second long, and is held for another.
    expect(second(long)).toBe('1-3 3-4');
    expect(names(long)).toBe('0@1-4');
  });

  test('a break in one is silence in both', () => {
    const broken = duet({ notes: [{ start: 0, length: 16 * S, midi: 60 }] }, [
      low(0, 8, { marks: ['break'] }),
      low(8, 8),
    ]);
    const played = perform(broken, grid, DURATION, true);
    expect(second(played)).toBe('1-2 2.5-3.5');
    expect(names(played)).toBe('0@1-2 0@2.5-3.5');
  });

  test('pauses at the same time in both are one, as long as the longer', () => {
    const marks = ['hold' as const];
    const both = duet({ notes: [{ start: 0, length: 8 * S, midi: 60, marks }] }, [low(4, 4, { marks }), low(8, 8)]);
    const played = perform(both, grid, DURATION, true);
    expect(names(played)).toBe('0@1-3');
    expect(second(played)).toBe('1.5-3 3-4');
  });

  test('pauses at different times are in order', () => {
    const marks = ['hold' as const];
    const apart = duet({ notes: [{ start: 0, length: 16 * S, midi: 60, marks }] }, [low(0, 4, { marks }), low(4, 12)]);
    const played = perform(apart, grid, DURATION, true);
    expect(second(played)).toBe('1-2 2-4.5');
    expect(names(played)).toBe('0@1-4.5');
  });
});

test('plays notes under a slur in one bow, and a slur from a grace note into its note', () => {
  const notes = [
    { start: 0, length: 960, midi: 60, spans: { slur: 1920 } },
    { start: 960, length: 960, midi: 62 },
    { start: 1920, length: 960, midi: 64 },
    { start: 2880, length: 960, midi: 65, graces: [{ midi: 67 }, { midi: 69, slur: true }, { midi: 71 }] },
  ];
  const s = mixedMeters({ notes, meters: [{ measure: 0, beats: 4, beatType: 4 }], measures: 1 });
  const p = perform(s, even(s), 2, true);
  expect(p.notes.map((n) => [n.midi, Boolean(n.slurred)])).toEqual([
    [60, false],
    [62, true],
    [64, true],
    [67, false],
    [69, false],
    [71, true],
    [65, true],
  ]);
});

test('starts a new bow after a silence, even under a slur', () => {
  const notes = [
    { start: 0, length: 480, midi: 60, spans: { slur: 960 } },
    { start: 960, length: 960, midi: 62 },
  ];
  const s = mixedMeters({ notes, meters: [{ measure: 0, beats: 4, beatType: 4 }], measures: 1 });
  expect(perform(s, even(s), 2, true).notes.map((n) => Boolean(n.slurred))).toEqual([false, false]);
});

describe('marks that are heard', () => {
  const played = (notes: Score['notes']) => {
    const s = mixedMeters({ notes, meters: [{ measure: 0, beats: 4, beatType: 4 }], measures: 1 });
    return perform(s, even(s), 2, true).notes;
  };
  const quarter = (i: number, midi: number, extra: Partial<Score['notes'][number]> = {}) => ({
    start: i * 960,
    length: 960,
    midi,
    ...extra,
  });

  test('plays as loud as the last sign says, and medium loud before any', () => {
    const notes = played([
      quarter(0, 60),
      quarter(1, 62, { loudness: 'p' }),
      quarter(2, 64),
      quarter(3, 65, { loudness: 'ff' }),
    ]);
    expect(notes.map((n) => n.level ?? 1)).toEqual([1, 0.55, 0.55, 1.6]);
  });

  test('gets louder up to the sign that follows, and softer by one step when none does', () => {
    const louder = played([
      quarter(0, 60, { loudness: 'p', spans: { crescendo: 960 } }),
      quarter(1, 62),
      quarter(2, 64, { loudness: 'f' }),
      quarter(3, 65, { spans: { diminuendo: 2880 } }),
    ]);
    expect(louder.map((n) => [n.level, n.levelEnd].map((v) => Number(v!.toFixed(3))))).toEqual([
      [0.55, 0.925],
      [0.925, 1.3],
      [1.3, 1.3],
      [1.3, 1],
    ]);
  });

  test('plays a staccato note for half its length, and leaves a breath after a breath mark', () => {
    const notes = played([
      quarter(0, 60, { marks: ['staccato'] }),
      quarter(1, 62, { marks: ['breath'] }),
      quarter(2, 64),
    ]);
    const lengths = notes.map((n) => Number((n.end - n.start).toFixed(4)));
    expect(lengths[0]).toBeCloseTo(lengths[2] / 2, 3);
    expect(lengths[1]).toBeCloseTo(lengths[2] * 0.75, 3);
  });

  test('gives an accent more weight, and plucks from pizz. until arco', () => {
    const notes = played([
      quarter(0, 60, { marks: ['accent'] }),
      quarter(1, 62, { marks: ['pizz'] }),
      quarter(2, 64),
      quarter(3, 65, { marks: ['arco'] }),
    ]);
    expect(notes.map((n) => [Boolean(n.accent), Boolean(n.plucked)])).toEqual([
      [true, false],
      [false, true],
      [false, true],
      [false, false],
    ]);
  });

  test('trills to the next note up in the key of the movement the note is in', () => {
    const notes = [{ start: 3840, length: 3840, midi: 64, marks: ['trill' as const] }];
    const gMajor = { tonic: 7, minor: false, fifths: 1, scale: [7, 9, 11, 0, 2, 4, 6] };
    const s = mixedMeters({
      notes,
      meters: [{ measure: 0, beats: 4, beatType: 4 }],
      measures: 2,
      movements: [{ measure: 0 }, { measure: 1, key: gMajor }],
    });
    const trill = perform(s, even(s), 2, true).notes;
    // In C major, above E is F. In G major, it is F sharp.
    expect([...new Set(trill.map((n) => n.midi))]).toEqual([64, 66]);
  });

  test('plays a trill between the note and the next one up in the key, ending on the note', () => {
    // In C major, above E is F, a semitone, and above D is E, a tone.
    const trill = played([quarter(0, 64, { marks: ['trill'] }), quarter(1, 62, { marks: ['trill'] }), quarter(2, 60)]);
    const first = trill.filter((n) => n.start < 0.4999);
    expect(first.length).toBeGreaterThan(4);
    expect(first.length % 2).toBe(1);
    expect([...new Set(first.map((n) => n.midi))]).toEqual([64, 65]);
    expect(first.at(-1)!.midi).toBe(64);
    expect(first.slice(1).every((n) => n.slurred)).toBe(true);
    expect(first.at(-1)!.end).toBeCloseTo(0.5, 3);
    const second = trill.filter((n) => n.start >= 0.4999 && n.start < 0.9999);
    expect([...new Set(second.map((n) => n.midi))]).toEqual([62, 64]);
  });

  test('plays a short trill, a mordent and a turn as a few quick notes, then holds the note', () => {
    const pitches = (mark: 'short-trill' | 'mordent' | 'turn', midi: number) =>
      played([quarter(0, midi, { marks: [mark] }), quarter(1, 60)])
        .filter((n) => n.start < 0.4999)
        .map((n) => n.midi);
    // In C major: around E are F and D, and around C are D and B.
    expect(pitches('short-trill', 64)).toEqual([64, 65, 64]);
    expect(pitches('mordent', 64)).toEqual([64, 62, 64]);
    expect(pitches('mordent', 60)).toEqual([60, 59, 60]);
    expect(pitches('turn', 64)).toEqual([65, 64, 62, 64]);
    const turn = played([quarter(0, 64, { marks: ['turn'] }), quarter(1, 60)]).filter((n) => n.start < 0.4999);
    expect(turn.at(-1)!.end - turn.at(-1)!.start).toBeGreaterThan(turn[0].end - turn[0].start);
    expect(turn.slice(1).every((n) => n.slurred)).toBe(true);
  });

  test('plays a tremolo as the note again and again, each with a bow of its own', () => {
    const notes = played([quarter(0, 64, { marks: ['tremolo'] }), quarter(1, 60)]).filter((n) => n.start < 0.4999);
    expect(notes.length).toBe(8);
    expect(notes.every((n) => n.midi === 64 && !n.slurred)).toBe(true);
  });

  test('plays no more than so many sounds for one ornament, however long the note is', () => {
    const notes = [{ start: 0, length: 960 * 400, midi: 64, marks: ['tremolo' as const] }];
    const s = mixedMeters({ notes, meters: [{ measure: 0, beats: 4, beatType: 4 }], measures: 100 });
    const sounds = perform(s, even(s), 300, true).notes;
    expect(sounds).toHaveLength(256);
    expect(sounds.at(-1)!.end - sounds.at(-1)!.start).toBeGreaterThan(100);
  });

  test('leaves an ornament out where the note is too short for it', () => {
    const short = { start: 0, length: 120, midi: 64, marks: ['turn' as const] };
    expect(
      played([short, quarter(1, 60)])
        .filter((n) => n.start < 0.06)
        .map((n) => n.midi),
    ).toEqual([64]);
  });

  test('changes nothing that is heard for bow directions, fingers and tenuto', () => {
    const plain = played([quarter(0, 60), quarter(1, 62)]);
    const marked = played([
      quarter(0, 60, { marks: ['down-bow', 'tenuto'], finger: 1 }),
      quarter(1, 62, { marks: ['up-bow'] }),
    ]);
    expect(marked).toEqual(plain);
  });
});
