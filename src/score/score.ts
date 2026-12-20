import { writeRhythm } from './rhythm.ts';
import { LOWEST } from './spelling.ts';
import { SIXTEENTH } from './ticks.ts';
import type { BeatGrid, Difficulty, Key, Score, SungNote } from './types.ts';

const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
const FIFTHS = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5];

const HIGHEST: Record<Difficulty, number> = { Beginner: 83, Intermediate: 88, Expert: 96 };
export const DIFFICULTIES: Difficulty[] = ['Beginner', 'Intermediate', 'Expert'];
const COMFORTABLE_MIDDLE = 71;

/** Compares how long each pitch is held with the typical profile of every key. */
export function findKey(notes: SungNote[]): Key {
  const held = new Array<number>(12).fill(0);
  for (const n of notes) held[n.midi % 12] += n.end - n.start;

  let best = { fit: -Infinity, tonic: 0, minor: false };
  for (let tonic = 0; tonic < 12; tonic++) {
    for (const minor of [false, true]) {
      const profile = minor ? MINOR : MAJOR;
      const fit = correlation(
        held,
        held.map((_, i) => profile[(i - tonic + 12) % 12]),
      );
      if (fit > best.fit) best = { fit, tonic, minor };
    }
  }
  const relativeMajor = best.minor ? (best.tonic + 3) % 12 : best.tonic;
  return {
    tonic: best.tonic,
    minor: best.minor,
    fifths: FIFTHS[relativeMajor],
    scale: [0, 2, 4, 5, 7, 9, 11].map((step) => (relativeMajor + step) % 12),
  };
}

export function makeScore(melody: SungNote[], grid: BeatGrid, level: Difficulty): Score {
  if (melody.length === 0) throw new Error('No clear melody found');
  const key = findKey(melody);
  const written = writeRhythm(melody, grid, level);
  const toViolin = violinRange(
    written.map((n) => n.midi),
    HIGHEST[level],
  );
  // The rhythm is worked out in sixteenths, the finest a sung note is written in, then counted in ticks.
  const notes = written.map((n) => ({
    ...n,
    start: n.start * SIXTEENTH,
    length: n.length * SIXTEENTH,
    midi: toViolin(n.midi),
  }));
  const last = written.at(-1)!;
  return {
    notes,
    key,
    meters: [{ measure: 0, beats: grid.beatsPerBar, beatType: 4 }],
    bpm: grid.bpm,
    measures: Math.ceil((last.start + last.length) / (grid.beatsPerBar * 4)),
  };
}

/** One octave shift for the whole tune, so its shape survives; only stragglers move alone. */
export function violinRange(pitches: number[], highest: number) {
  const middle = [...pitches].sort((a, b) => a - b)[pitches.length >> 1];
  const cost = (shift: number) =>
    pitches.filter((p) => p + shift < LOWEST || p + shift > highest).length * 100 +
    Math.abs(middle + shift - COMFORTABLE_MIDDLE);
  const shift = [-24, -12, 0, 12, 24, 36].reduce((a, b) => (cost(b) < cost(a) ? b : a));
  return (pitch: number) => {
    let p = pitch + shift;
    while (p < LOWEST) p += 12;
    while (p > highest) p -= 12;
    return p;
  };
}

function correlation(a: number[], b: number[]) {
  const mean = (v: number[]) => v.reduce((x, y) => x + y, 0) / v.length;
  const ma = mean(a);
  const mb = mean(b);
  let ab = 0;
  let aa = 0;
  let bb = 0;
  a.forEach((v, i) => {
    ab += (v - ma) * (b[i] - mb);
    aa += (v - ma) ** 2;
    bb += (b[i] - mb) ** 2;
  });
  return ab / (Math.sqrt(aa * bb) || 1);
}
