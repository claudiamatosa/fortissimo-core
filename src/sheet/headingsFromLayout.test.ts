import { expect, test } from 'vitest';
import type { MovementClues } from '../score/findMovements.ts';
import { findMovements } from '../score/findMovements.ts';
import { headingsFromLayout } from './headingsFromLayout.ts';
import type { LineLayout, PageLayout, TextItem } from './types.ts';

const STAFF = 0.04;
/** Lines of music down a page, the first at `from`, each with four measures, `gap` apart. */
const lines = (first: number, count: number, from = 0.15, gap = 0.1): LineLayout[] =>
  Array.from({ length: count }, (_, i) => ({
    measure: first + i * 4,
    top: from + i * gap,
    bottom: from + i * gap + STAFF,
    left: 0.1,
    right: 0.9,
  }));
const words = (text: string, left: number, top: number, height = 0.012): TextItem => ({
  text,
  left,
  top,
  width: text.length * height * 0.5,
  height,
});
/** Dynamics and fingers on the page, which make the usual size of its words. */
const small = Array.from({ length: 12 }, (_, i) => words(i % 2 ? 'mf' : '3', 0.3, 0.2 + i * 0.05, 0.01));
const empty = (measures: number): MovementClues => ({
  measures,
  lineStarts: [],
  endings: {},
  keyChanges: [],
  timeChanges: [],
  tempoChanges: [],
  numberRestarts: [],
});

test('reads Bach’s concerto from Mutopia: numbered headings, centred, and the title above the first', () => {
  const pages: PageLayout[] = [
    {
      file: 1,
      page: 1,
      lines: lines(0, 8, 0.2),
      text: [
        words('Violin Solo', 0.45, 0.03, 0.014),
        words('Violin Concerto Nº 1 in A minor', 0.3, 0.05, 0.02),
        words('— I —', 0.47, 0.08, 0.016),
        words('Allegro', 0.14, 0.13, 0.014),
        words('Johann Sebastian Bach', 0.7, 0.11, 0.013),
        words('BWV 1041', 0.8, 0.13, 0.013),
        ...small,
      ],
    },
    {
      file: 1,
      page: 2,
      lines: [...lines(32, 3, 0.1), ...lines(44, 4, 0.5)],
      text: [words('— II —', 0.47, 0.42, 0.016), words('Andante', 0.14, 0.46, 0.014), ...small],
    },
  ];
  const clues = headingsFromLayout(pages, { ...empty(60), title: 'Violin Concerto Nº 1 in A minor' });
  expect(clues.lineStarts.find((line) => line.measure === 0)?.heading).toBe('I. Allegro');
  const second = clues.lineStarts.find((line) => line.measure === 44)!;
  expect(second.heading).toBe('II. Andante');
  expect(second.headingSize).toBeGreaterThan(1.2);
  expect(second.gapAbove).toBeGreaterThan(1);
  expect(findMovements({ ...clues, endings: { 43: 'final' } }).map(({ title }) => title)).toEqual([
    'I. Allegro',
    'II. Andante',
  ]);
});

test('leaves out a tempo word over the middle of a line, which isn’t a movement', () => {
  const pages: PageLayout[] = [
    { file: 1, page: 1, lines: lines(0, 6), text: [words('Adagio', 0.7, 0.53, 0.016), ...small] },
  ];
  const clues = headingsFromLayout(pages, empty(24));
  expect(clues.lineStarts.every((line) => !line.heading)).toBe(true);
});

test('keeps what the MusicXML said about a line, and adds lines it didn’t mark', () => {
  const clues = headingsFromLayout([{ file: 1, page: 1, lines: lines(0, 2), text: [] }], {
    ...empty(8),
    lineStarts: [{ measure: 0, heading: 'Allegro', headingSize: 1.4 }],
  });
  expect(clues.lineStarts).toEqual([{ measure: 0, heading: 'Allegro', headingSize: 1.4 }, { measure: 4 }]);
});

test('measures headings against the words of the page, not the symbols of the notes', () => {
  // Music fonts come through PDF.js as larger "text", most of it control characters, as in Eccles’s sonata.
  const notes = Array.from({ length: 40 }, (_, i) => words('\u0000', 0.2 + (i % 10) * 0.07, 0.2 + i * 0.012, 0.0237));
  const pages: PageLayout[] = [
    {
      file: 1,
      page: 1,
      lines: lines(0, 6),
      text: [words('Allegro moderato', 0.1, 0.52, 0.016), ...small, ...notes],
    },
  ];
  const line = headingsFromLayout(pages, empty(24)).lineStarts.find(({ measure }) => measure === 16)!;
  expect(line.heading).toBe('Allegro moderato');
  expect(line.headingSize).toBeGreaterThan(1.2);
});

