/** A model file at one exact version. */
export interface Model {
  url: string;
  bytes: number;
  sha256: string;
}

/**
 * The models that make a score from a recording. Each address names one exact version, and the fingerprint is checked
 * too, so nobody can swap a model for another. To update one, take both from its page on Hugging Face.
 */
export const AUDIO_MODELS = {
  /**
   * SCNet small, which separates the voice: the network between its STFT and iSTFT, with int8 weights, as
   * `@audio/neural-separate` runs it. The author of SCNet states that the weights are MIT, in starrytong/SCNet issue 35.
   */
  separation: {
    url: 'https://huggingface.co/audiojs/scnet/resolve/e71bcdb42bce1d62b7fae25ba90fcbcf90f73f46/scnet.int8.onnx',
    bytes: 12_900_277,
    sha256: '98228931494151762a1c4ab1ec7899a894b1f81fd4a509921a9d2f9bacc50845',
  },
  beats: {
    url: 'https://huggingface.co/openmirlab/beat-this-onnx/resolve/1677583e5382330c61ea206c5b84a1460f5cbe0a/beat_this_final0.onnx',
    bytes: 83_164_295,
    sha256: '44405c59fe2448e89bada9b2aba865268f510a4e7643cec91023fdf92497981d',
  },
} satisfies Record<string, Model>;
