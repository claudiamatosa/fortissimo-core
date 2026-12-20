import type { PageLayout, Strip, TextItem } from './types.ts';

/** A word recognised in a strip, with its box in the strip's pixels. */
export interface Word {
  text: string;
  left: number;
  top: number;
  width: number;
  height: number;
  /** From 0 to 100. */
  confidence: number;
}

/** Reads the words of each strip, in order. Ends whatever it started, whether it finishes, fails or is stopped. */
export type ReadStrips = (strips: Strip[], signal: AbortSignal) => Promise<Word[][]>;

/** Below this confidence, a "word" is mostly notes or lines of the music taken for letters. */
const SURE = 60;
/** Words on a row join into one phrase when the space between them is less than this many times their height. */
const NEAR = 1.5;

/**
 * Joins the words of a strip into phrases, as a PDF gives its text: neighbouring words on one row, without the words
 * read with little confidence. A title at the left and a composer at the right stay apart.
 */
export function phrasesOf(words: Word[]): Word[] {
  const sure = words.filter(({ confidence, text }) => confidence >= SURE && text.trim());
  // Rows first, from the top down, as one word may sit a little higher than its neighbour; then each from the left.
  const middle = (word: Word) => word.top + word.height / 2;
  const rows: Word[][] = [];
  for (const word of [...sure].sort((a, b) => middle(a) - middle(b))) {
    const row = rows.at(-1);
    if (row && Math.abs(middle(row[0]) - middle(word)) < row[0].height / 2) row.push(word);
    else rows.push([word]);
  }
  const phrases: Word[] = [];
  for (const row of rows) {
    let last: Word | undefined;
    for (const word of row.sort((a, b) => a.left - b.left)) {
      if (last && word.left - (last.left + last.width) < NEAR * Math.max(last.height, word.height)) {
        const top = Math.min(last.top, word.top);
        Object.assign(last, {
          text: `${last.text} ${word.text.trim()}`,
          top,
          width: word.left + word.width - last.left,
          height: Math.max(last.top + last.height, word.top + word.height) - top,
        });
      } else {
        last = { ...word, text: word.text.trim() };
        phrases.push(last);
      }
    }
  }
  return phrases;
}

/** A phrase as a piece of the page's text, as shares of the page from its top left. */
const onPage = (phrase: Word, strip: Strip): TextItem => {
  const tall = strip.bottom - strip.top;
  return {
    text: phrase.text,
    left: phrase.left / strip.width,
    top: strip.top + (phrase.top / strip.height) * tall,
    width: phrase.width / strip.width,
    height: (phrase.height / strip.height) * tall,
  };
};

/**
 * Gives the pages of a picture or a scan the words recognised in their strips, and lets go of the strips. Headings are
 * a help, not a need: if recognition fails, the pages are left without words, and only stopping stops the reading.
 */
export async function wordsOnPages(layout: PageLayout[], read: ReadStrips, signal: AbortSignal): Promise<PageLayout[]> {
  const strips = layout.flatMap((page) => page.strips ?? []);
  if (!strips.length) return layout;
  const words = await read(strips, signal).catch((error) => {
    signal.throwIfAborted();
    console.warn('The words above the music could not be read', error);
    return undefined;
  });
  let at = 0;
  return layout.map(({ strips: pageStrips, ...page }) => {
    if (!pageStrips) return page;
    const text = words ? pageStrips.flatMap((strip) => phrasesOf(words[at++] ?? []).map((p) => onPage(p, strip))) : [];
    return { ...page, text, ...(words && { recognised: true }) };
  });
}