test('doesn’t take a finger above a tempo for the number of a movement', () => {
  // As in Handel’s sonata, where a 4th finger in the music font is printed above "Adagio".
  const pages: PageLayout[] = [
    {
      file: 1,
      page: 1,
      lines: lines(0, 6),
      text: [words('4', 0.12, 0.505, 0.0237), words('Adagio', 0.11, 0.52, 0.0146), ...small],
    },
  ];
  const line = headingsFromLayout(pages, empty(24)).lineStarts.find(({ measure }) => measure === 16)!;
  expect(line.heading).toBe('Adagio');
});

test('leaves out a bar number on the row of a heading', () => {
  // As in Mozart’s sonata, where "Allegro" and the number of the bar are on one row.
  const pages: PageLayout[] = [
    {
      file: 1,
      page: 1,
      lines: lines(0, 6),
      text: [words('11', 0.1, 0.52, 0.012), words('Allegro', 0.13, 0.52, 0.0146), ...small],
    },
  ];
  const line = headingsFromLayout(pages, empty(24)).lineStarts.find(({ measure }) => measure === 16)!;
  expect(line.heading).toBe('Allegro');
});

test('keeps a movement number written with a full stop', () => {
  const pages: PageLayout[] = [
    {
      file: 1,
      page: 1,
      lines: lines(0, 6),
      text: [words('2.', 0.1, 0.52, 0.0146), words('Menuetto', 0.13, 0.52, 0.0146), ...small],
    },
  ];
  const line = headingsFromLayout(pages, empty(24)).lineStarts.find(({ measure }) => measure === 16)!;
  expect(line.heading).toBe('2. Menuetto');
});

test('puts the number of a movement first, where it is on the row of the tempo', () => {
  // As in Rieding’s concerto from IMSLP, where "I." is centred and "Allegro moderato" at the start of the line.
  const pages: PageLayout[] = [
    {
      file: 1,
      page: 1,
      lines: lines(0, 6),
      text: [words('Allegro moderato', 0.11, 0.52, 0.0177), words('I.', 0.49, 0.521, 0.0227), ...small],
    },
  ];
  const line = headingsFromLayout(pages, empty(24)).lineStarts.find(({ measure }) => measure === 16)!;
  expect(line.heading).toBe('I. Allegro moderato');
});

test('doesn’t take the number of an ending for a heading', () => {
  // As in Eccles’s and Handel’s sonatas, where "1." and "2." mark the first and second time bars.
  const pages: PageLayout[] = [
    {
      file: 1,
      page: 1,
      lines: lines(0, 6),
      text: [words('1.', 0.11, 0.52, 0.0177), words('2.', 0.5, 0.42, 0.0177), ...small],
    },
  ];
  expect(headingsFromLayout(pages, empty(24)).lineStarts.every((line) => !line.heading)).toBe(true);
});

test('marks a line that starts further in than the others on its page', () => {
  // As in Handel’s sonata, where the line of each new movement starts at 0.10 of the page, the others at 0.08.
  const page = lines(0, 6).map((line, i) => ({ ...line, left: i === 3 ? 0.1 : 0.08 }));
  const starts = headingsFromLayout([{ file: 1, page: 1, lines: page, text: small }], empty(24)).lineStarts;
  expect(starts.filter((line) => line.indented).map(({ measure }) => measure)).toEqual([12]);
});

test('measures headings against the words of the whole piece, not of their page', () => {
  // As in Mozart’s sonata, where the last page has smaller words, and "Allegretto" is the size of every tempo.
  const fingers = (size: number) => Array.from({ length: 12 }, (_, i) => words('mf', 0.3, 0.2 + i * 0.05, size));
  const pages: PageLayout[] = [
    { file: 1, page: 1, lines: lines(0, 6), text: [words('Var. IV.', 0.1, 0.52, 0.0139), ...fingers(0.0124)] },
    { file: 1, page: 2, lines: lines(24, 6), text: [words('Allegretto', 0.1, 0.52, 0.0139), ...fingers(0.011)] },
    { file: 1, page: 3, lines: lines(48, 6), text: fingers(0.0124) },
  ];
  const starts = headingsFromLayout(pages, empty(72)).lineStarts;
  const size = (measure: number) => starts.find((line) => line.measure === measure)!.headingSize;
  expect(size(40)).toBeCloseTo(size(16)!);
});

test('doesn’t measure headings recognised in a picture, where only the strips above some lines have words', () => {
  // The only other words are a title and a composer, so a heading would look large next to them for no reason.
  const page: PageLayout = {
    file: 1,
    page: 1,
    lines: lines(0, 6),
    text: [words('Sonata', 0.4, 0.02, 0.006), words('Courante', 0.1, 0.42, 0.02)],
    recognised: true,
  };
  const heading = headingsFromLayout([page], empty(24)).lineStarts.find((line) => line.measure === 12)!;
  expect(heading.heading).toBe('Courante');
  expect(heading.headingSize).toBeUndefined();
});
