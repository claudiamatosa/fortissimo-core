import type { Stereo } from '../audio/types.ts';

/** The recording without the voice: what is left when the separated voice is taken away. */
export const backingOf = ({ left, right }: Stereo, vocals: Stereo): Stereo => ({
  left: left.map((v, i) => v - vocals.left[i]),
  right: right.map((v, i) => v - vocals.right[i]),
});
