import type { Score } from '../score/types.ts';

/** An empty score: two bars of 4/4, then two of 3/8. */
export const mixedMeters = (over: Partial<Score> = {}): Score => ({
  notes: [],
  meters: [
    { measure: 0, beats: 4, beatType: 4 },
    { measure: 2, beats: 3, beatType: 8 },
  ],
  key: { tonic: 0, minor: false, fifths: 0, scale: [0, 2, 4, 5, 7, 9, 11] },
  bpm: 120,
  measures: 4,
  ...over,
});
