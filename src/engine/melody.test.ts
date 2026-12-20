import { expect, test, vi } from 'vitest';
import { SAMPLE_RATE } from '../audio/types.ts';
import { melodyFromPitch, type TimedNote } from './melody.ts';
import { EngineError } from './types.ts';

const loud = new Float32Array(SAMPLE_RATE * 10).fill(0.5);
const sung = (count: number): TimedNote[] =>
  Array.from({ length: count }, (_, i) => ({
    startTimeSeconds: i / 2,
    durationSeconds: 0.4,
    pitchMidi: 60 + (i % 5),
    amplitude: 0.8,
  }));
const tools = (notes: TimedNote[]) => ({
  outputToNotesPoly: vi.fn(() => ['events']),
  addPitchBendsToNoteEvents: vi.fn(() => ['bent']),
  noteFramesToTime: vi.fn(() => notes),
});

test('asks Basic Pitch for notes a voice can sing, with the thresholds of the app', () => {
  const pitch = tools(sung(12));
  melodyFromPitch([[1]], [[2]], [[3]], loud, pitch);
  expect(pitch.outputToNotesPoly).toHaveBeenCalledWith([[1]], [[2]], 0.5, 0.35, 8, true, 1100, 80);
  expect(pitch.addPitchBendsToNoteEvents).toHaveBeenCalledWith([[3]], ['events']);
  expect(pitch.noteFramesToTime).toHaveBeenCalledWith(['bent']);
});

test('gives the notes in seconds, one at a time', () => {
  const { melody, tidied } = melodyFromPitch([], [], [], loud, tools(sung(12)));
  expect(melody).toHaveLength(12);
  expect(melody[1]).toEqual({ start: 0.5, end: 0.9, midi: 61 });
  expect(tidied).toBe(0);
});

test('counts the notes it takes out because nothing was sung there', () => {
  const quietAtTheEnd = loud.slice();
  quietAtTheEnd.fill(0, SAMPLE_RATE * 5);
  const { melody, tidied } = melodyFromPitch([], [], [], quietAtTheEnd, tools(sung(20)));
  expect(melody.length).toBeLessThan(20);
  expect(tidied).toBe(20 - melody.length);
});

test('fails with no-melody under 8 notes', () => {
  expect(() => melodyFromPitch([], [], [], loud, tools(sung(7)))).toThrow(
    expect.objectContaining({ reason: 'no-melody' }),
  );
  expect(() => melodyFromPitch([], [], [], loud, tools(sung(7)))).toThrow(EngineError);
  expect(melodyFromPitch([], [], [], loud, tools(sung(8))).melody).toHaveLength(8);
});
