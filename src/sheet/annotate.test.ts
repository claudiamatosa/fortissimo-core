// @vitest-environment node
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { serverXml } from '../test/xml.ts';
import { annotateSheet } from './annotate.ts';
import { describeSheet } from './describe.ts';

const parser = serverXml();
const read = readFileSync('fixtures/two-pages-homr.musicxml', 'utf8');
const count = (text: string, tag: string) => text.split(`<${tag}>`).length + text.split(`<${tag} `).length - 2;
const facts = {
  title: 'Sonata in G minor',
  composer: 'Henry Eccles',
  movements: [
    { measure: 0, title: 'I. Largo' },
    { measure: 20, title: 'II. Allegro' },
  ],
};

test('runs without a browser', () => {
  expect(globalThis).not.toHaveProperty('DOMParser');
});

test('reading what it wrote finds the same title, composer and movements', () => {
  expect(describeSheet(annotateSheet(read, facts, parser), undefined, parser)).toEqual(facts);
});

test('music as homr read it has none of them', () => {
  expect(describeSheet(read, undefined, parser)).toEqual({ movements: [] });
});

test('keeps every part, measure and note', () => {
  const written = annotateSheet(read, facts, parser);
  for (const tag of ['part', 'measure', 'note', 'pitch', 'rest']) expect(count(written, tag)).toBe(count(read, tag));
  expect(written.startsWith('<?xml')).toBe(true);
});

test('puts the heading in the size that reading looks for, above the first measure of the movement', () => {
  const written = annotateSheet(read, facts, parser);
  expect(written).toContain(
    '<direction placement="above" id="movement-20"><direction-type><words font-size="14" font-weight="bold">II. Allegro</words>',
  );
  const second = written.split('<measure number="21">')[1];
  expect(second.startsWith('<print new-system="yes"/><direction')).toBe(true);
});

test('writes nothing twice when its own result is annotated again', () => {
  const once = annotateSheet(read, facts, parser);
  expect(annotateSheet(once, facts, parser)).toBe(once);
});

test('escapes what a page may say', () => {
  const written = annotateSheet(read, { title: 'A <b> & "c"', composer: '</work>', movements: [] }, parser);
  expect(describeSheet(written, undefined, parser)).toMatchObject({ title: 'A <b> & "c"', composer: '</work>' });
});

test('changes nothing but the declaration when nothing is known', () => {
  const written = annotateSheet(read, { movements: [] }, parser);
  expect(count(written, 'direction')).toBe(count(read, 'direction'));
  expect(describeSheet(written, undefined, parser)).toEqual({ movements: [] });
});

test('leaves out a movement past the last measure', () => {
  const written = annotateSheet(
    read,
    {
      movements: [
        { measure: 0, title: 'I' },
        { measure: 5000, title: 'II' },
      ],
    },
    parser,
  );
  expect(written).not.toContain('movement-5000');
});

test('refuses what is not MusicXML', () => {
  for (const text of ['<score-partwise><part', '<html/>', ''])
    expect(() => annotateSheet(text, facts, parser)).toThrow(expect.objectContaining({ reason: 'unreadable' }));
});
