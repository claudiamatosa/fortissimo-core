import { barStart, totalLength } from './bars.ts';
import { TICKS_PER_QUARTER } from './ticks.ts';
import type { BeatGrid, Score } from './types.ts';

/** How much slower or faster a song can play. Stretched recordings sound poor beyond this. */
export const SLOWEST = 0.5;
export const FASTEST = 1.5;

/** A usual speed for each tempo name, in quarter notes a minute, and where the name starts to fit. */
export const TEMPOS = [
  { name: 'largo', bpm: 50, from: 0 },
  { name: 'adagio', bpm: 70, from: 60 },
  { name: 'andante', bpm: 88, from: 78 },
  { name: 'moderato', bpm: 112, from: 106 },
  { name: 'allegro', bpm: 132, from: 120 },
  { name: 'presto', bpm: 180, from: 168 },
] as const;

export type TempoName = (typeof TEMPOS)[number]['name'];

export const tempoName = (bpm: number): TempoName => TEMPOS.findLast(({ from }) => bpm >= from)!.name;

/** The slowest and fastest whole beats a minute for a song, which always include its own. */
export function tempoRange(songBpm: number) {
  const own = Math.round(songBpm);
  return {
    own,
    least: Math.min(own, Math.ceil(songBpm * SLOWEST)),
    most: Math.max(own, Math.floor(songBpm * FASTEST)),
  };
}

/** Beats a minute are whole numbers to people, but the song's own speed is exact, so going back to it is too. */
export function speedFor(bpm: number, songBpm: number) {
  const { own, least, most } = tempoRange(songBpm);
  if (bpm === own) return 1;
  return Math.max(SLOWEST, Math.min(FASTEST, Math.max(least, Math.min(most, bpm)) / songBpm));
}

/** What speed words mean in the title of a movement, in quarter notes a minute. */
const WORDS: Record<string, number> = {
  grave: 45,
  largo: 50,
  lento: 55,
  larghetto: 60,
  adagio: 70,
  /** A common misspelling. */
  adaggio: 70,
  adagietto: 72,
  andante: 88,
  andantino: 92,
  moderato: 112,
  allegretto: 116,
  allegro: 132,
  vivace: 150,
  vivo: 150,
  presto: 180,
  prestissimo: 200,
};
/** One speed, though it has the words of two. */
const ALLEGRO_MODERATO = 116;

/** The speed that a title such as "II. Adagio" asks for, from the first speed word in it. */
export function speedInTitle(title = ''): number | undefined {
  const words = title.toLowerCase().match(/\p{L}+/gu) ?? [];
  const at = words.findIndex((word) => Object.hasOwn(WORDS, word));
  if (at < 0) return undefined;
  return words[at] === 'allegro' && words[at + 1] === 'moderato' ? ALLEGRO_MODERATO : WORDS[words[at]];
}

/** A speed, in quarter notes a minute, from a place in the music on, in ticks. */
export interface TempoAt {
  at: number;
  bpm: number;
}

/** The speed a measure is written in: that of the last movement up to it that has one, or else that of the score. */
export const bpmAt = ({ bpm, movements = [] }: Pick<Score, 'bpm' | 'movements'>, measure: number): number =>
  movements.findLast((movement) => movement.measure <= measure && movement.bpm)?.bpm ?? bpm;

/** The speed of the beat at a place, or of the first one after it. A beat that has begun ends in its own speed. */
export function tempoIn({ beats }: BeatGrid, tick: number): number {
  const beat = Math.max(0, Math.min(beats.length - 2, Math.ceil(tick / TICKS_PER_QUARTER)));
  // Seconds are not exact, and speeds have no more than a few decimals.
  return Math.round(60_000 / (beats[beat + 1] - beats[beat])) / 1000;
}

/** Where movements change the speed. */
export const temposOf = (score: Pick<Score, 'movements' | 'meters'>): TempoAt[] =>
  (score.movements ?? []).flatMap(({ measure, bpm }) => (bpm ? [{ at: barStart(score, measure), bpm }] : []));

/** How long the score lasts as written, without repeats, in seconds. */
export function secondsLong(score: Pick<Score, 'bpm' | 'movements' | 'meters' | 'measures'>): number {
  const end = totalLength(score);
  const parts = [{ at: 0, bpm: score.bpm }, ...temposOf(score)];
  return parts.reduce((sum, { at, bpm }, i) => {
    const until = Math.min(end, parts[i + 1]?.at ?? end);
    return sum + (Math.max(0, until - at) / TICKS_PER_QUARTER) * (60 / bpm);
  }, 0);
}
