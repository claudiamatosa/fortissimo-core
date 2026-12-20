import { describe, expect, test } from 'vitest';
import { findMovements, isHeading, type LineStart, type MovementClues } from './findMovements.ts';
import { keyWith } from './keys.ts';

/** Clues for a piece, with a line starting every four measures unless the test says where. */
const clues = (over: Partial<MovementClues> & { measures: number }): MovementClues => ({
  lineStarts: Array.from({ length: Math.ceil(over.measures / 4) }, (_, i) => ({ measure: i * 4 })),
  endings: {},
  keyChanges: [],
  timeChanges: [],
  tempoChanges: [],
  numberRestarts: [],
  ...over,
});
/** Line starts every four measures, with headings and other details where given. */
const lines = (measures: number, at: Record<number, Omit<LineStart, 'measure'>>): LineStart[] =>
  Array.from({ length: Math.ceil(measures / 4) }, (_, i) => ({ measure: i * 4, ...at[i * 4] }));
const titles = (found: ReturnType<typeof findMovements>) => found.map(({ measure, title }) => [measure, title]);

describe('the test pieces', () => {
  test('Rieding, Concerto in B minor, IMSLP part: "I.", "II." and "III." on new pages', () => {
    const found = findMovements(
      clues({
        measures: 160,
        title: 'Concerto in B minor',
        lineStarts: lines(160, {
          0: { heading: 'I.', headingSize: 1.4, gapAbove: 2 },
          64: { heading: 'II.', headingSize: 1.4, gapAbove: 2 },
          112: { heading: 'III.', headingSize: 1.4, gapAbove: 2 },
        }),
        endings: { 63: 'final', 111: 'final' },
      }),
    );
    expect(titles(found)).toEqual([
      [0, 'I.'],
      [64, 'II.'],
      [112, 'III.'],
    ]);
  });

  test('Bach, Concerto in A minor, Mutopia: "— I —" headings, without the dashes', () => {
    const found = findMovements(
      clues({
        measures: 300,
        title: 'Violin Concerto Nº 1 in A minor',
        lineStarts: lines(300, {
          0: { heading: '— I —', headingSize: 1.3, gapAbove: 1 },
          172: { heading: '— II —', headingSize: 1.3, gapAbove: 2 },
          216: { heading: '— III —', headingSize: 1.3, gapAbove: 2 },
        }),
        endings: { 171: 'final', 215: 'final' },
      }),
    );
    expect(titles(found)).toEqual([
      [0, 'I'],
      [172, 'II'],
      [216, 'III'],
    ]);
  });

  test('Rieding, Concerto in B minor, Mutopia: a heading mid-page, and bar numbers starting again', () => {
    const found = findMovements(
      clues({
        measures: 200,
        lineStarts: lines(200, { 96: { heading: 'Andante', headingSize: 1.2 } }),
        numberRestarts: [96],
      }),
    );
    expect(titles(found)).toEqual([
      [0, undefined],
      [96, 'Andante'],
    ]);
  });

  test('Bach, Sonata in C minor: tempo words after final bars', () => {
    const found = findMovements(
      clues({
        measures: 120,
        lineStarts: lines(120, {
          0: { heading: 'Siciliano. Largo.', headingSize: 1.2 },
          20: { heading: 'Allegro', headingSize: 1.2 },
          80: { heading: 'Adagio', headingSize: 1.2 },
        }),
        endings: { 17: 'double', 19: 'final', 79: 'final' },
      }),
    );
    expect(titles(found)).toEqual([
      [0, 'Siciliano. Largo.'],
      [20, 'Allegro'],
      [80, 'Adagio'],
    ]);
  });

  test('Handel, Sonata in A major: "Allegro" in a large font over a new line, without a bar line before it', () => {
    const found = findMovements(
      clues({
        measures: 60,
        lineStarts: lines(60, {
          0: { heading: 'Andante', headingSize: 1.3 },
          24: { heading: 'Allegro', headingSize: 1.3, gapAbove: 1.5 },
        }),
      }),
    );
    expect(titles(found)).toEqual([
      [0, 'Andante'],
      [24, 'Allegro'],
    ]);
  });

  test('Mozart, Sonata K 379: "Var. I" splits, a key change with a double bar inside a variation doesn’t', () => {
    const gMinor = keyWith(-2, true);
    const gMajor = keyWith(1, false);
    const found = findMovements(
      clues({
        measures: 96,
        lineStarts: lines(96, {
          0: { heading: 'Tema', headingSize: 1.2 },
          32: { heading: 'Var. I', headingSize: 1.2 },
        }),
        endings: { 31: 'double', 47: 'double', 63: 'double' },
        keyChanges: [
          { measure: 0, key: gMajor },
          { measure: 48, key: gMinor },
          { measure: 64, key: gMajor },
        ],
      }),
    );
    expect(titles(found)).toEqual([
      [0, 'Tema'],
      [32, 'Var. I'],
    ]);
  });

  test('Eccles, Sonata in G minor: "Grave", then "Courante" after a final bar', () => {
    const found = findMovements(
      clues({
        measures: 60,
        title: 'Sonata',
        lineStarts: lines(60, {
          0: { heading: 'Grave', headingSize: 1.2 },
          16: { heading: 'Courante', headingSize: 1.2 },
        }),
        endings: { 15: 'final' },
      }),
    );
    expect(titles(found)).toEqual([
      [0, 'Grave'],
      [16, 'Courante'],
    ]);
  });
});

