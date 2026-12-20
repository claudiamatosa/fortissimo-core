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
  separation: {
    url: 'https://huggingface.co/timcsy/demucs-web-onnx/resolve/92e33df61cfc9eb820272aaa62d2ef6dcf4d950d/htdemucs_embedded.onnx',
    bytes: 180_534_758,
    sha256: 'e5e425c17683f163a472462eb5f5a4ffcd11c31858d57fbd0833b012d8b88077',
  },
  beats: {
    url: 'https://huggingface.co/openmirlab/beat-this-onnx/resolve/1677583e5382330c61ea206c5b84a1460f5cbe0a/beat_this_final0.onnx',
    bytes: 83_164_295,
    sha256: '44405c59fe2448e89bada9b2aba865268f510a4e7643cec91023fdf92497981d',
  },
} satisfies Record<string, Model>;
