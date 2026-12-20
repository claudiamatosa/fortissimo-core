import { isPlayable, pitchAt } from './spelling.ts';

/** The middle line of the staff, counted as in staffPlace. */
export const MIDDLE_LINE = 4 * 7 + 6;
const OCTAVE = 7;

/**
 * The place on the staff for a letter, counted from C, in the octave nearest to another place. Where two are as near,
 * the higher one.
 */
export function placeNear(letter: number, near: number, fifths: number) {
  const places = Array.from({ length: 9 }, (_, octave) => octave * OCTAVE + letter).filter((place) =>
    isPlayable(pitchAt(place, fifths).midi),
  );
  return places.reduce((best, place) => (Math.abs(place - near) <= Math.abs(best - near) ? place : best));
}
