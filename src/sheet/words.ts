import type { TextItem } from './types.ts';

/** Control characters and the private area of Unicode, where music fonts keep notes, clefs and rests. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: these are the characters that mark a symbol.
const SYMBOL = /[\u0000-\u001F\uE000-\uF8FF\uFFFD]/;
/** A word has a letter or a digit. Alone, a character is a word only if it is a numeral: music fonts use letters too. */
const WORD = /[\p{L}\p{N}]/u;
const PLAIN = /^[0-9IVXL]$/;

/**
 * The words printed on a page, without the symbols of the music: PDF.js reads music fonts as text too, mostly as control
 * characters, and those are larger than the words around them.
 */
export function wordsOf(items: TextItem[]): TextItem[] {
  return items.filter(({ text }) => {
    const trimmed = text.trim();
    if (!trimmed || SYMBOL.test(trimmed) || !WORD.test(trimmed)) return false;
    return trimmed.length > 1 || PLAIN.test(trimmed);
  });
}
