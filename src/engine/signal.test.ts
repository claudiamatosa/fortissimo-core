import { expect, test } from 'vitest';
import { halveSampleRate, pickBeats, toMono } from './signal.ts';

const tone = (hz: number, rate: number) =>
  Float32Array.from({ length: rate / 2 }, (_, i) => Math.sin((2 * Math.PI * hz * i) / rate));
const level = (x: Float32Array) => Math.sqrt(x.slice(200, -200).reduce((s, v) => s + v * v, 0) / (x.length - 400));

test('halves the sample rate and keeps the melody range', () => {
  const out = halveSampleRate(tone(1000, 44100));
  expect(out).toHaveLength(11025);
  expect(level(out)).toBeCloseTo(Math.SQRT1_2, 1);
});

test('removes sounds the lower rate cannot hold', () => {
  expect(level(halveSampleRate(tone(15000, 44100)))).toBeLessThan(0.02);
});

test('picks one beat per peak and lines bar starts up with beats', () => {
  const beat = new Float32Array(200).fill(-5);
  const bar = new Float32Array(200).fill(-5);
  for (const f of [25, 50, 75, 100]) beat.set([1, 3, 2], f - 1);
  bar.set([2], 51);
  expect(pickBeats(beat, bar)).toEqual({ beats: [0.5, 1, 1.5, 2], downbeats: [1] });
});

test('finds no bar starts when there are no beats', () => {
  const silent = new Float32Array(50).fill(-5);
  expect(pickBeats(silent, new Float32Array(50).fill(1))).toEqual({ beats: [], downbeats: [] });
});

test('mixes both sides equally', () => {
  expect([...toMono(new Float32Array([1, 0]), new Float32Array([0, -1]))]).toEqual([0.5, -0.5]);
});
