import { LONGEST_SHEET } from '../audio/limits.ts';
import { barStart, totalLength } from './bars.ts';
import { bpmAt, speedInTitle, type TempoAt } from './tempo.ts';
import { TICKS_PER_QUARTER } from './ticks.ts';
import type { Movement, Score } from './types.ts';

/** The speed of music that gives none, in quarter notes a minute. */
export const DEFAULT_BPM = 96;

/** How long music lasts whose speed changes along the way, in seconds. */
export function lasts(score: Score, tempos: TempoAt[]): number {
  const end = totalLength(score);
  const parts = [{ at: 0, bpm: score.bpm }, ...tempos].filter(({ at }) => at < end);
  return parts.reduce(
    (sum, { at, bpm }, i) => sum + (((parts[i + 1]?.at ?? end) - at) / TICKS_PER_QUARTER) * (60 / bpm),
    0,
  );
}

/**
 * Gives each movement its speed: the one marked in its first bar, or else what `unmarked` gives. A movement without
 * either goes on in the speed before it. `marks` are all the speeds in the file, in order.
 */
function speedsOf(
  score: Score,
  marks: TempoAt[],
  unmarked: (movement: Movement) => number | undefined,
): { score: Score; tempos: TempoAt[] } {
  const movements = score.movements ?? [];
  const startOf = ({ measure }: Movement) => barStart(score, measure);
  const speedOf = (movement: Movement): number | undefined => {
    const end = barStart(score, movement.measure + 1);
    const mark = marks.find(({ at }) => at >= startOf(movement) && at < end)?.bpm;
    return mark ?? unmarked(movement);
  };
  const [first] = movements;
  const isAtStart = first.measure === 0;
  // The first speed of the file is that of the first bars only if it comes before the next movement.
  const next = isAtStart ? movements[1] : first;
  const early = marks.find(({ at }) => !next || at < startOf(next))?.bpm;
  const bpm = (isAtStart ? speedOf(first) : undefined) ?? early ?? DEFAULT_BPM;
  let before = bpm;
  const timed = movements.map((movement) => {
    const own = movement === first && isAtStart ? bpm : speedOf(movement);
    if (!own || own === before) return movement;
    before = own;
    return { ...movement, bpm: own };
  });
  const whole = { ...score, bpm, movements: timed };
  // A movement with a speed has it from its first note, instead of the marks in its first bar. Others stay.
  const own = movements.filter((movement) => speedOf(movement) !== undefined);
  const starts = own.map((movement) => ({ at: startOf(movement), bpm: bpmAt(whole, movement.measure) }));
  const isInside = ({ at }: TempoAt) =>
    !own.some((movement) => at >= startOf(movement) && at < barStart(score, movement.measure + 1));
  const tempos = [...starts, ...marks.filter(isInside)]
    .filter(({ at }) => at > 0)
    .sort((a, b) => a.at - b.at)
    .filter(({ bpm: speed }, i, all) => speed !== (all[i - 1]?.bpm ?? bpm));
  return { score: whole, tempos };
}

/** The speeds as the file marks them, without what the titles ask for. */
export const asMarked = (score: Score, marks: TempoAt[]) =>
  score.movements?.length ? speedsOf(score, marks, () => undefined) : { score, tempos: [] };

/** How much faster each try is, when a piece is too long, and the fastest a movement gets that way. */
const FASTER = 1.02;
const FASTEST = 240;

/**
 * The speed of every movement. Where slow movements would make the piece longer than can be kept, all the speeds that
 * come from titles are raised by the same share, so that an Adagio stays slower than an Allegro.
 */
export function withSpeeds(score: Score, marks: TempoAt[]): { score: Score; tempos: TempoAt[] } {
  if (!score.movements?.length) return { score, tempos: [] };
  const at = (share: number) =>
    speedsOf(score, marks, ({ title }) => Math.min(FASTEST, Math.round((speedInTitle(title) ?? DEFAULT_BPM) * share)));
  let share = 1;
  let timed = at(share);
  // At a share where no movement is slower than the usual speed, it is as long as the file says, which fits.
  while (lasts(timed.score, timed.tempos) > LONGEST_SHEET && share < 3) {
    share *= FASTER;
    timed = at(share);
  }
  return timed;
}
