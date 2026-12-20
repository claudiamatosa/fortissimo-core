import { measureAt } from './bars.ts';
import type { Key, Movement, Score } from './types.ts';

/** The longest name a movement keeps. */
export const LONGEST_MOVEMENT_TITLE = 80;

/** The movement a measure is in, or nothing before the first or in a score without movements. */
export const movementAt = ({ movements = [] }: Pick<Score, 'movements'>, measure: number): Movement | undefined =>
  movements.findLast((movement) => movement.measure <= measure);

/** The key a measure is written in: that of the last movement up to it that has one, or else that of the score. */
export const keyAt = ({ key, movements = [] }: Pick<Score, 'key' | 'movements'>, measure: number): Key =>
  movements.findLast((movement) => movement.measure <= measure && movement.key)?.key ?? key;

/** The key at a moment of the music, in ticks. */
export const keyAtTick = (score: Pick<Score, 'key' | 'movements' | 'meters' | 'measures'>, tick: number): Key =>
  score.movements?.length ? keyAt(score, measureAt(score, tick)) : score.key;

/** The measures of each movement, the last included. Measures before the first movement are a part of their own. */
export function movementRanges({ movements = [], measures }: Pick<Score, 'movements' | 'measures'>) {
  const starts = [...new Set([0, ...movements.map(({ measure }) => measure)])].filter((at) => at < measures);
  return starts.map((first, i) => ({ first, last: (starts[i + 1] ?? measures) - 1 }));
}

const partStarts = (score: Pick<Score, 'movements' | 'measures'>) => movementRanges(score).map(({ first }) => first);

/** The first measure of the part a measure is in. */
export const partStart = (score: Pick<Score, 'movements' | 'measures'>, measure: number) =>
  partStarts(score).findLast((first) => first <= measure) ?? 0;

/** Where the part after the one a measure is in starts, if there is one. */
export const nextPart = (score: Pick<Score, 'movements' | 'measures'>, measure: number) =>
  partStarts(score).find((first) => first > measure);

/** Where to go back to: the start of this part, or from its first bar, the start of the one before. */
export const previousPart = (score: Pick<Score, 'movements' | 'measures'>, measure: number) =>
  partStarts(score).findLast((first) => first < measure);
