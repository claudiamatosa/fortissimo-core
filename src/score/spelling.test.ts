import { expect, test } from 'vitest';
import { pitchAt, shiftPitch, spell, staffPlace } from './spelling.ts';

test.each([
  [60, 0, undefined, 'C0 4'],
  [61, 1, undefined, 'C1 4'],
  [61, -1, undefined, 'D-1 4'],
  [63, 1, -1, 'E-1 4'],
  [60, 0, 1, 'B1 3'],
  [59, 0, -1, 'C-1 4'],
  // There is no letter a sharp below D, so the key decides.
  [62, 0, 1, 'D0 4'],
] as const)('spells %s in a key with %s sharps', (midi, fifths, alter, expected) => {
  const { letter, alter: shown, octave } = spell(midi, fifths, alter);
  expect(`${'CDEFGAB'[letter]}${shown} ${octave}`).toBe(expected);
});

test('finds the pitch for each place on the staff, following the key signature', () => {
  const topLine = staffPlace(77, 0);
  expect(pitchAt(topLine, 0)).toEqual({ midi: 77, alter: 0 });
  expect(pitchAt(topLine, 1)).toEqual({ midi: 78, alter: 1 });
  expect(pitchAt(topLine - 1, -2)).toEqual({ midi: 75, alter: -1 });
});

test('moves up and down the staff in the key', () => {
  expect(shiftPitch({ midi: 71 }, 2, 0)).toEqual({ midi: 74, alter: 0 });
  expect(shiftPitch({ midi: 64 }, 1, 1)).toEqual({ midi: 66, alter: 1 });
});

test('stays within what a violin can play', () => {
  expect(shiftPitch({ midi: 55 }, -3, 0)).toEqual({ midi: 55, alter: 0 });
  expect(shiftPitch({ midi: 99, alter: -1 }, 9, 0).midi).toBeLessThanOrEqual(100);
});
