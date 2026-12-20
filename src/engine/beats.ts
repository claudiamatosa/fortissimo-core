import { SAMPLE_RATE, type Stereo } from '../audio/types.ts';
import { buildBeatGrid } from '../score/beats.ts';
import type { BeatGrid } from '../score/types.ts';
import { type BeatSession, detectBeats, type MakeTensor } from './beatModel.ts';
import { halveSampleRate, toMono } from './signal.ts';
import { EngineError } from './types.ts';

/**
 * The beats of a recording at 44.1 kHz, from the Beat This! model in `session`. Fails with `no-beat` when the beats
 * found are not steady enough to write music on.
 */
export async function beatGrid({ left, right }: Stereo, session: BeatSession, tensor: MakeTensor): Promise<BeatGrid> {
  const { beats, downbeats } = await detectBeats(halveSampleRate(toMono(left, right)), session, tensor);
  try {
    return buildBeatGrid(beats, downbeats, left.length / SAMPLE_RATE);
  } catch (error) {
    throw new EngineError('no-beat', String(error));
  }
}
