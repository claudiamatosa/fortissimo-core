import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { findKey, makeScore } from './score.ts';
import type { BeatGrid, Difficulty, Score, SungNote } from './types.ts';

const notes = (pitches: number[]) => pitches.map((midi, i) => ({ start: i * 0.5, end: i * 0.5 + 0.5, midi }));
const grid = { beats: Array.from({ length: 64 }, (_, i) => i * 0.5), beatsPerBar: 4, bpm: 120 };

test('finds the key of a G major tune', () => {
  const key = findKey(notes([67, 69, 71, 72, 74, 76, 78, 79, 74, 71, 67, 67]));
  expect(key).toMatchObject({ tonic: 7, minor: false, fifths: 1 });
});

test('moves a low voice up by whole octaves into the violin range', () => {
  const tune = [48, 50, 52, 53, 55, 53, 52, 48];
  const score = makeScore(notes(tune), grid, 'Expert');
  const shift = score.notes[0].midi - tune[0];
  expect(shift % 12).toBe(0);
  expect(score.notes.map((n) => n.midi - shift)).toEqual(tune);
  expect(Math.min(...score.notes.map((n) => n.midi))).toBeGreaterThanOrEqual(55);
});

test('keeps beginners in first position', () => {
  const score = makeScore(notes([72, 76, 79, 84, 88, 91, 84, 72]), grid, 'Beginner');
  for (const { midi } of score.notes) {
    expect(midi).toBeGreaterThanOrEqual(55);
    expect(midi).toBeLessThanOrEqual(83);
  }
});

test('counts whole bars', () => {
  expect(makeScore(notes([60, 62, 64, 65, 67]), grid, 'Beginner').measures).toBe(2);
});

test('explains when there is nothing to write', () => {
  expect(() => makeScore([], grid, 'Beginner')).toThrow('No clear melody');
});

test('recording songs keep their score, in ticks', () => {
  const golden = JSON.parse(readFileSync('src/score/fixtures/recordingScores.json', 'utf8'));
  for (const [name, { song, score }] of Object.entries<{
    song: { melody: SungNote[]; grid: BeatGrid };
    score: OldScore;
  }>(golden)) {
    const level = name.split('/')[1] as Difficulty;
    const { beatsPerBar, ...rest } = score;
    expect(makeScore(song.melody, song.grid, level), name).toEqual({
      ...rest,
      notes: score.notes.map((n) => ({ ...n, start: n.start * 240, length: n.length * 240 })),
      meters: [{ measure: 0, beats: beatsPerBar, beatType: 4 }],
    });
  }
});

type OldScore = Omit<Score, 'meters'> & { beatsPerBar: number };
