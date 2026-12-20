import type { Key } from './types.ts';

/** The most sharps or flats in a key signature. */
export const MOST_SIGNS = 7;

/** The key with a number of sharps, or flats below 0. */
export function keyWith(fifths: number, minor: boolean): Key {
  const major = (((fifths * 7) % 12) + 12) % 12;
  return {
    tonic: minor ? (major + 9) % 12 : major,
    minor,
    fifths,
    scale: [0, 2, 4, 5, 7, 9, 11].map((step) => (major + step) % 12),
  };
}

/** The note a key is named after: the letter, counted from C, and whether it is sharp or flat. */
export function tonicOf({ fifths, minor }: Pick<Key, 'fifths' | 'minor'>) {
  // Every fifth up is four letters on, and minor keys are named two letters below.
  const letter = (((fifths * 4 - (minor ? 2 : 0)) % 7) + 7) % 7;
  const along = fifths + (minor ? 3 : 0);
  return { letter, sign: along > 5 ? 1 : along < -1 ? -1 : 0 } as const;
}
