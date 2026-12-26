import { isHeading, isMovementName, type LineStart, type MovementClues } from '../score/findMovements.ts';
import type { LineLayout, PageLayout, TextItem } from './types.ts';
import { wordsOf } from './words.ts';

/** How far a heading may start from the left of its line, or its middle from the middle of the line, in page widths. */
const NEAR_START = 0.12;
const NEAR_MIDDLE = 0.1;
/** Words whose tops are this close, in page heights, are on one row. */
const SAME_ROW = 0.008;

const middle = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
};
const tidy = (text: string) => text.replace(/^[\s\-–—([]+|[\s\-–—)\]]+$/g, '').trim();
const isNumeral = (text: string) => /^([ivxl]+|\d{1,2})\.?$/i.test(text);
const isNumbering = (item: TextItem) => isNumeral(tidy(item.text));
const BARE_NUMBER = /^\d+$/;
const ENDING_NUMBER = /^\d{1,2}\.?$/;
/** A line that starts this much further in than the usual line of its page, in page widths, is indented. */
const INDENT = 0.01;

/** Words grouped into rows, from the top of the page down, each row from left to right. */
function rowsOf(items: TextItem[]): TextItem[][] {
  const rows: TextItem[][] = [];
  for (const item of [...items].sort((a, b) => a.top - b.top || a.left - b.left)) {
    const row = rows.at(-1);
    if (row && Math.abs(row[0].top - item.top) <= SAME_ROW) row.push(item);
    else rows.push([item]);
  }
  return rows.map((row) => row.sort((a, b) => a.left - b.left));
}

/** The words above a line that read as its heading: at the start of the line or over its middle, nowhere else. */
function headingOf(line: LineLayout, above: TextItem[], reads = isHeading) {
  const lineMiddle = (line.left + line.right) / 2;
  const placed = (item: TextItem) =>
    Math.abs(item.left - line.left) <= NEAR_START || Math.abs(item.left + item.width / 2 - lineMiddle) <= NEAR_MIDDLE;
  // A number on its own is the number of a bar or a finger. Movements are numbered "I", "2." or "— II —".
  const parts = rowsOf(above.filter((item) => !BARE_NUMBER.test(item.text.trim()))).flatMap((unordered) => {
    // The number of a movement comes first, wherever it is on the row.
    const row = [...unordered.filter(isNumbering), ...unordered.filter((item) => !isNumbering(item))];
    const whole = row.map((item) => item.text).join(' ');
    if (row.every(placed) && reads(whole))
      return [{ text: tidy(whole), height: Math.max(...row.map((i) => i.height)) }];
    return row
      .filter((item) => placed(item) && reads(item.text))
      .map((item) => ({ text: tidy(item.text), height: item.height }));
  });
  if (!parts.length) return undefined;
  // A number above a tempo, as in "— I —" over "Allegro", reads "I. Allegro".
  const text = parts
    .map(({ text }, i) => (i < parts.length - 1 && isNumeral(text) && !text.endsWith('.') ? `${text}.` : text))
    .join(' ');
  // "1." or "2." alone over a line is the number of an ending.
  if (ENDING_NUMBER.test(text)) return undefined;
  return { text, height: Math.max(...parts.map(({ height }) => height)) };
}

/**
 * Adds what a page shows to the clues from the MusicXML: the words above each line that read as a heading, how large
 * they are next to the usual words of the piece, and how much more space than usual there is above the line, in stave
 * heights, and whether the line starts further in than the others. Lines the MusicXML didn't mark are added; what it
 * said about a line is kept.
 */
export function headingsFromLayout(layout: PageLayout[], clues: MovementClues): MovementClues {
  const endings = { ...clues.endings };
  const starts = new Map<number, LineStart>(clues.lineStarts.map((line) => [line.measure, line]));
  // The usual size of the words of the whole piece: one page may have smaller ones than the others. Words recognised
  // in a picture are only those above some lines, so they don't say what is usual.
  const usual = middle(
    layout.flatMap((page) => (page.recognised ? [] : wordsOf(page.text).map(({ height }) => height))),
  );
  for (const page of layout) {
    const { lines } = page;
    const text = wordsOf(page.text);
    const gaps = lines.slice(1).map((line, i) => line.top - lines[i].bottom);
    const usualGap = middle(gaps);
    const usualLeft = middle(lines.map(({ left }) => left));
    lines.forEach((line, i) => {
      const from = i === 0 ? 0 : lines[i - 1].bottom;
      const above = text.filter((item) => item.top >= from && item.top + item.height <= line.top);
      const before = line.measure - 1;
      const isRepeated = clues.repeats?.includes(before);
      const usualHeading = headingOf(line, above);
      const heading =
        usualHeading ??
        // The size of these words says little, so only the names of dances count.
        (isRepeated || endings[before] ? headingOf(line, above, (text) => isMovementName(text)) : undefined);
      if (heading && isRepeated) endings[before] = 'repeat';
      const known = starts.get(line.measure) ?? { measure: line.measure };
      const staff = line.bottom - line.top;
      const extra = i > 0 && gaps.length > 1 ? (line.top - lines[i - 1].bottom - usualGap) / staff : undefined;
      starts.set(line.measure, {
        ...known,
        ...(!known.heading &&
          heading && {
            heading: heading.text,
            ...(!usualHeading && { isName: true }),
            ...(usual > 0 && !page.recognised && { headingSize: heading.height / usual }),
          }),
        ...(known.gapAbove === undefined && extra !== undefined && extra > 0 && { gapAbove: extra }),
        ...(known.indented === undefined && line.left - usualLeft > INDENT && { indented: true }),
      });
    });
  }
  return { ...clues, endings, lineStarts: [...starts.values()].sort((a, b) => a.measure - b.measure) };
}
