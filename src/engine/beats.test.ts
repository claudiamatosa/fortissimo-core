import { expect, test, vi } from 'vitest';
import { SAMPLE_RATE } from '../audio/types.ts';
import type { BeatSession, BeatTensor } from './beatModel.ts';
import { beatGrid } from './beats.ts';

const tensor = (data: Float32Array, dims: number[]) => ({ data, dims }) as unknown as BeatTensor;

/** Stands in for the model: any sound is a beat, and a loud one starts a bar. */
const session = {
  run: vi.fn(async ({ spect }: { spect: { data: Float32Array; dims: number[] } }) => {
    const [, frames, bands] = spect.dims;
    const energy = Float32Array.from({ length: frames }, (_, f) =>
      spect.data.subarray(f * bands, (f + 1) * bands).reduce((a, b) => a + b, 0),
    );
    return { beat: { data: energy.map((e) => e - 1) }, downbeat: { data: energy.map((e) => e - 300) } };
  }),
} as unknown as BeatSession;

/** A click every half second, louder every fourth, in stereo at 44.1 kHz. */
const clicks = (seconds: number) => {
  const left = new Float32Array(seconds * SAMPLE_RATE);
  for (let beat = 1; beat < seconds * 2; beat++)
    left.fill(beat % 4 === 0 ? 1 : 0.1, beat * (SAMPLE_RATE / 2), beat * (SAMPLE_RATE / 2) + 4);
  return { left, right: left.slice() };
};

test('finds the beats of a recording and how many make a bar', async () => {
  const grid = await beatGrid(clicks(20), session, tensor);
  expect(grid.bpm).toBeCloseTo(120, 0);
  expect(grid.beatsPerBar).toBe(4);
  expect(grid.beats.length).toBeGreaterThan(30);
});

test('fails with no-beat when there is nothing to count', async () => {
  const silence = { left: new Float32Array(SAMPLE_RATE * 5), right: new Float32Array(SAMPLE_RATE * 5) };
  await expect(beatGrid(silence, session, tensor)).rejects.toMatchObject({ name: 'EngineError', reason: 'no-beat' });
});
