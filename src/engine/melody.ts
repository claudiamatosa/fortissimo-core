import { SAMPLE_RATE } from '../audio/types.ts';
import { cleanMelody, singleLine } from '../score/melody.ts';
import type { SungNote } from '../score/types.ts';
import { EngineError } from './types.ts';

/** A note as Basic Pitch times it. */
export interface TimedNote {
  startTimeSeconds: number;
  durationSeconds: number;
  pitchMidi: number;
  amplitude: number;
}

/**
 * The three functions of `@spotify/basic-pitch` that turn what the model heard into notes. They are passed in, so that
 * this package does not bring TensorFlow.js along.
 */
export interface PitchTools<Event, Bent> {
  outputToNotesPoly(
    frames: number[][],
    onsets: number[][],
    onsetThreshold: number,
    frameThreshold: number,
    shortestNote: number,
    inferOnsets: boolean,
    highest: number,
    lowest: number,
  ): Event[];
  addPitchBendsToNoteEvents(contours: number[][], notes: Event[]): Bent[];
  noteFramesToTime(notes: Bent[]): TimedNote[];
}

/** How sure the model must be that a note starts, and that it goes on. */
const ONSET = 0.5;
const FRAME = 0.35;
/** The shortest note, in frames of the model. */
const SHORTEST = 8;
/** The range of a voice, in hertz. */
const HIGHEST = 1100;
const LOWEST = 80;
/** Fewer notes than this is not a melody. */
const FEWEST_NOTES = 8;

/**
 * The melody in what Basic Pitch heard in the voice: one note at a time, without the notes that are too quiet or too
 * short to have been sung. `vocals` is the voice alone, in mono at 44.1 kHz. Fails with `no-melody` when too little is
 * left. `tidied` is how many notes were taken out.
 */
export function melodyFromPitch<Event, Bent>(
  frames: number[][],
  onsets: number[][],
  contours: number[][],
  vocals: Float32Array,
  tools: PitchTools<Event, Bent>,
): { melody: SungNote[]; tidied: number } {
  const events = tools.outputToNotesPoly(frames, onsets, ONSET, FRAME, SHORTEST, true, HIGHEST, LOWEST);
  const detected = tools.noteFramesToTime(tools.addPitchBendsToNoteEvents(contours, events)).map((n) => ({
    start: n.startTimeSeconds,
    end: n.startTimeSeconds + n.durationSeconds,
    midi: n.pitchMidi,
    amplitude: n.amplitude,
  }));
  const line = singleLine(detected);
  const melody = cleanMelody(line, ({ start, end }) => {
    const part = vocals.subarray(Math.floor(start * SAMPLE_RATE), Math.ceil(end * SAMPLE_RATE));
    return Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / (part.length || 1));
  });
  if (melody.length < FEWEST_NOTES) throw new EngineError('no-melody');
  return { melody, tidied: line.length - melody.length };
}
