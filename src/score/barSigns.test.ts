import { expect, test } from 'vitest';
import { barSigns } from './barSigns.ts';

test('puts the signs that open a bar first, and the rest at the end', () => {
  const score = { signs: { 2: ['repeat-end' as const, 'ending-1' as const, 'dc' as const] } };
  expect(barSigns(score, 2)).toEqual({ start: ['ending-1'], end: ['repeat-end', 'dc'] });
  expect(barSigns(score, 3)).toEqual({ start: [], end: [] });
});

test('treats repeats, endings, the segno and the coda as the start of a bar', () => {
  const score = { signs: { 0: ['repeat-start' as const, 'ending-2' as const, 'segno' as const, 'coda' as const] } };
  expect(barSigns(score, 0)).toEqual({ start: ['repeat-start', 'ending-2', 'segno', 'coda'], end: [] });
  expect(barSigns({}, 0)).toEqual({ start: [], end: [] });
});