test('doesn’t take the title of the piece for the first movement', () => {
  const found = findMovements(
    clues({
      measures: 40,
      title: 'Sonata',
      lineStarts: lines(40, { 0: { heading: 'SONATA.', headingSize: 2 }, 20: { heading: 'II', headingSize: 1.3 } }),
      endings: { 19: 'final' },
    }),
  );
  expect(titles(found)).toEqual([
    [0, undefined],
    [20, 'II'],
  ]);
});

test('finds no movements in a piece with one double bar and a key change', () => {
  const found = findMovements(
    clues({
      measures: 32,
      endings: { 15: 'double' },
      keyChanges: [
        { measure: 0, key: keyWith(0, false) },
        { measure: 16, key: keyWith(-1, false) },
      ],
    }),
  );
  expect(found).toEqual([]);
});

test('finds no movements from a final bar at the very end', () => {
  expect(findMovements(clues({ measures: 32, endings: { 31: 'final' } }))).toEqual([]);
});

test('gives each movement the key it starts in, where it changes', () => {
  const g = keyWith(1, false);
  const d = keyWith(2, false);
  const found = findMovements(
    clues({
      measures: 48,
      lineStarts: lines(48, {
        0: { heading: 'I', headingSize: 1.3 },
        16: { heading: 'II', headingSize: 1.3 },
        32: { heading: 'III', headingSize: 1.3 },
      }),
      endings: { 15: 'final', 31: 'final' },
      keyChanges: [
        { measure: 0, key: g },
        { measure: 16, key: d },
        { measure: 32, key: d },
      ],
    }),
  );
  expect(found.map(({ key }) => key?.fifths)).toEqual([undefined, 2, undefined]);
});

test('splits on a heading over an indented line after a double bar', () => {
  // As in Handel’s sonata, whose Allegro has neither a new key nor a new time.
  const found = findMovements(
    clues({
      measures: 40,
      lineStarts: lines(40, {
        0: { heading: 'Andante' },
        20: { heading: 'Allegro', headingSize: 1.1, indented: true },
      }),
      endings: { 19: 'double', 39: 'final' },
    }),
  );
  expect(titles(found)).toEqual([
    [0, 'Andante'],
    [20, 'Allegro'],
  ]);
});

test('splits on a heading over an indented line, also where no double bar was read', () => {
  // As in Mozart’s sonata, whose theme starts an indented line with a new key and time.
  const found = findMovements(
    clues({
      measures: 40,
      lineStarts: lines(40, {
        0: { heading: 'Adagio' },
        20: { heading: 'Tema. Andantino cantabile.', indented: true },
      }),
    }),
  );
  expect(titles(found)).toEqual([
    [0, 'Adagio'],
    [20, 'Tema. Andantino cantabile.'],
  ]);
});

test('needs a heading in a large font or space above it to split on a heading alone', () => {
  const small = findMovements(
    clues({ measures: 40, lineStarts: lines(40, { 20: { heading: 'Allegro', headingSize: 1 } }) }),
  );
  expect(small).toEqual([]);
});

test.each(['II', 'iii.', '2.', 'Mvt. 3', 'Allegro moderato', 'Var. I', 'Tema', 'Menuet', '— I —', 'II. Andante'])(
  'reads "%s" as a heading',
  (text) => expect(isHeading(text)).toBe(true),
);

test.each(['Violin', 'mf', 'cresc.', 'Johann Sebastian Bach', 'Opus 35', '', 'Concerto in B minor'])(
  'doesn’t read "%s" as a heading',
  (text) => expect(isHeading(text)).toBe(false),
);
