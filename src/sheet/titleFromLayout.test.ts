import { expect, test } from 'vitest';
import { titleFromLayout } from './titleFromLayout.ts';
import type { PageLayout, TextItem } from './types.ts';

const words = (text: string, left: number, top: number, height: number): TextItem => ({
  text,
  left,
  top,
  width: text.length * height * 0.5,
  height,
});
const page = (text: TextItem[], first = 0.2): PageLayout[] => [
  { file: 1, page: 1, lines: [{ measure: 0, top: first, bottom: first + 0.04, left: 0.1, right: 0.9 }], text },
];

test('reads Bach’s concerto: the largest words for the title, the name at the right for the composer', () => {
  const found = titleFromLayout(
    page([
      words('Violin Solo', 0.45, 0.03, 0.014),
      words('Violin Concerto Nº 1 in A minor', 0.3, 0.05, 0.02),
      words('— I —', 0.47, 0.08, 0.016),
      words('Allegro', 0.14, 0.13, 0.014),
      words('Johann Sebastian Bach', 0.7, 0.11, 0.013),
      words('BWV 1041', 0.8, 0.13, 0.013),
    ]),
  );
  expect(found).toEqual({ title: 'Violin Concerto Nº 1 in A minor', composer: 'Johann Sebastian Bach' });
});

test('reads Eccles’s sonata, leaving out the years and the arranger', () => {
  const found = titleFromLayout(
    page([
      words('Sonata', 0.45, 0.03, 0.025),
      words('arranged for violin and piano', 0.35, 0.06, 0.014),
      words('Violin', 0.47, 0.08, 0.014),
      words('Henri Eccles (1670-1742)', 0.72, 0.07, 0.012),
      words('Salmon/Crowell', 0.8, 0.09, 0.012),
      words('Grave', 0.05, 0.12, 0.012),
    ]),
  );
  expect(found).toEqual({ title: 'Sonata', composer: 'Henri Eccles' });
});

test('reads Rieding’s concerto, without the opus number', () => {
  const found = titleFromLayout(
    page([
      words('Concert in H moll', 0.38, 0.03, 0.022),
      words('Oskar Rieding', 0.8, 0.06, 0.012),
      words('Opus 35', 0.84, 0.075, 0.012),
      words('Allegro moderato', 0.18, 0.1, 0.013),
    ]),
  );
  expect(found).toEqual({ title: 'Concert in H moll', composer: 'Oskar Rieding' });
});

test('finds nothing on a page without words, such as a scan', () => {
  expect(titleFromLayout(page([]))).toEqual({});
  expect(titleFromLayout([])).toEqual({});
});

test('reads Eccles’s sonata as PDF.js gives it, with the symbols of the notes as larger text', () => {
  // The heights and places are those of the first page of the test PDF.
  const found = titleFromLayout(
    page(
      [
        words('Sonata', 0.447, 0.038, 0.0207),
        words('arranged for violin and piano', 0.341, 0.059, 0.0146),
        words('Violin', 0.467, 0.079, 0.0146),
        words('Henri Eccles (1670-1742)', 0.739, 0.079, 0.013),
        words('Salmon/Crowell', 0.817, 0.1, 0.013),
        words('Grave', 0.048, 0.113, 0.013),
        words('\u0000 \u0000', 0.338, 0.123, 0.0237),
        words('\u0000', 0.28, 0.123, 0.0237),
      ],
      0.15,
    ),
  );
  expect(found).toEqual({ title: 'Sonata', composer: 'Henri Eccles' });
});

test('reads Rieding’s concerto as PDF.js gives it, with fingers in the music font above the first line', () => {
  // The heights and places are those of the first page of the test PDF.
  const found = titleFromLayout(
    page(
      [
        words('Concert in H moll', 0.365, 0.038, 0.0207),
        words('Oskar Rieding', 0.829, 0.059, 0.013),
        words('Opus 35', 0.882, 0.074, 0.013),
        words('Allegro moderato', 0.183, 0.089, 0.013),
        words('0', 0.727, 0.108, 0.0133),
        words('4', 0.222, 0.108, 0.0237),
      ],
      0.14,
    ),
  );
  expect(found).toEqual({ title: 'Concert in H moll', composer: 'Oskar Rieding' });
});

test('reads Handel’s sonata as PDF.js gives it, with a letter of the music font beside the tempo', () => {
  // The heights and places are those of the first page of the test PDF.
  const found = titleFromLayout(
    page(
      [
        words('Sonata for Violin and Piano HWV 361', 0.224, 0.057, 0.0207),
        words('in A major', 0.449, 0.077, 0.0146),
        words('Georg Friedrich Händel (1685-1759)', 0.623, 0.098, 0.013),
        words('Andante', 0.146, 0.125, 0.0146),
        words('a', 0.299, 0.118, 0.0237),
      ],
      0.15,
    ),
  );
  expect(found).toEqual({ title: 'Sonata for Violin and Piano HWV 361', composer: 'Georg Friedrich Händel' });
});

test('leaves out a catalogue number after the composer', () => {
  // As in Rieding’s concerto from IMSLP.
  const found = titleFromLayout(
    page([words('Concerto in B Minor', 0.386, 0.04, 0.0215), words('Otto Rieding Op. 35', 0.764, 0.096, 0.0152)], 0.15),
  );
  expect(found).toEqual({ title: 'Concerto in B Minor', composer: 'Otto Rieding' });
});
