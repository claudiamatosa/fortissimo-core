import { barStart } from './bars.ts';
import type { Performance } from './performance.ts';
import type { Score } from './types.ts';

/** Measures to play again and again, counted from 0, with the last one included. */
export interface Section {
  first: number;
  last: number;
}

/** When a section is heard, in seconds. Undefined when the recording ends before it. */
export function sectionTimes(
  { first, last }: Section,
  score: Pick<Score, 'meters'>,
  { timeOf, duration }: Pick<Performance, 'timeOf' | 'duration'>,
) {
  const from = timeOf(barStart(score, first));
  // Measured to the last moment inside the section, because after it the music may jump somewhere else.
  const to = Math.min(duration, timeOf(barStart(score, last + 1) - 1));
  return to > from ? { from, to } : undefined;
}
