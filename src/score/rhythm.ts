import { SIXTEENTH, TICKS_PER_QUARTER } from './ticks.ts';
import type { BeatGrid, Difficulty, SungNote, WrittenNote } from './types.ts';

interface Style {
  /** Smallest step between written notes, in sixteenths. */
  step: number;
  /** Cost of starting on the half beat, and on the sixteenths around it. */
  halfBeat: number;
  quarterBeat: number;
  /** Cost of merging two sung notes into one. */
  merge: number;
  /** Silences up to this many sixteenths are written as a longer note. */
  hold: number;
  /** Rests begin on multiples of this many sixteenths. */
  restStep: number;
}

const STYLES: Record<Difficulty, Style> = {
  Beginner: { step: 2, halfBeat: 0.5, quarterBeat: 0, merge: 0.5, hold: 5, restStep: 4 },
  Intermediate: { step: 1, halfBeat: 0.2, quarterBeat: 1, merge: 1, hold: 3, restStep: 2 },
  Expert: { step: 1, halfBeat: 0.1, quarterBeat: 0.3, merge: 2.5, hold: 2, restStep: 2 },
};

/** How strongly the spacing between notes matters, next to where each one falls. */
const SPACING_WEIGHT = 0.3;

/** When a written position, in ticks, is heard. The grid has a beat for every quarter note. */
export function secondsAt({ beats }: BeatGrid, tick: number) {
  const beat = tick / TICKS_PER_QUARTER;
  const i = Math.min(beats.length - 2, Math.max(0, Math.floor(beat)));
  return beats[i] + (beat - i) * (beats[i + 1] - beats[i]);
}

/** The written position heard at a time, in ticks. */
export const tickAt = (grid: BeatGrid, seconds: number) => sixteenthAt(grid, seconds) * SIXTEENTH;

function sixteenthAt({ beats }: BeatGrid, seconds: number) {
  let low = 0;
  let high = beats.length - 2;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (beats[mid] <= seconds) low = mid;
    else high = mid - 1;
  }
  return 4 * (low + (seconds - beats[low]) / (beats[low + 1] - beats[low]));
}

/** Chooses the simplest rhythm that still fits the whole line, rather than rounding each note. */
export function writeRhythm(sung: SungNote[], grid: BeatGrid, level: Difficulty): WrittenNote[] {
  if (sung.length === 0) return [];
  const style = STYLES[level];
  const raw = sung.map((n) => sixteenthAt(grid, n.start));
  const late = usualLateness(raw);
  const onsets = raw.map((p) => p - late);
  const starts = chooseStarts(onsets, style);

  const merged: { start: number; end: number; midi: number; sungLength: number }[] = [];
  sung.forEach((note, i) => {
    const end = sixteenthAt(grid, note.end) - late;
    const sungLength = note.end - note.start;
    const last = merged.at(-1);
    if (last?.start !== starts[i]) {
      merged.push({ start: starts[i], end, midi: note.midi, sungLength });
    } else {
      last.end = Math.max(last.end, end);
      if (sungLength > last.sungLength) Object.assign(last, { midi: note.midi, sungLength });
    }
  });

  return merged.map(({ start, end, midi }, i) => {
    const next = merged[i + 1]?.start ?? Infinity;
    const restAt = Math.round(end / style.restStep) * style.restStep;
    const firstRest = (Math.floor(start / style.restStep) + 1) * style.restStep;
    const stop = next - end <= style.hold ? next : Math.min(next, Math.max(firstRest, restAt));
    return { start, length: stop - start, midi };
  });
}

/** Singers tend to land consistently behind (or ahead of) the beat. Measured against half beats. */
export function usualLateness(onsets: number[]) {
  if (onsets.length < 8) return 0;
  let x = 0;
  let y = 0;
  for (const p of onsets) {
    x += Math.cos(Math.PI * p);
    y += Math.sin(Math.PI * p);
  }
  const agreement = Math.hypot(x, y) / onsets.length;
  if (agreement < 0.15) return 0;
  return Math.min(0.7, Math.max(-0.3, Math.atan2(y, x) / Math.PI));
}

function chooseStarts(onsets: number[], style: Style): number[] {
  type Option = { at: number; cost: number; from: number };
  const columns: Option[][] = [];

  onsets.forEach((onset, i) => {
    const centre = Math.round(onset / style.step) * style.step;
    const column: Option[] = [];
    for (let at = centre - 2 * style.step; at <= centre + 2 * style.step; at += style.step) {
      if (at < 0) continue;
      const place = at % 4;
      const placeCost = place === 0 ? 0 : place === 2 ? style.halfBeat : style.quarterBeat;
      const own = (onset - at) ** 2 + placeCost;
      if (i === 0) {
        column.push({ at, cost: own, from: -1 });
        continue;
      }
      let best: Option | undefined;
      columns[i - 1].forEach((previous, from) => {
        if (previous.at > at) return;
        const spacing = at - previous.at - (onset - onsets[i - 1]);
        const step = previous.at === at ? style.merge : SPACING_WEIGHT * spacing ** 2;
        const cost = previous.cost + own + step;
        if (!best || cost < best.cost) best = { at, cost, from };
      });
      if (best) column.push(best);
    }
    // A note before the first bar line has no place on the page except its start.
    if (column.length === 0) column.push({ at: columns[i - 1]?.[0].at ?? 0, cost: 0, from: i ? 0 : -1 });
    columns.push(column);
  });

  const starts = new Array<number>(onsets.length);
  let index = columns.at(-1)!.reduce((b, o, i, all) => (o.cost < all[b].cost ? i : b), 0);
  for (let i = onsets.length - 1; i >= 0; i--) {
    starts[i] = columns[i][index].at;
    index = columns[i][index].from;
  }
  return starts;
}
