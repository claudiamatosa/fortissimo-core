import { expect, test } from 'vitest';
import { backingOf } from './backing.ts';

test('takes the voice out of each side, and leaves the recording as it was', () => {
  const audio = { left: Float32Array.of(1, 0.5, -0.25), right: Float32Array.of(0.5, 0.5, 0.5) };
  const vocals = { left: Float32Array.of(0.25, 0.5, 0.25), right: Float32Array.of(0, 0.25, 0.5) };
  expect(backingOf(audio, vocals)).toEqual({
    left: Float32Array.of(0.75, 0, -0.5),
    right: Float32Array.of(0.5, 0.25, 0),
  });
  expect(audio.left).toEqual(Float32Array.of(1, 0.5, -0.25));
});
