import { TICKS_PER_QUARTER, WHOLE } from './ticks.ts';
import type { Meter, Score } from './types.ts';

type Meters = Pick<Score, 'meters'>;

/** The time signature a measure is in. Measures count from 0. */
export const meterAt = ({ meters }: Meters, measure: number): Meter =>
  meters.findLast((m) => m.measure <= measure) ?? meters[0];

export const barLength = ({ beats, beatType }: Pick<Meter, 'beats' | 'beatType'>) => (beats * WHOLE) / beatType;

/** Where a measure begins, in ticks. Measure `measures` is the end of the score. */
export function barStart({ meters }: Meters, measure: number) {
  let start = 0;
  meters.forEach((meter, i) => {
    const until = Math.min(measure, meters[i + 1]?.measure ?? Infinity);
    if (until > meter.measure) start += (until - meter.measure) * barLength(meter);
  });
  return start;
}

export const totalLength = (score: Pick<Score, 'meters' | 'measures'>) => barStart(score, score.measures);

/** The measure a position falls in, or the last one for positions after the end. One pass over the meters. */
export function measureAt({ meters, measures }: Pick<Score, 'meters' | 'measures'>, position: number) {
  let start = 0;
  for (const [i, meter] of meters.entries()) {
    const length = barLength(meter);
    const bars = (meters[i + 1]?.measure ?? measures) - meter.measure;
    if (position < start + bars * length || i === meters.length - 1)
      return Math.min(measures - 1, meter.measure + Math.max(0, Math.floor((position - start) / length)));
    start += bars * length;
  }
  return 0;
}

/** 6/8, 9/8 and 12/8 are felt in dotted quarters. */
export const isCompound = ({ beats, beatType }: Pick<Meter, 'beats' | 'beatType'>) =>
  beatType >= 8 && beats % 3 === 0 && beats > 3;

/** How far apart the metronome's clicks are in a meter, in ticks. */
export const clickLength = (meter: Pick<Meter, 'beats' | 'beatType'>) =>
  isCompound(meter) ? (3 * WHOLE) / meter.beatType : WHOLE / meter.beatType;

/** The same for the bar a position is in. */
export const beatAt = (score: Pick<Score, 'meters' | 'measures'>, position: number) =>
  clickLength(meterAt(score, measureAt(score, position)));

/** Quarter notes in a bar of the first time signature, where one number has to stand for the whole score. */
export const firstBeatsPerBar = (score: Meters) => barLength(score.meters[0]) / TICKS_PER_QUARTER;

/** Where each bar starts, in one pass, for finding many of them. The same as barStart. */
export function barStarts(score: Pick<Score, 'meters' | 'measures'>): number[] {
  const starts = new Array<number>(score.measures);
  let at = 0;
  let meter = 0;
  for (let measure = 0; measure < score.measures; measure++) {
    while (score.meters[meter + 1]?.measure <= measure) meter++;
    starts[measure] = at;
    at += barLength(score.meters[meter]);
  }
  return starts;
}

/**
 * For finding the bars of many positions: works out where each bar starts once, then finds each position by halves.
 * The same as measureAt.
 */
export function barFinder(score: Pick<Score, 'meters' | 'measures'>) {
  const starts = barStarts(score);
  return (position: number) => {
    let low = 0;
    let high = score.measures - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (starts[middle] <= position) low = middle;
      else high = middle - 1;
    }
    return low;
  };
}
