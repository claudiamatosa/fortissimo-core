import { expect, test } from 'vitest';
import { keyWith, tonicOf } from './keys.ts';
import { findKey } from './score.ts';

const name = (fifths: number, minor: boolean) => {
  const { letter, sign } = tonicOf({ fifths, minor });
  return `${'CDEFGAB'[letter]}${{ '-1': '♭', 0: '', 1: '♯' }[sign]}`;
};
const NAMES = Array.from({ length: 15 }, (_, i) => i - 7);

test('names every key after the right note', () => {
  expect(NAMES.map((fifths) => name(fifths, false)).join(' ')).toBe('C♭ G♭ D♭ A♭ E♭ B♭ F C G D A E B F♯ C♯');
  expect(NAMES.map((fifths) => name(fifths, true)).join(' ')).toBe('A♭ E♭ B♭ F C G D A E B F♯ C♯ G♯ D♯ A♯');
});

test('makes keys as they are found in songs', () => {
  expect(keyWith(2, false)).toEqual({ tonic: 2, minor: false, fifths: 2, scale: [2, 4, 6, 7, 9, 11, 1] });
  expect(keyWith(-3, true)).toMatchObject({ tonic: 0, minor: true, fifths: -3 });
  const held = [62, 66, 69, 62, 69, 64, 67].map((midi, i) => ({ start: i, end: i + 1, midi }));
  expect(findKey(held)).toEqual(keyWith(2, false));
});
