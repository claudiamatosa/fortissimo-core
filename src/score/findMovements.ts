import type { Key, Movement } from './types.ts';

/** Where a line of music starts, and what is around it. */
export interface LineStart {
  measure: number;
  /** Text just above the line, joined in reading order. */
  heading?: string;
  /** Font size of that text over the size of the words in the music, where known. */
  headingSize?: number;
  /** Empty space above the line, in stave heights, where known. */
  gapAbove?: number;
  /** The line starts further in than the others on its page. */
  indented?: boolean;
}

/** What a file shows about where its movements might start. Measures count from 0. */
export interface MovementClues {
  measures: number;
  lineStarts: LineStart[];
  /** How each measure ends, where it isn't a plain bar line. */
  endings: Record<number, 'final' | 'double'>;
  keyChanges: { measure: number; key: Key }[];
  timeChanges: number[];
  tempoChanges: number[];
  /** Measures numbered 1 again in the file. */
  numberRestarts: number[];
  /** The title of the piece, so that it isn't taken for a heading. */
  title?: string;
}

/** A heading is this much larger than the words in the music, or has this much space above it, in stave heights. */
const LARGE = 1.2;
const SPACE = 1;

/** Words that start a movement heading: numbers, tempos and the names of forms. */
const STARTERS = new Set(
  (
    'mvt movement no var variation variazione tema theme thema grave largo larghetto lento adagio adagietto andante ' +
    'andantino moderato allegro allegretto vivace vivo presto prestissimo maestoso siciliano siciliana sarabande ' +
    'sarabanda allemande allemanda courante corrente gigue giga menuet menuetto minuet minuetto trio gavotte gavotta ' +
    'bourrée bourree rondo rondeau scherzo finale prelude prélude preludio praeludium fuga fugue aria air romanze ' +
    'romance polonaise polacca valse waltz march marcia marche chaconne ciaccona passacaglia intermezzo cadenza ' +
    'introduction introduzione'
  ).split(' '),
);
/** Words that can follow them, as in "Allegro ma non troppo". */
const MODIFIERS = new Set(
  (
    'ma non troppo assai molto con brio cantabile sostenuto spiritoso e ed poco più piu meno mosso risoluto giusto ' +
    'grazioso espressivo dolce tempo primo di quasi un alla del della'
  ).split(' '),
);
const ROMAN = /^(?=[ivxl])l?x{0,3}(ix|iv|v?i{0,3})$/;
const NUMBER = /^\d{1,2}$/;

/** Dashes, brackets and spaces around a heading, as in "— I —". */
const tidy = (text: string) => text.replace(/^[\s\-–—([]+|[\s\-–—)\]]+$/g, '').replace(/\s+/g, ' ');
const isNumeral = (word: string) => ROMAN.test(word) || NUMBER.test(word);

/** Whether text reads as a movement heading: numerals, "Mvt", tempo words or the names of forms. */
export function isHeading(text: string): boolean {
  const words = tidy(text)
    .toLowerCase()
    .split(' ')
    .map((word) => word.replace(/[.,:;]+$/, ''))
    .filter(Boolean);
  if (!words.length) return false;
  const [first] = words;
  if (!isNumeral(first) && !STARTERS.has(first)) return false;
  return words.every((word) => isNumeral(word) || STARTERS.has(word) || MODIFIERS.has(word));
}

const sameText = (a: string, b: string) => {
  const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  return plain(a) === plain(b);
};
const sameKey = (a?: Key, b?: Key) => a?.fifths === b?.fifths && a?.minor === b?.minor;

/**
 * Where movements start, from what a file shows. A movement starts on a new line after a final bar line, where the bar
 * numbers start again, under a heading in a large font, with space above it or on an indented line, or after a double
 * bar line with a new key, time or tempo, or with a heading, when the line also stands out. Anything less certain is
 * not a split, and one movement is none.
 */
export function findMovements(clues: MovementClues): Movement[] {
  const { lineStarts, endings, measures, title } = clues;
  const changes = new Set([
    ...clues.keyChanges.map(({ measure }) => measure),
    ...clues.timeChanges,
    ...clues.tempoChanges,
  ]);
  const titled = ({ heading }: LineStart) =>
    heading && isHeading(heading) && !(title && sameText(heading, title)) ? tidy(heading) : undefined;
  const standsOut = (line: LineStart) =>
    Boolean(line.heading && titled(line) && ((line.headingSize ?? 0) >= LARGE || (line.gapAbove ?? 0) >= SPACE));

  const starts = lineStarts.filter((line) => {
    if (line.measure <= 0 || line.measure >= measures) return false;
    const before = endings[line.measure - 1];
    if (before === 'final' || clues.numberRestarts.includes(line.measure) || standsOut(line)) return true;
    // Engravers indent the first line of a movement, and no other.
    if (line.indented && titled(line)) return true;
    const isApart = line.indented || (line.gapAbove ?? 0) >= SPACE;
    return before === 'double' && isApart && (changes.has(line.measure) || Boolean(titled(line)));
  });
  if (!starts.length) return [];

  const first = lineStarts.find((line) => line.measure === 0);
  const keyFrom = (measure: number) => clues.keyChanges.findLast((change) => change.measure <= measure)?.key;
  const found = [first ?? { measure: 0 }, ...starts];
  return found.map((line, i) => {
    const heading = titled(line);
    const key = keyFrom(line.measure);
    const changed = i > 0 && key && !sameKey(key, keyFrom(found[i - 1].measure));
    return { measure: line.measure, ...(heading && { title: heading }), ...(changed && { key }) };
  });
}
