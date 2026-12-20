import { expect, test } from 'vitest';
import { mixedMeters } from '../test/scores.ts';
import { lineContext, noteFacts } from './noteFacts.ts';
import { fingerings } from './strings.ts';
import type { Score, WrittenNote } from './types.ts';

const crotchets = (notes: (Partial<WrittenNote> & { midi: number })[], over: Partial<Score> = {}) =>
  mixedMeters({ notes: notes.map((n, i) => ({ start: i * 960, length: 960, ...n })), ...over });

const factsOf = (score: Score, index: number) => noteFacts(score, score.notes[index]!, lineContext(score));

test('collects the place, marks, loudness, graces and tie of a note', () => {
  const score = crotchets([
    { midi: 69, marks: ['down-bow'], loudness: 'f', graces: [{ midi: 71 }], tied: true },
    { midi: 69 },
  ]);
  const facts = factsOf(score, 0);
  expect(facts.place).toEqual(fingerings(score).get(0));
  expect(facts.marks).toEqual(['down-bow']);
  expect(facts.loudness).toBe('f');
  expect(facts.graces).toEqual([{ midi: 71 }]);
  expect(facts.tied).toBe(true);
  expect(facts.item).toBe(score.notes[0]);
});

test('names the spans that begin and end on a note', () => {
  const score = crotchets([{ midi: 69, spans: { slur: 1920 } }, { midi: 71 }, { midi: 72 }]);
  expect(factsOf(score, 0)).toMatchObject({ begins: ['slur'], ends: [] });
  expect(factsOf(score, 1)).toMatchObject({ begins: [], ends: [] });
  expect(factsOf(score, 2)).toMatchObject({ begins: [], ends: ['slur'] });
});

test('has no place for a note too low for a violin', () => {
  expect(factsOf(crotchets([{ midi: 50 }]), 0).place).toBeUndefined();
});

test('gives the tuplet a note is in', () => {
  const score = mixedMeters({
    notes: [0, 320, 640].map((start) => ({ start, length: 320, midi: 72 })),
    tuplets: [{ start: 0, end: 960, actual: 3, normal: 2 }],
  });
  expect(factsOf(score, 1).tuplet).toBe(3);
  expect(factsOf(crotchets([{ midi: 72 }]), 0).tuplet).toBeUndefined();
});

test('has only length and marks for a rest', () => {
  const score = crotchets([{ midi: 72 }]);
  const rest = { start: 960, length: 960, marks: ['hold' as const] };
  expect(noteFacts(score, rest, lineContext(score))).toEqual({
    item: rest,
    graces: [],
    marks: ['hold'],
    begins: [],
    ends: [],
    tied: false,
    heldFrom: false,
  });
});

test('says that a note is held over from a tied note before it', () => {
  const score = crotchets([{ midi: 69, tied: true }, { midi: 69 }, { midi: 69 }]);
  expect(factsOf(score, 0).heldFrom).toBe(false);
  expect(factsOf(score, 1).heldFrom).toBe(true);
  expect(factsOf(score, 2).heldFrom).toBe(false);
});
