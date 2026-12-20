import { isHeading } from '../score/findMovements.ts';
import type { PageLayout, TextItem } from './types.ts';
import { wordsOf } from './words.ts';

/** Words whose tops are this close, in page heights, are on one row. */
const SAME_ROW = 0.008;
/** A composer is printed at the right: the middle of the words past this share of the page width. */
const RIGHT = 0.6;

/** Names of the part, which are above the music but aren't its title. */
const PART = /^(violin|violino|violine|violon|vn\.?|vl\.?)(\s+(solo|i{1,2}|1|2))?$/i;
/** Catalogue numbers, which are printed by the composer's name. */
const CATALOGUE = /^(op\.?|opus|bwv|k\.?|kv\.?|hwv|rv|hob\.?|d\.?|no\.?)\s*[\d:.]+/i;
/** Who arranged, edited or engraved the music, printed under the composer. */
const NOT_COMPOSER = /^(arr|ed|edited|arranged|transcribed|transcr|engraved|typeset)\b|\//i;

function rowsOf(items: TextItem[]): TextItem[][] {
  const rows: TextItem[][] = [];
  for (const item of [...items].sort((a, b) => a.top - b.top || a.left - b.left)) {
    const row = rows.at(-1);
    if (row && Math.abs(row[0].top - item.top) <= SAME_ROW) row.push(item);
    else rows.push([item]);
  }
  return rows.map((row) => row.sort((a, b) => a.left - b.left));
}

const textOf = (items: TextItem[]) => items.map(({ text }) => text).join(' ');
const isRight = ({ left, width }: TextItem) => left + width / 2 > RIGHT;
/** Years, as in "Henri Eccles (1670-1742)", a catalogue number after the name, and commas or dashes left at the end. */
const withoutYears = (text: string) =>
  text
    .replace(/\s*[([]?\s*\d{4}\s*[-–—]\s*\d{4}\s*[)\]]?/g, '')
    .replace(/[\s,]+(op\.?|opus|bwv|k\.?|kv\.?|hwv|rv|hob\.?)\s*[\d:.]+.*$/i, '')
    .replace(/[\s,–—-]+$/, '')
    .trim();

/**
 * The title and the composer printed above the music on the first page of a PDF: the title in the largest words that
 * aren't the name of the part or of a movement, and the composer in the first words at the right that aren't a
 * catalogue number or the arranger. Pages without words give nothing.
 */
export function titleFromLayout(layout: PageLayout[]): { title?: string; composer?: string } {
  const [first] = layout;
  const music = first?.lines[0];
  if (!first || !music) return {};
  const above = wordsOf(first.text).filter((item) => item.top + item.height <= music.top);
  const rows = rowsOf(above);
  const candidates = rows
    .map((row) => row.filter((item) => !isRight(item)))
    .filter((row) => row.length && !PART.test(textOf(row)) && !isHeading(textOf(row)));
  const titleRow = candidates.reduce<TextItem[] | undefined>((best, row) => {
    const height = Math.max(...row.map((i) => i.height));
    return !best || height > Math.max(...best.map((i) => i.height)) ? row : best;
  }, undefined);
  const title = titleRow && textOf(titleRow).trim();
  const composer = rows
    .flatMap((row) => row.filter(isRight))
    .map((item) => withoutYears(item.text))
    .find((text) => text && !CATALOGUE.test(text) && !NOT_COMPOSER.test(text) && !isHeading(text));
  return { ...(title && { title }), ...(composer && { composer }) };
}
