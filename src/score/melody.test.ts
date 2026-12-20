import { expect, test } from 'vitest';
import { cleanMelody, singleLine } from './melody.ts';

test('keeps only the loudest pitch when two overlap', () => {
  const line = singleLine([
    { start: 0, end: 1, midi: 60, amplitude: 0.9 },
    { start: 0, end: 1, midi: 72, amplitude: 0.3 },
  ]);
  expect(line).toEqual([{ start: 0, end: 1, midi: 60 }]);
});

test('joins a short slide to the note it leads into', () => {
  const melody = cleanMelody([
    { start: 1, end: 1.1, midi: 62 },
    { start: 1.1, end: 1.8, midi: 64 },
  ]);
  expect(melody).toEqual([{ start: 1, end: 1.8, midi: 64 }]);
});

test('keeps a short note that stands on its own', () => {
  const short = { start: 1, end: 1.1, midi: 62 };
  expect(cleanMelody([short, { start: 1.6, end: 2, midi: 64 }])[0]).toEqual(short);
});

test('joins a held pitch that was briefly interrupted', () => {
  expect(
    cleanMelody([
      { start: 0, end: 0.5, midi: 64 },
      { start: 0.55, end: 1, midi: 64 },
    ]),
  ).toEqual([{ start: 0, end: 1, midi: 64 }]);
});

test('drops notes that are far quieter than the singer', () => {
  const sung = Array.from({ length: 10 }, (_, i) => ({ start: i, end: i + 0.5, midi: 64 }));
  const leak = { start: 10, end: 10.5, midi: 50 };
  const loudness = (note: { start: number }) => (note.start === 10 ? 0.004 : 0.2);
  expect(cleanMelody([...sung, leak], loudness)).toEqual(sung);
});

test('moves a lone octave jump back beside its neighbours', () => {
  const line = [64, 65, 79, 67, 65].map((midi, i) => ({ start: i, end: i + 0.5, midi }));
  expect(cleanMelody(line).map((n) => n.midi)).toEqual([64, 65, 67, 67, 65]);
});
