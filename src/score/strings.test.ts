import { expect, test } from 'vitest';
import { mixedMeters } from '../test/scores.ts';
import { canPlayOn, fingerings, placesFor, usualString } from './strings.ts';
import type { Alter, WrittenNote } from './types.ts';

type Part = Partial<WrittenNote> & { midi: number };

/** Crotchets one after another, written as "string finger". */
const played = (notes: (number | Part)[], fifths = 0) => {
  const score = mixedMeters({
    key: { tonic: 0, minor: false, fifths, scale: [] },
    notes: notes.map((n, i) => ({ start: i * 960, length: 960, ...(typeof n === 'number' ? { midi: n } : n) })),
  });
  const places = fingerings(score);
  return score.notes.map(({ start }) => {
    const { string, finger } = places.get(start)!;
    return `${string}${finger}`;
  });
};
const spelled = (midi: number, alter: Alter) => ({ midi, alter });

test('plays the four open strings open', () => {
  expect(played([55, 62, 69, 76])).toEqual(['G0', 'D0', 'A0', 'E0']);
});

test('plays everything else in first position, on the highest string below the note', () => {
  expect(played([57, 59, 60, 64, 65, 67, 71, 72, 74, 77, 79, 81, 83])).toEqual([
    ...['G1', 'G2', 'G3'],
    ...['D1', 'D2', 'D3'],
    ...['A1', 'A2', 'A3'],
    ...['E1', 'E2', 'E3', 'E4'],
  ]);
});

test('chooses the finger by how the note is written', () => {
  expect(played([spelled(75, 1), spelled(75, -1)])).toEqual(['A3', 'A4']);
  expect(played([spelled(68, 1), spelled(68, -1)])).toEqual(['D3', 'D4']);
  expect(played([spelled(65, 0), spelled(66, 1)])).toEqual(['D2', 'D2']);
  // Sharps of open strings, and notes written a step away from where they sound.
  expect(played([spelled(56, 1), spelled(65, 1)])).toEqual(['G1', 'D2']);
});

test('follows the key where the note has no spelling', () => {
  expect(played([75], 2)).toEqual(['A3']);
  expect(played([75], -2)).toEqual(['A4']);
});

test('keeps to what the sheet music says', () => {
  expect(played([{ midi: 69, finger: 4 }])).toEqual(['D4']);
  expect(played([{ midi: 69, string: 'D' }])).toEqual(['D4']);
  expect(played([{ midi: 76, finger: 4 }])).toEqual(['A4']);
  expect(played([{ midi: 69, finger: 0 }])).toEqual(['A0']);
  expect(played([{ midi: 67, finger: 1 }])).toEqual(['D1']);
  // An open note with a finger goes on the string below, even if the finger means a higher position.
  expect(played([{ midi: 69, finger: 1 }])).toEqual(['D1']);
});

test('puts a string chosen by hand before a finger', () => {
  expect(played([{ midi: 69, string: 'G', finger: 4 }])).toEqual(['G4']);
  expect(played([{ midi: 69, string: 'D', finger: 2 }])).toEqual(['D2']);
});

test('ignores a string that the note is too low for', () => {
  expect(played([{ midi: 57, string: 'E' }])).toEqual(['G1']);
});

test('moves the hand up the E string once for notes that fit together', () => {
  // C6, D6, E6 and F6: the hand goes to where the first finger has C6.
  expect(played([84, 86, 88, 89])).toEqual(['E1', 'E2', 'E3', 'E4']);
  expect(played([84])).toEqual(['E4']);
});

test('leaves the hand where it is while notes fit, also around open strings', () => {
  // B5 and A5 could be played in first position, but the hand is already up.
  expect(played([81, 84, 83, 76, 81])).toEqual(['E3', 'E4', 'E3', 'E0', 'E2']);
});

test('goes back to first position when a note does not fit, or is on another string', () => {
  expect(played([84, 77, 83])).toEqual(['E4', 'E1', 'E4']);
  expect(played([84, 74, 83])).toEqual(['E4', 'A3', 'E4']);
});

test('says how high the hand is', () => {
  const score = mixedMeters({
    notes: [81, 84, 88].map((midi, i) => ({ start: i * 960, length: 960, midi })),
  });
  expect([...fingerings(score).values()].map((f) => f.position)).toEqual([1, 4, 4]);
});

test('plays the rest of a tied note where it began', () => {
  expect(played([{ midi: 69, finger: 4, tied: true }, { midi: 69, tied: true }, { midi: 69 }, { midi: 69 }])).toEqual([
    'D4',
    'D4',
    'D4',
    'A0',
  ]);
});

test('lists every string a note can be played on, highest first', () => {
  expect(placesFor({ midi: 69 }, 0)).toEqual([
    { string: 'A', finger: 0, position: 1 },
    { string: 'D', finger: 4, position: 1 },
    { string: 'G', finger: 4, position: 5 },
  ]);
  expect(placesFor({ midi: 55 }, 0)).toEqual([{ string: 'G', finger: 0, position: 1 }]);
});

test('knows the edges of each string', () => {
  expect(canPlayOn('E', 75)).toBe(false);
  expect(canPlayOn('E', 76)).toBe(true);
  expect(canPlayOn('E', 100)).toBe(true);
  expect(canPlayOn('G', 74)).toBe(true);
  expect(canPlayOn('G', 75)).toBe(false);
});

test('finds the usual string of a note: the highest that is low enough', () => {
  expect([55, 61, 62, 69, 75, 76, 95].map(usualString)).toEqual(['G', 'G', 'D', 'A', 'A', 'E', 'E']);
  expect(usualString(50)).toBeUndefined();
});
