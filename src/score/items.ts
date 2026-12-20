import { barLength, barStart, clickLength, isCompound, measureAt, meterAt, totalLength } from './bars.ts';
import type { Score, ScoreItem, WrittenNote } from './types.ts';

/** Lengths one note or rest can be written as, in ticks, longest first. */
export const VALUES: [length: number, type: string, dotted: boolean][] = [
  [3840, 'whole', false],
  [2880, 'half', true],
  [1920, 'half', false],
  [1440, 'quarter', true],
  [960, 'quarter', false],
  [720, 'eighth', true],
  [480, 'eighth', false],
  [360, '16th', true],
  [240, '16th', false],
  [180, '32nd', true],
  [120, '32nd', false],
  [60, '64th', false],
];

/** Lengths the editor offers, from a whole note to a sixteenth. Shorter notes are only read from files. */
export const EDIT_VALUES = VALUES.filter(([value]) => [3840, 2880, 1920, 1440, 960, 720, 480, 240].includes(value));

export const isNote = (item: ScoreItem): item is WrittenNote => 'midi' in item;

export const endOf = ({ start, length }: { start: number; length: number }) => start + length;

/**
 * Breaks a stretch at bar lines, and wherever needed to keep the beats easy to see. Leaves out time inside tuplets,
 * where every rest is listed. A note of a beat and a half can start between beats, as a dotted note is easier to read
 * than two that are joined. A rest can't, and neither hides the middle of a measure.
 */
export function split(
  start: number,
  end: number,
  score: Pick<Score, 'meters' | 'measures' | 'tuplets'>,
  isNote = false,
) {
  const pieces: { start: number; length: number }[] = [];
  const tuplets = score.tuplets ?? [];
  for (let at = start; at < end; ) {
    const inside = tuplets.find((t) => t.start <= at && at < t.end);
    if (inside) {
      at = inside.end;
      continue;
    }
    const measure = measureAt(score, at);
    const meter = meterAt(score, measure);
    const bar = barStart(score, measure);
    const nextTuplet = Math.min(...tuplets.filter((t) => t.start > at).map((t) => t.start), Infinity);
    const left = Math.min(end, bar + barLength(meter), nextTuplet) - at;
    const beat = clickLength(meter);
    const into = (at - bar) % beat;
    const toBeat = into === 0 ? 0 : beat - into;
    const isBetween = into !== 0 && into % (beat / 2) === 0;
    const half = meter.beats % 4 === 0 ? barLength(meter) / 2 : barLength(meter);
    const canBeDotted = isNote && isBetween && !isCompound(meter) && ((at - bar) % half) + 1.5 * beat <= half;
    const found = VALUES.find(
      ([value]) =>
        value <= left &&
        (toBeat === 0 || value <= toBeat || (isBetween && value === beat) || (canBeDotted && value === 1.5 * beat)),
    );
    // Past the beat rule, the longest value that fits; only time shorter than any value is left as it is.
    const length = (found ?? VALUES.find(([value]) => value <= left))?.[0] ?? left;
    pieces.push({ start: at, length });
    at += length;
  }
  return pieces;
}

/** Everything written in the score, in order and without gaps. */
export function itemsOf(score: Score): ScoreItem[] {
  const items: ScoreItem[] = [];
  let position = 0;
  for (const item of [...score.notes, ...(score.rests ?? [])].sort((a, b) => a.start - b.start)) {
    items.push(...split(position, item.start, score), item);
    position = endOf(item);
  }
  return [...items, ...split(position, totalLength({ ...score, measures: Math.max(1, score.measures) }), score)];
}

export const itemAt = (score: Score, position: number) =>
  itemsOf(score).find((item) => item.start <= position && position < endOf(item));

/** Joins tied notes, so they sound as one. */
export function soundingNotes(notes: WrittenNote[]): WrittenNote[] {
  const sounding: WrittenNote[] = [];
  for (const note of notes) {
    const last = sounding.at(-1);
    if (last?.tied) Object.assign(last, { length: endOf(note) - last.start, tied: note.tied });
    else sounding.push({ ...note });
  }
  return sounding;
}
