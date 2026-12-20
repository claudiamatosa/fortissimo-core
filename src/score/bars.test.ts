import { expect, test } from 'vitest';
import { mixedMeters } from '../test/scores.ts';
import { barFinder, barLength, barStart, beatAt, clickLength, measureAt, meterAt, totalLength } from './bars.ts';
import { SIXTEENTH, TICKS_PER_QUARTER, WHOLE } from './ticks.ts';

test('counts in ticks', () => {
  expect([TICKS_PER_QUARTER, SIXTEENTH, WHOLE]).toEqual([960, 240, 3840]);
});

test('finds each bar of a score whose time signature changes', () => {
  const score = mixedMeters();
  expect([0, 1, 2, 3].map((m) => barLength(meterAt(score, m)))).toEqual([3840, 3840, 1440, 1440]);
  expect([0, 1, 2, 3, 4].map((m) => barStart(score, m))).toEqual([0, 3840, 7680, 9120, 10560]);
  expect(totalLength(score)).toBe(10560);
  expect([0, 3839, 3840, 9000, 9120, 99999].map((p) => measureAt(score, p))).toEqual([0, 0, 1, 2, 3, 3]);
});

test('clicks on dotted quarters in compound time, and on each beat otherwise', () => {
  const click = (beats: number, beatType: 1 | 2 | 4 | 8 | 16 | 32) => clickLength({ beats, beatType });
  expect([click(4, 4), click(3, 8), click(6, 8), click(9, 8), click(12, 8), click(2, 2), click(5, 8)]).toEqual([
    960, 480, 1440, 1440, 1440, 1920, 480,
  ]);
});

test('finds bars quickly, even when every bar changes time signature', () => {
  const meters = Array.from({ length: 3000 }, (_, i) => ({ measure: i, beats: (i % 7) + 1, beatType: 8 as const }));
  const score = mixedMeters({ meters, measures: 3000 });
  const end = totalLength(score);
  const started = performance.now();
  for (let p = 0; p < end; p += Math.floor(end / 3000)) measureAt(score, p);
  expect(performance.now() - started).toBeLessThan(500);
  expect(measureAt(score, end - 1)).toBe(2999);
  expect(measureAt(score, barStart(score, 1234))).toBe(1234);
});

test('finds bars by halves the same way', () => {
  const score = mixedMeters();
  const find = barFinder(score);
  for (let p = -10; p < totalLength(score) + 2000; p += 60) expect(find(p), String(p)).toBe(measureAt(score, p));
});

test('gives the beat of the bar a position is in', () => {
  const score = {
    meters: [
      { measure: 0, beats: 4, beatType: 4 as const },
      { measure: 1, beats: 6, beatType: 8 as const },
      { measure: 2, beats: 3, beatType: 8 as const },
    ],
    measures: 3,
  };
  expect([0, 3840, 3840 + 2880].map((position) => beatAt(score, position))).toEqual([960, 1440, 480]);
});
