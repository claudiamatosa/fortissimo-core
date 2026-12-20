import { expect, test } from 'vitest';
import type { TextItem } from './types.ts';
import { wordsOf } from './words.ts';

const item = (text: string): TextItem => ({ text, left: 0.1, top: 0.1, width: 0.05, height: 0.02 });

test('keeps the words printed on a page, numerals and dynamics included', () => {
  const texts = ['Sonata', 'Henri Eccles (1670-1742)', 'I', 'II.', '3', 'mf', 'Nº 1'];
  expect(wordsOf(texts.map(item)).map(({ text }) => text)).toEqual(texts);
});

test('leaves out the symbols of music fonts, which PDF.js reads as text', () => {
  // As in Eccles’s sonata: notes and clefs come as control characters, or a lone letter of the font.
  const symbols = ['\u0000', '\u0000 \u0000', '\u0000 Ç', '\u0001', 'Ç', '\uE050', ' ', ''];
  expect(wordsOf(symbols.map(item))).toEqual([]);
});

test('leaves out a lone letter that isn’t a Roman numeral, as music fonts draw some symbols with letters', () => {
  // As in Handel’s sonata, where an "a" from the music font sits beside "Andante".
  expect(wordsOf(['a', 'Ç', 'I', 'V', 'X', '1'].map(item)).map(({ text }) => text)).toEqual(['I', 'V', 'X', '1']);
});
