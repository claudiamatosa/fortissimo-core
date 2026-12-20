import { spell, staffPlace } from './spelling.ts';
import type { Finger, Score, ViolinString, WrittenNote } from './types.ts';

/** Where a note is played. */
export interface Place {
  string: ViolinString;
  finger: Finger;
  /** How high the hand is: 1 is first position. */
  position: number;
}

/** From the highest, as they are tried. */
export const STRINGS: readonly ViolinString[] = ['E', 'A', 'D', 'G'];
const OPEN: Record<ViolinString, number> = { G: 55, D: 62, A: 69, E: 76 };
/** How far up a string can be played, in semitones. The other strings can take over from the lower ones. */
const REACH: Record<ViolinString, number> = { G: 19, D: 19, A: 19, E: 24 };
/** What each finger reaches in first position, in semitones above the open string. */
const FIRST_POSITION: Record<Finger, [from: number, to: number]> = {
  0: [0, 0],
  1: [1, 2],
  2: [3, 4],
  3: [5, 6],
  4: [6, 7],
};

type Pitch = Pick<WrittenNote, 'midi' | 'alter'>;

export const semitonesAbove = (string: ViolinString, midi: number) => midi - OPEN[string];
export const canPlayOn = (string: ViolinString, midi: number) =>
  midi >= OPEN[string] && midi <= OPEN[string] + REACH[string];

export const isOpenNote = (midi: number) => Object.values(OPEN).includes(midi);

/** The string a note is usually played on: the highest that is low enough, as in first position. */
export const usualString = (midi: number) => STRINGS.find((string) => OPEN[string] <= midi);

/** Lines and spaces above the open string, which is what the fingers follow. */
const stepsAbove = (string: ViolinString, { midi, alter }: Pitch, fifths: number) =>
  staffPlace(midi, fifths, alter) - staffPlace(OPEN[string], 0, spell(OPEN[string], 0).alter);

function fitsFirst(string: ViolinString, midi: number, finger: Finger) {
  const [from, to] = FIRST_POSITION[finger];
  const above = semitonesAbove(string, midi);
  return above >= from && above <= to;
}

/** The finger in first position, or undefined where the note is too high for it. */
function firstFinger(string: ViolinString, note: Pitch, fifths: number): Finger | undefined {
  const asWritten = stepsAbove(string, note, fifths) as Finger;
  if (asWritten >= 0 && asWritten <= 4 && fitsFirst(string, note.midi, asWritten)) return asWritten;
  // Such as G sharp on the G string, which is a step too low for how it sounds.
  return ([0, 1, 2, 3, 4] as const).find((finger) => fitsFirst(string, note.midi, finger));
}

/** Whether a finger can play a note on a string, in any position. */
export function canFinger(string: ViolinString, note: Pitch, fifths: number, finger: Finger) {
  if (!canPlayOn(string, note.midi)) return false;
  if (fitsFirst(string, note.midi, finger)) return true;
  return finger > 0 && semitonesAbove(string, note.midi) > 0 && stepsAbove(string, note, fifths) >= finger;
}

/** The string for a note: what is written with it decides first, then the highest string that is low enough. */
function stringFor({ midi, string, finger }: WrittenNote) {
  if (string && canPlayOn(string, midi)) return string;
  const fitting = finger === undefined ? undefined : STRINGS.find((s) => fitsFirst(s, midi, finger));
  if (fitting) return fitting;
  // A note with a finger isn't open, so an open string goes to the one below, if there is one.
  const above = finger ? STRINGS.find((s) => OPEN[s] < midi) : undefined;
  return above ?? STRINGS.find((s) => OPEN[s] <= midi);
}

const inHand = (steps: number, position: number) => steps >= position && steps <= position + 3;

/** Every string a note can be played on, from the highest, each in the lowest position. */
export function placesFor(note: Pitch, fifths: number): Place[] {
  return STRINGS.filter((string) => canPlayOn(string, note.midi)).map((string) => {
    const finger = firstFinger(string, note, fifths);
    if (finger !== undefined) return { string, finger, position: 1 };
    return { string, finger: 4, position: Math.max(2, stepsAbove(string, note, fifths) - 3) };
  });
}

/**
 * The string, finger and position of every note, by where it starts. What someone chose or the sheet music says comes
 * first, then open strings, then first position. Higher up, the hand moves as little as possible. Notes too low for a
 * violin have none.
 */
export function fingerings({ notes, key: { fifths } }: Pick<Score, 'notes' | 'key'>): Map<number, Place> {
  const places = new Map<number, Place>();
  const wanted = notes.map((note) => {
    const string = stringFor(note);
    return (
      string && { note, string, steps: stepsAbove(string, note, fifths), first: firstFinger(string, note, fifths) }
    );
  });
  let hand = { string: 'E' as ViolinString, position: 1 };

  /** How many of the next notes fit in the hand without moving it. */
  const reach = (from: number, position: number) => {
    let count = 0;
    for (const next of wanted.slice(from)) {
      if (next?.first === 0 && !next.note.finger) continue;
      if (!next || next.string !== wanted[from]!.string || next.note.finger || !inHand(next.steps, position)) break;
      count++;
    }
    return count;
  };
  const moveTo = (i: number) => {
    const { steps } = wanted[i]!;
    const options = [3, 2, 1, 0].map((below) => steps - below).filter((position) => position > 1);
    const best = options
      .map((position) => ({ position, count: reach(i, position), by: Math.abs(position - hand.position) }))
      .sort((a, b) => b.count - a.count || a.by - b.by)[0];
    return best?.position ?? 1;
  };

  const placeOf = (note: WrittenNote, i: number): Place | undefined => {
    const want = wanted[i];
    if (!want) return undefined;
    const before = notes[i - 1];
    if (before?.tied && before.midi === note.midi) return places.get(before.start);
    const { string, steps, first } = want;
    const { finger } = note;
    if (finger === 0 || (first === 0 && !finger)) return { string, finger: 0, position: 1 };
    if (finger) {
      const position = fitsFirst(string, note.midi, finger) ? 1 : Math.max(1, steps - finger + 1);
      hand = { string, position };
      return { string, finger, position };
    }
    const stays = hand.position > 1 && hand.string === string && inHand(steps, hand.position);
    if (!stays) hand = { string, position: first === undefined ? moveTo(i) : 1 };
    const { position } = hand;
    return { string, finger: position > 1 ? ((steps - position + 1) as Finger) : (first ?? 4), position };
  };
  notes.forEach((note, i) => {
    const place = placeOf(note, i);
    if (place) places.set(note.start, place);
  });
  return places;
}
