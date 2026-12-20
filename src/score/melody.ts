import type { SungNote } from './types.ts';

export interface DetectedNote extends SungNote {
  amplitude: number;
}

const FRAMES_PER_SECOND = 100;
const SLIDE_SECONDS = 0.13;
const JOIN_GAP_SECONDS = 0.06;
/** Notes this much quieter than the singer are usually instruments leaking through. */
const LEAK_RATIO = 0.1;

/** Reduces overlapping detections to one line by keeping the loudest at each moment. */
export function singleLine(detected: DetectedNote[]): SungNote[] {
  const loudest: (DetectedNote | undefined)[] = [];
  for (const note of detected) {
    const last = Math.round(note.end * FRAMES_PER_SECOND);
    for (let f = Math.round(note.start * FRAMES_PER_SECOND); f < last; f++) {
      const current = loudest[f];
      if (!current || note.amplitude > current.amplitude) loudest[f] = note;
    }
  }

  const line: SungNote[] = [];
  let from = 0;
  for (let f = 1; f <= loudest.length; f++) {
    if (loudest[f] === loudest[from] && f < loudest.length) continue;
    const note = loudest[from];
    if (note && f - from >= 6) {
      line.push({ start: from / FRAMES_PER_SECOND, end: f / FRAMES_PER_SECOND, midi: note.midi });
    }
    from = f;
  }
  return line;
}

/** Removes leaks, slides and octave slips so that what remains can be written down. */
export function cleanMelody(line: SungNote[], loudness?: (note: SungNote) => number): SungNote[] {
  return fixOctaveJumps(joinRepeats(joinSlides(dropLeaks(line, loudness))));
}

function dropLeaks(line: SungNote[], loudness?: (note: SungNote) => number) {
  if (!loudness || line.length === 0) return line;
  const levels = line.map(loudness);
  const singer = [...levels].sort((a, b) => a - b)[Math.floor(levels.length * 0.75)];
  return line.filter((_, i) => levels[i] >= singer * LEAK_RATIO);
}

function joinSlides(line: SungNote[]) {
  const out: SungNote[] = [];
  let slideStart: number | undefined;
  line.forEach((note, i) => {
    const next = line[i + 1];
    const leadsIntoNext =
      next &&
      note.end - note.start < SLIDE_SECONDS &&
      next.start - note.end < 0.03 &&
      Math.abs(next.midi - note.midi) <= 2 &&
      next.end - next.start > note.end - note.start;
    if (leadsIntoNext) {
      slideStart ??= note.start;
      return;
    }
    out.push({ ...note, start: slideStart ?? note.start });
    slideStart = undefined;
  });
  return out;
}

function joinRepeats(line: SungNote[]) {
  const out: SungNote[] = [];
  for (const note of line) {
    const last = out.at(-1);
    if (last && last.midi === note.midi && note.start - last.end <= JOIN_GAP_SECONDS) {
      last.end = note.end;
    } else {
      out.push({ ...note });
    }
  }
  return out;
}

function fixOctaveJumps(line: SungNote[]) {
  return line.map((note, i) => {
    const before = line[i - 1];
    const after = line[i + 1];
    if (!before || !after) return note;
    const jumpIn = note.midi - before.midi;
    const jumpOut = note.midi - after.midi;
    const isLoneJump = Math.sign(jumpIn) === Math.sign(jumpOut) && Math.min(Math.abs(jumpIn), Math.abs(jumpOut)) > 9;
    return isLoneJump ? { ...note, midi: note.midi - 12 * Math.sign(jumpIn) } : note;
  });
}
