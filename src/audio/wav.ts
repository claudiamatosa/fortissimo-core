import type { Stereo } from './types.ts';

const HEADER_BYTES = 44;

/** Both sides, or one for a voice, which takes half the space. */
export function encodeWav(left: Float32Array, right: Float32Array | undefined, sampleRate: number): ArrayBuffer {
  const channels = right ? 2 : 1;
  const frame = 2 * channels;
  const dataBytes = left.length * frame;
  const buffer = new ArrayBuffer(HEADER_BYTES + dataBytes);
  const view = new DataView(buffer);
  const text = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(at + i, s.charCodeAt(i));
  };
  text(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * frame, true);
  view.setUint16(32, frame, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, dataBytes, true);

  const samples = new Int16Array(buffer, HEADER_BYTES);
  const toInt = (v: number) => Math.round(Math.max(-1, Math.min(1, v)) * 32767);
  for (let i = 0; i < left.length; i++) {
    samples[channels * i] = toInt(left[i]);
    if (right) samples[2 * i + 1] = toInt(right[i]);
  }
  return buffer;
}

export const rateOf = (wav: Uint8Array) => new DataView(wav.buffer, wav.byteOffset).getUint32(24, true);

/** Reads only what encodeWav writes. */
export function decodeOwnWav(bytes: Uint8Array): Stereo {
  const samples = new Int16Array(bytes.slice(HEADER_BYTES).buffer);
  if (bytes[22] === 1) {
    const voice = Float32Array.from(samples, (sample) => sample / 32767);
    return { left: voice, right: voice };
  }
  const left = new Float32Array(samples.length / 2);
  const right = new Float32Array(samples.length / 2);
  for (let i = 0; i < left.length; i++) {
    left[i] = samples[2 * i] / 32767;
    right[i] = samples[2 * i + 1] / 32767;
  }
  return { left, right };
}
