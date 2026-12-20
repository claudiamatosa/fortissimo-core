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
