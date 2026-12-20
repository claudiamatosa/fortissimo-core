import type { MeasureSign, Score } from './types.ts';

/** Signs read before the notes of a bar. Every other sign is read after them. */
const OPENING: readonly MeasureSign[] = ['repeat-start', 'ending-1', 'ending-2', 'segno', 'coda'];

/** The signs of a measure, counted from 0, split into those at its start and those at its end, in their order. */
export function barSigns({ signs = {} }: Pick<Score, 'signs'>, measure: number) {
  const all = signs[measure] ?? [];
  return { start: all.filter((s) => OPENING.includes(s)), end: all.filter((s) => !OPENING.includes(s)) };
}
