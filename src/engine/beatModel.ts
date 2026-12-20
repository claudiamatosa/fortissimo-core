import { pickBeats } from './signal.ts';

// Input format from the Beat This! reference code: 22.05 kHz mono, 50 frames per second, 128 mel bands.
const FFT = 1024;
const HOP = 441;
const BINS = FFT / 2 + 1;
const MELS = 128;
const WINDOW = 1500;
const BORDER = 6;

/** A tensor of an ONNX runtime, as far as the beat model uses one. */
export interface BeatTensor {
  data: unknown;
}
/** A session of an ONNX runtime with the Beat This! model: onnxruntime-web in a browser, onnxruntime-node on a server. */
export interface BeatSession {
  run(feeds: Record<string, BeatTensor>): Promise<Record<string, BeatTensor>>;
}
export type MakeTensor = (data: Float32Array, dims: number[]) => BeatTensor;

export async function detectBeats(audio: Float32Array, session: BeatSession, tensor: MakeTensor) {
  const spectrogram = logMel(audio);
  const frames = spectrogram.length / MELS;
  const beat = new Float32Array(frames).fill(-1000);
  const bar = new Float32Array(frames).fill(-1000);

  // Earlier windows win where two overlap, so they are written last.
  for (const start of windowStarts(frames).reverse()) {
    const input = new Float32Array(WINDOW * MELS);
    const from = Math.max(0, start);
    const to = Math.min(frames, start + WINDOW);
    input.set(spectrogram.subarray(from * MELS, to * MELS), (from - start) * MELS);
    const output = await session.run({ spect: tensor(input, [1, WINDOW, MELS]) });
    const beatOut = output.beat.data as Float32Array;
    const barOut = output.downbeat.data as Float32Array;
    for (let i = BORDER; i < WINDOW - BORDER; i++) {
      const frame = start + i;
      if (frame < 0 || frame >= frames) continue;
      beat[frame] = beatOut[i];
      bar[frame] = barOut[i];
    }
  }
  return pickBeats(beat, bar);
}

function windowStarts(frames: number) {
  const starts: number[] = [];
  for (let s = -BORDER; s < frames - BORDER; s += WINDOW - 2 * BORDER) starts.push(s);
  if (frames > WINDOW - 2 * BORDER) starts[starts.length - 1] = frames - (WINDOW - BORDER);
  return starts;
}

function logMel(audio: Float32Array) {
  const frames = Math.floor(audio.length / HOP) + 1;
  const out = new Float32Array(frames * MELS);
  const bands = melBands();
  const hann = Float64Array.from({ length: FFT }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FFT));
  const re = new Float64Array(FFT);
  const im = new Float64Array(FFT);
  const scale = Math.sqrt(FFT);

  for (let t = 0; t < frames; t++) {
    for (let i = 0; i < FFT; i++) {
      let at = Math.abs(t * HOP - FFT / 2 + i);
      if (at >= audio.length) at = 2 * audio.length - 2 - at;
      re[i] = (audio[at] ?? 0) * hann[i];
      im[i] = 0;
    }
    fft(re, im);
    bands.forEach((band, m) => {
      let sum = 0;
      for (const [bin, weight] of band) sum += (weight * Math.hypot(re[bin], im[bin])) / scale;
      out[t * MELS + m] = Math.log1p(1000 * sum);
    });
  }
  return out;
}

/** Triangular bands on the Slaney mel scale between 30 Hz and 11 kHz. */
function melBands(): [bin: number, weight: number][][] {
  const logStep = Math.log(6.4) / 27;
  const toMel = (hz: number) => (hz < 1000 ? (hz * 3) / 200 : 15 + Math.log(hz / 1000) / logStep);
  const toHz = (mel: number) => (mel < 15 ? (mel * 200) / 3 : 1000 * Math.exp((mel - 15) * logStep));
  const low = toMel(30);
  const high = toMel(11000);
  const edge = Array.from({ length: MELS + 2 }, (_, i) => toHz(low + ((high - low) * i) / (MELS + 1)));
  return Array.from({ length: MELS }, (_, m) => {
    const band: [number, number][] = [];
    for (let bin = 0; bin < BINS; bin++) {
      const hz = (bin * 11025) / (BINS - 1);
      const weight = Math.min(
        (hz - edge[m]) / (edge[m + 1] - edge[m]),
        (edge[m + 2] - hz) / (edge[m + 2] - edge[m + 1]),
      );
      if (weight > 0) band.push([bin, weight]);
    }
    return band;
  });
}

function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    for (let k = 0; k < half; k++) {
      const c = Math.cos((-2 * Math.PI * k) / size);
      const s = Math.sin((-2 * Math.PI * k) / size);
      for (let i = k; i < n; i += size) {
        const j = i + half;
        const x = re[j] * c - im[j] * s;
        const y = re[j] * s + im[j] * c;
        re[j] = re[i] - x;
        im[j] = im[i] - y;
        re[i] += x;
        im[i] += y;
      }
    }
  }
}
