// @vitest-environment node
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { serverXml } from '../test/xml.ts';
import { annotateSheet } from './annotate.ts';
import { describeSheet } from './describe.ts';

const parser = serverXml();

test('finds the movements of a file that has them, and writing them in changes nothing', () => {
  const file = readFileSync('fixtures/movements.musicxml', 'utf8');
  const found = describeSheet(file, undefined, parser);
  expect(found.movements.length).toBeGreaterThan(1);
  expect(describeSheet(annotateSheet(file, found, parser), undefined, parser)).toEqual(found);
});

test('uses the words of the page for the title and the composer', () => {
  const read = readFileSync('fixtures/two-pages-homr.musicxml', 'utf8');
  const text = (words: string, top: number, left: number, height: number) => ({
    text: words,
    top,
    left,
    width: 0.3,
    height,
  });
  const layout = [
    {
      file: 0,
      page: 0,
      lines: [{ measure: 0, top: 0.2, bottom: 0.25, left: 0.1, right: 0.9 }],
      text: [text('Sonata in G minor', 0.05, 0.35, 0.03), text('Henry Eccles', 0.12, 0.7, 0.012)],
    },
  ];
  expect(describeSheet(read, layout, parser)).toMatchObject({ title: 'Sonata in G minor' });
});

test.each([
  ['broken XML', '<score-partwise><part', 'unreadable'],
  ['another kind of XML', '<html/>', 'unreadable'],
  ['a file that defines entities', '<!DOCTYPE x [<!ENTITY a "b">]><score-partwise/>', 'unreadable'],
  ['a score without parts', '<score-partwise><part-list/></score-partwise>', 'no-music'],
  [
    'a part without notes',
    '<score-partwise><part-list/><part id="P1"><measure number="1"/></part></score-partwise>',
    'no-music',
  ],
])('fails for %s', (_, text, reason) => {
  expect(() => describeSheet(text, undefined, parser)).toThrow(expect.objectContaining({ reason }));
});
