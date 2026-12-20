import { expect, test } from 'vitest';
import { playOrder } from './playOrder.ts';
import type { MeasureSign } from './types.ts';

const order = (measures: number, signs: Record<number, MeasureSign[]> = {}) => playOrder({ measures, signs }).join(' ');

test.each<[string, number, Record<number, MeasureSign[]>, string]>([
  ['straight through', 3, {}, '0 1 2'],
  ['a repeat from the beginning', 3, { 1: ['repeat-end'] }, '0 1 0 1 2'],
  ['a repeated section', 4, { 1: ['repeat-start'], 2: ['repeat-end'] }, '0 1 2 1 2 3'],
  ['one bar repeated', 2, { 0: ['repeat-start', 'repeat-end'] }, '0 0 1'],
  ['two sections without a second start', 4, { 1: ['repeat-end'], 3: ['repeat-end'] }, '0 1 0 1 2 3 2 3'],
  ['first and second endings', 4, { 1: ['ending-1', 'repeat-end'], 2: ['ending-2'] }, '0 1 0 2 3'],
  [
    'a first ending of two measures',
    5,
    { 1: ['ending-1'], 2: ['ending-1', 'repeat-end'], 3: ['ending-2'] },
    '0 1 2 0 3 4',
  ],
  ['D.C.', 2, { 1: ['dc'] }, '0 1 0 1'],
  ['D.C. al Fine', 3, { 0: ['fine'], 2: ['dc-al-fine'] }, '0 1 2 0'],
  ['D.S. al Fine', 4, { 1: ['segno'], 2: ['fine'], 3: ['ds-al-fine'] }, '0 1 2 3 1 2'],
  ['D.S. al Coda', 5, { 1: ['segno', 'to-coda'], 3: ['ds-al-coda'], 4: ['coda'] }, '0 1 2 3 1 4'],
  ['repeats skipped after a jump', 3, { 1: ['repeat-end'], 2: ['dc'] }, '0 1 0 1 2 0 1 2'],
  ['the last ending after a jump', 4, { 1: ['ending-1', 'repeat-end'], 2: ['ending-2'], 3: ['dc'] }, '0 1 0 2 3 0 2 3'],
  ['a jump to a sign that is not there', 2, { 1: ['ds'] }, '0 1 0 1'],
  ['a coda that is not there', 2, { 0: ['to-coda'], 1: ['dc-al-coda'] }, '0 1 0 1'],
  ['a first ending that is never repeated', 3, { 1: ['ending-1'], 2: ['ending-2'] }, '0 1 2'],
])('plays %s', (_, measures, signs, expected) => {
  expect(order(measures, signs)).toBe(expected);
});

test('always finishes, whatever the signs say', () => {
  const all: MeasureSign[] = [
    'repeat-start',
    'repeat-end',
    'ending-1',
    'ending-2',
    'segno',
    'coda',
    'to-coda',
    'fine',
    'dc',
    'ds-al-coda',
  ];
  for (let seed = 1; seed < 400; seed++) {
    const signs: Record<number, MeasureSign[]> = {};
    for (let m = 0; m < 6; m++) signs[m] = all.filter((_, i) => (seed * (m + 3) * (i + 7)) % 5 === 0);
    expect(playOrder({ measures: 6, signs }).length).toBeLessThan(40);
  }
});

const withMovements = (measures: number, starts: number[], signs: Record<number, MeasureSign[]>) =>
  playOrder({ measures, signs, movements: starts.map((measure) => ({ measure })) }).join(' ');

test('goes back to the start of its own movement for D.C.', () => {
  expect(withMovements(6, [0, 3], { 5: ['dc'] })).toBe('0 1 2 3 4 5 3 4 5');
});

test('repeats inside one movement without sending the next one back', () => {
  expect(withMovements(5, [0, 2], { 1: ['repeat-end'], 3: ['repeat-end'] })).toBe('0 1 0 1 2 3 2 3 4');
});

test('jumps to the sign in its own movement for D.S.', () => {
  expect(withMovements(6, [0, 3], { 1: ['segno'], 4: ['segno'], 5: ['ds'] })).toBe('0 1 2 3 4 5 4 5');
});
