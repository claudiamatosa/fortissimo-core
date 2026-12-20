import { expect, test } from 'vitest';
import { speedFor, tempoName, tempoRange } from './tempo.ts';

test.each([
  [40, 'largo'],
  [66, 'adagio'],
  [92, 'andante'],
  [110, 'moderato'],
  [140, 'allegro'],
  [200, 'presto'],
])('calls %i beats a minute %s', (bpm, name) => {
  expect(tempoName(bpm)).toBe(name);
});

test('offers half to one and a half times the speed of the song', () => {
  expect(tempoRange(95.7)).toEqual({ own: 96, least: 48, most: 143 });
  expect(tempoRange(1)).toEqual({ own: 1, least: 1, most: 1 });
});

test('goes back to exactly the speed of the song', () => {
  expect(speedFor(96, 95.7)).toBe(1);
  expect(speedFor(60, 120)).toBe(0.5);
  expect(speedFor(10, 120)).toBe(0.5);
  expect(speedFor(500, 120)).toBe(1.5);
});
