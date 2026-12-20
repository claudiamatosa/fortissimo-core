/**
 * Scores count time in ticks, as MIDI and most notation programs do. 960 to a quarter note holds triplets, quintuplets,
 * sextuplets, 32nds, 64ths and grace notes in whole numbers.
 */
export const TICKS_PER_QUARTER = 960;
export const SIXTEENTH = TICKS_PER_QUARTER / 4;
export const WHOLE = TICKS_PER_QUARTER * 4;
