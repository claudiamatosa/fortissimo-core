import { expect, test, vi } from 'vitest';
import { type BeatSession, type BeatTensor, detectBeats } from './beatModel.ts';

const RATE = 22050;
const tensor = (data: Float32Array, dims: number[]) => ({ data, dims }) as unknown as BeatTensor;

/** Stands in for the model: any sound is a beat, and a loud one starts a bar. */
const listener = () => {
  const run = vi.fn(async ({ spect }: { spect: { data: Float32Array; dims: number[] } }) => {
    const [, frames, bands] = spect.dims;
    const energy = Float32Array.from({ length: frames }, (_, f) =>
      spect.data.subarray(f * bands, (f + 1) * bands).reduce((a, b) => a + b, 0),
    );
    return { beat: { data: energy.map((e) => e - 1) }, downbeat: { data: energy.map((e) => e - 300) } };
  });
  return { run, session: { run } as unknown as BeatSession };
};
const clicks = (seconds: number) => {
  const audio = new Float32Array(seconds * RATE);
  for (let beat = 1; beat < seconds * 2; beat++) audio[beat * (RATE / 2)] = beat % 4 === 0 ? 1 : 0.1;
  return audio;
};
const everyHalfSecond = (seconds: number) => Array.from({ length: seconds * 2 - 1 }, (_, i) => (i + 1) / 2);

test('puts beats and bar starts where they sound', async () => {
  const { session } = listener();
  const { beats, downbeats } = await detectBeats(clicks(5), session, tensor);
  expect(beats).toEqual(everyHalfSecond(5));
  expect(downbeats).toEqual([2, 4]);
});

test('joins the parts of a long song without losing or repeating beats', async () => {
  const { session, run } = listener();
  const { beats } = await detectBeats(clicks(70), session, tensor);
  expect(run.mock.calls.length).toBeGreaterThan(1);
  expect(beats).toEqual(everyHalfSecond(70));
});

test('finds nothing in silence', async () => {
  expect(await detectBeats(new Float32Array(RATE), listener().session, tensor)).toEqual({ beats: [], downbeats: [] });
});
