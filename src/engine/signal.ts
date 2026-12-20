const TAPS = 63;

/** Low-pass filters and keeps every second sample: 44.1 kHz in, 22.05 kHz out. */
export function halveSampleRate(input: Float32Array): Float32Array {
  const middle = (TAPS - 1) / 2;
  const kernel = Float32Array.from({ length: TAPS }, (_, i) => {
    const x = i - middle;
    const sinc = x === 0 ? 0.46 : Math.sin(Math.PI * 0.46 * x) / (Math.PI * x);
    return sinc * (0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (TAPS - 1)));
  });
  const out = new Float32Array(Math.floor(input.length / 2));
  for (let i = 0; i < out.length; i++) {
    let sum = 0;
    for (let k = 0; k < TAPS; k++) sum += kernel[k] * (input[2 * i + k - middle] ?? 0);
    out[i] = sum;
  }
  return out;
}

export function toMono(left: Float32Array, right: Float32Array) {
  return left.map((v, i) => (v + right[i]) / 2);
}

const FRAMES_PER_SECOND = 50;

/** Peaks within 70 ms, as in the Beat This! reference code. */
export function pickBeats(beatLogits: Float32Array, barLogits: Float32Array) {
  const peaks = (logits: Float32Array) => {
    const frames: number[] = [];
    logits.forEach((value, i) => {
      if (value <= 0) return;
      for (let j = Math.max(0, i - 3); j <= Math.min(logits.length - 1, i + 3); j++) {
        if (logits[j] > value) return;
      }
      if (frames.length === 0 || i - frames.at(-1)! > 1) frames.push(i);
    });
    return frames.map((f) => f / FRAMES_PER_SECOND);
  };
  const beats = peaks(beatLogits);
  const nearest = (t: number) => beats.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a));
  const downbeats = beats.length ? [...new Set(peaks(barLogits).map(nearest))] : [];
  return { beats, downbeats };
}
