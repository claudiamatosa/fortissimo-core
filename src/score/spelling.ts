import type { Alter, WrittenNote } from './types.ts';

const NATURALS = [0, 2, 4, 5, 7, 9, 11];
const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const LETTERS = 'CDEFGAB';
/** The order sharps join a key signature, as letters from C. Flats join in reverse. */
const SHARP_ORDER = [3, 0, 4, 1, 5, 2, 6];

/** The open G string, and the highest E most players reach. */
export const LOWEST = 55;
const HIGHEST = 100;

export interface Spelling {
  /** Counted from C. */
  letter: number;
  alter: Alter;
  octave: number;
}

export function spell(midi: number, fifths: number, alter?: Alter): Spelling {
  const natural = midi - (alter ?? 0);
  const letter = NATURALS.indexOf(natural % 12);
  if (alter !== undefined && letter >= 0) return { letter, alter, octave: Math.floor(natural / 12) - 1 };
  const [name, accidental] = (fifths < 0 ? FLATS : SHARPS)[midi % 12];
  return {
    letter: LETTERS.indexOf(name),
    alter: accidental ? (accidental === '#' ? 1 : -1) : 0,
    octave: Math.floor(midi / 12) - 1,
  };
}

/** Height on the staff, counted in lines and spaces. */
export function staffPlace(midi: number, fifths: number, alter?: Alter) {
  const { letter, octave } = spell(midi, fifths, alter);
  return octave * 7 + letter;
}

/** The pitch written at a place on the staff when nothing but the key signature changes it. */
export function pitchAt(place: number, fifths: number): { midi: number; alter: Alter } {
  const letter = place % 7;
  const order = SHARP_ORDER.indexOf(letter);
  const alter = fifths > order ? 1 : -fifths > 6 - order ? -1 : 0;
  return { midi: NATURALS[letter] + 12 * (Math.floor(place / 7) + 1) + alter, alter };
}

export const isPlayable = (midi: number) => midi >= LOWEST && midi <= HIGHEST;

/** Moves by lines and spaces, stopping at the edges of the violin's range. */
export function shiftPitch({ midi, alter }: Pick<WrittenNote, 'midi' | 'alter'>, steps: number, fifths: number) {
  const from = staffPlace(midi, fifths, alter);
  for (let left = Math.abs(steps); left > 0; left--) {
    const pitch = pitchAt(from + Math.sign(steps) * left, fifths);
    if (isPlayable(pitch.midi)) return pitch;
  }
  return { midi, alter: spell(midi, fifths, alter).alter };
}
