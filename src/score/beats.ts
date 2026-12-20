import type { BeatGrid } from './types.ts';

const median = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1];
const nearestIndex = (times: number[], t: number) =>
  times.reduce((best, v, i) => (Math.abs(v - t) < Math.abs(times[best] - t) ? i : best), 0);

/** Turns detected beats and bar starts into an unbroken grid that begins on a bar line. */
export function buildBeatGrid(detected: number[], downbeats: number[], duration: number): BeatGrid {
  if (detected.length < 8) throw new Error('No steady beat found');
  const step = median(detected.slice(1).map((t, i) => t - detected[i]));

  const beats = [detected[0]];
  for (let i = 1; i < detected.length; i++) {
    const gap = detected[i] - detected[i - 1];
    const count = Math.max(1, Math.round(gap / step));
    for (let j = 1; j <= count; j++) beats.push(detected[i - 1] + (gap * j) / count);
  }

  const barStarts = downbeats.map((t) => nearestIndex(beats, t));
  const beatsPerBar = commonBarLength(barStarts);
  const votes = new Array<number>(beatsPerBar).fill(0);
  for (const i of barStarts) votes[i % beatsPerBar]++;
  let phase = votes.indexOf(Math.max(...votes));

  while (phase !== 0 || beats[0] > step * 0.5) {
    beats.unshift(beats[0] - step);
    phase = (phase + 1) % beatsPerBar;
  }
  while (beats.at(-1)! < duration + step * beatsPerBar) beats.push(beats.at(-1)! + step);

  return { beats, beatsPerBar, bpm: 60 / step };
}

function commonBarLength(barStarts: number[]) {
  const lengths = barStarts.slice(1).map((v, i) => v - barStarts[i]);
  const threes = lengths.filter((n) => n === 3).length;
  const fours = lengths.filter((n) => n === 4).length;
  return threes > fours ? 3 : 4;
}
