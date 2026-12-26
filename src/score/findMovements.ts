import type { Key, Movement } from './types.ts';

/** Where a line of music starts, and what is around it. */
export interface LineStart {
  measure: number;
  /** Text just above the line, joined in reading order. */
  heading?: string;
  /** The heading is the name of a movement by where it is, though it doesn't read as one anywhere else. */
  isName?: boolean;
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
  /** How each measure ends, where it isn't a plain bar line. A `repeat` is one that something new begins after. */
  endings: Record<number, 'final' | 'double' | 'repeat'>;
  keyChanges: { measure: number; key: Key }[];
  timeChanges: number[];
  tempoChanges: number[];
  /** Measures numbered 1 again in the file. */
  numberRestarts: number[];
  /** Measures that end with a repeat, where no second ending follows. */
  repeats?: number[];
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
    'grazioso espressivo dolce tempo primo di quasi un alla del della variazioni variations variationen'
  ).split(' '),
);
/** Dances and other pieces of a suite. They are titles of whole pieces too, so they only count after a closing bar line. */
const DANCES = new Set(
  (
    'anglaise arioso badinerie barcarolle berceuse bolero boléro burlesca canzona capriccio caprice csárdás czardas ' +
    'ecossaise écossaise entrée forlane forlana galliard galop habanera hornpipe humoresque jig loure ländler mazurka ' +
    'musette nocturne ouverture overture passepied pastorale pavane polka reel rejouissance réjouissance rigaudon ' +
    'serenade sicilienne sinfonia tambourin tarantella toccata'
  ).split(' '),
);
/** Words in a large font that aren't a name: where to go on, how to play, and the parts of a song. */
const NOT_NAMES = new Set(
  (
    'a al bridge chorus coda con cresc da dal dim div dolce ds dc ending espr fade fine hook interlude intro last ' +
    'meno outro piu più pizz play poco rall refrain repeat rit ritard segno senza soli solo straight sul swing tag ' +
    'tempo time to tutti unis verse arco'
  ).split(' '),
);
/** A name that isn't known is only taken from words this much larger than those in the music. */
const VERY_LARGE = 1.6;
const ROMAN = /^(?=[ivxl])l?x{0,3}(ix|iv|v?i{0,3})$/;
const NUMBER = /^\d{1,2}$/;

/** Dashes, brackets and spaces around a heading, as in "— I —". */
const tidy = (text: string) => text.replace(/^[\s\-–—([]+|[\s\-–—)\]]+$/g, '').replace(/\s+/g, ' ');
const isNumeral = (word: string) => ROMAN.test(word) || NUMBER.test(word);

const wordsOf = (text: string) =>
  tidy(text)
    .toLowerCase()
    .split(' ')
    .map((word) => word.replace(/[.,:;]+$/, ''))
    .filter(Boolean);

/** Whether text reads as a movement heading: numerals, "Mvt", tempo words or the names of forms. */
export function isHeading(text: string): boolean {
  const words = wordsOf(text);
  if (!words.length) return false;
  const [first] = words;
  if (!isNumeral(first) && !STARTERS.has(first)) return false;
  return words.every((word) => isNumeral(word) || STARTERS.has(word) || MODIFIERS.has(word));
}

/**
 * Whether text just after a closing bar line names a movement, though it isn't a usual heading: a dance, as in
 * "Badinerie" or "Passepied II", or any other name in a very large font.
 */
export function isMovementName(text: string, size = 0): boolean {
  const words = wordsOf(text);
  const isKnown = (word: string) => isNumeral(word) || DANCES.has(word) || STARTERS.has(word) || MODIFIERS.has(word);
  if (words.some((word) => DANCES.has(word)) && words.every(isKnown)) return true;
  const [first = ''] = words;
  // Rehearsal letters, "D.C." and "2nd time" are not names.
  return size >= VERY_LARGE && /^\p{Lu}/u.test(tidy(text)) && /^\p{L}{2,}$/u.test(first) && !NOT_NAMES.has(first);
}

const ONE_VARIATION = new Set(['var', 'variation', 'variazione']);
const isVariation = (heading = '') => wordsOf(heading).some((word) => ONE_VARIATION.has(word));
/** The words of a movement made of a theme and variations, as in "Tema" or "Andante con variazioni". */
const THEME = new Set(['tema', 'thema', 'theme', 'variations', 'variationen', 'variazioni']);
const isTheme = (heading = '') => wordsOf(heading).some((word) => THEME.has(word));
/** Such as "III. Rondo". A number alone may be that of a variation. */
const isNumbered = (heading = '') => {
  const words = wordsOf(heading);
  return words.length > 1 && isNumeral(words[0]) && !isVariation(heading);
};

/** Whether two texts are the same but for capitals, spaces and punctuation. */
export const sameText = (a: string, b: string) => {
  const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  return plain(a) === plain(b);
};
const sameKey = (a?: Key, b?: Key) => a?.fifths === b?.fifths && a?.minor === b?.minor;

/**
 * Where movements start, from what a file shows. A movement starts on a new line after a final bar line, where the bar
 * numbers start again, under a heading in a large font, with space above it or on an indented line, or after a double
 * bar line with a new key, time or tempo, or with a heading, when the line also stands out. So does one after a repeat
 * that something new follows, except among variations: each ends with a repeat, and they are one movement with the
 * theme. Anything less certain is not a split, and one movement is none.
 */
export function findMovements(clues: MovementClues): Movement[] {
  const { lineStarts, endings, measures, title } = clues;
  const changes = new Set([
    ...clues.keyChanges.map(({ measure }) => measure),
    ...clues.timeChanges,
    ...clues.tempoChanges,
  ]);
  const titled = ({ heading, isName }: LineStart) =>
    heading && (isName || isHeading(heading)) && !(title && sameText(heading, title)) ? tidy(heading) : undefined;
  const standsOut = (line: LineStart) =>
    Boolean(line.heading && titled(line) && ((line.headingSize ?? 0) >= LARGE || (line.gapAbove ?? 0) >= SPACE));

  const isStart = (line: LineStart, isAmongVariations: boolean) => {
    if (line.measure <= 0 || line.measure >= measures) return false;
    const before = endings[line.measure - 1];
    if (before === 'repeat' && (!isAmongVariations || isNumbered(titled(line)))) return true;
    if (before === 'final' || clues.numberRestarts.includes(line.measure) || standsOut(line)) return true;
    // Engravers indent the first line of a movement, and no other.
    if (line.indented && titled(line)) return true;
    const isApart = line.indented || (line.gapAbove ?? 0) >= SPACE;
    return before === 'double' && isApart && (changes.has(line.measure) || Boolean(titled(line)));
  };
  let isAmongVariations = false;
  const starts = lineStarts.filter((line) => {
    const isNew = isStart(line, isAmongVariations || isVariation(titled(line)));
    // A theme or a variation begins them, and another movement ends them.
    if (isTheme(titled(line)) || isVariation(titled(line))) isAmongVariations = true;
    else if (isNew) isAmongVariations = false;
    return isNew;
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
