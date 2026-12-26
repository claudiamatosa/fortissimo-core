import { firstBeatsPerBar, totalLength } from './bars.ts';
import { type TempoAt, temposOf } from './tempo.ts';
import { TICKS_PER_QUARTER } from './ticks.ts';
import type { BeatGrid, Score } from './types.ts';

/** Beats at a steady tempo, one more than the score needs so its last bar line has a time. */
export function evenGrid(score: Score): BeatGrid {
  const quarters = totalLength(score) / TICKS_PER_QUARTER;
  return {
    beats: Array.from({ length: Math.ceil(quarters) + 1 }, (_, i) => (i * 60) / score.bpm),
    // Saved songs have a whole number of beats to a bar, 1 to 16. The clicks come from the time signatures.
    beatsPerBar: Math.max(1, Math.min(16, Math.round(firstBeatsPerBar(score)))),
    bpm: score.bpm,
  };
}

/**
 * Beats for a score whose speed changes along the way: each beat lasts what the speed at its start says. The songs
 * keep their beats, so the changes stay when the song is saved and opened again.
 */
export function gridWithTempos(score: Score, tempos: TempoAt[]): BeatGrid {
  const even = evenGrid(score);
  const changes = [...tempos].sort((a, b) => a.at - b.at);
  let time = 0;
  const beats = even.beats.map((_, i) => {
    const at = time;
    const bpm = changes.findLast((change) => change.at <= i * TICKS_PER_QUARTER)?.bpm ?? score.bpm;
    time += 60 / bpm;
    return at;
  });
  return { ...even, beats };
}

/** The beats of a score that is written here, where only movements change the speed. */
export const gridOf = (score: Score): BeatGrid => gridWithTempos(score, temposOf(score));
