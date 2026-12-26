import { LONGEST_SHEET } from '../audio/limits.ts';
import { barStarts, totalLength } from './bars.ts';
import { speedInTitle, type TempoAt } from './tempo.ts';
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

/** The first bar of a movement, with the first speed marked in it. */
interface FirstBar {
  movement: Movement;
  start: number;
  end: number;
  mark?: number;
}

/** The first bar of every movement, worked out once, as a file can have thousands of movements. */
function firstBarsOf(score: Score, marks: TempoAt[]): FirstBar[] {
  const starts = barStarts(score);
  let next = 0;
  return (score.movements ?? []).map((movement) => {
    const start = starts[movement.measure];
    const end = starts[movement.measure + 1] ?? totalLength(score);
    while (next < marks.length && marks[next].at < start) next++;
    const mark = marks[next]?.at < end ? marks[next].bpm : undefined;
    return { movement, start, end, mark };
  });
}

/**
 * Gives each movement its speed: the one marked in its first bar, or else what `unmarked` gives. A movement without
 * either goes on in the speed before it. `marks` are all the speeds in the file, in order.
 */
function speedsOf(
  score: Score,
  marks: TempoAt[],
  bars: FirstBar[],
  unmarked: (movement: Movement) => number | undefined,
): { score: Score; tempos: TempoAt[] } {
  const timed = bars.map((bar) => ({ ...bar, speed: bar.mark ?? unmarked(bar.movement) }));
  const [first] = timed;
  const isAtStart = first.movement.measure === 0;
  // The first speed of the file is that of the first bars only if it comes before the next movement.
  const next = isAtStart ? timed[1] : first;
  const early = marks.find(({ at }) => !next || at < next.start)?.bpm;
  const bpm = (isAtStart ? first.speed : undefined) ?? early ?? DEFAULT_BPM;
  let before = bpm;
  const movements = timed.map(({ movement, speed }) => {
    if (!speed || speed === before) return movement;
    before = speed;
    return { ...movement, bpm: speed };
  });
  // A movement with a speed has it from its first note, instead of the marks in its first bar. Others stay.
  const own = timed.flatMap(({ start, end, speed }) => (speed === undefined ? [] : [{ at: start, end, bpm: speed }]));
  const isInside = ({ at }: TempoAt) => !own.some((bar) => at >= bar.at && at < bar.end);
  const tempos = [...own.map(({ at, bpm: speed }) => ({ at, bpm: speed })), ...marks.filter(isInside)]
    .filter(({ at }) => at > 0)
    .sort((a, b) => a.at - b.at)
    .filter(({ bpm: speed }, i, all) => speed !== (all[i - 1]?.bpm ?? bpm));
  return { score: { ...score, bpm, movements }, tempos };
}

/** The speeds as the file marks them, without what the titles ask for. */
export const asMarked = (score: Score, marks: TempoAt[]) =>
  score.movements?.length ? speedsOf(score, marks, firstBarsOf(score, marks), () => undefined) : { score, tempos: [] };

/** How much faster each try is, when a piece is too long, and the fastest a movement gets that way. */
const FASTER = 1.02;
const FASTEST = 240;

/**
 * The speed of every movement. Where slow movements would make the piece longer than can be kept, all the speeds that
 * come from titles are raised by the same share, so that an Adagio stays slower than an Allegro.
 */
export function withSpeeds(score: Score, marks: TempoAt[]): { score: Score; tempos: TempoAt[] } {
  if (!score.movements?.length) return { score, tempos: [] };
  const bars = firstBarsOf(score, marks);
  const at = (share: number) =>
    speedsOf(score, marks, bars, ({ title }) =>
      Math.min(FASTEST, Math.round((speedInTitle(title) ?? DEFAULT_BPM) * share)),
    );
  let share = 1;
  let timed = at(share);
  while (lasts(timed.score, timed.tempos) > LONGEST_SHEET && share < 3) {
    share *= FASTER;
    timed = at(share);
  }
  // Very fast marks can make a piece fit that doesn't at the fastest speed given here: it keeps what the file says.
  return lasts(timed.score, timed.tempos) > LONGEST_SHEET ? asMarked(score, marks) : timed;
}
